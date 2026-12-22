// Rezept-Abgleich über das Konto: zwei Geräte (abgleich.mjs) gegen den echten Worker-Code.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { kontoUmgebung } from "./d1-attrappe.mjs";
import { bearbeiteAnfrage } from "../worker/app.mjs";
import { MAX_AENDERUNGEN, SEITE_REZEPTE } from "../worker/rezepte.mjs";
import { abgleichen, leererStand, loeschungMerken, fingerabdruck } from "../src/abgleich.mjs";
import { leeresRezept, normalisiereRezept, migriereDaten } from "../src/logik.mjs";

let env;
beforeEach(async () => { env = await kontoUmgebung("Anna"); });

const APP = "https://fabbel22.github.io";
async function http(token, pfad, body) {
  const res = await bearbeiteAnfrage(new Request("https://sync.test" + pfad, {
    method: body ? "POST" : "GET",
    headers: { Origin: APP, ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }), env);
  return { status: res.status, daten: await res.json() };
}

const rezept = (titel, mehr = {}) => normalisiereRezept({
  ...leeresRezept(), titel, zutaten: [{ id: "z-" + Math.random(), menge: 200, einheit: "g", name: "Mehl" }],
  schritte: ["Rühren."], ...mehr,
});

function geraet(name, rezepte = [], { token = env.sitzung } = {}) {
  const g = {
    rezepte, kategorien: [], stand: { ...leererStand(), aktiv: true }, anfragen: 0, pausiert: false, token,
    voll: false, zwischendurch: null,
    async sync() {
      return abgleichen({
        geraet: name,
        anfrage: async (pfad, body) => {
          g.anfragen++;
          const r = await http(g.token, pfad, body);
          if (r.status !== 200) throw Object.assign(new Error(r.daten.fehler), { status: r.status });
          if (g.zwischendurch) g.zwischendurch(body);
          return structuredClone(r.daten);
        },
        lesen: () => ({ rezepte: g.rezepte, kategorien: g.kategorien, stand: g.stand }),
        schreiben: ({ rezepte: r, kategorien: k, stand }) => {
          if (g.voll && r) return false;
          if (r) g.rezepte = r;
          if (k) g.kategorien = k;
          g.stand = stand;
          return true;
        },
        pausiert: () => g.pausiert,
      });
    },
    titel: () => g.rezepte.map((r) => r.titel).sort(),
    aendern: (id, felder) => { g.rezepte = g.rezepte.map((r) => (r.id === id ? { ...r, ...felder } : r)); },
    loeschen: (id) => { g.rezepte = g.rezepte.filter((r) => r.id !== id); g.stand = loeschungMerken(g.stand, id); },
  };
  return g;
}

async function zweiGeraete(...titel) {
  const handy = geraet("Handy", titel.map((t) => rezept(t)));
  const pc = geraet("PC");
  await handy.sync();
  await pc.sync();
  return [handy, pc];
}

test("Rezepte und Kategorien kommen auf dem zweiten Gerät an", async () => {
  const handy = geraet("Handy", [rezept("Pfannkuchen"), rezept("Suppe")]);
  handy.kategorien = ["Frühstück"];
  const pc = geraet("PC", [rezept("Kuchen")]);
  pc.kategorien = ["Backen"];
  await handy.sync();
  await pc.sync();
  await handy.sync();
  assert.deepEqual(pc.titel(), ["Kuchen", "Pfannkuchen", "Suppe"]);
  assert.deepEqual(handy.titel(), pc.titel());
  assert.deepEqual([...handy.kategorien].sort(), ["Backen", "Frühstück"]);
  assert.deepEqual([...pc.kategorien].sort(), ["Backen", "Frühstück"]);
});

test("ohne Änderungen wird nichts gesendet und nichts neu geschrieben", async () => {
  const [handy, pc] = await zweiGeraete("Suppe");
  const vorher = [handy.rezepte, pc.rezepte];
  handy.anfragen = pc.anfragen = 0;
  await handy.sync();
  await pc.sync();
  assert.deepEqual([handy.anfragen, pc.anfragen], [1, 1]);
  assert.equal(handy.rezepte, vorher[0]);
  assert.equal(pc.rezepte, vorher[1]);
});

test("Änderungen und Löschungen wandern mit", async () => {
  const [handy, pc] = await zweiGeraete("Suppe", "Salat");
  const [suppe, salat] = handy.rezepte;
  handy.aendern(suppe.id, { bewertung: 5 });
  handy.loeschen(salat.id);
  await handy.sync();
  await pc.sync();
  assert.deepEqual(pc.titel(), ["Suppe"]);
  assert.equal(pc.rezepte[0].bewertung, 5);
});

test("auf beiden Geräten geändert: Server-Fassung bleibt, die andere wird zur Kopie", async () => {
  const [handy, pc] = await zweiGeraete("Suppe");
  const id = handy.rezepte[0].id;
  handy.aendern(id, { beschreibung: "vom Handy" });
  pc.aendern(id, { beschreibung: "vom PC" });
  await handy.sync();
  const bericht = await pc.sync();
  assert.equal(bericht.kopien, 1);
  await handy.sync();
  for (const g of [handy, pc]) {
    assert.deepEqual(g.titel(), ["Suppe", "Suppe (Kopie von PC)"]);
    assert.equal(g.rezepte.find((r) => r.id === id).beschreibung, "vom Handy");
    assert.equal(g.rezepte.find((r) => r.id !== id).beschreibung, "vom PC");
  }
});

test("gelöscht gegen geändert: die Änderung gewinnt, in beiden Reihenfolgen", async () => {
  for (const zuerst of ["loeschen", "aendern"]) {
    env = await kontoUmgebung("Anna");
    const [handy, pc] = await zweiGeraete("Suppe");
    const id = handy.rezepte[0].id;
    handy.loeschen(id);
    pc.aendern(id, { bewertung: 4 });
    const folge = zuerst === "loeschen" ? [handy, pc, handy] : [pc, handy, pc];
    for (const g of folge) await g.sync();
    for (const g of [handy, pc]) {
      assert.deepEqual(g.titel(), ["Suppe"], zuerst + " zuerst");
      assert.equal(g.rezepte[0].bewertung, 4);
    }
  }
});

test("fehlende Rezepte ohne bewusstes Löschen werden neu geholt, nie auf dem Server gelöscht", async () => {
  const [handy, pc] = await zweiGeraete("Suppe", "Salat");
  handy.rezepte = []; // z. B. Speicher geleert oder unlesbar
  await handy.sync();
  await pc.sync();
  assert.deepEqual(handy.titel(), ["Salat", "Suppe"]);
  assert.deepEqual(pc.titel(), ["Salat", "Suppe"]);
});

test("dasselbe Rezept auf beiden Geräten einzeln angelegt erscheint nicht doppelt", async () => {
  const handy = geraet("Handy", [rezept("Suppe", { erstellt: 1 })]);
  const pc = geraet("PC", [rezept("Suppe", { erstellt: 2 })]);
  await handy.sync();
  await pc.sync();
  await handy.sync();
  assert.deepEqual([handy.titel(), pc.titel()], [["Suppe"], ["Suppe"]]);
  assert.equal(handy.rezepte[0].id, pc.rezepte[0].id);
});

test("viele Rezepte gehen in Paketen und Seiten hin und zurück", async () => {
  const anzahl = SEITE_REZEPTE * 2 + MAX_AENDERUNGEN + 3;
  const [handy, pc] = await zweiGeraete(...Array.from({ length: anzahl }, (_, i) => "Rezept " + i));
  assert.equal(pc.rezepte.length, anzahl);
  assert.equal(handy.rezepte.length, anzahl);
});

test("während des Bearbeitens ruht der Abgleich, danach entsteht bei Bedarf eine Kopie", async () => {
  const [handy, pc] = await zweiGeraete("Suppe");
  const id = handy.rezepte[0].id;
  handy.aendern(id, { beschreibung: "neu vom Handy" });
  await handy.sync();
  pc.pausiert = true;
  assert.equal((await pc.sync()).status, "pausiert");
  pc.pausiert = false;
  pc.aendern(id, { beschreibung: "aus dem offenen Formular" });
  assert.equal((await pc.sync()).kopien, 1);
});

test("Änderung, während gerade gesendet wird, geht nicht verloren", async () => {
  const [handy, pc] = await zweiGeraete("Suppe");
  const id = handy.rezepte[0].id;
  handy.aendern(id, { bewertung: 1 });
  handy.zwischendurch = (body) => { if (body) { handy.zwischendurch = null; handy.aendern(id, { bewertung: 2 }); } };
  await handy.sync();
  await pc.sync();
  assert.equal(pc.rezepte[0].bewertung, 2);
  assert.equal(pc.rezepte.length, 1);
});

test("voller Speicher: Lesezeichen bleibt stehen, später kommt alles an", async () => {
  const [handy, pc] = await zweiGeraete("Suppe");
  handy.rezepte = [...handy.rezepte, rezept("Salat")];
  await handy.sync();
  pc.voll = true;
  assert.equal((await pc.sync()).status, "speicherVoll");
  pc.voll = false;
  await pc.sync();
  assert.deepEqual(pc.titel(), ["Salat", "Suppe"]);
});

test("anderes Konto auf demselben Gerät: nichts wird ungefragt hochgeladen", async () => {
  const [handy] = await zweiGeraete("Annas Suppe");
  const ben = await env.neuesKonto("Ben");
  handy.token = ben.sitzung;
  assert.equal((await handy.sync()).status, "anderesKonto");
  assert.equal(handy.stand.aktiv, null);
  assert.equal((await http(ben.sitzung, "/api/sync?seit=0")).daten.rezepte.length, 0);
});

test("ohne Anmeldung 401, fremde Konten sehen nichts und überschreiben nichts", async () => {
  const [handy] = await zweiGeraete("Suppe");
  assert.equal((await http("", "/api/sync?seit=0")).status, 401);
  assert.equal((await http("", "/api/sync", { aenderungen: [] })).status, 401);
  const ben = await env.neuesKonto("Ben");
  const id = handy.rezepte[0].id;
  await http(ben.sitzung, "/api/sync", { aenderungen: [{ id, basis: 0, daten: rezept("Bens") }] });
  const annas = (await http(env.sitzung, "/api/sync?seit=0")).daten.rezepte;
  assert.deepEqual(annas.map((r) => r.daten.titel), ["Suppe"]);
});

test("zu große Rezepte werden einzeln abgewiesen, die übrigen gehen durch", async () => {
  const handy = geraet("Handy", [rezept("Riesig", { beschreibung: "x".repeat(700_000) }), rezept("Klein")]);
  const bericht = await handy.sync();
  assert.equal(bericht.abgewiesen.length, 1);
  assert.deepEqual((await http(env.sitzung, "/api/sync?seit=0")).daten.rezepte.map((r) => r.daten.titel), ["Klein"]);
});

test("Konto löschen entfernt auch die Rezepte auf dem Server", async () => {
  const ben = await env.neuesKonto("Ben");
  const g = geraet("Handy", [rezept("Suppe")], { token: ben.sitzung });
  g.kategorien = ["Abend"];
  await g.sync();
  await env.konto("DELETE", "", { token: ben.sitzung });
  for (const t of ["rezepte", "kategorien"]) {
    assert.equal(env.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE kiste_id = ?`).get(ben.nutzer.id).n, 0, t);
  }
});

test("Fingerabdruck bleibt nach Speichern und Neuladen gleich (sonst ständiges Hochladen)", () => {
  const r = rezept("Suppe", { schritte: ["Mehl rühren."], schrittZutaten: [], naehrwerte: { proPortion: { kcal: 1 } } });
  const geladen = migriereDaten({ rezepte: JSON.stringify([r]) }).daten.rezepte[0];
  assert.equal(fingerabdruck(geladen), fingerabdruck(r));
  const nochmal = migriereDaten({ rezepte: JSON.stringify([geladen]) }).daten.rezepte[0];
  assert.equal(fingerabdruck(nochmal), fingerabdruck(r));
});
