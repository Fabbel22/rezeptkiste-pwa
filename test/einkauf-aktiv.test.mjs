// Einkaufslisten aktiv oder inaktiv: Badge, Schnellzugriff, Migration, Backup und Live-Sync.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  neueEinkaufsliste, listeIstAktiv, aktiveListen, inaktiveListen, listeAktivSetzen, offeneArtikel,
  offeneEinkaufslisten, migriereDaten, normalisiereListe, normalisiereEinkauf, backupZusammenfuehren,
  abgleichUebernehmen, listeAktualisieren,
} from "../src/logik.mjs";

const A = (key, checked = false) => ({ key, name: key, menge: null, einheit: "", notiz: "", checked, quellen: [] });
const beispiel = () => ({
  listen: [
    neueEinkaufsliste("Wocheneinkauf", { id: "w", artikel: [A("Milch"), A("Brot")], geaendert: 100 }),
    neueEinkaufsliste("Grillfest", { id: "g", artikel: [A("Kohle"), A("Würstchen"), A("Senf", true)], geaendert: 200 }),
  ],
});

test("Neue Listen sind aktiv, ohne zusätzliches Feld", () => {
  const l = neueEinkaufsliste("Test");
  assert.equal(listeIstAktiv(l), true);
  assert.equal("inaktiv" in l, false);
});

test("listeAktivSetzen: setzt und entfernt den Status, andere Listen bleiben dieselben Objekte", () => {
  const e = beispiel();
  const aus = listeAktivSetzen(e, "g", false);
  assert.equal(aus.listen[1].inaktiv, true);
  assert.equal(aus.listen[0], e.listen[0]);
  assert.deepEqual(inaktiveListen(aus).map((l) => l.id), ["g"]);
  assert.deepEqual(aktiveListen(aus).map((l) => l.id), ["w"]);
  const wieder = listeAktivSetzen(aus, "g", true);
  assert.equal("inaktiv" in wieder.listen[1], false);
  assert.deepEqual(wieder.listen[1], e.listen[1]);
  assert.equal(e.listen[1].inaktiv, undefined, "Eingabe bleibt unverändert");
});

test("Badge zählt nur offene Artikel aktiver Listen", () => {
  const e = beispiel();
  assert.equal(offeneArtikel(e), 4);
  assert.equal(offeneArtikel(listeAktivSetzen(e, "g", false)), 2);
  assert.equal(offeneArtikel(listeAktivSetzen(listeAktivSetzen(e, "g", false), "w", false)), 0);
});

test("Schnellzugriff der Startseite zeigt keine inaktive Liste", () => {
  const e = beispiel();
  assert.equal(offeneEinkaufslisten(e).map((l) => l.id).join(), "g,w");
  assert.equal(offeneEinkaufslisten(listeAktivSetzen(e, "g", false)).map((l) => l.id).join(), "w");
  assert.deepEqual(offeneEinkaufslisten(listeAktivSetzen(listeAktivSetzen(e, "g", false), "w", false)), []);
});

test("normalisiereListe: nur `inaktiv: true` zählt, alles andere ist aktiv", () => {
  assert.equal(normalisiereListe({ id: "a", inaktiv: true }).inaktiv, true);
  for (const wert of [false, "ja", 1, null, undefined]) {
    const l = normalisiereListe({ id: "a", inaktiv: wert });
    assert.equal("inaktiv" in l, false, String(wert));
    assert.equal(listeIstAktiv(l), true);
  }
});

test("Migration: der Status überlebt das Speichern und Laden", () => {
  const e = listeAktivSetzen(beispiel(), "g", false);
  const { daten } = migriereDaten({ einkauf: JSON.stringify(e) });
  assert.equal(daten.einkauf.listen.find((l) => l.id === "g").inaktiv, true);
  assert.equal(listeIstAktiv(daten.einkauf.listen.find((l) => l.id === "w")), true);
  // Idempotent: noch einmal migriert ergibt dasselbe
  const zwei = migriereDaten({ einkauf: JSON.stringify(daten.einkauf) }).daten;
  assert.deepEqual(zwei.einkauf, daten.einkauf);
});

test("Migration: Listen aus alten Schemas sind aktiv", () => {
  const alt = { artikel: [A("Mehl")], sync: null };
  const { daten } = migriereDaten({ einkauf: JSON.stringify(alt) });
  assert.equal(listeIstAktiv(daten.einkauf.listen[0]), true);
});

test("Backup: Export und Import übernehmen den Status", () => {
  const e = listeAktivSetzen(beispiel(), "g", false);
  const backup = JSON.parse(JSON.stringify({ app: "rezeptkiste", typ: "backup", rezepte: [], kategorien: [], einkauf: e }));
  const neu = backupZusammenfuehren({ rezepte: [], kategorien: [], einkauf: { listen: [] } }, backup);
  assert.equal(neu.einkauf.listen.find((l) => l.id === "g").inaktiv, true);
  assert.equal(listeIstAktiv(neu.einkauf.listen.find((l) => l.id === "w")), true);
  assert.equal(offeneArtikel(neu.einkauf), 2);
});

test("Backup: eine lokal inaktive Liste bleibt inaktiv, auch wenn das Backup sie aktiv hat", () => {
  const lokal = listeAktivSetzen(normalisiereEinkauf(beispiel()), "w", false);
  const backup = { rezepte: [], einkauf: beispiel() };
  const neu = backupZusammenfuehren({ rezepte: [], kategorien: [], einkauf: lokal }, backup);
  assert.equal(neu.einkauf.listen.find((l) => l.id === "w").inaktiv, true);
});

test("Live-Sync: ein Abgleich mit dem Server lässt den Status unverändert", () => {
  const geteilt = neueEinkaufsliste("Gemeinsam", {
    id: "s", artikel: [A("Eier")], sync: { listeId: "abc", version: 1, ausstehend: [{ typ: "haken", key: "Eier", checked: true }] },
  });
  let e = listeAktivSetzen({ listen: [geteilt] }, "s", false);
  e = listeAktualisieren(e, "s", (l) => abgleichUebernehmen(l, "abc", 1, { version: 2, artikel: [A("Eier", true), A("Käse")] }));
  const l = e.listen[0];
  assert.equal(l.inaktiv, true);
  assert.equal(l.sync.version, 2);
  assert.deepEqual(l.artikel.map((a) => a.key), ["Eier", "Käse"]);
  assert.equal(offeneArtikel(e), 0, "neue Artikel einer inaktiven Liste zählen nicht");
});
