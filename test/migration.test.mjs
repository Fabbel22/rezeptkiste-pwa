// Datenmigration beim App-Start: Rohdaten aus localStorage -> aktuelles Schema.
// Hier darf nie ein Rezept verloren gehen und der Start darf nie abbrechen.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  migriereDaten, normalisiereRezept, parseNum, ALTE_LISTE_ID, neueEinkaufsliste, listeAktualisieren,
  offeneArtikel, parseArtikelEingabe,
} from "../src/logik.mjs";

const roh = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, JSON.stringify(v)]));

test("Leerer Speicher (Erststart) ergibt leere Daten", () => {
  const { daten, unlesbar } = migriereDaten({ rezepte: null, kategorien: null, einkauf: null });
  assert.deepEqual(daten, { rezepte: [], kategorien: [], einkauf: { listen: [] } });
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
  assert.deepEqual(daten.einkauf, { listen: [] });
});

test("Falsche Typen für Kategorien und Einkauf werden aufgefangen", () => {
  const { daten } = migriereDaten(roh({
    rezepte: { kein: "array" },
    kategorien: ["Kuchen", "Kuchen", null, 7],
    einkauf: { artikel: [{ key: "a", name: "Milch" }, null, { key: "b" }], sync: { listeId: "x", version: 3, ausstehend: [] } },
  }));
  assert.deepEqual(daten.rezepte, []);
  assert.deepEqual(daten.kategorien, ["Kuchen", "7"]);
  assert.equal(daten.einkauf.listen.length, 1);
  assert.deepEqual(daten.einkauf.listen[0].artikel, [{ key: "a", name: "Milch" }]);
  assert.deepEqual(daten.einkauf.listen[0].sync, { listeId: "x", version: 3, ausstehend: [] }, "Sync-Status bleibt erhalten");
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

/* ---------- Schema 3: mehrere Einkaufslisten ---------- */
test("Die eine Einkaufsliste aus Schema 2 wird zur ersten Liste, mit Sync und Haken", () => {
  const alt = {
    artikel: [{ key: "mehl|g", name: "Mehl", einheit: "g", menge: 500, checked: true, quellen: ["Brot"] }],
    sync: { listeId: "abc", version: 7, ausstehend: [{ typ: "haken", key: "mehl|g", checked: true }] },
  };
  const { daten } = migriereDaten(roh({ einkauf: alt }));
  const [l] = daten.einkauf.listen;
  assert.equal(l.id, ALTE_LISTE_ID);
  assert.equal(l.name, "Einkaufsliste");
  assert.deepEqual(l.artikel, alt.artikel);
  assert.deepEqual(l.sync, alt.sync, "ausstehende Änderungen gehen nicht verloren");
});

test("Eine leere, nicht geteilte alte Liste ergibt keine Liste", () => {
  const { daten } = migriereDaten(roh({ einkauf: { artikel: [] } }));
  assert.deepEqual(daten.einkauf, { listen: [] });
});

test("Mehrere Listen: Migration ist idempotent, kaputte Listen und doppelte IDs fliegen raus", () => {
  const { daten: einmal } = migriereDaten(roh({ einkauf: { artikel: [{ key: "a", name: "Milch" }] } }));
  const { daten: zweimal } = migriereDaten(roh({ einkauf: einmal.einkauf }));
  assert.deepEqual(zweimal.einkauf, einmal.einkauf);

  const { daten } = migriereDaten(roh({ einkauf: { listen: [
    { id: "w", name: "Woche", artikel: [{ key: "a", name: "Milch", notiz: "laktosefrei" }, null] },
    null, "Müll",
    { id: "w", name: "Doppelt", artikel: [] },
    { name: "", artikel: "nein", sync: { version: 1 } },
  ] } }));
  assert.deepEqual(daten.einkauf.listen.map((l) => l.name), ["Woche", "Einkaufsliste"]);
  assert.deepEqual(daten.einkauf.listen[0].artikel, [{ key: "a", name: "Milch", notiz: "laktosefrei" }]);
  assert.equal(daten.einkauf.listen[1].sync, null, "Sync ohne Listen-ID gilt nicht");
  assert.ok(daten.einkauf.listen[1].id);
});

test("listeAktualisieren ändert nur die gemeinte Liste", () => {
  const a = neueEinkaufsliste("A"), b = neueEinkaufsliste("B");
  const neu = listeAktualisieren({ listen: [a, b] }, b.id, (l) => ({ ...l, name: "B2" }));
  assert.equal(neu.listen[0], a);
  assert.equal(neu.listen[1].name, "B2");
});

test("offeneArtikel zählt über alle Listen", () => {
  const e = { listen: [
    { ...neueEinkaufsliste("A"), artikel: [{ key: "1", name: "x" }, { key: "2", name: "y", checked: true }] },
    { ...neueEinkaufsliste("B"), artikel: [{ key: "3", name: "z" }] },
  ] };
  assert.equal(offeneArtikel(e), 2);
  assert.equal(offeneArtikel(null), 0);
});

test("parseArtikelEingabe liest Menge und Einheit aus der Schnelleingabe", () => {
  const p = parseArtikelEingabe;
  assert.deepEqual(p("500 g Mehl"), { menge: 500, einheit: "g", name: "Mehl" });
  assert.deepEqual(p("500g Mehl"), { menge: 500, einheit: "g", name: "Mehl" });
  assert.deepEqual(p("1,5 l Milch"), { menge: 1.5, einheit: "l", name: "Milch" });
  assert.deepEqual(p("1 1/2 kg Kartoffeln"), { menge: 1.5, einheit: "kg", name: "Kartoffeln" });
  assert.deepEqual(p("½ Bund Dill"), { menge: 0.5, einheit: "Bund", name: "Dill" });
  assert.deepEqual(p("3 EL Öl"), { menge: 3, einheit: "EL", name: "Öl" });
  assert.deepEqual(p("2 Zwiebeln"), { menge: 2, einheit: "", name: "Zwiebeln" });
  assert.deepEqual(p("2 Lauch"), { menge: 2, einheit: "", name: "Lauch" });
  assert.deepEqual(p("  Milch  "), { menge: null, einheit: "", name: "Milch" });
  assert.deepEqual(p("7up"), { menge: null, einheit: "", name: "7up" });
  assert.deepEqual(p(""), { menge: null, einheit: "", name: "" });
});

test("Darstellung pro Liste (Kacheln/Liste, Icons) bleibt beim Laden erhalten", () => {
  const { daten } = migriereDaten(roh({ einkauf: { listen: [{ id: "a", name: "A", artikel: [], ansicht: "liste", icons: false }] } }));
  assert.equal(daten.einkauf.listen[0].ansicht, "liste");
  assert.equal(daten.einkauf.listen[0].icons, false);
});
