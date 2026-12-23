// Einkaufslisten über das Konto: zwei Geräte gegen den echten Worker-Code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AUFBEWAHRUNG_MS, istAbgelaufen } from "../server/kern.mjs";
import { bearbeiteAnfrage, ListenLogik } from "../worker/app.mjs";
import { bearbeiteKonto } from "../worker/konto.mjs";
import {
  abgleichUebernehmen, backupZusammenfuehren, listeAktivSetzen, listeAktualisieren, listeMitOps, migriereDaten, neueEinkaufsliste,
} from "../src/logik.mjs";
import { austragenMerken, istGeteilt, listenAbgleichen, listenLoesen, neueId, offenSchluessel } from "../src/listen-abgleich.mjs";
import { kontoUmgebung } from "./d1-attrappe.mjs";

const auf = (name) => ({ typ: "ergaenzen", artikel: { key: name, name } });
const namen = (l) => l.artikel.map((a) => a.name);

async function umgebung() {
  const k = await kontoUmgebung("Anna");
  const objekte = new Map();
  const env = { DB: k.DB };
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
  env.LISTEN = { idFromName: (n) => "do-" + n, idFromString: (s) => s, get: objekt };
  const anfrage = async (token, pfad, body) => {
    const res = await bearbeiteAnfrage(new Request("https://sync.test" + pfad, {
      headers: { Authorization: "Bearer " + token }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    }), env);
    const json = await res.json();
    if (!res.ok) throw Object.assign(new Error(json.fehler), { status: res.status });
    return json;
  };
  const kontoLoeschen = (token) => bearbeiteKonto(new Request("https://sync.test/api/konto", {
    method: "DELETE", headers: { Authorization: "Bearer " + token },
  }), env);

  /** Ein Gerät mit eigenem Speicher. `stoerung(pfad)` darf vor oder nach der Anfrage werfen. */
  const geraet = (token) => {
    const g = {
      token, einkauf: { listen: [] }, angelegt: 0, vorher: null, nachher: null,
      aendern(fn) { g.einkauf = JSON.parse(JSON.stringify(fn(g.einkauf))); },
      neu(name, ...artikel) { const l = neueEinkaufsliste(name); g.aendern((e) => ({ ...e, listen: [...e.listen, l] })); g.ops(name, ...artikel.map(auf)); },
      liste: (name) => g.einkauf.listen.find((l) => l.name === name),
      namen: () => g.einkauf.listen.map((l) => l.name).sort(),
      feld(name, felder) { g.aendern((e) => listeAktualisieren(e, g.liste(name).id, (l) => ({ ...l, ...felder }))); },
      ops(name, ...ops) { g.aendern((e) => listeAktualisieren(e, g.liste(name).id, (l) => listeMitOps(l, ops))); },
      loeschen(name) { const l = g.liste(name); g.aendern((e) => ({ ...austragenMerken(e, l), listen: e.listen.filter((x) => x.id !== l.id) })); },
      abgleich: () => listenAbgleichen({
        anfrage: async (p, b) => {
          if (g.vorher) await g.vorher(p);
          const r = await anfrage(g.token, p, b);
          if (g.nachher) await g.nachher(p);
          return r;
        },
        lesen: () => g.einkauf, schreiben: (fn) => g.aendern(fn), angelegt: () => { g.angelegt++; },
      }),
      /** Einträge aller Listen wie useEinkaufSync */
      async eintraege() {
        for (const { id, sync } of g.einkauf.listen) {
          const ops = sync.ausstehend;
          const r = await anfrage(g.token, "/api/listen/" + sync.listeId + (ops.length ? "/ops" : ""), ops.length ? { ops } : undefined);
          g.aendern((e) => listeAktualisieren(e, id, (l) => abgleichUebernehmen(l, sync.listeId, ops.length, r)));
        }
      },
      async alles() { await g.abgleich(); await g.eintraege(); },
    };
    return g;
  };
  return { k, env, anfrage, geraet, kontoLoeschen, objekt: (id) => objekt("do-" + id),
    zeilen: () => k.sqlite.prepare("SELECT * FROM konto_listen").all() };
}

