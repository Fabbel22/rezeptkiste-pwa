// Live-Sync der gemeinsamen Einkaufsliste: Operationen lokal anwenden,
// Server-Antworten übernehmen und das Zusammenspiel mit dem echten Sync-Server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { opsAnwenden, abgleichUebernehmen } from "../src/logik.mjs";

const art = (key, name, checked = false) => ({ key, name, einheit: "", menge: null, checked, quellen: [] });

/* ---------- Operationen ---------- */
test("opsAnwenden: abhaken, ergänzen, entfernen, setzen, leeren", () => {
  let l = [art("a", "Milch"), art("b", "Brot")];
  l = opsAnwenden(l, [{ typ: "haken", key: "a", checked: true }]);
  assert.equal(l[0].checked, true);
  l = opsAnwenden(l, [{ typ: "ergaenzen", artikel: art("c", "Käse") }]);
  assert.deepEqual(l.map((a) => a.key), ["a", "b", "c"]);
  l = opsAnwenden(l, [{ typ: "entfernen", key: "b" }]);
  assert.deepEqual(l.map((a) => a.key), ["a", "c"]);
  l = opsAnwenden(l, [{ typ: "setzen", artikel: [art("x", "Eier")] }]);
  assert.deepEqual(l.map((a) => a.key), ["x"]);
  assert.deepEqual(opsAnwenden(l, [{ typ: "leeren" }]), []);
});

test("opsAnwenden: Ergänzen mit vorhandenem Key ersetzt statt zu verdoppeln", () => {
  const l = opsAnwenden([art("a", "Milch")], [{ typ: "ergaenzen", artikel: art("a", "Hafermilch") }]);
  assert.deepEqual(l.map((a) => a.name), ["Hafermilch"]);
});

test("opsAnwenden: unbekannte oder kaputte Operationen ändern nichts", () => {
  const l = [art("a", "Milch")];
  assert.deepEqual(opsAnwenden(l, [null, 3, { typ: "boom" }, { typ: "ergaenzen", artikel: {} }, { typ: "setzen" }]), l);
  assert.deepEqual(opsAnwenden(null, null), []);
});

test("opsAnwenden verändert die übergebene Liste nicht", () => {
  const l = [art("a", "Milch")];
  const kopie = structuredClone(l);
  opsAnwenden(l, [{ typ: "haken", key: "a", checked: true }, { typ: "entfernen", key: "a" }]);
  assert.deepEqual(l, kopie);
});

/* ---------- Server-Antwort übernehmen ---------- */
const zustand = (ausstehend, artikel = []) => ({ artikel, sync: { listeId: "L1", version: 1, ausstehend } });

test("abgleichUebernehmen: gesendete Ops sind erledigt, Server-Stand gilt", () => {
  const ops = [{ typ: "haken", key: "a", checked: true }];
  const neu = abgleichUebernehmen(zustand(ops), "L1", 1, { version: 2, artikel: [art("a", "Milch", true), art("z", "Zucker")] });
  assert.deepEqual(neu.sync, { listeId: "L1", version: 2, ausstehend: [] });
  assert.deepEqual(neu.artikel.map((a) => a.key), ["a", "z"], "Änderungen der anderen kommen an");
});

test("abgleichUebernehmen: während der Anfrage getippte Änderungen bleiben sichtbar und ausstehend", () => {
  const gesendet = { typ: "haken", key: "a", checked: true };
  const spaeter = { typ: "ergaenzen", artikel: art("k", "Kaffee") };
  const neu = abgleichUebernehmen(zustand([gesendet, spaeter]), "L1", 1, { version: 2, artikel: [art("a", "Milch", true)] });
  assert.deepEqual(neu.sync.ausstehend, [spaeter]);
  assert.deepEqual(neu.artikel.map((a) => a.key), ["a", "k"], "Kaffee verschwindet nicht bis zum nächsten Abgleich");
});

test("abgleichUebernehmen: Antwort einer anderen (verlassenen) Liste wird ignoriert", () => {
  const prev = zustand([], [art("a", "Milch")]);
  assert.equal(abgleichUebernehmen(prev, "ANDERE", 0, { version: 9, artikel: [] }), prev);
  const ohneSync = { artikel: [art("a", "Milch")], sync: null };
  assert.equal(abgleichUebernehmen(ohneSync, "L1", 0, { version: 9, artikel: [] }), ohneSync);
});

test("abgleichUebernehmen: kaputte Server-Antwort löscht die Liste nicht", () => {
  const prev = zustand([], [art("a", "Milch")]);
  assert.equal(abgleichUebernehmen(prev, "L1", 0, { fehler: "x" }), prev);
  assert.equal(abgleichUebernehmen(prev, "L1", 0, null), prev);
});

/* ---------- Zusammenspiel mit dem echten Sync-Server ---------- */
let server, basis, ordner;

