// Zeitangaben: Gesamtdauer, Kochzeit, Arbeitszeit – Eingabe, Anzeige, Backup, XML-Import.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import {
  parseDauer, fmtDauer, normalisiereZeiten, gesamtDauer, normalisiereRezept, normalisiereImport,
  parseXmlLokal, leseBackup, backupZusammenfuehren, migriereDaten, sortiereRezepte, SCHEMA_VERSION,
} from "../src/logik.mjs";

const { DOMParser } = new JSDOM("").window;
const lies = (xml) => parseXmlLokal(xml, DOMParser);

test("parseDauer versteht gängige Schreibweisen", () => {
  const faelle = {
    "20": 20, "20 Minuten": 20, "20 Min.": 20, "45min": 45, "1 Std. 30 Min.": 90, "1 h 15 min": 75, "1 Std. 10": 70, "1 h 30": 90,
    "1,5 h": 90, "2 Stunden": 120, "½ Std": 30, "1:30": 90, "PT1H30M": 90, "PT45M": 45, "PT2H": 120,
  };
  for (const [ein, aus] of Object.entries(faelle)) assert.equal(parseDauer(ein), aus, ein);
  assert.equal(parseDauer(35), 35);
});

test("parseDauer gibt null bei Leerem und Unsinn", () => {
  for (const x of [null, undefined, "", "  ", "abc", 0, -5, "0", NaN, {}]) assert.equal(parseDauer(x), null, String(x));
});

test("fmtDauer", () => {
  assert.equal(fmtDauer(45), "45 Min.");
  assert.equal(fmtDauer(60), "1 Std.");
  assert.equal(fmtDauer(90), "1 Std. 30 Min.");
  assert.equal(fmtDauer(null), "");
});

test("Gesamtdauer: angegeben, sonst Arbeits- plus Kochzeit", () => {
  assert.equal(gesamtDauer({ zeiten: { gesamt: 60, arbeit: 15, koch: 30 } }), 60);
  assert.equal(gesamtDauer({ zeiten: { arbeit: 15, koch: 30 } }), 45);
  assert.equal(gesamtDauer({ zeiten: { koch: 30 } }), 30);
  assert.equal(gesamtDauer({}), null);
});

test("Alte Rezepte bekommen leere Zeiten, Formulartext wird zu Minuten", () => {
  assert.deepEqual(normalisiereRezept({ titel: "Alt" }).zeiten, { gesamt: null, koch: null, arbeit: null });
  assert.deepEqual(normalisiereZeiten({ gesamt: "", koch: "1 Std.", arbeit: "15" }), { gesamt: null, koch: 60, arbeit: 15 });
});

test("Backup nimmt die Zeiten mit", () => {
  const r = normalisiereRezept({ id: "a", titel: "A", zeiten: { gesamt: 50, koch: 35, arbeit: 15 } });
  const datei = JSON.parse(JSON.stringify({ app: "rezeptkiste", typ: "backup", version: SCHEMA_VERSION, rezepte: [r] }));
  const e = backupZusammenfuehren(migriereDaten({}).daten, leseBackup(datei));
  assert.deepEqual(e.rezepte[0].zeiten, { gesamt: 50, koch: 35, arbeit: 15 });
});

test("KI- und Datei-Import übernehmen Zeiten", () => {
  assert.deepEqual(normalisiereImport({ titel: "X", zeiten: { arbeit: 10, koch: "20", gesamt: null } }).zeiten,
    { gesamt: null, koch: 20, arbeit: 10 });
});

test("XML: <zubereitungszeit> aus älteren Dateien gilt weiter als Gesamtdauer", async () => {
  const xml = await readFile(new URL("../beispiel-rezept.xml", import.meta.url), "utf8");
  assert.equal(lies(xml).zeiten.gesamt, 20);
  const alt = lies("<rezept><titel>T</titel><zubereitungszeit>20 Minuten</zubereitungszeit><zutaten><zutat>Ei</zutat></zutaten></rezept>");
  assert.deepEqual(alt.zeiten, { gesamt: 20, koch: null, arbeit: null });
});

test("XML: neue Felder gesamtzeit, kochzeit, arbeitszeit", () => {
  const r = lies(`<rezept><titel>T</titel>
    <gesamtzeit>1 Std. 10 Min.</gesamtzeit><arbeitszeit>20</arbeitszeit><kochzeit>50 Minuten</kochzeit>
    <zutaten><zutat>Ei</zutat></zutaten></rezept>`);
  assert.deepEqual(r.zeiten, { gesamt: 70, koch: 50, arbeit: 20 });
});

test("XML: gesamtzeit hat Vorrang vor zubereitungszeit, englische Tags gehen auch", () => {
  const r = lies("<rezept><titel>T</titel><gesamtzeit>40</gesamtzeit><zubereitungszeit>20</zubereitungszeit><zutat>Ei</zutat></rezept>");
  assert.equal(r.zeiten.gesamt, 40);
  const en = lies("<recipe><title>T</title><prepTime>PT10M</prepTime><cookTime>PT25M</cookTime><ingredient>Egg</ingredient></recipe>");
  assert.deepEqual(en.zeiten, { gesamt: null, koch: 25, arbeit: 10 });
});

test("Sortierung „Schnellste zuerst“, Rezepte ohne Zeit am Ende", () => {
  const R = [
    { id: "a", titel: "Ohne" },
    { id: "b", titel: "Lang", zeiten: { gesamt: 90 } },
    { id: "c", titel: "Kurz", zeiten: { arbeit: 5, koch: 10 } },
  ];
  assert.deepEqual(sortiereRezepte(R, "dauer").map((r) => r.id), ["c", "b", "a"]);
});
