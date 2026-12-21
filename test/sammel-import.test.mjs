// Sammel-Import: mehrere Rezepte in einer XML-Datei und Duplikat-Erkennung
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { parseXmlRezepte, parseXmlLokal, importUebersicht, titelSchluessel } from "../src/logik.mjs";

const { DOMParser } = new JSDOM("").window;
const alle = (xml) => parseXmlRezepte(xml, DOMParser);

test("Liste mit mehreren <rezept> liefert jedes Rezept einzeln", () => {
  const rs = alle(`<?xml version="1.0"?><rezepte>
    <rezept><titel>Suppe</titel><portionen>4</portionen>
      <zutaten><zutat menge="1" einheit="l">Brühe</zutat></zutaten>
      <zubereitung><schritt nr="1">Aufkochen</schritt></zubereitung>
      <notizen>Heiß servieren</notizen></rezept>
    <rezept><titel>Salat</titel>
      <zutaten><zutat menge="1" einheit="Kopf">Salat</zutat><zutat>Essig</zutat></zutaten>
      <zubereitung><schritt nr="1">Waschen</schritt></zubereitung></rezept>
  </rezepte>`);
  assert.equal(rs.length, 2);
  assert.equal(rs[0].titel, "Suppe");
  assert.equal(rs[0].portionen, 4);
  assert.deepEqual(rs[0].zutaten.map((z) => z.name), ["Brühe"]);
  assert.deepEqual(rs[0].schritte, ["Aufkochen", "Notiz: Heiß servieren"]);
  // Nichts aus dem ersten Rezept rutscht ins zweite
  assert.equal(rs[1].titel, "Salat");
  assert.deepEqual(rs[1].zutaten.map((z) => z.name), ["Salat", "Essig"]);
  assert.deepEqual(rs[1].schritte, ["Waschen"]);
  assert.equal(rs[1].portionen, 4); // Standard, weil keine Angabe
  assert.notEqual(rs[0].id, rs[1].id);
});

test("Englische Liste (<recipes>/<recipe>) mit Schlagwörtern je Rezept", () => {
  const rs = alle(`<cookbook><title>Mein Buch</title><recipes>
    <recipe><title>Pancakes</title><ingredient><amount>2</amount><unit>pcs</unit><name>Eggs</name></ingredient>
      <categories><category>breakfast</category></categories></recipe>
    <recipe><title>Toast</title><ingredient><name>Bread</name></ingredient></recipe>
  </recipes></cookbook>`);
  assert.deepEqual(rs.map((r) => r.titel), ["Pancakes", "Toast"]);
  assert.deepEqual(rs[0].kategorieTags, ["breakfast"]);
  assert.deepEqual(rs[1].kategorieTags, []);
});

test("Einzelnes Rezept bleibt ein Eintrag, parseXmlLokal liefert das erste", async () => {
  const xml = await readFile(new URL("../beispiel-rezept.xml", import.meta.url), "utf8");
  const rs = alle(xml);
  assert.equal(rs.length, 1);
  assert.equal(rs[0].zutaten.length, 9);
  const liste = `<rezepte><rezept><titel>A</titel><zutaten><zutat>x</zutat></zutaten></rezept>
    <rezept><titel>B</titel><zutaten><zutat>y</zutat></zutaten></rezept></rezepte>`;
  assert.equal(parseXmlLokal(liste, DOMParser).titel, "A");
});

test("Leere Rezepte in der Liste werden übersprungen, kaputtes XML ergibt []", () => {
  const rs = alle(`<rezepte><rezept></rezept><rezept><titel>Brot</titel></rezept></rezepte>`);
  assert.deepEqual(rs.map((r) => r.titel), ["Brot"]);
  assert.deepEqual(alle("<rezepte><rezept>"), []);
  assert.deepEqual(alle(""), []);
});

test("titelSchluessel ignoriert Groß/Klein, Leer- und Satzzeichen", () => {
  assert.equal(titelSchluessel("  Cheddar-Gnocchi (Mac & Cheese)  "), titelSchluessel("cheddar gnocchi mac cheese"));
  assert.notEqual(titelSchluessel("Suppe"), titelSchluessel("Suppen"));
  assert.equal(titelSchluessel(undefined), "");
});

test("importUebersicht erkennt Duplikate im Bestand und in der Auswahl", () => {
  const z = [{ name: "Mehl" }];
  const bestand = [{ titel: "Pfannkuchen", zutaten: z }];
  const ue = importUebersicht([
    { titel: "Suppe", zutaten: z },
    { titel: "pfannkuchen ", zutaten: z },
    { titel: "SUPPE", zutaten: z },
    { titel: "", zutaten: z },
    { titel: "Leer", zutaten: [{ name: "  " }] },
  ], bestand);
  assert.deepEqual(ue.map((e) => e.status), ["neu", "vorhanden", "doppelt", "unvollstaendig", "unvollstaendig"]);
  assert.deepEqual(ue.map((e) => e.ausgewaehlt), [true, false, false, false, false]);
  assert.equal(ue[0].rezept.titel, "Suppe");
  assert.deepEqual(importUebersicht(null, null), []);
});
