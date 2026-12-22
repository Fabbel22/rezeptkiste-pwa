// Statistik der Einkaufslisten: wer schreibt was auf, wer hakt was ab.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestimmeAkteur, listeAendern, neueListe, statistikAntwort } from "../server/kern.mjs";
import { STATISTIK_MAX, VERTIPPT_MS, statistikAuswerten, statistikErgaenzen } from "../server/statistik.mjs";
import { bearbeiteAnfrage, ListenLogik } from "../worker/app.mjs";
import { kontoUmgebung } from "./d1-attrappe.mjs";
import { listeMitOps, neueEinkaufsliste, normalisiereEinkauf } from "../src/logik.mjs";

const art = (key, name, checked = false) => ({ key, name, einheit: "", menge: null, notiz: "", kategorie: "", checked, quellen: [] });
const auf = (key, name) => ({ typ: "ergaenzen", artikel: art(key, name) });
const haken = (key, checked = true) => ({ typ: "haken", key, checked });
const konto = (id, anzeigename) => bestimmeAkteur({ konto: { id, anzeigename } });
const ANNA = konto("a", "Anna"), BEN = konto("b", "Ben");
const T = Date.UTC(2026, 11, 10), STUNDE = 3600 * 1000;
const kurz = (l, opt) => {
  const { personen, artikel } = statistikAuswerten(statistikAntwort(l), opt);
  const p = (x) => [x.wer, x.auf, x.ab];
  return { personen: personen.map(p), artikel: artikel.map((a) => [a.name, a.auf, a.ab, a.personen.map(p)]) };
};

test("zählt je Person und Eintrag; gleicher Name mit neuem Schlüssel ist derselbe Eintrag", () => {
  let l = neueListe([art("1", "Milch")], T, ANNA);
  l = listeAendern(l, [haken("1")], T + 1, BEN);
  l = listeAendern(l, [{ typ: "entfernen", key: "1" }, auf("2", " milch "), auf("3", "Brot")], T + STUNDE, ANNA);
  l = listeAendern(l, [haken("2"), haken("2")], T + STUNDE + 1, BEN);
  assert.deepEqual(kurz(l), {
    personen: [["Anna", 3, 0], ["Ben", 0, 2]],
    artikel: [
      ["milch", 2, 2, [["Anna", 2, 0], ["Ben", 0, 2]]],
      ["Brot", 1, 0, [["Anna", 1, 0]]],
    ],
  });
});

test("Haken zurück: kurz danach ein Vertipper, später wieder aufgeschrieben", () => {
  let l = neueListe([art("1", "Milch")], T, ANNA);
  l = listeAendern(l, [haken("1")], T, BEN);
  l = listeAendern(l, [haken("1", false)], T + VERTIPPT_MS - 1, ANNA);
  assert.deepEqual(kurz(l).personen, [["Anna", 1, 0]]);
  l = listeAendern(l, [haken("1")], T + STUNDE, BEN);
  l = listeAendern(l, [haken("1", false)], T + 2 * STUNDE, ANNA);
  assert.deepEqual(kurz(l).personen, [["Anna", 2, 0], ["Ben", 0, 1]]);
});

test("Abgehaktes erneut ergänzt zählt, Offenes erneut ergänzt nicht", () => {
  let l = neueListe([art("1", "Milch", true), art("2", "Brot")], T, ANNA);
  l = listeAendern(l, [auf("1", "Milch"), { typ: "ergaenzen", artikel: { ...art("2", "Brot"), menge: 2 } }], T + STUNDE, BEN);
  assert.deepEqual(kurz(l).personen, [["Anna", 2, 1], ["Ben", 1, 0]]);
});

test("Umbenennen zieht das Aufschreiben zum neuen Namen um", () => {
  let l = neueListe([art("1", "Milhc")], T, ANNA);
  l = listeAendern(l, [{ typ: "aendern", key: "1", felder: { name: "Milch" } }], T + 1, BEN);
  assert.deepEqual(kurz(l).artikel, [["Milch", 1, 0, [["Anna", 1, 0]]]]);
});

