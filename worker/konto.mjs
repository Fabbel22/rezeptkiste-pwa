/* Nutzerkonten der Rezeptkiste (Entwurf) – Endpunkte unter /api/konto.
   Ohne Cloudflare-Importe: arbeitet mit einem D1-kompatiblen Objekt (env.DB) und ist so
   auch in Node testbar (siehe test/konto.test.mjs).

   Konten gibt es nur per Einladung. Anmeldung mit Benutzername und Passwort oder per Passkey
   (WebAuthn); danach gilt ein Sitzungs-Token (Bearer). Das Passwort verlässt den Browser nicht:
   er schickt einen daraus abgeleiteten Schlüssel (PBKDF2, siehe src/konto.mjs) – so bleibt der
   Worker im CPU-Limit des kostenlosen Plans. Wiederherstellungscodes gelten nur noch für
   ältere Konten ohne Passwort und verfallen, sobald eines festgelegt wird.
   Tokens, Schlüssel und Codes werden nur als SHA-256-Hash gespeichert und nie geloggt. */

export const SITZUNG_MS = 90 * 24 * 3600 * 1000;
export const SITZUNG_VERLAENGERN_NACH_MS = 24 * 3600 * 1000; // rollierend, höchstens einmal am Tag schreiben
export const EINLADUNG_MS = 7 * 24 * 3600 * 1000;
export const CHALLENGE_MS = 5 * 60 * 1000;
export const PASSWORT_LINK_MS = 24 * 3600 * 1000;
export const DROSSEL_FENSTER_MS = 15 * 60 * 1000;
export const DROSSEL_MAX = 10;
export const DROSSEL_MAX_NAME = 30; // je Benutzername, falls die Versuche von vielen Adressen kommen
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

