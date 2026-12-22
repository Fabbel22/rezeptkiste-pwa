// Mitglieder verwalten (nur Admins): Konten auflisten, Rolle ändern, sperren, neue Codes,
// entfernen, Einladungen auflisten und widerrufen. Dazu Migration 0002 auf einer bestehenden DB.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { d1, ladeMigration, ladeMigrationsDatei } from "./d1-attrappe.mjs";
import { bearbeiteAnfrage, ListenLogik } from "../worker/app.mjs";
import { bearbeiteKonto, EINLADUNG_MS } from "../worker/konto.mjs";

const ADMIN_TOKEN = "admin-token-fuer-tests";
const APP = "https://fabbel22.github.io";
let sqlite, env, uhr, webauthn;

function listenAttrappe() {
  const objekte = new Map();
  return { idFromName: (n) => n, get: (n) => {
    if (!objekte.has(n)) {
      const daten = new Map();
      const logik = new ListenLogik({ storage: {
        async get(k) { return structuredClone(daten.get(k)); }, async put(k, v) { daten.set(k, structuredClone(v)); },
        async deleteAll() { daten.clear(); }, async setAlarm() {} } });
      objekte.set(n, { bearbeite: (a, d) => logik.bearbeite(a, d) });
    }
    return objekte.get(n);
  } };
}

beforeEach(async () => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await ladeMigration());
  env = { DB: d1(sqlite), ADMIN_TOKEN, LISTEN: listenAttrappe() };
  uhr = 1_800_000_000_000;
  webauthn = undefined;
});

async function api(methode, pfad, { token, body, origin = APP } = {}) {
  const headers = { "CF-Connecting-IP": "203.0.113.7", Origin: origin };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await bearbeiteKonto(new Request("https://sync.test/api/konto" + pfad, {
    method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, { jetzt: () => uhr, webauthn });
  const text = await res.text();
  return { status: res.status, headers: res.headers, daten: text ? JSON.parse(text) : null };
}
async function registriere(anzeigename, rolle = "nutzer") {
  const e = await api("POST", "/einladungen", { token: ADMIN_TOKEN, body: { rolle } });
  const r = await api("POST", "/registrieren", { body: { einladung: e.daten.einladung, anzeigename, geraet: "Handy" } });
  assert.equal(r.status, 200, JSON.stringify(r.daten));
  return r.daten;
}
const liste = async (token) => {
  const res = await bearbeiteAnfrage(new Request("https://sync.test/api/listen", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: '{"artikel":[]}',
  }), env);
  return res.status;
};

test("nur Admins: Mitglied 403, abgemeldet 401 – für jeden Admin-Endpunkt", async () => {
  const admin = await registriere("Fabian", "admin");
  const ben = await registriere("Ben");
  const endpunkte = [
    ["GET", "/admin/nutzer"], ["PATCH", `/admin/nutzer/${admin.nutzer.id}`, { rolle: "nutzer" }],
    ["DELETE", `/admin/nutzer/${admin.nutzer.id}`], ["POST", `/admin/nutzer/${admin.nutzer.id}/codes`],
    ["GET", "/admin/einladungen"], ["DELETE", "/admin/einladungen/x"],
  ];
  for (const [m, p, body] of endpunkte) {
    assert.equal((await api(m, p, { token: ben.sitzung, body })).status, 403, `${m} ${p} als Mitglied`);
    assert.equal((await api(m, p, { body })).status, 401, `${m} ${p} ohne Sitzung`);
    // das Admin-Token aus dem Worker-Secret ist keine Sitzung
    assert.equal((await api(m, p, { token: ADMIN_TOKEN, body })).status, 401, `${m} ${p} mit ADMIN_TOKEN`);
  }
  assert.equal((await api("GET", "/admin/nutzer", { token: admin.sitzung })).status, 200);
  // nichts wurde verändert
  assert.equal(sqlite.prepare("SELECT rolle FROM nutzer WHERE id = ?").get(admin.nutzer.id).rolle, "admin");
});

test("Kontenliste: Name, Rolle, Geräte, Passkeys, Codes, zuletzt aktiv, du; gelöschte ausgeblendet", async () => {
  const admin = await registriere("Fabian", "admin");
  uhr += 3600_000;
  const ben = await registriere("Ben");
  const weg = await registriere("Weg");
  await api("DELETE", "", { token: weg.sitzung });
  const r = await api("GET", "/admin/nutzer", { token: admin.sitzung });
  assert.equal(r.status, 200);
  assert.deepEqual(r.daten.nutzer.map((n) => [n.anzeigename, n.rolle, n.du, n.geraete, n.codesUebrig, n.gesperrt]), [
    ["Fabian", "admin", true, 1, 10, false],
    ["Ben", "nutzer", false, 1, 10, false],
  ]);
  const b = r.daten.nutzer[1];
  assert.equal(b.id, ben.nutzer.id);
  assert.equal(b.zuletztAktiv, uhr);
  assert.equal(b.passkeys, 0);
  // keine Geheimnisse in der Antwort
  assert.ok(!JSON.stringify(r.daten).includes(ben.sitzung));
});

test("Rolle ändern: Mitglied wird Admin und darf dann verwalten; zurückstufen geht", async () => {
  const admin = await registriere("Fabian", "admin");
  const ben = await registriere("Ben");
  const r = await api("PATCH", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung, body: { rolle: "admin" } });
  assert.deepEqual(r.daten, { id: ben.nutzer.id, rolle: "admin", gesperrt: false });
  assert.equal((await api("GET", "/admin/nutzer", { token: ben.sitzung })).status, 200);
  assert.equal((await api("PATCH", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung, body: { rolle: "nutzer" } })).status, 200);
  assert.equal((await api("GET", "/admin/nutzer", { token: ben.sitzung })).status, 403);
  assert.equal((await api("PATCH", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung, body: { rolle: "chef" } })).status, 400);
  assert.equal((await api("PATCH", "/admin/nutzer/gibtsnicht", { token: admin.sitzung, body: { rolle: "admin" } })).status, 404);
});

