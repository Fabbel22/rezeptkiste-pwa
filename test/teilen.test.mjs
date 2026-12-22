// Rezepte per Link teilen: App-Logik (src/teilen.mjs) gegen den echten Worker-Code.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { kontoUmgebung } from "./d1-attrappe.mjs";
import { bearbeiteAnfrage } from "../worker/app.mjs";
import { bearbeiteTeilen, TEILEN_MS } from "../worker/teilen.mjs";
import { rezeptLink, liesRezeptLink, rezeptFuerLink, ausLink, schonVorhanden, teilenAnfrage } from "../src/teilen.mjs";
import { STANDARD_KONTO_SERVER } from "../src/konto.mjs";
import { leeresRezept, normalisiereRezept } from "../src/logik.mjs";

let env;
beforeEach(async () => { env = await kontoUmgebung("Anna"); });

const rezept = (mehr = {}) => normalisiereRezept({
  ...leeresRezept(), titel: "Pfannkuchen", bewertung: 5, kategorien: ["Oma"], kategorieTags: ["süß"],
  bild: "data:image/png;base64,AAAA",
  zutaten: [{ id: "z1", menge: 200, einheit: "g", name: "Mehl" }], schritte: ["Mehl rühren."], ...mehr,
});
const holeAus = (url, init) => bearbeiteAnfrage(new Request(url, init), env);
const anfrage = (pfad, opts) => teilenAnfrage(holeAus, "https://sync.test", pfad, opts);
const teile = (r, sitzung = env.sitzung) => anfrage("", { methode: "POST", sitzung, body: { id: r.id, rezept: rezeptFuerLink(r) } });

test("teilen, ohne Konto öffnen, übernehmen", async () => {
  const r = rezept();
  const { token } = await teile(r);
  const link = liesRezeptLink("Schau mal: " + rezeptLink("https://app.test/#alt", token, STANDARD_KONTO_SERVER) + " lecker");
  assert.deepEqual(link, { token, server: "" });
  const neu = ausLink((await anfrage("/" + link.token)).rezept);
  assert.notEqual(neu.id, r.id);
  assert.equal(neu.titel, "Pfannkuchen");
  assert.equal(neu.bild, r.bild);
  assert.deepEqual(neu.zutaten, r.zutaten);
  assert.deepEqual([neu.bewertung, neu.kategorien], [0, []], "Persönliches bleibt beim Absender");
  assert.equal(schonVorhanden([r], neu), r);
  assert.equal(schonVorhanden([rezept({ schritte: ["Anders."] })], neu), null);
});

test("erneutes Teilen behält den Link und frischt das Rezept auf", async () => {
  const r = rezept();
  const a = await teile(r);
  const b = await teile({ ...r, beschreibung: "neu" });
  assert.equal(a.token, b.token);
  assert.equal((await anfrage("/" + a.token)).rezept.beschreibung, "neu");
});

test("teilen und beenden nur mit Konto, beenden nur durch den Absender", async () => {
  await assert.rejects(teile(rezept(), ""), { status: 401 });
  const { token } = await teile(rezept());
  const ben = await env.neuesKonto("Ben");
  await assert.rejects(anfrage("/" + token, { methode: "DELETE" }), { status: 401 });
  await assert.rejects(anfrage("/" + token, { methode: "DELETE", sitzung: ben.sitzung }), { status: 404 });
  await anfrage("/" + token);
  await anfrage("/" + token, { methode: "DELETE", sitzung: env.sitzung });
  await assert.rejects(anfrage("/" + token), { status: 404 });
});

test("dieselbe Rezept-ID in zwei Konten ergibt zwei Links", async () => {
  const r = rezept();
  const ben = await env.neuesKonto("Ben");
  assert.notEqual((await teile(r)).token, (await teile(r, ben.sitzung)).token);
});

test("Links laufen ab, enden mit dem Konto und ruhen bei gesperrtem Konto", async () => {
  const { token } = await teile(rezept());
  const spaeter = await bearbeiteTeilen(new Request("https://sync.test/api/teilen/" + token), env, Date.now() + TEILEN_MS + 1000);
  assert.equal(spaeter.status, 404);
  env.sqlite.prepare("UPDATE nutzer SET gesperrt_am = 1 WHERE id = ?").run(env.nutzer.id);
  await assert.rejects(anfrage("/" + token), { status: 404 });

  const ben = await env.neuesKonto("Ben");
  const bens = await teile(rezept(), ben.sitzung);
  await env.konto("DELETE", "", { token: ben.sitzung });
  await assert.rejects(anfrage("/" + bens.token), { status: 404 });
  assert.equal(env.sqlite.prepare("SELECT COUNT(*) AS n FROM geteilte_rezepte WHERE nutzer_id = ?").get(ben.nutzer.id).n, 0);
});

test("ungültige und zu große Rezepte werden abgewiesen", async () => {
  await assert.rejects(teile(rezept({ titel: " " })), { status: 400 });
  await assert.rejects(teile(rezept({ beschreibung: "x".repeat(700_000) })), { status: 413 });
  await assert.rejects(anfrage("/zu-kurz"), { status: 404 });
});

test("fremde Daten: nur bekannte Felder, keine fremden Bilder", () => {
  const r = ausLink({ titel: "X", bild: "https://boese.example/x.png", unbekannt: 1, bewertung: 5,
    zutaten: [{ id: {}, name: "Salz" }], backform: { typ: {} }, naehrwerte: { hinweis: {}, proPortion: { kcal: 5, fett: {} } } });
  assert.equal(r.bild, "");
  assert.ok(!("unbekannt" in r));
  assert.equal(typeof r.zutaten[0].id, "string");
  assert.equal(typeof r.naehrwerte.hinweis, "string");
  assert.deepEqual(r.naehrwerte.proPortion, { kcal: 5 });
});

test("Link lesen: eigener Server, kaputte Eingaben", () => {
  const token = "a".repeat(22);
  assert.deepEqual(liesRezeptLink(rezeptLink("https://app.test/", token, "https://mein.server/")), { token, server: "https://mein.server" });
  assert.equal(liesRezeptLink("#rezept=" + token + "&server=javascript%3Aalert(1)").server, "");
  for (const x of ["", null, "#rezept=kurz", "#liste=" + token, "#rezept=" + token + "zuviel"]) assert.equal(liesRezeptLink(x), null);
});
