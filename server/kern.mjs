/* Gemeinsamer Kern des Sync-Servers: Prüfung der Artikel, Operationen, Listen-IDs.
   Wird vom Node-Server (server/rezeptkiste-sync.mjs) und vom Cloudflare Worker
   (worker/index.mjs) genutzt, damit beide sich exakt gleich verhalten.
   Nutzt nur Web-Standards (crypto.getRandomValues), läuft in Node 20+ und Workers. */

import { startEintraege, statistikAusHistorie, statistikErgaenzen, statistikVergessen } from "./statistik.mjs";

export const MAX_ARTIKEL = 500;
export const MAX_BODY = 300 * 1024;
export const AUFBEWAHRUNG_MS = 90 * 24 * 3600 * 1000;

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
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

/** Rezepte, mit denen eine Operation Zutaten auf die Liste bringt (nur für die Historie). */
function rezepteVon(op) {
  const rezepte = (Array.isArray(op.rezepte) ? op.rezepte : []).slice(0, 5).map((r) => String(r || "").trim().slice(0, 120)).filter(Boolean);
  return rezepte.length ? { rezepte } : {};
}

/**
 * Wendet Operationen an. Optional ruft protokoll(eintrag) für jede Operation auf, die
 * tatsächlich etwas geändert hat (Grundlage der Historie; doppelt gesendete Ops erzeugen
 * so keine doppelten Einträge).
 */
export function opsAnwenden(artikel, ops, protokoll) {
  let neu = [...artikel];
  const melde = typeof protokoll === "function" ? protokoll : () => {};
  for (const op of (Array.isArray(ops) ? ops : []).slice(0, 200)) {
    if (!op || typeof op !== "object") continue;
    if (op.typ === "setzen") {
      neu = bereinigeArtikel(op.artikel);
      melde({ typ: "setzen", anzahl: neu.length });
    } else if (op.typ === "leeren") {
      if (neu.length) melde({ typ: "leeren", anzahl: neu.length });
      neu = [];
    } else if (op.typ === "ergaenzen") {
      const [a] = bereinigeArtikel([op.artikel]);
      if (!a) continue;
      const alt = neu.find((x) => x.key === a.key);
      if (alt && JSON.stringify(alt) === JSON.stringify(a)) continue;
      neu = alt ? neu.map((x) => (x.key === a.key ? a : x)) : [...neu, a];
      melde({ typ: "ergaenzen", key: a.key, name: a.name, ...(alt ? { vorhanden: true } : {}), ...(alt && alt.checked && !a.checked ? { wieder: true } : {}), ...rezepteVon(op) });
    } else if (op.typ === "aendern" && op.felder && typeof op.felder === "object") {
      neu = neu.map((x) => {
        if (x.key !== String(op.key)) return x;
        const geaendert = { ...x };
        for (const f of AENDERBARE_FELDER) if (f in op.felder) geaendert[f] = op.felder[f];
        const [a] = bereinigeArtikel([{ ...geaendert, key: x.key, checked: x.checked }]);
        if (!a) return x;
        const felder = AENDERBARE_FELDER.filter((f) => JSON.stringify(a[f]) !== JSON.stringify(x[f]));
        if (felder.length) melde({ typ: "aendern", key: x.key, name: a.name, felder, ...(a.name !== x.name ? { vorher: x.name } : {}), ...rezepteVon(op) });
        return a;
      });
    } else if (op.typ === "haken") {
      neu = neu.map((x) => {
        if (x.key !== String(op.key) || x.checked === !!op.checked) return x;
        melde({ typ: "haken", key: x.key, name: x.name, checked: !!op.checked });
        return { ...x, checked: !!op.checked };
      });
    } else if (op.typ === "entfernen") {
      const alt = neu.find((x) => x.key === String(op.key));
      if (!alt) continue;
      neu = neu.filter((x) => x.key !== alt.key);
      melde({ typ: "entfernen", key: alt.key, name: alt.name });
    }
  }
  return neu.slice(0, MAX_ARTIKEL);
}

/* ---------- Historie: wer hat was wann geändert ---------- */

export const HISTORIE_MAX = 500;
export const HISTORIE_SEITE = 50;
export const HISTORIE_SEITE_MAX = 200;

/** Gerätename aus der Anfrage: ohne Steuerzeichen, Leerraum zusammengefasst, höchstens 40 Zeichen. */
export function bereinigeGeraet(name) {
  if (typeof name !== "string") return "";
  return name.replace(/\s+/g, " ").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "")
    .replace(/ +/g, " ").trim().slice(0, 40).trim();
}

/**
 * Wer eine Änderung gemacht hat. konto ({ id, anzeigename }) ist vom Server geprüft;
 * der Gerätename kommt ungeprüft vom Client und wird so markiert.
 */
