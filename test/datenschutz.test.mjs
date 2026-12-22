// Datenschutzerklärung: erst sichtbar, wenn Name und E-Mail da sind; keine Schrift von Google.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { EINLADUNG_MS, SITZUNG_MS } from "../worker/konto.mjs";
import { TEILEN_MS } from "../worker/teilen.mjs";
import { AUFBEWAHRUNG_MS, HISTORIE_MAX } from "../server/kern.mjs";
import { datenschutzFertig, datenschutzText } from "../src/datenschutz.mjs";

const wer = { name: "Erika Muster", anschrift: "Musterweg 1, 12345 Musterstadt", email: "kontakt@example.org" };

test("Fertig ist die Erklärung nur mit Name und E-Mail, die Anschrift ist freiwillig", () => {
  assert.equal(datenschutzFertig(wer), true);
  for (const feld of ["name", "email"]) assert.equal(datenschutzFertig({ ...wer, [feld]: "" }), false);
  assert.equal(datenschutzFertig({ ...wer, anschrift: "" }), true);
  assert.match(JSON.stringify(datenschutzText({ ...wer, anschrift: "" })), /Erika Muster, E-Mail: /);
});

test("Der Text nennt den Verantwortlichen und die Fristen aus dem Code", () => {
  const text = JSON.stringify(datenschutzText(wer));
  for (const wert of Object.values(wer)) assert.ok(text.includes(wert));
  const tage = (ms) => ms / (24 * 3600 * 1000) + " Tage";
  for (const satz of [
    `gültig bis ${tage(SITZUNG_MS)} nach der letzten Nutzung`, `gültig sind sie ${tage(EINLADUNG_MS)}`,
    `höchstens ${HISTORIE_MAX} Änderungen aus ${tage(AUFBEWAHRUNG_MS)}n`, `wird ${tage(AUFBEWAHRUNG_MS)} nach der letzten Änderung gelöscht`,
    `Rezepts ${tage(TEILEN_MS)} lang`,
  ]) assert.ok(text.includes(satz), satz);
});

test("Die App lädt keine Schrift von Google", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/);
  assert.match(html, /schrift\/inter-latin\.woff2/);
});