test("Eigene Listen erscheinen mit Einträgen auf dem zweiten Gerät, in beide Richtungen", async () => {
  const { k, geraet } = await umgebung();
  const a = geraet(k.sitzung), b = geraet(k.sitzung);
  a.neu("Woche", "Milch");
  a.neu("Baumarkt", "Dübel");
  b.neu("Grillen", "Kohle");
  await a.alles(); await b.alles(); await a.alles();
  assert.deepEqual(a.namen(), ["Baumarkt", "Grillen", "Woche"]);
  assert.deepEqual(b.namen(), a.namen());
  assert.deepEqual(namen(b.liste("Woche")), ["Milch"]);
  assert.ok(!istGeteilt(b.liste("Woche")));
  assert.equal(a.angelegt, 2);
  b.ops("Woche", auf("Brot"), { typ: "haken", key: "Milch", checked: true });
  await b.eintraege(); await a.eintraege();
  assert.deepEqual(a.liste("Woche").artikel.map((x) => [x.name, x.checked]), [["Milch", true], ["Brot", false]]);
  assert.equal(offenSchluessel(a.einkauf), "");
  const stand = a.einkauf;
  await a.abgleich();
  assert.deepEqual(a.einkauf, stand);
});

test("Name und aktiv/inaktiv gelten überall; verschiedene Felder überschreiben sich nicht", async () => {
  const { k, geraet } = await umgebung();
  const a = geraet(k.sitzung), b = geraet(k.sitzung);
  a.neu("Woche"); a.neu("Fest");
  await a.alles(); await b.alles();
  a.feld("Woche", { name: "Samstag" });
  b.aendern((e) => listeAktivSetzen(e, b.liste("Woche").id, false));
  await a.abgleich(); await b.abgleich(); await a.abgleich();
  for (const g of [a, b]) {
    assert.deepEqual(g.namen(), ["Fest", "Samstag"]);
    assert.equal(g.liste("Samstag").inaktiv, true);
    assert.equal(g.liste("Fest").inaktiv, undefined);
  }
  b.aendern((e) => listeAktivSetzen(e, b.liste("Samstag").id, true));
  await b.abgleich(); await a.abgleich();
  assert.equal(a.liste("Samstag").inaktiv, undefined);
});

test("Löschen gilt auf allen Geräten, die eigene Liste verschwindet auch vom Server", async () => {
  const { k, geraet, objekt, zeilen } = await umgebung();
  const a = geraet(k.sitzung), b = geraet(k.sitzung);
  a.neu("Woche", "Milch"); a.neu("Fest");
  await a.alles(); await b.alles();
  const id = a.liste("Woche").sync.listeId;
  b.loeschen("Woche");
  await b.abgleich(); await a.abgleich();
  assert.deepEqual([a.namen(), b.namen()], [["Fest"], ["Fest"]]);
  assert.equal(objekt(id).daten.size, 0);
  assert.equal(zeilen().length, 1);
  assert.deepEqual(b.einkauf.konto.austragen, []);
});

test("Verbindung bricht beim Anlegen ab: keine doppelte Liste, nichts geht verloren", async () => {
  const { k, geraet } = await umgebung();
  const a = geraet(k.sitzung), b = geraet(k.sitzung);
  a.neu("Woche", "Milch");
  const bricht = (p) => { if (p !== "/api/konto-listen") throw new Error("Zeitüberschreitung"); };
  a.vorher = bricht;
  await assert.rejects(a.abgleich());
  a.vorher = null; a.nachher = bricht;
  a.ops("Woche", auf("Brot"));
  await assert.rejects(a.abgleich()); // kam an, Antwort ging verloren
  a.nachher = null;
  a.ops("Woche", auf("Käse"));
  await a.alles(); await b.alles();
  assert.deepEqual(b.namen(), ["Woche"]);
  assert.deepEqual(namen(b.liste("Woche")), ["Milch", "Brot", "Käse"]);
  assert.deepEqual(namen(a.liste("Woche")), ["Milch", "Brot", "Käse"]);
});

