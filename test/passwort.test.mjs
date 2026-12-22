// Anmelden mit Benutzername und Passwort: Ableitung im Browser, Anmeldung, Drosselung,
// Umstieg alter Konten und Passwort-Links vom Admin.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { d1, ladeMigration, ohnePasswort } from "./d1-attrappe.mjs";
import {
  bearbeiteKonto, normalisiereBenutzername, DROSSEL_MAX, DROSSEL_MAX_NAME, PASSWORT_LINK_MS,
} from "../worker/konto.mjs";
import {
  normalisiereBenutzername as normalisiereApp, benutzernameFehler, passwortFehler, passwortSchluessel,
  passwortLink, liesPasswortLink, liesEinladung,
} from "../src/konto.mjs";

const ADMIN_TOKEN = "admin-token-fuer-tests";
let sqlite, env, uhr;

beforeEach(async () => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await ladeMigration());
  env = { DB: d1(sqlite), ADMIN_TOKEN };
  uhr = 1_800_000_000_000;
});

async function api(methode, pfad, { token, body, ip = "203.0.113.7" } = {}) {
  const headers = { "CF-Connecting-IP": ip };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await bearbeiteKonto(new Request("https://sync.test/api/konto" + pfad, {
    method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, { jetzt: () => uhr });
  return { status: res.status, daten: await res.json() };
}
// Kurze Ersatzschlüssel: die echte Ableitung ist absichtlich langsam
const k = (zeichen) => zeichen.repeat(43);
async function registriere(benutzername, rolle = "nutzer", schluessel = k("a")) {
  const e = await api("POST", "/einladungen", { token: ADMIN_TOKEN, body: { rolle } });
  const r = await api("POST", "/registrieren", { body: { einladung: e.daten.einladung, benutzername, email: "a@example.org", schluessel } });
  return { ...r, einladung: e.daten.einladung };
}
const anmelden = (benutzername, schluessel, ip) => api("POST", "/anmelden/passwort", { ip, body: { benutzername, email: "a@example.org", schluessel } });

test("Schlüssel: hängt an Passwort und Benutzername (ohne Groß/klein), passt ins Server-Format", async () => {
  const a = await passwortSchluessel("Fabian", "vier kleine Wörter");
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(await passwortSchluessel("  FABIAN ", "vier kleine Wörter"), a);
  assert.notEqual(await passwortSchluessel("Anna", "vier kleine Wörter"), a);
  assert.notEqual(await passwortSchluessel("Fabian", "vier kleine Woerter"), a);
  for (const n of ["Fabian", "  Anna   Lena ", "JÖRG", "ｆｕｌｌ"]) assert.equal(normalisiereApp(n), normalisiereBenutzername(n));
});

test("Eingaben prüfen und Passwort-Link lesen", () => {
  assert.equal(benutzernameFehler("Jörg_2"), "");
  for (const n of ["a", "", "<b>", "x".repeat(41)]) assert.notEqual(benutzernameFehler(n), "");
  assert.notEqual(passwortFehler("zu kurz"), "");
  assert.equal(passwortFehler("lang genug!"), "");
  const token = "T".repeat(43);
  const link = passwortLink("https://app.test/x/#alt", token, "https://eigener.example/");
  assert.deepEqual(liesPasswortLink(new URL(link).hash), { token, server: "https://eigener.example" });
  assert.equal(liesEinladung(new URL(link).hash), null);
  assert.equal(liesPasswortLink("#passwort=kurz"), null);
});

test("Anmelden: richtig, falsches Passwort und unbekannter Name gleich beantwortet", async () => {
  await registriere("Fabian");
  const ok = await anmelden(" fabian ", k("a"));
  assert.equal(ok.status, 200);
  assert.equal((await api("GET", "", { token: ok.daten.sitzung })).daten.nutzer.benutzername, "fabian");
  const falsch = await anmelden("Fabian", k("b"));
  const fremd = await anmelden("Niemand", k("a"));
  assert.equal(falsch.status, 401);
  assert.deepEqual(falsch, fremd);
});

test("Benutzername vergeben: 409, die Einladung bleibt gültig", async () => {
  await registriere("Fabian");
  const zweiter = await registriere("FABIAN");
  assert.equal(zweiter.status, 409);
  const r = await api("POST", "/registrieren", { body: { einladung: zweiter.einladung, benutzername: "Ben", email: "a@example.org", schluessel: k("b") } });
  assert.equal(r.status, 200);
});

test("Drosselung je Adresse und je Benutzername", async () => {
  await registriere("Fabian");
  for (let i = 0; i < DROSSEL_MAX; i++) await anmelden("Fabian", k("b"));
  assert.equal((await anmelden("Fabian", k("a"))).status, 429);
  for (let i = DROSSEL_MAX; i < DROSSEL_MAX_NAME; i++) await anmelden("Fabian", k("b"), "198.51.100." + i);
  assert.equal((await anmelden("Fabian", k("a"), "192.0.2.1")).status, 429);
});

test("Altes Konto ohne Passwort: selbst festlegen oder per Link vom Admin, alte Codes verschwinden", async () => {
  const codes = () => sqlite.prepare("SELECT COUNT(*) AS n FROM wiederherstellung").get().n;
  const f = (await registriere("Fabian", "admin")).daten;
  ohnePasswort(sqlite, f.nutzer.id);
  const r = await api("POST", "/passwort", { token: f.sitzung, body: { benutzername: "Fabian", schluessel: k("n") } });
  assert.equal(r.status, 200);
  assert.equal(codes(), 0);
  assert.equal((await anmelden("Fabian", k("n"))).status, 200);

  const ben = (await registriere("Ben")).daten;
  ohnePasswort(sqlite, ben.nutzer.id);
  const link = await api("POST", `/admin/nutzer/${ben.nutzer.id}/passwortlink`, { token: f.sitzung });
  assert.equal(link.status, 200);
  const neu = await api("POST", "/passwort/link", { body: { token: link.daten.link, benutzername: "Ben", schluessel: k("b") } });
  assert.equal(neu.status, 200);
  assert.equal(codes(), 0);
  assert.equal((await anmelden("Ben", k("b"))).status, 200);
});

test("Passwort ändern: nur mit dem alten, andere Geräte werden abgemeldet", async () => {
  const f = (await registriere("Fabian")).daten;
  const zweite = (await anmelden("Fabian", k("a"))).daten.sitzung;
  const aendern = (alterSchluessel) => api("POST", "/passwort",
    { token: f.sitzung, body: { benutzername: "Anders", schluessel: k("n"), alterSchluessel } });
  assert.equal((await aendern(undefined)).status, 400);
  assert.equal((await aendern(k("x"))).status, 400);
  assert.equal((await aendern(k("a"))).daten.benutzername, "fabian"); // Name bleibt
  assert.equal((await api("GET", "", { token: zweite })).status, 401);
  assert.equal((await api("GET", "", { token: f.sitzung })).status, 200);
  assert.equal((await anmelden("Fabian", k("a"))).status, 401);
  assert.equal((await anmelden("Fabian", k("n"))).status, 200);
});

test("Passwort-Link: nur Admins, einmalig, befristet, meldet alte Sitzungen ab", async () => {
  const admin = (await registriere("Fabian", "admin")).daten;
  const ben = (await registriere("Ben")).daten;
  const pfad = `/admin/nutzer/${ben.nutzer.id}/passwortlink`;
  assert.equal((await api("POST", pfad, { token: ben.sitzung })).status, 403);
  const erster = (await api("POST", pfad, { token: admin.sitzung })).daten.link;
  const link = (await api("POST", pfad, { token: admin.sitzung })).daten.link;
  const pruefen = (token) => api("POST", "/passwort/link/pruefen", { body: { token } });
  assert.equal((await pruefen(erster)).status, 400); // vom neueren ersetzt
  assert.deepEqual((await pruefen(link)).daten, { anzeigename: "Ben", benutzername: "ben" });

  const r = await api("POST", "/passwort/link", { body: { token: link, schluessel: k("n") } });
  assert.equal(r.status, 200);
  assert.equal((await api("GET", "", { token: ben.sitzung })).status, 401);
  assert.equal((await api("GET", "", { token: r.daten.sitzung })).status, 200);
  assert.equal((await anmelden("Ben", k("n"))).status, 200);
  assert.equal((await api("POST", "/passwort/link", { body: { token: link, schluessel: k("m") } })).status, 400);

  const spaet = (await api("POST", pfad, { token: admin.sitzung })).daten.link;
  uhr += PASSWORT_LINK_MS;
  assert.equal((await pruefen(spaet)).status, 400);
});

test("Gesperrt oder entfernt: keine Anmeldung mit Passwort, Name wird wieder frei", async () => {
  const admin = (await registriere("Fabian", "admin")).daten;
  const ben = (await registriere("Ben")).daten;
  await api("PATCH", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung, body: { gesperrt: true } });
  assert.equal((await anmelden("Ben", k("a"))).status, 403);
  await api("DELETE", `/admin/nutzer/${ben.nutzer.id}`, { token: admin.sitzung });
  assert.equal((await anmelden("Ben", k("a"))).status, 401);
  assert.equal((await registriere("Ben")).status, 200);
});

test("E-Mail: Pflicht beim Anlegen, Einladung bleibt bei Fehler gültig, später änderbar", async () => {
  const e = (await api("POST", "/einladungen", { token: ADMIN_TOKEN, body: { rolle: "admin" } })).daten.einladung;
  const reg = (email) => api("POST", "/registrieren", { body: { einladung: e, benutzername: "Fabian", schluessel: k("a"), email } });
  for (const falsch of [undefined, "", "fabian", "a@b", "a b@example.org"]) assert.equal((await reg(falsch)).status, 400, String(falsch));
  const r = await reg("  fabian@example.org ");
  assert.equal(r.status, 200);
  const token = r.daten.sitzung;
  assert.equal((await api("GET", "", { token })).daten.nutzer.email, "fabian@example.org");
  assert.equal((await api("POST", "/email", { token, body: { email: "kaputt" } })).status, 400);
  assert.equal((await api("POST", "/email", { token, body: { email: "neu@example.org" } })).status, 200);
  assert.equal((await api("POST", "/email", { body: { email: "neu@example.org" } })).status, 401);
  assert.equal((await api("GET", "/admin/nutzer", { token })).daten.nutzer[0].email, "neu@example.org");
});
