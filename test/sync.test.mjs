// Live-Sync der gemeinsamen Einkaufsliste: Operationen lokal anwenden,
// Server-Antworten übernehmen und das Zusammenspiel mit beiden Sync-Servern
// (Node-Server in server/ und Cloudflare Worker in worker/).
import { fileURLToPath } from "node:url";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { opsAnwenden, abgleichUebernehmen, zutatenHinzufuegenOps } from "../src/logik.mjs";
import { bearbeiteAnfrage, ListenLogik } from "../worker/app.mjs";
import { kontoUmgebung } from "./d1-attrappe.mjs";
import { AUFBEWAHRUNG_MS } from "../server/kern.mjs";

const art = (key, name, checked = false) => ({ key, name, einheit: "", menge: null, notiz: "", kategorie: "", checked, quellen: [] });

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

test("opsAnwenden: Ergänzen mit vorhandenem Key ersetzt an gleicher Stelle statt zu verdoppeln", () => {
  const l = opsAnwenden([art("a", "Milch"), art("b", "Brot")], [{ typ: "ergaenzen", artikel: art("a", "Hafermilch") }]);
  assert.deepEqual(l.map((a) => a.name), ["Hafermilch", "Brot"]);
});

test("opsAnwenden: Ändern setzt nur Name, Menge, Einheit, Notiz und Quellen", () => {
  const l = opsAnwenden([art("a", "Mehl", true)], [{ typ: "aendern", key: "a", felder: {
    menge: 500, einheit: "g", notiz: "Type 550", key: "hack", checked: false,
  } }]);
  assert.deepEqual(l, [{ ...art("a", "Mehl", true), menge: 500, einheit: "g", notiz: "Type 550" }]);
  // Leerer Name wird nicht übernommen, unbekannter Key ändert nichts
  assert.deepEqual(opsAnwenden(l, [{ typ: "aendern", key: "a", felder: { name: "" } }]), l);
  assert.deepEqual(opsAnwenden(l, [{ typ: "aendern", key: "x", felder: { name: "Zucker" } }]), l);
  assert.deepEqual(opsAnwenden(l, [{ typ: "aendern", key: "a" }]), l);
});

