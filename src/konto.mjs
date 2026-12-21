/* Nutzerkonten in der App: reine Logik ohne React und ohne localStorage, damit sie mit
   `npm test` geprüft werden kann. Die Oberfläche steht in app.jsx (KontoView).
   Gegenstück im Backend: worker/konto.mjs (Endpunkte unter /api/konto). */

/** Standard-Server für Konten, wenn weder die Einladung noch die Einstellungen einen nennen. */
export const STANDARD_KONTO_SERVER = "https://rezeptkiste-pwa.rezeptkiste.workers.dev";

export const CODE_LAENGE = 25;

/** Wie im Backend: Groß/klein, Leerzeichen, Bindestriche egal, O→0, I/L→1. */
export function normalisiereCode(eingabe) {
  return String(eingabe || "").toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1")
    .replace(/[^0-9A-Z]/g, "").slice(0, CODE_LAENGE);
}

/** Für das Eingabefeld: normalisiert und in Fünfergruppen, z. B. „7Q2MX-4K…“. */
export function formatiereCode(eingabe) {
  const n = normalisiereCode(eingabe);
  return (n.match(/.{1,5}/g) || []).join("-");
}

export const istVollstaendigerCode = (eingabe) => normalisiereCode(eingabe).length === CODE_LAENGE;

const basis = (url) => String(url || "").trim().replace(/\/+$/, "");

/**
 * Liest einen Einladungslink aus dem Fragment der Adresse:
 * #einladung=<token>  oder  #einladung=<token>&server=<url-kodiert>
 * Liefert { token, server } (server ggf. "") oder null.
 */
export function liesEinladung(hash) {
  const text = String(hash || "").replace(/^#/, "");
  if (!text) return null;
  const params = new URLSearchParams(text);
  const token = params.get("einladung") || "";
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  let server = basis(params.get("server") || "");
  if (server && !/^https?:\/\/[^\s/]+/i.test(server)) server = "";
  return { token, server };
}

/** Baut den Einladungslink zur App; der Server steht nur drin, wenn er vom Standard abweicht. */
export function einladungsLink(appUrl, token, server) {
  const s = basis(server);
  const app = String(appUrl || "").replace(/#.*$/, "");
  return app + "#einladung=" + encodeURIComponent(token)
    + (s && s !== STANDARD_KONTO_SERVER ? "&server=" + encodeURIComponent(s) : "");
}

/** Text für die Datei mit den Wiederherstellungscodes. */
export function codesAlsText(anzeigename, codes, jetzt = Date.now()) {
  const d = new Date(jetzt);
  const datum = d.getDate() + "." + (d.getMonth() + 1) + "." + d.getFullYear();
  return [
    "Rezeptkiste – Wiederherstellungscodes",
    "Konto: " + (anzeigename || ""),
    "Erstellt am " + datum,
    "",
    "Mit jedem Code kannst du dich genau einmal anmelden (Mehr → Einstellungen → Konto → Anmelden).",
    "Bewahre die Codes sicher auf, z. B. im Passwortmanager. Wer einen Code hat, kann sich als du anmelden.",
    "",
    ...(codes || []).map((c, i) => String(i + 1).padStart(2, " ") + ". " + c),
    "",
  ].join("\n");
}

/** Vorschlag für den Gerätenamen einer Sitzung, aus dem User-Agent. */
export function geraetVorschlag(ua) {
  const u = String(ua || "");
  if (/iPad/i.test(u)) return "iPad";
  if (/iPhone/i.test(u)) return "iPhone";
  if (/Android/i.test(u)) return /Mobile/i.test(u) ? "Android-Handy" : "Android-Tablet";
  if (/Windows/i.test(u)) return "Windows-PC";
  if (/Macintosh|Mac OS X/i.test(u)) return "Mac";
  if (/Linux/i.test(u)) return "Linux-PC";
  return "Browser";
}

/** Verständliche Fehlermeldung zu einer fehlgeschlagenen Konto-Anfrage. */
export function kontoFehlerText(fehler, wofuer = "") {
  const f = fehler || {};
  if (f.offline) return "Keine Verbindung zum Server. Bitte prüfe deine Internetverbindung und versuch es erneut.";
  switch (f.status) {
    case 401:
      if (wofuer === "code") return "Dieser Code stimmt nicht oder wurde schon benutzt.";
      return "Du bist nicht mehr angemeldet.";
    case 403: return "Dafür fehlen deinem Konto die Rechte.";
    case 404: return wofuer === "konto" ? "Der Server kennt noch keine Konten – ist die Sync-Server-Adresse richtig?" : "Nicht gefunden.";
    case 429: return "Zu viele Versuche. Bitte warte etwa 15 Minuten und versuch es dann erneut.";
    case 503: return "Konten sind auf diesem Server noch nicht eingerichtet.";
    case 400:
      if (wofuer === "registrieren") return "Diese Einladung ist ungültig, abgelaufen oder wurde schon benutzt. Bitte um eine neue.";
      return (f.daten && f.daten.fehler) || "Die Anfrage war ungültig.";
    default: return "Der Server antwortet gerade nicht richtig (" + (f.status || "?") + "). Bitte später erneut versuchen.";
  }
}

/**
 * Eine Anfrage an /api/konto. fetchFn ist austauschbar (Tests).
 * Liefert { ok, status, daten, offline, abgemeldet }: abgemeldet = true heißt,
 * der Server kennt das mitgeschickte Sitzungs-Token nicht mehr – die App verwirft es dann.
 */
export async function kontoAnfrage(fetchFn, server, pfad, { methode = "GET", body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  let res;
  try {
    res = await fetchFn(basis(server || STANDARD_KONTO_SERVER) + "/api/konto" + pfad, {
      method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    return { ok: false, status: 0, daten: null, offline: true, abgemeldet: false };
  }
  let daten = null;
  try { daten = await res.json(); } catch (e) { daten = null; }
  return { ok: res.ok, status: res.status, daten, offline: false, abgemeldet: !!token && res.status === 401 };
}

/** Datum kurz: „21.12.2026“. */
export function kurzesDatum(zeit) {
  const d = new Date(zeit);
  return d.getDate() + "." + (d.getMonth() + 1) + "." + d.getFullYear();
}
