/* ============================================================
   Rezeptkiste – reine Datenlogik ohne React und ohne Browser-Speicher.
   Liegt in einer eigenen Datei, damit die heiklen Stellen (Import,
   Migration, Sync, Backup) mit `npm test` geprüft werden können.
   ============================================================ */

/* ---------- Hilfsfunktionen ---------- */
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const BRUECHE = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅛": 0.125 };

// Liest eine Mengenangabe: "1,5", "1.5", "1/2", "1 1/2", "½", "1½".
// Bei Bereichen wie "2-3" zählt die erste Zahl.
export const parseNum = (v) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/[½⅓⅔¼¾⅛]/g, (b) => " " + BRUECHE[b]);
  const bruch = s.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)/);
  if (bruch && Number(bruch[3]) !== 0) {
    return (bruch[1] ? Number(bruch[1]) : 0) + Number(bruch[2]) / Number(bruch[3]);
  }
  const unicode = s.match(/^(\d+)?\s+(0\.\d+)/);
  if (unicode) return (unicode[1] ? Number(unicode[1]) : 0) + Number(unicode[2]);
  const n = parseFloat(s.replace(",", "."));
  return Number.isNaN(n) ? null : n;
};

export const fmtMenge = (n) => {
  if (n === null || n === undefined || n === "") return "";
  const r = Math.round(Number(n) * 100) / 100;
  return r.toLocaleString("de-DE", { maximumFractionDigits: 2, useGrouping: false });
};

export const leereZutat = () => ({ id: uid(), menge: "", einheit: "", name: "" });

export const leeresRezept = () => ({
  id: uid(), titel: "", beschreibung: "", portionen: 4,
  zutaten: [leereZutat(), leereZutat(), leereZutat()],
  schritte: [""],
  zutatenTags: [], kategorieTags: [], kategorien: [],
  backform: { typ: "", mass: "" }, naehrwerte: null,
  bewertung: 0, erstellt: Date.now(),
});

const istObjekt = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const textListe = (a) => (Array.isArray(a) ? a.filter((x) => x !== null && x !== undefined).map(String) : []);

/* ---------- Schema & Migration ---------- */
export const SCHEMA_VERSION = 3;

export function normalisiereRezept(r) {
  if (!istObjekt(r)) r = {};
  const x = { ...leeresRezept(), ...r };
  x.id = r.id ? String(r.id) : uid();
  x.titel = String(r.titel || "");
  x.beschreibung = String(r.beschreibung || "");
  x.portionen = parseNum(r.portionen) || 1;
  x.zutaten = (Array.isArray(r.zutaten) ? r.zutaten : []).filter(istObjekt).map((z) => ({
    id: z.id || uid(),
    menge: z.menge === "" || z.menge === null || z.menge === undefined
      ? null : (typeof z.menge === "number" ? z.menge : parseNum(z.menge)),
    einheit: String(z.einheit || ""),
    name: String(z.name || ""),
  }));
  x.schritte = textListe(r.schritte);
  x.zutatenTags = textListe(r.zutatenTags);
  x.kategorieTags = textListe(r.kategorieTags);
  x.kategorien = textListe(r.kategorien);
  x.backform = istObjekt(r.backform)
    ? { typ: r.backform.typ || "", mass: String(r.backform.mass || "") }
    : { typ: "", mass: "" };
  x.naehrwerte = istObjekt(r.naehrwerte) ? r.naehrwerte : null;
  x.bewertung = Number(r.bewertung) || 0;
  x.erstellt = Number(r.erstellt) || Date.now();
  return x;
}

/* ---------- Einkaufslisten ----------
   Schema 3: mehrere Listen, { listen: [{ id, name, artikel, sync, erstellt, geaendert }] }.
   Bis Schema 2 gab es genau eine Liste { artikel, sync } – sie wird zur ersten Liste. */
export const ALTE_LISTE_ID = "einkauf";

const bereinigeArtikelListe = (a) => (Array.isArray(a) ? a : []).filter((x) => istObjekt(x) && x.name);

