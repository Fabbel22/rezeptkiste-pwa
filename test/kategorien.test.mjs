// Kategorien der Einkaufsliste: eigene Wortliste (offline) und Auswertung von Open Food Facts.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  KATEGORIEN, kategorieRaten, kategorieVon, nachKategorien, kategorieAusOpenFoodFacts, opsAnwenden, emojiVon,
} from "../src/logik.mjs";

test("Wortliste: typische Einträge landen in der richtigen Kategorie", () => {
  const faelle = {
    obst: ["Äpfel", "Bananen", "Zitronen", "Preiselbeeren", "Avocado"],
    gemuese: ["Tomaten", "Cherrytomaten", "Zwiebel", "Paprika rot", "Bio-Möhren", "Knoblauchzehen", "Eisbergsalat", "Basilikum"],
    brot: ["Toastbrot", "Brötchen", "Laugenbrezel"],
    milch: ["Milch", "H-Milch", "Eier", "Feta", "Frischkäse", "Schmand", "Butter"],
    fleisch: ["Hackfleisch (Rind)", "Putenbrust", "Lachs", "Salami"],
    tk: ["Rahmspinat TK", "TK-Erbsen", "Iglo Fischstäbchen", "Vanilleeis", "tiefgekühlte Himbeeren"],
    vorrat: ["Tomatenmark", "passierte Tomaten", "Kokosmilch", "rote Linsen", "Mehl", "Reis", "Erdbeermarmelade", "Nudeln"],
    wuerzen: ["Paprikapulver", "Sonnenblumenöl", "Tomatensoße", "Senf"],
    suesses: ["Gummibärchen", "Schokolade", "Chips"],
    getraenke: ["Apfelsaft", "Mineralwasser", "Kaffee"],
    drogerie: ["Spülmittel", "Zahnpasta", "Klopapier", "Müllbeutel"],
  };
  for (const [kat, namen] of Object.entries(faelle)) {
    for (const n of namen) assert.equal(kategorieRaten(n), kat, n);
  }
});

test("Wortliste: Unbekanntes und Teilwörter ergeben keine Kategorie", () => {
  for (const n of ["Duplo", "Brei", "", null, "xyz"]) assert.equal(kategorieRaten(n), null, String(n));
});

test("kategorieVon: eigene Wahl vor Wortliste vor Nachschlagen, sonst Sonstiges", () => {
  const off = (name) => (name === "Duplo" ? "suesses" : null);
  assert.equal(kategorieVon({ name: "Tomaten", kategorie: "vorrat" }, off), "vorrat");
  assert.equal(kategorieVon({ name: "Tomaten", kategorie: "quatsch" }, off), "gemuese");
  assert.equal(kategorieVon({ name: "Tomaten" }), "gemuese");
  assert.equal(kategorieVon({ name: "Duplo" }, off), "suesses");
  assert.equal(kategorieVon({ name: "Duplo" }), "sonstiges");
});

test("nachKategorien: Gruppen in Laden-Reihenfolge, leere Gruppen fallen weg", () => {
  const g = nachKategorien([{ name: "Spülmittel" }, { name: "Milch" }, { name: "Äpfel" }, { name: "Joghurt" }, { name: "Dingsbums" }]);
  assert.deepEqual(g.map((x) => [x.id, x.artikel.map((a) => a.name)]), [
    ["obst", ["Äpfel"]], ["milch", ["Milch", "Joghurt"]], ["drogerie", ["Spülmittel"]], ["sonstiges", ["Dingsbums"]],
  ]);
  assert.equal(KATEGORIEN.at(-1).id, "sonstiges");
});

test("Open Food Facts: häufigste Kategorie der Treffer gewinnt, Tiefkühl vor Fisch", () => {
  const hit = (...c) => ({ categories: c });
  assert.equal(kategorieAusOpenFoodFacts({ hits: [
    hit("en:snacks", "en:sweet-snacks", "en:confectioneries"), hit("en:snacks", "en:sweet-snacks"), {}, hit("de:a"),
  ] }), "suesses");
  assert.equal(kategorieAusOpenFoodFacts({ hits: [hit("en:seafood", "en:fishes", "en:frozen-foods")] }), "tk");
  assert.equal(kategorieAusOpenFoodFacts({ hits: [hit("en:beverages", "en:plant-based-foods"), hit("en:dairies")] }), "getraenke");
  // altes Format (world.openfoodfacts.org)
  assert.equal(kategorieAusOpenFoodFacts({ products: [{ categories_tags: ["en:breads"] }] }), "brot");
});

test("Open Food Facts: ohne klare Mehrheit oder Treffer keine Kategorie", () => {
  const hit = (c) => ({ categories: [c] });
  assert.equal(kategorieAusOpenFoodFacts({ hits: [] }), null);
  assert.equal(kategorieAusOpenFoodFacts(null), null);
  assert.equal(kategorieAusOpenFoodFacts({ hits: [hit("en:breads"), hit("en:cheeses"), hit("en:meats")] }), null);
});

test("Eine gewählte Kategorie wird per Ändern-Operation gesetzt und wieder auf automatisch gestellt", () => {
  let l = [{ key: "a", name: "Duplo", checked: false }];
  l = opsAnwenden(l, [{ typ: "aendern", key: "a", felder: { kategorie: "suesses" } }]);
  assert.equal(kategorieVon(l[0]), "suesses");
  l = opsAnwenden(l, [{ typ: "aendern", key: "a", felder: { kategorie: "" } }]);
  assert.equal(kategorieVon(l[0]), "sonstiges");
});

test("Icons: Emoji zum Wort, sonst das Emoji der Kategorie", () => {
  const e = (name, kategorie) => emojiVon({ name, kategorie });
  assert.equal(e("Äpfel"), "🍎");
  assert.equal(e("Bio-Möhren"), "🥕");
  assert.equal(e("Tomatenmark"), "🍅");
  assert.equal(e("Kokosmilch"), "🥥", "längerer Treffer gewinnt vor „milch“");
  assert.equal(e("Paprikapulver"), "🧂");
  assert.equal(e("Eier"), "🥚");
  assert.equal(e("Iglo Fischstäbchen"), "🐟");
  assert.equal(e("Klopapier"), "🧻");
  // ohne eigenes Emoji: Kategorie-Emoji
  assert.equal(e("Grünkohl TK"), "🥬");
  assert.equal(e("Rosenkohl"), "🥬");
  assert.equal(e("Speisestärke"), "🥫");
  assert.equal(e("Duplo", "suesses"), "🍫");
  assert.equal(emojiVon({ name: "Duplo" }, () => "suesses"), "🍫");
  assert.equal(e("Dingsbums"), "🛒");
  assert.equal(e(""), "🛒");
});