before(async () => {
  ordner = await mkdtemp(path.join(tmpdir(), "rezeptkiste-sync-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  basis = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [new URL("../server/rezeptkiste-sync.js", import.meta.url).pathname], {
    env: { ...process.env, PORT: String(port), DATEN_DATEI: path.join(ordner, "listen.json") },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((ok, fehler) => {
    server.stdout.on("data", (d) => { if (String(d).includes("läuft")) ok(); });
    server.on("exit", (code) => fehler(new Error("Sync-Server beendet mit Code " + code)));
  });
});

after(async () => {
  server.kill();
  await rm(ordner, { recursive: true, force: true });
});

const anfrage = async (pfad, body) => {
  const res = await fetch(basis + pfad, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
};

// Ein simuliertes Gerät: hält lokalen Zustand wie die App und gleicht wie abgleichen() ab
function geraet(listeId, artikel) {
  let st = { artikel, sync: { listeId, version: 1, ausstehend: [] } };
  return {
    get artikel() { return st.artikel; },
    get ausstehend() { return st.sync.ausstehend; },
    mutiere(ops) {
      st = { ...st, artikel: opsAnwenden(st.artikel, ops), sync: { ...st.sync, ausstehend: [...st.sync.ausstehend, ...ops] } };
    },
    async abgleichen() {
      const s = st.sync;
      const anzahl = s.ausstehend.length;
      const { json } = anzahl
        ? await anfrage(`/api/listen/${s.listeId}/ops`, { ops: s.ausstehend })
        : await anfrage(`/api/listen/${s.listeId}`);
      st = abgleichUebernehmen(st, s.listeId, anzahl, json);
    },
  };
}

test("Server: zwei Geräte tippen gleichzeitig – keine Änderung geht verloren", async () => {
  const start = [art("milch", "Milch"), art("brot", "Brot"), art("eier", "Eier")];
  const { json: neu } = await anfrage("/api/listen", { artikel: start });
  assert.equal(neu.version, 1);

  const laden = geraet(neu.id, neu.artikel);
  const zuhause = geraet(neu.id, neu.artikel);

  // Beide ändern offline/gleichzeitig, bevor einer abgleicht
  laden.mutiere([{ typ: "haken", key: "milch", checked: true }]);
  laden.mutiere([{ typ: "haken", key: "brot", checked: true }]);
  zuhause.mutiere([{ typ: "ergaenzen", artikel: art("kaffee", "Kaffee") }]);
  zuhause.mutiere([{ typ: "entfernen", key: "eier" }]);

  await laden.abgleichen();
  await zuhause.abgleichen();
  await laden.abgleichen(); // holt den Stand von zuhause

  const erwartet = [["milch", true], ["brot", true], ["kaffee", false]];
  for (const g of [laden, zuhause]) {
    assert.deepEqual(g.artikel.map((a) => [a.key, a.checked]), erwartet);
    assert.deepEqual(g.ausstehend, []);
  }
  const { json: stand } = await anfrage(`/api/listen/${neu.id}`);
  assert.equal(stand.version, 3);
  assert.deepEqual(stand.artikel.map((a) => [a.key, a.checked]), erwartet);
});

test("Server: erneut gesendete Ops (Antwort ging verloren) erzeugen keine Duplikate", async () => {
  const { json: neu } = await anfrage("/api/listen", { artikel: [art("a", "Milch")] });
  const ops = [{ typ: "ergaenzen", artikel: art("k", "Kaffee") }, { typ: "haken", key: "a", checked: true }];
  await anfrage(`/api/listen/${neu.id}/ops`, { ops });
  const { json } = await anfrage(`/api/listen/${neu.id}/ops`, { ops });
  assert.deepEqual(json.artikel.map((a) => [a.key, a.checked]), [["a", true], ["k", false]]);
});

test("Server: Client- und Server-Logik kommen zum gleichen Ergebnis", async () => {
  const start = [art("a", "Milch"), art("b", "Brot")];
  const ops = [
    { typ: "haken", key: "a", checked: true },
    { typ: "ergaenzen", artikel: art("c", "Käse") },
    { typ: "entfernen", key: "b" },
    { typ: "ergaenzen", artikel: art("a", "Hafermilch") },
    { typ: "haken", key: "c", checked: true },
  ];
  const { json: neu } = await anfrage("/api/listen", { artikel: start });
  const { json } = await anfrage(`/api/listen/${neu.id}/ops`, { ops });
  assert.deepEqual(json.artikel, opsAnwenden(start, ops));
});

test("Server: unbekannte Liste antwortet 404, die App behält ihren Stand", async () => {
  const { status, json } = await anfrage("/api/listen/gibtsnicht");
  assert.equal(status, 404);
  const prev = zustand([], [art("a", "Milch")]);
  assert.equal(abgleichUebernehmen(prev, "L1", 0, json), prev);
});
