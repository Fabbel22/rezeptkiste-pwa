// Verlauf geteilter Einkaufslisten: wer hat wann was hinzugefügt, geändert, entfernt, abgehakt.
// Kern-Logik, Worker (mit Konto aus D1) und Node-Server, dazu die Textbausteine der App.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  AUFBEWAHRUNG_MS, CORS, HISTORIE_MAX, bereinigeGeraet, bestimmeAkteur, historieSeite, listeAendern, neueListe, opsAnwenden,
} from "../server/kern.mjs";
import { bearbeiteAnfrage, ListenLogik } from "../worker/app.mjs";
import { bearbeiteKonto } from "../worker/konto.mjs";
import { d1, ladeMigration, kontoUmgebung } from "./d1-attrappe.mjs";
import {
  verlaufZeile, verlaufNachTagen, verlaufTag, verlaufUhrzeit, verlaufBloecke, verlaufNachArt, verlaufZusammenfassung, bereinigeGeraetename, opsAnwenden as opsClient, fasseZusammen, zutatenHinzufuegenOps,
} from "../src/logik.mjs";

const art = (key, name, checked = false) => ({ key, name, einheit: "", menge: null, notiz: "", kategorie: "", checked, quellen: [] });
const GERAET = { art: "geraet", name: "Handy", geprueft: false };
const ohneAkteur = (h) => h.map(({ akteur, zeit, nr, ...rest }) => rest);

/* ---------- Kern ---------- */

