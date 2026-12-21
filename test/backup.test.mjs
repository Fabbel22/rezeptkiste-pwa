// Backup-Import: eine exportierte Backup-Datei wird mit dem vorhandenen Bestand
// zusammengeführt. Vorhandene Rezepte, Kategorien und Listen dürfen nicht verschwinden.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  leseBackup, backupZusammenfuehren, migriereDaten, normalisiereRezept, normalisiereListe, SCHEMA_VERSION,
} from "../src/logik.mjs";

const rezept = (id, titel, extra = {}) => normalisiereRezept({ id, titel, zutaten: [{ menge: 1, name: "Ei" }], schritte: ["Kochen"], ...extra });
const backupDatei = (inhalt) => JSON.parse(JSON.stringify({ app: "rezeptkiste", typ: "backup", version: SCHEMA_VERSION, ...inhalt }));

test("leseBackup erkennt Backups und lehnt andere Dateien ab", () => {
  assert.ok(leseBackup(backupDatei({ rezepte: [] })));
  assert.equal(leseBackup({ typ: "rezept", rezept: {} }), null);
  assert.equal(leseBackup({ typ: "einkaufsliste", artikel: [] }), null);
  assert.equal(leseBackup([]), null);
  assert.equal(leseBackup(null), null);
  assert.equal(leseBackup({ rezepte: "nein" }), null);
});

test("Export und Import auf einem leeren Gerät ergeben denselben Bestand", () => {
  const rezepte = [rezept("a", "Apfelkuchen", { bewertung: 5, kategorien: ["Kuchen"] }), rezept("b", "Brot")];
  const kategorien = ["Kuchen", "Brot"];
  const einkauf = { listen: [normalisiereListe({ id: "w", name: "Woche", erstellt: 1, geaendert: 2,
    artikel: [{ key: "k", name: "Mehl", einheit: "g", menge: 500, notiz: "Type 550", checked: false, quellen: ["Brot"] }] })] };
  const leer = migriereDaten({}).daten;

  const ergebnis = backupZusammenfuehren(leer, leseBackup(backupDatei({ rezepte, kategorien, einkauf })));
  assert.deepEqual(ergebnis.rezepte, rezepte);
  assert.deepEqual(ergebnis.kategorien, kategorien);
  assert.deepEqual(ergebnis.einkauf, einkauf);
  assert.equal(ergebnis.anzahl, 2);
});

test("Vorhandene Rezepte, die nicht im Backup sind, bleiben erhalten", () => {
  const bestand = { rezepte: [rezept("lokal", "Nur hier")], kategorien: [], einkauf: { listen: [] } };
  const e = backupZusammenfuehren(bestand, backupDatei({ rezepte: [rezept("alt", "Aus Backup")] }));
  assert.deepEqual(e.rezepte.map((r) => r.id).sort(), ["alt", "lokal"]);
});

test("Gleiche ID: die Fassung aus dem Backup ersetzt die lokale, ohne Duplikat", () => {
  const bestand = { rezepte: [rezept("a", "Lokal")], kategorien: [], einkauf: { listen: [] } };
  const e = backupZusammenfuehren(bestand, backupDatei({ rezepte: [rezept("a", "Backup")] }));
  assert.deepEqual(e.rezepte.map((r) => r.titel), ["Backup"]);
});

test("Rezepte aus alten Backups werden beim Import migriert", () => {
  const e = backupZusammenfuehren(
    { rezepte: [], kategorien: [], einkauf: { listen: [] } },
    backupDatei({ version: 1, rezepte: [{ id: "x", titel: "Alt", portionen: "2", zutaten: [{ menge: "1,5", name: "Mehl" }, null] }] }),
  );
  const r = e.rezepte[0];
  assert.equal(r.portionen, 2);
  assert.deepEqual(r.zutaten.map((z) => [z.menge, z.name]), [[1.5, "Mehl"]]);
  assert.deepEqual(r.backform, { typ: "", mass: "" });
});

test("Kategorien werden vereinigt, ohne Doppelte", () => {
  const e = backupZusammenfuehren(
    { rezepte: [], kategorien: ["Kuchen", "Suppe"], einkauf: { listen: [] } },
    backupDatei({ rezepte: [], kategorien: ["Suppe", "Salat", null] }),
  );
  assert.deepEqual(e.kategorien, ["Kuchen", "Suppe", "Salat"]);
});

test("Listen aus dem Backup kommen dazu, lokale Listen bleiben unverändert", () => {
  const lokal = normalisiereListe({ id: "l", name: "Lokal", artikel: [{ key: "l", name: "Butter" }] });
  const e = backupZusammenfuehren(
    { rezepte: [], kategorien: [], einkauf: { listen: [lokal] } },
    backupDatei({ rezepte: [], einkauf: { listen: [
      { id: "l", name: "Gleiche ID", artikel: [{ key: "x", name: "Mehl" }] },
      { id: "b", name: "Aus Backup", artikel: [{ key: "b", name: "Mehl" }] },
      { id: "leer", name: "Leer", artikel: [] },
    ] } }),
  );
  assert.equal(e.einkauf.listen[0], lokal);
  assert.deepEqual(e.einkauf.listen.map((l) => l.name), ["Lokal", "Aus Backup"]);
});

test("Alte Backups mit einer einzigen Einkaufsliste werden als Liste übernommen", () => {
  const e = backupZusammenfuehren(
    { rezepte: [], kategorien: [], einkauf: { listen: [] } },
    backupDatei({ version: 2, rezepte: [], einkauf: { artikel: [null, { key: "a", name: "Milch" }, { key: "b" }] } }),
  );
  assert.equal(e.einkauf.listen.length, 1);
  assert.deepEqual(e.einkauf.listen[0].artikel, [{ key: "a", name: "Milch" }]);
});

test("Eine gemeinsame Liste aus dem Backup kommt ohne ausstehende Änderungen und nicht doppelt", () => {
  const lokal = normalisiereListe({ id: "l", name: "Geteilt", artikel: [], sync: { listeId: "S1", version: 2, ausstehend: [] } });
  const e = backupZusammenfuehren(
    { rezepte: [], kategorien: [], einkauf: { listen: [lokal] } },
    backupDatei({ rezepte: [], einkauf: { listen: [
      { id: "x", name: "Gleicher Code", sync: { listeId: "S1", version: 1, ausstehend: [] } },
      { id: "y", name: "Andere", artikel: [], sync: { listeId: "S2", version: 4, ausstehend: [{ typ: "leeren" }] } },
    ] } }),
  );
  assert.deepEqual(e.einkauf.listen.map((l) => l.name), ["Geteilt", "Andere"]);
  assert.deepEqual(e.einkauf.listen[1].sync, { listeId: "S2", version: 4, ausstehend: [] });
});

test("Der Bestand wird nicht verändert (nur neues Ergebnis)", () => {
  const bestand = { rezepte: [rezept("a", "A")], kategorien: ["K"], einkauf: { listen: [] } };
  const kopie = structuredClone(bestand);
  backupZusammenfuehren(bestand, backupDatei({ rezepte: [rezept("a", "B")], kategorien: ["L"] }));
  assert.deepEqual(bestand, kopie);
});
