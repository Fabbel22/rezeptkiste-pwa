/* ============================================================
   Rezeptkiste – reine Datenlogik ohne React und ohne Browser-Speicher.
   Liegt in einer eigenen Datei, damit die heiklen Stellen (Import,
   Migration, Sync, Backup) mit `npm test` geprüft werden können.
   ============================================================ */

import { opsAnwenden as protokolliere } from "../server/kern.mjs";
import { startEintraege, statistikErgaenzen } from "../server/statistik.mjs";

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
  schritte: [""], schrittZutaten: [],
  zutatenTags: [], kategorieTags: [], kategorien: [],
  backform: { typ: "", mass: "" }, naehrwerte: null,
  bewertung: 0, erstellt: Date.now(), bild: "",
  zeiten: { gesamt: null, koch: null, arbeit: null },
});

/* ---------- Zeitangaben ----------
   Gespeichert in Minuten: { gesamt, koch, arbeit }, jeweils Zahl oder null.
   Eingaben wie "20", "20 Minuten", "1 Std. 30 Min.", "1,5 h", "1:30" oder ISO "PT1H30M". */
export const ZEIT_FELDER = [["arbeit", "Arbeitszeit"], ["koch", "Koch-/Backzeit"], ["gesamt", "Gesamtdauer"]];

export function parseDauer(v) {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  const t = String(v).trim().toLowerCase();
  if (!t) return null;
  const iso = t.match(/^p(?:\d+d)?t?(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:\d+(?:\.\d+)?s)?$/);
  if (iso && (iso[1] || iso[2])) return Math.round((Number(iso[1] || 0) * 60) + Number(iso[2] || 0)) || null;
  const uhr = t.match(/^(\d+):(\d{1,2})(?:\s*(?:h|std\.?|stunden?))?$/);
  if (uhr) return (Number(uhr[1]) * 60 + Number(uhr[2])) || null;
  const zahl = "(\\d+(?:[.,]\\d+)?|[½¼¾])";
  const std = t.match(new RegExp(zahl + "\\s*(?:h\\b|std\\.?|stunden?)"));
  const min = t.match(new RegExp(zahl + "\\s*(?:m\\b|min\\.?|minuten?)"));
  if (std || min) {
    // "1 Std. 10": die Zahl nach den Stunden ohne Einheit sind Minuten
    const rest = std && !min ? t.slice(std.index + std[0].length).match(/^\s*(\d+)\s*$/) : null;
    const m = (std ? parseNum(std[1]) * 60 : 0) + (min ? parseNum(min[1]) : rest ? Number(rest[1]) : 0);
    return m > 0 ? Math.round(m) : null;
  }
  const nur = parseNum(t);
  return nur && nur > 0 ? Math.round(nur) : null; // reine Zahl = Minuten
}

/** 45 -> "45 Min.", 90 -> "1 Std. 30 Min.", 120 -> "2 Std." */
export function fmtDauer(min) {
  const m = parseDauer(min);
  if (!m) return "";
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return r + " Min.";
  return h + " Std." + (r ? " " + r + " Min." : "");
}

export function normalisiereZeiten(z) {
  const x = istObjekt(z) ? z : {};
  return { gesamt: parseDauer(x.gesamt), koch: parseDauer(x.koch), arbeit: parseDauer(x.arbeit) };
}

/** Gesamtdauer: angegeben, sonst Arbeits- plus Kochzeit (falls bekannt). */
export function gesamtDauer(r) {
  const z = normalisiereZeiten(r && r.zeiten);
  if (z.gesamt) return z.gesamt;
  return (z.arbeit || 0) + (z.koch || 0) || null;
}

/* ---------- Titelbild ----------
   Das Bild liegt als verkleinertes JPEG (Data-URL) direkt im Rezept, damit es
   offline da ist und im Backup mitreist. localStorage fasst nur wenige MB,
   deshalb wird beim Speichern verkleinert und komprimiert (siehe app.jsx). */
export const BILD_MAX_KANTE = 960;
export const BILD_MAX_ZEICHEN = 220_000; // ca. 160 KB Bilddaten pro Rezept

/** Nur Data-URLs von Rasterbildern werden übernommen (kein SVG, keine fremden Links). */
export function istBildDaten(s) {
  return typeof s === "string" && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s);
}

/** Zielgröße beim Verkleinern: längste Kante höchstens `max`, nie vergrößern. */
export function bildMasse(breite, hoehe, max = BILD_MAX_KANTE) {
  const b = Math.max(1, Math.round(Number(breite) || 1));
  const h = Math.max(1, Math.round(Number(hoehe) || 1));
  const f = Math.min(1, max / Math.max(b, h));
  return { breite: Math.max(1, Math.round(b * f)), hoehe: Math.max(1, Math.round(h * f)) };
}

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
  Object.assign(x, schritteMitZutaten(r.schritte, r.schrittZutaten, x.zutaten));
  x.zutatenTags = textListe(r.zutatenTags);
  x.kategorieTags = textListe(r.kategorieTags);
  x.kategorien = textListe(r.kategorien);
  x.backform = istObjekt(r.backform)
    ? { typ: r.backform.typ || "", mass: String(r.backform.mass || "") }
    : { typ: "", mass: "" };
  x.naehrwerte = istObjekt(r.naehrwerte) ? r.naehrwerte : null;
  x.bewertung = Number(r.bewertung) || 0;
  x.erstellt = Number(r.erstellt) || Date.now();
  x.bild = istBildDaten(r.bild) ? r.bild : "";
  x.zeiten = normalisiereZeiten(r.zeiten);
  return x;
}

/* ---------- Einkaufslisten ----------
   Schema 3: mehrere Listen, { listen: [{ id, name, artikel, sync, erstellt, geaendert, inaktiv? }] }.
   Bis Schema 2 gab es genau eine Liste { artikel, sync } – sie wird zur ersten Liste.
   `inaktiv: true` legt eine Liste beiseite: Sie bleibt erhalten (und geteilte Listen
   bleiben im Abgleich), zählt aber nicht beim Badge, nicht im Schnellzugriff und wird
   nicht als Ziel für Zutaten aus Rezepten angeboten. Fehlt das Feld, ist die Liste aktiv. */
export const ALTE_LISTE_ID = "einkauf";

const bereinigeArtikelListe = (a) => (Array.isArray(a) ? a : []).filter((x) => istObjekt(x) && x.name);

const normalisiereStatistik = (s) =>
  istObjekt(s) && Array.isArray(s.zeilen) && Array.isArray(s.marken) ? s : null;

export function normalisiereListe(l) {
  if (!istObjekt(l)) l = {};
  const { inaktiv, ...rest } = l;
  return {
    ...rest,
    id: l.id ? String(l.id) : uid(),
    name: String(l.name || "").trim() || "Einkaufsliste",
    artikel: bereinigeArtikelListe(l.artikel),
    sync: istObjekt(l.sync) && l.sync.listeId ? l.sync : null,
    statistik: normalisiereStatistik(l.statistik),
    erstellt: Number(l.erstellt) || 0,
    geaendert: Number(l.geaendert) || 0,
    ...(inaktiv === true ? { inaktiv: true } : {}),
  };
}

export const listeIstAktiv = (l) => !!l && l.inaktiv !== true;
export const aktiveListen = (einkauf) => ((einkauf && einkauf.listen) || []).filter(listeIstAktiv);
export const inaktiveListen = (einkauf) => ((einkauf && einkauf.listen) || []).filter((l) => !listeIstAktiv(l));

/** Setzt eine Liste aktiv oder inaktiv. Aktiv heißt: das Feld `inaktiv` fehlt. */
export function listeAktivSetzen(einkauf, id, aktiv) {
  return listeAktualisieren(einkauf, id, (l) => {
    const { inaktiv, ...rest } = l;
    return aktiv ? rest : { ...rest, inaktiv: true };
  });
}

// In eigenen Listen zählt die App selbst, auf dem Gerät gibt es nur eine Person
const ICH = { art: "geraet", name: "Du" };