test("letzter aktiver Admin ist geschützt: nicht herabstufen, sperren oder entfernen", async () => {
  const fabian = await registriere("Fabian", "admin");
  const id = fabian.nutzer.id;
  for (const [m, p, body] of [
    ["PATCH", `/admin/nutzer/${id}`, { rolle: "nutzer" }],
    ["DELETE", `/admin/nutzer/${id}`],
    ["DELETE", ""], // auch die Selbstlöschung
  ]) {
    const r = await api(m, p, { token: fabian.sitzung, body });
    assert.equal(r.status, 409, `${m} ${p}`);
    assert.match(r.daten.fehler, /letzte Admin/);
  }
  // sich selbst sperren geht nie
  assert.equal((await api("PATCH", `/admin/nutzer/${id}`, { token: fabian.sitzung, body: { gesperrt: true } })).status, 409);
  // ein gesperrter zweiter Admin zählt nicht als aktiver Admin
  const ben = await registriere("Ben", "admin");
  await api("PATCH", `/admin/nutzer/${ben.nutzer.id}`, { token: fabian.sitzung, body: { gesperrt: true } });
  assert.equal((await api("PATCH", `/admin/nutzer/${id}`, { token: fabian.sitzung, body: { rolle: "nutzer" } })).status, 409);
  // mit einem zweiten aktiven Admin geht es
  await api("PATCH", `/admin/nutzer/${ben.nutzer.id}`, { token: fabian.sitzung, body: { gesperrt: false } });
  assert.equal((await api("PATCH", `/admin/nutzer/${id}`, { token: fabian.sitzung, body: { rolle: "nutzer" } })).status, 200);
  assert.equal(sqlite.prepare("SELECT rolle FROM nutzer WHERE id = ?").get(id).rolle, "nutzer");
});