export function bestimmeAkteur({ konto, geraet } = {}) {
  if (konto && konto.id) return { art: "konto", nutzer_id: String(konto.id), name: String(konto.anzeigename || "").slice(0, 60), geprueft: true };
  const name = bereinigeGeraet(geraet);
  if (name) return { art: "geraet", name, geprueft: false };
  return { art: "unbekannt" };
}

/** Hängt Einträge an und kürzt auf die letzten HISTORIE_MAX Einträge der letzten 90 Tage. */
function historieAnhaengen(liste, eintraege, akteur, jetzt) {
  let nr = liste.historieNr || 0;
  const neu = eintraege.map((e) => ({ nr: ++nr, zeit: jetzt, ...e, akteur }));
  const historie = [...(liste.historie || []), ...neu]
    .filter((e) => e.zeit >= jetzt - AUFBEWAHRUNG_MS)
    .slice(-HISTORIE_MAX);
  return { historie, historieNr: nr };
}

export function neueListe(artikel, jetzt = Date.now(), akteur = { art: "unbekannt" }) {
  const sauber = bereinigeArtikel(artikel);
  const liste = { version: 1, artikel: sauber, aktualisiert: jetzt };
  return {
    ...liste, ...historieAnhaengen(liste, [{ typ: "erstellen", anzahl: sauber.length }], akteur, jetzt),
    statistik: statistikErgaenzen(null, startEintraege(sauber), akteur, jetzt),
  };
}

export function listeAendern(liste, ops, jetzt = Date.now(), akteur = { art: "unbekannt" }) {
  const eintraege = [];
  const artikel = opsAnwenden(liste.artikel, ops, (e) => eintraege.push(e));
  return {
    ...liste, version: liste.version + 1, artikel, aktualisiert: jetzt, ...historieAnhaengen(liste, eintraege, akteur, jetzt),
    statistik: statistikErgaenzen(statistikVon(liste, jetzt), eintraege, akteur, jetzt),
  };
}

/** Statistik einer Liste (siehe statistik.mjs); ältere Listen ohne eine zählen ihren Verlauf nach. */
export const statistikVon = (liste, jetzt) => liste.statistik || statistikAusHistorie(liste.historie, jetzt);

/** Antwort auf GET /api/listen/:id/statistik. */
export function statistikAntwort(liste, jetzt = Date.now()) {
  const { seit, zeilen } = statistikVon(liste, jetzt);
  return { seit, zeilen };
}

/**
 * Eine Seite der Historie, neueste zuerst. vor: nur Einträge mit kleinerer Nummer (nr)
 * als diese – zum Nachladen die nr des letzten Eintrags der vorigen Seite übergeben.
 */
export function historieSeite(liste, { vor, limit } = {}) {
  const grenze = Number(vor);
  const anzahl = Math.min(HISTORIE_SEITE_MAX, Math.max(1, Math.floor(Number(limit)) || HISTORIE_SEITE));
  const passend = (liste.historie || []).filter((e) => !(grenze > 0) || e.nr < grenze);
  const eintraege = passend.slice(-anzahl).reverse();
  return { eintraege, mehr: passend.length > anzahl };
}

/** IDs aller Konten, die mit Namen in Verlauf oder Statistik einer Liste stehen. */
export function kontenInListe(liste) {
  const ids = new Set();
  for (const e of liste.historie || []) if (e.akteur && e.akteur.art === "konto") ids.add(e.akteur.nutzer_id);
  const { zeilen = [], marken = [] } = liste.statistik || {};
  for (const z of [...zeilen, ...marken]) if (String(z.nutzer).startsWith("konto:")) ids.add(z.nutzer.slice(6));
  return [...ids];
}

/** Entfernt Name und ID eines gelöschten Kontos. Die Einträge selbst und die Aufbewahrungsfrist bleiben. */
export function kontoVergessen(liste, nutzerId) {
  return {
    ...liste,
    historie: (liste.historie || []).map((e) => (e.akteur && e.akteur.art === "konto" && e.akteur.nutzer_id === nutzerId
      ? { ...e, akteur: { art: "geloescht" } } : e)),
    ...(liste.statistik ? { statistik: statistikVergessen(liste.statistik, nutzerId) } : {}),
    ...(liste.gemeldet ? { gemeldet: liste.gemeldet.filter((id) => id !== nutzerId) } : {}),
  };
}

/** dauerhaft: Die Liste steht in einem Konto und bleibt, bis sie dort entfernt wird. */
export function istAbgelaufen(liste, jetzt = Date.now()) {
  return !liste.dauerhaft && (liste.aktualisiert || 0) < jetzt - AUFBEWAHRUNG_MS;
}

/** Wandelt den Text einer Anfrage in JSON um, mit Größenlimit. Wirft bei Fehlern. */
export function parseBody(text) {
  if (text.length > MAX_BODY) throw new Error("Anfrage zu groß");
  let daten;
  try { daten = text ? JSON.parse(text) : {}; } catch (e) { throw new Error("ungültiges JSON"); }
  return daten && typeof daten === "object" ? daten : {};
}