export function normalisiereListe(l) {
  if (!istObjekt(l)) l = {};
  return {
    ...l,
    id: l.id ? String(l.id) : uid(),
    name: String(l.name || "").trim() || "Einkaufsliste",
    artikel: bereinigeArtikelListe(l.artikel),
    sync: istObjekt(l.sync) && l.sync.listeId ? l.sync : null,
    erstellt: Number(l.erstellt) || 0,
    geaendert: Number(l.geaendert) || 0,
  };
}

export const neueEinkaufsliste = (name, extra = {}) => {
  const jetzt = Date.now();
  return normalisiereListe({ id: uid(), name, artikel: [], sync: null, erstellt: jetzt, geaendert: jetzt, ...extra });
};

export function normalisiereEinkauf(e) {
  if (!istObjekt(e)) return { listen: [] };
  if (Array.isArray(e.listen)) {
    const gesehen = new Set();
    const listen = e.listen.filter(istObjekt).map(normalisiereListe).filter((l) => {
      if (gesehen.has(l.id)) return false;
      gesehen.add(l.id);
      return true;
    });
    return { listen };
  }
  // Altes Format (eine Liste): nur übernehmen, wenn sie Inhalt hat oder geteilt ist
  const artikel = bereinigeArtikelListe(e.artikel);
  if (!artikel.length && !(istObjekt(e.sync) && e.sync.listeId)) return { listen: [] };
  return { listen: [normalisiereListe({ ...e, id: ALTE_LISTE_ID, name: "Einkaufsliste", artikel })] };
}

/** Wendet eine Funktion auf genau eine Liste an, die übrigen bleiben dieselben Objekte. */
export function listeAktualisieren(einkauf, id, fn) {
  const listen = (einkauf && einkauf.listen) || [];
  return { ...einkauf, listen: listen.map((l) => (l.id === id ? fn(l) : l)) };
}

export const offeneArtikel = (einkauf) =>
  ((einkauf && einkauf.listen) || []).reduce((n, l) => n + l.artikel.filter((a) => !a.checked).length, 0);

const EINHEITEN = "kg|g|mg|ml|cl|dl|l|liter|el|tl|stk\\.?|stück|pck\\.?|pkg\\.?|packung(?:en)?|päckchen|dose(?:n)?|bund|prise(?:n)?|becher|glas|gläser|flasche(?:n)?|beutel|scheibe(?:n)?|zehe(?:n)?|kopf|köpfe|netz|tüte(?:n)?|schale(?:n)?|rolle(?:n)?";
const ZAHL = "\\d+\\s+\\d+\\s*\\/\\s*\\d+|\\d+\\s*\\/\\s*\\d+|\\d*[½⅓⅔¼¾⅛]|\\d+(?:[.,]\\d+)?";
const EINGABE = new RegExp("^(" + ZAHL + ")(?:\\s*(" + EINHEITEN + ")\\s+|\\s+)(.+)$", "i");

/**
 * Liest eine Schnelleingabe wie „500 g Mehl“, „2 Zwiebeln“ oder „Milch“.
 * Ohne erkennbare Menge bleibt der ganze Text der Name.
 */
export function parseArtikelEingabe(text) {
  const t = String(text || "").trim().replace(/\s+/g, " ");
  const m = t.match(EINGABE);
  if (m && m[3].trim()) {
    return { menge: parseNum(m[1]), einheit: m[2] || "", name: m[3].trim() };
  }
  return { menge: null, einheit: "", name: t };
}

/**
 * Operationen, um Zutaten (aus fasseZusammen) in eine bestehende Liste zu übernehmen:
 * gleiche Zutat mit gleicher Einheit wird aufaddiert (und wieder offen), alles andere ergänzt.
 */