test("Sperren beendet alle Sitzungen und blockiert Anmeldung (Code, Passkey) und Listen", async () => {
  const admin = await registriere("Fabian", "admin");
  const ben = await registriere("Ben");
  // Ben hat einen Passkey und noch eine zweite Sitzung
  webauthn = {
    generateRegistrationOptions: async () => ({ challenge: "reg" }),
    generateAuthenticationOptions: async () => ({ challenge: "auth" }),
    verifyRegistrationResponse: async (o) => ({ verified: true, registrationInfo: { credential: { id: o.response.id, publicKey: new Uint8Array([1]), counter: 0 } } }),
    verifyAuthenticationResponse: async () => ({ verified: true, authenticationInfo: { newCounter: 0 } }),
  };
  const o = await api("POST", "/passkeys/optionen", { token: ben.sitzung });
  await api("POST", "/passkeys/registrieren", { token: ben.sitzung, body: { challengeId: o.daten.challengeId, antwort: { id: "ben-key" } } });
  const zweite = await api("POST", "/anmelden/code", { body: { code: ben.wiederherstellungscodes[0] } });
  assert.equal(await liste(zweite.daten.sitzung), 200);

  const r = await api("PATCH", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung, body: { gesperrt: true } });
  assert.deepEqual(r.daten, { id: ben.nutzer.id, rolle: "nutzer", gesperrt: true });
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sitzungen WHERE nutzer_id = ?").get(ben.nutzer.id).n, 0);
  for (const t of [ben.sitzung, zweite.daten.sitzung]) {
    assert.equal((await api("GET", "", { token: t })).status, 401);
    assert.equal(await liste(t), 401);
  }
  // Code: 403 „Konto gesperrt“, der Code wird dabei nicht verbraucht
  const code = await api("POST", "/anmelden/code", { body: { code: ben.wiederherstellungscodes[1] } });
  assert.equal(code.status, 403);
  assert.equal(code.daten.fehler, "Konto gesperrt");
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM wiederherstellung WHERE nutzer_id = ? AND benutzt_am IS NULL").get(ben.nutzer.id).n, 9);
  // Passkey: 403
  const po = await api("POST", "/anmelden/passkey/optionen");
  const pk = await api("POST", "/anmelden/passkey", { body: { challengeId: po.daten.challengeId, antwort: { id: "ben-key" } } });
  assert.equal(pk.status, 403);
  // Liste zeigt gesperrt
  const l = await api("GET", "/admin/nutzer", { token: admin.sitzung });
  assert.equal(l.daten.nutzer.find((n) => n.id === ben.nutzer.id).gesperrt, true);

  // entsperren: Anmeldung geht wieder, mit demselben Code
  await api("PATCH", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung, body: { gesperrt: false } });
  const wieder = await api("POST", "/anmelden/code", { body: { code: ben.wiederherstellungscodes[1] } });
  assert.equal(wieder.status, 200);
  assert.equal(await liste(wieder.daten.sitzung), 200);
});

test("neue Codes: 10 neue, alte ungültig, nur einmal in der Antwort", async () => {
  const admin = await registriere("Fabian", "admin");
  const ben = await registriere("Ben");
  const r = await api("POST", `/admin/nutzer/${ben.nutzer.id}/codes`, { token: admin.sitzung });
  assert.equal(r.status, 200);
  assert.equal(r.daten.wiederherstellungscodes.length, 10);
  assert.equal(r.daten.anzeigename, "Ben");
  assert.equal((await api("POST", "/anmelden/code", { body: { code: ben.wiederherstellungscodes[0] } })).status, 401);
  const neu = await api("POST", "/anmelden/code", { body: { code: r.daten.wiederherstellungscodes[0].toLowerCase() } });
  assert.equal(neu.status, 200);
  assert.equal(neu.daten.wiederherstellungscodesUebrig, 9);
  // im Klartext nirgends gespeichert
  const alles = JSON.stringify(sqlite.prepare("SELECT * FROM wiederherstellung").all());
  assert.ok(!alles.includes(r.daten.wiederherstellungscodes[1].replace(/-/g, "")));
  // auch für sich selbst möglich
  assert.equal((await api("POST", `/admin/nutzer/${admin.nutzer.id}/codes`, { token: admin.sitzung })).status, 200);
});

