// Push-Mitteilung für Kochtimer: Verschlüsselung, Endpunkte und Alarm im Worker.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { kontoUmgebung } from "./d1-attrappe.mjs";
import { bearbeiteAnfrage } from "../worker/app.mjs";
import { base64url } from "../worker/konto.mjs";
import { WeckerLogik, MAX_WECKER } from "../worker/wecker.mjs";
import { ausBase64url, oeffentlich, verschluesseln } from "../worker/webpush.mjs";

const paar = async (name = "ECDH", rechte = ["deriveBits"]) =>
  crypto.subtle.exportKey("jwk", (await crypto.subtle.generateKey({ name, namedCurve: "P-256" }, true, rechte)).privateKey);

let env, objekte, gesendet, antworten;
const abo = { endpoint: "https://web.push.apple.com/abc", keys: {} };
beforeEach(async () => {
  env = await kontoUmgebung("Anna");
  env.VAPID_SCHLUESSEL = JSON.stringify(await paar("ECDSA", ["sign", "verify"]));
  abo.keys = { p256dh: base64url(oeffentlich(await paar())), auth: base64url(new Uint8Array(16)) };
  objekte = new Map(); gesendet = []; antworten = [];
  env.WECKER = {
    idFromName: (n) => n,
    get: (n) => {
      if (!objekte.has(n)) {
        const daten = new Map();
        const storage = {
          alarm: null, get: async (k) => structuredClone(daten.get(k)), put: async (k, v) => { daten.set(k, structuredClone(v)); },
          delete: async (k) => daten.delete(k), setAlarm: async (t) => { storage.alarm = t; }, deleteAlarm: async () => { storage.alarm = null; },
        };
        const logik = new WeckerLogik({ storage }, env, {
          senden: async (url, init) => { gesendet.push({ url, ...init }); return new Response("", { status: antworten.shift() || 201 }); },
        });
        objekte.set(n, Object.assign(logik, { storage }));
      }
      return objekte.get(n);
    },
  };
});
const anfrage = async (methode, pfad = "", body, sitzung = env.sitzung) => {
  const r = await bearbeiteAnfrage(new Request("https://sync.test/api/wecker" + pfad, {
    method: methode, headers: sitzung ? { Authorization: "Bearer " + sitzung } : {}, body: body && JSON.stringify(body),
  }), env);
  return { status: r.status, ...(await r.json()) };
};
const wecker = (mehr = {}) => ({ id: "timer-1", ende: Date.now() + 60_000, titel: "Timer fertig", text: "Suppe", url: "https://fabbel22.github.io/rezeptkiste-pwa/", abo, ...mehr });
const objekt = () => objekte.get(env.nutzer.id);

test("Verschlüsselung stimmt mit dem Beispiel aus RFC 8291 überein", async () => {
  const pub = ausBase64url("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  const jwk = { x: base64url(pub.slice(1, 33)), y: base64url(pub.slice(33)), d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" };
  const aus = await verschluesseln("When I grow up, I want to be a watermelon", {
    p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg",
  }, { jwk, salz: ausBase64url("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(base64url(aus), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("nur mit Anmeldung und nur eingerichtet", async () => {
  assert.equal((await anfrage("GET", "", null, "")).status, 401);
  assert.equal((await anfrage("POST", "", wecker(), "")).status, 401);
  assert.equal(ausBase64url((await anfrage("GET")).schluessel).length, 65);
  delete env.VAPID_SCHLUESSEL;
  assert.equal((await anfrage("GET")).status, 503);
});

test("ungültige Wecker werden abgelehnt, vor allem fremde Adressen", async () => {
  const falsch = [
    { abo: { ...abo, endpoint: "https://example.org/x" } }, { abo: { ...abo, endpoint: "http://web.push.apple.com/x" } },
    { abo: { ...abo, endpoint: "https://web.push.apple.com.example.org/x" } }, { abo: { ...abo, keys: {} } }, { abo: null },
    { url: "https://example.org/" }, { ende: Date.now() + 72 * 3600_000 }, { ende: "bald" }, { id: "../x" },
  ];
  for (const f of falsch) assert.equal((await anfrage("POST", "", wecker(f))).status, 400, JSON.stringify(f));
  assert.equal((await anfrage("POST", "", wecker())).status, 200);
});

test("Alarm schickt genau die fälligen Wecker und stellt sich auf den nächsten", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const start = Date.now();
  await anfrage("POST", "", wecker());
  await anfrage("POST", "", wecker({ id: "timer-2", ende: start + 120_000 }));
  await anfrage("POST", "", wecker({ id: "timer-3", ende: start + 30_000 }));
  await anfrage("DELETE", "/timer-3");
  assert.equal(objekt().storage.alarm, start + 60_000);
  t.mock.timers.setTime(start + 60_000);
  await objekt().alarm();
  assert.equal(gesendet.length, 1);
  assert.equal(gesendet[0].url, abo.endpoint);
  assert.equal(gesendet[0].headers.Urgency, "high");
  assert.equal(objekt().storage.alarm, start + 120_000);
  t.mock.timers.setTime(start + 120_000);
  await objekt().alarm();
  assert.equal(objekt().storage.alarm, null);
  assert.equal(gesendet[0].headers.Authorization, gesendet[1].headers.Authorization, "Nachweis wird wiederverwendet");

  // Nachweis ist für Apple ausgestellt und mit dem angegebenen Schlüssel signiert
  const [, token, k] = gesendet[0].headers.Authorization.match(/^vapid t=(.+), k=(.+)$/);
  const [kopf, rumpf, signatur] = token.split(".");
  const pub = await crypto.subtle.importKey("raw", ausBase64url(k), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, ausBase64url(signatur), new TextEncoder().encode(kopf + "." + rumpf)));
  const { aud, exp, sub } = JSON.parse(new TextDecoder().decode(ausBase64url(rumpf)));
  assert.deepEqual([aud, sub], ["https://web.push.apple.com", "https://fabbel22.github.io"]);
  assert.ok(exp * 1000 > start && exp * 1000 < start + 24 * 3600_000);
});

test("Störung beim Push-Dienst: neuer Versuch; abgemeldetes Gerät: keiner", async (t) => {
  t.mock.method(console, "error", () => {});
  const faellig = () => anfrage("POST", "", wecker({ ende: Date.now() - 1000 }));
  antworten = [503];
  await faellig();
  await objekt().alarm();
  assert.ok(objekt().storage.alarm > Date.now());
  await anfrage("DELETE", "/timer-1");
  antworten = [410];
  await faellig();
  await objekt().alarm();
  assert.equal(objekt().storage.alarm, null);
});

test("Obergrenze je Konto", async () => {
  for (let i = 0; i < MAX_WECKER; i++) assert.equal((await anfrage("POST", "", wecker({ id: "timer-" + i }))).status, 200);
  assert.equal((await anfrage("POST", "", wecker({ id: "timer-neu" }))).status, 409);
  assert.equal((await anfrage("POST", "", wecker({ id: "timer-0" }))).status, 200);
});