export const neueEinkaufsliste = (name, extra = {}) => {
  const jetzt = Date.now();
  const l = normalisiereListe({ id: uid(), name, artikel: [], sync: null, erstellt: jetzt, geaendert: jetzt, ...extra });
  return l.sync || l.statistik ? l : { ...l, statistik: statistikErgaenzen(null, startEintraege(l.artikel), ICH, jetzt) };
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

/** Offene Artikel aller aktiven Listen (für das Badge im Einkaufs-Tab). */
export const offeneArtikel = (einkauf) =>
  aktiveListen(einkauf).reduce((n, l) => n + l.artikel.filter((a) => !a.checked).length, 0);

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
 * `rezepte` an der Operation landet im Verlauf geteilter Listen („Rezept „Pizza“: Mehl, Hefe“).
 */
export function zutatenHinzufuegenOps(bestehend, neue) {
  const ops = [];
  const nachKey = new Map((bestehend || []).map((a) => [a.key, a]));
  for (const n of neue || []) {
    const alt = nachKey.get(n.key);
    const rezepte = (n.quellen || []).filter(Boolean);
    const herkunft = rezepte.length ? { rezepte } : {};
    if (!alt) { ops.push({ typ: "ergaenzen", artikel: n, ...herkunft }); continue; }
    const menge = alt.menge === null || alt.menge === undefined
      ? n.menge
      : (n.menge === null || n.menge === undefined ? alt.menge : Number(alt.menge) + Number(n.menge));
    const quellen = [...new Set([...(alt.quellen || []), ...(n.quellen || [])])];
    ops.push({ typ: "aendern", key: alt.key, felder: { menge, quellen }, ...herkunft });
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
  Object.assign(r, schritteMitZutaten(j.schritte, j.schrittZutaten, r.zutaten, { ohneLeere: true }));
  if (!r.zutaten.length) r.zutaten = [leereZutat()];
  if (!r.schritte.length) r.schritte = [""];
  // Schlagwörter & Nährwerte, falls die Quelle sie mitliefert (z.B. XML-Import)
  const tags = (a) => [...new Set(textListe(a).map((t) => t.trim()).filter(Boolean))];
  r.zutatenTags = tags(j.zutatenTags);
  r.kategorieTags = tags(j.kategorieTags);
  if (istObjekt(j.naehrwerte) && istObjekt(j.naehrwerte.proPortion)) r.naehrwerte = j.naehrwerte;
  // Titelbild aus einer geteilten Rezeptdatei
  if (istBildDaten(j.bild)) r.bild = j.bild;
  r.zeiten = normalisiereZeiten(j.zeiten);
  return r;
}

// Nährwert-Bezeichnung (z.B. "davon gesättigt") auf den internen Schlüssel abbilden.
// Reihenfolge ist wichtig: "gesättigte Fettsäuren" enthält "fett", "Kohlenhydrate davon Zucker"
// enthält "kohlenhydrat" – die spezielleren Begriffe also zuerst prüfen.
export function nwSchluessel(bez) {
  const s = String(bez || "").toLowerCase();
  if (/\bkj\b/.test(s) && !s.includes("kcal")) return ""; // Kilojoule nicht als kcal übernehmen
  if (s.includes("brennwert") || s.includes("energie") || s.includes("kcal") || s.includes("kalor") || s.includes("energy")) return "kcal";
  if (s.includes("gesätt") || s.includes("gesaett") || s.includes("saturat")) return "gesaettigt";
  if (s.includes("zucker") || s.includes("sugar")) return "zucker";
  if (s.includes("kohlenhydrat") || s.includes("carb")) return "kohlenhydrate";
  if (s.includes("eiweiß") || s.includes("eiweiss") || s.includes("protein")) return "eiweiss";
  if (s.includes("ballaststoff") || s.includes("faser") || s.includes("fiber") || s.includes("fibre")) return "ballaststoffe";
  if (s.includes("fett") || s.includes("fat")) return "fett";
  if (s.includes("salz") || s.includes("salt") || s.includes("natrium")) return "salz";
  return "";
}

// XML-Rezept lokal einlesen (ohne API). Gibt null zurück, wenn nichts erkannt wird.
// Enthält die Datei mehrere Rezepte, kommt das erste zurück (alle: parseXmlRezepte).
// Der DOMParser ist im Browser global vorhanden; Tests reichen einen eigenen hinein.
export function parseXmlLokal(text, Parser = globalThis.DOMParser) {
  return parseXmlRezepte(text, Parser)[0] || null;
}

// Alle Rezepte einer XML-Datei lokal einlesen. Eine Datei darf ein einzelnes Rezept
// enthalten oder eine Liste, z.B. <rezepte><rezept>…</rezept><rezept>…</rezept></rezepte>
// (auch <recipes>/<cookbook> mit <recipe>). Gibt [] zurück, wenn nichts erkannt wird.
export function parseXmlRezepte(text, Parser = globalThis.DOMParser) {
  try {
    // Fuehrende BOM/Leerzeichen entfernen – sonst verweigert der Browser-DOMParser die Deklaration
    const sauber = String(text).replace(/^\uFEFF/, "").replace(/^\s+(?=<\?xml)/, "").trim();
    const doc = new Parser().parseFromString(sauber, "text/xml");
    if (doc.querySelector("parsererror")) return [];
    // Oberste Rezept-Elemente (verschachtelte zählen nicht extra)
    const istRezept = (el) => el && ["rezept", "recipe"].includes(String(el.localName || el.nodeName).toLowerCase());
    const oberste = [...doc.querySelectorAll("rezept, recipe")].filter((el) => {
      for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) if (istRezept(p)) return false;
      return true;
    });
    // Ein oder kein Rezept-Element: das ganze Dokument lesen (wie bisher, auch für fremde Formate)
    const bereiche = oberste.length > 1 ? oberste : [doc];
    return bereiche.map(rezeptAusXml).filter(Boolean);
  } catch (e) { return []; }
}

// Ein Rezept aus einem Bereich (Dokument oder Rezept-Element) lesen, null wenn nichts drin ist.
// Titelbild aus einem XML-Element lesen. Gibt "" zurück, wenn nichts Gültiges drinsteht.
// <bild>data:image/jpeg;base64,…</bild> oder <bild typ="image/jpeg">reines Base64</bild>.
// Zeilenumbrüche im Base64 sind erlaubt. Links und SVG werden nicht übernommen (istBildDaten).
function bildAusXml(el) {
  if (!el) return "";
  const roh = String(el.textContent || "").replace(/\s+/g, "");
  if (!roh) return "";
  if (roh.startsWith("data:")) return istBildDaten(roh) ? roh : "";
  let typ = String(el.getAttribute("typ") || el.getAttribute("type") || el.getAttribute("mime") || "image/jpeg").trim().toLowerCase();
  if (typ === "jpg" || typ === "image/jpg") typ = "image/jpeg";
  if (!typ.includes("/")) typ = "image/" + typ;
  const daten = "data:" + typ + ";base64," + roh;
  return istBildDaten(daten) ? daten : "";
}

function rezeptAusXml(doc) {
  try {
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
    const ZUTAT = "ingredient, zutat, ing";
    const SCHRITT = "step, schritt, instruction, direction";
    const lesZutat = (el) => {
      const sub = (n) => txt(el.querySelector(n)) || attr(el, n) || "";
      const menge = sub("amount") || sub("menge") || sub("qty") || sub("quantity");
      const einheit = sub("unit") || sub("einheit");
      // Name: eigenes Kind-Element, sonst der reine Textinhalt (bei Attribut-Mengen), sonst Attribut
      const name = txt(el.querySelector("item, name, food")) || eigenerText(el) || attr(el, "name") || txt(el);
      return { menge, einheit, name };
    };
    const lesZutaten = (els) => els.map(lesZutat).filter((z) => z.name);
    // <zutat> innerhalb eines <schritt> sagt, was dieser Schritt braucht, und gehört nicht in die Gesamtliste
    let zutaten = lesZutaten([...doc.querySelectorAll(ZUTAT)].filter((el) => !el.closest(SCHRITT)));

    const schrittEls = [...doc.querySelectorAll(SCHRITT)];
    let schritte = schrittEls.map((schrittEl) => {
      const eigene = lesZutaten([...schrittEl.querySelectorAll(ZUTAT)]);
      let el = schrittEl;
      if (eigene.length) {
        el = schrittEl.cloneNode(true); // Text ohne die Zutaten lesen
        for (const z of [...el.querySelectorAll(ZUTAT)]) z.parentNode.removeChild(z);
      }
      const titelEl = el.querySelector("titel, title");
      const titelAttr = attr(el, "titel") || attr(el, "title") || txt(titelEl);
      // Bei <titel> als Kind-Element nur den eigentlichen Text nehmen, sonst steht der Titel doppelt drin
      const t = titelEl ? eigenerText(el) || txt(el) : txt(el);
      // Schritt-Titel voranstellen, falls vorhanden und nicht schon im Text enthalten
      const text = titelAttr && !t.toLowerCase().startsWith(titelAttr.toLowerCase())
        ? titelAttr + ": " + t : t;
      return eigene.length ? { text: text.replace(/\s+/g, " "), zutaten: eigene } : text;
    }).filter((x) => (typeof x === "string" ? x : x.text));
    // Zutaten stehen nur in den Schritten: Gesamtliste daraus zusammenrechnen
    if (!zutaten.length) zutaten = zutatenAusSchritten(schritte);
    if (!schritte.length) {
      const block = pick(["instructions", "zubereitung", "directions", "preparation"]);
      if (block) schritte = block.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    }
    const notizen = pick(["rezept > notizen", "notizen", "notes", "hinweis", "tipp"]);
    if (notizen) schritte.push("Notiz: " + notizen);

    const portionen = pick(["yield", "servings", "portionen", "portions"]);

    // Zeiten (optional). <zubereitungszeit> aus älteren Dateien gilt als Gesamtdauer.
    const zeiten = {
      gesamt: pick(["gesamtzeit", "gesamtdauer", "dauer", "totaltime", "totalTime", "total_time", "zubereitungszeit"]),
      koch: pick(["kochzeit", "backzeit", "cooktime", "cookTime", "cook_time"]),
      arbeit: pick(["arbeitszeit", "vorbereitungszeit", "preptime", "prepTime", "prep_time"]),
    };

    // Schlagwörter (optional): Kategorien -> kategorieTags, Hauptzutaten -> zutatenTags
    const liste = (sel) => [...doc.querySelectorAll(sel)].map(txt).filter(Boolean);
    const kategorieTags = [
      ...liste("schlagwoerter kategorien schlagwort"),
      ...liste("categories category"),
      ...liste("keywords keyword"),
    ];
    const zutatenTags = liste("schlagwoerter hauptzutaten schlagwort");

    // Nährwerte (optional): <naehrwert bezeichnung="…" pro_portion="…" einheit="…"/>
    let naehrwerte = null;
    const nwEls = [...doc.querySelectorAll("naehrwerte naehrwert, nutrition nutrient")];
    if (nwEls.length) {
      const proPortion = {};
      for (const el of nwEls) {
        const bez = attr(el, "bezeichnung") || attr(el, "name") || txt(el.querySelector("bezeichnung, name"));
        const k = nwSchluessel(bez);
        if (!k) continue;
        const wertEl = el.querySelector("pro_portion, wert, value");
        const zahl = parseNum(attr(el, "pro_portion") || attr(el, "proPortion") || attr(el, "wert")
          || attr(el, "value") || txt(wertEl) || eigenerText(el));
        if (zahl !== null) proPortion[k] = zahl;
      }
      if (Object.keys(proPortion).length) {
        const huelle = doc.querySelector("naehrwerte, nutrition");
        naehrwerte = { proPortion, pro100g: null, hinweis: attr(huelle, "hinweis"), stand: Date.now(), quelle: "import" };
      }
    }

    const bild = bildAusXml(doc.querySelector("bild, titelbild, foto, image"));

    if (!titel && !zutaten.length) return null;
    return normalisiereImport({ titel, beschreibung, portionen, zutaten, schritte, zutatenTags, kategorieTags, naehrwerte, zeiten, bild });
  } catch (e) { return null; }
}

/* ---------- Sammel-Import: mehrere Rezepte auf einmal ---------- */
// Vergleichsschlüssel für Titel: Groß/Klein, Leerzeichen und Satzzeichen egal
export function titelSchluessel(titel) {
  return String(titel || "").toLowerCase().normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

/**
 * Bewertet importierte Rezepte gegen den Bestand. Jeder Eintrag bekommt einen Status:
 * "neu", "vorhanden" (gleicher Titel schon in der Rezeptkiste), "doppelt" (kam in
 * dieser Auswahl schon einmal vor) oder "unvollstaendig" (kein Titel oder keine Zutat).
 * Vorausgewählt sind nur die neuen.
 */
export function importUebersicht(rezepte, bestand = []) {
  const vorhanden = new Set((bestand || []).map((r) => titelSchluessel(r && r.titel)).filter(Boolean));
  const gesehen = new Set();
  return (rezepte || []).map((rezept) => {
    const k = titelSchluessel(rezept && rezept.titel);
    const hatZutat = !!(rezept && Array.isArray(rezept.zutaten) && rezept.zutaten.some((z) => z && String(z.name || "").trim()));
    let status = "neu";
    if (!k || !hatZutat) status = "unvollstaendig";
    else if (vorhanden.has(k)) status = "vorhanden";
    else if (gesehen.has(k)) status = "doppelt";
    if (k) gesehen.add(k);
    return { rezept, status, ausgewaehlt: status === "neu" };
  });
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
export const AENDERBARE_FELDER = ["name", "menge", "einheit", "notiz", "kategorie", "quellen"];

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
 * Ändert eine Liste auf dem Gerät. Geteilte Listen merken sich die Operationen zum Senden und
 * werden auf dem Server gezählt, eigene Listen zählen ihre Statistik hier.
 */
export function listeMitOps(l, ops, jetzt = Date.now()) {
  const neu = { ...l, artikel: opsAnwenden(l.artikel, ops), geaendert: jetzt };
  if (l.sync) return { ...neu, sync: { ...l.sync, ausstehend: [...(l.sync.ausstehend || []), ...ops] } };
  const eintraege = [];
  protokolliere(l.artikel, ops, (e) => eintraege.push(e));
  return { ...neu, statistik: statistikErgaenzen(l.statistik, eintraege, ICH, jetzt) };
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
    .map((l) => (l.sync ? { ...l, sync: { ...l.sync, ausstehend: [] } } : l))
    // Die Statistik hängt am Konto und am Gerät; aus dem Backup würde sie doppelt zählen
    .map((l) => ({ ...l, statistik: null }));
  if (neu.length) ergebnis.einkauf = { ...ergebnis.einkauf, listen: [...lokal, ...neu] };
  return ergebnis;
}

/* ---------- Kategorien der Einkaufsliste ----------
   Reihenfolge = typischer Weg durch den Supermarkt. Eine Kategorie wird zuerst
   über die eigene Wortliste geraten (offline), Unbekanntes optional über
   Open Food Facts (siehe kategorieAusOpenFoodFacts). */
export const KATEGORIEN = [
  { id: "obst", name: "Obst" },
  { id: "gemuese", name: "Gemüse & Kräuter" },
  { id: "brot", name: "Brot & Backwaren" },
  { id: "milch", name: "Milch, Käse & Eier" },
  { id: "fleisch", name: "Fleisch, Wurst & Fisch" },
  { id: "tk", name: "Tiefkühl" },
  { id: "vorrat", name: "Vorrat & Konserven" },
  { id: "wuerzen", name: "Gewürze, Öl & Saucen" },
  { id: "suesses", name: "Süßes & Snacks" },
  { id: "getraenke", name: "Getränke" },
  { id: "drogerie", name: "Drogerie & Haushalt" },
  { id: "sonstiges", name: "Sonstiges" },
];
const KATEGORIE_IDS = new Set(KATEGORIEN.map((k) => k.id));
export const istKategorie = (id) => KATEGORIE_IDS.has(id);

// Wortstämme je Kategorie. "=" vorne heißt: nur als ganzes Wort (sonst trifft "ei" auch "Brei").
const WOERTER = {
  obst: "apfel äpfel birne banane orange mandarine clementine zitrone limette grapefruit kiwi mango ananas traube trauben erdbeere himbeere heidelbeere blaubeere brombeere johannisbeere stachelbeere kirsche pflaume zwetschge aprikose pfirsich nektarine melone wassermelone feige granatapfel papaya maracuja passionsfrucht litschi physalis rhabarber beeren obst avocado datteln",
  gemuese: "tomate tomaten kartoffel kartoffeln zwiebel zwiebeln schalotte knoblauch karotte möhre möhren rüebli paprika gurke zucchini aubergine brokkoli broccoli blumenkohl kohl kohlrabi rotkohl weißkohl spitzkohl wirsing grünkohl rosenkohl spinat salat rucola feldsalat eisberg lauch porree sellerie fenchel spargel pilze champignon champignons pfifferling kürbis rote_bete bete radieschen rettich ingwer chili peperoni mais erbsen bohnen zuckerschoten pastinake süßkartoffel rübe frühlingszwiebel lauchzwiebel petersilie schnittlauch basilikum koriander dill minze thymian rosmarin salbei oregano kräuter kresse gemüse artischocke okra mangold",
  brot: "brot brötchen semmel toast baguette ciabatta croissant brezel laugenbrezel bagel wrap tortilla fladenbrot knäckebrot zwieback kuchen torte muffin hefezopf",
  milch: "milch vollmilch joghurt jogurt quark skyr sahne schmand crème_fraîche creme_fraiche saure_sahne butter margarine käse gouda emmentaler mozzarella parmesan feta hirtenkäse frischkäse mascarpone ricotta camembert brie halloumi bergkäse cheddar reibekäse =ei =eier buttermilch kefir pudding milchreis schlagsahne kochsahne",
  fleisch: "fleisch hackfleisch hack rind rinder schwein hähnchen huhn hühnchen pute putenbrust ente lamm kalb gulasch schnitzel steak filet braten wurst würstchen bratwurst salami schinken speck bacon chorizo leberwurst aufschnitt lachs thunfisch fisch forelle kabeljau seelachs garnelen shrimps krabben muscheln hering =hähnchenbrust",
  tk: "=tk tiefkühl tiefgekühlt tiefgefroren gefroren fischstäbchen eis eiscreme pommes kroketten tiefkühlpizza rahmspinat",
  vorrat: "nudeln pasta spaghetti penne fusilli tagliatelle lasagne makkaroni reis basmati risotto couscous bulgur quinoa linsen kichererbsen haferflocken müsli cornflakes mehl zucker puderzucker backpulver hefe trockenhefe vanillezucker stärke speisestärke grieß dose konserve tomatenmark passierte_tomaten dosentomaten kokosmilch brühe gemüsebrühe fond paniermehl semmelbrösel honig marmelade konfitüre nutella erdnussbutter nüsse mandeln walnüsse haselnüsse cashew sonnenblumenkerne kerne rosinen trockenobst",
  wuerzen: "salz pfeffer gewürz paprikapulver curry kurkuma zimt muskat kreuzkümmel kümmel oregano_getrocknet chiliflocken öl olivenöl rapsöl sonnenblumenöl sesamöl essig balsamico senf ketchup mayo mayonnaise sojasauce sojasoße sauce soße pesto dressing sambal sriracha tahini worcestershire",
  suesses: "schokolade schoki keks kekse plätzchen chips gummibärchen bonbons süßigkeiten riegel müsliriegel popcorn salzstangen cracker erdnüsse lakritz praline",
  getraenke: "wasser mineralwasser sprudel saft apfelsaft orangensaft schorle limo limonade cola bier wein sekt prosecco kaffee espresso tee kakao smoothie eistee energy",
  drogerie: "spülmittel spültabs geschirrspüler waschmittel weichspüler klopapier toilettenpapier küchenrolle küchenpapier taschentücher zahnpasta zahnbürste zahnseide shampoo duschgel seife deo deodorant creme sonnencreme rasierer windeln tampons binden wattepads müllbeutel mülltüten alufolie frischhaltefolie backpapier gefrierbeutel schwamm putzmittel reiniger allzweckreiniger glasreiniger entkalker batterien glühbirne kerzen servietten",
};
const STAEMME = Object.entries(WOERTER).flatMap(([kat, s]) => s.split(/\s+/).filter(Boolean).map((w) => ({
  kat, ganz: w.startsWith("="), wort: w.replace(/^=/, "").replace(/_/g, " "),
})));
const ENDUNGEN = ["", "n", "en", "e", "s", "es", "er", "nen", "chen"];

// Zerlegt einen Namen in Kleinbuchstaben-Wörter (Satzzeichen und Bindestriche trennen)
function zerlege(name) {
  const text = " " + String(name || "").toLowerCase().replace(/[()[\],.;:/+&!?"„“-]+/g, " ").replace(/\s+/g, " ").trim() + " ";
  return { text, woerter: text.trim() ? text.trim().split(" ") : [] };
}

// Wie gut passt ein Stamm zum Namen? 0 = gar nicht.
function trefferPunkte({ text, woerter }, s) {
  if (s.wort.includes(" ")) return text.includes(" " + s.wort) ? 200 + s.wort.length : 0; // Wortgruppen wie "passierte tomaten"
  if (s.ganz) return woerter.includes(s.wort) ? 150 + s.wort.length : 0;
  let p = 0;
  for (const w of woerter) {
    const i = w.lastIndexOf(s.wort);
    if (i < 0) continue;
    // Am Wortende (deutsches Kompositum: das letzte Glied bestimmt die Sache) zählt mehr als am Anfang
    const rest = w.slice(i + s.wort.length);
    if (ENDUNGEN.includes(rest)) p = Math.max(p, 100 + s.wort.length + (i === 0 ? 1 : 0));
    else if (i === 0 && s.wort.length >= 4) p = Math.max(p, s.wort.length);
  }
  return p;
}

// Merkt sich Ergebnisse der Wortlisten-Suche je Name. Die Listen werden oft neu gezeichnet,
// die Suche über alle Wortstämme muss dabei nicht jedes Mal neu laufen.
const NAMEN_MAX = 2000;
function jeName(fn) {
  const cache = new Map();
  return (name) => {
    const k = String(name || "");
    if (cache.has(k)) return cache.get(k);
    if (cache.size >= NAMEN_MAX) cache.clear();
    const wert = fn(k);
    cache.set(k, wert);
    return wert;
  };
}

/** Rät die Kategorie eines Eintrags aus seinem Namen. Gibt null zurück, wenn nichts passt. */
export const kategorieRaten = jeName((name) => {
  const z = zerlege(name);
  if (!z.woerter.length) return null;
  let beste = null, punkte = 0;
  for (const s of STAEMME) {
    let p = trefferPunkte(z, s);
    // Tiefkühl-Kennzeichen schlagen alles andere ("Spinat TK", "TK-Erbsen")
    if (p && s.kat === "tk" && (s.ganz || /tiefk|gefro|tiefge/.test(s.wort))) p += 1000;
    if (p > punkte) { punkte = p; beste = s.kat; }
  }
  return beste;
});

/* ---------- Icons der Einträge (Emoji, offline) ----------
   Erst ein Emoji zum Wort, sonst das Emoji der Kategorie. */
const KATEGORIE_EMOJI = {
  obst: "🍎", gemuese: "🥦", brot: "🍞", milch: "🧀", fleisch: "🥩", tk: "🧊", vorrat: "🥫",
  wuerzen: "🧂", suesses: "🍫", getraenke: "🥤", drogerie: "🧴", sonstiges: "🛒",
};
const EMOJI_WOERTER = {
  "🍎": "apfel äpfel", "🍐": "birne", "🍌": "banane", "🍊": "orange mandarine clementine", "🍋": "zitrone limette",
  "🥝": "kiwi", "🥭": "mango", "🍍": "ananas", "🍇": "traube trauben weintraube", "🍓": "erdbeere",
  "🫐": "heidelbeere blaubeere beeren", "🍒": "kirsche", "🍑": "pfirsich nektarine aprikose", "🍈": "melone",
  "🍉": "wassermelone", "🥑": "avocado", "🥥": "kokos kokosmilch kokosnuss",
  "🍅": "tomate tomaten tomatenmark passierte_tomaten", "🥔": "kartoffel kartoffeln", "🍠": "süßkartoffel",
  "🧅": "zwiebel zwiebeln schalotte", "🧄": "knoblauch", "🥕": "karotte möhre möhren rüebli", "🫑": "paprika",
  "🥒": "gurke zucchini", "🍆": "aubergine", "🥦": "brokkoli broccoli", "🥬": "salat kohl spinat mangold rucola wirsing",
  "🌽": "mais", "🫛": "erbsen zuckerschoten", "🫘": "bohnen kidneybohnen linsen kichererbsen", "🍄": "pilze champignon champignons pfifferling",
  "🌶️": "chili peperoni", "🫚": "ingwer", "🌿": "petersilie schnittlauch basilikum koriander dill minze thymian rosmarin salbei kräuter",
  "🎃": "kürbis", "🍞": "brot toast", "🥖": "baguette ciabatta", "🥐": "croissant", "🥨": "brezel laugenbrezel",
  "🥯": "bagel", "🫓": "fladenbrot wrap tortilla", "🍰": "kuchen torte", "🧁": "muffin",
  "🥛": "milch vollmilch hafermilch buttermilch sahne schlagsahne kochsahne", "🧀": "käse gouda emmentaler mozzarella parmesan feta camembert brie halloumi",
  "🧈": "butter margarine", "🥚": "=ei =eier", "🍦": "eis eiscreme", "🍨": "joghurt jogurt quark skyr pudding",
  "🥩": "fleisch rind steak schnitzel braten gulasch", "🍗": "hähnchen huhn hühnchen pute ente", "🥓": "speck bacon schinken",
  "🌭": "wurst würstchen bratwurst salami", "🐟": "fisch lachs forelle kabeljau seelachs thunfisch hering fischstäbchen",
  "🦐": "garnelen shrimps krabben", "🍝": "nudeln pasta spaghetti penne fusilli tagliatelle lasagne makkaroni",
  "🍚": "reis basmati risotto", "🌾": "mehl grieß haferflocken müsli", "🥣": "cornflakes", "🍬": "zucker bonbons gummibärchen süßigkeiten",
  "🍯": "honig", "🫙": "marmelade konfitüre pesto", "🥜": "nüsse erdnüsse erdnussbutter mandeln walnüsse haselnüsse cashew",
  "🍲": "brühe gemüsebrühe fond", "🧂": "salz pfeffer gewürz paprikapulver curry kurkuma zimt muskat kreuzkümmel", "🫒": "öl olivenöl rapsöl sonnenblumenöl oliven",
  "🍶": "essig balsamico sojasauce sojasoße", "🥫": "dose konserve ketchup", "🍫": "schokolade schoki nutella kakao",
  "🍪": "keks kekse plätzchen", "🍿": "popcorn", "🍟": "pommes chips",
  "💧": "wasser mineralwasser sprudel", "🧃": "saft apfelsaft orangensaft schorle", "🥤": "cola limo limonade eistee",
  "🍺": "bier", "🍷": "wein", "🍾": "sekt prosecco", "☕": "kaffee espresso", "🍵": "tee",
  "🧻": "klopapier toilettenpapier küchenrolle küchenpapier", "🪥": "zahnpasta zahnbürste", "🧼": "seife spülmittel putzmittel reiniger",
  "🧴": "shampoo duschgel creme sonnencreme deo deodorant", "🧺": "waschmittel weichspüler", "🗑️": "müllbeutel mülltüten",
  "🧽": "schwamm", "🔋": "batterien", "💡": "glühbirne", "🕯️": "kerzen", "🧷": "windeln",
};
const EMOJI_STAEMME = Object.entries(EMOJI_WOERTER).flatMap(([emoji, s]) => s.split(/\s+/).filter(Boolean).map((w) => ({
  emoji, ganz: w.startsWith("="), wort: w.replace(/^=/, "").replace(/_/g, " "),
})));

const emojiZumWort = jeName((name) => {
  const z = zerlege(name);
  let beste = null, punkte = 0;
  for (const s of EMOJI_STAEMME) {
    const p = trefferPunkte(z, s);
    if (p > punkte) { punkte = p; beste = s.emoji; }
  }
  return beste;
});

/** Emoji für einen Eintrag: passend zum Wort, sonst das der Kategorie. */
export const emojiVon = (a, nachschlagen) =>
  emojiZumWort(a && a.name) || KATEGORIE_EMOJI[kategorieVon(a, nachschlagen)];

/** Kategorie, unter der ein Eintrag angezeigt wird: eigene Wahl, sonst Wortliste,
    sonst nachgeschlagen (Open-Food-Facts-Cache), sonst "sonstiges". */
export const kategorieVon = (a, nachschlagen) =>
  (a && istKategorie(a.kategorie) ? a.kategorie
    : kategorieRaten(a && a.name) || (nachschlagen && a && nachschlagen(a.name))) || "sonstiges";

/** Offene Einträge nach Kategorien gruppiert, in Laden-Reihenfolge; leere Gruppen fallen weg. */
export function nachKategorien(artikel, nachschlagen) {
  const gruppen = new Map(KATEGORIEN.map((k) => [k.id, []]));
  for (const a of artikel || []) gruppen.get(kategorieVon(a, nachschlagen)).push(a);
  return KATEGORIEN.map((k) => ({ ...k, artikel: gruppen.get(k.id) })).filter((g) => g.artikel.length);
}

// Open-Food-Facts-Kategorien → unsere Kategorien. Reihenfolge zählt: "Tiefkühl" vor "Gemüse",
// Getränke vor Obst (Saft), Konserven vor Gemüse (Dosenmais).
const OFF_REGELN = [
  ["tk", ["en:frozen-foods", "en:frozen-desserts", "en:ice-creams", "en:frozen-vegetables", "en:frozen-fishes", "en:frozen-pizzas"]],
  ["getraenke", ["en:beverages", "en:waters", "en:soft-drinks", "en:coffees", "en:teas", "en:alcoholic-beverages", "en:juices-and-nectars"]],
  ["vorrat", ["en:canned-foods", "en:pastas", "en:rices", "en:legumes", "en:flours", "en:sugars", "en:breakfast-cereals",
    "en:cereals-and-their-products", "en:spreads", "en:honeys", "en:jams", "en:nuts", "en:dried-fruits", "en:broths"]],
  ["milch", ["en:dairies", "en:cheeses", "en:yogurts", "en:milks", "en:butters", "en:creams", "en:eggs", "en:dairy-desserts"]],
  ["fleisch", ["en:meats", "en:prepared-meats", "en:sausages", "en:hams", "en:poultries", "en:fishes", "en:seafood", "en:fishes-and-their-products"]],
  ["brot", ["en:breads", "en:pastries", "en:viennoiseries", "en:cakes", "en:crackers-appetizers"]],
  ["suesses", ["en:sweet-snacks", "en:salty-snacks", "en:chocolates", "en:confectioneries", "en:biscuits", "en:candies", "en:chips-and-fries", "en:snacks", "en:cocoa-and-its-products"]],
  ["wuerzen", ["en:condiments", "en:sauces", "en:spices", "en:vegetable-oils", "en:fats", "en:vinegars", "en:salts", "en:mustards", "en:ketchup"]],
  ["obst", ["en:fruits", "en:fresh-fruits", "en:tropical-fruits"]],
  ["gemuese", ["en:vegetables", "en:fresh-vegetables", "en:potatoes", "en:herbs", "en:mushrooms"]],
];

/** Kategorie eines Open-Food-Facts-Produkts (Feld "categories" bzw. "categories_tags"), oder null. */
export function kategorieAusTags(tags) {
  const t = new Set(Array.isArray(tags) ? tags : []);
  for (const [kat, liste] of OFF_REGELN) if (liste.some((x) => t.has(x))) return kat;
  return null;
}

/**
 * Wertet eine Suchantwort von Open Food Facts aus (search.openfoodfacts.org: "hits",
 * world.openfoodfacts.org: "products"). Die häufigste Kategorie der Treffer gewinnt,
 * aber nur, wenn sie mindestens 40 % der zuordenbaren Treffer stellt.
 */
export function kategorieAusOpenFoodFacts(antwort) {
  const produkte = (antwort && (antwort.hits || antwort.products)) || [];
  const zaehler = new Map();
  let gesamt = 0;
  for (const p of produkte) {
    const k = kategorieAusTags(p && (p.categories || p.categories_tags));
    if (!k) continue;
    gesamt++;
    zaehler.set(k, (zaehler.get(k) || 0) + 1);
  }
  let beste = null, n = 0;
  for (const [k, c] of zaehler) if (c > n) { beste = k; n = c; }
  return beste && n / gesamt >= 0.4 ? beste : null;
}

/* ---------- Startseite: Zufallsauswahl, zuletzt angesehen, Begrüßung ---------- */

/** Alle Schlagwörter eines Rezepts (eigene Kategorien, Kategorie- und Zutaten-Tags). */
export const alleTagsVon = (r) => [...(r.kategorien || []), ...(r.kategorieTags || []), ...(r.zutatenTags || [])];

/**
 * Wählt zufällig `anzahl` verschiedene Rezepte aus, die alle gewählten Schlagwörter tragen.
 * Rezepte aus `ausser` (z. B. der aktuelle Vorschlag) kommen nur dran, wenn sonst zu wenige übrig sind,
 * damit „Neu würfeln“ wirklich etwas anderes zeigt. `zufall` ist für Tests austauschbar.
 */
export function zufallsRezepte(rezepte, { anzahl = 1, tags = [], ausser = [], zufall = Math.random } = {}) {
  const passend = (rezepte || []).filter((r) => r && r.id && tags.every((t) => alleTagsVon(r).includes(t)));
  const raus = new Set(ausser);
  const frisch = passend.filter((r) => !raus.has(r.id));
  const ziehen = (topf, n) => {
    const a = [...topf];
    const k = Math.min(n, a.length);
    for (let i = 0; i < k; i++) {
      const j = i + Math.floor(zufall() * (a.length - i));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, k);
  };
  const auswahl = ziehen(frisch, anzahl);
  if (auswahl.length < anzahl) {
    auswahl.push(...ziehen(passend.filter((r) => raus.has(r.id)), anzahl - auswahl.length));
  }
  return auswahl;
}

/** Die häufigsten Schlagwörter über alle Rezepte, für die Filter-Chips der Startseite. */
export function haeufigeTags(rezepte, max = 8) {
  const zaehler = new Map();
  for (const r of rezepte || []) {
    for (const t of new Set(alleTagsVon(r))) zaehler.set(t, (zaehler.get(t) || 0) + 1);
  }
  return [...zaehler]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de"))
    .slice(0, max)
    .map(([t]) => t);
}

/** Setzt ein gerade geöffnetes Rezept an den Anfang der Verlaufsliste (ohne Doppelte). */
export const zuletztMerken = (liste, id, max = 8) =>
  id ? [id, ...(Array.isArray(liste) ? liste : []).filter((x) => x !== id)].slice(0, max) : liste;

/** Begrüßung und passende Frage zur Tageszeit (Stunde 0–23). */
export function begruessung(stunde) {
  if (stunde >= 5 && stunde < 11) return { gruss: "Guten Morgen", frage: "Worauf hast du heute Lust?" };
  if (stunde >= 11 && stunde < 14) return { gruss: "Mahlzeit", frage: "Was kommt heute Mittag auf den Tisch?" };
  if (stunde >= 14 && stunde < 18) return { gruss: "Hallo", frage: "Schon eine Idee fürs Abendessen?" };
  if (stunde >= 18 && stunde < 23) return { gruss: "Guten Abend", frage: "Was kochst du heute Abend?" };
  return { gruss: "Noch wach?", frage: "Wie wär's mit einer Idee für morgen?" };
}

/** Die Einkaufsliste für den Schnellzugriff: zuletzt geänderte aktive Liste mit offenen Artikeln. */
export function aktiveEinkaufsliste(einkauf) {
  const listen = aktiveListen(einkauf).filter((l) => l.artikel.some((a) => !a.checked));
  return listen.sort((a, b) => (b.geaendert || 0) - (a.geaendert || 0))[0] || null;
}

/* ---------- Einstellungen der Rezeptliste ----------
   Gelten nur auf diesem Gerät (localStorage), wie die Darstellung der Einkaufslisten. */
export const REZEPT_SORTIERUNGEN = [
  ["neu", "Neueste zuerst"],
  ["alt", "Älteste zuerst"],
  ["bewertung", "Beste Bewertung"],
  ["az", "A–Z"],
  ["za", "Z–A"],
  ["dauer", "Schnellste zuerst"],
];
const SORT_IDS = new Set(REZEPT_SORTIERUNGEN.map(([id]) => id));

export const STANDARD_REZEPTANSICHT = {
  sort: "neu", ansicht: "kacheln", bilder: true, beschreibung: true, tags: true, zeiten: true,
};

/** Bereinigt gespeicherte Einstellungen; Unbekanntes fällt auf den Standard zurück. */
export function normalisiereRezeptAnsicht(e) {
  const x = istObjekt(e) ? e : {};
  const bool = (k) => (typeof x[k] === "boolean" ? x[k] : STANDARD_REZEPTANSICHT[k]);
  return {
    sort: SORT_IDS.has(x.sort) ? x.sort : STANDARD_REZEPTANSICHT.sort,
    ansicht: x.ansicht === "liste" ? "liste" : "kacheln",
    bilder: bool("bilder"),
    beschreibung: bool("beschreibung"),
    tags: bool("tags"),
    zeiten: bool("zeiten"),
  };
}

/** Sortiert eine Kopie der Rezepte; bei Gleichstand entscheidet der Titel. */
export function sortiereRezepte(rezepte, sort = "neu") {
  const titel = (a, b) => (a.titel || "").localeCompare(b.titel || "", "de");
  const vergleich = {
    neu: (a, b) => (b.erstellt || 0) - (a.erstellt || 0) || titel(a, b),
    alt: (a, b) => (a.erstellt || 0) - (b.erstellt || 0) || titel(a, b),
    bewertung: (a, b) => (b.bewertung || 0) - (a.bewertung || 0) || titel(a, b),
    az: titel,
    za: (a, b) => titel(b, a),
    // ohne Zeitangabe ans Ende
    dauer: (a, b) => (gesamtDauer(a) || Infinity) - (gesamtDauer(b) || Infinity) || titel(a, b),
  }[sort] || ((a, b) => (b.erstellt || 0) - (a.erstellt || 0));
  return [...(rezepte || [])].sort(vergleich);
}

/* ---------- Verlauf einer geteilten Liste ---------- */
const FELD_LABEL = { name: "Name", menge: "Menge", einheit: "Einheit", notiz: "Notiz", kategorie: "Kategorie", quellen: "Rezepte" };
/** Rezepte, mit denen ein Eintrag auf die Liste kam (leer, wenn von Hand geändert). */
const rezepteAus = (e) => (e && Array.isArray(e.rezepte) ? e.rezepte : []);
const rezeptLabel = (titel) => "Rezept „" + titel + "“";
const eintraegeText = (n) => n === 1 ? "1 Eintrag" : (n || 0) + " Einträge";

/** Ein Historien-Eintrag vom Sync-Server als Text: { wer, geraet, was, artikel }.
    geraet = true heißt: nur ein ungeprüfter Gerätename, kein angemeldetes Konto. */
export function verlaufZeile(e) {
  const a = (e && e.akteur) || {};
  const wer = a.art === "konto" || a.art === "geraet" ? String(a.name || "").trim() || "Jemand" : "Jemand";
  const artikel = String((e && e.name) || "");
  let was;
  switch (e && e.typ) {
    case "erstellen": was = "hat die Liste geteilt (" + eintraegeText(e.anzahl) + ")"; break;
    case "ergaenzen": was = e.vorhanden ? "hat {a} ergänzt" : "hat {a} hinzugefügt"; break;
    case "aendern": was = "hat {a} geändert" + (Array.isArray(e.felder) && e.felder.length
      ? " (" + e.felder.map(f => FELD_LABEL[f] || f).join(", ") + ")" : ""); break;
    case "haken": was = e.checked ? "hat {a} abgehakt" : "hat den Haken bei {a} entfernt"; break;
    case "entfernen": was = "hat {a} entfernt"; break;
    case "leeren": was = "hat die Liste geleert (" + eintraegeText(e.anzahl) + ")"; break;
    case "setzen": was = "hat die Liste ersetzt (" + eintraegeText(e.anzahl) + ")"; break;
    default: was = "hat die Liste geändert";
  }
  if (rezepteAus(e).length) was = "hat {a} aus " + rezepteAus(e).map((r) => "„" + r + "“").join(" und ") + " hinzugefügt";
  return { wer, geraet: a.art === "geraet", was, artikel };
}

const WOCHENTAGE = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const MONATE = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sep.", "Okt.", "Nov.", "Dez."];
const tagSchluessel = (d) => d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate();

/** Überschrift für einen Tag (lokale Zeit): „Heute“, „Gestern“ oder „Mo, 14. Dez.“ (mit Jahr, wenn nicht dieses). */
export function verlaufTag(zeit, jetzt = Date.now()) {
  const d = new Date(zeit), heute = new Date(jetzt);
  const gestern = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - 1);
  if (tagSchluessel(d) === tagSchluessel(heute)) return "Heute";
  if (tagSchluessel(d) === tagSchluessel(gestern)) return "Gestern";
  return WOCHENTAGE[d.getDay()] + ", " + d.getDate() + ". " + MONATE[d.getMonth()]
    + (d.getFullYear() !== heute.getFullYear() ? " " + d.getFullYear() : "");
}

/** Uhrzeit „14:05“ in lokaler Zeit. */
export function verlaufUhrzeit(zeit) {
  const d = new Date(zeit);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

/** Einträge (neueste zuerst) nach Tagen gruppieren: [{ tag, eintraege }]. */
export function verlaufNachTagen(eintraege, jetzt = Date.now()) {
  const gruppen = [];
  for (const e of eintraege || []) {
    const tag = verlaufTag(e.zeit, jetzt);
    const letzte = gruppen[gruppen.length - 1];
    if (letzte && letzte.tag === tag) letzte.eintraege.push(e);
    else gruppen.push({ tag, eintraege: [e] });
  }
  return gruppen;
}

/** So viel Zeit umfasst ein Block im Verlauf höchstens. */
export const VERLAUF_BLOCK_MS = 2 * 60 * 60 * 1000;
const EINZELN_IM_VERLAUF = new Set(["ergaenzen", "aendern", "haken", "entfernen"]);
const akteurSchluessel = (a) => !a ? "" : a.art === "konto" ? "k:" + (a.nutzer_id || a.name) : a.art === "geraet" ? "g:" + a.name : "";

/** Einträge eines Tages (neueste zuerst) zu Blöcken zusammenfassen: was eine Person innerhalb von zwei Stunden
    gemacht hat. Ändert zwischendurch jemand anderes etwas, steht das an seiner Stelle dazwischen und teilt den Block.
    Was die ganze Liste betrifft (teilen, leeren, ersetzen), steht für sich.
    Ergebnis: [{ eintraege, von, bis }], neueste zuerst. */
export function verlaufBloecke(eintraege) {
  const bloecke = [];
  let offen = null;
  for (const e of eintraege || []) {
    const einzeln = EINZELN_IM_VERLAUF.has(e.typ);
    const wer = akteurSchluessel(e.akteur);
    if (einzeln && offen && offen.wer === wer && offen.block.bis - e.zeit <= VERLAUF_BLOCK_MS) {
      offen.block.eintraege.push(e);
      offen.block.von = e.zeit;
      continue;
    }
    const block = { eintraege: [e], von: e.zeit, bis: e.zeit };
    bloecke.push(block);
    offen = einzeln ? { wer, block } : null;
  }
  return bloecke;
}

const VERLAUF_ARTEN = ["Hinzugefügt", "Ergänzt", "Geändert", "Abgehakt", "Haken entfernt", "Entfernt"];
const verlaufArten = (e) => rezepteAus(e).length ? rezepteAus(e).map(rezeptLabel) : [verlaufArt(e)];
const verlaufArt = (e) => e.typ === "ergaenzen" ? (e.vorhanden ? "Ergänzt" : "Hinzugefügt")
  : e.typ === "aendern" ? "Geändert" : e.typ === "haken" ? (e.checked ? "Abgehakt" : "Haken entfernt") : "Entfernt";

/** Alle Änderungen eines Blocks nach Rezept und Art, ältere zuerst: [{ label, eintraege: [{ nr, zeit, name, felder }] }].
    Anders als die Zusammenfassung lässt das nichts weg, auch keinen zurückgenommenen Haken. */
export function verlaufNachArt(eintraege) {
  const alle = [...(eintraege || [])].reverse();
  const rezepte = [...new Set(alle.flatMap((e) => rezepteAus(e).map(rezeptLabel)))];
  return [...rezepte, ...VERLAUF_ARTEN].map((label) => ({
    label,
    eintraege: alle.filter((e) => verlaufArten(e).includes(label)).map((e) => ({
      nr: e.nr, zeit: e.zeit, name: String(e.name || ""),
      felder: e.typ === "aendern" && !rezepteAus(e).length && Array.isArray(e.felder) ? e.felder.map((f) => FELD_LABEL[f] || f).join(", ") : "",
    })),
  })).filter((g) => g.eintraege.length);
}

/** Ein Block als kurze Zeilen: [{ label, artikel: ["Milch", …] }], Zutaten aus Rezepten zuerst. Jeder Artikel steht je Zeile einmal,
    in der Reihenfolge der Änderungen; bei Haken zählt nur der letzte Stand. */
export function verlaufZusammenfassung(eintraege) {
  const zeilen = { neu: new Map(), ergaenzt: new Map(), geaendert: new Map(), ab: new Map(), auf: new Map(), entfernt: new Map() };
  const rezepte = new Map();
  for (const e of [...(eintraege || [])].reverse()) {
    const key = e.key || e.name;
    const name = String(e.name || "");
    if (rezepteAus(e).length) {
      for (const r of rezepteAus(e)) {
        if (!rezepte.has(r)) rezepte.set(r, new Map());
        rezepte.get(r).set(key, name);
      }
    } else if (e.typ === "ergaenzen") zeilen[e.vorhanden ? "ergaenzt" : "neu"].set(key, name);
    else if (e.typ === "entfernen") zeilen.entfernt.set(key, name);
    else if (e.typ === "haken") {
      zeilen.ab.delete(key);
      zeilen.auf.delete(key);
      zeilen[e.checked ? "ab" : "auf"].set(key, name);
    } else if (e.typ === "aendern") {
      const felder = new Set([...(zeilen.geaendert.get(key)?.felder || []), ...(Array.isArray(e.felder) ? e.felder : [])]);
      zeilen.geaendert.set(key, { name, felder });
    }
  }
  const geaendert = [...zeilen.geaendert.values()].map(({ name, felder }) =>
    name + (felder.size ? " (" + [...felder].map((f) => FELD_LABEL[f] || f).join(", ") + ")" : ""));
  return [
    ...[...rezepte].map(([r, artikel]) => [rezeptLabel(r), [...artikel.values()]]),
    ["Hinzugefügt", [...zeilen.neu.values()]], ["Ergänzt", [...zeilen.ergaenzt.values()]], ["Geändert", geaendert],
    ["Abgehakt", [...zeilen.ab.values()]], ["Haken entfernt", [...zeilen.auf.values()]], ["Entfernt", [...zeilen.entfernt.values()]],
  ].filter(([, artikel]) => artikel.length).map(([label, artikel]) => ({ label, artikel }));
}

/** Gerätename für den Verlauf: wie der Server ihn bereinigt (ohne Steuerzeichen, max. 40 Zeichen). */
export function bereinigeGeraetename(name) {
  return String(name || "").replace(/\s+/g, " ").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "")
    .replace(/ +/g, " ").trim().slice(0, 40).trim();
}

/* ---------- Farben: eine Hauptfarbe für alles, einzelne Farben überschreibbar ---------- */

/** Standardfarben (müssen zu :root und DUNKEL in app.jsx passen). */
export const STANDARD_FARBEN = {
  hell: {
    "--bg": "#F3F5EE", "--karte": "#FFFFFF", "--tinte": "#232820", "--ton": "#6C7463",
    "--gruen": "#3D5A3E", "--gruen2": "#2E462F", "--gruen-tief": "#2E462F", "--honig": "#D99A1B", "--linie": "#DEE3D4", "--rot": "#A8442E",
    "--feld": "#FFFFFF", "--feldrand": "#CFD6C4", "--knopf": "#E7EBDD", "--gedimmt": "#9AA290", "--stern-aus": "#C9CFBD", "--haken-rand": "#B9C2AC",
    "--erledigt": "#F1F3EC", "--rot-rand": "#E0C4BB", "--kopf": "#3D5A3E", "--koch": "#2E462F", "--wuerfel": "#3D5A3E", "--kopf-text": "#FFFFFF",
    "--tag-bg": "#EDF1E4", "--tag-text": "#43503D", "--zutat-bg": "#FBF3DF", "--zutat-rand": "#EBDDB4", "--zutat-text": "#7A5A10",
    "--eigene-bg": "#E7ECE9", "--eigene-rand": "#CFD9D2", "--eigene-text": "#33534A",
  },
  dunkel: {
    "--bg": "#141813", "--karte": "#1D221B", "--tinte": "#E4E9DB", "--ton": "#A0A994",
    "--gruen": "#4A774C", "--gruen2": "#A9CFA3", "--gruen-tief": "#2E462F", "--honig": "#E0A83A", "--linie": "#2F372C", "--rot": "#D0664D",
    "--feld": "#232920", "--feldrand": "#3A4436", "--knopf": "#2A3127", "--gedimmt": "#6F7867", "--stern-aus": "#454E41", "--haken-rand": "#5A6553",
    "--erledigt": "#181D17", "--rot-rand": "#5A3329", "--kopf": "#1F2D20", "--koch": "#16241A", "--wuerfel": "#2F4A31", "--kopf-text": "#E9EFE1",
    "--tag-bg": "#263024", "--tag-text": "#C3D2B9", "--zutat-bg": "#33291A", "--zutat-rand": "#4D3E20", "--zutat-text": "#E6C67E",
    "--eigene-bg": "#1F2C29", "--eigene-rand": "#34463F", "--eigene-text": "#A9CBBE",
  },
};
export const STANDARD_HAUPTFARBE = "#3D5A3E";

/** Farben aus der Hauptfarbe: diese bekommen Farbton UND Sättigung der Hauptfarbe. */
const HAUPT_FAMILIE = ["--gruen", "--gruen2", "--gruen-tief", "--kopf", "--koch", "--wuerfel"];
/** Leicht getönte Grautöne: diese bekommen den Farbton der Hauptfarbe, behalten aber ihre zarte Sättigung (bei Grau werden sie neutral). */
const NEUTRAL_FAMILIE = ["--bg", "--tinte", "--ton", "--linie", "--feldrand", "--knopf", "--gedimmt", "--stern-aus",
  "--haken-rand", "--erledigt", "--tag-bg", "--tag-text", "--feld", "--karte"];

/** Farben, die man einzeln anpassen kann (Schlüssel = CSS-Variable). */
export const EINZELFARBEN = [
  ["--kopf", "Kopfleiste (sonst hell)"],
  ["--wuerfel", "„Was koche ich heute?“"],
  ["--gruen", "Knöpfe & Auswahl"],
  ["--honig", "Akzent (Hinweise, Zähler)"],
  ["--bg", "Hintergrund"],
  ["--karte", "Karten & Flächen"],
  ["--rot", "Löschen & Warnungen"],
];

/** Vorschläge für die Hauptfarbe. */
export const FARB_VORSCHLAEGE = [
  ["#3D5A3E", "Salbei (Standard)"], ["#2F5D7C", "Blau"], ["#1F6B68", "Petrol"], ["#7A2E3B", "Bordeaux"],
  ["#5B4485", "Lila"], ["#A0522D", "Terrakotta"], ["#8A6A12", "Senf"], ["#4A4F55", "Schiefer"],
];

const HEX = /^#[0-9a-f]{6}$/i;
/** "#abc" / "#AABBCC" -> "#aabbcc" oder null. */
export function normalisiereHex(wert) {
  let s = String(wert || "").trim();
  if (/^#[0-9a-f]{3}$/i.test(s)) s = "#" + s.slice(1).split("").map(c => c + c).join("");
  return HEX.test(s) ? s.toLowerCase() : null;
}
function hexZuRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbZuHex(r, g, b) { return "#" + [r, g, b].map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join(""); }
export function hexZuHsl(hex) {
  const [r, g, b] = hexZuRgb(hex).map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min, s = l > .5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function hslZuHex(h, s, l) {
  h = ((h % 360) + 360) % 360; s = Math.min(1, Math.max(0, s)); l = Math.min(1, Math.max(0, l));
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbZuHex(f(0) * 255, f(8) * 255, f(4) * 255);
}
/** Relative Helligkeit nach WCAG. */
function luminanz(hex) {
  return hexZuRgb(hex).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; })
    .reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
}
/** Kontrastverhältnis zweier Farben (1 bis 21). */
export function kontrast(a, b) {
  const [x, y] = [luminanz(a), luminanz(b)].sort((p, q) => q - p);
  return (x + .05) / (y + .05);
}
/** Farbe so lange abdunkeln bzw. aufhellen (je nach Grund), bis sie auf `grund` den Kontrast `min` erreicht. */
export function lesbarAuf(hex, grund, min = 4.5) {
  const [h, s, l0] = hexZuHsl(hex);
  const richtung = luminanz(grund) > .5 ? -1 : 1;
  let l = l0, f = hex;
  while (kontrast(f, grund) < min && l > 0 && l < 1) { l += richtung * .01; f = hslZuHex(h, s, l); }
  return f;
}
/** Gut lesbare Textfarbe (weiß oder dunkel) auf einem Hintergrund. */
export function textAuf(hex, dunkel = "#1B1F18") {
  return kontrast(hex, "#ffffff") >= kontrast(hex, dunkel) ? "#FFFFFF" : dunkel;
}

/** Gespeicherte Farbwahl bereinigen: { haupt, einzeln: { hell: {var: hex}, dunkel: {…} } }. */
export function normalisiereFarbwahl(w) {
  const haupt = normalisiereHex(w && w.haupt) || STANDARD_HAUPTFARBE.toLowerCase();
  const einzeln = { hell: {}, dunkel: {} };
  for (const modus of ["hell", "dunkel"]) {
    const quelle = (w && w.einzeln && w.einzeln[modus]) || {};
    for (const [v] of EINZELFARBEN) { const h = normalisiereHex(quelle[v]); if (h) einzeln[modus][v] = h; }
  }
  return { haupt, einzeln };
}
/** true, wenn nichts von den Standardfarben abweicht. */
export function istStandardFarbwahl(w) {
  const f = normalisiereFarbwahl(w);
  return f.haupt === STANDARD_HAUPTFARBE.toLowerCase()
    && !Object.keys(f.einzeln.hell).length && !Object.keys(f.einzeln.dunkel).length;
}

/**
 * Alle Farben für einen Modus ("hell"/"dunkel") aus der Farbwahl berechnen.
 * Die Helligkeit bleibt die der Standardfarben, damit Text überall lesbar bleibt;
 * Farbton und Sättigung kommen aus der Hauptfarbe. Ist die Hauptfarbe selbst gut
 * lesbar (hell: Helligkeit 18–42 %), wird sie im hellen Modus genau so verwendet.
 */
export function farbPalette(wahl, modus = "hell") {
  const { haupt, einzeln } = normalisiereFarbwahl(wahl);
  const basis = STANDARD_FARBEN[modus === "dunkel" ? "dunkel" : "hell"];
  const [h0, s0, l0] = hexZuHsl(STANDARD_HAUPTFARBE);
  const [h, s, l] = hexZuHsl(haupt);
  const k = s / s0;                                       // Sättigung relativ zum Standard-Grün
  const dl = modus === "dunkel" ? 0 : Math.min(.42, Math.max(.18, l)) - l0;
  const p = { ...basis };
  if (haupt !== STANDARD_HAUPTFARBE.toLowerCase()) {
    for (const v of HAUPT_FAMILIE) {
      const [hv, sv, lv] = hexZuHsl(basis[v]);
      p[v] = hslZuHex(h + (hv - h0), Math.min(sv * k, .78), lv + dl);
    }
    if (modus !== "dunkel") {
      // Kopf, Knöpfe und Würfel: genau die Hauptfarbe, notfalls so weit abgedunkelt, dass weiße Schrift lesbar ist
      p["--gruen"] = p["--kopf"] = p["--wuerfel"] = lesbarAuf(hslZuHex(h, Math.min(s, .78), l0 + dl), "#ffffff", 4.5);
      p["--gruen2"] = p["--gruen-tief"] = p["--koch"] = lesbarAuf(p["--gruen2"], "#ffffff", 7);
    } else {
      p["--gruen2"] = lesbarAuf(p["--gruen2"], basis["--karte"], 7);   // Schrift/Links auf dunklem Grund
    }
    for (const v of NEUTRAL_FAMILIE) {
      const [, sv, lv] = hexZuHsl(basis[v]);
      if (sv === 0) continue;                             // Weiß bleibt weiß
      p[v] = hslZuHex(h, sv * Math.min(1, k), lv);
    }
  }
  Object.assign(p, einzeln[modus === "dunkel" ? "dunkel" : "hell"]);
  p["--kopf-text"] = modus === "dunkel" && !einzeln.dunkel["--kopf"] ? basis["--kopf-text"] : textAuf(p["--kopf"]);
  // Die Kopfleiste ist normalerweise hell und durchscheinend; nur eine eigene Kopffarbe macht sie farbig
  const eigenerKopf = einzeln[modus === "dunkel" ? "dunkel" : "hell"]["--kopf"];
  if (eigenerKopf) { p["--kopf-bg"] = eigenerKopf; p["--kopf-fg"] = textAuf(eigenerKopf); }
  p["--auf-gruen"] = textAuf(p["--gruen"]);
  return p;
}

/** Farbe der Browser-/Statusleiste: eigene Kopffarbe, sonst die Kartenfarbe (Kopf ist hell). */
export function statusleistenFarbe(wahl, modus = "hell") {
  const p = farbPalette(wahl, modus);
  return p["--kopf-bg"] || p["--karte"];
}

/**
 * CSS, das die Standardfarben ersetzt (leer, wenn alles Standard ist).
 * Die Selektoren sind spezifischer als die in app.jsx, damit sie immer gewinnen.
 */
export function farbCss(wahl) {
  if (istStandardFarbwahl(wahl)) return "";
  const block = p => Object.entries(p).map(([k, v]) => `${k}:${v};`).join("");
  const hell = block(farbPalette(wahl, "hell")), dunkel = block(farbPalette(wahl, "dunkel"));
  return `:root:root{${hell}}`
    + `:root:root[data-theme="dunkel"]{${dunkel}}`
    + `@media (prefers-color-scheme:dark){:root:root:not([data-theme="hell"]){${dunkel}}}`;
}

/* ---------- Zutaten pro Schritt (Kochmodus) ----------
   Zwei Quellen: Ein Import kann je Schritt Zutaten mitliefern (rezept.schrittZutaten,
   gleiche Reihenfolge wie rezept.schritte). Fehlt das, werden sie im Schritttext erkannt.
   schrittZutaten[i] ist null (= Text-Erkennung) oder eine Liste { id, name, menge, einheit }:
   id verweist auf rezept.zutaten ("" = steht nicht in der Zutatenliste, z. B. Nudelwasser),
   menge null heißt: keine eigene Menge, es gilt die aus der Zutatenliste. */

// Wörter, die in Zutatennamen nur beschreiben und nichts über die Zutat selbst sagen
const SCHRITT_FUELLWOERTER = new Set([
  "frisch", "frische", "frischer", "frisches", "gerieben", "geriebener", "geriebene", "gehackt", "gehackte", "gewürfelt",
  "gewürfelte", "gepresst", "gepresste", "geschält", "geschälte", "getrocknet", "getrocknete", "gemahlen",
  "gemahlener", "passiert", "passierte", "fein", "feine", "grob", "groß", "große", "großer", "klein", "kleine", "kleiner", "rot", "rote",
  "roter", "rotes", "grün", "grüne", "grüner", "gelb", "gelbe", "weiß", "weiße", "weißer", "schwarz", "schwarzer", "braun", "brauner",
  "light", "mager", "magerer", "bio", "tk", "warm", "warme", "warmes", "kalt", "kalte", "kaltes", "reif", "reife", "ganze", "halbe",
  "natur", "dose", "dosen", "glas", "abgetropft", "aufgetaut", "optional", "oder", "und", "mit", "ohne", "für",
  "aus", "zum", "zur", "der", "die", "das", "den", "dem", "von", "nach", "plus", "etwas", "ca", "stück", "stücke",
  "scheibe", "scheiben", "streifen", "würfel", "würfeln", "ringen", "röschen", "stiften", "spalten", "halbiert", "geviertelt",
  "kühlregal", "packung", "päckchen", "becher", "bund", "prise", "beutel", "max", "fett", "edelsüß", "scharf", "mittelscharf", "zehe", "zehen",
]);
// Im Schritttext meint das meist das Zwischenergebnis oder etwas Allgemeines: „Sauce“ ist nicht die Sojasauce,
// „Tomatensauce“ nicht die Tomaten. Solche Wörter zählen nur, wenn die Zutat genauso heißt.
const NUR_GENAU = /(sauce|soße|suppe|teig|masse|mischung|füllung|wasser|gemüse|salat|pfanne|pulver|^lauch|^wein)$/;
// Aus Gemüsebrühe wird kein Gemüse, aus Tomatenmark keine Tomate
const EIGENES_PRODUKT = /(brühe|fond|mark|essig|sauce|soße|paste|mus|milch|öl)$/;

function schrittWoerter(text) {
  return String(text || "").normalize("NFC").toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
}
const ohneUmlaute = (w) => w.replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss");

// Kennwörter einer Zutat: die Hauptwörter des Namens, ohne Klammern, Füllwörter und Zusätze wie „zum Braten“
export function zutatKennwoerter(name) {
  const voll = String(name || "").normalize("NFC").replace(/\([^)]*\)?/g, " ");
  const gross = /\p{Lu}/u.test(voll);
  const woerter = voll.split(/[,;&/]/).flatMap((teil) => teil
    // Bei Bindestrich-Wörtern zählt nur der letzte Teil: Gyros-Gewürz → Gewürz, TK-Erbsen → Erbsen
    .replace(/\p{L}+-(?=\p{L})/gu, "")
    .replace(/(^|\s)(für|zum|zur|nach|in|aus|mit|ohne|von)\s.*$/i, " ")
    .split(/[^\p{L}]+/u)
    .filter((w) => w && (!gross || /^\p{Lu}/u.test(w))));
  return [...new Set(woerter.map((w) => w.toLowerCase())
    .filter((w) => (w.length >= 3 || w === "öl" || w === "ei") && !SCHRITT_FUELLWOERTER.has(w)))];
}

// Wie gut passt ein Wort aus dem Schritt zu einem Kennwort der Zutat?
// 2 = dasselbe Wort (auch Mehrzahl), 1 = zusammengesetztes Wort (Hähnchen ↔ Hähnchenbrustfilet), 0 = nein
function wortPasst(wort, kenn) {
  const w = ohneUmlaute(wort), k = ohneUmlaute(kenn);
  if (w === k) return 2;
  const ei = /^ei(er|ern)?$/;
  if (ei.test(w) || ei.test(k)) {
    if (ei.test(w) && ei.test(k)) return 2;
    return ei.test(k) && /^ei(gelb|weiss)e?n?$/.test(w) ? 1 : 0;
  }
  const [kurz, lang] = w.length < k.length ? [w, k] : [k, w];
  if (kurz.length >= 3 && lang.startsWith(kurz) && /^(e|n|s|en|er|ern)$/.test(lang.slice(kurz.length))) return 2;
  if (kurz.length >= 4 && kurz.length === lang.length - 1 && kurz.slice(0, -1) === lang.slice(0, -2) && /e$/.test(kurz) && /en$/.test(lang)) return 2;
  if (NUR_GENAU.test(wort)) return 0;
  if (w.length >= 4 && k.startsWith(w) && !EIGENES_PRODUKT.test(kenn)) return 1;    // Pute → Putenbrust, Knoblauch → Knoblauchzehen
  if ((w.length >= 4 || wort === "öl") && kenn.endsWith(wort)) return 1;            // Öl → Olivenöl
  if ((k.length >= 4 || kenn === "öl") && wort.endsWith(kenn)) return 1;            // Olivenöl → Öl
  // Gemeinsamer Wortstamm: Kartoffelspalten ↔ Kartoffeln, Zwiebelringe ↔ Zwiebel
  let n = 0;
  while (n < w.length && n < k.length && w[n] === k[n]) n++;
  return n >= 6 && n >= 0.75 * kurz.length && !EIGENES_PRODUKT.test(kenn) && !EIGENES_PRODUKT.test(wort) ? 1 : 0;
}

/**
 * Welche Zutaten werden in diesem Schritt erwähnt? Gibt die Zutaten in Rezept-Reihenfolge zurück.
 * Rein textbasiert, damit es für alle Rezepte funktioniert – auch für importierte und alte.
 * Je Wort zählt nur der beste Treffer: Stehen Zucker und Vanillezucker in der Liste, meint „Zucker“ den Zucker.
 */
export function zutatenImSchritt(schrittText, zutaten, mindestens = 1) {
  // „Cheddar-Sauce“ ist die fertige Sauce, nicht der Cheddar
  const text = String(schrittText || "").replace(/\p{L}+-(?=(sauce|soße|suppe|teig|masse|mischung|füllung)(?!\p{L}))/giu, "");
  const woerter = [...new Set(schrittWoerter(text))].filter((w) => w.length >= 2 && !SCHRITT_FUELLWOERTER.has(w));
  const liste = (zutaten || []).filter(istObjekt).map((z) => ({ z, kenn: zutatKennwoerter(z.name) }));
  const treffer = new Set();
  for (const w of woerter) {
    const stufen = liste.map(({ kenn }) => Math.max(0, ...kenn.map((k) => wortPasst(w, k))));
    const beste = Math.max(0, ...stufen);
    if (beste >= mindestens) stufen.forEach((s, i) => { if (s === beste) treffer.add(i); });
  }
  return liste.filter((_, i) => treffer.has(i)).map(({ z }) => z);
}

const gleicheEinheit = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

// Eine Zutatenangabe aus einem Schritt der Zutatenliste zuordnen
function schrittZutatZuordnen(e, zutaten) {
  const name = String(e.name || "").trim();
  let menge = parseNum(e.menge);
  let einheit = String(e.einheit || "").trim();
  let z = null;
  if (e.id) {
    z = zutaten.find((x) => x.id === e.id);
    if (!z) return null; // Zutat wurde aus dem Rezept gelöscht
  } else {
    const gleich = zutaten.filter((x) => titelSchluessel(x.name) === titelSchluessel(name));
    const moeglich = gleich.length ? gleich : zutatenImSchritt(name, zutaten, 2);
    // Zutat steht zweimal in der Liste (z. B. Zucker für Teig und Guss): die mit derselben Menge nehmen
    z = moeglich.find((x) => gleicheEinheit(x.einheit, einheit) && parseNum(x.menge) === menge) || moeglich[0] || null;
  }
  if (!z) return name ? { id: "", name, menge, einheit } : null;
  if (menge === null) einheit = "";
  else {
    if (!einheit) einheit = String(z.einheit || "");
    // Ganze Menge: nicht doppelt speichern, dann gilt eine spätere Änderung in der Zutatenliste auch hier
    if (gleicheEinheit(einheit, z.einheit) && menge === parseNum(z.menge)) { menge = null; einheit = ""; }
  }
  return { id: z.id, name: String(z.name || ""), menge, einheit };
}

/**
 * Bringt Schritte und ihre Zutaten in die gespeicherte Form { schritte, schrittZutaten }.
 * Ein Schritt ist ein Text oder { text, zutaten: [{ name, menge, einheit }] } (Import).
 * Beide Listen bleiben dabei gleich ausgerichtet, auch wenn leere Schritte wegfallen.
 */
export function schritteMitZutaten(schritte, schrittZutaten, zutaten, { ohneLeere = false } = {}) {
  const paare = (Array.isArray(schritte) ? schritte : [])
    .map((s, i) => (istObjekt(s)
      ? { text: String(s.text || ""), zut: s.zutaten }
      : { text: s === null || s === undefined ? null : String(s), zut: Array.isArray(schrittZutaten) ? schrittZutaten[i] : null }))
    .filter((p) => p.text !== null)
    .map((p) => (ohneLeere ? { ...p, text: p.text.trim() } : p))
    .filter((p) => !ohneLeere || p.text);
  const listen = paare.map(({ zut }) => {
    const l = (Array.isArray(zut) ? zut : []).filter(istObjekt).map((e) => schrittZutatZuordnen(e, zutaten || [])).filter(Boolean);
    return l.length ? l : null;
  });
  return { schritte: paare.map((p) => p.text), schrittZutaten: listen.some(Boolean) ? listen : [] };
}

/** Gesamtliste aus den Zutaten der Schritte: gleicher Name und gleiche Einheit wird addiert. */
export function zutatenAusSchritten(schritte) {
  const summe = new Map();
  for (const s of schritte) for (const z of (istObjekt(s) && s.zutaten) || []) {
    const key = titelSchluessel(z.name) + "|" + String(z.einheit || "").trim().toLowerCase();
    const alt = summe.get(key);
    if (!alt) { summe.set(key, { ...z }); continue; }
    const a = parseNum(alt.menge), b = parseNum(z.menge);
    if (b !== null) alt.menge = a === null ? z.menge : Math.round((a + b) * 100) / 100;
  }
  return [...summe.values()];
}

/**
 * Zutaten für jeden Schritt, fertig zum Anzeigen: je Schritt eine Liste { id, name, menge, einheit, gesamt }.
 * `gesamt: true` heißt, die Zutat kommt in mehreren Schritten vor und der Anteil ist unbekannt –
 * angezeigt wird dann die Menge für das ganze Rezept.
 */
export function zutatenJeSchritt(rezept) {
  const zutaten = ((rezept && rezept.zutaten) || []).filter((z) => String(z.name || "").trim());
  const nachId = new Map(zutaten.map((z) => [z.id, z]));
  const listen = (rezept && rezept.schrittZutaten) || [];
  const zugeordnet = new Set(listen.flatMap((l) => (l || []).map((e) => e.id)));
  const ergebnis = ((rezept && rezept.schritte) || []).map((text, i) => {
    const eigene = (listen[i] || []).filter((e) => !e.id || nachId.has(e.id));
    // Notizen nennen oft Varianten („150 g Erbsen unterrühren“), das ist kein Arbeitsschritt
    const erkannt = /^\s*notiz:/i.test(text) ? [] : zutatenImSchritt(text, zutaten);
    // Was der Import schon einem Schritt zugeordnet hat, wird bei anderen Schritten nicht noch einmal genannt
    const dazu = erkannt.filter((z) => !zugeordnet.has(z.id));
    return [
      ...eigene.map((e) => {
        const z = e.id ? nachId.get(e.id) : null;
        const ganz = z && e.menge === null;
        return {
          id: e.id, name: z ? z.name : e.name, ganz: !!ganz,
          menge: ganz ? parseNum(z.menge) : e.menge, einheit: ganz ? z.einheit : e.einheit,
        };
      }),
      ...dazu.map((z) => ({ id: z.id, name: z.name, ganz: true, menge: parseNum(z.menge), einheit: z.einheit })),
    ];
  });
  const anzahl = new Map();
  for (const l of ergebnis) for (const id of new Set(l.map((z) => z.id))) anzahl.set(id, (anzahl.get(id) || 0) + 1);
  return ergebnis.map((l) => l.map(({ ganz, ...z }) => ({ ...z, gesamt: ganz && z.menge !== null && anzahl.get(z.id) > 1 })));
}
