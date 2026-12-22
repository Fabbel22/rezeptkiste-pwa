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
 * Liefert { token, server } (server ggf. "") oder null; mit &liste=<code> zusätzlich { liste }:
 * die gemeinsame Einkaufsliste, der die App nach dem Anlegen des Kontos beitritt.
 */
export function liesEinladung(hash) {
  const text = String(hash || "").replace(/^#/, "");
  if (!text) return null;
  const params = new URLSearchParams(text);
  const token = params.get("einladung") || "";
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  let server = basis(params.get("server") || "");
  if (server && !/^https?:\/\/[^\s/]+/i.test(server)) server = "";
  const liste = params.get("liste") || "";
  return /^[A-Za-z0-9_-]{1,64}$/.test(liste) ? { token, server, liste } : { token, server };
}

/** Baut den Einladungslink zur App; der Server steht nur drin, wenn er vom Standard abweicht. */
export function einladungsLink(appUrl, token, server, liste) {
  const s = basis(server);
  const app = String(appUrl || "").replace(/#.*$/, "");
  return app + "#einladung=" + encodeURIComponent(token)
    + (s && s !== STANDARD_KONTO_SERVER ? "&server=" + encodeURIComponent(s) : "")
    + (liste ? "&liste=" + encodeURIComponent(liste) : "");
}

/* ---------- Benutzername und Passwort ---------- */

export const PASSWORT_MIN = 10;
export const PASSWORT_RUNDEN = 600000;

/** Wie im Backend: ohne Groß/klein und doppelte Leerzeichen. */
export function normalisiereBenutzername(name) {
  return String(name ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

/** Meldung, was an Benutzername bzw. Passwort noch fehlt – oder "". */
export function benutzernameFehler(name) {
  return /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{1,39}$/u.test(normalisiereBenutzername(name))
    ? "" : "Der Benutzername braucht 2–40 Zeichen: Buchstaben, Ziffern, Leerzeichen, Punkt, _ oder -.";
}
export function emailFehler(email) {
  const e = String(email || "").trim();
  return e.length <= 254 && /^[^\s@<>]+@[^\s@<>.]+(\.[^\s@<>.]+)+$/.test(e) ? "" : "Bitte gib eine gültige E-Mail-Adresse an.";
}
export function passwortFehler(passwort) {
  return String(passwort || "").length >= PASSWORT_MIN ? "" : "Das Passwort braucht mindestens " + PASSWORT_MIN + " Zeichen.";
}

/**
 * Leitet aus dem Passwort den Schlüssel ab, der an den Server geht – das Passwort selbst bleibt
 * im Browser. PBKDF2-SHA256, das Salz hängt am Benutzernamen.
 */
export async function passwortSchluessel(benutzername, passwort) {
  const kodiere = (t) => new TextEncoder().encode(t);
  const key = await crypto.subtle.importKey("raw", kodiere(String(passwort).normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: "SHA-256", iterations: PASSWORT_RUNDEN,
    salt: kodiere("rezeptkiste:" + normalisiereBenutzername(benutzername)),
  }, key, 256);
  return bufferZuBase64url(bits);
}

/** Link eines Admins zum Neusetzen: #passwort=<token>[&server=…] → { token, server } oder null. */
export function liesPasswortLink(hash) {
  const params = new URLSearchParams(String(hash || "").replace(/^#/, ""));
  const token = params.get("passwort") || "";
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  let server = basis(params.get("server") || "");
  if (server && !/^https?:\/\/[^\s/]+/i.test(server)) server = "";
  return { token, server };
}

export function passwortLink(appUrl, token, server) {
  const s = basis(server);
  return String(appUrl || "").replace(/#.*$/, "") + "#passwort=" + encodeURIComponent(token)
    + (s && s !== STANDARD_KONTO_SERVER ? "&server=" + encodeURIComponent(s) : "");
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
      if (wofuer === "passwort") return "Benutzername oder Passwort stimmt nicht.";
      return "Du bist nicht mehr angemeldet.";
    case 403:
      if (f.daten && f.daten.fehler === "Konto gesperrt") return "Dieses Konto ist gesperrt. Bitte wende dich an einen Admin.";
      return "Dafür fehlen deinem Konto die Rechte.";
    case 409: return (f.daten && f.daten.fehler) || "Das geht so nicht.";
    case 404: return wofuer === "konto" ? "Der Server kennt noch keine Konten – ist die Sync-Server-Adresse richtig?" : "Nicht gefunden.";
    case 429: return "Zu viele Versuche. Bitte warte etwa 15 Minuten und versuch es dann erneut.";
    case 503: return "Konten sind auf diesem Server noch nicht eingerichtet.";
    case 400:
      if (wofuer === "registrieren" && !/Einladung/.test((f.daten && f.daten.fehler) || "Einladung")) return f.daten.fehler;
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

/* ---------- Passkeys (WebAuthn) ----------
   Der Server (@simplewebauthn/server) liefert Optionen als JSON mit base64url-Texten;
   navigator.credentials braucht dagegen ArrayBuffer – und die Antwort muss wieder JSON werden.
   Eigene kleine Umwandlung statt PublicKeyCredential.parse…FromJSON, weil das noch nicht
   jeder Browser kann. */

export function base64urlZuBuffer(text) {
  const s = String(text || "").replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export function bufferZuBase64url(buffer) {
  if (!buffer) return undefined;
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const credListe = (liste) => (Array.isArray(liste) ? liste : []).map((c) => ({ ...c, id: base64urlZuBuffer(c.id) }));

/** Optionen zum Anlegen eines Passkeys (vom Server) → publicKey für navigator.credentials.create */
export function erstellOptionenAusJson(o) {
  const { hints, ...rest } = o || {};
  return {
    ...rest,
    challenge: base64urlZuBuffer(o.challenge),
    user: { ...o.user, id: base64urlZuBuffer(o.user.id) },
    excludeCredentials: credListe(o.excludeCredentials),
  };
}

/** Optionen zum Anmelden (vom Server) → publicKey für navigator.credentials.get */
export function anmeldeOptionenAusJson(o) {
  const { hints, ...rest } = o || {};
  return { ...rest, challenge: base64urlZuBuffer(o.challenge), allowCredentials: credListe(o.allowCredentials) };
}

/** Antwort von navigator.credentials.create → JSON für den Server */
export function erstellAntwortAlsJson(cred) {
  const r = cred.response;
  return {
    id: cred.id,
    rawId: bufferZuBase64url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufferZuBase64url(r.clientDataJSON),
      attestationObject: bufferZuBase64url(r.attestationObject),
      transports: typeof r.getTransports === "function" ? r.getTransports() : [],
    },
    clientExtensionResults: typeof cred.getClientExtensionResults === "function" ? cred.getClientExtensionResults() : {},
    authenticatorAttachment: cred.authenticatorAttachment || undefined,
  };
}

/** Antwort von navigator.credentials.get → JSON für den Server */
export function anmeldeAntwortAlsJson(cred) {
  const r = cred.response;
  return {
    id: cred.id,
    rawId: bufferZuBase64url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufferZuBase64url(r.clientDataJSON),
      authenticatorData: bufferZuBase64url(r.authenticatorData),
      signature: bufferZuBase64url(r.signature),
      userHandle: r.userHandle ? bufferZuBase64url(r.userHandle) : undefined,
    },
    clientExtensionResults: typeof cred.getClientExtensionResults === "function" ? cred.getClientExtensionResults() : {},
    authenticatorAttachment: cred.authenticatorAttachment || undefined,
  };
}

/** Verständliche Meldung zu einem Fehler aus navigator.credentials (oder vom Server). */
export function passkeyFehlerText(e, wofuer = "anmelden") {
  const name = e && e.name;
  if (name === "NotAllowedError" || name === "AbortError") return "Abgebrochen oder Zeit abgelaufen – du kannst es einfach noch einmal versuchen.";
  if (name === "InvalidStateError") return "Auf diesem Gerät gibt es schon einen Passkey für dein Konto.";
  if (name === "SecurityError") return "Passkeys gehen nur auf der richtigen Adresse der App (HTTPS).";
  if (name === "NotSupportedError") return "Dieses Gerät oder dieser Browser unterstützt keine Passkeys.";
  if (e && (typeof e.status === "number" || e.offline)) {
    if (e.status === 401 && wofuer === "anmelden") return "Dieser Passkey ist keinem Konto mehr zugeordnet oder wurde entfernt.";
    if (e.status === 409) return "Dieser Passkey ist schon registriert.";
    if (e.status === 400) return "Der Passkey konnte nicht geprüft werden. Bitte versuch es noch einmal.";
    return kontoFehlerText(e);
  }
  return "Mit dem Passkey hat es nicht geklappt. Bitte versuch es erneut.";
}

/** Ruhiger Fall: Nutzer hat abgebrochen (kein roter Fehler nötig). */
export const istPasskeyAbbruch = (e) => !!e && (e.name === "NotAllowedError" || e.name === "AbortError");

/** Gibt es WebAuthn in diesem Browser? */
export const passkeysMoeglich = (w) => !!(w && w.PublicKeyCredential && w.navigator && w.navigator.credentials);

/** „zuletzt aktiv“ für die Mitgliederliste: heute, gestern, vor n Tagen, sonst Datum. */
export function zuletztAktivText(ms, jetzt = Date.now()) {
  if (!ms) return "noch nie aktiv";
  const tag = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const tage = Math.round((tag(jetzt) - tag(ms)) / 86400000);
  if (tage <= 0) return "heute aktiv";
  if (tage === 1) return "gestern aktiv";
  if (tage < 7) return "vor " + tage + " Tagen aktiv";
  return "zuletzt aktiv am " + kurzesDatum(ms);
}

/** Darf diese Aktion im Menü angeboten werden? (Der Server prüft es ohnehin noch einmal.) */
export function mitgliedAktionen(n, alle) {
  const aktiveAdmins = (alle || []).filter((x) => x.rolle === "admin" && !x.gesperrt).length;
  const letzterAdmin = n.rolle === "admin" && !n.gesperrt && aktiveAdmins <= 1;
  return {
    adminMachen: n.rolle !== "admin",
    adminEntziehen: n.rolle === "admin" && !letzterAdmin,
    sperren: !n.gesperrt && !n.du && !letzterAdmin,
    entsperren: !!n.gesperrt,
    neueCodes: true,
    entfernen: !letzterAdmin && !n.du,
  };
}
