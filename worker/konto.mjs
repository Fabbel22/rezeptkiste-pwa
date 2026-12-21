/* Nutzerkonten der Rezeptkiste (Entwurf) – Endpunkte unter /api/konto.
   Ohne Cloudflare-Importe: arbeitet mit einem D1-kompatiblen Objekt (env.DB) und ist so
   auch in Node testbar (siehe test/konto.test.mjs).

   Konten gibt es nur per Einladung. Anmeldung per Passkey (WebAuthn) oder per
   einmaligem Wiederherstellungscode; danach gilt ein Sitzungs-Token (Bearer).
   Tokens und Codes werden nur als SHA-256-Hash gespeichert und nie geloggt. */

export const SITZUNG_MS = 90 * 24 * 3600 * 1000;
export const SITZUNG_VERLAENGERN_NACH_MS = 24 * 3600 * 1000; // rollierend, höchstens einmal am Tag schreiben
export const EINLADUNG_MS = 7 * 24 * 3600 * 1000;
export const CHALLENGE_MS = 5 * 60 * 1000;
export const ANZAHL_CODES = 10;
export const DROSSEL_FENSTER_MS = 15 * 60 * 1000;
export const DROSSEL_MAX = 10;
const MAX_BODY = 64 * 1024;

const STANDARD_RP_ID = "fabbel22.github.io";
const STANDARD_ORIGIN = "https://fabbel22.github.io";

/* ---------- Hilfen: Zufall, Hashes, Kodierung ---------- */

const zufallsBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

export function base64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 32 Byte = 256 Bit Zufall, base64url. */
const neuesToken = () => base64url(zufallsBytes(32));
/** 16 Byte = 128 Bit Zufall, base64url (für IDs). */
const neueId = () => base64url(zufallsBytes(16));

export async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Crockford-Base32 ohne I, L, O, U – gut abzutippen, Verwechslungen werden beim Normalisieren korrigiert.
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Wiederherstellungscode: 25 Zeichen (125 Bit Zufall) in Fünfergruppen, z. B. "7Q2MX-…". */
export function neuerCode() {
  const bytes = zufallsBytes(25);
  const zeichen = Array.from(bytes, (b) => CODE_ALPHABET[b & 31]).join("");
  return zeichen.match(/.{5}/g).join("-");
}

