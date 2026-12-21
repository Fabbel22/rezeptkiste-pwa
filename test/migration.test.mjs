// Datenmigration beim App-Start: Rohdaten aus localStorage -> aktuelles Schema.
// Hier darf nie ein Rezept verloren gehen und der Start darf nie abbrechen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { migriereDaten, normalisiereRezept, parseNum } from "../src/logik.mjs";

const roh = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, JSON.stringify(v)]));

test("Leerer Speicher (Erststart) ergibt leere Daten", () => {
  const { daten, unlesbar } = migriereDaten({ rezepte: null, kategorien: null, einkauf: null });
  assert.deepEqual(daten, { rezepte: [], kategorien: [], einkauf: { artikel: [] } });
  assert.deepEqual(unlesbar, []);
});

test("Rezept aus Schema 1 (Mengen als Text, ohne Tags/Backform) wird angehoben", () => {
  const alt = {
    id: "r1", titel: "Omas Kuchen", portionen: "12", erstellt: 1700000000000,
    zutaten: [{ menge: "250", einheit: "g", name: "Mehl" }, { menge: "1,5", einheit: "TL", name: "Backpulver" }, { menge: "", name: "Prise Salz" }],
    schritte: ["Rühren", "Backen"],
  };
  const { daten } = migriereDaten(roh({ rezepte: [alt] }));
  const r = daten.rezepte[0];
  assert.equal(r.id, "r1");
  assert.equal(r.titel, "Omas Kuchen");
  assert.equal(r.portionen, 12);
  assert.equal(r.erstellt, 1700000000000);
  assert.deepEqual(r.zutaten.map((z) => z.menge), [250, 1.5, null]);
  assert.ok(r.zutaten.every((z) => typeof z.id === "string" && z.id), "Zutaten bekommen IDs");
  assert.deepEqual(r.schritte, ["Rühren", "Backen"]);
  assert.deepEqual(r.zutatenTags, []);
  assert.deepEqual(r.kategorien, []);
  assert.deepEqual(r.backform, { typ: "", mass: "" });
  assert.equal(r.naehrwerte, null);
  assert.equal(r.bewertung, 0);
});

test("Aktuelles Schema bleibt unverändert (Migration ist idempotent)", () => {
  const { daten: einmal } = migriereDaten(roh({ rezepte: [{ id: "a", titel: "A", zutaten: [{ menge: "2", name: "Ei" }] }] }));
  const { daten: zweimal } = migriereDaten(roh({ rezepte: einmal.rezepte }));
  assert.deepEqual(zweimal.rezepte, einmal.rezepte);
});

test("Unbekannte Felder aus neueren Versionen bleiben erhalten", () => {
  const { daten } = migriereDaten(roh({ rezepte: [{ id: "a", titel: "A", quelleUrl: "https://x", zutaten: [] }] }));
  assert.equal(daten.rezepte[0].quelleUrl, "https://x");
});

test("Kaputte Einträge in einem Rezept lassen den Start nicht abbrechen", () => {
  const { daten } = migriereDaten(roh({
    rezepte: [
      { id: "a", titel: "Gut", zutaten: [null, "Mehl", { name: "Zucker", menge: 100 }], schritte: [null, "Rühren", 3] },
      null,
      "Müll",
      { id: "b", titel: 42, zutaten: "keine Liste", backform: [], naehrwerte: "viel" },
    ],
  }));
  assert.equal(daten.rezepte.length, 4, "kein Eintrag geht verloren");
  assert.deepEqual(daten.rezepte[0].zutaten.map((z) => z.name), ["Zucker"]);
  assert.deepEqual(daten.rezepte[0].schritte, ["Rühren", "3"]);
  assert.equal(daten.rezepte[3].titel, "42");
  assert.deepEqual(daten.rezepte[3].zutaten, []);
  assert.deepEqual(daten.rezepte[3].backform, { typ: "", mass: "" });
  assert.equal(daten.rezepte[3].naehrwerte, null);
});

test("Rezepte ohne ID bekommen eine eindeutige ID", () => {
  const { daten } = migriereDaten(roh({ rezepte: [{ titel: "A" }, { titel: "B" }] }));
  const [a, b] = daten.rezepte;
  assert.ok(a.id && b.id);
  assert.notEqual(a.id, b.id);
});

test("Unlesbares JSON wird gemeldet, damit der Rohtext gesichert werden kann", () => {
  const { daten, unlesbar } = migriereDaten({
    rezepte: '[{"id":"a","titel":"abgeschnitten',
    kategorien: JSON.stringify(["Kuchen"]),
    einkauf: "{kaputt",
  });
  assert.deepEqual(unlesbar, ["rezepte", "einkauf"]);
  assert.deepEqual(daten.rezepte, []);
  assert.deepEqual(daten.kategorien, ["Kuchen"]);
  assert.deepEqual(daten.einkauf, { artikel: [] });
});

test("Falsche Typen für Kategorien und Einkauf werden aufgefangen", () => {
  const { daten } = migriereDaten(roh({
    rezepte: { kein: "array" },
    kategorien: ["Kuchen", "Kuchen", null, 7],
    einkauf: { artikel: [{ key: "a", name: "Milch" }, null, { key: "b" }], sync: { listeId: "x", version: 3, ausstehend: [] } },
  }));
  assert.deepEqual(daten.rezepte, []);
  assert.deepEqual(daten.kategorien, ["Kuchen", "7"]);
  assert.deepEqual(daten.einkauf.artikel, [{ key: "a", name: "Milch" }]);
  assert.deepEqual(daten.einkauf.sync, { listeId: "x", version: 3, ausstehend: [] }, "Sync-Status bleibt erhalten");
});

test("normalisiereRezept verträgt null und Nicht-Objekte", () => {
  for (const x of [null, undefined, 5, "x", []]) {
    const r = normalisiereRezept(x);
    assert.ok(r.id);
    assert.deepEqual(r.zutaten, []);
  }
});

test("parseNum liest deutsche Kommazahlen, Brüche und Bereiche", () => {
  assert.equal(parseNum("1,5"), 1.5);
  assert.equal(parseNum("1.5"), 1.5);
  assert.equal(parseNum(2), 2);
  assert.equal(parseNum("1/2"), 0.5);
  assert.equal(parseNum("1 1/2"), 1.5);
  assert.equal(parseNum("½"), 0.5);
  assert.equal(parseNum("1½"), 1.5);
  assert.equal(parseNum("¾ l"), 0.75);
  assert.equal(parseNum("2-3"), 2);
  assert.equal(parseNum("250 g"), 250);
  assert.equal(parseNum(""), null);
  assert.equal(parseNum(null), null);
  assert.equal(parseNum("etwas"), null);
  assert.equal(parseNum("1/0"), 1);
  assert.equal(parseNum(NaN), null);
});
