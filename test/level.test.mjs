// Kochstatistik, Ränge und Gesamtlevel, samt Abgleich über das Konto.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ausBackup, gesendet, istGekocht, kochenMerken, kochstatistik, leereAktivitaet, normalisiereAktivitaet, rezepteErgaenzen,
  nurUngesendetes, tagVon, vomKonto, vomKontoLoesen,
} from "../server/aktivitaet.mjs";
import { RAENGE, einkaufJeMonat, fehltText, fortschrittZwischen, groessereMonate, levelAb, levelStand, levelVon, rangVon } from "../src/level.mjs";
import { bearbeiteAnfrage } from "../worker/app.mjs";
import { kontoUmgebung } from "./d1-attrappe.mjs";

const TAG = 24 * 3600 * 1000, T = new Date(2026, 11, 10, 12).getTime();
const R = (id, titel = id, erstellt = T) => ({ id, titel, erstellt });
const koche = (a, id, tage = 0) => kochenMerken(a, R(id), T + tage * TAG);
const kat = (stand, id) => stand.kategorien.find((k) => k.id === id);

test("Kochen zählt je Rezept einmal am Tag und lässt sich zurücknehmen", () => {
  let a = koche(leereAktivitaet(), "dal");
  assert.equal(koche(a, "dal"), a);
  a = koche(koche(a, "dal", 1), "risotto");
  assert.deepEqual(kochstatistik(a).gerichte.map((g) => [g.id, g.anzahl]), [["dal", 2], ["risotto", 1]]);
  a = kochenMerken(a, R("dal"), T + TAG, false);
  assert.equal(istGekocht(a, "dal", tagVon(T + TAG)), false);
  assert.equal(kochstatistik(a).gesamt, 2);
});

test("Kochstatistik: Monat, neuer Titel, gelöschtes Rezept behält seinen Namen", () => {
  const a = koche(koche(leereAktivitaet(), "dal"), "risotto", 30);
  assert.deepEqual(kochstatistik(a, [R("dal", "Linsen-Dal")]).gerichte.map((g) => g.name).sort(), ["Linsen-Dal", "risotto"]);
  assert.equal(kochstatistik(a, [], { monat: "2026-12" }).gesamt, 1);
});

test("Rezepte zählen einmal, auch nach dem Löschen, höchstens 10 je Monat", () => {
  const viele = Array.from({ length: 12 }, (_, i) => R("r" + i));
  let a = rezepteErgaenzen(leereAktivitaet(), [...viele, R("alt", "alt", new Date(2026, 9, 1).getTime())]);
  assert.equal(rezepteErgaenzen(a, viele), a);
  assert.equal(rezepteErgaenzen(a, []), a);
  assert.equal(kat(levelStand(a), "rezepte").punkte, 11 * 20);
});

test("Ränge und Level an den Grenzen", () => {
  assert.equal(RAENGE[rangVon(0).rang].name, "Eisen");
  assert.equal(RAENGE[rangVon(299).rang].name, "Silber");
  assert.equal(RAENGE[rangVon(300).rang].name, "Gold");
  assert.deepEqual(rangVon(9999), { rang: 9, naechster: null, fehlt: 0, anteil: 1 });
  assert.deepEqual([0, 49, 50, 1399, 1400].map((p) => levelVon(p).level), [1, 1, 2, 7, 8]);
  assert.equal(levelAb(1), 0);
});

test("Stand: Kochen, Vielfalt und gedeckelter Einkauf ergeben das Gesamtlevel", () => {
  const a = koche(koche(koche(leereAktivitaet(), "dal"), "dal", 1), "risotto");
  const zeile = (monat, auf, ab) => ({ monat, auf, ab });
  const s = levelStand(a, einkaufJeMonat([zeile("2026-11", 100, 100), zeile("2026-12", 3, 1), zeile("2026-12", 1, 0)]));
  assert.deepEqual(s.kategorien.map((k) => [k.id, k.punkte]), [["kochen", 30], ["rezepte", 0], ["vielfalt", 40], ["einkauf", 155]]);
  assert.equal(s.punkte, 225);
  assert.equal(fehltText(kat(s, "kochen")), "Noch 2 Gerichte bis Bronze");
  assert.equal(fehltText(kat(s, "vielfalt")), "Noch 1 neues Gericht bis Bronze");
  assert.deepEqual(groessereMonate({ a: 5, b: 1 }, { b: 3, c: 2 }), { a: 5, b: 3, c: 2 });
});