export function zutatenHinzufuegenOps(bestehend, neue) {
  const ops = [];
  const nachKey = new Map((bestehend || []).map((a) => [a.key, a]));
  for (const n of neue || []) {
    const alt = nachKey.get(n.key);
    if (!alt) { ops.push({ typ: "ergaenzen", artikel: n }); continue; }
    const menge = alt.menge === null || alt.menge === undefined
      ? n.menge
      : (n.menge === null || n.menge === undefined ? alt.menge : Number(alt.menge) + Number(n.menge));
    const quellen = [...new Set([...(alt.quellen || []), ...(n.quellen || [])])];
    ops.push({ typ: "aendern", key: alt.key, felder: { menge, quellen } });
    if (alt.checked) ops.push({ typ: "haken", key: alt.key, checked: false });
  }
  return ops;
}

/**
 * Hebt die gespeicherten Rohdaten (Strings aus localStorage, ggf. null) auf das
 * aktuelle Schema. Wirft nie: ein kaputter Eintrag darf den Start nicht verhindern.
 * `unlesbar` nennt die Schlüssel, deren Inhalt nicht gelesen werden konnte –
 * der Aufrufer sichert deren Rohtext, bevor er etwas überschreibt.
 */
export function migriereDaten(roh) {
  const daten = { rezepte: [], kategorien: [], einkauf: { listen: [] } };
  const unlesbar = [];
  for (const key of Object.keys(daten)) {
    const text = roh ? roh[key] : null;
    if (text === null || text === undefined || text === "") continue;
    try { daten[key] = JSON.parse(text); } catch (e) { unlesbar.push(key); }
  }
  daten.rezepte = (Array.isArray(daten.rezepte) ? daten.rezepte : []).map(normalisiereRezept);
  daten.kategorien = [...new Set(textListe(daten.kategorien))];
  daten.einkauf = normalisiereEinkauf(daten.einkauf);
  return { daten, unlesbar };
}

/* ---------- Import (XML lokal, KI-Antworten, geteilte Dateien) ---------- */
export function normalisiereImport(j) {
  if (!istObjekt(j)) j = {};
  const r = leeresRezept();
  r.titel = String(j.titel || j.title || "").trim();
  r.beschreibung = String(j.beschreibung || "").trim();
  r.portionen = parseNum(j.portionen) || 4;
  const bf = istObjekt(j.backform) ? j.backform : {};
  r.backform = {
    typ: ["rund", "springform", "kasten", "blech"].includes(bf.typ) ? bf.typ : "",
    mass: bf.mass !== null && bf.mass !== undefined ? String(bf.mass) : "",
  };
  r.zutaten = (Array.isArray(j.zutaten) ? j.zutaten : []).filter(istObjekt).map((z) => ({
    id: uid(),
    menge: z.menge !== null && z.menge !== undefined && z.menge !== "" ? String(z.menge).replace(".", ",") : "",
    einheit: String(z.einheit || ""),
    name: String(z.name || ""),
  })).filter((z) => z.name.trim());
  if (!r.zutaten.length) r.zutaten = [leereZutat()];
  r.schritte = textListe(j.schritte).map((s) => s.trim()).filter(Boolean);
  if (!r.schritte.length) r.schritte = [""];
  return r;
}

