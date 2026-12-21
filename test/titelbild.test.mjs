// Titelbild: liegt als Data-URL im Rezept, reist mit Backup und geteilter Rezeptdatei,
// fremde oder kaputte Werte werden verworfen.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  istBildDaten, bildMasse, normalisiereRezept, normalisiereImport, leseBackup, backupZusammenfuehren,
  migriereDaten, leeresRezept, SCHEMA_VERSION, BILD_MAX_KANTE,
} from "../src/logik.mjs";

const BILD = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQ==";

test("istBildDaten akzeptiert nur Rasterbilder als Data-URL", () => {
  assert.ok(istBildDaten(BILD));
  assert.ok(istBildDaten("data:image/png;base64,iVBORw0KGgo="));
  assert.ok(istBildDaten("data:image/webp;base64,UklGRg=="));
  assert.equal(istBildDaten("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(istBildDaten("https://example.com/bild.jpg"), false);
  assert.equal(istBildDaten("data:text/html;base64,PGI+"), false);
  assert.equal(istBildDaten("data:image/jpeg;base64,abc\"onerror=x"), false);
  assert.equal(istBildDaten(""), false);
  assert.equal(istBildDaten(null), false);
  assert.equal(istBildDaten({}), false);
});

test("bildMasse verkleinert auf die längste Kante und behält das Seitenverhältnis", () => {
  assert.deepEqual(bildMasse(4000, 3000), { breite: BILD_MAX_KANTE, hoehe: 720 });
  assert.deepEqual(bildMasse(3000, 4000), { breite: 720, hoehe: BILD_MAX_KANTE });
  assert.deepEqual(bildMasse(1200, 800, 600), { breite: 600, hoehe: 400 });
});

test("bildMasse vergrößert nie und kommt mit Unsinn zurecht", () => {
  assert.deepEqual(bildMasse(640, 480), { breite: 640, hoehe: 480 });
  assert.deepEqual(bildMasse(0, NaN), { breite: 1, hoehe: 1 });
  assert.deepEqual(bildMasse(10000, 1), { breite: BILD_MAX_KANTE, hoehe: 1 });
});

test("Neue und alte Rezepte haben ein leeres Titelbild", () => {
  assert.equal(leeresRezept().bild, "");
  assert.equal(normalisiereRezept({ id: "a", titel: "Alt" }).bild, "");
});

test("normalisiereRezept behält gültige Bilder und verwirft alles andere", () => {
  assert.equal(normalisiereRezept({ titel: "A", bild: BILD }).bild, BILD);
  assert.equal(normalisiereRezept({ titel: "A", bild: "javascript:alert(1)" }).bild, "");
  assert.equal(normalisiereRezept({ titel: "A", bild: 42 }).bild, "");
});

test("Das Titelbild übersteht Speichern und Laden (Migration)", () => {
  const rezept = normalisiereRezept({ id: "a", titel: "Mit Bild", bild: BILD, zutaten: [{ name: "Ei" }], schritte: ["x"] });
  const { daten } = migriereDaten({ rezepte: JSON.stringify([rezept]) });
  assert.equal(daten.rezepte[0].bild, BILD);
});

test("Backup-Export und -Import nehmen das Titelbild mit", () => {
  const rezepte = [
    normalisiereRezept({ id: "a", titel: "Mit Bild", bild: BILD, zutaten: [{ name: "Ei" }], schritte: ["x"] }),
    normalisiereRezept({ id: "b", titel: "Ohne Bild", zutaten: [{ name: "Ei" }], schritte: ["x"] }),
  ];
  // so wie backupExport die Datei schreibt und backupImport sie liest
  const datei = JSON.parse(JSON.stringify({ app: "rezeptkiste", typ: "backup", version: SCHEMA_VERSION, rezepte, kategorien: [], einkauf: { listen: [] } }));
  const e = backupZusammenfuehren(migriereDaten({}).daten, leseBackup(datei));
  assert.equal(e.rezepte.find((r) => r.id === "a").bild, BILD);
  assert.equal(e.rezepte.find((r) => r.id === "b").bild, "");
});

test("Ein Backup mit kaputtem Bild bricht den Import nicht ab", () => {
  const e = backupZusammenfuehren(
    { rezepte: [], kategorien: [], einkauf: { listen: [] } },
    { rezepte: [{ id: "x", titel: "X", bild: "data:image/svg+xml;base64,PHN2Zz4=" }] },
  );
  assert.equal(e.rezepte[0].bild, "");
});

test("Eine geteilte Rezeptdatei bringt ihr Titelbild in die Import-Vorschau", () => {
  assert.equal(normalisiereImport({ titel: "Geteilt", bild: BILD }).bild, BILD);
  assert.equal(normalisiereImport({ titel: "KI-Import" }).bild, "");
  assert.equal(normalisiereImport({ titel: "Fremd", bild: "https://example.com/x.jpg" }).bild, "");
});