test("Fortschritt nach dem Kochen nennt Punkte, Aufstieg und neues Level", () => {
  const a = koche(koche(leereAktivitaet(), "a"), "b"); // 20 + 40 Punkte
  const f = fortschrittZwischen(levelStand(a), levelStand(koche(a, "c")));
  assert.deepEqual(f.kategorien.map((k) => [k.id, k.plus, k.aufstieg]), [["kochen", 10, false], ["vielfalt", 20, true]]);
  assert.equal(f.level, null);
  assert.equal(fortschrittZwischen(levelStand(koche(leereAktivitaet(), "a")), levelStand(a)).level, 2);
});

test("Backup und kaputte Daten", () => {
  const a = koche(leereAktivitaet(), "dal"), b = koche(koche(leereAktivitaet(), "dal"), "risotto");
  assert.equal(kochstatistik(ausBackup(a, b)).gesamt, 2);
  assert.equal(ausBackup(a, undefined), a);
  assert.deepEqual(normalisiereAktivitaet({ eintraege: { x: { art: "quatsch" }, y: null }, offen: ["weg"] }), leereAktivitaet());
});

async function umgebung() {
  const k = await kontoUmgebung();
  const anfrage = async (token, body) => {
    const res = await bearbeiteAnfrage(new Request("https://sync.test/api/aktivitaet", {
      headers: token ? { Authorization: "Bearer " + token } : {}, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    }), { DB: k.DB });
    return { status: res.status, json: await res.json() };
  };
  const abgleichen = async (a, token) => {
    const zeilen = a.offen.map((s) => a.eintraege[s]);
    const { json } = await anfrage(token, { konto: a.konto, eintraege: zeilen });
    const nach = gesendet(a, json.konto, zeilen);
    return vomKonto(nach, json.konto, (await anfrage(token)).json.eintraege);
  };
  return { k, anfrage, abgleichen };
}

test("Konto: zwei Geräte vereinigen sich ohne doppelt zu zählen, die neuere Änderung gewinnt", async () => {
  const { k, abgleichen } = await umgebung();
  const damals = (a, id, versatz, an) => kochenMerken(a, R(id), T - 30 * TAG + versatz, an);
  let handy = damals(damals(leereAktivitaet(), "dal", 0), "risotto", 0);
  let tablet = damals(leereAktivitaet(), "dal", 1000);
  handy = await abgleichen(handy, k.sitzung);
  assert.deepEqual(handy.offen, []);
  tablet = await abgleichen(tablet, k.sitzung);
  assert.equal(kochstatistik(tablet).gesamt, 2);
  tablet = await abgleichen(damals(tablet, "dal", 2000, false), k.sitzung);
  handy = await abgleichen(handy, k.sitzung);
  assert.deepEqual(kochstatistik(handy).gerichte.map((g) => g.id), ["risotto"]);
});

test("Konto: nur die eigenen Einträge, falsches Konto 409, Unsinn wird verworfen, Löschen räumt auf", async () => {
  const { k, anfrage, abgleichen } = await umgebung();
  const ben = await k.neuesKonto("Ben");
  const a = await abgleichen(koche(leereAktivitaet(), "dal"), k.sitzung);
  assert.equal((await anfrage()).status, 401);
  assert.deepEqual((await anfrage(ben.sitzung)).json.eintraege, []);
  assert.equal((await anfrage(ben.sitzung, { konto: a.konto, eintraege: [] })).status, 409);
  assert.equal((await anfrage(k.sitzung, { eintraege: "x" })).status, 400);
  assert.equal((await anfrage(k.sitzung, { eintraege: [null, { art: "gekocht", id: "x", tag: "2026-99-01" }, { art: "x", id: "x", tag: "2026-12-01" }] })).status, 200);
  assert.equal((await anfrage(k.sitzung)).json.eintraege.length, 1);
  assert.equal(vomKontoLoesen(a).offen.length, 1);
  assert.deepEqual(kochstatistik(nurUngesendetes(koche(a, "risotto"))).gerichte.map((g) => g.id), ["risotto"]);
  const { bearbeiteKonto } = await import("../worker/konto.mjs");
  await bearbeiteKonto(new Request("https://sync.test/api/konto", { method: "DELETE", headers: { Authorization: "Bearer " + k.sitzung } }), { DB: k.DB });
  assert.equal(k.sqlite.prepare("SELECT COUNT(*) AS n FROM aktivitaet").get().n, 0);
});