test("Änderungen während der Anfrage bleiben: Eintrag, Name, Löschen", async () => {
  const { k, geraet } = await umgebung();
  const a = geraet(k.sitzung), b = geraet(k.sitzung);
  a.neu("Woche", "Milch"); a.neu("Weg");
  a.nachher = (p) => { if (p.endsWith(a.liste("Woche")?.sync?.listeId)) { a.nachher = null; a.ops("Woche", auf("Brot")); a.feld("Woche", { name: "Neu" }); } };
  await a.alles();
  assert.deepEqual(namen(a.liste("Neu")), ["Milch", "Brot"]);
  a.nachher = () => { a.nachher = null; a.loeschen("Weg"); };
  await a.abgleich();
  assert.deepEqual(a.namen(), ["Neu"]);
  await a.alles(); await b.alles();
  assert.deepEqual(b.namen(), ["Neu"]);
  assert.deepEqual(namen(b.liste("Neu")), ["Milch", "Brot"]);
});

test("Schon geteilte Liste auf zwei eigenen Geräten: ein Eintrag im Konto, der Name gleicht sich an", async () => {
  const { k, anfrage, geraet, zeilen } = await umgebung();
  const a = geraet(k.sitzung), b = geraet(k.sitzung);
  const { id } = await anfrage(k.sitzung, "/api/listen", { artikel: [{ key: "1", name: "Milch" }] });
  const sync = { listeId: id, version: 1, ausstehend: [] };
  a.aendern(() => ({ listen: [neueEinkaufsliste("Familie", { sync })] }));
  b.aendern(() => ({ listen: [neueEinkaufsliste("Gemeinsame Liste", { sync })] }));
  await a.alles(); await b.alles();
  assert.deepEqual(b.namen(), ["Familie"]);
  assert.ok(istGeteilt(b.liste("Familie")));
  assert.equal(zeilen().length, 1);
});

test("Geteilte Liste: Löschen nimmt sie nur aus dem eigenen Konto, erst danach läuft die Frist", async () => {
  const { k, geraet, objekt } = await umgebung();
  const ben = await k.neuesKonto("Ben");
  const a = geraet(k.sitzung), b = geraet(ben.sitzung);
  a.neu("Woche", "Milch");
  await a.alles();
  const { listeId } = a.liste("Woche").sync;
  // Ben ist schon mit dem Code dabei, bevor Annas „geteilt“ gemeldet ist
  b.aendern((e) => ({ ...e, listen: [neueEinkaufsliste("Bei Ben", { sync: { listeId, version: 0, ausstehend: [] } })] }));
  await b.alles();
  assert.deepEqual(namen(b.liste("Bei Ben")), ["Milch"]);
  a.loeschen("Woche");
  await a.abgleich(); await b.alles();
  assert.deepEqual(b.namen(), ["Bei Ben"]);
  const alt = Date.now() + 2 * AUFBEWAHRUNG_MS;
  assert.equal(istAbgelaufen(objekt(listeId).daten.get("liste"), alt), false);
  b.loeschen("Bei Ben");
  await b.abgleich();
  assert.equal(istAbgelaufen(objekt(listeId).daten.get("liste"), alt), true);
  assert.equal(istAbgelaufen(objekt(listeId).daten.get("liste")), false);
});

test("Freigeben: aus einer eigenen wird auf allen Geräten eine geteilte Liste", async () => {
  const { k, geraet } = await umgebung();
  const a = geraet(k.sitzung), b = geraet(k.sitzung);
  a.neu("Woche");
  await a.alles(); await b.alles();
  a.aendern((e) => listeAktualisieren(e, a.liste("Woche").id, ({ sync: { privat, ...sync }, ...l }) => ({ ...l, sync })));
  await a.abgleich(); await b.abgleich();
  assert.ok(istGeteilt(b.liste("Woche")));
  assert.equal(offenSchluessel(b.einkauf), "");
});