test("entfernen: anonymisiert, Sitzungen/Codes/Passkeys weg, nicht mehr in der Liste", async () => {
  const admin = await registriere("Fabian", "admin");
  const ben = await registriere("Ben");
  assert.equal((await api("DELETE", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung })).status, 200);
  const z = sqlite.prepare("SELECT anzeigename, geloescht_am FROM nutzer WHERE id = ?").get(ben.nutzer.id);
  assert.deepEqual({ ...z }, { anzeigename: "", geloescht_am: uhr });
  for (const t of ["sitzungen", "wiederherstellung", "passkeys"]) {
    assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE nutzer_id = ?`).get(ben.nutzer.id).n, 0, t);
  }
  assert.equal((await api("GET", "", { token: ben.sitzung })).status, 401);
  const l = await api("GET", "/admin/nutzer", { token: admin.sitzung });
  assert.deepEqual(l.daten.nutzer.map((n) => n.anzeigename), ["Fabian"]);
  assert.equal((await api("DELETE", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung })).status, 404);
});

test("Einladungen: offene und benutzte, widerrufen macht sie unbrauchbar", async () => {
  const admin = await registriere("Fabian", "admin");
  const e1 = await api("POST", "/einladungen", { token: admin.sitzung, body: { rolle: "nutzer" } });
  const e2 = await api("POST", "/einladungen", { token: admin.sitzung, body: { rolle: "admin" } });
  uhr += 1000;
  await api("POST", "/registrieren", { body: { einladung: e2.daten.einladung, anzeigename: "Ben" } });
  const r = await api("GET", "/admin/einladungen", { token: admin.sitzung });
  assert.equal(r.status, 200);
  // die Einladung, mit der Fabian selbst angelegt wurde (per ADMIN_TOKEN), ist benutzt
  assert.deepEqual(r.daten.offen.map((e) => [e.rolle, e.erstelltVon, e.laeuftAb]), [["nutzer", "Fabian", uhr - 1000 + EINLADUNG_MS]]);
  assert.deepEqual(r.daten.benutzt.map((e) => [e.rolle, e.benutztVon, e.erstelltVon]), [["admin", "Ben", "Fabian"], ["admin", "Fabian", null]]);
  assert.ok(!JSON.stringify(r.daten).includes(e1.daten.einladung), "Token nie in der Liste");

  const id = r.daten.offen[0].id;
  assert.equal((await api("DELETE", `/admin/einladungen/${id}`, { token: admin.sitzung })).status, 200);
  const reg = await api("POST", "/registrieren", { body: { einladung: e1.daten.einladung, anzeigename: "Clara" } });
  assert.equal(reg.status, 400);
  assert.equal((await api("DELETE", `/admin/einladungen/${id}`, { token: admin.sitzung })).status, 404);
  // benutzte Einladungen kann man nicht widerrufen
  assert.equal((await api("DELETE", `/admin/einladungen/${r.daten.benutzt[0].id}`, { token: admin.sitzung })).status, 404);
  // abgelaufene verschwinden aus „offen“
  await api("POST", "/einladungen", { token: admin.sitzung, body: {} });
  uhr += EINLADUNG_MS + 1;
  assert.deepEqual((await api("GET", "/admin/einladungen", { token: admin.sitzung })).daten.offen, []);
});

test("CORS: Preflight erlaubt PATCH", async () => {
  const r = await api("OPTIONS", "/admin/nutzer/x");
  assert.match(r.headers.get("Access-Control-Allow-Methods"), /PATCH/);
});

test("Migration 0002 auf bestehender Datenbank: Daten bleiben, alte Einladungen bekommen eine ID", async () => {
  const alt = new DatabaseSync(":memory:");
  alt.exec(await ladeMigrationsDatei("0001_konten.sql"));
  alt.exec(`INSERT INTO nutzer (id, anzeigename, rolle, erstellt) VALUES ('n1', 'Fabian', 'admin', 1000);
    INSERT INTO sitzungen (token_hash, id, nutzer_id, geraet, erstellt, laeuft_ab) VALUES ('h', 's1', 'n1', 'Handy', 1000, 9999999999999);
    INSERT INTO einladungen (token_hash, erstellt_von, rolle, laeuft_ab) VALUES ('e1', 'n1', 'nutzer', 1900000000000), ('e2', NULL, 'admin', 1900000000000);`);
  alt.exec(await ladeMigrationsDatei("0002_mitglieder.sql"));
  const n = alt.prepare("SELECT anzeigename, rolle, gesperrt_am FROM nutzer").get();
  assert.deepEqual({ ...n }, { anzeigename: "Fabian", rolle: "admin", gesperrt_am: null });
  const e = alt.prepare("SELECT id, erstellt FROM einladungen ORDER BY token_hash").all();
  assert.equal(e.length, 2);
  assert.ok(e.every((x) => /^[0-9a-f]{32}$/.test(x.id)));
  assert.notEqual(e[0].id, e[1].id);
  assert.equal(e[0].erstellt, 1900000000000 - EINLADUNG_MS);
  assert.equal(alt.prepare("SELECT COUNT(*) AS n FROM sitzungen").get().n, 1);
  // die bestehende Sitzung funktioniert danach weiter (über den Worker)
  sqlite = alt; env = { DB: d1(alt), ADMIN_TOKEN };
  const ein = await api("POST", "/einladungen", { token: ADMIN_TOKEN, body: {} });
  assert.equal(ein.status, 200);
});
