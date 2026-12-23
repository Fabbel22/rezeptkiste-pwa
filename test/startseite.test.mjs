// Startseite: Zufallsauswahl („Was koche ich heute?“), Verlauf, Begrüßung, Schnellzugriff Einkauf.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  zufallsRezepte, haeufigeTags, zuletztMerken, begruessung, offeneEinkaufslisten, neueEinkaufsliste,
} from "../src/logik.mjs";

const R = (id, tags = {}) => ({ id, titel: id, kategorien: [], kategorieTags: [], zutatenTags: [], ...tags });
const rezepte = [
  R("a", { kategorieTags: ["vegetarisch", "schnell"] }),
  R("b", { kategorieTags: ["vegetarisch"], zutatenTags: ["Nudeln"] }),
  R("c", { kategorien: ["Lieblinge"], zutatenTags: ["Nudeln"] }),
  R("d", { kategorieTags: ["schnell"] }),
];
// Deterministischer Zufall für reproduzierbare Tests
const folge = (...werte) => { let i = 0; return () => werte[i++ % werte.length]; };

test("zufallsRezepte: liefert die gewünschte Anzahl ohne Doppelte", () => {
  for (let n = 0; n < 50; n++) {
    const aus = zufallsRezepte(rezepte, { anzahl: 3 });
    assert.equal(aus.length, 3);
    assert.equal(new Set(aus.map((r) => r.id)).size, 3);
  }
});

test("zufallsRezepte: mehr gewünscht als vorhanden ergibt alle, leere Liste ergibt nichts", () => {
  assert.equal(zufallsRezepte(rezepte, { anzahl: 10 }).length, 4);
  assert.deepEqual(zufallsRezepte([], { anzahl: 3 }), []);
  assert.deepEqual(zufallsRezepte(undefined), []);
});

test("zufallsRezepte: filtert nach allen gewählten Schlagwörtern", () => {
  const ids = (o) => zufallsRezepte(rezepte, { anzahl: 10, ...o }).map((r) => r.id).sort();
  assert.deepEqual(ids({ tags: ["vegetarisch"] }), ["a", "b"]);
  assert.deepEqual(ids({ tags: ["vegetarisch", "schnell"] }), ["a"]);
  assert.deepEqual(ids({ tags: ["Nudeln"] }), ["b", "c"]);
  assert.deepEqual(ids({ tags: ["Lieblinge"] }), ["c"]);
  assert.deepEqual(ids({ tags: ["gibt es nicht"] }), []);
});

test("zufallsRezepte: neu würfeln zeigt etwas anderes, solange es geht", () => {
  for (let n = 0; n < 50; n++) {
    const [r] = zufallsRezepte(rezepte, { ausser: ["a"] });
    assert.notEqual(r.id, "a");
  }
  // Nur ein passendes Rezept: dann eben dasselbe noch einmal statt gar nichts
  assert.deepEqual(zufallsRezepte(rezepte, { tags: ["Lieblinge"], ausser: ["c"] }).map((r) => r.id), ["c"]);
  // Bei drei Wünschen und nur einem frischen Rezept wird mit bereits gezeigten aufgefüllt
  const aus = zufallsRezepte(rezepte, { anzahl: 3, ausser: ["a", "b", "c"] });
  assert.equal(aus[0].id, "d");
  assert.equal(aus.length, 3);
});

test("zufallsRezepte: jedes Rezept kann drankommen (gleichverteilt gezogen)", () => {
  assert.equal(zufallsRezepte(rezepte, { zufall: folge(0) })[0].id, "a");
  assert.equal(zufallsRezepte(rezepte, { zufall: folge(0.99) })[0].id, "d");
  const gezaehlt = {};
  for (let n = 0; n < 4000; n++) {
    const id = zufallsRezepte(rezepte)[0].id;
    gezaehlt[id] = (gezaehlt[id] || 0) + 1;
  }
  for (const id of ["a", "b", "c", "d"]) assert.ok(gezaehlt[id] > 800, id + ": " + gezaehlt[id]);
});

test("haeufigeTags: nach Häufigkeit, bei Gleichstand alphabetisch, begrenzt", () => {
  assert.deepEqual(haeufigeTags(rezepte), ["Nudeln", "schnell", "vegetarisch", "Lieblinge"]);
  assert.deepEqual(haeufigeTags(rezepte, 2), ["Nudeln", "schnell"]);
  assert.deepEqual(haeufigeTags([]), []);
});

test("zuletztMerken: neuestes vorne, keine Doppelten, begrenzt", () => {
  assert.deepEqual(zuletztMerken([], "a"), ["a"]);
  assert.deepEqual(zuletztMerken(["a", "b", "c"], "c"), ["c", "a", "b"]);
  assert.deepEqual(zuletztMerken(["a", "b", "c"], "d", 3), ["d", "a", "b"]);
  assert.deepEqual(zuletztMerken(null, "a"), ["a"]);
  assert.deepEqual(zuletztMerken(["a"], null), ["a"]);
});

test("begruessung: passt zur Tageszeit", () => {
  assert.equal(begruessung(7).gruss, "Guten Morgen");
  assert.equal(begruessung(12).gruss, "Mahlzeit");
  assert.equal(begruessung(16).gruss, "Hallo");
  assert.equal(begruessung(19).gruss, "Guten Abend");
  assert.equal(begruessung(2).gruss, "Noch wach?");
  for (let h = 0; h < 24; h++) assert.ok(begruessung(h).frage, String(h));
});

test("offeneEinkaufslisten: alle aktiven Listen mit offenen Artikeln, zuletzt geänderte zuerst", () => {
  const alt = neueEinkaufsliste("Alt", { geaendert: 1, artikel: [{ name: "Milch", checked: false }] });
  const neu = neueEinkaufsliste("Neu", { geaendert: 5, artikel: [{ name: "Brot", checked: false }] });
  const fertig = neueEinkaufsliste("Fertig", { geaendert: 9, artikel: [{ name: "Eier", checked: true }] });
  assert.deepEqual(offeneEinkaufslisten({ listen: [alt, neu, fertig] }).map((l) => l.name), ["Neu", "Alt"]);
  assert.deepEqual(offeneEinkaufslisten({ listen: [fertig] }), []);
  assert.deepEqual(offeneEinkaufslisten({ listen: [] }), []);
  assert.deepEqual(offeneEinkaufslisten(null), []);
});
