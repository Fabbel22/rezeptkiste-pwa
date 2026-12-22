/* Kochtimer bei gesperrtem Handy – Endpunkte unter /api/wecker (nur angemeldet).
   GET    /api/wecker       → { schluessel }   öffentlicher VAPID-Schlüssel fürs Push-Abo
   POST   /api/wecker       { id, ende, titel, text, url, abo } stellt einen Wecker (gleiche id: ersetzt)
   DELETE /api/wecker/<id>  stellt ihn ab
   Je Konto gibt es ein Durable Object. Sein Alarm schickt zur Endzeit eine Push-Mitteilung und
   vergisst den Wecker danach. Secret VAPID_SCHLUESSEL: privater P-256-Schlüssel als JWK (siehe README). */
import { base64url, corsHeader, istErlaubterOrigin, kontoZurAnfrage } from "./konto.mjs";
import { ausBase64url, oeffentlich, vapidToken, verschluesseln } from "./webpush.mjs";

export const MAX_WECKER = 30; // je Konto
const MAX_VORAUS_MS = 48 * 3600_000;
const MAX_ZEICHEN = 5000;
const VERSUCHE = 5;
const WARTEN_MS = 5000;
const TOKEN_MS = 12 * 3600_000;
const ZEITLIMIT_MS = 10_000;
// Kommt die Mitteilung so lange nicht an (Handy offline), ist sie wertlos
const TTL_S = 600;
const ID = /^[A-Za-z0-9_-]{4,64}$/;
// Nur bekannte Push-Dienste, sonst ließe sich der Worker auf beliebige Adressen ansetzen
const DIENSTE = [/^([a-z0-9-]+\.)*push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

function url(s) { try { return new URL(s); } catch { return null; } }
const laenge = (s) => { try { return ausBase64url(s).length; } catch { return 0; } };

function pruefen(b, env, jetzt) {
  if (!b || typeof b !== "object" || !ID.test(String(b.id))) return null;
  const ende = Math.round(Number(b.ende));
  if (!(ende > jetzt - 60_000 && ende < jetzt + MAX_VORAUS_MS)) return null;
  const { endpoint, keys } = b.abo || {};
  const dienst = url(endpoint), app = url(b.url);
  if (!dienst || dienst.protocol !== "https:" || dienst.port || !DIENSTE.some((d) => d.test(dienst.hostname))) return null;
  if (!keys || laenge(keys.p256dh) !== 65 || laenge(keys.auth) !== 16) return null;
  if (!app || !istErlaubterOrigin(app.origin, env)) return null;
  return {
    id: String(b.id), ende, titel: String(b.titel || "Kochtimer").slice(0, 200), text: String(b.text || "").slice(0, 300),
    url: app.href, abo: { endpoint: dienst.href, keys: { p256dh: keys.p256dh, auth: keys.auth } },
  };
}

const vapid = (env) => { try { const j = JSON.parse(env.VAPID_SCHLUESSEL); return j.x && j.y && j.d ? j : null; } catch { return null; } };

export async function bearbeiteWecker(request, env, jetzt = Date.now()) {
  const cors = corsHeader(request, env);
  const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors },
  });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const jwk = vapid(env);
  if (!env.DB || !env.WECKER || !jwk) return json(503, { fehler: "Mitteilungen nicht eingerichtet" });
  const teile = new URL(request.url).pathname.split("/").filter(Boolean).slice(2);
  try {
    const konto = await kontoZurAnfrage(request, env, jetzt, { strikt: true });
    if (!konto) return json(401, { fehler: "Anmeldung nötig" });
    const objekt = () => env.WECKER.get(env.WECKER.idFromName(konto.id));

    if (request.method === "GET" && !teile.length) return json(200, { schluessel: base64url(oeffentlich(jwk)) });
    if (request.method === "DELETE" && teile.length === 1 && ID.test(teile[0])) {
      await objekt().abstellen(teile[0]);
      return json(200, { ok: true });
    }
    if (request.method === "POST" && !teile.length) {
      const roh = await request.text();
      if (roh.length > MAX_ZEICHEN) return json(413, { fehler: "Anfrage zu groß" });
      let body;
      try { body = JSON.parse(roh); } catch { return json(400, { fehler: "ungültiges JSON" }); }
      const wecker = pruefen(body, env, jetzt);
      if (!wecker) return json(400, { fehler: "ungültiger Wecker" });
      return await objekt().stellen(wecker) ? json(200, { ok: true }) : json(409, { fehler: `höchstens ${MAX_WECKER} Timer gleichzeitig` });
    }
    return json(405, { fehler: "Methode nicht erlaubt" });
  } catch {
    return json(503, { fehler: "Mitteilungen gerade nicht möglich" });
  }
}

