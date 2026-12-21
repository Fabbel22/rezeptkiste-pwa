import { test } from "node:test";
import assert from "node:assert/strict";
import { zutatenImSchritt, zutatKennwoerter } from "../src/logik.mjs";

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
