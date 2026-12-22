// Nährwerte aus der Lebensmitteldatenbank: Mengen, Suche und Rechnung, mit den echten Daten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inGramm, findeLebensmittel, sucheLebensmittel, ladeDatenbank, rechneNaehrwerte, rechnungVeraltet, wasFehlt, nwAbstand, ergaenzeNaehrwerte, hatLuecken, rechneNeu, NW_FELDER } from "../src/naehrwerte.mjs";
import { rezeptFuerLink, ausLink, schonVorhanden } from "../src/teilen.mjs";
import { normalisiereRezept } from "../src/logik.mjs";

const json = JSON.parse(readFileSync(new URL("../naehrwerte.json", import.meta.url), "utf8"));
const db = ladeDatenbank(json);
const g = (menge, einheit, name) => { const x = inGramm({ menge, einheit, name }); return x === null ? null : Math.round(x * 10) / 10; };
const z = (id, menge, einheit, name) => ({ id, menge, einheit, name });
const finde = (name, einheit) => findeLebensmittel(name, db, einheit)?.name ?? null;

test("Daten: acht Werte je Lebensmittel, Quelle und gültige Kurznamen", () => {
  assert.equal(json.lebensmittel.length, 7140);
  assert.ok(json.lebensmittel.every((e) => e.length === 2 + NW_FELDER.length));
  assert.match(json.quelle, /Max Rubner-Institut.*CC BY 4\.0/);
  for (const code of Object.values(json.kurznamen)) assert.ok(db.nachCode.has(code), code);
});

test("Mengen werden in Gramm umgerechnet", () => {
  assert.equal(g(500, "g", "Mehl"), 500);
  assert.equal(g("1,5", "kg", "Kartoffeln"), 1500);
  assert.equal(g(200, "ml", "Milch"), 200);
  assert.equal(g(2, "EL", "Olivenöl"), 27.6);
  assert.equal(g(1, "TL", "Salz"), 6);
  assert.equal(g(2, "", "Eier"), 110);
  assert.equal(g(1, "", "Zwiebel"), 90);
  assert.equal(g(1, "", "große Zwiebel"), 121.5);
  assert.equal(g(2, "Zehen", "Knoblauch"), 6);
  assert.equal(g(2, "Zehe(n)", "Knoblauch"), 6);
  assert.equal(g(1, "Pck.", "Backpulver"), 15);
  assert.equal(g(2, "Dosen", "Tomaten (à 400 g)"), 800);
  assert.equal(g(1, "Dose (240 g)", "Mais"), 240);
});

test("Unbekannte Mengen ergeben null statt einer erfundenen Zahl", () => {
  assert.equal(g(null, "", "Mehl"), null);
  assert.equal(g(1, "Kiste", "Mehl"), null);
  assert.equal(g(1, "", "Drachenfrucht"), null);
  assert.equal(g(1, "constructor", "Mehl"), null);
});

test("Geläufige Zutaten finden das richtige Lebensmittel", () => {
  assert.equal(finde("Mehl"), "Weizen Mehl, Type 405");
  assert.equal(finde("Eier (Größe M)"), "Hühnerei roh");
  assert.equal(finde("Butter, weich"), "Butter mild gesäuert");
  assert.equal(finde("kleine rote Zwiebel"), "Speisezwiebel roh");
  assert.equal(finde("Olivenöl zum Braten"), "Olivenöl");
  assert.equal(finde("rote Linsen"), "Linse rot reif");
  assert.equal(finde("Gemüsebrühe", "ml"), "Gemüsebrühe");
  assert.match(finde("Gemüsebrühe", "TL"), /Pulver/);
  assert.match(finde("Thunfisch", "Dose"), /Konserve/);
});

test("Unklares wird nicht geraten", () => {
  for (const name of ["Zauberpulver", "Tortellini", "", "Currypaste rot"]) assert.equal(finde(name), null, name);
});

const teig = () => ({
  titel: "Teig", portionen: 4,
  zutaten: [z("a", 500, "g", "Mehl"), z("b", 2, "", "Eier"), z("c", null, "", "Salz"), z("d", 1, "TL", "Oregano"), z("e", 3, "", "Zauberpulver"), z("f", 1, "Kiste", "Butter")],
});

test("Rechnung: Summe je Portion, Lücken werden benannt, Gewürze nicht bemängelt", () => {
  const nw = rechneNaehrwerte(teig(), db, [], 1);
  const [mehl, ei] = ["C214100", "E111100"].map((c) => db.nachCode.get(c).werte);
  assert.equal(nw.proPortion.kcal, Math.round((mehl[0] * 5 + ei[0] * 1.1) / 4));
  assert.equal(nw.proPortion.eiweiss, Math.round(((mehl[5] * 5 + ei[5] * 1.1) / 4) * 10) / 10);
  assert.equal(nw.quelle, "datenbank");
  assert.deepEqual(nw.rechnung.map(wasFehlt), ["", "", "", "", "lebensmittel", "menge"]);
  assert.deepEqual(nw.rechnung.map((x) => x.gramm), [500, 110, null, 2.3, null, null]);
});