test("Historie: jede Operation erzeugt einen passenden Eintrag", () => {
  let l = neueListe([art("milch", "Milch"), art("brot", "Brot")], 1000, GERAET);
  l = listeAendern(l, [
    { typ: "ergaenzen", artikel: art("kaese", "Käse") },
    { typ: "ergaenzen", artikel: { ...art("milch", "Milch"), notiz: "Hafer" } },
    { typ: "aendern", key: "kaese", felder: { menge: 200, einheit: "g", notiz: "" } },
    { typ: "haken", key: "milch", checked: true },
    { typ: "haken", key: "milch", checked: false },
    { typ: "entfernen", key: "brot" },
    { typ: "leeren" },
    { typ: "setzen", artikel: [art("eier", "Eier")] },
  ], 2000, GERAET);
  assert.deepEqual(ohneAkteur(l.historie), [
    { typ: "erstellen", anzahl: 2 },
    { typ: "ergaenzen", key: "kaese", name: "Käse" },
    { typ: "ergaenzen", key: "milch", name: "Milch", vorhanden: true },
    { typ: "aendern", key: "kaese", name: "Käse", felder: ["menge", "einheit"] },
    { typ: "haken", key: "milch", name: "Milch", checked: true },
    { typ: "haken", key: "milch", name: "Milch", checked: false },
    { typ: "entfernen", key: "brot", name: "Brot" },
    { typ: "leeren", anzahl: 2 },
    { typ: "setzen", anzahl: 1 },
  ]);
  assert.deepEqual(l.historie.map((e) => e.nr), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(l.historie.map((e) => e.zeit), [1000, ...Array(8).fill(2000)]);
  assert.ok(l.historie.every((e) => e.akteur.name === "Handy"));
});

test("Historie: wirkungslose oder doppelt gesendete Ops erzeugen keine Einträge", () => {
  let l = neueListe([art("a", "Milch", true)], 1000);
  const ops = [
    { typ: "haken", key: "a", checked: true },          // schon abgehakt
    { typ: "entfernen", key: "gibtsnicht" },
    { typ: "aendern", key: "a", felder: { name: "Milch" } },
    { typ: "ergaenzen", artikel: art("a", "Milch", true) }, // identisch
    { typ: "haken", key: "gibtsnicht", checked: true },
    { typ: "boom" }, null,
  ];
  l = listeAendern(l, ops, 2000);
  assert.equal(l.historie.length, 1);
  // Name bleibt der zum Zeitpunkt der Änderung
  l = listeAendern(l, [{ typ: "entfernen", key: "a" }, { typ: "entfernen", key: "a" }], 3000);
  assert.deepEqual(ohneAkteur(l.historie.slice(1)), [{ typ: "entfernen", key: "a", name: "Milch" }]);
});

test("Historie ändert nichts am Ergebnis der Operationen (Client = Server)", () => {
  const start = [art("a", "Milch"), art("b", "Brot")];
  const ops = [
    { typ: "haken", key: "a", checked: true }, { typ: "ergaenzen", artikel: art("c", "Käse") },
    { typ: "entfernen", key: "b" }, { typ: "aendern", key: "c", felder: { menge: 2 } }, { typ: "haken", key: "a", checked: true },
  ];
  assert.deepEqual(opsAnwenden(start, ops, () => {}), opsClient(start, ops));
  assert.deepEqual(listeAendern(neueListe(start, 1), ops, 2).artikel, opsClient(start, ops));
});

test("Akteur: Konto, Gerätename (ungeprüft) oder unbekannt", () => {
  assert.deepEqual(bestimmeAkteur({ konto: { id: "u1", anzeigename: "Anna" }, geraet: "Handy" }),
    { art: "konto", nutzer_id: "u1", name: "Anna", geprueft: true });
  assert.deepEqual(bestimmeAkteur({ geraet: "  Küchen-Tablet " }), { art: "geraet", name: "Küchen-Tablet", geprueft: false });
  assert.deepEqual(bestimmeAkteur({ geraet: " \u0000\n " }), { art: "unbekannt" });
  assert.deepEqual(bestimmeAkteur({ geraet: 42 }), { art: "unbekannt" });
  assert.deepEqual(bestimmeAkteur(), { art: "unbekannt" });
});

test("Gerätename: max. 40 Zeichen, ohne Steuerzeichen, Leerraum zusammengefasst – in App und Server gleich", () => {
  const roh = "Mein\tsehr\u0007 langes \u202eHandy\n" + "x".repeat(60);
  const sauber = bereinigeGeraet(roh);
  assert.equal(sauber.length, 40);
  assert.ok(sauber.startsWith("Mein sehr langes Handy x"));
  assert.equal(bereinigeGeraetename(roh), sauber);
  assert.equal(bereinigeGeraet("a" + " ".repeat(39) + "b"), "a b");
  assert.equal(bereinigeGeraet("x".repeat(39) + " y"), "x".repeat(39));
});

test("Historie: höchstens 500 Einträge, ältere als 90 Tage fallen weg", () => {
  let l = neueListe([], 1000);
  for (let i = 0; i < 60; i++) {
    l = listeAendern(l, Array.from({ length: 10 }, (_, j) => ({ typ: "ergaenzen", artikel: art(`k${i}-${j}`, "X") })), 2000 + i);
    l = listeAendern(l, [{ typ: "leeren" }], 2000 + i);
  }
  assert.equal(l.historie.length, HISTORIE_MAX);
  assert.equal(l.historie.at(-1).nr, 1 + 60 * 11);
  assert.equal(l.historie[0].nr, 1 + 60 * 11 - HISTORIE_MAX + 1);

  const spaeter = listeAendern(l, [{ typ: "ergaenzen", artikel: art("neu", "Neu") }], 2000 + AUFBEWAHRUNG_MS + 100);
  assert.deepEqual(spaeter.historie.map((e) => e.key), ["neu"]);
  assert.equal(spaeter.historie[0].nr, 1 + 60 * 11 + 1);
});

test("historieSeite: neueste zuerst, Nachladen mit vor, Limit begrenzt", () => {
  let l = neueListe([], 1);
  for (let i = 0; i < 120; i++) l = listeAendern(l, [{ typ: "ergaenzen", artikel: art("k" + i, "A" + i) }], 10 + i);
  const s1 = historieSeite(l, {});
  assert.equal(s1.eintraege.length, 50);
  assert.equal(s1.eintraege[0].nr, 121);
  assert.equal(s1.mehr, true);
  const s2 = historieSeite(l, { vor: s1.eintraege.at(-1).nr, limit: "50" });
  assert.equal(s2.eintraege[0].nr, 71);
  const s3 = historieSeite(l, { vor: String(s2.eintraege.at(-1).nr), limit: 50 });
  assert.deepEqual([s3.eintraege.length, s3.eintraege.at(-1).typ, s3.mehr], [21, "erstellen", false]);
  assert.equal(historieSeite(l, { limit: 9999 }).eintraege.length, 121);
  assert.equal(historieSeite(l, { limit: "quatsch" }).eintraege.length, 50);
  assert.equal(historieSeite(l, { limit: 0 }).eintraege.length, 50);
  assert.deepEqual(historieSeite({ version: 1, artikel: [] }, {}), { eintraege: [], mehr: false });
});

test("CORS der Listen erlaubt jetzt auch den Authorization-Header", () => {
  assert.match(CORS["Access-Control-Allow-Headers"], /Authorization/);
  assert.equal(CORS["Access-Control-Allow-Origin"], "*");
});

/* ---------- Gemeinsamer Ablauf für Worker und Node-Server ---------- */

function cloudflareAttrappe(extraEnv = {}) {
  const objekte = new Map();
  const objekt = (name) => {
    if (!objekte.has(name)) {
      const daten = new Map();
      const storage = {
        async get(k) { return structuredClone(daten.get(k)); },
        async put(k, v) { daten.set(k, structuredClone(v)); },
        async deleteAll() { daten.clear(); },
        async setAlarm() {},
      };
      const logik = new ListenLogik({ storage });
      let kette = Promise.resolve();
      objekte.set(name, { bearbeite: (a, d) => (kette = kette.then(() => logik.bearbeite(a, d))) });
    }
    return objekte.get(name);
  };
  return { LISTEN: { idFromName: (n) => n, get: objekt }, ...extraEnv };
}

async function starteNodeServer(datei) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const prozess = spawn(process.execPath, [fileURLToPath(new URL("../server/rezeptkiste-sync.mjs", import.meta.url))], {
    env: { ...process.env, PORT: String(port), DATEN_DATEI: datei }, stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((ok, fehler) => {
    prozess.stdout.on("data", (d) => { if (String(d).includes("läuft")) ok(); });
    prozess.on("exit", (code) => fehler(new Error("Sync-Server beendet mit Code " + code)));
  });
  return { basis: `http://127.0.0.1:${port}`, prozess };
}

const backends = {
  // Node-Server: keine Konten, Akteur ist der ungeprüfte Gerätename
  "Node-Server": async () => {
    const ordner = await mkdtemp(path.join(tmpdir(), "rezeptkiste-historie-"));
    const { basis, prozess } = await starteNodeServer(path.join(ordner, "listen.json"));
    return {
      fetch: (p, init) => fetch(basis + p, init), stop: async () => { prozess.kill(); await rm(ordner, { recursive: true, force: true }); },
      akteur: (geraet) => (geraet ? { art: "geraet", name: geraet, geprueft: false } : { art: "unbekannt" }),
    };
  },
  // Worker: nur angemeldet; Akteur ist immer das Konto, Gerätename und erfundener Akteur zählen nicht
  "Cloudflare-Worker": async () => {
    const k = await kontoUmgebung("Anna");
    const env = cloudflareAttrappe({ DB: k.DB });
    const anna = { art: "konto", nutzer_id: k.nutzer.id, name: "Anna", geprueft: true };
    return {
      fetch: (p, init = {}) => bearbeiteAnfrage(new Request("https://sync.test" + p, {
        ...init, headers: { ...(init.headers || {}), Authorization: "Bearer " + k.sitzung },
      }), env),
      stop: async () => {},
      akteur: () => anna,
    };
  },
};

for (const [name, starte] of Object.entries(backends)) {
  describe(name + ": Verlauf", () => {
    let backend;
    before(async () => { backend = await starte(); });
    after(() => backend.stop());
    const post = async (p, body, headers = {}) => {
      const res = await backend.fetch(p, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
      return res.json();
    };
    const get = async (p) => {
      const res = await backend.fetch(p);
      return { status: res.status, json: await res.json() };
    };

    test("Änderungen landen mit Akteur im Verlauf, Liste selbst bleibt ohne Historie", async () => {
      const neu = await post("/api/listen", { artikel: [art("milch", "Milch")], geraet: "Handy" });
      await post(`/api/listen/${neu.id}/ops`, { ops: [{ typ: "haken", key: "milch", checked: true }], geraet: "Laptop" });
      // ohne Gerätename und mit erfundenem Akteur: der erfundene Akteur wird ignoriert
      await post(`/api/listen/${neu.id}/ops`, {
        ops: [{ typ: "ergaenzen", artikel: art("brot", "Brot") }], akteur: { art: "konto", name: "Admin" },
      });

      const { status, json } = await get(`/api/listen/${neu.id}/historie`);
      assert.equal(status, 200);
      assert.deepEqual(json.eintraege.map((e) => [e.typ, e.name ?? null, e.akteur]), [
        ["ergaenzen", "Brot", backend.akteur()],
        ["haken", "Milch", backend.akteur("Laptop")],
        ["erstellen", null, backend.akteur("Handy")],
      ]);
      assert.equal(json.mehr, false);
      const liste = await get(`/api/listen/${neu.id}`);
      assert.deepEqual(Object.keys(liste.json).sort(), ["artikel", "version"]);
    });

    test("Verlauf blättern mit vor und limit; unbekannte Liste 404", async () => {
      const neu = await post("/api/listen", { artikel: [] });
      for (let i = 0; i < 7; i++) await post(`/api/listen/${neu.id}/ops`, { ops: [{ typ: "ergaenzen", artikel: art("k" + i, "A" + i) }] });
      const s1 = (await get(`/api/listen/${neu.id}/historie?limit=3`)).json;
      assert.deepEqual(s1.eintraege.map((e) => e.name), ["A6", "A5", "A4"]);
      assert.equal(s1.mehr, true);
      const s2 = (await get(`/api/listen/${neu.id}/historie?limit=3&vor=${s1.eintraege.at(-1).nr}`)).json;
      assert.deepEqual(s2.eintraege.map((e) => e.name), ["A3", "A2", "A1"]);
      const s3 = (await get(`/api/listen/${neu.id}/historie?limit=3&vor=${s2.eintraege.at(-1).nr}`)).json;
      assert.deepEqual(s3.eintraege.map((e) => e.typ), ["ergaenzen", "erstellen"]);
      assert.equal(s3.mehr, false);
      assert.equal((await get("/api/listen/gibtsnicht/historie")).status, 404);
    });

    test("Preflight erlaubt Authorization", async () => {
      const res = await backend.fetch("/api/listen/x/ops", { method: "OPTIONS" });
      assert.match(res.headers.get("Access-Control-Allow-Headers"), /Authorization/);
    });
  });
}

/* ---------- Worker mit Konten: angemeldete Änderungen ---------- */

test("Worker: Konto im Verlauf; nach dem Abmelden 401 statt Gerätename", async () => {
  const k = await kontoUmgebung("Anna");
  const env = cloudflareAttrappe({ DB: k.DB });
  const anfrage = async (p, body, token) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const res = await bearbeiteAnfrage(new Request("https://sync.test" + p, body ? { method: "POST", headers, body: JSON.stringify(body) } : { headers }), env);
    return { status: res.status, json: await res.json() };
  };
  const { json: neu } = await anfrage("/api/listen", { artikel: [art("milch", "Milch")], geraet: "Handy" }, k.sitzung);
  await anfrage(`/api/listen/${neu.id}/ops`, { ops: [{ typ: "haken", key: "milch", checked: true }], geraet: "Handy" }, k.sitzung);
  await k.konto("POST", "/abmelden", { token: k.sitzung });
  const danach = await anfrage(`/api/listen/${neu.id}/ops`, { ops: [{ typ: "haken", key: "milch", checked: false }], geraet: "Handy" }, k.sitzung);
  assert.equal(danach.status, 401);

  const ben = await k.neuesKonto("Ben");
  const { json } = await anfrage(`/api/listen/${neu.id}/historie`, undefined, ben.sitzung);
  const annaKonto = { art: "konto", nutzer_id: k.nutzer.id, name: "Anna", geprueft: true };
  assert.deepEqual(json.eintraege.map((e) => e.akteur), [annaKonto, annaKonto]);
  // Keine Tokens im Verlauf
  assert.ok(!JSON.stringify(json.eintraege).includes(k.sitzung));
});

/* ---------- Textbausteine der App ---------- */

test("verlaufZeile: Sätze für alle Typen, Geräte gekennzeichnet, Unbekannte als „Jemand“", () => {
  const z = (e) => { const r = verlaufZeile(e); return [r.wer, r.geraet, r.was.replace("{a}", r.artikel)]; };
  const anna = { art: "konto", name: "Anna" }, handy = { art: "geraet", name: "Handy" };
  assert.deepEqual(z({ typ: "ergaenzen", name: "Milch", akteur: anna }), ["Anna", false, "hat Milch hinzugefügt"]);
  assert.deepEqual(z({ typ: "ergaenzen", name: "Milch", vorhanden: true, akteur: anna }), ["Anna", false, "hat Milch ergänzt"]);
  assert.deepEqual(z({ typ: "haken", name: "Brot", checked: true, akteur: handy }), ["Handy", true, "hat Brot abgehakt"]);
  assert.deepEqual(z({ typ: "haken", name: "Brot", checked: false, akteur: handy }), ["Handy", true, "hat den Haken bei Brot entfernt"]);
  assert.deepEqual(z({ typ: "aendern", name: "Mehl", felder: ["menge", "notiz"], akteur: {} }), ["Jemand", false, "hat Mehl geändert (Menge, Notiz)"]);
  assert.deepEqual(z({ typ: "entfernen", name: "Eier" }), ["Jemand", false, "hat Eier entfernt"]);
  assert.deepEqual(z({ typ: "leeren", anzahl: 1, akteur: anna }), ["Anna", false, "hat die Liste geleert (1 Eintrag)"]);
  assert.deepEqual(z({ typ: "setzen", anzahl: 3, akteur: anna }), ["Anna", false, "hat die Liste ersetzt (3 Einträge)"]);
  assert.deepEqual(z({ typ: "erstellen", anzahl: 0, akteur: anna }), ["Anna", false, "hat die Liste geteilt (0 Einträge)"]);
  assert.deepEqual(z({ typ: "neu", akteur: { art: "geraet", name: "" } }), ["Jemand", true, "hat die Liste geändert"]);
});

test("verlaufNachTagen: Heute, Gestern, Datum; Uhrzeit zweistellig", () => {
  const jetzt = new Date(2026, 11, 21, 15, 0).getTime();
  const e = (d) => ({ zeit: d.getTime() });
  const gruppen = verlaufNachTagen([
    e(new Date(2026, 11, 21, 14, 5)), e(new Date(2026, 11, 21, 0, 1)),
    e(new Date(2026, 11, 20, 23, 59)), e(new Date(2026, 11, 14, 9, 0)), e(new Date(2025, 11, 31, 8, 0)),
  ], jetzt);
  assert.deepEqual(gruppen.map((g) => [g.tag, g.eintraege.length]), [
    ["Heute", 2], ["Gestern", 1], ["Mo, 14. Dez.", 1], ["Mi, 31. Dez. 2025", 1],
  ]);
  assert.equal(verlaufTag(new Date(2027, 0, 1).getTime(), new Date(2027, 0, 2).getTime()), "Gestern");
  assert.equal(verlaufUhrzeit(new Date(2026, 0, 1, 9, 5).getTime()), "09:05");
});

const MIN = 60 * 1000;
const anna = { art: "konto", nutzer_id: "u1", name: "Anna" }, ben = { art: "konto", nutzer_id: "u2", name: "Ben" };
const eintrag = (nr, min, akteur, typ, name, rest = {}) => ({ nr, zeit: min * MIN, akteur, typ, key: name, name, ...rest });
const nummern = (alt) => verlaufBloecke([...alt].reverse()).map((b) => b.eintraege.map((e) => e.nr));

test("verlaufBloecke: höchstens zwei Stunden je Block; andere Personen stehen dazwischen und teilen ihn", () => {
  assert.deepEqual(nummern([
    eintrag(1, 0, anna, "ergaenzen", "Milch"), eintrag(2, 60, anna, "ergaenzen", "Brot"), eintrag(3, 120, anna, "ergaenzen", "Eier"),
    eintrag(4, 121, ben, "haken", "Brot", { checked: true }), eintrag(5, 122, anna, "ergaenzen", "Mehl"),
  ]), [[5], [4], [3, 2, 1]]);
  assert.deepEqual(nummern([
    eintrag(1, 0, anna, "ergaenzen", "Milch"), eintrag(2, 60, anna, "ergaenzen", "Brot"), eintrag(3, 121, anna, "ergaenzen", "Eier"),
  ]), [[3, 2], [1]]);
  const [b] = verlaufBloecke([eintrag(2, 30, anna, "ergaenzen", "Brot"), eintrag(1, 0, anna, "ergaenzen", "Milch")]);
  assert.deepEqual([b.von, b.bis], [0, 30 * MIN]);
  assert.deepEqual(verlaufBloecke(), []);
});

test("verlaufBloecke: Leeren, Ersetzen und Teilen stehen für sich und trennen; gleichnamige Konten bleiben getrennt", () => {
  assert.deepEqual(nummern([
    eintrag(1, 0, anna, "erstellen"), eintrag(2, 1, anna, "ergaenzen", "Milch"), eintrag(3, 2, ben, "leeren"),
    eintrag(4, 3, anna, "ergaenzen", "Brot"), eintrag(5, 4, { ...ben, name: "Anna" }, "ergaenzen", "Eier"),
  ]), [[5], [4], [3], [2], [1]]);
});

test("verlaufZusammenfassung: Artikel einmal je Zeile, letzter Haken zählt, geänderte Felder vereint", () => {
  assert.deepEqual(verlaufZusammenfassung([
    eintrag(1, 0, anna, "ergaenzen", "Milch"), eintrag(2, 1, anna, "ergaenzen", "Brot"),
    eintrag(3, 2, anna, "ergaenzen", "Milch", { vorhanden: true }),
    eintrag(4, 3, anna, "aendern", "Brot", { felder: ["notiz"] }), eintrag(5, 4, anna, "aendern", "Brot", { felder: ["notiz", "kategorie"] }),
    eintrag(6, 5, anna, "haken", "Milch", { checked: true }), eintrag(7, 6, anna, "haken", "Brot", { checked: true }),
    eintrag(8, 7, anna, "haken", "Milch", { checked: false }), eintrag(9, 8, anna, "entfernen", "Eier"),
  ].reverse()), [
    { label: "Hinzugefügt", artikel: ["Milch", "Brot"] }, { label: "Ergänzt", artikel: ["Milch"] },
    { label: "Geändert", artikel: ["Brot (Notiz, Kategorie)"] }, { label: "Abgehakt", artikel: ["Brot"] },
    { label: "Haken entfernt", artikel: ["Milch"] }, { label: "Entfernt", artikel: ["Eier"] },
  ]);
});

test("verlaufNachArt: jede Änderung einmal unter ihrer Art, ältere zuerst, auch zurückgenommene Haken", () => {
  const gruppen = verlaufNachArt([
    eintrag(1, 0, anna, "haken", "Milch", { checked: true }), eintrag(2, 1, anna, "ergaenzen", "Brot"),
    eintrag(3, 2, anna, "haken", "Milch", { checked: false }), eintrag(4, 3, anna, "ergaenzen", "Eier"),
    eintrag(5, 4, anna, "aendern", "Brot", { felder: ["notiz", "kategorie"] }), eintrag(6, 5, anna, "entfernen", "Eier"),
    eintrag(7, 6, anna, "ergaenzen", "Brot", { vorhanden: true }),
  ].reverse());
  assert.deepEqual(gruppen.map((g) => [g.label, g.eintraege.map((e) => [e.nr, e.name, e.felder])]), [
    ["Hinzugefügt", [[2, "Brot", ""], [4, "Eier", ""]]], ["Ergänzt", [[7, "Brot", ""]]],
    ["Geändert", [[5, "Brot", "Notiz, Kategorie"]]], ["Abgehakt", [[1, "Milch", ""]]],
    ["Haken entfernt", [[3, "Milch", ""]]], ["Entfernt", [[6, "Eier", ""]]],
  ]);
  assert.deepEqual(verlaufNachArt(), []);
});

test("Rezept zur Liste hinzugefügt: alle Zutaten stehen unter dem Rezept im Verlauf, auch schon vorhandene", () => {
  const rezept = (titel, ...namen) => ({ rezept: { titel, portionen: 4, zutaten: namen.map((name) => ({ name, menge: 100, einheit: "g" })) }, portionen: 4 });
  const dazu = (l, zeit, ...r) => listeAendern(l, zutatenHinzufuegenOps(l.artikel, fasseZusammen(r)), zeit, anna);
  let l = dazu(neueListe([art("milch", "Milch")], 1, anna), 2, rezept("Pizza", "Mehl", "Hefe"));
  l = dazu(l, 3, rezept("Brot", "Mehl", "Salz"));
  l = dazu(l, 4, rezept("Pizza", "Mehl", "Hefe"));
  const [block] = verlaufBloecke(historieSeite(l).eintraege);
  assert.deepEqual(verlaufZusammenfassung(block.eintraege), [
    { label: "Rezept „Pizza“", artikel: ["Hefe", "Mehl"] }, { label: "Rezept „Brot“", artikel: ["Mehl", "Salz"] },
  ]);
  assert.deepEqual(verlaufNachArt(block.eintraege).map((g) => [g.label, g.eintraege.map((e) => e.name + e.felder)]), [
    ["Rezept „Pizza“", ["Hefe", "Mehl", "Hefe", "Mehl"]], ["Rezept „Brot“", ["Mehl", "Salz"]],
  ]);
  assert.equal(verlaufZeile(block.eintraege[0]).was, "hat {a} aus „Pizza“ hinzugefügt");
  // Rezeptnamen kommen vom Gerät: der Server begrenzt sie
  const boese = listeAendern(neueListe([], 1, anna), [
    { typ: "ergaenzen", artikel: art("a", "A"), rezepte: [..."1234567"].map((z) => z.repeat(200)) },
    { typ: "ergaenzen", artikel: art("b", "B"), rezepte: "quatsch" },
  ], 2, anna).historie;
  assert.deepEqual(boese[1].rezepte.map((r) => r.length), [120, 120, 120, 120, 120]);
  assert.ok(!("rezepte" in boese[2]));
});
