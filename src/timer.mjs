// Kochtimer: laufen unabhängig vom Kochmodus und klingeln überall in der App.
//
// Gemerkt wird, WANN ein Timer endet, nicht wie viel übrig ist. So stimmt die Restzeit auch,
// wenn das Handy gesperrt war, die App im Hintergrund lag oder neu geladen wurde.
import { uid } from "./logik.mjs";

const TAKT_MS = 250;
export const KLINGELDAUER_MS = 60_000;
// So lange klingelt ein Timer noch nach, der endete, während die App nicht lief
const NACHKLINGELN_MS = 10 * 60_000;
// Danach interessiert ein nicht bestätigter Timer niemanden mehr
const VERFALL_MS = 12 * 3600_000;

/* ---------- Zeit aus dem Schritttext ---------- */
const ZAHL = "(\\d+\\s*/\\s*\\d+|\\d+(?:[.,]\\d+)?)";
const STD = "\\s*(?:std\\b\\.?|stunden?\\b|h\\b)";
const MIN = "\\s*(?:min\\b\\.?|minuten?\\b)";
const STD_UND_MIN = new RegExp(ZAHL + STD + "\\s*(?:und\\s*)?" + ZAHL + MIN, "i");
const NUR_MIN = new RegExp(ZAHL + MIN, "i");
const NUR_STD = new RegExp(ZAHL + STD, "i");
const zahl = (s) => {
  const [a, b] = s.split("/").map(x => parseFloat(x.replace(",", ".")));
  return b === undefined ? a : b ? a / b : 0;
};
/* Minuten für den Timer eines Schritts, null ohne Zeitangabe */
export function timerMinuten(text) {
  const t = String(text || "");
  const beide = t.match(STD_UND_MIN);
  const min = !beide && t.match(NUR_MIN);
  const std = !beide && !min && t.match(NUR_STD);
  const m = beide ? zahl(beide[1]) * 60 + zahl(beide[2]) : min ? zahl(min[1]) : std ? zahl(std[1]) * 60 : 0;
  return m > 0 ? m : null;
}

/* ---------- Anzeige ---------- */
export const restSekunden = (timer, jetzt) => Math.max(0, Math.ceil((timer.ende - jetzt) / 1000));
export function fmtRest(s) {
  const zwei = (n) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return (h ? h + ":" : "") + zwei(Math.floor(s / 60) % 60) + ":" + zwei(s % 60);
}
/* „vor 3 Min“, wenn ein Timer schon eine Weile fertig ist */
export function fertigSeit(timer, jetzt) {
  const min = Math.floor((jetzt - timer.ende) / 60_000);
  return min < 1 ? "" : min < 60 ? "vor " + min + " Min" : "vor " + Math.floor(min / 60) + " Std";
}

/* ---------- Laufende Timer ---------- */
const istTimer = (t) => !!t && typeof t.id === "string" && Number.isFinite(t.ende) && Number.isFinite(t.schritt);

