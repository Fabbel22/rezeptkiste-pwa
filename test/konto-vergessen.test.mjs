// Konto gelöscht: Der Name verschwindet aus Verlauf und Statistik gemeinsamer Listen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestimmeAkteur, kontenInListe, kontoVergessen, listeAendern, neueListe } from "../server/kern.mjs";
import { statistikAuswerten } from "../server/statistik.mjs";
import { bearbeiteAnfrage, ListenLogik } from "../worker/app.mjs";
import { bearbeiteKonto } from "../worker/konto.mjs";
import { verlaufBloecke, verlaufZeile } from "../src/logik.mjs";
import { kontoUmgebung } from "./d1-attrappe.mjs";

const art = (key, name) => ({ key, name });
const auf = (key, name) => ({ typ: "ergaenzen", artikel: art(key, name) });
const haken = (key, checked = true) => ({ typ: "haken", key, checked });
const konto = (id, anzeigename) => bestimmeAkteur({ konto: { id, anzeigename } });
const personen = (s) => statistikAuswerten(s).personen.map((p) => [p.wer, p.auf, p.ab]);

async function umgebung() {
  const k = await kontoUmgebung("Anna");
  const objekte = new Map();
  const env = { DB: k.DB, ADMIN_TOKEN: k.ADMIN_TOKEN };
  const objekt = (id) => {
    if (!objekte.has(id)) {
      const daten = new Map();
      const logik = new ListenLogik({ id: { toString: () => id }, storage: {
        async get(x) { return structuredClone(daten.get(x)); }, async put(x, v) { daten.set(x, structuredClone(v)); },
        async deleteAll() { daten.clear(); }, async setAlarm(t) { daten.alarm = t; },
      } }, env);
      logik.daten = daten;
      objekte.set(id, logik);
    }
    return objekte.get(id);
  };
  // Wie bei Cloudflare: Die interne Kennung verrät die Listen-ID nicht
  const kennung = (name) => "do-" + Buffer.from(name).toString("hex");
  env.LISTEN = { idFromName: kennung, idFromString: (s) => s, get: objekt };
  const anfrage = async (p, token, body) => (await bearbeiteAnfrage(new Request("https://sync.test" + p, {
    headers: { Authorization: "Bearer " + token }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  }), env)).json();
  const loeschen = async (token, p = "") => (await bearbeiteKonto(new Request("https://sync.test/api/konto" + p, {
    method: "DELETE", headers: { Authorization: "Bearer " + token },
  }), env)).status;
  const zeilen = () => k.sqlite.prepare("SELECT nutzer_id, objekt_id FROM listen_konten").all();
  return { k, env, anfrage, loeschen, zeilen, objekt: (id) => objekt(kennung(id)) };
}

test("Vergessen: namenlos, Zahlen und Frist bleiben, mehrere Gelöschte verschmelzen", () => {
  let l = neueListe([art("1", "Milch")], 1000, konto("a", "Anna"));
  l = listeAendern(l, [haken("1"), auf("2", "milch")], 2000, konto("b", "Ben"));
  l = listeAendern(l, [haken("2")], 3000, konto("c", "Cem"));
  let n = kontoVergessen(kontoVergessen(l, "a"), "b");
  assert.doesNotMatch(JSON.stringify(n), /Anna|Ben|konto:[ab]"|nutzer_id":"[ab]"/);
  assert.deepEqual(personen(n.statistik), [["Gelöschter Nutzer", 2, 1], ["Cem", 0, 1]]);
  assert.deepEqual([n.aktualisiert, n.version, n.artikel], [l.aktualisiert, l.version, l.artikel]);
  assert.deepEqual(kontenInListe(n), ["c"]);
  // Ein gleich danach zurückgenommener Haken zählt weiter als Vertipper
  n = listeAendern(n, [haken("1", false)], 4000, konto("c", "Cem"));
  assert.deepEqual(personen(n.statistik), [["Gelöschter Nutzer", 2, 0], ["Cem", 0, 1]]);
});

test("Verlauf in der App zeigt „Gelöschter Nutzer“ und fasst ihn zusammen", () => {
  const e = (nr, name) => ({ nr, zeit: 1000 + nr, typ: "haken", checked: true, name, akteur: { art: "geloescht" } });
  assert.deepEqual(verlaufZeile(e(1, "Milch")), { wer: "Gelöschter Nutzer", geraet: false, was: "hat {a} abgehakt", artikel: "Milch" });
  assert.equal(verlaufBloecke([e(2, "Brot"), e(1, "Milch")]).length, 1);
  assert.equal(verlaufBloecke([e(2, "Brot"), { ...e(1, "Milch"), akteur: { art: "unbekannt" } }]).length, 2);
});

