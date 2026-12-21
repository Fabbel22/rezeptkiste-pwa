// Sync nur mit Anmeldung: alle /api/listen-Endpunkte des Workers verlangen eine gültige Sitzung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bearbeiteAnfrage, ListenLogik } from "../worker/app.mjs";
import { kontoUmgebung } from "./d1-attrappe.mjs";

const APP = "https://fabbel22.github.io";
const art = (key, name) => ({ key, name, einheit: "", menge: null, notiz: "", kategorie: "", checked: false, quellen: [] });

function listenAttrappe() {
  const objekte = new Map();
  const get = (name) => {
    if (!objekte.has(name)) {
      const daten = new Map();
      const logik = new ListenLogik({ storage: {
        async get(k) { return structuredClone(daten.get(k)); }, async put(k, v) { daten.set(k, structuredClone(v)); },
        async deleteAll() { daten.clear(); }, async setAlarm() {},
      } });
      objekte.set(name, { bearbeite: (a, d) => logik.bearbeite(a, d) });
    }
    return objekte.get(name);
  };
  return { idFromName: (n) => n, get };
}

async function umgebung() {
  const k = await kontoUmgebung("Anna");
  const env = { DB: k.DB, LISTEN: listenAttrappe() };
  const anfrage = async (methode, pfad, { token, body, origin } = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    if (origin) headers.Origin = origin;
    const res = await bearbeiteAnfrage(new Request("https://sync.test" + pfad, {
      method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body),
    }), env);
    return { status: res.status, json: res.status === 204 ? null : await res.json(), headers: res.headers };
  };
  const { json: liste } = await anfrage("POST", "/api/listen", { token: k.sitzung, body: { artikel: [art("milch", "Milch")] } });
  const endpunkte = [
    ["POST", "/api/listen", { artikel: [] }],
    ["GET", `/api/listen/${liste.id}`],
    ["POST", `/api/listen/${liste.id}/ops`, { ops: [{ typ: "haken", key: "milch", checked: true }] }],
    ["GET", `/api/listen/${liste.id}/historie`],
  ];
  return { k, env, anfrage, liste, endpunkte };
}

test("jeder Listen-Endpunkt: 401 ohne Sitzung, mit erfundener und mit abgemeldeter Sitzung", async () => {
  const { k, anfrage, endpunkte } = await umgebung();
  const alt = await k.neuesKonto("Ben");
  await k.konto("POST", "/abmelden", { token: alt.sitzung });
  for (const token of [undefined, "erfunden", alt.sitzung]) {
    for (const [methode, pfad, body] of endpunkte) {
      const r = await anfrage(methode, pfad, { token, body, origin: APP });
      assert.equal(r.status, 401, `${methode} ${pfad} mit ${token === alt.sitzung ? "abgemeldeter Sitzung" : token || "nichts"}`);
      assert.equal(r.json.fehler, "Anmeldung nötig");
      // CORS-Kopf auch beim 401, damit die App die Antwort lesen kann
      assert.equal(r.headers.get("Access-Control-Allow-Origin"), APP);
    }
  }
});

test("jeder Listen-Endpunkt: 200 mit gültiger Sitzung, auch für ein anderes Konto", async () => {
  const { k, anfrage, endpunkte } = await umgebung();
  const ben = await k.neuesKonto("Ben");
  for (const token of [k.sitzung, ben.sitzung]) {
    for (const [methode, pfad, body] of endpunkte) {
      const r = await anfrage(methode, pfad, { token, body });
      assert.equal(r.status, 200, `${methode} ${pfad}`);
    }
  }
});

test("abgelaufene Sitzung und gelöschtes Konto: 401", async () => {
  const { k, anfrage, liste } = await umgebung();
  k.sqlite.exec("UPDATE sitzungen SET laeuft_ab = 1");
  assert.equal((await anfrage("GET", `/api/listen/${liste.id}`, { token: k.sitzung })).status, 401);
  const ben = await k.neuesKonto("Ben");
  await k.konto("DELETE", "", { token: ben.sitzung });
  assert.equal((await anfrage("GET", `/api/listen/${liste.id}`, { token: ben.sitzung })).status, 401);
});

test("Datenbankfehler: 503 statt 401, damit die App niemanden fälschlich abmeldet", async () => {
  const { k, env, anfrage, liste } = await umgebung();
  env.DB = { prepare() { throw new Error("D1 weg"); } };
  const r = await anfrage("GET", `/api/listen/${liste.id}`, { token: k.sitzung });
  assert.equal(r.status, 503);
});

test("ohne Anmeldung keine Daten: auch nicht mit gültiger Listen-ID", async () => {
  const { anfrage, liste } = await umgebung();
  const r = await anfrage("GET", `/api/listen/${liste.id}`);
  assert.equal(r.status, 401);
  assert.equal(r.json.artikel, undefined);
});

test("CORS der Listen: nur App-Adresse und localhost, Preflight erlaubt Authorization", async () => {
  const { anfrage } = await umgebung();
  for (const [origin, erlaubt] of [[APP, true], ["http://localhost:5173", true], ["https://boese.example", false]]) {
    const r = await anfrage("OPTIONS", "/api/listen/x/ops", { origin });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get("Access-Control-Allow-Origin"), erlaubt ? origin : null, origin);
    assert.match(r.headers.get("Access-Control-Allow-Headers"), /Authorization/);
  }
});