/* lesen/schreiben: dauerhafter Speicher. klingel: { entsperren, an, aus }. */
export function timerSpeicher({ lesen, schreiben, klingel, jetzt = Date.now }) {
  const hoerer = new Set();
  const gemeldet = new Set(); // Timer, die hier schon geklingelt haben
  let takt = null;
  let anzeige = "";
  let stand = { timer: [], jetzt: jetzt() };

  const gueltige = (liste) => (Array.isArray(liste) ? liste : []).filter(t => istTimer(t) && jetzt() - t.ende < VERFALL_MS);
  const ticken = () => {
    const n = jetzt();
    const neuFertig = stand.timer.filter(t => t.ende <= n && !gemeldet.has(t.id));
    neuFertig.forEach(t => gemeldet.add(t.id));
    if (neuFertig.some(t => n - t.ende < NACHKLINGELN_MS)) klingel.an();
    // Nur neu zeichnen, wenn sich etwas Sichtbares ändert
    const neu = stand.timer.map(t => t.id + ":" + restSekunden(t, n) + fertigSeit(t, n)).join();
    if (neu !== anzeige) { anzeige = neu; stand = { ...stand, jetzt: n }; hoerer.forEach(f => f()); }
  };
  const uebernehmen = (timer) => {
    stand = { timer, jetzt: jetzt() };
    anzeige = "";
    if (!timer.some(t => t.ende <= stand.jetzt)) klingel.aus();
    if (timer.length && !takt) takt = setInterval(ticken, TAKT_MS);
    if (!timer.length) { clearInterval(takt); takt = null; }
    ticken();
    hoerer.forEach(f => f());
  };
  const setzen = (timer) => { uebernehmen(timer); schreiben(timer); };

  return {
    stand: () => stand,
    abonnieren: (f) => { hoerer.add(f); return () => hoerer.delete(f); },
    ticken,
    tonFreigeben: () => klingel.entsperren(),
    /* Aus dem Speicher holen: beim App-Start und wenn ein anderer Tab etwas geändert hat */
    laden: () => uebernehmen(gueltige(lesen())),
    /* Je Schritt läuft höchstens ein Timer. Aus einem Tippen heraus aufrufen, sonst bleibt er am iPhone stumm. */
    starten: ({ rezeptId, titel, schritt, minuten }) => {
      klingel.entsperren();
      const neu = { id: uid(), rezeptId, titel, schritt, minuten, ende: jetzt() + Math.round(minuten * 60_000) };
      setzen([...stand.timer.filter(t => t.rezeptId !== rezeptId || t.schritt !== schritt), neu]);
      return neu;
    },
    /* Abbrechen oder „OK“ nach dem Klingeln */
    beenden: (id) => {
      gemeldet.delete(id);
      setzen(stand.timer.filter(t => t.id !== id));
    },
    stoppen: () => { clearInterval(takt); takt = null; klingel.aus(); },
  };
}

/* ---------- Klingelton ---------- */
/* Drei kurze Töne, eine Pause, bis jemand „OK“ tippt, höchstens KLINGELDAUER_MS. Ohne Tondatei, damit es offline geht. */
export function erzeugeKlingel(fenster = window) {
  let ctx = null;
  let runde = null;
  let ende = null;
  const nav = fenster.navigator || {};
  // „playback“ klingelt am iPhone auch im Stummmodus (ab iOS 17). Nur solange es klingelt, sonst stoppt es Musik.
  const tonart = (art) => { try { if (nav.audioSession) nav.audioSession.type = art; } catch (e) {} };
  const wecken = () => {
    try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
  };
  const piep = (start) => {
    const ton = ctx.createOscillator(), laut = ctx.createGain();
    ton.type = "square";
    ton.frequency.value = 1046;
    laut.gain.setValueAtTime(0.0001, start);
    laut.gain.exponentialRampToValueAtTime(0.35, start + 0.01);
    laut.gain.setValueAtTime(0.35, start + 0.13);
    laut.gain.exponentialRampToValueAtTime(0.0001, start + 0.17);
    ton.connect(laut).connect(ctx.destination);
    ton.start(start);
    ton.stop(start + 0.18);
  };
  const klingeln = () => {
    try { if (nav.vibrate) nav.vibrate([180, 60, 180, 60, 180]); } catch (e) {}
    if (!ctx) return;
    if (ctx.state !== "running") { wecken(); return; } // nächste Runde versucht es wieder
    [0, 0.24, 0.48].forEach(d => piep(ctx.currentTime + 0.02 + d));
  };
  const aus = () => {
    if (!runde) return;
    clearInterval(runde);
    clearTimeout(ende);
    runde = ende = null;
    try { if (nav.vibrate) nav.vibrate(0); } catch (e) {}
    tonart("auto");
  };
  return {
    /* Browser geben Ton erst nach einem Tippen frei */
    entsperren: () => {
      const Ton = fenster.AudioContext || fenster.webkitAudioContext;
      if (!Ton) return;
      try { if (!ctx || ctx.state === "closed") ctx = new Ton(); } catch (e) { return; }
      if (ctx.state !== "running") wecken();
    },
    an: () => {
      aus();
      tonart("playback");
      runde = setInterval(klingeln, 1400);
      ende = setTimeout(aus, KLINGELDAUER_MS);
      klingeln();
    },
    aus,
  };
}
