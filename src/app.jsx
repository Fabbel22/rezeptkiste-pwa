import React, { useState, useEffect, useMemo, useRef } from "react";

/* ============================================================
   REZEPTKISTE – Rezepte speichern, kochen, einkaufen
   ============================================================ */

/* ---------- Design ---------- */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&display=swap');
:root{
  --bg:#F3F5EE; --karte:#FFFFFF; --tinte:#232820; --ton:#6C7463;
  --gruen:#3D5A3E; --gruen2:#2E462F; --honig:#D99A1B; --linie:#DEE3D4; --rot:#A8442E;
}
*{box-sizing:border-box; -webkit-tap-highlight-color:transparent;}
.app{min-height:100vh;background:var(--bg);color:var(--tinte);
  font:16px/1.5 ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;padding-bottom:56px;}
.wrap{max-width:880px;margin:0 auto;padding:0 16px;}
.hdr{position:sticky;top:0;z-index:20;background:var(--gruen);color:#fff;box-shadow:0 2px 10px rgba(35,40,32,.18);}
.hdr .wrap{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding-top:10px;padding-bottom:10px;}
.brand{font-family:'Fraunces',serif;font-weight:700;font-size:22px;margin-right:auto;letter-spacing:.3px;}
.navbtn{background:transparent;border:1px solid rgba(255,255,255,.38);color:#fff;border-radius:999px;
  padding:7px 13px;font-size:13.5px;cursor:pointer;white-space:nowrap;}
.navbtn.on{background:#fff;color:var(--gruen2);border-color:#fff;font-weight:600;}
.navbtn.cta{background:var(--honig);border-color:var(--honig);color:#2B2005;font-weight:700;}
h1,h2,h3{font-family:'Fraunces',serif;font-weight:600;line-height:1.25;margin:0;}
h1{font-size:clamp(24px,4vw,32px);} h2{font-size:20px;} h3{font-size:17px;}
.ton{color:var(--ton);} .klein{font-size:13.5px;}
.karten{display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:18px;margin-top:18px;}
.karte{position:relative;background:var(--karte);border:1px solid var(--linie);border-radius:12px;padding:16px;
  cursor:pointer;box-shadow:0 1px 2px rgba(35,40,32,.05);transition:transform .12s ease,box-shadow .12s ease;text-align:left;}
.karte:hover{transform:translateY(-2px);box-shadow:0 6px 16px rgba(35,40,32,.10);}
.karte::before{content:"";position:absolute;top:-9px;left:18px;width:46px;height:14px;background:var(--karte);
  border:1px solid var(--linie);border-bottom:none;border-radius:7px 7px 0 0;}
.panel{background:var(--karte);border:1px solid var(--linie);border-radius:12px;padding:18px;margin-top:16px;}
.tag{display:inline-flex;align-items:center;gap:6px;background:#EDF1E4;border:1px solid var(--linie);color:#43503D;
  border-radius:6px;padding:2px 8px;font-size:11.5px;letter-spacing:.045em;text-transform:uppercase;font-weight:600;}
.tag.zutat{background:#FBF3DF;border-color:#EBDDB4;color:#7A5A10;}
.tag.eigene{background:#E7ECE9;border-color:#CFD9D2;color:#33534A;}
.tag button{border:none;background:none;color:inherit;cursor:pointer;font-size:13px;padding:0;line-height:1;}
.chip{border:1px solid var(--linie);background:#fff;color:var(--tinte);border-radius:999px;padding:6px 12px;
  font-size:13px;cursor:pointer;}
.chip.on{background:var(--gruen);border-color:var(--gruen);color:#fff;font-weight:600;}
.btn{border:none;border-radius:10px;padding:11px 16px;font-size:15px;font-weight:600;cursor:pointer;
  background:#E7EBDD;color:var(--tinte);}
.btn.primaer{background:var(--gruen);color:#fff;}
.btn.honig{background:var(--honig);color:#2B2005;}
.btn.gefahr{background:transparent;color:var(--rot);border:1px solid #E0C4BB;}
.btn.leise{background:transparent;border:1px solid var(--linie);}
.btn:disabled{opacity:.55;cursor:default;}
input,textarea,select{font:inherit;color:inherit;background:#fff;border:1px solid var(--linie);
  border-radius:9px;padding:9px 11px;width:100%;}
textarea{resize:vertical;}
input:focus,textarea:focus,select:focus,button:focus-visible{outline:2px solid var(--honig);outline-offset:1px;}
label.feld{display:block;font-size:13px;font-weight:600;color:var(--ton);margin:14px 0 5px;}
.zeile{display:flex;gap:8px;align-items:center;}
.sterne{display:inline-flex;gap:2px;}
.sterne button{background:none;border:none;cursor:pointer;font-size:22px;line-height:1;padding:1px;color:#C9CFBD;}
.sterne button.an{color:var(--honig);}
.sterne.klein button{font-size:15px;cursor:default;}
.leer{text-align:center;padding:52px 20px;color:var(--ton);}
.leer .icon{font-size:40px;margin-bottom:10px;}
.toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:var(--tinte);color:#fff;
  padding:11px 18px;border-radius:10px;font-size:14px;z-index:80;max-width:90vw;box-shadow:0 6px 20px rgba(0,0,0,.25);}
.busy{position:fixed;inset:0;background:rgba(35,40,32,.55);z-index:70;display:flex;align-items:center;justify-content:center;}
.busy .box{background:#fff;border-radius:14px;padding:26px 30px;text-align:center;max-width:320px;}
.spinner{width:30px;height:30px;border:3px solid var(--linie);border-top-color:var(--gruen);border-radius:50%;
  margin:0 auto 14px;animation:dreh 0.9s linear infinite;}
@keyframes dreh{to{transform:rotate(360deg)}}
.cook{position:fixed;inset:0;background:var(--gruen2);color:#F4F6EC;z-index:50;display:flex;flex-direction:column;}
.cook .balken{height:5px;background:rgba(255,255,255,.18);}
.cook .balken i{display:block;height:100%;background:var(--honig);transition:width .25s ease;}
.cook .kopf{display:flex;align-items:center;gap:10px;padding:12px 18px;}
.cook .num{font-family:'Fraunces',serif;font-weight:700;font-size:110px;line-height:1;opacity:.16;
  position:absolute;top:14px;right:22px;pointer-events:none;user-select:none;}
.cook .inhalt{flex:1;overflow:auto;padding:12px 22px 22px;max-width:760px;margin:0 auto;width:100%;position:relative;}
.cook .schritttext{font-size:clamp(20px,3.4vw,27px);line-height:1.55;font-family:'Fraunces',serif;font-weight:500;}
.cook .fuss{display:flex;gap:10px;padding:14px 16px calc(14px + env(safe-area-inset-bottom));}
.cook .fuss button{flex:1;font-size:17px;padding:15px;border-radius:12px;border:none;cursor:pointer;font-weight:700;}
.cook ul.mise{list-style:none;padding:0;margin:14px 0;}
.cook ul.mise li{padding:9px 0;border-bottom:1px solid rgba(255,255,255,.14);display:flex;gap:12px;font-size:17px;}
.cook ul.mise b{min-width:96px;color:#F2CE79;font-variant-numeric:tabular-nums;}
.portion{display:inline-flex;align-items:center;gap:4px;background:rgba(255,255,255,.12);border-radius:999px;padding:3px;}
.portion button{width:32px;height:32px;border-radius:50%;border:none;background:rgba(255,255,255,.16);
  color:inherit;font-size:18px;cursor:pointer;font-weight:700;}
.portion span{min-width:74px;text-align:center;font-size:14px;font-weight:600;}
.shopitem{display:flex;align-items:center;gap:12px;padding:11px 4px;border-bottom:1px solid var(--linie);}
.shopitem input[type=checkbox]{width:21px;height:21px;accent-color:var(--gruen);flex:none;}
.shopitem.done{opacity:.45;text-decoration:line-through;}
.shopitem b{font-variant-numeric:tabular-nums;min-width:88px;font-weight:600;}
.zutzeile{display:grid;grid-template-columns:78px 88px 1fr 36px;gap:7px;margin-bottom:7px;}
.schrittzeile{display:grid;grid-template-columns:28px 1fr 36px;gap:8px;margin-bottom:8px;align-items:start;}
.schrittzeile .nr{font-family:'Fraunces',serif;font-weight:700;color:var(--ton);padding-top:9px;text-align:right;}
.xbtn{border:1px solid var(--linie);background:#fff;color:var(--rot);border-radius:9px;cursor:pointer;font-size:16px;}
.tabelle{width:100%;border-collapse:collapse;margin-top:8px;}
.tabelle td{padding:8px 6px;border-bottom:1px solid var(--linie);vertical-align:top;}
.tabelle td:first-child{white-space:nowrap;font-weight:600;font-variant-numeric:tabular-nums;width:120px;}
.timerbox{margin-top:18px;display:inline-flex;align-items:center;gap:12px;background:rgba(255,255,255,.1);
  border-radius:12px;padding:10px 16px;}
.timerbox .zeit{font-variant-numeric:tabular-nums;font-size:26px;font-weight:700;font-family:'Fraunces',serif;}
.offline{background:#8A6A12;color:#fff;font-size:13.5px;padding:8px 14px;text-align:center;}
.punkt{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;vertical-align:baseline;}
.tabelle.nwt td:first-child{font-weight:500;white-space:normal;width:auto;}
.tabelle.nwt td+td{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;width:110px;}
.tabelle.nwt th{font-size:12px;color:var(--ton);padding:6px;font-weight:700;text-align:right;
  text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid var(--linie);}
@media (max-width:560px){ .zutzeile{grid-template-columns:64px 70px 1fr 34px;} }
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;}}
`;

/* ---------- Hilfsfunktionen ---------- */
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const parseNum = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isNaN(n) ? null : n;
};

const fmtMenge = (n) => {
  if (n === null || n === undefined || n === "") return "";
  const r = Math.round(Number(n) * 100) / 100;
  return r.toLocaleString("de-DE", { maximumFractionDigits: 2, useGrouping: false });
};

const leereZutat = () => ({ id: uid(), menge: "", einheit: "", name: "" });

const leeresRezept = () => ({
  id: uid(), titel: "", beschreibung: "", portionen: 4,
  zutaten: [leereZutat(), leereZutat(), leereZutat()],
  schritte: [""],
  zutatenTags: [], kategorieTags: [], kategorien: [],
  backform: { typ: "", mass: "" }, naehrwerte: null,
  bewertung: 0, erstellt: Date.now(),
});

/* ---------- Schema & Migration ---------- */
const SCHEMA_VERSION = 2;

function normalisiereRezept(r) {
  if (!r || typeof r !== "object") r = {};
  const x = { ...leeresRezept(), ...r };
  x.id = r.id || uid();
  x.titel = String(r.titel || "");
  x.beschreibung = String(r.beschreibung || "");
  x.portionen = parseNum(r.portionen) || 1;
  x.zutaten = (Array.isArray(r.zutaten) ? r.zutaten : []).map(z => ({
    id: z.id || uid(),
    menge: z.menge === "" || z.menge === null || z.menge === undefined
      ? null : (typeof z.menge === "number" ? z.menge : parseNum(z.menge)),
    einheit: String(z.einheit || ""),
    name: String(z.name || ""),
  }));
  x.schritte = (Array.isArray(r.schritte) ? r.schritte : []).map(String);
  x.zutatenTags = Array.isArray(r.zutatenTags) ? r.zutatenTags.map(String) : [];
  x.kategorieTags = Array.isArray(r.kategorieTags) ? r.kategorieTags.map(String) : [];
  x.kategorien = Array.isArray(r.kategorien) ? r.kategorien.map(String) : [];
  x.backform = r.backform && typeof r.backform === "object"
    ? { typ: r.backform.typ || "", mass: String(r.backform.mass || "") }
    : { typ: "", mass: "" };
  x.naehrwerte = r.naehrwerte && typeof r.naehrwerte === "object" ? r.naehrwerte : null;
  x.bewertung = Number(r.bewertung) || 0;
  x.erstellt = Number(r.erstellt) || Date.now();
  return x;
}

/* ---------- Persistenz (lokal auf dem Geraet, offline verfuegbar) ---------- */
const P = "rezeptkiste-";
async function ladeAlles() {
  const out = { rezepte: [], kategorien: [], einkauf: { artikel: [] } };
  for (const key of ["rezepte", "kategorien", "einkauf"]) {
    try { const v = localStorage.getItem(P + key); if (v) out[key] = JSON.parse(v); } catch (e) {}
  }
  // Migration: Daten aus aelteren App-Versionen auf das aktuelle Schema heben
  out.rezepte = (Array.isArray(out.rezepte) ? out.rezepte : []).map(normalisiereRezept);
  try { localStorage.setItem(P + "version", String(SCHEMA_VERSION)); } catch (e) {}
  return out;
}
async function speichere(key, wert) {
  try { localStorage.setItem(P + key, JSON.stringify(wert)); }
  catch (e) { console.error("Speichern fehlgeschlagen:", e); }
}
function ladeApiKey() { try { return localStorage.getItem(P + "apikey") || ""; } catch (e) { return ""; } }
function sichereApiKey(k) { try { localStorage.setItem(P + "apikey", k); } catch (e) {} }
function ladeSyncUrl() { try { return localStorage.getItem(P + "syncurl") || ""; } catch (e) { return ""; } }
function sichereSyncUrl(u) { try { localStorage.setItem(P + "syncurl", u); } catch (e) {} }
let API_KEY = ladeApiKey();

/* ---------- Claude-API ---------- */
async function frageClaude(content) {
  if (typeof navigator !== "undefined" && !navigator.onLine)
    throw new Error("du bist offline - KI-Funktionen brauchen eine Internetverbindung");
  if (!API_KEY)
    throw new Error("kein API-Key hinterlegt - trag ihn unter Einstellungen ein");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": API_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      messages: [{ role: "user", content }],
    }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || "API-Fehler");
  return (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n");
}

function parseJsonLoose(text) {
  const clean = text.replace(/```json|```/g, "").trim();
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  return JSON.parse(start >= 0 && end > start ? clean.slice(start, end + 1) : clean);
}

async function generiereTags(rezept) {
  const prompt =
    "Analysiere dieses Rezept und vergib deutsche Schlagwörter. Antworte NUR mit JSON, ohne Markdown, exakt in diesem Format:\n" +
    '{"zutatenTags": ["..."], "kategorieTags": ["..."]}\n\n' +
    'zutatenTags: die Hauptzutaten einzeln als Tag, konkret benannt (z.B. "Hackfleisch Rind", "Paprika", "Zwiebel"), maximal 8. Gewürze, Salz, Öl und Wasser weglassen.\n' +
    'kategorieTags: Küche, Gerichtsart und Eigenschaften (z.B. "italienisch", "vegetarisch", "schnell", "Hauptgericht", "Backen"), maximal 6.\n\n' +
    "Rezept: " + rezept.titel + "\n" +
    "Portionen: " + rezept.portionen + "\n" +
    "Zutaten: " + rezept.zutaten.map(z => [fmtMenge(z.menge), z.einheit, z.name].filter(Boolean).join(" ")).join("; ") + "\n" +
    "Zubereitung: " + rezept.schritte.join(" | ").slice(0, 1500);
  const text = await frageClaude(prompt);
  const j = parseJsonLoose(text);
  return {
    zutatenTags: Array.isArray(j.zutatenTags) ? j.zutatenTags.map(String) : [],
    kategorieTags: Array.isArray(j.kategorieTags) ? j.kategorieTags.map(String) : [],
  };
}

async function berechneNaehrwerte(rezept) {
  const prompt =
    "Schaetze die Naehrwerte fuer dieses Rezept so genau wie moeglich. Antworte NUR mit JSON, ohne Markdown, exakt in diesem Format:\n" +
    '{"proPortion":{"kcal":0,"fett":0,"gesaettigt":0,"kohlenhydrate":0,"zucker":0,"eiweiss":0,"ballaststoffe":0,"salz":0},' +
    '"pro100g":{"kcal":0,"fett":0,"gesaettigt":0,"kohlenhydrate":0,"zucker":0,"eiweiss":0,"ballaststoffe":0,"salz":0},"hinweis":""}\n' +
    "kcal als ganze Zahl, alle anderen Werte in Gramm mit maximal einer Nachkommastelle (Punkt als Dezimaltrennzeichen). " +
    "pro100g bezieht sich auf das fertige Gericht. hinweis nur fuellen, wenn die Schaetzung besonders unsicher ist (kurz, deutsch).\n\n" +
    "Rezept: " + rezept.titel + "\n" +
    "Portionen: " + rezept.portionen + "\n" +
    "Zutaten: " + rezept.zutaten.map(z => [fmtMenge(z.menge), z.einheit, z.name].filter(Boolean).join(" ")).join("; ");
  const j = parseJsonLoose(await frageClaude(prompt));
  if (!j.proPortion || typeof j.proPortion !== "object") throw new Error("Antwort unvollstaendig");
  return {
    proPortion: j.proPortion,
    pro100g: j.pro100g && typeof j.pro100g === "object" ? j.pro100g : null,
    hinweis: j.hinweis || "",
    stand: Date.now(),
  };
}

const EXTRAKT_PROMPT =
  "Extrahiere das Rezept aus diesem Dokument. Antworte NUR mit JSON, ohne Markdown, exakt in diesem Format:\n" +
  '{"titel":"...","beschreibung":"...","portionen":4,"zutaten":[{"menge":250,"einheit":"g","name":"Mehl"}],"schritte":["..."],"backform":{"typ":"","mass":""}}\n' +
  "Regeln: menge als Zahl mit Punkt als Dezimaltrennzeichen oder null, wenn keine Menge angegeben ist. " +
  'einheit leer lassen bei Stueckzahlen (z.B. 2 Eier -> menge 2, einheit "", name "Eier"). ' +
  "schritte als einzelne, vollstaendige Zubereitungsschritte. " +
  'backform.typ: "rund", "springform", "kasten" oder "blech", falls das Rezept eine Backform nennt, sonst leer; ' +
  "backform.mass: Durchmesser bzw. Laenge in cm als Zahl (ohne Einheit), sonst leer. Alles auf Deutsch.";

function dateiZuBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.onerror = () => rej(new Error("Datei konnte nicht gelesen werden"));
    r.readAsDataURL(file);
  });
}

async function extrahiereAusPdf(file) {
  const base64 = await dateiZuBase64(file);
  const text = await frageClaude([
    { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } },
    { type: "text", text: EXTRAKT_PROMPT },
  ]);
  return normalisiereImport(parseJsonLoose(text));
}

/* ---------- XML-Import: erst lokal parsen, sonst KI-Fallback ---------- */
function parseXmlLokal(text) {
  try {
    // Fuehrende BOM/Leerzeichen entfernen – sonst verweigert der Browser-DOMParser die Deklaration
    const sauber = String(text).replace(/^\uFEFF/, "").replace(/^\s+(?=<\?xml)/, "").trim();
    const doc = new DOMParser().parseFromString(sauber, "text/xml");
    if (doc.querySelector("parsererror")) return null;
    const txt = (el) => (el && el.textContent ? el.textContent.trim() : "");
    const pick = (sels) => {
      for (const s of sels) { const el = doc.querySelector(s); if (txt(el)) return txt(el); }
      return "";
    };
    const attr = (el, n) => (el && el.getAttribute(n)) || "";
    // eigenen Textinhalt ohne den von Kind-Elementen einsammeln
    const eigenerText = (el) => !el ? "" : [...el.childNodes]
      .filter(k => k.nodeType === 3).map(k => k.textContent).join("").trim();

    const titel = pick(["recipe > title", "rezept > titel", "title", "titel", "name"]);
    const beschreibung = pick(["rezept > beschreibung", "beschreibung", "description", "summary"]);
    const zutEls = [...doc.querySelectorAll("ingredient, zutat, ing")];
    const zutaten = zutEls.map(el => {
      const sub = (n) => txt(el.querySelector(n)) || attr(el, n) || "";
      const menge = sub("amount") || sub("menge") || sub("qty") || sub("quantity");
      const einheit = sub("unit") || sub("einheit");
      // Name: eigenes Kind-Element, sonst der reine Textinhalt (bei Attribut-Mengen), sonst Attribut
      let name = txt(el.querySelector("item, name, food")) || eigenerText(el) || attr(el, "name") || txt(el);
      return { menge, einheit, name };
    }).filter(z => z.name);

    const schrittEls = [...doc.querySelectorAll("step, schritt, instruction, direction")];
    let schritte = schrittEls.map(el => {
      const t = txt(el);
      const titelAttr = attr(el, "titel") || attr(el, "title") || txt(el.querySelector("titel, title"));
      // Schritt-Titel voranstellen, falls vorhanden und nicht schon im Text enthalten
      return titelAttr && !t.toLowerCase().startsWith(titelAttr.toLowerCase())
        ? titelAttr + ": " + t : t;
    }).filter(Boolean);
    if (!schritte.length) {
      const block = pick(["instructions", "zubereitung", "directions", "preparation"]);
      if (block) schritte = block.split(/\n+/).map(s => s.trim()).filter(Boolean);
    }
    const notizen = pick(["rezept > notizen", "notizen", "notes", "hinweis", "tipp"]);
    if (notizen) schritte.push("Notiz: " + notizen);

    const portionen = pick(["yield", "servings", "portionen", "portions"]);
    if (!titel && !zutaten.length) return null;
    return normalisiereImport({ titel, beschreibung, portionen, zutaten, schritte });
  } catch (e) { return null; }
}

async function extrahiereAusXml(file) {
  const text = await file.text();
  const lokal = parseXmlLokal(text);
  // Lokaler Parser hat Vorrang – laeuft ohne API, also auch offline.
  // Alles Brauchbare (Titel ODER mindestens eine benannte Zutat) wird direkt uebernommen.
  if (lokal && (lokal.titel.trim() || lokal.zutaten.some(z => z.name.trim()))) return lokal;
  // Nur wenn lokal gar nichts erkannt wurde UND ein API-Key hinterlegt ist, hilft die KI aus.
  if (!API_KEY) {
    throw new Error("Diese XML konnte lokal nicht gelesen werden und es ist kein API-Key hinterlegt. Prüfe das Format oder trag unter Einstellungen einen API-Key ein.");
  }
  const antwort = await frageClaude(EXTRAKT_PROMPT + "\n\nXML-Inhalt:\n" + text.slice(0, 12000));
  return normalisiereImport(parseJsonLoose(antwort));
}

function normalisiereImport(j) {
  const r = leeresRezept();
  r.titel = String(j.titel || j.title || "").trim();
  r.beschreibung = String(j.beschreibung || "").trim();
  r.portionen = parseNum(j.portionen) || 4;
  const bf = j.backform && typeof j.backform === "object" ? j.backform : {};
  r.backform = {
    typ: ["rund", "springform", "kasten", "blech"].includes(bf.typ) ? bf.typ : "",
    mass: bf.mass !== null && bf.mass !== undefined ? String(bf.mass) : "",
  };
  r.zutaten = (Array.isArray(j.zutaten) ? j.zutaten : []).map(z => ({
    id: uid(),
    menge: z.menge !== null && z.menge !== undefined && z.menge !== "" ? String(z.menge).replace(".", ",") : "",
    einheit: String(z.einheit || ""),
    name: String(z.name || ""),
  })).filter(z => z.name.trim());
  if (!r.zutaten.length) r.zutaten = [leereZutat()];
  r.schritte = (Array.isArray(j.schritte) ? j.schritte : []).map(s => String(s).trim()).filter(Boolean);
  if (!r.schritte.length) r.schritte = [""];
  return r;
}

/* ---------- Einkaufsliste: Zutaten zusammenfassen ---------- */
function fasseZusammen(auswahl) {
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
function opsAnwenden(artikel, ops) {
  let neu = Array.isArray(artikel) ? [...artikel] : [];
  for (const op of ops || []) {
    if (!op || typeof op !== "object") continue;
    if (op.typ === "setzen" && Array.isArray(op.artikel)) neu = [...op.artikel];
    else if (op.typ === "leeren") neu = [];
    else if (op.typ === "ergaenzen" && op.artikel && op.artikel.name)
      neu = [...neu.filter(a => a.key !== op.artikel.key), op.artikel];
    else if (op.typ === "haken")
      neu = neu.map(a => a.key === op.key ? { ...a, checked: !!op.checked } : a);
    else if (op.typ === "entfernen") neu = neu.filter(a => a.key !== op.key);
  }
  return neu;
}

function syncBasis(url) { return String(url || "").trim().replace(/\/+$/, ""); }

async function syncAnfrage(url, pfad, options) {
  const res = await fetch(syncBasis(url) + pfad, {
    headers: { "Content-Type": "application/json" }, ...options,
  });
  if (!res.ok) throw new Error("Server antwortet mit Status " + res.status);
  return res.json();
}
const erstelleListe = (url, artikel) =>
  syncAnfrage(url, "/api/listen", { method: "POST", body: JSON.stringify({ artikel }) });
const holeListe = (url, id) =>
  syncAnfrage(url, "/api/listen/" + encodeURIComponent(id));
const sendeOps = (url, id, ops) =>
  syncAnfrage(url, "/api/listen/" + encodeURIComponent(id) + "/ops", { method: "POST", body: JSON.stringify({ ops }) });

/* ---------- Teilen & Backup ---------- */
function rezeptAlsText(r) {
  const kopf = r.titel + "\n" + r.portionen + " Portionen"
    + (formLabel(r.backform) ? " · " + formLabel(r.backform) : "");
  const z = r.zutaten.map(x => "- " + [fmtMenge(x.menge), x.einheit, x.name].filter(Boolean).join(" ")).join("\n");
  const s = r.schritte.map((x, i) => (i + 1) + ". " + x).join("\n");
  return kopf + (r.beschreibung ? "\n" + r.beschreibung : "")
    + "\n\nZutaten:\n" + z + "\n\nZubereitung:\n" + s + "\n\n– geteilt aus der Rezeptkiste";
}

function listeAlsText(artikel) {
  return "Einkaufsliste:\n" + artikel.map(a =>
    (a.checked ? "[x] " : "[ ] ") + [fmtMenge(a.menge), a.einheit, a.name].filter(Boolean).join(" ")
  ).join("\n") + "\n\n– geteilt aus der Rezeptkiste";
}

function jsonDatei(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  try { return new File([blob], name, { type: "application/json" }); } catch (e) { return blob; }
}

async function teileInhalt({ titel, text, dateiName, daten }) {
  const datei = jsonDatei(daten, dateiName);
  try {
    if (navigator.canShare && typeof File !== "undefined" && datei instanceof File
        && navigator.canShare({ files: [datei] })) {
      await navigator.share({ title: titel, text, files: [datei] });
      return "Geteilt.";
    }
    if (navigator.share) {
      await navigator.share({ title: titel, text });
      return "Geteilt.";
    }
  } catch (e) {
    if (e && e.name === "AbortError") return null; // Nutzer hat den Teilen-Dialog geschlossen
  }
  const url = URL.createObjectURL(datei);
  const a = document.createElement("a");
  a.href = url; a.download = dateiName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "Als Datei gespeichert – verschick sie z.B. per Messenger, der Empfänger importiert sie in seiner Rezeptkiste.";
}

function rezeptZuFormular(r) {
  const n = normalisiereRezept(r);
  return {
    ...n,
    zutaten: n.zutaten.length
      ? n.zutaten.map(z => ({ ...z, menge: z.menge !== null && z.menge !== undefined ? fmtMenge(z.menge) : "" }))
      : [leereZutat()],
    schritte: n.schritte.length ? n.schritte : [""],
  };
}

/* ---------- Kleine Bausteine ---------- */
function Sterne({ wert = 0, onChange, klein }) {
  return (
    <span className={"sterne" + (klein ? " klein" : "")} aria-label={"Bewertung: " + wert + " von 5"}>
      {[1, 2, 3, 4, 5].map(i => (
        <button key={i} type="button" tabIndex={onChange ? 0 : -1}
          className={i <= wert ? "an" : ""}
          onClick={onChange ? () => onChange(i === wert ? 0 : i) : undefined}
          title={onChange ? i + " Sterne" : undefined}>★</button>
      ))}
    </span>
  );
}

function TagListe({ rezept, entfernbar, onEntfernen }) {
  const gruppen = [
    ["eigene", rezept.kategorien || []],
    ["kat", rezept.kategorieTags || []],
    ["zutat", rezept.zutatenTags || []],
  ];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {gruppen.map(([cls, liste]) => liste.map(t => (
        <span key={cls + t} className={"tag " + cls}>
          {t}
          {entfernbar && cls !== "eigene" && (
            <button type="button" title="Tag entfernen" onClick={() => onEntfernen(cls, t)}>×</button>
          )}
        </span>
      )))}
    </div>
  );
}

/* ---------- Übersicht ---------- */
function ListeView({ rezepte, oeffnen, neu, importieren }) {
  const [suche, setSuche] = useState("");
  const [sort, setSort] = useState("neu");
  const [filterAuf, setFilterAuf] = useState(false);
  const [aktiveTags, setAktiveTags] = useState([]);

  const alleTags = useMemo(() => {
    const eigene = new Set(), kat = new Set(), zutat = new Set();
    for (const r of rezepte) {
      (r.kategorien || []).forEach(t => eigene.add(t));
      (r.kategorieTags || []).forEach(t => kat.add(t));
      (r.zutatenTags || []).forEach(t => zutat.add(t));
    }
    const s = (x) => [...x].sort((a, b) => a.localeCompare(b, "de"));
    return { eigene: s(eigene), kat: s(kat), zutat: s(zutat) };
  }, [rezepte]);

  const toggleTag = (t) =>
    setAktiveTags(a => a.includes(t) ? a.filter(x => x !== t) : [...a, t]);

  const gefiltert = useMemo(() => {
    const q = suche.trim().toLowerCase();
    let liste = rezepte.filter(r => {
      if (q) {
        const inTitel = r.titel.toLowerCase().includes(q);
        const inZutat = r.zutaten.some(z => (z.name || "").toLowerCase().includes(q));
        if (!inTitel && !inZutat) return false;
      }
      const alle = [...(r.kategorien || []), ...(r.kategorieTags || []), ...(r.zutatenTags || [])];
      return aktiveTags.every(t => alle.includes(t));
    });
    if (sort === "bewertung") liste = [...liste].sort((a, b) => (b.bewertung || 0) - (a.bewertung || 0));
    else if (sort === "az") liste = [...liste].sort((a, b) => a.titel.localeCompare(b.titel, "de"));
    else liste = [...liste].sort((a, b) => (b.erstellt || 0) - (a.erstellt || 0));
    return liste;
  }, [rezepte, suche, sort, aktiveTags]);

  if (!rezepte.length) {
    return (
      <div className="leer">
        <div className="icon">🍲</div>
        <h2>Noch keine Rezepte in der Kiste</h2>
        <p className="klein" style={{ maxWidth: 420, margin: "10px auto 20px" }}>
          Leg dein erstes Rezept an oder importiere eins als PDF oder XML –
          Schlagwörter vergibt die App automatisch.
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn primaer" onClick={neu}>+ Rezept anlegen</button>
          <button className="btn leise" onClick={importieren}>Rezept importieren</button>
        </div>
      </div>
    );
  }

  const filterGruppe = (label, cls, liste) => !liste.length ? null : (
    <div style={{ marginTop: 10 }}>
      <div className="klein ton" style={{ fontWeight: 600, marginBottom: 6 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {liste.map(t => (
          <button key={t} className={"chip" + (aktiveTags.includes(t) ? " on" : "")} onClick={() => toggleTag(t)}>{t}</button>
        ))}
      </div>
    </div>
  );

  return (
    <div>
      <div className="zeile" style={{ marginTop: 18, flexWrap: "wrap" }}>
        <input placeholder="Suchen: Titel oder Zutat …" value={suche}
          onChange={e => setSuche(e.target.value)} style={{ flex: "2 1 220px" }} />
        <select value={sort} onChange={e => setSort(e.target.value)} style={{ flex: "1 1 130px" }}>
          <option value="neu">Neueste zuerst</option>
          <option value="bewertung">Beste Bewertung</option>
          <option value="az">A–Z</option>
        </select>
        <button className={"btn leise" + (aktiveTags.length ? " honig" : "")}
          style={aktiveTags.length ? { background: "var(--honig)", border: "none" } : {}}
          onClick={() => setFilterAuf(f => !f)}>
          Filter{aktiveTags.length ? " (" + aktiveTags.length + ")" : ""}
        </button>
      </div>

      {filterAuf && (
        <div className="panel">
          <div className="zeile" style={{ justifyContent: "space-between" }}>
            <h3>Nach Schlagwörtern filtern</h3>
            {aktiveTags.length > 0 && (
              <button className="btn leise" onClick={() => setAktiveTags([])}>Zurücksetzen</button>
            )}
          </div>
          {filterGruppe("Eigene Kategorien", "eigene", alleTags.eigene)}
          {filterGruppe("Kategorie-Tags", "kat", alleTags.kat)}
          {filterGruppe("Zutaten-Tags", "zutat", alleTags.zutat)}
        </div>
      )}

      {!gefiltert.length ? (
        <div className="leer">
          <div className="icon">🔍</div>
          <p>Kein Rezept passt zu Suche und Filtern. Setz die Filter zurück oder ändere den Suchbegriff.</p>
        </div>
      ) : (
        <div className="karten">
          {gefiltert.map(r => (
            <button key={r.id} className="karte" onClick={() => oeffnen(r.id)}>
              <h3 style={{ marginBottom: 4 }}>{r.titel}</h3>
              <div style={{ marginBottom: 8 }}><Sterne wert={r.bewertung} klein /></div>
              {r.beschreibung && (
                <p className="klein ton" style={{ margin: "0 0 10px", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                  {r.beschreibung}
                </p>
              )}
              <TagListe rezept={{
                kategorien: (r.kategorien || []).slice(0, 2),
                kategorieTags: (r.kategorieTags || []).slice(0, 3),
                zutatenTags: (r.zutatenTags || []).slice(0, 3),
              }} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Rezept anlegen / bearbeiten / Import-Vorschau ---------- */
function FormView({ start, modus, kategorien, aufKategorien, speichern, abbrechen }) {
  const [r, setR] = useState(() => {
    const x = JSON.parse(JSON.stringify(start));
    if (!x.backform) x.backform = { typ: "", mass: "" };
    return x;
  });
  const [neueKat, setNeueKat] = useState("");
  const set = (patch) => setR(x => ({ ...x, ...patch }));

  const setZutat = (id, patch) =>
    set({ zutaten: r.zutaten.map(z => z.id === id ? { ...z, ...patch } : z) });
  const entfZutat = (id) =>
    set({ zutaten: r.zutaten.length > 1 ? r.zutaten.filter(z => z.id !== id) : r.zutaten });
  const setSchritt = (i, text) =>
    set({ schritte: r.schritte.map((s, j) => j === i ? text : s) });
  const entfSchritt = (i) =>
    set({ schritte: r.schritte.length > 1 ? r.schritte.filter((_, j) => j !== i) : r.schritte });

  const toggleKat = (k) =>
    set({ kategorien: (r.kategorien || []).includes(k) ? r.kategorien.filter(x => x !== k) : [...(r.kategorien || []), k] });

  const katAnlegen = () => {
    const k = neueKat.trim();
    if (!k) return;
    if (!kategorien.includes(k)) aufKategorien([...kategorien, k]);
    if (!(r.kategorien || []).includes(k)) set({ kategorien: [...(r.kategorien || []), k] });
    setNeueKat("");
  };

  const titelFehlt = !r.titel.trim();

  return (
    <div className="panel" style={{ marginBottom: 20 }}>
      <h1>{modus === "bearbeiten" ? "Rezept bearbeiten" : modus === "import" ? "Import prüfen" : "Neues Rezept"}</h1>
      {modus === "import" && (
        <p className="klein ton">Prüfe die erkannten Daten und korrigiere sie bei Bedarf, bevor du speicherst.</p>
      )}

      <label className="feld">Titel</label>
      <input value={r.titel} onChange={e => set({ titel: e.target.value })} placeholder="z.B. Gefüllte Paprika" />

      <label className="feld">Kurzbeschreibung (optional)</label>
      <input value={r.beschreibung} onChange={e => set({ beschreibung: e.target.value })} placeholder="Worum geht's, was ist besonders?" />

      <label className="feld">Portionen</label>
      <input type="number" min="1" value={r.portionen} style={{ maxWidth: 120 }}
        onChange={e => set({ portionen: e.target.value })} />

      <label className="feld">Backform (optional, fuer Backrezepte)</label>
      <div className="zeile" style={{ maxWidth: 440, flexWrap: "wrap" }}>
        <select value={(r.backform || {}).typ || ""} style={{ maxWidth: 210 }}
          onChange={e => set({ backform: { ...(r.backform || {}), typ: e.target.value } })}>
          <option value="">Keine</option>
          <option value="rund">Runde Form</option>
          <option value="springform">Springform</option>
          <option value="kasten">Kastenform</option>
          <option value="blech">Backblech</option>
        </select>
        {(r.backform || {}).typ && (r.backform || {}).typ !== "blech" && (
          <span className="zeile" style={{ gap: 6 }}>
            <input value={(r.backform || {}).mass || ""} placeholder="28" inputMode="decimal" style={{ width: 76 }}
              onChange={e => set({ backform: { ...(r.backform || {}), mass: e.target.value } })} />
            <span className="klein ton">{(r.backform || {}).typ === "kasten" ? "cm Laenge" : "cm Ø"}</span>
          </span>
        )}
      </div>

      <label className="feld">Zutaten (Menge · Einheit · Zutat)</label>
      {r.zutaten.map(z => (
        <div className="zutzeile" key={z.id}>
          <input value={z.menge} placeholder="500" inputMode="decimal"
            onChange={e => setZutat(z.id, { menge: e.target.value })} />
          <input value={z.einheit} placeholder="g"
            onChange={e => setZutat(z.id, { einheit: e.target.value })} />
          <input value={z.name} placeholder="Hackfleisch (Rind)"
            onChange={e => setZutat(z.id, { name: e.target.value })} />
          <button className="xbtn" title="Zutat entfernen" onClick={() => entfZutat(z.id)}>×</button>
        </div>
      ))}
      <button className="btn leise" onClick={() => set({ zutaten: [...r.zutaten, leereZutat()] })}>+ Zutat</button>

      <label className="feld">Zubereitungsschritte</label>
      {r.schritte.map((s, i) => (
        <div className="schrittzeile" key={i}>
          <div className="nr">{i + 1}</div>
          <textarea rows={2} value={s} placeholder={"Schritt " + (i + 1) + " beschreiben …"}
            onChange={e => setSchritt(i, e.target.value)} />
          <button className="xbtn" title="Schritt entfernen" onClick={() => entfSchritt(i)}>×</button>
        </div>
      ))}
      <button className="btn leise" onClick={() => set({ schritte: [...r.schritte, ""] })}>+ Schritt</button>

      <label className="feld">Eigene Kategorien</label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        {kategorien.length === 0 && <span className="klein ton">Noch keine Kategorien – leg unten eine an (z.B. „Feierabend“, „Meal Prep“).</span>}
        {kategorien.map(k => (
          <button key={k} className={"chip" + ((r.kategorien || []).includes(k) ? " on" : "")} onClick={() => toggleKat(k)}>{k}</button>
        ))}
      </div>
      <div className="zeile" style={{ maxWidth: 380 }}>
        <input value={neueKat} placeholder="Neue Kategorie …" onChange={e => setNeueKat(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") katAnlegen(); }} />
        <button className="btn leise" onClick={katAnlegen} style={{ whiteSpace: "nowrap" }}>Anlegen</button>
      </div>

      <div className="zeile" style={{ marginTop: 24, flexWrap: "wrap" }}>
        <button className="btn primaer" disabled={titelFehlt} onClick={() => speichern(r)}>
          Speichern{modus !== "bearbeiten" ? " & Tags generieren" : ""}
        </button>
        <button className="btn leise" onClick={abbrechen}>Abbrechen</button>
        {titelFehlt && <span className="klein ton">Gib dem Rezept noch einen Titel.</span>}
      </div>
    </div>
  );
}

/* ---------- Detailansicht ---------- */
const NW_ZEILEN = [
  ["kcal", "Energie", "kcal"],
  ["fett", "Fett", "g"],
  ["gesaettigt", "– davon gesättigte Fettsäuren", "g"],
  ["kohlenhydrate", "Kohlenhydrate", "g"],
  ["zucker", "– davon Zucker", "g"],
  ["eiweiss", "Eiweiß", "g"],
  ["ballaststoffe", "Ballaststoffe", "g"],
  ["salz", "Salz", "g"],
];

function formLabel(bf) {
  if (!bf || !bf.typ) return null;
  const namen = { rund: "Runde Form", springform: "Springform", kasten: "Kastenform", blech: "Backblech" };
  if (bf.typ === "blech" || !bf.mass) return namen[bf.typ];
  return namen[bf.typ] + " " + bf.mass + (bf.typ === "kasten" ? " cm Länge" : " cm Ø");
}

const hellerKnopf = { background: "#fff", color: "var(--tinte)", border: "1px solid var(--linie)" };

function DetailView({ rezept, online, bewerten, bearbeiten, loeschen, kochen, zurEinkaufsliste, tagsAendern, tagsNeu, naehrwerteBerechnen, teilen }) {
  const [neuerTag, setNeuerTag] = useState("");
  const [tagArt, setTagArt] = useState("zutatenTags");
  const [loeschenSicher, setLoeschenSicher] = useState(false);

  const basisP = rezept.portionen || 1;
  const bf = rezept.backform || {};
  const basisMass = parseNum(bf.mass);
  const [zielPortionen, setZielPortionen] = useState(basisP);
  const [zielMass, setZielMass] = useState(bf.mass || "");
  const zielM = parseNum(zielMass);
  const formSkalierbar = (bf.typ === "rund" || bf.typ === "springform" || bf.typ === "kasten") && basisMass;

  let faktor = zielPortionen / basisP;
  if (formSkalierbar && zielM) {
    faktor *= bf.typ === "kasten" ? zielM / basisMass : Math.pow(zielM / basisMass, 2);
  }
  const umgerechnet = Math.abs(faktor - 1) > 0.001;
  const zuruecksetzen = () => { setZielPortionen(basisP); setZielMass(bf.mass || ""); };

  const tagHinzu = () => {
    const t = neuerTag.trim();
    if (!t) return;
    const liste = rezept[tagArt] || [];
    if (!liste.includes(t)) tagsAendern({ ...rezept, [tagArt]: [...liste, t] });
    setNeuerTag("");
  };
  const tagWeg = (cls, t) => {
    const feld = cls === "zutat" ? "zutatenTags" : "kategorieTags";
    tagsAendern({ ...rezept, [feld]: (rezept[feld] || []).filter(x => x !== t) });
  };

  const nw = rezept.naehrwerte;
  const nwWert = (obj, k, einheit) =>
    obj && obj[k] !== undefined && obj[k] !== null ? fmtMenge(obj[k]) + " " + einheit : "–";

  return (
    <div style={{ marginTop: 18 }}>
      <div className="zeile" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1>{rezept.titel}</h1>
          <div className="klein ton" style={{ marginTop: 4 }}>
            {basisP} Portionen{formLabel(bf) ? " · " + formLabel(bf) : ""}{rezept.beschreibung ? " · " + rezept.beschreibung : ""}
          </div>
        </div>
        <div>
          <div className="klein ton" style={{ marginBottom: 2 }}>Deine Bewertung</div>
          <Sterne wert={rezept.bewertung} onChange={bewerten} />
        </div>
      </div>

      <div className="zeile" style={{ marginTop: 14, flexWrap: "wrap" }}>
        <button className="btn honig" onClick={kochen}>▶ Kochmodus starten</button>
        <button className="btn" onClick={zurEinkaufsliste}>Zur Einkaufsliste</button>
        <button className="btn leise" onClick={teilen}>Teilen</button>
        <button className="btn leise" onClick={bearbeiten}>Bearbeiten</button>
        {!loeschenSicher ? (
          <button className="btn gefahr" onClick={() => setLoeschenSicher(true)}>Löschen</button>
        ) : (
          <>
            <button className="btn gefahr" style={{ background: "var(--rot)", color: "#fff", border: "none" }}
              onClick={loeschen}>Wirklich löschen?</button>
            <button className="btn leise" onClick={() => setLoeschenSicher(false)}>Behalten</button>
          </>
        )}
      </div>

      <div className="panel">
        <div className="zeile" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <h3>Zutaten</h3>
          <div className="zeile" style={{ flexWrap: "wrap" }}>
            <span className="portion" style={{ background: "#EDF1E4" }}>
              <button style={hellerKnopf} onClick={() => setZielPortionen(p => Math.max(1, p - 1))} aria-label="Weniger Portionen">−</button>
              <span style={{ color: "var(--tinte)" }}>{zielPortionen} Port.</span>
              <button style={hellerKnopf} onClick={() => setZielPortionen(p => p + 1)} aria-label="Mehr Portionen">+</button>
            </span>
            {formSkalierbar && (
              <span className="zeile klein" style={{ gap: 6 }}>
                <span className="ton">{bf.typ === "kasten" ? "Form-Länge" : "Form-Ø"}</span>
                <input value={zielMass} inputMode="decimal" style={{ width: 68, padding: "6px 8px" }}
                  onChange={e => setZielMass(e.target.value)} aria-label="Zielgröße der Backform in cm" />
                <span className="ton">cm</span>
              </span>
            )}
            {umgerechnet && <button className="btn leise" onClick={zuruecksetzen}>Zurücksetzen</button>}
          </div>
        </div>
        {umgerechnet && (
          <p className="klein ton" style={{ margin: "8px 0 0" }}>
            Mengen umgerechnet (×{fmtMenge(faktor)}) – Original: {basisP} Portionen{formSkalierbar ? ", " + basisMass + (bf.typ === "kasten" ? " cm Länge" : " cm Ø") : ""}.
          </p>
        )}
        <table className="tabelle"><tbody>
          {rezept.zutaten.map(z => (
            <tr key={z.id}>
              <td>{[fmtMenge(z.menge !== null && z.menge !== undefined ? z.menge * faktor : null), z.einheit].filter(Boolean).join(" ")}</td>
              <td>{z.name}</td>
            </tr>
          ))}
        </tbody></table>
      </div>

      <div className="panel">
        <h3>Zubereitung</h3>
        <ol style={{ margin: "10px 0 0", paddingLeft: 22 }}>
          {rezept.schritte.map((s, i) => (
            <li key={i} style={{ marginBottom: 10 }}>{s}</li>
          ))}
        </ol>
      </div>

      <div className="panel">
        <div className="zeile" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <h3>Nährwerte</h3>
          <button className="btn leise" disabled={!online} onClick={naehrwerteBerechnen}>
            {nw ? "Neu berechnen (KI)" : "Berechnen (KI)"}
          </button>
        </div>
        {!online ? (
          <p className="klein ton">Die Nährwerttabelle ist nur online verfügbar.</p>
        ) : !nw ? (
          <p className="klein ton">Noch keine Nährwerte berechnet – ein Klick schätzt sie per KI aus den Zutaten.</p>
        ) : (
          <>
            <table className="tabelle nwt">
              <thead>
                <tr><th style={{ textAlign: "left" }}></th><th>pro Portion</th>{nw.pro100g && <th>pro 100 g</th>}</tr>
              </thead>
              <tbody>
                {NW_ZEILEN.map(([k, label, einheit]) => (
                  <tr key={k}>
                    <td>{label}</td>
                    <td>{nwWert(nw.proPortion, k, einheit)}</td>
                    {nw.pro100g && <td>{nwWert(nw.pro100g, k, einheit)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {nw.hinweis && <p className="klein ton" style={{ marginTop: 8 }}>{nw.hinweis}</p>}
            <p className="klein ton" style={{ marginTop: 8 }}>
              KI-Schätzung auf Basis der Zutaten (Portion = 1 von {basisP} im Originalrezept) · Stand: {new Date(nw.stand).toLocaleDateString("de-DE")}
            </p>
          </>
        )}
      </div>

      <div className="panel">
        <div className="zeile" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
          <h3>Schlagwörter</h3>
          <button className="btn leise" disabled={!online} onClick={tagsNeu}>Tags neu generieren (KI)</button>
        </div>
        <div style={{ marginTop: 12 }}>
          {(rezept.zutatenTags || []).length + (rezept.kategorieTags || []).length + (rezept.kategorien || []).length === 0
            ? <p className="klein ton">Noch keine Schlagwörter. Generiere sie per KI (online) oder füge unten manuell welche hinzu.</p>
            : <TagListe rezept={rezept} entfernbar onEntfernen={tagWeg} />}
        </div>
        <div className="zeile" style={{ marginTop: 14, flexWrap: "wrap" }}>
          <select value={tagArt} onChange={e => setTagArt(e.target.value)} style={{ maxWidth: 170 }}>
            <option value="zutatenTags">Zutaten-Tag</option>
            <option value="kategorieTags">Kategorie-Tag</option>
          </select>
          <input value={neuerTag} placeholder="Tag hinzufügen …" style={{ maxWidth: 220 }}
            onChange={e => setNeuerTag(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") tagHinzu(); }} />
          <button className="btn leise" onClick={tagHinzu}>Hinzufügen</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Kochmodus ---------- */
function StepTimer({ minuten }) {
  const [rest, setRest] = useState(null);
  const ref = useRef(null);
  useEffect(() => () => clearInterval(ref.current), []);
  const start = () => {
    clearInterval(ref.current);
    setRest(minuten * 60);
    ref.current = setInterval(() => setRest(r => {
      if (r === null) return r;
      if (r <= 1) { clearInterval(ref.current); return 0; }
      return r - 1;
    }), 1000);
  };
  const stop = () => { clearInterval(ref.current); setRest(null); };
  const mmss = (s) => String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
  if (rest === null) {
    return <div className="timerbox"><button className="btn honig" onClick={start}>⏱ {minuten} Min Timer starten</button></div>;
  }
  return (
    <div className="timerbox">
      <span className="zeit">{rest === 0 ? "⏰ Fertig!" : mmss(rest)}</span>
      <button className="btn leise" style={{ color: "#F4F6EC", borderColor: "rgba(255,255,255,.4)" }} onClick={stop}>
        {rest === 0 ? "OK" : "Abbrechen"}
      </button>
    </div>
  );
}

function KochModus({ rezept, schliessen }) {
  const [idx, setIdx] = useState(0); // 0 = Zutatenübersicht, danach Schritte
  const [portionen, setPortionen] = useState(rezept.portionen || 1);
  const gesamt = rezept.schritte.length;
  const faktor = portionen / (rezept.portionen || 1);

  useEffect(() => {
    let lock = null;
    (async () => {
      try { if (navigator.wakeLock) lock = await navigator.wakeLock.request("screen"); } catch (e) {}
    })();
    const tasten = (e) => {
      if (e.key === "ArrowRight") setIdx(i => Math.min(i + 1, gesamt));
      if (e.key === "ArrowLeft") setIdx(i => Math.max(i - 1, 0));
      if (e.key === "Escape") schliessen();
    };
    window.addEventListener("keydown", tasten);
    return () => { window.removeEventListener("keydown", tasten); if (lock) lock.release().catch(() => {}); };
  }, [gesamt, schliessen]);

  const schrittText = idx > 0 ? rezept.schritte[idx - 1] : "";
  const timerMatch = schrittText.match(/(\d+)\s*(?:min\b|minuten)/i);
  const stundenMatch = schrittText.match(/(\d+)\s*(?:std\b|stunden?)/i);
  const timerMin = timerMatch ? parseInt(timerMatch[1], 10) : (stundenMatch ? parseInt(stundenMatch[1], 10) * 60 : null);
  const fortschritt = ((idx) / gesamt) * 100;

  return (
    <div className="cook" role="dialog" aria-label="Kochmodus">
      <div className="balken"><i style={{ width: fortschritt + "%" }} /></div>
      <div className="kopf">
        <strong style={{ fontFamily: "'Fraunces',serif", fontSize: 17, marginRight: "auto", paddingRight: 8 }}>{rezept.titel}</strong>
        <span className="portion">
          <button onClick={() => setPortionen(p => Math.max(1, p - 1))} aria-label="Weniger Portionen">−</button>
          <span>{portionen} Port.</span>
          <button onClick={() => setPortionen(p => p + 1)} aria-label="Mehr Portionen">+</button>
        </span>
        <button className="navbtn" onClick={schliessen} style={{ borderColor: "rgba(255,255,255,.4)" }}>✕ Beenden</button>
      </div>

      <div className="inhalt">
        <div className="num">{idx === 0 ? "☰" : idx}</div>
        {idx === 0 ? (
          <>
            <h2 style={{ color: "#F2CE79" }}>Alles bereitlegen</h2>
            <p className="klein" style={{ opacity: .75 }}>
              Mengen für {portionen} Portionen{portionen !== rezept.portionen ? " (umgerechnet)" : ""}.
            </p>
            <ul className="mise">
              {rezept.zutaten.map(z => (
                <li key={z.id}>
                  <b>{[fmtMenge(z.menge !== null && z.menge !== undefined ? z.menge * faktor : null), z.einheit].filter(Boolean).join(" ") || "–"}</b>
                  <span>{z.name}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="klein" style={{ opacity: .7, marginBottom: 10 }}>Schritt {idx} von {gesamt}</div>
            <div className="schritttext">{schrittText}</div>
            {timerMin ? <StepTimer key={idx + "-" + timerMin} minuten={timerMin} /> : null}
          </>
        )}
      </div>

      <div className="fuss">
        <button style={{ background: "rgba(255,255,255,.14)", color: "#F4F6EC" }}
          disabled={idx === 0} onClick={() => setIdx(i => Math.max(0, i - 1))}>← Zurück</button>
        {idx < gesamt ? (
          <button style={{ background: "var(--honig)", color: "#2B2005" }}
            onClick={() => setIdx(i => i + 1)}>{idx === 0 ? "Los geht's →" : "Weiter →"}</button>
        ) : (
          <button style={{ background: "var(--honig)", color: "#2B2005" }} onClick={schliessen}>Guten Appetit! ✓</button>
        )}
      </div>
    </div>
  );
}

/* ---------- Einkaufsliste ---------- */
function EinkaufView({ rezepte, einkauf, setEinkauf, vorauswahl, teilenListe, melde, syncUrl, startCode }) {
  const [auswahl, setAuswahl] = useState(() => {
    const a = {};
    if (vorauswahl) { const r = rezepte.find(x => x.id === vorauswahl); if (r) a[r.id] = r.portionen; }
    return a;
  });
  const [neuArtikel, setNeuArtikel] = useState("");
  const [beitrittCode, setBeitrittCode] = useState(startCode || "");
  const [verbunden, setVerbunden] = useState(true);
  const dateiRef = useRef(null);
  const ekRef = useRef(einkauf);
  ekRef.current = einkauf;
  const abgleichLaeuft = useRef(false);

  const sync = einkauf.sync || null;
  const artikel = einkauf.artikel || [];

  /* Alle Aenderungen laufen als Operationen, damit sie live synchronisiert werden koennen */
  const mutiere = (ops) => {
    setEinkauf(prev => ({
      ...prev,
      artikel: opsAnwenden(prev.artikel || [], ops),
      sync: prev.sync ? { ...prev.sync, ausstehend: [...(prev.sync.ausstehend || []), ...ops] } : prev.sync,
    }));
    setTimeout(abgleichen, 60);
  };

  const abgleichen = async () => {
    const s = (ekRef.current || {}).sync;
    if (!s || !syncUrl || abgleichLaeuft.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) { setVerbunden(false); return; }
    abgleichLaeuft.current = true;
    try {
      const anzahl = (s.ausstehend || []).length;
      const res = anzahl
        ? await sendeOps(syncUrl, s.listeId, s.ausstehend)
        : await holeListe(syncUrl, s.listeId);
      setEinkauf(prev => {
        if (!prev.sync || prev.sync.listeId !== s.listeId) return prev;
        return {
          ...prev,
          artikel: res.artikel,
          sync: { ...prev.sync, version: res.version, ausstehend: (prev.sync.ausstehend || []).slice(anzahl) },
        };
      });
      setVerbunden(true);
    } catch (e) { setVerbunden(false); }
    abgleichLaeuft.current = false;
  };

  useEffect(() => {
    if (!sync) return;
    abgleichen();
    const t = setInterval(abgleichen, 4000);
    const auf = () => abgleichen();
    window.addEventListener("online", auf);
    return () => { clearInterval(t); window.removeEventListener("online", auf); };
  }, [sync ? sync.listeId : null, syncUrl]);

  useEffect(() => { if (startCode && !sync) beitreten(startCode); }, []);

  const starteGemeinsam = async () => {
    if (!syncUrl) { melde("Trag zuerst die Sync-Server-URL in den Einstellungen ein."); return; }
    try {
      const res = await erstelleListe(syncUrl, artikel);
      setEinkauf(prev => ({ ...prev, artikel: res.artikel, sync: { listeId: res.id, version: res.version, ausstehend: [] } }));
      melde("Gemeinsame Liste gestartet – teile die Einladung.");
    } catch (e) { melde("Sync-Server nicht erreichbar: " + (e.message || "unbekannter Fehler")); }
  };

  const beitreten = async (code) => {
    const id = String(code || "").trim().replace(/^.*#liste=/, "");
    if (!id) return;
    if (!syncUrl) { melde("Trag zuerst die Sync-Server-URL in den Einstellungen ein."); return; }
    try {
      const res = await holeListe(syncUrl, id);
      setEinkauf({ artikel: res.artikel, sync: { listeId: id, version: res.version, ausstehend: [] } });
      setBeitrittCode("");
      melde("Gemeinsamer Liste beigetreten.");
    } catch (e) { melde("Liste nicht gefunden oder Server nicht erreichbar."); }
  };

  const verlassen = () => setEinkauf(prev => ({ artikel: prev.artikel || [], sync: null }));

  const codeTeilen = async () => {
    if (!sync) return;
    const link = location.origin + location.pathname + "#liste=" + sync.listeId;
    const text = "Mach bei unserer Einkaufsliste mit!\nRezeptkiste öffnen → Einkauf → „Beitreten“ → Code: "
      + sync.listeId + "\nOder direkt per Link: " + link;
    try {
      if (navigator.share) { await navigator.share({ title: "Gemeinsame Einkaufsliste", text }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text); melde("Einladung in die Zwischenablage kopiert."); }
    catch (e) { melde("Code der Liste: " + sync.listeId); }
  };

  const geteilteListeLaden = async (file) => {
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      const roh = j && j.typ === "einkaufsliste" && Array.isArray(j.artikel)
        ? j.artikel : (Array.isArray(j) ? j : null);
      if (!roh) throw new Error("keine Einkaufsliste erkannt");
      mutiere([{ typ: "setzen", artikel: roh.map(a => ({
        key: a.key || "imp-" + uid(),
        name: String(a.name || ""),
        einheit: String(a.einheit || ""),
        menge: a.menge === null || a.menge === undefined || a.menge === "" ? null : Number(a.menge),
        checked: !!a.checked,
        quellen: Array.isArray(a.quellen) ? a.quellen : [],
      })).filter(a => a.name) }]);
      melde("Geteilte Liste übernommen.");
    } catch (e) {
      melde("Import fehlgeschlagen: " + (e.message || "ungültige Datei"));
    }
  };

  const toggle = (r) => setAuswahl(a => {
    const n = { ...a };
    if (n[r.id]) delete n[r.id]; else n[r.id] = r.portionen || 1;
    return n;
  });
  const portionen = (r, delta) => setAuswahl(a => ({ ...a, [r.id]: Math.max(1, (a[r.id] || 1) + delta) }));

  const erstellen = () => {
    const liste = Object.entries(auswahl)
      .map(([id, port]) => ({ rezept: rezepte.find(r => r.id === id), portionen: port }))
      .filter(x => x.rezept);
    mutiere([{ typ: "setzen", artikel: fasseZusammen(liste) }]);
  };

  const abhaken = (a) => mutiere([{ typ: "haken", key: a.key, checked: !a.checked }]);
  const eigenerArtikel = () => {
    const n = neuArtikel.trim();
    if (!n) return;
    mutiere([{ typ: "ergaenzen", artikel: { key: "eigen-" + uid(), name: n, einheit: "", menge: null, checked: false, quellen: [] } }]);
    setNeuArtikel("");
  };

  const sortiert = [...artikel].sort((a, b) => (a.checked === b.checked ? 0 : a.checked ? 1 : -1));
  const offen = artikel.filter(a => !a.checked).length;
  const ausstehend = sync ? (sync.ausstehend || []).length : 0;

  return (
    <div style={{ marginTop: 18 }}>
      <h1>Einkaufsliste</h1>

      <div className="panel">
        <h3>1 · Rezepte auswählen</h3>
        {!rezepte.length && <p className="klein ton">Leg zuerst ein Rezept an – dann kannst du hier auswählen.</p>}
        {rezepte.map(r => (
          <div key={r.id} className="shopitem" style={{ borderBottom: "1px solid var(--linie)" }}>
            <input type="checkbox" checked={!!auswahl[r.id]} onChange={() => toggle(r)} id={"ek-" + r.id} />
            <label htmlFor={"ek-" + r.id} style={{ flex: 1, cursor: "pointer" }}>{r.titel}</label>
            {!!auswahl[r.id] && (
              <span className="portion" style={{ background: "#EDF1E4" }}>
                <button style={hellerKnopf} onClick={() => portionen(r, -1)} aria-label="Weniger Portionen">−</button>
                <span style={{ color: "var(--tinte)" }}>{auswahl[r.id]} Port.</span>
                <button style={hellerKnopf} onClick={() => portionen(r, 1)} aria-label="Mehr Portionen">+</button>
              </span>
            )}
          </div>
        ))}
        <button className="btn primaer" style={{ marginTop: 14 }}
          disabled={!Object.keys(auswahl).length} onClick={erstellen}>
          Einkaufsliste erstellen ({Object.keys(auswahl).length} {Object.keys(auswahl).length === 1 ? "Rezept" : "Rezepte"})
        </button>
        {artikel.length > 0 && <p className="klein ton" style={{ marginTop: 8 }}>Hinweis: „Erstellen“ ersetzt die aktuelle Liste unten{sync ? " – auch bei allen Verbundenen" : ""}.</p>}
      </div>

      <div className="panel">
        <div className="zeile" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <h3>
            2 · Deine Liste {artikel.length > 0 && <span className="klein ton">({offen} offen)</span>}
            {sync && <span className="klein" style={{ marginLeft: 8, color: verbunden ? "var(--gruen)" : "var(--rot)", fontWeight: 700 }}>● live</span>}
          </h3>
          <div className="zeile" style={{ flexWrap: "wrap" }}>
            {artikel.length > 0 && <button className="btn" onClick={teilenListe}>Teilen</button>}
            <button className="btn leise" onClick={() => dateiRef.current && dateiRef.current.click()}>Geteilte Liste laden</button>
            {artikel.length > 0 && <button className="btn gefahr" onClick={() => mutiere([{ typ: "leeren" }])}>Liste leeren</button>}
          </div>
        </div>
        <input ref={dateiRef} type="file" accept=".json,application/json" style={{ display: "none" }}
          onChange={e => { geteilteListeLaden(e.target.files[0]); e.target.value = ""; }} />
        {!artikel.length ? (
          <p className="klein ton">Noch leer. Wähle oben Rezepte aus und erstelle die Liste – gleiche Zutaten werden automatisch zusammengefasst.</p>
        ) : (
          <div style={{ marginTop: 8 }}>
            {sortiert.map(a => (
              <div key={a.key} className={"shopitem" + (a.checked ? " done" : "")}>
                <input type="checkbox" checked={a.checked} onChange={() => abhaken(a)} id={"art-" + a.key} />
                <b>{[fmtMenge(a.menge), a.einheit].filter(Boolean).join(" ")}</b>
                <label htmlFor={"art-" + a.key} style={{ flex: 1, cursor: "pointer" }}>
                  {a.name}
                  {a.quellen && a.quellen.length > 1 && <span className="klein ton"> · {a.quellen.length} Rezepte</span>}
                </label>
              </div>
            ))}
          </div>
        )}
        <div className="zeile" style={{ marginTop: 14, maxWidth: 420 }}>
          <input value={neuArtikel} placeholder="Eigenen Artikel ergänzen …"
            onChange={e => setNeuArtikel(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") eigenerArtikel(); }} />
          <button className="btn leise" onClick={eigenerArtikel} style={{ whiteSpace: "nowrap" }}>+ Dazu</button>
        </div>
      </div>

      <div className="panel">
        <h3>Gemeinsam einkaufen (live)</h3>
        {!sync ? (
          <>
            <p className="klein ton" style={{ maxWidth: 620 }}>
              Verbinde die Liste mit eurem Sync-Server: Alle Verbundenen sehen dieselbe Liste,
              können abhaken und ergänzen – auch während jemand gerade im Laden steht.
              {!syncUrl && " Dafür zuerst unter ⚙ Einstellungen die Sync-Server-URL eintragen (der Server liegt im App-Paket unter server/)."}
            </p>
            <div className="zeile" style={{ marginTop: 12, flexWrap: "wrap" }}>
              <button className="btn primaer" disabled={!syncUrl} onClick={starteGemeinsam}>Gemeinsame Liste starten</button>
              <span className="zeile">
                <input value={beitrittCode} placeholder="Code oder Einladungslink" style={{ maxWidth: 220 }}
                  onChange={e => setBeitrittCode(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") beitreten(beitrittCode); }} />
                <button className="btn leise" disabled={!syncUrl || !beitrittCode.trim()}
                  onClick={() => beitreten(beitrittCode)} style={{ whiteSpace: "nowrap" }}>Beitreten</button>
              </span>
            </div>
            <p className="klein ton" style={{ marginTop: 8 }}>Beim Beitreten wird deine aktuelle Liste durch die gemeinsame ersetzt.</p>
          </>
        ) : (
          <>
            <p className="klein" style={{ margin: "6px 0 0" }}>
              <span className="punkt" style={{ background: verbunden ? "var(--gruen)" : "var(--rot)" }} />
              {verbunden ? "Verbunden" : "Getrennt – Änderungen werden nachgereicht"}
              {" · Code: "}<b>{sync.listeId}</b>
              {ausstehend > 0 && <> {" · "}{ausstehend} Änderung{ausstehend === 1 ? "" : "en"} ausstehend</>}
            </p>
            <div className="zeile" style={{ marginTop: 12, flexWrap: "wrap" }}>
              <button className="btn" onClick={codeTeilen}>Einladung teilen</button>
              <button className="btn leise" onClick={abgleichen}>Jetzt aktualisieren</button>
              <button className="btn gefahr" onClick={verlassen}>Verlassen</button>
            </div>
            <p className="klein ton" style={{ marginTop: 8 }}>
              Aktualisiert sich alle paar Sekunden automatisch. Offline gemachte Änderungen werden gesendet, sobald du wieder online bist.
              Der Code ist der Zugriffsschlüssel – nur mit Leuten teilen, die mitlesen dürfen.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- Import ---------- */
function ImportView({ fertig, fehler }) {
  const pdfRef = useRef(null);
  const xmlRef = useRef(null);
  const jsonRef = useRef(null);
  const [status, setStatus] = useState(null);

  const verarbeite = async (file, art) => {
    if (!file) return;
    setStatus(art === "pdf" ? "PDF wird gelesen und analysiert …" : art === "xml" ? "XML wird gelesen …" : "Rezept-Datei wird gelesen …");
    try {
      const rezept = art === "pdf" ? await extrahiereAusPdf(file)
        : art === "xml" ? await extrahiereAusXml(file)
        : await (async () => {
            const j = JSON.parse(await file.text());
            const roh = j && j.typ === "rezept" && j.rezept ? j.rezept : j;
            if (!roh || !roh.titel) throw new Error("keine Rezeptkiste-Rezeptdatei erkannt");
            return rezeptZuFormular(roh);
          })();
      setStatus(null);
      fertig(rezept);
    } catch (e) {
      setStatus(null);
      fehler("Import fehlgeschlagen: " + (e.message || "Datei konnte nicht verarbeitet werden") + ". Prüfe die Datei und versuch es erneut.");
    }
  };

  return (
    <div style={{ marginTop: 18 }}>
      <h1>Rezept importieren</h1>
      <p className="klein ton" style={{ maxWidth: 560 }}>
        Wähle eine Datei von deinem Gerät – auch direkt vom Handy. PDFs liest die KI aus
        (Titel, Zutaten, Schritte, Backform werden automatisch erkannt) – das braucht Internet
        und einen API-Key (Einstellungen). XML wird lokal eingelesen und funktioniert auch offline.
        Vor dem Speichern siehst du eine Vorschau zum Korrigieren.
      </p>
      <div className="karten" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))" }}>
        <button className="karte" onClick={() => pdfRef.current && pdfRef.current.click()} disabled={!!status}>
          <div style={{ fontSize: 34 }}>📄</div>
          <h3 style={{ margin: "8px 0 4px" }}>PDF importieren</h3>
          <p className="klein ton" style={{ margin: 0 }}>z.B. abfotografiertes oder gescanntes Rezept als PDF</p>
        </button>
        <button className="karte" onClick={() => xmlRef.current && xmlRef.current.click()} disabled={!!status}>
          <div style={{ fontSize: 34 }}>🗂️</div>
          <h3 style={{ margin: "8px 0 4px" }}>XML importieren</h3>
          <p className="klein ton" style={{ margin: 0 }}>Export aus anderen Rezept-Apps</p>
        </button>
        <button className="karte" onClick={() => jsonRef.current && jsonRef.current.click()} disabled={!!status}>
          <div style={{ fontSize: 34 }}>🤝</div>
          <h3 style={{ margin: "8px 0 4px" }}>Geteiltes Rezept</h3>
          <p className="klein ton" style={{ margin: 0 }}>Rezept-Datei (.json), die dir jemand aus seiner Rezeptkiste geschickt hat – geht auch offline</p>
        </button>
      </div>
      {status && <p style={{ marginTop: 16 }}><span className="spinner" style={{ display: "inline-block", verticalAlign: "middle", marginRight: 10 }} />{status}</p>}
      <input ref={pdfRef} type="file" accept=".pdf,application/pdf" style={{ display: "none" }}
        onChange={e => { verarbeite(e.target.files[0], "pdf"); e.target.value = ""; }} />
      <input ref={xmlRef} type="file" accept=".xml,text/xml,application/xml" style={{ display: "none" }}
        onChange={e => { verarbeite(e.target.files[0], "xml"); e.target.value = ""; }} />
      <input ref={jsonRef} type="file" accept=".json,application/json" style={{ display: "none" }}
        onChange={e => { verarbeite(e.target.files[0], "json"); e.target.value = ""; }} />
    </div>
  );
}

/* ---------- Einstellungen ---------- */
function EinstellungenView({ apiKey, speichernKey, online, backupExport, backupImport, syncUrl, speichernSyncUrl }) {
  const backupRef = useRef(null);
  const [syncWert, setSyncWert] = useState(syncUrl);
  const [syncGespeichert, setSyncGespeichert] = useState(false);
  const [wert, setWert] = useState(apiKey);
  const [zeigen, setZeigen] = useState(false);
  const [gespeichert, setGespeichert] = useState(false);
  return (
    <div style={{ marginTop: 18 }}>
      <h1>Einstellungen</h1>
      <div className="panel">
        <h3>Anthropic API-Key</h3>
        <p className="klein ton" style={{ maxWidth: 560 }}>
          Für die KI-Funktionen (automatische Schlagwörter, Nährwerte, PDF-Import) braucht die App
          einen API-Key von console.anthropic.com. Er wird ausschließlich lokal auf diesem Gerät
          gespeichert und nur an die Anthropic-API gesendet.
        </p>
        <div className="zeile" style={{ maxWidth: 560, marginTop: 10 }}>
          <input type={zeigen ? "text" : "password"} value={wert} placeholder="sk-ant-…" autoComplete="off"
            onChange={e => { setWert(e.target.value); setGespeichert(false); }} />
          <button className="btn leise" onClick={() => setZeigen(z => !z)} style={{ whiteSpace: "nowrap" }}>
            {zeigen ? "Verbergen" : "Zeigen"}
          </button>
        </div>
        <div className="zeile" style={{ marginTop: 12 }}>
          <button className="btn primaer" onClick={() => { speichernKey(wert.trim()); setGespeichert(true); }}>Key speichern</button>
          {gespeichert && <span className="klein" style={{ color: "var(--gruen)", fontWeight: 600 }}>✓ Gespeichert</span>}
        </div>
      </div>
      <div className="panel">
        <h3>Sync-Server (gemeinsame Einkaufsliste)</h3>
        <p className="klein ton" style={{ maxWidth: 560 }}>
          Für die gemeinsame Live-Einkaufsliste braucht die App einen kleinen Sync-Server – er
          liegt im App-Paket unter server/ (eine Node.js-Datei ohne Abhängigkeiten, Anleitung im
          README). Trag hier seine Adresse ein, z.B. https://rezeptkiste-sync.example.com.
        </p>
        <div className="zeile" style={{ maxWidth: 560, marginTop: 10 }}>
          <input value={syncWert} placeholder="https://…" autoComplete="off"
            onChange={e => { setSyncWert(e.target.value); setSyncGespeichert(false); }} />
        </div>
        <div className="zeile" style={{ marginTop: 12 }}>
          <button className="btn primaer" onClick={() => { speichernSyncUrl(syncWert.trim()); setSyncGespeichert(true); }}>URL speichern</button>
          {syncGespeichert && <span className="klein" style={{ color: "var(--gruen)", fontWeight: 600 }}>✓ Gespeichert</span>}
        </div>
      </div>
      <div className="panel">
        <h3>Daten, Backup & Gerätewechsel</h3>
        <p className="klein ton" style={{ maxWidth: 560 }}>
          Alle Daten liegen lokal auf diesem Gerät und bleiben auch bei App-Updates erhalten
          (ältere Datenstände werden beim Start automatisch auf das aktuelle Format migriert).
          Für einen Gerätewechsel oder als Sicherung: Backup exportieren und auf dem anderen
          Gerät importieren – vorhandene Rezepte werden dabei zusammengeführt, nichts geht verloren.
        </p>
        <div className="zeile" style={{ marginTop: 12, flexWrap: "wrap" }}>
          <button className="btn primaer" onClick={backupExport}>Backup exportieren</button>
          <button className="btn leise" onClick={() => backupRef.current && backupRef.current.click()}>Backup importieren</button>
        </div>
        <input ref={backupRef} type="file" accept=".json,application/json" style={{ display: "none" }}
          onChange={e => { backupImport(e.target.files[0]); e.target.value = ""; }} />
      </div>
      <div className="panel">
        <h3>Status</h3>
        <p className="klein" style={{ margin: "8px 0 0" }}>
          Verbindung: {online ? "online" : "offline"} · API-Key: {apiKey ? "hinterlegt" : "noch nicht hinterlegt"}
        </p>
        <p className="klein ton" style={{ marginTop: 8 }}>
          Offline kannst du Rezepte anlegen, bearbeiten, kochen und die Einkaufsliste nutzen.
          KI-Funktionen und die Nährwerttabellen sind nur online verfügbar.
        </p>
      </div>
    </div>
  );
}

/* ---------- App ---------- */
export default function App() {
  const [geladen, setGeladen] = useState(false);
  const [rezepte, setRezepte] = useState([]);
  const [kategorien, setKategorien] = useState([]);
  const [einkauf, setEinkaufState] = useState({ artikel: [] });
  const [view, setView] = useState({ name: "liste" });
  const [busy, setBusy] = useState(null);
  const [toast, setToast] = useState(null);
  const [apiKey, setApiKey] = useState(ladeApiKey());
  const [syncUrl, setSyncUrl] = useState(ladeSyncUrl());
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const toastRef = useRef(null);

  useEffect(() => {
    (async () => {
      const d = await ladeAlles();
      setRezepte(Array.isArray(d.rezepte) ? d.rezepte : []);
      setKategorien(Array.isArray(d.kategorien) ? d.kategorien : []);
      setEinkaufState(d.einkauf && Array.isArray(d.einkauf.artikel) ? d.einkauf : { artikel: [] });
      setGeladen(true);
    })();
  }, []);

  useEffect(() => { API_KEY = apiKey; }, [apiKey]);
  useEffect(() => {
    // Einladungslink einer gemeinsamen Liste (#liste=ID) direkt oeffnen
    const m = (window.location.hash || "").match(/#liste=([A-Za-z0-9_-]+)/);
    if (m) {
      setView({ name: "einkauf", beitretenCode: m[1] });
      try { history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) {}
    }
  }, []);
  useEffect(() => {
    const auf = () => setOnline(true), zu = () => setOnline(false);
    window.addEventListener("online", auf);
    window.addEventListener("offline", zu);
    return () => { window.removeEventListener("online", auf); window.removeEventListener("offline", zu); };
  }, []);

  const zeigeToast = (msg) => {
    setToast(msg);
    clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => setToast(null), 4600);
  };

  const speichereRezepte = (neu) => { setRezepte(neu); speichere("rezepte", neu); };
  const speichereKategorien = (neu) => { setKategorien(neu); speichere("kategorien", neu); };
  const setEinkauf = (neu) => setEinkaufState(prev => {
    const wert = typeof neu === "function" ? neu(prev) : neu;
    speichere("einkauf", wert);
    return wert;
  });
  const speichernKey = (k) => { setApiKey(k); sichereApiKey(k); };
  const speichernSyncUrl = (u) => { setSyncUrl(u); sichereSyncUrl(u); };

  const aktualisiereRezept = (rezept) =>
    speichereRezepte(rezepte.map(r => r.id === rezept.id ? rezept : r));

  const normalisiereForm = (f) => ({
    ...f,
    titel: f.titel.trim(),
    beschreibung: f.beschreibung.trim(),
    portionen: parseNum(f.portionen) || 1,
    backform: f.backform
      ? { typ: f.backform.typ || "", mass: String(f.backform.mass || "").trim() }
      : { typ: "", mass: "" },
    zutaten: f.zutaten
      .filter(z => z.name.trim())
      .map(z => ({ ...z, name: z.name.trim(), einheit: z.einheit.trim(), menge: parseNum(z.menge) })),
    schritte: f.schritte.map(s => s.trim()).filter(Boolean),
  });

  const speichernAusForm = async (form, modus) => {
    const rezept = normalisiereForm(form);
    if (!rezept.zutaten.length) { zeigeToast("Trag mindestens eine Zutat ein."); return; }
    if (!rezept.schritte.length) { zeigeToast("Trag mindestens einen Zubereitungsschritt ein."); return; }
    let hinweis = "Rezept gespeichert.";
    if (modus !== "bearbeiten") {
      if (online && apiKey) {
        setBusy("Schlagwörter werden generiert …");
        try {
          const t = await generiereTags(rezept);
          rezept.zutatenTags = t.zutatenTags;
          rezept.kategorieTags = t.kategorieTags;
        } catch (e) {
          hinweis = "Gespeichert – Tags konnten nicht generiert werden. Generiere sie im Rezept neu.";
        }
        setBusy(null);
      } else {
        hinweis = online
          ? "Gespeichert. Für KI-Tags fehlt der API-Key (Einstellungen)."
          : "Offline gespeichert. Schlagwörter & Nährwerte kannst du online per KI ergänzen.";
      }
    }
    const existiert = rezepte.some(r => r.id === rezept.id);
    speichereRezepte(existiert ? rezepte.map(r => r.id === rezept.id ? rezept : r) : [...rezepte, rezept]);
    setView({ name: "detail", id: rezept.id });
    zeigeToast(hinweis);
  };

  const tagsNeuGenerieren = async (rezept) => {
    setBusy("Schlagwörter werden generiert …");
    try {
      const t = await generiereTags(rezept);
      aktualisiereRezept({ ...rezept, zutatenTags: t.zutatenTags, kategorieTags: t.kategorieTags });
      zeigeToast("Schlagwörter aktualisiert.");
    } catch (e) {
      zeigeToast("Tags konnten nicht generiert werden: " + (e.message || "unbekannter Fehler"));
    }
    setBusy(null);
  };

  const naehrwerteBerechnen = async (rezept) => {
    setBusy("Nährwerte werden berechnet …");
    try {
      const nw = await berechneNaehrwerte(rezept);
      aktualisiereRezept({ ...rezept, naehrwerte: nw });
      zeigeToast("Nährwerte aktualisiert.");
    } catch (e) {
      zeigeToast("Nährwerte konnten nicht berechnet werden: " + (e.message || "unbekannter Fehler"));
    }
    setBusy(null);
  };

  const teilenRezept = async (rezept) => {
    const m = await teileInhalt({
      titel: rezept.titel,
      text: rezeptAlsText(rezept),
      dateiName: (rezept.titel.replace(/[^\wäöüÄÖÜß-]+/g, "-").toLowerCase() || "rezept") + ".rezept.json",
      daten: { app: "rezeptkiste", typ: "rezept", version: SCHEMA_VERSION, rezept },
    });
    if (m) zeigeToast(m);
  };

  const teilenListe = async () => {
    const m = await teileInhalt({
      titel: "Einkaufsliste",
      text: listeAlsText(einkauf.artikel || []),
      dateiName: "einkaufsliste.json",
      daten: { app: "rezeptkiste", typ: "einkaufsliste", version: SCHEMA_VERSION, artikel: einkauf.artikel || [] },
    });
    if (m) zeigeToast(m);
  };

  const backupExport = async () => {
    const m = await teileInhalt({
      titel: "Rezeptkiste-Backup",
      text: "Rezeptkiste-Backup vom " + new Date().toLocaleDateString("de-DE"),
      dateiName: "rezeptkiste-backup.json",
      daten: { app: "rezeptkiste", typ: "backup", version: SCHEMA_VERSION, rezepte, kategorien, einkauf },
    });
    if (m) zeigeToast(m);
  };

  const backupImport = async (file) => {
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      const roh = j && Array.isArray(j.rezepte) ? j : null;
      if (!roh) throw new Error("kein Rezeptkiste-Backup erkannt");
      const importiert = roh.rezepte.map(normalisiereRezept);
      const map = new Map(rezepte.map(r => [r.id, r]));
      for (const r of importiert) map.set(r.id, r);
      speichereRezepte([...map.values()]);
      if (Array.isArray(roh.kategorien))
        speichereKategorien([...new Set([...kategorien, ...roh.kategorien.map(String)])]);
      if (roh.einkauf && Array.isArray(roh.einkauf.artikel) && roh.einkauf.artikel.length && !(einkauf.artikel || []).length)
        setEinkauf(roh.einkauf);
      zeigeToast(importiert.length + " Rezepte übernommen (mit vorhandenen zusammengeführt).");
    } catch (e) {
      zeigeToast("Backup-Import fehlgeschlagen: " + (e.message || "ungültige Datei"));
    }
  };

  const loeschen = (rezept) => {
    speichereRezepte(rezepte.filter(r => r.id !== rezept.id));
    setView({ name: "liste" });
    zeigeToast("Rezept gelöscht.");
  };

  const aktuelles = view.id ? rezepte.find(r => r.id === view.id) : null;

  const nav = () => (
    <>
      <button className={"navbtn" + (view.name === "liste" || view.name === "detail" ? " on" : "")}
        onClick={() => setView({ name: "liste" })}>Rezepte</button>
      <button className={"navbtn" + (view.name === "einkauf" ? " on" : "")}
        onClick={() => setView({ name: "einkauf" })}>
        Einkauf{(einkauf.artikel || []).filter(a => !a.checked).length > 0 ? " · " + einkauf.artikel.filter(a => !a.checked).length : ""}
      </button>
      <button className={"navbtn" + (view.name === "import" ? " on" : "")}
        onClick={() => setView({ name: "import" })}>Import</button>
      <button className="navbtn cta" onClick={() => setView({ name: "neu" })}>+ Rezept</button>
      <button className={"navbtn" + (view.name === "einstellungen" ? " on" : "")} aria-label="Einstellungen"
        title="Einstellungen" onClick={() => setView({ name: "einstellungen" })}>⚙</button>
    </>
  );

  return (
    <div className="app">
      <style>{CSS}</style>
      <header className="hdr">
        <div className="wrap">
          <span className="brand">🥕 Rezeptkiste</span>
          {nav()}
        </div>
      </header>
      {!online && (
        <div className="offline">
          Offline-Modus: Rezepte & Einkaufsliste funktionieren. KI-Funktionen und Nährwerttabellen sind nur online verfügbar.
        </div>
      )}

      <main className="wrap">
        {!geladen ? (
          <div className="leer"><div className="spinner" /><p>Rezepte werden geladen …</p></div>
        ) : view.name === "liste" ? (
          <ListeView rezepte={rezepte}
            oeffnen={(id) => setView({ name: "detail", id })}
            neu={() => setView({ name: "neu" })}
            importieren={() => setView({ name: "import" })} />
        ) : view.name === "neu" ? (
          <FormView start={leeresRezept()} modus="neu" kategorien={kategorien}
            aufKategorien={speichereKategorien}
            speichern={(f) => speichernAusForm(f, "neu")}
            abbrechen={() => setView({ name: "liste" })} />
        ) : view.name === "bearbeiten" && aktuelles ? (
          <FormView
            start={{ ...aktuelles, zutaten: aktuelles.zutaten.map(z => ({ ...z, menge: z.menge !== null && z.menge !== undefined ? fmtMenge(z.menge) : "" })) }}
            modus="bearbeiten" kategorien={kategorien}
            aufKategorien={speichereKategorien}
            speichern={(f) => speichernAusForm(f, "bearbeiten")}
            abbrechen={() => setView({ name: "detail", id: aktuelles.id })} />
        ) : view.name === "importVorschau" && view.rezept ? (
          <FormView start={view.rezept} modus="import" kategorien={kategorien}
            aufKategorien={speichereKategorien}
            speichern={(f) => speichernAusForm(f, "import")}
            abbrechen={() => setView({ name: "import" })} />
        ) : view.name === "detail" && aktuelles ? (
          <DetailView key={aktuelles.id} rezept={aktuelles} online={online}
            bewerten={(w) => aktualisiereRezept({ ...aktuelles, bewertung: w })}
            bearbeiten={() => setView({ name: "bearbeiten", id: aktuelles.id })}
            loeschen={() => loeschen(aktuelles)}
            kochen={() => setView({ name: "kochen", id: aktuelles.id })}
            zurEinkaufsliste={() => setView({ name: "einkauf", vorauswahl: aktuelles.id })}
            tagsAendern={aktualisiereRezept}
            tagsNeu={() => tagsNeuGenerieren(aktuelles)}
            naehrwerteBerechnen={() => naehrwerteBerechnen(aktuelles)}
            teilen={() => teilenRezept(aktuelles)} />
        ) : view.name === "einkauf" ? (
          <EinkaufView key={view.vorauswahl || view.beitretenCode || "einkauf"} rezepte={rezepte}
            einkauf={einkauf} setEinkauf={setEinkauf} vorauswahl={view.vorauswahl}
            teilenListe={teilenListe} melde={zeigeToast}
            syncUrl={syncUrl} startCode={view.beitretenCode} />
        ) : view.name === "import" ? (
          <ImportView
            fertig={(rezept) => setView({ name: "importVorschau", rezept })}
            fehler={zeigeToast} />
        ) : view.name === "einstellungen" ? (
          <EinstellungenView apiKey={apiKey} speichernKey={speichernKey} online={online} backupExport={backupExport} backupImport={backupImport} syncUrl={syncUrl} speichernSyncUrl={speichernSyncUrl} />
        ) : (
          <div className="leer"><p>Dieses Rezept gibt es nicht mehr.</p>
            <button className="btn primaer" onClick={() => setView({ name: "liste" })}>Zur Übersicht</button></div>
        )}
      </main>

      {view.name === "kochen" && aktuelles && (
        <KochModus rezept={aktuelles} schliessen={() => setView({ name: "detail", id: aktuelles.id })} />
      )}

      {busy && (
        <div className="busy"><div className="box"><div className="spinner" />{busy}</div></div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