/** Kleinbuchstaben, Leerzeichen, Bindestriche und O/I/L-Verwechslungen sind egal. */
export function normalisiereCode(code) {
  return String(code || "").toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

const codeHash = (code) => sha256("code:" + normalisiereCode(code));

/** Vergleich in konstanter Zeit (über die Hashes, damit die Länge nichts verrät). */
async function gleich(a, b) {
  const [x, y] = await Promise.all([sha256(String(a)), sha256(String(b))]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

/* ---------- Konfiguration, CORS, Antworten ---------- */

function erlaubteOrigins(env) {
  return String(env.APP_ORIGIN || STANDARD_ORIGIN).split(",").map((s) => s.trim()).filter(Boolean);
}

const rpId = (env) => env.RP_ID || STANDARD_RP_ID;

export function istErlaubterOrigin(origin, env) {
  if (!origin) return false;
  if (erlaubteOrigins(env).includes(origin)) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin); // Entwicklung
}

export function corsHeader(request, env) {
  const origin = request.headers.get("Origin");
  const h = {
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
  if (istErlaubterOrigin(origin, env)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}

class Fehler extends Error {
  constructor(status, meldung) {
    super(meldung);
    this.status = status;
  }
}

async function leseBody(request) {
  const laenge = Number(request.headers.get("Content-Length") || 0);
  if (laenge > MAX_BODY) throw new Fehler(413, "Anfrage zu groß");
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Fehler(413, "Anfrage zu groß");
  if (!text) return {};
  let daten;
  try { daten = JSON.parse(text); } catch { throw new Fehler(400, "ungültiges JSON"); }
  if (!daten || typeof daten !== "object" || Array.isArray(daten)) throw new Fehler(400, "ungültige Anfrage");
  return daten;
}

const text = (wert, max) => String(wert ?? "").trim().slice(0, max);

/* ---------- Drosselung ---------- */

const drosselSchluessel = (request) => "ip:" + (request.headers.get("CF-Connecting-IP") || "unbekannt");

async function pruefeDrossel(db, schluessel, jetzt) {
  const zeile = await db.prepare("SELECT COUNT(*) AS n FROM anmeldeversuche WHERE schluessel = ? AND zeit > ?")
    .bind(schluessel, jetzt - DROSSEL_FENSTER_MS).first();
  if (zeile && zeile.n >= DROSSEL_MAX) throw new Fehler(429, "Zu viele Versuche, bitte später erneut probieren");
}

async function fehlversuchMerken(db, schluessel, jetzt) {
  await db.batch([
    db.prepare("INSERT INTO anmeldeversuche (schluessel, zeit) VALUES (?, ?)").bind(schluessel, jetzt),
    db.prepare("DELETE FROM anmeldeversuche WHERE zeit < ?").bind(jetzt - 24 * 3600 * 1000),
  ]);
}

/* ---------- Sitzungen ---------- */

async function sitzungAnlegen(db, nutzerId, geraet, jetzt) {
  const token = neuesToken();
  const stmt = db.prepare("INSERT INTO sitzungen (token_hash, id, nutzer_id, geraet, erstellt, laeuft_ab) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(await sha256(token), neueId(), nutzerId, text(geraet, 100) || null, jetzt, jetzt + SITZUNG_MS);
  return { token, stmt, laeuftAb: jetzt + SITZUNG_MS };
}

function bearerToken(request) {
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization") || "");
  return m ? m[1] : null;
}

/** Liefert { nutzer, sitzung } zum Bearer-Token oder null. Verlängert die Sitzung rollierend. */
async function angemeldet(db, request, jetzt) {
  const token = bearerToken(request);
  if (!token) return null;
  const zeile = await db.prepare(
    `SELECT s.token_hash, s.id AS sitzung_id, s.laeuft_ab, n.id, n.anzeigename, n.email, n.rolle, n.erstellt
       FROM sitzungen s JOIN nutzer n ON n.id = s.nutzer_id
      WHERE s.token_hash = ? AND n.geloescht_am IS NULL`,
  ).bind(await sha256(token)).first();
  if (!zeile) return null;
  if (zeile.laeuft_ab <= jetzt) {
    await db.prepare("DELETE FROM sitzungen WHERE token_hash = ?").bind(zeile.token_hash).run();
    return null;
  }
  if (jetzt + SITZUNG_MS - zeile.laeuft_ab >= SITZUNG_VERLAENGERN_NACH_MS) {
    await db.prepare("UPDATE sitzungen SET laeuft_ab = ? WHERE token_hash = ?").bind(jetzt + SITZUNG_MS, zeile.token_hash).run();
  }
  const { token_hash, sitzung_id, laeuft_ab, ...nutzer } = zeile;
  return { nutzer, sitzung: { tokenHash: token_hash, id: sitzung_id } };
}

/**
 * Für andere Teile des Workers (z. B. die Listen-Historie): Konto zum Bearer-Token der Anfrage,
 * nur lesend. Liefert { id, anzeigename } oder null – auch ohne DB; bei einem Datenbankfehler
 * ebenfalls null, außer mit { strikt: true } (dann wirft es).
 */
export async function kontoZurAnfrage(request, env, jetzt = Date.now(), { strikt = false } = {}) {
  const token = bearerToken(request);
  if (!token || !env || !env.DB) return null;
  try {
    const zeile = await env.DB.prepare(
      `SELECT n.id, n.anzeigename FROM sitzungen s JOIN nutzer n ON n.id = s.nutzer_id
        WHERE s.token_hash = ? AND s.laeuft_ab > ? AND n.geloescht_am IS NULL`,
    ).bind(await sha256(token), jetzt).first();
    return zeile ? { id: zeile.id, anzeigename: zeile.anzeigename } : null;
  } catch (e) {
    if (strikt) throw e; // z. B. Datenbank nicht erreichbar: nicht als „abgemeldet“ melden
    return null;
  }
}

async function mussAngemeldetSein(db, request, jetzt) {
  const a = await angemeldet(db, request, jetzt);
  if (!a) throw new Fehler(401, "Nicht angemeldet");
  return a;
}

/* ---------- Challenges (WebAuthn) ---------- */

async function challengeAnlegen(db, nutzerId, zweck, challenge, jetzt) {
  const id = neueId();
  await db.batch([
    db.prepare("DELETE FROM challenges WHERE laeuft_ab < ?").bind(jetzt),
    db.prepare("INSERT INTO challenges (id, nutzer_id, challenge, zweck, laeuft_ab) VALUES (?, ?, ?, ?, ?)")
      .bind(id, nutzerId, challenge, zweck, jetzt + CHALLENGE_MS),
  ]);
  return id;
}

/** Holt und löscht die Challenge in einem Schritt – sie ist also nur einmal verwendbar. */
async function challengeVerbrauchen(db, id, zweck, nutzerId, jetzt) {
  if (typeof id !== "string" || !id) throw new Fehler(400, "challengeId fehlt");
  const zeile = await db.prepare("DELETE FROM challenges WHERE id = ? RETURNING nutzer_id, challenge, zweck, laeuft_ab")
    .bind(id).first();
  if (!zeile || zeile.zweck !== zweck || zeile.laeuft_ab <= jetzt || (zeile.nutzer_id ?? null) !== (nutzerId ?? null)) {
    throw new Fehler(400, "Challenge ungültig oder abgelaufen");
  }
  return zeile.challenge;
}

/* ---------- Endpunkte ---------- */

async function einladungErstellen({ db, env, request, jetzt }) {
  const a = await angemeldet(db, request, jetzt);
  let erstelltVon = null;
  if (a && a.nutzer.rolle === "admin") {
    erstelltVon = a.nutzer.id;
  } else {
    if (a) throw new Fehler(403, "Nur Admins dürfen einladen");
    const schluessel = drosselSchluessel(request);
    await pruefeDrossel(db, schluessel, jetzt);
    const token = bearerToken(request);
    if (!token || !env.ADMIN_TOKEN || !(await gleich(token, env.ADMIN_TOKEN))) {
      await fehlversuchMerken(db, schluessel, jetzt);
      throw new Fehler(401, "Nur Admins dürfen einladen");
    }
  }
  const daten = await leseBody(request);
  const rolle = daten.rolle === "admin" ? "admin" : "nutzer";
  const token = neuesToken();
  await db.prepare("INSERT INTO einladungen (token_hash, erstellt_von, rolle, laeuft_ab) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), erstelltVon, rolle, jetzt + EINLADUNG_MS).run();
  return [200, { einladung: token, rolle, laeuftAb: jetzt + EINLADUNG_MS }];
}

async function registrieren({ db, request, jetzt }) {
  const schluessel = drosselSchluessel(request);
  await pruefeDrossel(db, schluessel, jetzt);
  const daten = await leseBody(request);
  const anzeigename = text(daten.anzeigename, 60);
  if (!anzeigename) throw new Fehler(400, "Anzeigename fehlt");
  if (typeof daten.einladung !== "string" || !daten.einladung) throw new Fehler(400, "Einladung fehlt");

  const nutzerId = neueId();
  // Einladung atomar verbrauchen: nur eine Registrierung kann sie bekommen.
  const einladung = await db.prepare(
    `UPDATE einladungen SET benutzt_von = ?, benutzt_am = ?
      WHERE token_hash = ? AND benutzt_am IS NULL AND laeuft_ab > ? RETURNING rolle`,
  ).bind(nutzerId, jetzt, await sha256(daten.einladung), jetzt).first();
  if (!einladung) {
    await fehlversuchMerken(db, schluessel, jetzt);
    throw new Fehler(400, "Einladung ungültig, abgelaufen oder schon benutzt");
  }

  const codes = Array.from({ length: ANZAHL_CODES }, neuerCode);
  const sitzung = await sitzungAnlegen(db, nutzerId, daten.geraet, jetzt);
  const codeStmts = await Promise.all(codes.map(async (c) =>
    db.prepare("INSERT INTO wiederherstellung (nutzer_id, code_hash) VALUES (?, ?)").bind(nutzerId, await codeHash(c))));
  try {
    await db.batch([
      db.prepare("INSERT INTO nutzer (id, anzeigename, rolle, erstellt) VALUES (?, ?, ?, ?)")
        .bind(nutzerId, anzeigename, einladung.rolle, jetzt),
      ...codeStmts,
      sitzung.stmt,
    ]);
  } catch (e) {
    // Einladung wieder freigeben, damit sie nicht verloren ist
    await db.prepare("UPDATE einladungen SET benutzt_von = NULL, benutzt_am = NULL WHERE benutzt_von = ?").bind(nutzerId).run();
    throw e;
  }
  return [200, {
    nutzer: { id: nutzerId, anzeigename, rolle: einladung.rolle },
    sitzung: sitzung.token, laeuftAb: sitzung.laeuftAb, wiederherstellungscodes: codes,
  }];
}

async function anmeldenMitCode({ db, request, jetzt }) {
  const schluessel = drosselSchluessel(request);
  await pruefeDrossel(db, schluessel, jetzt);
  const daten = await leseBody(request);
  if (normalisiereCode(daten.code).length !== 25) {
    await fehlversuchMerken(db, schluessel, jetzt);
    throw new Fehler(401, "Code ungültig");
  }
  // Code atomar als benutzt markieren; der Hash ist global eindeutig und führt zum Konto.
  const zeile = await db.prepare(
    `UPDATE wiederherstellung SET benutzt_am = ?
      WHERE code_hash = ? AND benutzt_am IS NULL
        AND nutzer_id IN (SELECT id FROM nutzer WHERE geloescht_am IS NULL)
      RETURNING nutzer_id`,
  ).bind(jetzt, await codeHash(daten.code)).first();
  if (!zeile) {
    await fehlversuchMerken(db, schluessel, jetzt);
    throw new Fehler(401, "Code ungültig oder schon benutzt");
  }
  const sitzung = await sitzungAnlegen(db, zeile.nutzer_id, daten.geraet, jetzt);
  await sitzung.stmt.run();
  const uebrig = await db.prepare("SELECT COUNT(*) AS n FROM wiederherstellung WHERE nutzer_id = ? AND benutzt_am IS NULL")
    .bind(zeile.nutzer_id).first();
  return [200, { sitzung: sitzung.token, laeuftAb: sitzung.laeuftAb, wiederherstellungscodesUebrig: uebrig.n }];
}

async function kontoHolen({ db, request, jetzt }) {
  const { nutzer, sitzung } = await mussAngemeldetSein(db, request, jetzt);
  const [passkeys, sitzungen, codes] = await Promise.all([
    db.prepare("SELECT credential_id, name, erstellt, zuletzt_genutzt FROM passkeys WHERE nutzer_id = ? ORDER BY erstellt")
      .bind(nutzer.id).all(),
    db.prepare("SELECT id, geraet, erstellt, laeuft_ab FROM sitzungen WHERE nutzer_id = ? AND laeuft_ab > ? ORDER BY erstellt")
      .bind(nutzer.id, jetzt).all(),
    db.prepare("SELECT COUNT(*) AS n FROM wiederherstellung WHERE nutzer_id = ? AND benutzt_am IS NULL").bind(nutzer.id).first(),
  ]);
  return [200, {
    nutzer,
    passkeys: passkeys.results.map((p) => ({
      id: p.credential_id, name: p.name, erstellt: p.erstellt, zuletztGenutzt: p.zuletzt_genutzt,
    })),
    sitzungen: sitzungen.results.map((s) => ({
      id: s.id, geraet: s.geraet, erstellt: s.erstellt, laeuftAb: s.laeuft_ab, aktuell: s.id === sitzung.id,
    })),
    wiederherstellungscodesUebrig: codes.n,
  }];
}

async function abmelden({ db, request, jetzt }) {
  const { sitzung } = await mussAngemeldetSein(db, request, jetzt);
  await db.prepare("DELETE FROM sitzungen WHERE token_hash = ?").bind(sitzung.tokenHash).run();
  return [200, { ok: true }];
}

async function sitzungLoeschen({ db, request, jetzt }, id) {
  const { nutzer } = await mussAngemeldetSein(db, request, jetzt);
  const r = await db.prepare("DELETE FROM sitzungen WHERE id = ? AND nutzer_id = ?").bind(id, nutzer.id).run();
  if (!r.meta || !r.meta.changes) throw new Fehler(404, "Sitzung nicht gefunden");
  return [200, { ok: true }];
}

async function kontoLoeschen({ db, request, jetzt }) {
  const { nutzer } = await mussAngemeldetSein(db, request, jetzt);
  // Die Zeile bleibt (für spätere Verweise, z. B. Kisten), wird aber anonymisiert.
  await db.batch([
    db.prepare("DELETE FROM passkeys WHERE nutzer_id = ?").bind(nutzer.id),
    db.prepare("DELETE FROM wiederherstellung WHERE nutzer_id = ?").bind(nutzer.id),
    db.prepare("DELETE FROM sitzungen WHERE nutzer_id = ?").bind(nutzer.id),
    db.prepare("DELETE FROM challenges WHERE nutzer_id = ?").bind(nutzer.id),
    db.prepare("UPDATE nutzer SET anzeigename = '', email = NULL, geloescht_am = ? WHERE id = ?").bind(jetzt, nutzer.id),
  ]);
  return [200, { ok: true }];
}

/* ---------- Passkeys ---------- */

async function passkeyOptionen({ db, env, request, jetzt, webauthn }) {
  const { nutzer } = await mussAngemeldetSein(db, request, jetzt);
  const vorhandene = await db.prepare("SELECT credential_id, transports FROM passkeys WHERE nutzer_id = ?").bind(nutzer.id).all();
  const { generateRegistrationOptions } = await webauthn();
  const optionen = await generateRegistrationOptions({
    rpName: "Rezeptkiste",
    rpID: rpId(env),
    userName: nutzer.anzeigename,
    userDisplayName: nutzer.anzeigename,
    userID: new TextEncoder().encode(nutzer.id),
    challenge: zufallsBytes(32),
    attestationType: "none",
    excludeCredentials: vorhandene.results.map((p) => ({ id: p.credential_id, transports: parseTransports(p.transports) })),
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  const challengeId = await challengeAnlegen(db, nutzer.id, "registrieren", optionen.challenge, jetzt);
  return [200, { challengeId, optionen }];
}

function parseTransports(json) {
  try {
    const t = JSON.parse(json || "[]");
    return Array.isArray(t) ? t.filter((x) => typeof x === "string") : undefined;
  } catch { return undefined; }
}

async function passkeyRegistrieren({ db, env, request, jetzt, webauthn }) {
  const { nutzer } = await mussAngemeldetSein(db, request, jetzt);
  const daten = await leseBody(request);
  const challenge = await challengeVerbrauchen(db, daten.challengeId, "registrieren", nutzer.id, jetzt);
  const { verifyRegistrationResponse } = await webauthn();
  let ergebnis;
  try {
    ergebnis = await verifyRegistrationResponse({
      response: daten.antwort,
      expectedChallenge: challenge,
      expectedOrigin: erlaubteOrigins(env),
      expectedRPID: rpId(env),
      requireUserVerification: false,
    });
  } catch {
    throw new Fehler(400, "Passkey konnte nicht geprüft werden");
  }
  if (!ergebnis.verified) throw new Fehler(400, "Passkey konnte nicht geprüft werden");
  const { credential } = ergebnis.registrationInfo;
  const vorhanden = await db.prepare("SELECT 1 AS x FROM passkeys WHERE credential_id = ?").bind(credential.id).first();
  if (vorhanden) throw new Fehler(409, "Passkey ist schon registriert");
  const name = text(daten.name, 60) || "Passkey";
  await db.prepare(
    "INSERT INTO passkeys (credential_id, nutzer_id, public_key, zaehler, transports, name, erstellt) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).bind(credential.id, nutzer.id, base64url(credential.publicKey), credential.counter || 0,
    JSON.stringify(credential.transports || []), name, jetzt).run();
  return [200, { id: credential.id, name }];
}

async function passkeyLoeschen({ db, request, jetzt }, id) {
  const { nutzer } = await mussAngemeldetSein(db, request, jetzt);
  const r = await db.prepare("DELETE FROM passkeys WHERE credential_id = ? AND nutzer_id = ?").bind(id, nutzer.id).run();
  if (!r.meta || !r.meta.changes) throw new Fehler(404, "Passkey nicht gefunden");
  return [200, { ok: true }];
}

async function anmeldenPasskeyOptionen({ db, env, request, jetzt, webauthn }) {
  await pruefeDrossel(db, drosselSchluessel(request), jetzt);
  const { generateAuthenticationOptions } = await webauthn();
  // Ohne allowCredentials: der Browser bietet alle Passkeys für diese Seite an (discoverable credentials).
  const optionen = await generateAuthenticationOptions({
    rpID: rpId(env), userVerification: "preferred", challenge: zufallsBytes(32),
  });
  const challengeId = await challengeAnlegen(db, null, "anmelden", optionen.challenge, jetzt);
  return [200, { challengeId, optionen }];
}

function base64urlZuBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

async function anmeldenMitPasskey({ db, env, request, jetzt, webauthn }) {
  const schluessel = drosselSchluessel(request);
  await pruefeDrossel(db, schluessel, jetzt);
  const daten = await leseBody(request);
  const challenge = await challengeVerbrauchen(db, daten.challengeId, "anmelden", null, jetzt);
  const antwort = daten.antwort;
  const credentialId = antwort && typeof antwort.id === "string" ? antwort.id : "";
  const passkey = credentialId && await db.prepare(
    `SELECT p.credential_id, p.nutzer_id, p.public_key, p.zaehler, p.transports
       FROM passkeys p JOIN nutzer n ON n.id = p.nutzer_id
      WHERE p.credential_id = ? AND n.geloescht_am IS NULL`,
  ).bind(credentialId).first();
  const fehlschlag = async () => {
    await fehlversuchMerken(db, schluessel, jetzt);
    return new Fehler(401, "Anmeldung mit Passkey fehlgeschlagen");
  };
  if (!passkey) throw await fehlschlag();

  const { verifyAuthenticationResponse } = await webauthn();
  let ergebnis;
  try {
    ergebnis = await verifyAuthenticationResponse({
      response: antwort,
      expectedChallenge: challenge,
      expectedOrigin: erlaubteOrigins(env),
      expectedRPID: rpId(env),
      requireUserVerification: false,
      credential: {
        id: passkey.credential_id,
        publicKey: base64urlZuBytes(passkey.public_key),
        counter: passkey.zaehler,
        transports: parseTransports(passkey.transports),
      },
    });
  } catch {
    throw await fehlschlag();
  }
  if (!ergebnis.verified) throw await fehlschlag();
  const neuerZaehler = ergebnis.authenticationInfo.newCounter || 0;
  // Zähler muss steigen, sobald einer im Spiel ist (sonst Hinweis auf geklonten Schlüssel).
  if ((neuerZaehler > 0 || passkey.zaehler > 0) && neuerZaehler <= passkey.zaehler) throw await fehlschlag();

  const sitzung = await sitzungAnlegen(db, passkey.nutzer_id, daten.geraet, jetzt);
  await db.batch([
    db.prepare("UPDATE passkeys SET zaehler = ?, zuletzt_genutzt = ? WHERE credential_id = ?")
      .bind(neuerZaehler, jetzt, passkey.credential_id),
    sitzung.stmt,
  ]);
  return [200, { sitzung: sitzung.token, laeuftAb: sitzung.laeuftAb }];
}

/* ---------- Routing ---------- */

const standardWebauthn = () => import("@simplewebauthn/server");

/**
 * Bearbeitet alle Anfragen unter /api/konto. env.DB ist die D1-Datenbank (oder ein kompatibles Objekt).
 * optionen.jetzt und optionen.webauthn sind für Tests austauschbar.
 */
export async function bearbeiteKonto(request, env = {}, optionen = {}) {
  const cors = corsHeader(request, env);
  const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors },
  });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (!env.DB) return json(503, { fehler: "Konten nicht eingerichtet" });

  const ctx = {
    db: env.DB, env, request,
    jetzt: optionen.jetzt ? optionen.jetzt() : Date.now(),
    webauthn: optionen.webauthn ? async () => optionen.webauthn : standardWebauthn,
  };
  const teile = new URL(request.url).pathname.split("/").filter(Boolean).slice(2).map(decodeURIComponent);
  const pfad = teile.join("/");
  const m = request.method;

  try {
    let ergebnis;
    if (m === "GET" && pfad === "") ergebnis = await kontoHolen(ctx);
    else if (m === "DELETE" && pfad === "") ergebnis = await kontoLoeschen(ctx);
    else if (m === "POST" && pfad === "einladungen") ergebnis = await einladungErstellen(ctx);
    else if (m === "POST" && pfad === "registrieren") ergebnis = await registrieren(ctx);
    else if (m === "POST" && pfad === "anmelden/code") ergebnis = await anmeldenMitCode(ctx);
    else if (m === "POST" && pfad === "anmelden/passkey/optionen") ergebnis = await anmeldenPasskeyOptionen(ctx);
    else if (m === "POST" && pfad === "anmelden/passkey") ergebnis = await anmeldenMitPasskey(ctx);
    else if (m === "POST" && pfad === "abmelden") ergebnis = await abmelden(ctx);
    else if (m === "POST" && pfad === "passkeys/optionen") ergebnis = await passkeyOptionen(ctx);
    else if (m === "POST" && pfad === "passkeys/registrieren") ergebnis = await passkeyRegistrieren(ctx);
    else if (m === "DELETE" && teile[0] === "passkeys" && teile.length === 2) ergebnis = await passkeyLoeschen(ctx, teile[1]);
    else if (m === "DELETE" && teile[0] === "sitzungen" && teile.length === 2) ergebnis = await sitzungLoeschen(ctx, teile[1]);
    else return json(404, { fehler: "unbekannter Pfad" });
    return json(ergebnis[0], ergebnis[1]);
  } catch (e) {
    if (e instanceof Fehler) return json(e.status, { fehler: e.message });
    // Keine Details nach außen und nichts loggen, was Tokens enthalten könnte
    return json(500, { fehler: "interner Fehler" });
  }
}