// XML-Rezept lokal einlesen (ohne API). Gibt null zurück, wenn nichts erkannt wird.
// Der DOMParser ist im Browser global vorhanden; Tests reichen einen eigenen hinein.
export function parseXmlLokal(text, Parser = globalThis.DOMParser) {
  try {
    // Fuehrende BOM/Leerzeichen entfernen – sonst verweigert der Browser-DOMParser die Deklaration
    const sauber = String(text).replace(/^\uFEFF/, "").replace(/^\s+(?=<\?xml)/, "").trim();
    const doc = new Parser().parseFromString(sauber, "text/xml");
    if (doc.querySelector("parsererror")) return null;
    const txt = (el) => (el && el.textContent ? el.textContent.trim() : "");
    const pick = (sels) => {
      for (const s of sels) { const el = doc.querySelector(s); if (txt(el)) return txt(el); }
      return "";
    };
    const attr = (el, n) => (el && el.getAttribute(n)) || "";
    // eigenen Textinhalt ohne den von Kind-Elementen einsammeln
    const eigenerText = (el) => !el ? "" : [...el.childNodes]
      .filter((k) => k.nodeType === 3 || k.nodeType === 4).map((k) => k.textContent).join("").trim();

    const titel = pick(["recipe > title", "rezept > titel", "title", "titel", "name"]);
    const beschreibung = pick(["rezept > beschreibung", "beschreibung", "description", "summary"]);
    const zutEls = [...doc.querySelectorAll("ingredient, zutat, ing")];
    const zutaten = zutEls.map((el) => {
      const sub = (n) => txt(el.querySelector(n)) || attr(el, n) || "";
      const menge = sub("amount") || sub("menge") || sub("qty") || sub("quantity");
      const einheit = sub("unit") || sub("einheit");
      // Name: eigenes Kind-Element, sonst der reine Textinhalt (bei Attribut-Mengen), sonst Attribut
      const name = txt(el.querySelector("item, name, food")) || eigenerText(el) || attr(el, "name") || txt(el);
      return { menge, einheit, name };
    }).filter((z) => z.name);

    const schrittEls = [...doc.querySelectorAll("step, schritt, instruction, direction")];
    let schritte = schrittEls.map((el) => {
      const titelEl = el.querySelector("titel, title");
      const titelAttr = attr(el, "titel") || attr(el, "title") || txt(titelEl);
      // Bei <titel> als Kind-Element nur den eigentlichen Text nehmen, sonst steht der Titel doppelt drin
      const t = titelEl ? eigenerText(el) || txt(el) : txt(el);
      // Schritt-Titel voranstellen, falls vorhanden und nicht schon im Text enthalten
      return titelAttr && !t.toLowerCase().startsWith(titelAttr.toLowerCase())
        ? titelAttr + ": " + t : t;
    }).filter(Boolean);
    if (!schritte.length) {
      const block = pick(["instructions", "zubereitung", "directions", "preparation"]);
      if (block) schritte = block.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    }
    const notizen = pick(["rezept > notizen", "notizen", "notes", "hinweis", "tipp"]);
    if (notizen) schritte.push("Notiz: " + notizen);

    const portionen = pick(["yield", "servings", "portionen", "portions"]);
    if (!titel && !zutaten.length) return null;
    return normalisiereImport({ titel, beschreibung, portionen, zutaten, schritte });
  } catch (e) { return null; }
}

