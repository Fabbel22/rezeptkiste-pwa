import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import {
  zutatenImSchritt, zutatKennwoerter, zutatenJeSchritt, schritteMitZutaten, parseXmlLokal, normalisiereRezept, normalisiereImport,
} from "../src/logik.mjs";

const z = (name) => ({ id: name, menge: 1, einheit: "", name });
const ZUTATEN = [
  z("Hähnchenbrustfilet, in Streifen"), z("Olivenöl"), z("Knoblauchzehen, gepresst"), z("Zwiebel, gewürfelt"),
  z("Skyr natur"), z("Reibekäse light"), z("Passierte Tomaten"), z("Gemüsebrühe"), z("Mie-Nudeln (Asia-Regal)"),
  z("Salz"), z("Pfeffer"), z("rote Paprika, in Streifen"),
];
const namen = (text) => zutatenImSchritt(text, ZUTATEN).map((x) => x.name.split(/[,(]/)[0].trim());

test("Kennwörter ohne Füllwörter und Zusätze", () => {
  assert.deepEqual(zutatKennwoerter("Skyr natur"), ["skyr"]);
  assert.deepEqual(zutatKennwoerter("rote Paprika, in Streifen"), ["paprika"]);
  assert.deepEqual(zutatKennwoerter("Mie-Nudeln (Asia-Regal)"), ["nudeln"]);
  assert.deepEqual(zutatKennwoerter("Gyros-Gewürz"), ["gewürz"]);
});

test("Zusammengesetzte Wörter und Mehrzahl werden erkannt", () => {
  assert.deepEqual(namen("Öl erhitzen und das Hähnchen anbraten."), ["Hähnchenbrustfilet", "Olivenöl"]);
  assert.deepEqual(namen("Zwiebeln und Knoblauch anschwitzen."), ["Knoblauchzehen", "Zwiebel"]);
  assert.deepEqual(namen("Mit Käse bestreuen und die Brühe angießen."), ["Reibekäse light", "Gemüsebrühe"]);
  assert.deepEqual(namen("Die Nudeln garen."), ["Mie-Nudeln"]);
});

test("Reihenfolge wie im Rezept, nicht wie im Text", () => {
  assert.deepEqual(namen("Mit Salz, Pfeffer und Skyr verrühren."), ["Skyr natur", "Salz", "Pfeffer"]);
});

test("Schritte ohne Zutaten und leere Eingaben", () => {
  assert.deepEqual(namen("Den Ofen auf 180 °C vorheizen."), []);
  assert.deepEqual(zutatenImSchritt("", ZUTATEN), []);
  assert.deepEqual(zutatenImSchritt("Hähnchen braten", null), []);
});

test("Kurze Wortteile lösen keine Treffer aus", () => {
  // „Rest“, „Pfanne“, „Teller“ dürfen nicht zu Zutaten passen
  assert.deepEqual(namen("Den Rest in der Pfanne auf dem Teller anrichten."), []);
});

test("Wortstamm und kurze Hauptwörter", () => {
  const liste = [z("Putenbrust, in Streifen"), z("Kartoffeln (festkochend)"), z("Gyros-Gewürz")];
  const n = (t) => zutatenImSchritt(t, liste).map((x) => x.name.split(/[,(]/)[0].trim());
  assert.deepEqual(n("Pute anbraten."), ["Putenbrust"]);
  assert.deepEqual(n("Kartoffelspalten im Ofen backen."), ["Kartoffeln"]);
  assert.deepEqual(n("Gyros mit Salat anrichten."), []);
});

test("Genauer Treffer schlägt zusammengesetztes Wort, fertige Sauce ist keine Zutat", () => {
  const n = (t, namen_) => zutatenImSchritt(t, namen_.map(z)).map((x) => x.name);
  assert.deepEqual(n("Eier mit Zucker schlagen.", ["Ei", "Zucker", "Vanillezucker"]), ["Ei", "Zucker"]);
  assert.deepEqual(n("Alles in die Cheddar-Sauce geben.", ["Cheddar", "Sojasauce"]), []);
  assert.deepEqual(n("Gemüse braten.", ["Gemüsebrühe", "Öl zum Braten"]), []);
  assert.deepEqual(n("Mit Pfeffer und Muskat würzen.", ["Salz, Pfeffer & Muskatnuss"]), ["Salz, Pfeffer & Muskatnuss"]);
  assert.deepEqual(n("Äpfel schälen, Lauch putzen.", ["Apfel", "Knoblauch"]), ["Apfel"]);
});

/* ---------- Zuordnung aus dem Import ---------- */
const { DOMParser } = new JSDOM("").window;
const lies = (xml) => parseXmlLokal(xml, DOMParser);
const zeige = (r) => zutatenJeSchritt(r).map((l) => l.map((x) =>
  [x.menge, x.einheit, x.name].filter((t) => t !== null && t !== "").join(" ") + (x.gesamt ? " (gesamt)" : "")));

const KUCHEN = `<rezept><titel>Kuchen</titel><portionen>4</portionen>
  <zutaten><zutat menge="300" einheit="g">Zucker</zutat><zutat menge="2">Eier</zutat><zutat menge="50" einheit="g">Butter</zutat></zutaten>
  <zubereitung>
    <schritt nr="1" titel="Teig">Alles <b>gut</b> verrühren.
      <zutat menge="200" einheit="g">Zucker</zutat><zutat menge="2">Eier</zutat></schritt>
    <schritt nr="2" titel="Guss">Glasur kochen.
      <zutaten><zutat menge="100" einheit="g">zucker</zutat><zutat menge="3" einheit="EL">Kochwasser</zutat></zutaten></schritt>
    <schritt nr="3">Mit Butter bestreichen.</schritt>
  </zubereitung></rezept>`;

test("XML: Zutaten im Schritt werden zugeordnet und landen nicht in Text oder Gesamtliste", () => {
  const r = lies(KUCHEN);
  assert.deepEqual(r.zutaten.map((x) => x.name), ["Zucker", "Eier", "Butter"]);
  assert.deepEqual(r.schritte, ["Teig: Alles gut verrühren.", "Guss: Glasur kochen.", "Mit Butter bestreichen."]);
  assert.deepEqual(zeige(r), [["200 g Zucker", "2 Eier"], ["100 g Zucker", "3 EL Kochwasser"], ["50 g Butter"]]);
});

test("Zuordnung übersteht Speichern, Laden und eine geänderte Zutatenliste", () => {
  const r = normalisiereRezept(JSON.parse(JSON.stringify(normalisiereRezept(lies(KUCHEN)))));
  assert.deepEqual(zeige(r), [["200 g Zucker", "2 Eier"], ["100 g Zucker", "3 EL Kochwasser"], ["50 g Butter"]]);
  r.zutaten[1].menge = 3;                                   // ganze Menge folgt der Zutatenliste
  r.zutaten = r.zutaten.filter((x) => x.name !== "Zucker"); // gelöschte Zutat verschwindet
  assert.deepEqual(zeige(normalisiereRezept(r)), [["3 Eier"], ["3 EL Kochwasser"], ["50 g Butter"]]);
});

test("Leere Schritte fallen weg, ohne die Zuordnung zu verschieben", () => {
  const r = normalisiereRezept(lies(KUCHEN));
  const e = schritteMitZutaten(["", ...r.schritte], [null, ...r.schrittZutaten], r.zutaten, { ohneLeere: true });
  assert.deepEqual(e, { schritte: r.schritte, schrittZutaten: r.schrittZutaten });
});

test("XML mit Zutaten nur in den Schritten: Gesamtliste wird zusammengerechnet", () => {
  const r = lies(`<rezept><titel>X</titel>
    <schritt>Rühren.<zutat menge="200" einheit="g">Mehl</zutat></schritt>
    <schritt>Bestäuben.<zutat menge="50" einheit="g">Mehl</zutat></schritt></rezept>`);
  assert.deepEqual(r.zutaten.map((x) => [x.menge, x.einheit, x.name]), [["250", "g", "Mehl"]]);
  assert.deepEqual(zeige(r), [["200 g Mehl"], ["50 g Mehl"]]);
});

test("KI-Import: Schritte als Objekte mit Zutaten, reine Texte gehen weiter", () => {
  const r = normalisiereImport({ titel: "X", zutaten: [{ menge: 100, einheit: "g", name: "Mehl" }, { menge: 1, einheit: "", name: "Ei" }],
    schritte: [{ text: "Abwiegen.", zutaten: [{ menge: 100, einheit: "g", name: "Mehl" }] }, { text: "Ei zugeben.", zutaten: [] }, "Backen."] });
  assert.deepEqual(r.schritte, ["Abwiegen.", "Ei zugeben.", "Backen."]);
  assert.deepEqual(zeige(r), [["100 g Mehl"], ["1 Ei"], []]);
});

test("Ohne Zuordnung: Erkennung aus dem Text, mehrfach genannte Zutat zeigt die Gesamtmenge, Notizen zählen nicht", () => {
  const r = normalisiereRezept({ titel: "Alt", zutaten: [{ id: "a", menge: 50, einheit: "g", name: "Butter" }, { id: "b", menge: 1, einheit: "l", name: "Milch" }],
    schritte: ["Butter schmelzen.", "Milch und restliche Butter zugeben.", "Notiz: Schmeckt auch ohne Butter."] });
  assert.deepEqual(r.schrittZutaten, []);
  assert.deepEqual(zeige(r), [["50 g Butter (gesamt)"], ["50 g Butter (gesamt)", "1 l Milch"], []]);
});

test("Beispieldatei: jede Zutat steht einmal, beim Schritt aus dem Import", async () => {
  const r = lies(await readFile(new URL("../beispiel-rezept.xml", import.meta.url), "utf8"));
  assert.equal(r.zutaten.length, 9);
  assert.deepEqual(zeige(r).map((l) => l.length), [1, 3, 1, 4, 0, 0]);
  assert.deepEqual(zeige(r)[0], ["500 g Gnocchi"]);
});
