// Push-Mitteilung, wenn ein Kochtimer abläuft, während das Handy gesperrt oder die App zu ist.
// Die App meldet laufende Timer beim Server an (worker/wecker.mjs), der schickt zur Endzeit die Mitteilung.
import { STANDARD_KONTO_SERVER, basis } from "./konto.mjs";

/* Was auf diesem Gerät geht: "bereit", "blockiert", "installieren" (iPhone, noch nicht auf dem Home-Bildschirm) oder "unmoeglich" */
export function pushLage(fenster = window) {
  const nav = fenster.navigator;
  if (nav.serviceWorker && fenster.PushManager && fenster.Notification) {
    return fenster.Notification.permission === "denied" ? "blockiert" : "bereit";
  }
  return nav.standalone === false ? "installieren" : "unmoeglich";
}

/* Adresse in der Mitteilung: führt zum Schritt, dessen Timer abgelaufen ist (#timer=REZEPT:SCHRITT) */
export const timerLink = (seite, t) => seite + "#timer=" + encodeURIComponent(t.rezeptId) + ":" + t.schritt;
export function liesTimerLink(adresse) {
  const m = String(adresse || "").match(/#timer=([^:&]+):(\d{1,4})$/);
  if (!m) return null;
  try { return { rezeptId: decodeURIComponent(m[1]), schritt: Number(m[2]) }; } catch (e) { return null; }
}

/* Ablage, in der der Service Worker (src/sw.js) die angetippte Mitteilung hinterlässt. Eine Nachricht allein
   reicht nicht: Sie geht verloren, wenn das Handy die App gerade erst aufweckt. Nur einmal und nur frisch gültig. */
const ZIEL = "timer-ziel";
const ZIEL_GILT_MS = 60_000;
export async function holeTimerZiel(ablage, jetzt = Date.now()) {
  try {
    if (!ablage || !await ablage.has(ZIEL)) return null;
    const cache = await ablage.open(ZIEL);
    const treffer = await cache.match("./timer-ziel");
    if (!treffer || !await cache.delete("./timer-ziel")) return null; // ein anderer Aufruf war schneller
    const { url, zeit } = await treffer.json();
    return jetzt - zeit < ZIEL_GILT_MS ? liesTimerLink(url) : null;
  } catch (e) { return null; }
}

const alsBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const gleicherSchluessel = (puffer, bytes) => {
  const a = puffer && new Uint8Array(puffer);
  return !!a && a.length === bytes.length && a.every((b, i) => b === bytes[i]);
};

/* Push-Abo dieses Geräts holen, bei Bedarf neu anlegen. Die Erlaubnis muss schon erteilt sein. */
export async function holeAbo(registrierung, schluessel) {
  const bytes = alsBytes(schluessel);
  const alt = await registrierung.pushManager.getSubscription();
  if (alt && gleicherSchluessel(alt.options && alt.options.applicationServerKey, bytes)) return alt.toJSON();
  if (alt) await alt.unsubscribe();
  return (await registrierung.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })).toJSON();
}

/* Anfrage an /api/wecker. Wirft Error mit .status (0 = keine Verbindung). */
export async function weckerAnfrage(fetchFn, server, sitzung, pfad = "", { methode = "GET", body } = {}) {
  let res;
  try {
    res = await fetchFn(basis(server || STANDARD_KONTO_SERVER) + "/api/wecker" + pfad, {
      method: methode, keepalive: true, // geht auch raus, wenn das Handy gleich danach gesperrt wird
      headers: { Authorization: "Bearer " + sitzung, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) { throw Object.assign(new Error("keine Verbindung"), { status: 0 }); }
  const daten = await res.json().catch(() => null);
  if (res.ok && daten) return daten;
  throw Object.assign(new Error((daten && daten.fehler) || "Fehler " + res.status), { status: res.status });
}

/* Hält den Server auf dem Stand der laufenden Timer. Gemerkt wird je Timer-ID die gemeldete Endzeit.
   lesen/schreiben: dieser Merker, dauerhaft. anfrage(pfad, opts). abo(): Push-Abo. */
export function weckerAbgleich({ lesen, schreiben, anfrage, abo, seite, jetzt = Date.now }) {
  let laeuft = null;
  let offen = null;
  const lauf = async (timer) => {
    const gemeldet = { ...(lesen() || {}) };
    const da = new Set(timer.map(t => t.id));
    try {
      for (const [id, ende] of Object.entries(gemeldet)) {
        if (da.has(id)) continue;
        if (ende > jetzt()) await anfrage("/" + id, { methode: "DELETE" });
        delete gemeldet[id];
        schreiben(gemeldet);
      }
      for (const t of timer) {
        if (gemeldet[t.id] || t.ende <= jetzt()) continue;
        await anfrage("", {
          methode: "POST",
          body: { id: t.id, ende: t.ende, titel: "⏰ Timer fertig", text: t.titel + ", Schritt " + t.schritt, url: timerLink(seite, t), abo: await abo() },
        });
        gemeldet[t.id] = t.ende;
        schreiben(gemeldet);
      }
    } catch (e) { /* offline o. ä.: der nächste Abgleich versucht es wieder */ }
  };
  /* Nie zwei Läufe gleichzeitig, sonst überholt ein Abstellen das Stellen. Der letzte Stand gewinnt. */
  return (timer) => {
    offen = timer;
    if (!laeuft) laeuft = (async () => {
      while (offen) { const t = offen; offen = null; await lauf(t); }
      laeuft = null;
    })();
    return laeuft;
  };
}