test("Eigene Zuordnung zählt mit und übersteht eine Änderung der Zutaten", () => {
  const r = teig();
  let nw = rechneNaehrwerte(r, db);
  const vorher = nw.proPortion.kcal;
  nw = rechneNaehrwerte(r, db, nw.rechnung.map((x) => (x.id === "e" ? { ...x, code: "S111000", codeFest: true, gramm: 100, grammFest: true } : x)));
  assert.equal(nw.proPortion.kcal, vorher + 100);
  const neu = { ...r, portionen: 2 };
  assert.ok(rechnungVeraltet(r, neu));
  assert.ok(!rechnungVeraltet(r, { ...r, titel: "Anders" }));
  assert.equal(rechneNaehrwerte(neu, db, nw.rechnung).rechnung[4].gramm, 100);
  // Andere Menge: das Gewicht von Hand gilt nicht mehr, das Lebensmittel schon
  neu.zutaten = neu.zutaten.map((x) => (x.id === "e" ? { ...x, menge: 6 } : x));
  const zeile = rechneNaehrwerte(neu, db, nw.rechnung).rechnung[4];
  assert.deepEqual([zeile.code, zeile.gramm], ["S111000", null]);
  // Bewusst weggelassen ist keine Lücke
  const ohne = rechneNaehrwerte(r, db, [{ ...nw.rechnung[0], code: "", codeFest: true }]).rechnung[0];
  assert.deepEqual([ohne.kcal, wasFehlt(ohne)], [null, ""]);
});

test("Suche von Hand: Treffer am Wortanfang zuerst, Unsinn findet nichts", () => {
  assert.ok(sucheLebensmittel("tomat", db)[0].name.startsWith("Tomate"));
  assert.ok(sucheLebensmittel("lachs", db).some((e) => e.name === "Lachs roh"));
  assert.deepEqual(sucheLebensmittel("xyzq", db), []);
  assert.deepEqual(sucheLebensmittel(" ", db), []);
});

test("Der Rechenweg reist beim Teilen mit, und ein geteiltes Rezept bleibt trotz neuer Nährwerte dasselbe", () => {
  const r = normalisiereRezept({ ...teig(), schritte: ["Kneten."] });
  const mit = { ...r, naehrwerte: rechneNaehrwerte(r, db) };
  assert.deepEqual(rezeptFuerLink(mit).naehrwerte.rechnung, mit.naehrwerte.rechnung);
  const angekommen = ausLink(rezeptFuerLink(r));
  assert.equal(schonVorhanden([mit], angekommen)?.id, mit.id);
});

test("Abstand zwischen vorhandenen und berechneten Werten", () => {
  assert.equal(nwAbstand(780, 751, "kcal"), -29);
  assert.equal(nwAbstand(2.6, 4.5, "salz"), 1.9);
  assert.ok(Object.is(nwAbstand(4.52, 4.5, "salz"), 0));
  assert.equal(nwAbstand(null, 4, "salz"), null);
  assert.equal(nwAbstand(4, null, "salz"), null);
});

test("Import und Berechnung ergänzen sich, vorhandene Werte bleiben", () => {
  const nw = { quelle: "import", stand: 1, hinweis: "", pro100g: null, proPortion: { kcal: 600, fett: 0, salz: 2 } };
  assert.ok(hatLuecken(nw));
  const berechnet = { proPortion: { kcal: 500, kohlenhydrate: 80, zucker: 3, gesaettigt: 2 }, rechnung: [] };
  const beide = ergaenzeNaehrwerte(nw, berechnet);
  // Salz fehlt der Berechnung und kommt aus dem Import; gesättigtes Fett höchstens so viel wie Fett
  assert.deepEqual(beide.proPortion, { kcal: 600, fett: 0, salz: 2, kohlenhydrate: 80, zucker: 3, gesaettigt: 0 });
  assert.deepEqual(beide.ergaenzt, ["gesaettigt", "kohlenhydrate", "zucker"]);
  assert.equal(beide.quelle, "import");
  // Ergänzte Werte gelten beim nächsten Mal nicht als mitgegeben
  assert.equal(ergaenzeNaehrwerte(beide, { proPortion: { kohlenhydrate: 90 }, rechnung: [] }).proPortion.kohlenhydrate, 90);
  assert.ok(!hatLuecken({ quelle: "import", proPortion: Object.fromEntries(NW_FELDER.map((f) => [f, 0])) }));
  assert.ok(!hatLuecken(null));
});

test("Ergänzte Werte werden bei geänderten Zutaten neu gerechnet und reisen beim Teilen mit", () => {
  const r = normalisiereRezept({ ...teig(), schritte: ["Kneten."], naehrwerte: { quelle: "import", stand: 1, hinweis: "", proPortion: { kcal: 600 } } });
  r.naehrwerte = rechneNeu(r, db, []);
  const eiweiss = r.naehrwerte.proPortion.eiweiss;
  assert.deepEqual(rezeptFuerLink(r).naehrwerte.ergaenzt, r.naehrwerte.ergaenzt);
  const neu = rechneNeu({ ...r, zutaten: r.zutaten.map((x) => (x.id === "a" ? { ...x, menge: 1000 } : x)) }, db, r.naehrwerte.rechnung);
  assert.equal(neu.proPortion.kcal, 600);
  assert.ok(neu.proPortion.eiweiss > eiweiss);
});
