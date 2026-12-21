/* Gemeinsamer Kern des Sync-Servers: Prüfung der Artikel, Operationen, Listen-IDs.
   Wird vom Node-Server (server/rezeptkiste-sync.mjs) und vom Cloudflare Worker
   (worker/index.mjs) genutzt, damit beide sich exakt gleich verhalten.
   Nutzt nur Web-Standards (crypto.getRandomValues), läuft in Node 20+ und Workers. */

export const MAX_ARTIKEL = 500;
export const MAX_BODY = 300 * 1024;
export const AUFBEWAHRUNG_MS = 90 * 24 * 3600 * 1000;

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function zufallsBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

function zufallsHex(n) {
  return Array.from(zufallsBytes(n), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 12 Zeichen base64url (72 Bit Zufall) – zugleich der Zugriffsschlüssel der Liste. */
export function neueListeId() {
  return btoa(String.fromCharCode(...zufallsBytes(9))).replace(/\+/g, "-").replace(/\//g, "_");
}

/** Listen-IDs sind kurze base64url-Zeichenketten; alles andere wird gar nicht erst nachgeschlagen. */
export function istGueltigeListeId(id) {
  return typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id);
}

export function bereinigeArtikel(liste) {
  return (Array.isArray(liste) ? liste : []).slice(0, MAX_ARTIKEL).map((a) => ({
    key: String((a && a.key) || zufallsHex(6)).slice(0, 80),
    name: String((a && a.name) || "").slice(0, 200),
    einheit: String((a && a.einheit) || "").slice(0, 40),
    menge: a && typeof a.menge === "number" && isFinite(a.menge) ? a.menge : null,
    notiz: String((a && a.notiz) || "").slice(0, 300),
    kategorie: String((a && a.kategorie) || "").slice(0, 30),
    checked: !!(a && a.checked),
    quellen: Array.isArray(a && a.quellen) ? a.quellen.slice(0, 20).map((q) => String(q).slice(0, 120)) : [],
  })).filter((a) => a.name);
}

/** Felder, die eine "aendern"-Operation setzen darf (Key und Haken bleiben). */
const AENDERBARE_FELDER = ["name", "menge", "einheit", "notiz", "kategorie", "quellen"];

export function opsAnwenden(artikel, ops) {
  let neu = [...artikel];
  for (const op of (Array.isArray(ops) ? ops : []).slice(0, 200)) {
    if (!op || typeof op !== "object") continue;
    if (op.typ === "setzen") neu = bereinigeArtikel(op.artikel);
    else if (op.typ === "leeren") neu = [];
    else if (op.typ === "ergaenzen") {
      const [a] = bereinigeArtikel([op.artikel]);
      if (a) neu = neu.some((x) => x.key === a.key) ? neu.map((x) => (x.key === a.key ? a : x)) : [...neu, a];
    } else if (op.typ === "aendern" && op.felder && typeof op.felder === "object") {
      neu = neu.map((x) => {
        if (x.key !== String(op.key)) return x;
        const geaendert = { ...x };
        for (const f of AENDERBARE_FELDER) if (f in op.felder) geaendert[f] = op.felder[f];
        const [a] = bereinigeArtikel([{ ...geaendert, key: x.key, checked: x.checked }]);
        return a || x;
      });
    } else if (op.typ === "haken") {
      neu = neu.map((x) => (x.key === String(op.key) ? { ...x, checked: !!op.checked } : x));
    } else if (op.typ === "entfernen") {
      neu = neu.filter((x) => x.key !== String(op.key));
    }
  }
  return neu.slice(0, MAX_ARTIKEL);
}

export function neueListe(artikel, jetzt = Date.now()) {
  return { version: 1, artikel: bereinigeArtikel(artikel), aktualisiert: jetzt };
}

export function listeAendern(liste, ops, jetzt = Date.now()) {
  return { version: liste.version + 1, artikel: opsAnwenden(liste.artikel, ops), aktualisiert: jetzt };
}

export function istAbgelaufen(liste, jetzt = Date.now()) {
  return (liste.aktualisiert || 0) < jetzt - AUFBEWAHRUNG_MS;
}

/** Wandelt den Text einer Anfrage in JSON um, mit Größenlimit. Wirft bei Fehlern. */
export function parseBody(text) {
  if (text.length > MAX_BODY) throw new Error("Anfrage zu groß");
  let daten;
  try { daten = text ? JSON.parse(text) : {}; } catch (e) { throw new Error("ungültiges JSON"); }
  return daten && typeof daten === "object" ? daten : {};
}
