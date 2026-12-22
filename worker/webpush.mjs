/* Web Push ohne Zusatzpaket: Verschlüsselung (RFC 8291, aes128gcm) und Absendernachweis VAPID (RFC 8292),
   nur mit WebCrypto. Läuft in Workers und in Node. */
import { base64url } from "./konto.mjs";

const text = (s) => new TextEncoder().encode(s);
export const ausBase64url = (s) => Uint8Array.from(atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const verbinden = (...teile) => {
  const aus = new Uint8Array(teile.reduce((n, t) => n + t.length, 0));
  let i = 0;
  for (const t of teile) { aus.set(t, i); i += t.length; }
  return aus;
};
const KURVE = { name: "ECDH", namedCurve: "P-256" };

/** Unkomprimierter öffentlicher Punkt (65 Byte) aus einem P-256-JWK. */
export const oeffentlich = (jwk) => verbinden(new Uint8Array([4]), ausBase64url(jwk.x), ausBase64url(jwk.y));

async function hkdf(geheim, salz, info, laenge) {
  const k = await crypto.subtle.importKey("raw", geheim, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salz, info }, k, laenge * 8));
}

/** Verschlüsselt klartext für ein Push-Abo. fest = { jwk, salz } nur für Tests mit bekannten Werten. */
export async function verschluesseln(klartext, { p256dh, auth }, fest) {
  const empfaenger = ausBase64url(p256dh);
  const jwk = fest ? fest.jwk
    : await crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey(KURVE, true, ["deriveBits"])).privateKey);
  const salz = fest ? fest.salz : crypto.getRandomValues(new Uint8Array(16));
  const absender = oeffentlich(jwk);
  const geheim = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: await crypto.subtle.importKey("raw", empfaenger, KURVE, false, []) },
    await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d }, KURVE, false, ["deriveBits"]), 256));
  const ikm = await hkdf(geheim, ausBase64url(auth), verbinden(text("WebPush: info\0"), empfaenger, absender), 32);
  const schluessel = await hkdf(ikm, salz, text("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salz, text("Content-Encoding: nonce\0"), 12);
  const inhalt = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce },
    await crypto.subtle.importKey("raw", schluessel, "AES-GCM", false, ["encrypt"]), verbinden(text(klartext), new Uint8Array([2]))));
  // Kopf: Salz, Satzgröße 4096, Länge und Wert des Absenderschlüssels
  return verbinden(salz, new Uint8Array([0, 0, 16, 0, absender.length]), absender, inhalt);
}

/** Signierter Nachweis (JWT) für einen Push-Dienst, gültig bis `bis` (ms). */
export async function vapidToken(jwk, dienst, absender, bis) {
  const teil = (o) => base64url(text(JSON.stringify(o)));
  const rumpf = teil({ typ: "JWT", alg: "ES256" }) + "." + teil({ aud: dienst, exp: Math.floor(bis / 1000), sub: absender });
  const k = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d },
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  return rumpf + "." + base64url(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, k, text(rumpf))));
}