/** Logik des Durable Objects: alle gestellten Wecker eines Kontos. */
export class WeckerLogik {
  constructor(ctx, env, { senden = (adresse, init) => fetch(adresse, init) } = {}) {
    this.speicher = ctx.storage;
    this.env = env;
    this.senden = senden;
  }

  async liste() { return (await this.speicher.get("wecker")) || []; }

  async sichern(liste) {
    if (!liste.length) { await this.speicher.delete("wecker"); await this.speicher.deleteAlarm(); return; }
    await this.speicher.put("wecker", liste);
    await this.speicher.setAlarm(Math.min(...liste.map((w) => w.naechster || w.ende)));
  }

  async stellen(wecker) {
    const andere = (await this.liste()).filter((w) => w.id !== wecker.id);
    if (andere.length >= MAX_WECKER) return false;
    await this.sichern([...andere, wecker]);
    return true;
  }

  async abstellen(id) {
    const liste = await this.liste();
    if (liste.some((w) => w.id === id)) await this.sichern(liste.filter((w) => w.id !== id));
  }

  async alarm() {
    const jetzt = Date.now();
    const faellig = (await this.liste()).filter((w) => (w.naechster || w.ende) <= jetzt);
    const nochmal = new Map();
    await Promise.all(faellig.map(async (w) => {
      const versuche = (w.versuche || 0) + 1;
      if (await this.schicken(w, jetzt) || versuche >= VERSUCHE) return;
      nochmal.set(w.id, { ...w, versuche, naechster: Date.now() + WARTEN_MS * versuche });
    }));
    // Neu lesen: während des Sendens kann ein Wecker dazugekommen oder abgestellt worden sein
    const weg = new Map(faellig.map((w) => [w.id, w.ende]));
    await this.sichern((await this.liste()).flatMap((w) => (weg.get(w.id) !== w.ende ? [w] : nochmal.has(w.id) ? [nochmal.get(w.id)] : [])));
  }

  /** true = erledigt (angekommen oder endgültig abgelehnt), false = später noch einmal */
  async schicken(w, jetzt) {
    try {
      const dienst = new URL(w.abo.endpoint).origin;
      const jwk = vapid(this.env);
      const res = await this.senden(w.abo.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm", TTL: String(TTL_S), Urgency: "high",
          Authorization: `vapid t=${await this.token(jwk, dienst, new URL(w.url).origin, jetzt)}, k=${base64url(oeffentlich(jwk))}`,
        },
        // Format „Declarative Web Push“: iPhones ab iOS 18.4 zeigen es auch ohne Service Worker
        body: await verschluesseln(JSON.stringify({
          web_push: 8030, id: w.id, notification: { title: w.titel, body: w.text, navigate: w.url, lang: "de", silent: false },
        }), w.abo.keys),
        signal: AbortSignal.timeout(ZEITLIMIT_MS),
      });
      if (res.ok) return true;
      console.error("Push abgelehnt:", dienst, res.status, (await res.text()).slice(0, 200));
      return res.status !== 429 && res.status < 500;
    } catch (e) {
      console.error("Push nicht gesendet:", e.message);
      return false;
    }
  }

  // Apple möchte den Nachweis nicht öfter als einmal pro Stunde neu
  async token(jwk, dienst, absender, jetzt) {
    const name = "token:" + dienst;
    const alt = await this.speicher.get(name);
    if (alt && alt.x === jwk.x && alt.bis > jetzt + 3600_000) return alt.token;
    const bis = jetzt + TOKEN_MS;
    // Als Kontakt verlangt VAPID eine https- oder mailto-Adresse
    const token = await vapidToken(jwk, dienst, absender.startsWith("https:") ? absender : "https://localhost", bis);
    await this.speicher.put(name, { token, bis, x: jwk.x });
    return token;
  }
}