test("Anderes Konto auf dem Gerät: nichts wird vermischt", async () => {
  const { k, geraet, zeilen } = await umgebung();
  const ben = await k.neuesKonto("Ben");
  const a = geraet(k.sitzung);
  a.neu("Woche", "Milch");
  await a.alles();
  a.token = ben.sitzung;
  assert.deepEqual(await a.abgleich(), { anderesKonto: ben.nutzer.id });
  assert.equal(zeilen().length, 1);
  a.aendern(listenLoesen); // danach fragt die App, bevor sie die Kopie ins neue Konto übernimmt
  await a.alles();
  assert.equal(new Set(zeilen().map((z) => z.liste_id)).size, 2);
});

test("Konto löschen: eigene Listen sind weg, geteilte bleiben für die anderen", async () => {
  const { k, geraet, objekt, zeilen, kontoLoeschen } = await umgebung();
  const ben = await k.neuesKonto("Ben");
  const a = geraet(k.sitzung), b = geraet(ben.sitzung);
  b.neu("Privat", "Geheim"); b.neu("Familie", "Milch");
  b.aendern((e) => e);
  await b.alles();
  const privat = b.liste("Privat").sync.listeId, familie = b.liste("Familie").sync.listeId;
  a.aendern(() => ({ listen: [neueEinkaufsliste("Familie", { sync: { listeId: familie, version: 0, ausstehend: [] } })] }));
  await a.alles();
  assert.equal((await kontoLoeschen(ben.sitzung)).status, 200);
  assert.equal(objekt(privat).daten.size, 0);
  assert.deepEqual(zeilen().map((z) => [z.nutzer_id, z.liste_id]), [[k.nutzer.id, familie]]);
  assert.deepEqual(namen(objekt(familie).daten.get("liste")), ["Milch"]);
  assert.ok(!JSON.stringify(objekt(familie).daten.get("liste")).includes("Ben"));
});

test("Server: fremde und abgelaufene Listen, ungültige IDs, ohne Anmeldung", async () => {
  const { k, anfrage, geraet, zeilen } = await umgebung();
  const ben = await k.neuesKonto("Ben");
  const a = geraet(k.sitzung);
  a.neu("Woche", "Milch");
  await a.alles();
  const { listeId } = a.liste("Woche").sync;
  await assert.rejects(anfrage(ben.sitzung, "/api/konto-listen/" + listeId, { artikel: [], name: "Meins" }), { status: 409 });
  assert.equal(zeilen().length, 1);
  const weg = neueId();
  const r = await anfrage(ben.sitzung, "/api/konto-listen", { aenderungen: [{ listeId: weg, eintragen: true, name: "Alt" }] });
  assert.deepEqual([r.listen, r.fehlt], [[], [weg]]);
  await assert.rejects(anfrage(ben.sitzung, "/api/konto-listen/a%20b", {}), { status: 404 });
  await assert.rejects(anfrage("falsch", "/api/konto-listen"), { status: 401 });
  assert.match(weg, /^[A-Za-z0-9_-]{12}$/);
});

test("Speichern, Laden und Backup", async () => {
  const { k, geraet } = await umgebung();
  const a = geraet(k.sitzung);
  a.neu("Woche", "Milch");
  await a.alles();
  const geladen = migriereDaten({ einkauf: JSON.stringify(a.einkauf) }).daten.einkauf;
  assert.deepEqual(geladen, a.einkauf);
  const backup = { rezepte: [], einkauf: structuredClone(a.einkauf) };
  a.loeschen("Woche");
  await a.alles();
  a.aendern((e) => backupZusammenfuehren({ rezepte: [], einkauf: e }, backup).einkauf);
  await a.alles();
  assert.deepEqual(namen(a.liste("Woche")), ["Milch"]);
  assert.equal(a.angelegt, 2);
});
