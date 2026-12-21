// Einstellungen der Rezeptliste: Sortierung, Kachel-/Listenansicht, Bilder, Beschreibung, Schlagwörter.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  normalisiereRezeptAnsicht, sortiereRezepte, STANDARD_REZEPTANSICHT, REZEPT_SORTIERUNGEN,
} from "../src/logik.mjs";

test("Ohne gespeicherte Einstellungen gilt der Standard", () => {
  assert.deepEqual(normalisiereRezeptAnsicht(null), STANDARD_REZEPTANSICHT);
  assert.deepEqual(normalisiereRezeptAnsicht(undefined), STANDARD_REZEPTANSICHT);
  assert.deepEqual(normalisiereRezeptAnsicht("kaputt"), STANDARD_REZEPTANSICHT);
  assert.deepEqual(STANDARD_REZEPTANSICHT,
    { sort: "neu", ansicht: "kacheln", bilder: true, beschreibung: true, tags: true, zeiten: true });
});

test("Gespeicherte Einstellungen bleiben erhalten, Unbekanntes fällt auf den Standard", () => {
  assert.deepEqual(
    normalisiereRezeptAnsicht({ sort: "az", ansicht: "liste", bilder: false, beschreibung: false, tags: false, zeiten: false }),
    { sort: "az", ansicht: "liste", bilder: false, beschreibung: false, tags: false, zeiten: false },
  );
  assert.deepEqual(
    normalisiereRezeptAnsicht({ sort: "zufall", ansicht: "raster", bilder: "nein", extra: 1 }),
    STANDARD_REZEPTANSICHT,
  );
});

test("Jede angebotene Sortierung ist gültig", () => {
  for (const [id] of REZEPT_SORTIERUNGEN) assert.equal(normalisiereRezeptAnsicht({ sort: id }).sort, id);
});

const R = [
  { id: "1", titel: "Brot", erstellt: 100, bewertung: 3 },
  { id: "2", titel: "Apfelkuchen", erstellt: 300, bewertung: 5 },
  { id: "3", titel: "Älplermagronen", erstellt: 200, bewertung: 3 },
  { id: "4", titel: "Zucchini", erstellt: 50 },
];
const ids = (l) => l.map((r) => r.id);

test("Sortierungen", () => {
  assert.deepEqual(ids(sortiereRezepte(R, "neu")), ["2", "3", "1", "4"]);
  assert.deepEqual(ids(sortiereRezepte(R, "alt")), ["4", "1", "3", "2"]);
  assert.deepEqual(ids(sortiereRezepte(R, "az")), ["3", "2", "1", "4"]); // Ä wie A (deutsch)
  assert.deepEqual(ids(sortiereRezepte(R, "za")), ["4", "1", "2", "3"]);
});

test("Gleiche Bewertung: alphabetisch, ohne Bewertung ans Ende", () => {
  assert.deepEqual(ids(sortiereRezepte(R, "bewertung")), ["2", "3", "1", "4"]);
});

test("sortiereRezepte verändert die Eingabe nicht und kommt mit Unbekanntem zurecht", () => {
  const kopie = structuredClone(R);
  sortiereRezepte(R, "az");
  assert.deepEqual(R, kopie);
  assert.deepEqual(ids(sortiereRezepte(R, "gibtsnicht")), ["2", "3", "1", "4"]);
  assert.deepEqual(sortiereRezepte(null, "az"), []);
});
