// Format des Changelogs, damit auch nach Merge-Konflikten alles stimmt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANGELOG } from "../src/changelog.mjs";

test("Jeder Eintrag hat ein gültiges Datum und einen eigenen Text", () => {
  for (const e of CHANGELOG) {
    assert.match(e.datum, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(e.datum).toISOString().slice(0, 10), e.datum);
    assert.ok(e.text.trim());
  }
  assert.equal(new Set(CHANGELOG.map(e => e.text)).size, CHANGELOG.length);
});

test("Neueste Einträge stehen oben", () => {
  const daten = CHANGELOG.map(e => e.datum);
  assert.deepEqual(daten, [...daten].sort().reverse());
});