test("Konto löschen entfernt den Namen aus allen Listen, die anderen bleiben", async () => {
  const { k, anfrage, loeschen, zeilen, objekt } = await umgebung();
  const ben = await k.neuesKonto("Ben");
  const l1 = await anfrage("/api/listen", k.sitzung, { artikel: [art("1", "Milch")] });
  const l2 = await anfrage("/api/listen", ben.sitzung, { artikel: [art("1", "Brot")] });
  await anfrage(`/api/listen/${l1.id}/ops`, ben.sitzung, { ops: [haken("1")] });
  assert.equal(zeilen().length, 3);
  assert.ok(!JSON.stringify(zeilen()).includes(l1.id), "Listen-ID steht nicht in der Datenbank");
  assert.equal(await loeschen(ben.sitzung), 200);
  for (const id of [l1.id, l2.id]) {
    const text = JSON.stringify(objekt(id).daten.get("liste"));
    assert.ok(!text.includes("Ben") && !text.includes(ben.nutzer.id));
  }
  const { eintraege } = await anfrage(`/api/listen/${l1.id}/historie`, k.sitzung);
  assert.deepEqual(eintraege.map((e) => verlaufZeile(e).wer), ["Gelöschter Nutzer", "Anna"]);
  assert.deepEqual(personen(await anfrage(`/api/listen/${l1.id}/statistik`, k.sitzung)), [["Anna", 1, 0], ["Gelöschter Nutzer", 0, 1]]);
  assert.deepEqual(zeilen().map((z) => z.nutzer_id), [k.nutzer.id]);
});

test("Listen von früher: Beim nächsten Öffnen eingetragen, schon gelöschte Konten verschwinden", async () => {
  const { k, env, anfrage, zeilen, objekt } = await umgebung();
  const l = await anfrage("/api/listen", k.sitzung, { artikel: [] });
  const daten = objekt(l.id).daten;
  const { gemeldet, ...alt } = listeAendern(daten.get("liste"), [auf("1", "Milch")], Date.now(), konto("weg", "Ben"));
  daten.set("liste", alt);
  k.sqlite.exec("DELETE FROM listen_konten");
  await anfrage(`/api/listen/${l.id}`, k.sitzung);
  assert.ok(!JSON.stringify(daten.get("liste")).includes("Ben"));
  assert.deepEqual(daten.get("liste").gemeldet, [k.nutzer.id]);
  // Danach fragt die Liste die Datenbank nicht mehr
  k.sqlite.exec("DELETE FROM listen_konten");
  await anfrage(`/api/listen/${l.id}`, k.sitzung);
  assert.deepEqual(zeilen(), []);
  assert.ok(env.LISTEN);
});

test("Änderung während der Datenbankabfrage geht nicht verloren", async () => {
  const { k, anfrage, objekt } = await umgebung();
  const l = await anfrage("/api/listen", k.sitzung, { artikel: [] });
  const o = objekt(l.id), { db } = o;
  o.daten.set("liste", { ...o.daten.get("liste"), gemeldet: [] });
  o.db = { prepare: (sql) => ({ bind: (...w) => ({ all: async () => {
    o.db = db;
    await o.bearbeite("ops", { ops: [auf("1", "Milch")], akteur: bestimmeAkteur({ konto: k.nutzer }) });
    return db.prepare(sql).bind(...w).all();
  } }) }) };
  await o.bearbeite("holen", {});
  assert.deepEqual(o.daten.get("liste").artikel.map((a) => a.name), ["Milch"]);
});

test("Fehlt eine Liste oder scheitert sie, ist das Konto trotzdem gelöscht; später wird nachgeholt", async () => {
  const { k, env, anfrage, loeschen, zeilen, objekt } = await umgebung();
  const ben = await k.neuesKonto("Ben"), cem = await k.neuesKonto("Cem");
  const l = await anfrage("/api/listen", ben.sitzung, { artikel: [art("1", "Milch")] });
  const { get } = env.LISTEN;
  env.LISTEN.get = () => { throw new Error("nicht erreichbar"); };
  assert.equal(await loeschen(ben.sitzung), 200);
  assert.equal(zeilen().length, 1);
  env.LISTEN.get = get;
  assert.equal(await loeschen(cem.sitzung), 200);
  assert.ok(!JSON.stringify(objekt(l.id).daten.get("liste")).includes("Ben"));
  assert.equal(zeilen().length, 0);
});

test("Läuft die Liste ab, verschwinden ihre Einträge in der Datenbank", async () => {
  const { k, anfrage, zeilen, objekt } = await umgebung();
  const l = await anfrage("/api/listen", k.sitzung, { artikel: [] });
  const o = objekt(l.id);
  assert.equal(zeilen().length, 1);
  o.daten.set("liste", { ...o.daten.get("liste"), aktualisiert: 0 });
  await o.alarm();
  assert.equal(o.daten.size, 0);
  assert.deepEqual(zeilen(), []);
});