/* ---------- Einkaufsliste: Zutaten zusammenfassen ---------- */
export function fasseZusammen(auswahl) {
  const map = new Map();
  for (const { rezept, portionen } of auswahl) {
    const faktor = (portionen || rezept.portionen || 1) / (rezept.portionen || 1);
    for (const z of rezept.zutaten) {
      const name = (z.name || "").trim();
      if (!name) continue;
      const einheit = (z.einheit || "").trim();
      const key = name.toLowerCase() + "|" + einheit.toLowerCase();
      const menge = z.menge !== null && z.menge !== undefined ? Number(z.menge) * faktor : null;
      if (map.has(key)) {
        const e = map.get(key);
        if (menge !== null) e.menge = (e.menge || 0) + menge;
        if (!e.quellen.includes(rezept.titel)) e.quellen.push(rezept.titel);
      } else {
        map.set(key, { key, name, einheit, menge, checked: false, quellen: [rezept.titel] });
      }
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/* ---------- Gemeinsame Liste (Live-Sync) ---------- */
// Felder, die eine "aendern"-Operation setzen darf (Key und Haken bleiben)
export const AENDERBARE_FELDER = ["name", "menge", "einheit", "notiz", "quellen"];

function artikelAendern(a, felder) {
  const neu = { ...a };
  for (const f of AENDERBARE_FELDER) if (f in felder) neu[f] = felder[f];
  return neu.name ? neu : a;
}

export function opsAnwenden(artikel, ops) {
  let neu = Array.isArray(artikel) ? [...artikel] : [];
  for (const op of ops || []) {
    if (!op || typeof op !== "object") continue;
    if (op.typ === "setzen" && Array.isArray(op.artikel)) neu = [...op.artikel];
    else if (op.typ === "leeren") neu = [];
    else if (op.typ === "ergaenzen" && op.artikel && op.artikel.name)
      neu = neu.some((a) => a.key === op.artikel.key)
        ? neu.map((a) => (a.key === op.artikel.key ? op.artikel : a))
        : [...neu, op.artikel];
    else if (op.typ === "aendern" && op.felder && typeof op.felder === "object")
      neu = neu.map((a) => (a.key === op.key ? artikelAendern(a, op.felder) : a));
    else if (op.typ === "haken")
      neu = neu.map((a) => a.key === op.key ? { ...a, checked: !!op.checked } : a);
    else if (op.typ === "entfernen") neu = neu.filter((a) => a.key !== op.key);
  }
  return neu;
}

/**
 * Übernimmt die Server-Antwort eines Abgleichs in den lokalen Einkaufs-Zustand.
 * `gesendet` = wie viele der ausstehenden Operationen mit der Anfrage rausgingen.
 * Operationen, die erst während der Anfrage dazukamen, bleiben ausstehend und
 * werden auf den Server-Stand erneut angewendet, damit sie nicht kurz verschwinden.
 */
export function abgleichUebernehmen(prev, listeId, gesendet, antwort) {
  if (!prev || !prev.sync || prev.sync.listeId !== listeId) return prev;
  if (!antwort || !Array.isArray(antwort.artikel)) return prev;
  const rest = (prev.sync.ausstehend || []).slice(gesendet);
  return {
    ...prev,
    artikel: opsAnwenden(antwort.artikel, rest),
    sync: { ...prev.sync, version: antwort.version, ausstehend: rest },
  };
}

/* ---------- Backup ---------- */
// Erkennt eine Backup-Datei (geparstes JSON). Gibt null zurück, wenn es keine ist.
export function leseBackup(j) {
  return istObjekt(j) && Array.isArray(j.rezepte) ? j : null;
}

/**
 * Führt ein Backup mit dem vorhandenen Bestand zusammen. Nichts Vorhandenes
 * verschwindet: Rezepte mit gleicher ID werden durch die Backup-Fassung ersetzt,
 * alle anderen bleiben. Kategorien werden vereinigt. Einkaufslisten aus dem Backup
 * kommen dazu, sofern es lokal keine Liste mit derselben ID gibt.
 */
export function backupZusammenfuehren(bestand, backup) {
  const importiert = backup.rezepte.map(normalisiereRezept);
  const map = new Map((bestand.rezepte || []).map((r) => [r.id, r]));
  for (const r of importiert) map.set(r.id, r);
  const ergebnis = {
    rezepte: [...map.values()],
    kategorien: bestand.kategorien || [],
    einkauf: bestand.einkauf || { listen: [] },
    anzahl: importiert.length,
  };
  if (Array.isArray(backup.kategorien)) {
    ergebnis.kategorien = [...new Set([...ergebnis.kategorien, ...textListe(backup.kategorien)])];
  }
  const lokal = ergebnis.einkauf.listen || [];
  const vorhanden = new Set(lokal.map((l) => l.id));
  const syncVorhanden = new Set(lokal.filter((l) => l.sync).map((l) => l.sync.listeId));
  const neu = normalisiereEinkauf(backup.einkauf).listen
    .filter((l) => (l.artikel.length || l.sync) && !vorhanden.has(l.id) && !(l.sync && syncVorhanden.has(l.sync.listeId)))
    .map((l) => (l.sync ? { ...l, sync: { ...l.sync, ausstehend: [] } } : l));
  if (neu.length) ergebnis.einkauf = { ...ergebnis.einkauf, listen: [...lokal, ...neu] };
  return ergebnis;
}