/** Kleinbuchstaben, Leerzeichen, Bindestriche und O/I/L-Verwechslungen sind egal. */
export function normalisiereCode(code) {
  return String(code || "").toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

const codeHash = (code) => sha256("code:" + normalisiereCode(code));

/** Wie in src/konto.mjs: ohne Groß/klein und doppelte Leerzeichen. */
export function normalisiereBenutzername(name) {
  return String(name ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

const BENUTZERNAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{1,39}$/u;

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
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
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

async function pruefeDrossel(db, schluessel, jetzt, max = DROSSEL_MAX) {
  const zeile = await db.prepare("SELECT COUNT(*) AS n FROM anmeldeversuche WHERE schluessel = ? AND zeit > ?")
    .bind(schluessel, jetzt - DROSSEL_FENSTER_MS).first();
  if (zeile && zeile.n >= max) throw new Fehler(429, "Zu viele Versuche, bitte später erneut probieren");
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
      WHERE s.token_hash = ? AND n.geloescht_am IS NULL AND n.gesperrt_am IS NULL`,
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
        WHERE s.token_hash = ? AND s.laeuft_ab > ? AND n.geloescht_am IS NULL AND n.gesperrt_am IS NULL`,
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

/* ---------- Passwort ---------- */

/** Der im Browser abgeleitete Schlüssel: 32 Byte als base64url. */
function mussSchluessel(wert) {
  if (typeof wert !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(wert)) throw new Fehler(400, "Passwort fehlt");
  return wert;
}

function mussBenutzername(wert) {
  const name = normalisiereBenutzername(wert);
  if (!BENUTZERNAME.test(name)) throw new Fehler(400, "Benutzername ungültig (2–40 Zeichen: Buchstaben, Ziffern, Leerzeichen . _ -)");
  return name;
}

/** Nur das Format – bestätigt wird die Adresse nicht, es gibt keinen Mailversand. */
function mussEmail(wert) {
  const email = String(wert ?? "").trim();
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>.]+(\.[^\s@<>.]+)+$/.test(email)) throw new Fehler(400, "Bitte eine gültige E-Mail-Adresse angeben");
  return email;
}

const passwortHash = (salz, schluessel) => sha256("pw:" + salz + ":" + schluessel);

async function passwortStmt(db, nutzerId, benutzername, schluessel) {
  const salz = neueId();
  return db.prepare("UPDATE nutzer SET benutzername = ?, passwort_salz = ?, passwort_hash = ? WHERE id = ?")
    .bind(benutzername, salz, await passwortHash(salz, schluessel), nutzerId);
}

const vergeben = (e) => /UNIQUE/i.test(String(e && e.message)) && /benutzername/i.test(String(e && e.message));
const NAME_VERGEBEN = "Dieser Benutzername ist schon vergeben";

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
  await db.prepare("INSERT INTO einladungen (token_hash, id, erstellt, erstellt_von, rolle, laeuft_ab) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(await sha256(token), neueId(), jetzt, erstelltVon, rolle, jetzt + EINLADUNG_MS).run();
  return [200, { einladung: token, rolle, laeuftAb: jetzt + EINLADUNG_MS }];
}

async function registrieren({ db, request, jetzt }) {
  const schluessel = drosselSchluessel(request);
  await pruefeDrossel(db, schluessel, jetzt);
  const daten = await leseBody(request);
  const benutzername = mussBenutzername(daten.benutzername);
  const pw = mussSchluessel(daten.schluessel);
  const email = mussEmail(daten.email);
  const anzeigename = String(daten.benutzername).normalize("NFKC").trim().replace(/\s+/g, " ");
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

  const sitzung = await sitzungAnlegen(db, nutzerId, daten.geraet, jetzt);
  try {
    await db.batch([
      db.prepare("INSERT INTO nutzer (id, anzeigename, email, rolle, erstellt) VALUES (?, ?, ?, ?, ?)")
        .bind(nutzerId, anzeigename, email, einladung.rolle, jetzt),
      await passwortStmt(db, nutzerId, benutzername, pw),
      sitzung.stmt,
    ]);
  } catch (e) {
    // Einladung wieder freigeben, damit sie nicht verloren ist
    await db.prepare("UPDATE einladungen SET benutzt_von = NULL, benutzt_am = NULL WHERE benutzt_von = ?").bind(nutzerId).run();
    if (vergeben(e)) throw new Fehler(409, NAME_VERGEBEN);
    throw e;
  }
  return [200, {
    nutzer: { id: nutzerId, anzeigename, benutzername, rolle: einladung.rolle },
    sitzung: sitzung.token, laeuftAb: sitzung.laeuftAb,
  }];
}

async function anmeldenMitPasswort({ db, request, jetzt }) {
  const ip = drosselSchluessel(request);
  await pruefeDrossel(db, ip, jetzt);
  const daten = await leseBody(request);
  const name = normalisiereBenutzername(daten.benutzername).slice(0, 40);
  const pw = mussSchluessel(daten.schluessel);
  await pruefeDrossel(db, "name:" + name, jetzt, DROSSEL_MAX_NAME);
  const n = await db.prepare(
    "SELECT id, passwort_salz, passwort_hash, gesperrt_am FROM nutzer WHERE benutzername = ? AND geloescht_am IS NULL",
  ).bind(name).first();
  if (!n || !n.passwort_hash || !(await gleich(await passwortHash(n.passwort_salz, pw), n.passwort_hash))) {
    await fehlversuchMerken(db, ip, jetzt);
    await fehlversuchMerken(db, "name:" + name, jetzt);
    throw new Fehler(401, "Benutzername oder Passwort falsch");
  }
  if (n.gesperrt_am) throw new Fehler(403, "Konto gesperrt");
  const sitzung = await sitzungAnlegen(db, n.id, daten.geraet, jetzt);
  await sitzung.stmt.run();
  return [200, { sitzung: sitzung.token, laeuftAb: sitzung.laeuftAb }];
}

/** Angemeldet: Passwort erstmals festlegen (mit Benutzernamen) oder ändern (mit dem alten). */
async function passwortSetzen({ db, request, jetzt }) {
  const { nutzer, sitzung } = await mussAngemeldetSein(db, request, jetzt);
  const daten = await leseBody(request);
  const pw = mussSchluessel(daten.schluessel);
  const n = await db.prepare("SELECT benutzername, passwort_salz, passwort_hash FROM nutzer WHERE id = ?").bind(nutzer.id).first();
  let benutzername = n.benutzername;
  if (n.passwort_hash) {
    const schluessel = "name:" + benutzername;
    await pruefeDrossel(db, schluessel, jetzt, DROSSEL_MAX);
    if (!(await gleich(await passwortHash(n.passwort_salz, mussSchluessel(daten.alterSchluessel)), n.passwort_hash))) {
      await fehlversuchMerken(db, schluessel, jetzt);
      throw new Fehler(400, "Das bisherige Passwort stimmt nicht");
    }
  } else {
    benutzername = mussBenutzername(daten.benutzername);
  }
  try {
    await db.batch([
      await passwortStmt(db, nutzer.id, benutzername, pw),
      db.prepare("DELETE FROM wiederherstellung WHERE nutzer_id = ?").bind(nutzer.id),
      db.prepare("DELETE FROM passwort_links WHERE nutzer_id = ?").bind(nutzer.id),
      // Ein geändertes Passwort meldet alle anderen Geräte ab; beim ersten Festlegen bleiben sie
      ...(n.passwort_hash
        ? [db.prepare("DELETE FROM sitzungen WHERE nutzer_id = ? AND token_hash <> ?").bind(nutzer.id, sitzung.tokenHash)]
        : []),
    ]);
  } catch (e) {
    if (vergeben(e)) throw new Fehler(409, NAME_VERGEBEN);
    throw e;
  }
  return [200, { benutzername }];
}

/** Angemeldet: E-Mail-Adresse nachtragen oder ändern. */
async function emailSetzen({ db, request, jetzt }) {
  const { nutzer } = await mussAngemeldetSein(db, request, jetzt);
  const email = mussEmail((await leseBody(request)).email);
  await db.prepare("UPDATE nutzer SET email = ? WHERE id = ?").bind(email, nutzer.id).run();
  return [200, { email }];
}

/** Prüft den Link eines Admins, ohne ihn zu verbrauchen. */
async function linkZiel(db, request, daten, jetzt) {
  const schluessel = drosselSchluessel(request);
  await pruefeDrossel(db, schluessel, jetzt);
  const hash = await sha256(String(daten.token ?? ""));
  const z = await db.prepare(
    `SELECT n.id, n.anzeigename, n.benutzername FROM passwort_links l JOIN nutzer n ON n.id = l.nutzer_id
      WHERE l.token_hash = ? AND l.laeuft_ab > ? AND n.geloescht_am IS NULL AND n.gesperrt_am IS NULL`,
  ).bind(hash, jetzt).first();
  if (!z) {
    await fehlversuchMerken(db, schluessel, jetzt);
    throw new Fehler(400, "Link ungültig, abgelaufen oder schon benutzt");
  }
  return { ...z, hash };
}

async function passwortLinkPruefen({ db, request, jetzt }) {
  const z = await linkZiel(db, request, await leseBody(request), jetzt);
  return [200, { anzeigename: z.anzeigename, benutzername: z.benutzername }];
}

async function passwortLinkEinloesen({ db, request, jetzt }) {
  const daten = await leseBody(request);
  const z = await linkZiel(db, request, daten, jetzt);
  const pw = mussSchluessel(daten.schluessel);
  const benutzername = z.benutzername || mussBenutzername(daten.benutzername);
  // Link atomar verbrauchen: nur eine Anfrage kann ihn benutzen
  const verbraucht = await db.prepare("DELETE FROM passwort_links WHERE token_hash = ? RETURNING nutzer_id").bind(z.hash).first();
  if (!verbraucht) throw new Fehler(400, "Link ungültig, abgelaufen oder schon benutzt");
  const sitzung = await sitzungAnlegen(db, z.id, daten.geraet, jetzt);
  try {
    await db.batch([
      await passwortStmt(db, z.id, benutzername, pw),
      db.prepare("DELETE FROM wiederherstellung WHERE nutzer_id = ?").bind(z.id),
      db.prepare("DELETE FROM sitzungen WHERE nutzer_id = ?").bind(z.id),
      sitzung.stmt,
    ]);
  } catch (e) {
    await db.prepare("INSERT INTO passwort_links (token_hash, nutzer_id, laeuft_ab) VALUES (?, ?, ?)")
      .bind(z.hash, z.id, jetzt + PASSWORT_LINK_MS).run();
    if (vergeben(e)) throw new Fehler(409, NAME_VERGEBEN);
    throw e;
  }
  return [200, { sitzung: sitzung.token, laeuftAb: sitzung.laeuftAb }];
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
        AND nutzer_id IN (SELECT id FROM nutzer WHERE geloescht_am IS NULL AND gesperrt_am IS NULL)
      RETURNING nutzer_id`,
  ).bind(jetzt, await codeHash(daten.code)).first();
  if (!zeile) {
    // Gültiger Code eines gesperrten Kontos: klar sagen, den Code aber nicht verbrauchen
    const gesperrt = await db.prepare(
      `SELECT 1 AS x FROM wiederherstellung w JOIN nutzer n ON n.id = w.nutzer_id
        WHERE w.code_hash = ? AND w.benutzt_am IS NULL AND n.geloescht_am IS NULL AND n.gesperrt_am IS NOT NULL`,
    ).bind(await codeHash(daten.code)).first();
    if (gesperrt) throw new Fehler(403, "Konto gesperrt");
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
  const [passkeys, sitzungen, codes, anmeldung] = await Promise.all([
    db.prepare("SELECT credential_id, name, erstellt, zuletzt_genutzt FROM passkeys WHERE nutzer_id = ? ORDER BY erstellt")
      .bind(nutzer.id).all(),
    db.prepare("SELECT id, geraet, erstellt, laeuft_ab FROM sitzungen WHERE nutzer_id = ? AND laeuft_ab > ? ORDER BY erstellt")
      .bind(nutzer.id, jetzt).all(),
    db.prepare("SELECT COUNT(*) AS n FROM wiederherstellung WHERE nutzer_id = ? AND benutzt_am IS NULL").bind(nutzer.id).first(),
    db.prepare("SELECT benutzername FROM nutzer WHERE id = ?").bind(nutzer.id).first(),
  ]);
  return [200, {
    nutzer: { ...nutzer, benutzername: anmeldung.benutzername },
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

// Die Zeile bleibt (für spätere Verweise, z. B. Kisten), wird aber anonymisiert.
const kontoEntfernen = (db, nutzerId, jetzt) => db.batch([
  db.prepare("DELETE FROM passkeys WHERE nutzer_id = ?").bind(nutzerId),
  db.prepare("DELETE FROM wiederherstellung WHERE nutzer_id = ?").bind(nutzerId),
  db.prepare("DELETE FROM sitzungen WHERE nutzer_id = ?").bind(nutzerId),
  db.prepare("DELETE FROM challenges WHERE nutzer_id = ?").bind(nutzerId),
  db.prepare("DELETE FROM passwort_links WHERE nutzer_id = ?").bind(nutzerId),
  db.prepare("DELETE FROM rezepte WHERE kiste_id = ?").bind(nutzerId),
  db.prepare("DELETE FROM kategorien WHERE kiste_id = ?").bind(nutzerId),
  db.prepare("DELETE FROM geteilte_rezepte WHERE nutzer_id = ?").bind(nutzerId),
  db.prepare("UPDATE nutzer SET anzeigename = '', email = NULL, benutzername = NULL, passwort_hash = NULL, passwort_salz = NULL, geloescht_am = ? WHERE id = ?").bind(jetzt, nutzerId),
]);

async function kontoLoeschen({ db, request, jetzt }) {
  const { nutzer } = await mussAngemeldetSein(db, request, jetzt);
  if (nutzer.rolle === "admin" && (await aktiveAdmins(db)) <= 1) {
    throw new Fehler(409, "Du bist der letzte Admin – ernenne zuerst jemand anderen zum Admin");
  }
  await kontoEntfernen(db, nutzer.id, jetzt);
  return [200, { ok: true }];
}

/* ---------- Mitglieder verwalten (nur Admins) ---------- */

async function mussAdminSein(db, request, jetzt) {
  const a = await mussAngemeldetSein(db, request, jetzt);
  if (a.nutzer.rolle !== "admin") throw new Fehler(403, "Nur für Admins");
  return a;
}

/** Admins, die sich anmelden können (nicht gesperrt, nicht gelöscht). */
async function aktiveAdmins(db) {
  const z = await db.prepare(
    "SELECT COUNT(*) AS n FROM nutzer WHERE rolle = 'admin' AND geloescht_am IS NULL AND gesperrt_am IS NULL",
  ).first();
  return z.n;
}

async function zielKonto(db, id) {
  const z = await db.prepare("SELECT id, anzeigename, rolle, gesperrt_am FROM nutzer WHERE id = ? AND geloescht_am IS NULL")
    .bind(id).first();
  if (!z) throw new Fehler(404, "Konto nicht gefunden");
  return z;
}

async function adminNutzerListe({ db, request, jetzt }) {
  const { nutzer: ich } = await mussAdminSein(db, request, jetzt);
  const r = await db.prepare(
    `SELECT n.id, n.anzeigename, n.benutzername, n.email, n.rolle, n.erstellt, n.gesperrt_am,
            (SELECT MAX(MAX(s.erstellt), MAX(s.laeuft_ab) - ?) FROM sitzungen s WHERE s.nutzer_id = n.id) AS sitzung_aktiv,
            (SELECT MAX(p.zuletzt_genutzt) FROM passkeys p WHERE p.nutzer_id = n.id) AS passkey_aktiv,
            (SELECT COUNT(*) FROM sitzungen s WHERE s.nutzer_id = n.id AND s.laeuft_ab > ?) AS geraete,
            (SELECT COUNT(*) FROM passkeys p WHERE p.nutzer_id = n.id) AS passkeys,
            (SELECT COUNT(*) FROM wiederherstellung w WHERE w.nutzer_id = n.id AND w.benutzt_am IS NULL) AS codes
       FROM nutzer n WHERE n.geloescht_am IS NULL ORDER BY n.rolle = 'admin' DESC, n.anzeigename COLLATE NOCASE`,
  ).bind(SITZUNG_MS, jetzt).all();
  return [200, {
    nutzer: r.results.map((n) => ({
      id: n.id, anzeigename: n.anzeigename, benutzername: n.benutzername, email: n.email, rolle: n.rolle, erstellt: n.erstellt,
      gesperrt: !!n.gesperrt_am, gesperrtAm: n.gesperrt_am || null,
      // Sitzungen verlängern sich höchstens einmal am Tag – „zuletzt aktiv“ ist also tagesgenau
      zuletztAktiv: Math.max(n.sitzung_aktiv || 0, n.passkey_aktiv || 0) || null,
      geraete: n.geraete, passkeys: n.passkeys, codesUebrig: n.codes, du: n.id === ich.id,
    })),
  }];
}

async function adminNutzerAendern({ db, request, jetzt }, id) {
  const { nutzer: ich } = await mussAdminSein(db, request, jetzt);
  const ziel = await zielKonto(db, id);
  const daten = await leseBody(request);
  const rolle = daten.rolle === undefined ? ziel.rolle : daten.rolle;
  if (rolle !== "admin" && rolle !== "nutzer") throw new Fehler(400, "Rolle muss admin oder nutzer sein");
  const gesperrt = daten.gesperrt === undefined ? !!ziel.gesperrt_am : daten.gesperrt === true;
  if (gesperrt && ziel.id === ich.id) throw new Fehler(409, "Du kannst dich nicht selbst sperren");
  const istAktiverAdmin = ziel.rolle === "admin" && !ziel.gesperrt_am;
  const bleibtAktiverAdmin = rolle === "admin" && !gesperrt;
  if (istAktiverAdmin && !bleibtAktiverAdmin && (await aktiveAdmins(db)) <= 1) {
    throw new Fehler(409, "Das ist der letzte Admin – ernenne zuerst jemand anderen zum Admin");
  }
  const stmts = [db.prepare("UPDATE nutzer SET rolle = ?, gesperrt_am = ? WHERE id = ?")
    .bind(rolle, gesperrt ? (ziel.gesperrt_am || jetzt) : null, ziel.id)];
  if (gesperrt && !ziel.gesperrt_am) {
    // Sperren beendet sofort alle Sitzungen
    stmts.push(db.prepare("DELETE FROM sitzungen WHERE nutzer_id = ?").bind(ziel.id));
    stmts.push(db.prepare("DELETE FROM challenges WHERE nutzer_id = ?").bind(ziel.id));
    stmts.push(db.prepare("DELETE FROM passwort_links WHERE nutzer_id = ?").bind(ziel.id));
  }
  await db.batch(stmts);
  return [200, { id: ziel.id, rolle, gesperrt }];
}

async function adminNutzerEntfernen({ db, request, jetzt }, id) {
  await mussAdminSein(db, request, jetzt);
  const ziel = await zielKonto(db, id);
  if (ziel.rolle === "admin" && !ziel.gesperrt_am && (await aktiveAdmins(db)) <= 1) {
    throw new Fehler(409, "Das ist der letzte Admin – ernenne zuerst jemand anderen zum Admin");
  }
  await kontoEntfernen(db, ziel.id, jetzt);
  return [200, { ok: true }];
}

/** Vergessenes Passwort: Einmal-Link, mit dem die Person selbst ein neues festlegt. */
async function adminPasswortLink({ db, request, jetzt }, id) {
  await mussAdminSein(db, request, jetzt);
  const ziel = await zielKonto(db, id);
  if (ziel.gesperrt_am) throw new Fehler(409, "Das Konto ist gesperrt – erst entsperren");
  const token = neuesToken();
  await db.batch([
    db.prepare("DELETE FROM passwort_links WHERE nutzer_id = ? OR laeuft_ab <= ?").bind(ziel.id, jetzt),
    db.prepare("INSERT INTO passwort_links (token_hash, nutzer_id, laeuft_ab) VALUES (?, ?, ?)")
      .bind(await sha256(token), ziel.id, jetzt + PASSWORT_LINK_MS),
  ]);
  return [200, { link: token, anzeigename: ziel.anzeigename, laeuftAb: jetzt + PASSWORT_LINK_MS }];
}

const BENUTZT_ANZEIGEN_MS = 30 * 24 * 3600 * 1000;

async function adminEinladungen({ db, request, jetzt }) {
  await mussAdminSein(db, request, jetzt);
  const r = await db.prepare(
    `SELECT e.id, e.rolle, e.erstellt, e.laeuft_ab, e.benutzt_am,
            v.anzeigename AS von_name, b.anzeigename AS benutzt_name, b.geloescht_am AS benutzt_geloescht
       FROM einladungen e
       LEFT JOIN nutzer v ON v.id = e.erstellt_von
       LEFT JOIN nutzer b ON b.id = e.benutzt_von
      WHERE (e.benutzt_am IS NULL AND e.laeuft_ab > ?) OR e.benutzt_am > ?
      ORDER BY COALESCE(e.benutzt_am, e.erstellt) DESC`,
  ).bind(jetzt, jetzt - BENUTZT_ANZEIGEN_MS).all();
  const eintrag = (e) => ({
    id: e.id, rolle: e.rolle, erstellt: e.erstellt, laeuftAb: e.laeuft_ab,
    erstelltVon: e.von_name || null, // null: per ADMIN_TOKEN erzeugt
    benutztAm: e.benutzt_am || null, benutztVon: e.benutzt_am ? (e.benutzt_geloescht ? "(gelöschtes Konto)" : e.benutzt_name) : null,
  });
  return [200, {
    offen: r.results.filter((e) => !e.benutzt_am).map(eintrag),
    benutzt: r.results.filter((e) => e.benutzt_am).map(eintrag),
  }];
}

async function adminEinladungWiderrufen({ db, request, jetzt }, id) {
  await mussAdminSein(db, request, jetzt);
  const r = await db.prepare("DELETE FROM einladungen WHERE id = ? AND benutzt_am IS NULL").bind(id).run();
  if (!r.meta || !r.meta.changes) throw new Fehler(404, "Einladung nicht gefunden oder schon benutzt");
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
    `SELECT p.credential_id, p.nutzer_id, p.public_key, p.zaehler, p.transports, n.gesperrt_am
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
  if (passkey.gesperrt_am) throw new Fehler(403, "Konto gesperrt");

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
    else if (m === "POST" && pfad === "anmelden/passwort") ergebnis = await anmeldenMitPasswort(ctx);
    else if (m === "POST" && pfad === "email") ergebnis = await emailSetzen(ctx);
    else if (m === "POST" && pfad === "passwort") ergebnis = await passwortSetzen(ctx);
    else if (m === "POST" && pfad === "passwort/link/pruefen") ergebnis = await passwortLinkPruefen(ctx);
    else if (m === "POST" && pfad === "passwort/link") ergebnis = await passwortLinkEinloesen(ctx);
    else if (m === "POST" && pfad === "anmelden/code") ergebnis = await anmeldenMitCode(ctx);
    else if (m === "POST" && pfad === "anmelden/passkey/optionen") ergebnis = await anmeldenPasskeyOptionen(ctx);
    else if (m === "POST" && pfad === "anmelden/passkey") ergebnis = await anmeldenMitPasskey(ctx);
    else if (m === "POST" && pfad === "abmelden") ergebnis = await abmelden(ctx);
    else if (m === "POST" && pfad === "passkeys/optionen") ergebnis = await passkeyOptionen(ctx);
    else if (m === "POST" && pfad === "passkeys/registrieren") ergebnis = await passkeyRegistrieren(ctx);
    else if (m === "DELETE" && teile[0] === "passkeys" && teile.length === 2) ergebnis = await passkeyLoeschen(ctx, teile[1]);
    else if (m === "DELETE" && teile[0] === "sitzungen" && teile.length === 2) ergebnis = await sitzungLoeschen(ctx, teile[1]);
    else if (teile[0] === "admin") {
      const [, art, id, extra] = teile;
      if (m === "GET" && art === "nutzer" && teile.length === 2) ergebnis = await adminNutzerListe(ctx);
      else if (m === "PATCH" && art === "nutzer" && teile.length === 3) ergebnis = await adminNutzerAendern(ctx, id);
      else if (m === "DELETE" && art === "nutzer" && teile.length === 3) ergebnis = await adminNutzerEntfernen(ctx, id);
      else if (m === "POST" && art === "nutzer" && extra === "passwortlink" && teile.length === 4) ergebnis = await adminPasswortLink(ctx, id);
      else if (m === "GET" && art === "einladungen" && teile.length === 2) ergebnis = await adminEinladungen(ctx);
      else if (m === "DELETE" && art === "einladungen" && teile.length === 3) ergebnis = await adminEinladungWiderrufen(ctx, id);
      else return json(404, { fehler: "unbekannter Pfad" });
    }
    else return json(404, { fehler: "unbekannter Pfad" });
    return json(ergebnis[0], ergebnis[1]);
  } catch (e) {
    if (e instanceof Fehler) return json(e.status, { fehler: e.message });
    // Keine Details nach außen und nichts loggen, was Tokens enthalten könnte
    return json(500, { fehler: "interner Fehler" });
  }
}