test("nur ein Monat; neuer Anzeigename gilt für alle Zeilen; seltsame Namen stören nicht", () => {
  let l = neueListe([art("1", "__proto__")], Date.UTC(2026, 10, 30), ANNA);
  l = listeAendern(l, [auf("2", "constructor")], T, konto("a", "Anna B."));
  assert.deepEqual(kurz(l, { monat: "2026-12" }).artikel, [["constructor", 1, 0, [["Anna B.", 1, 0]]]]);
  assert.deepEqual(kurz(l).personen, [["Anna B.", 2, 0]]);
  assert.deepEqual(statistikAuswerten(null), { personen: [], artikel: [] });
});

test("Listen von vor der Einführung zählen ihren Verlauf nach, auch ohne neue Änderung", () => {
  let l = neueListe([], T, ANNA);
  l = listeAendern(l, [auf("1", "Milch")], T + 1, ANNA);
  l = listeAendern(l, [haken("1")], T + 2, BEN);
  const { statistik, ...alt } = l;
  assert.deepEqual(kurz(alt).personen, [["Anna", 1, 0], ["Ben", 0, 1]]);
  assert.equal(statistikAntwort(alt).seit, T);
  assert.deepEqual(kurz(listeAendern(alt, [auf("2", "Brot")], T + 3, BEN)).personen, [["Ben", 1, 1], ["Anna", 1, 0]]);
});

test("höchstens STATISTIK_MAX Zeilen, die ältesten fallen weg", () => {
  const viele = Array.from({ length: STATISTIK_MAX + 5 }, (_, i) => ({ typ: "ergaenzen", key: "k" + i, name: "A" + i }));
  const s = statistikErgaenzen(null, viele, ANNA, T);
  assert.equal(s.zeilen.length, STATISTIK_MAX);
  assert.equal(s.zeilen[0].name, "A5");
});

test("App: eigene Listen zählen auf dem Gerät und überstehen Laden und Backup, geteilte nicht", () => {
  let l = neueEinkaufsliste("Woche", { artikel: [art("1", "Milch")] });
  l = listeMitOps(l, [auf("2", "Brot"), haken("1")]);
  assert.equal(l.artikel.length, 2);
  const geladen = normalisiereEinkauf(JSON.parse(JSON.stringify({ listen: [l] }))).listen[0];
  assert.deepEqual(statistikAuswerten(geladen.statistik).personen.map((p) => [p.wer, p.auf, p.ab]), [["Du", 2, 1]]);
  assert.equal(normalisiereEinkauf({ listen: [{ ...l, statistik: { zeilen: "kaputt" } }] }).listen[0].statistik, null);

  const g = listeMitOps(neueEinkaufsliste("Gemeinsam", { sync: { listeId: "x", version: 1, ausstehend: [] } }), [auf("1", "Milch")]);
  assert.equal(g.statistik, null);
  assert.equal(g.sync.ausstehend.length, 1);
});

test("Worker: Statistik nur angemeldet, mit den Konten als Personen", async () => {
  const k = await kontoUmgebung("Anna");
  const daten = new Map();
  const logik = new ListenLogik({ storage: {
    async get(x) { return structuredClone(daten.get(x)); }, async put(x, v) { daten.set(x, structuredClone(v)); },
    async deleteAll() { daten.clear(); }, async setAlarm() {},
  } });
  const env = { DB: k.DB, LISTEN: { idFromName: (n) => n, get: () => logik } };
  const ben = await k.neuesKonto("Ben");
  const anfrage = async (p, token, body) => {
    const res = await bearbeiteAnfrage(new Request("https://sync.test" + p, {
      headers: token ? { Authorization: "Bearer " + token } : {}, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    }), env);
    return { status: res.status, json: await res.json() };
  };
  const { json: neu } = await anfrage("/api/listen", k.sitzung, { artikel: [art("1", "Milch")] });
  await anfrage(`/api/listen/${neu.id}/ops`, ben.sitzung, { ops: [haken("1")] });
  assert.equal((await anfrage(`/api/listen/${neu.id}/statistik`)).status, 401);
  const { status, json } = await anfrage(`/api/listen/${neu.id}/statistik`, ben.sitzung);
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(json).sort(), ["seit", "zeilen"]);
  assert.deepEqual(statistikAuswerten(json).personen.map((p) => [p.wer, p.auf, p.ab]), [["Anna", 1, 0], ["Ben", 0, 1]]);
});