test("zutatenHinzufuegenOps: gleiche Zutat wird aufaddiert und wieder offen, neue ergänzt", () => {
  const liste = [{ ...art("mehl|g", "Mehl", true), einheit: "g", menge: 200, quellen: ["Brot"] }, art("salz|", "Salz")];
  const neue = [
    { ...art("mehl|g", "Mehl"), einheit: "g", menge: 300, quellen: ["Kuchen"] },
    { ...art("salz|", "Salz"), quellen: ["Kuchen"] },
    { ...art("eier|", "Eier"), menge: 3, quellen: ["Kuchen"] },
  ];
  const ergebnis = opsAnwenden(liste, zutatenHinzufuegenOps(liste, neue));
  assert.deepEqual(ergebnis.map((a) => [a.key, a.menge, a.checked, a.quellen]), [
    ["mehl|g", 500, false, ["Brot", "Kuchen"]],
    ["salz|", null, false, ["Kuchen"]],
    ["eier|", 3, false, ["Kuchen"]],
  ]);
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

/* ---------- Zusammenspiel mit den echten Sync-Servern ---------- */
const NODE_SERVER = fileURLToPath(new URL("../server/rezeptkiste-sync.mjs", import.meta.url));

// Startet den Node-Server auf einem freien Port; liefert { basis, prozess }
async function starteNodeServer(datei) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const prozess = spawn(process.execPath, [NODE_SERVER], {
    env: { ...process.env, PORT: String(port), DATEN_DATEI: datei },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((ok, fehler) => {
    prozess.stdout.on("data", (d) => { if (String(d).includes("läuft")) ok(); });
    prozess.on("exit", (code) => fehler(new Error("Sync-Server beendet mit Code " + code)));
  });
  return { basis: `http://127.0.0.1:${port}`, prozess };
}

// Nachbau der Durable-Object-Umgebung von Cloudflare im Speicher: pro Liste ein
// Objekt mit eigenem Speicher, Aufrufe nacheinander wie bei echten Durable Objects
function cloudflareAttrappe() {
  const objekte = new Map();
  const objekt = (name) => {
    if (!objekte.has(name)) {
      const daten = new Map();
      const storage = {
        alarm: null,
        async get(k) { return structuredClone(daten.get(k)); },
        async put(k, v) { daten.set(k, structuredClone(v)); },
        async deleteAll() { daten.clear(); storage.alarm = null; },
        async setAlarm(t) { storage.alarm = t; },
      };
      const logik = new ListenLogik({ storage });
      let kette = Promise.resolve();
      const nacheinander = (f) => (kette = kette.then(f, f));
      objekte.set(name, { storage, logik, stub: { bearbeite: (a, d) => nacheinander(() => logik.bearbeite(a, d)) } });
    }
    return objekte.get(name);
  };
  const env = { LISTEN: { idFromName: (n) => n, get: (n) => objekt(n).stub } };
  return { env, objekt, objekte };
}

const mitSitzung = (url, init = {}, token) =>
  new Request(url, { ...init, headers: { ...(init.headers || {}), Authorization: "Bearer " + token } });

const backends = {
  "Node-Server": async () => {
    const ordner = await mkdtemp(path.join(tmpdir(), "rezeptkiste-sync-"));
    const { basis, prozess } = await starteNodeServer(path.join(ordner, "listen.json"));
    return {
      fetch: (pfad, init) => fetch(basis + pfad, init),
      stop: async () => { prozess.kill(); await rm(ordner, { recursive: true, force: true }); },
    };
  },
  // Der Worker verlangt eine Sitzung; der Test meldet sich vorher an und schickt sie immer mit
  "Cloudflare-Worker": async () => {
    const { env } = cloudflareAttrappe();
    const k = await kontoUmgebung();
    Object.assign(env, { DB: k.DB });
    return { fetch: (pfad, init) => bearbeiteAnfrage(mitSitzung("https://sync.test" + pfad, init, k.sitzung), env), stop: async () => {} };
  },
};
// Optional gegen einen laufenden Server, z. B. `npx wrangler dev` oder den Live-Worker:
// SYNC_TEST_URL=http://localhost:8787 npm test
if (process.env.SYNC_TEST_URL) {
  backends["Server unter " + process.env.SYNC_TEST_URL] = async () => ({
    fetch: (pfad, init) => fetch(process.env.SYNC_TEST_URL.replace(/\/+$/, "") + pfad, init),
    stop: async () => {},
  });
}

for (const [name, starte] of Object.entries(backends)) {
  describe(name, () => {
    let backend;
    before(async () => { backend = await starte(); });
    after(() => backend.stop());

    const anfrage = async (pfad, body) => {
      const res = await backend.fetch(pfad, body === undefined ? {} : {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: typeof body === "string" ? body : JSON.stringify(body),
      });
      return { status: res.status, json: res.status === 204 ? null : await res.json(), headers: res.headers };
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
        { typ: "aendern", key: "c", felder: { menge: 200, einheit: "g", notiz: "am Stück" } },
        { typ: "aendern", key: "a", felder: { name: "Milch 1,5 %", quellen: ["Kuchen"] } },
      ];
      const { json: neu } = await anfrage("/api/listen", { artikel: start });
      const { json } = await anfrage(`/api/listen/${neu.id}/ops`, { ops });
      assert.deepEqual(json.artikel, opsAnwenden(start, ops));
    });

    test("Server: Notizen bleiben erhalten, kaputte Änderungen werden bereinigt", async () => {
      const { json: neu } = await anfrage("/api/listen", { artikel: [{ ...art("a", "Mehl"), notiz: "Bio" }] });
      assert.equal(neu.artikel[0].notiz, "Bio");
      const { json } = await anfrage(`/api/listen/${neu.id}/ops`, { ops: [
        { typ: "aendern", key: "a", felder: { menge: "viel", notiz: "x".repeat(400), checked: true } },
        { typ: "aendern", key: "a", felder: { name: "" } },
      ] });
      const [a] = json.artikel;
      assert.equal(a.name, "Mehl");
      assert.equal(a.menge, null);
      assert.equal(a.notiz.length, 300);
      assert.equal(a.checked, false);
    });

    test("Server: unbekannte Liste antwortet 404, die App behält ihren Stand", async () => {
      const { status, json } = await anfrage("/api/listen/gibtsnicht");
      assert.equal(status, 404);
      const prev = zustand([], [art("a", "Milch")]);
      assert.equal(abgleichUebernehmen(prev, "L1", 0, json), prev);
    });

    test("Server: kaputtes JSON ergibt 400, fremde Pfade 404, falsche Methode 405", async () => {
      assert.equal((await anfrage("/api/listen", "kaputt")).status, 400);
      assert.equal((await anfrage("/irgendwas")).status, 404);
      assert.equal((await anfrage("/api/listen/__proto__")).status, 404);
      const { json: neu } = await anfrage("/api/listen", { artikel: [] });
      assert.equal((await anfrage(`/api/listen/${neu.id}/quatsch`, {})).status, 405);
    });

    test("Server: CORS erlaubt Anfragen aus der PWA", async () => {
      // Node-Server: alle Herkünfte ("*"); Worker: nur die App-Adresse und localhost
      const origin = "http://localhost:5173";
      const res = await backend.fetch("/api/listen", { method: "OPTIONS", headers: { Origin: origin } });
      assert.equal(res.status, 204);
      assert.ok(["*", origin].includes(res.headers.get("Access-Control-Allow-Origin")));
      const r2 = await backend.fetch("/api/listen/gibtsnicht", { headers: { Origin: origin } });
      assert.ok(["*", origin].includes(r2.headers.get("Access-Control-Allow-Origin")));
    });
  });
}

/* ---------- Besonderheiten der beiden Server ---------- */
test("Cloudflare-Worker: Alarm löscht Listen nach 90 Tagen ohne Änderung", async () => {
  const cf = cloudflareAttrappe();
  const k = await kontoUmgebung();
  cf.env.DB = k.DB;
  const res = await bearbeiteAnfrage(mitSitzung("https://sync.test/api/listen", {
    method: "POST", body: JSON.stringify({ artikel: [art("a", "Milch")] }),
  }, k.sitzung), cf.env);
  const { id } = await res.json();
  const { storage, logik } = cf.objekt(id);
  assert.ok(storage.alarm > Date.now() + AUFBEWAHRUNG_MS - 60_000, "Alarm liegt 90 Tage in der Zukunft");

  await logik.alarm(); // noch frisch: bleibt
  assert.ok(await storage.get("liste"));

  const alt = await storage.get("liste");
  await storage.put("liste", { ...alt, aktualisiert: Date.now() - AUFBEWAHRUNG_MS - 1000 });
  await logik.alarm();
  assert.equal(await storage.get("liste"), undefined);
  const nachher = await bearbeiteAnfrage(mitSitzung(`https://sync.test/api/listen/${id}`, {}, k.sitzung), cf.env);
  assert.equal(nachher.status, 404);
});

test("Node-Server: startet nicht mit kaputter Datendatei, statt sie zu überschreiben", async () => {
  const ordner = await mkdtemp(path.join(tmpdir(), "rezeptkiste-sync-"));
  const datei = path.join(ordner, "listen.json");
  await writeFile(datei, "{ halb geschrie");
  await assert.rejects(starteNodeServer(datei), /beendet mit Code 1/);
  await rm(ordner, { recursive: true, force: true });
});
