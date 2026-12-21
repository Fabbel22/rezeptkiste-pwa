// XML-Import: lokaler Parser (ohne API). Im Browser steckt DOMParser global drin,
// hier kommt er aus jsdom.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { parseXmlLokal, parseNum } from "../src/logik.mjs";

const { DOMParser } = new JSDOM("").window;
const lies = (xml) => parseXmlLokal(xml, DOMParser);
const zutatenOhneId = (r) => r.zutaten.map(({ id, ...z }) => z);

test("Beispieldatei aus dem Repo wird vollständig übernommen", async () => {
  const xml = await readFile(new URL("../beispiel-rezept.xml", import.meta.url), "utf8");
  const r = lies(xml);
  assert.ok(r, "Rezept erkannt");
  assert.equal(r.titel, "Cheddar-Gnocchi (Mac & Cheese Style)");
  assert.match(r.beschreibung, /^Cremige Gnocchi/);
  assert.equal(r.portionen, 2);
  assert.equal(r.zutaten.length, 9);
  assert.deepEqual(zutatenOhneId(r)[0], { menge: "500", einheit: "g", name: "Gnocchi" });
  assert.deepEqual(zutatenOhneId(r)[8], { menge: "1", einheit: "Prise", name: "Salz, Pfeffer & Muskatnuss" });
  // 5 Schritte mit Titel + Notiz als letzter Schritt
  assert.equal(r.schritte.length, 6);
  assert.match(r.schritte[0], /^Gnocchi kochen: Gnocchi nach Packungsanleitung/);
  assert.match(r.schritte[5], /^Notiz: Für mehr Protein/);
});

test("BOM und Leerzeichen vor der XML-Deklaration stören nicht", () => {
  const r = lies("\uFEFF  \n<?xml version=\"1.0\"?><rezept><titel>Suppe</titel></rezept>");
  assert.equal(r.titel, "Suppe");
});

test("Kind-Elemente für Menge, Einheit und Name", () => {
  const r = lies(`<rezept><titel>Pfannkuchen</titel><zutaten>
    <zutat><menge>250</menge><einheit>ml</einheit><name>Milch</name></zutat>
    <zutat><menge>1.5</menge><einheit>EL</einheit><name>Zucker</name></zutat>
  </zutaten></rezept>`);
  assert.deepEqual(zutatenOhneId(r), [
    { menge: "250", einheit: "ml", name: "Milch" },
    { menge: "1,5", einheit: "EL", name: "Zucker" },
  ]);
});

test("Englisches Schema (recipe/ingredient/step, amount/unit, servings)", () => {
  const r = lies(`<recipe><title>Pancakes</title><servings>3</servings>
    <ingredients><ingredient amount="2" unit="pcs">Eggs</ingredient>
    <ingredient><amount>100</amount><unit>g</unit><item>Flour</item></ingredient></ingredients>
    <steps><step>Mix.</step><step title="Bake">Fry in a pan.</step></steps></recipe>`);
  assert.equal(r.titel, "Pancakes");
  assert.equal(r.portionen, 3);
  assert.deepEqual(zutatenOhneId(r), [
    { menge: "2", einheit: "pcs", name: "Eggs" },
    { menge: "100", einheit: "g", name: "Flour" },
  ]);
  assert.deepEqual(r.schritte, ["Mix.", "Bake: Fry in a pan."]);
});

test("Zubereitung als Fließtext wird zeilenweise in Schritte zerlegt", () => {
  const r = lies(`<rezept><titel>Tee</titel><zubereitung>
    Wasser kochen.
    Beutel ziehen lassen.
  </zubereitung></rezept>`);
  assert.deepEqual(r.schritte, ["Wasser kochen.", "Beutel ziehen lassen."]);
});

test("Schritt-Titel als Kind-Element steht nicht doppelt im Text", () => {
  const r = lies(`<rezept><titel>X</titel><zubereitung>
    <schritt><titel>Vorbereiten</titel>Alles abwiegen.</schritt></zubereitung></rezept>`);
  assert.deepEqual(r.schritte, ["Vorbereiten: Alles abwiegen."]);
});

test("Schritt-Titel wird nicht vorangestellt, wenn der Text schon damit beginnt", () => {
  const r = lies(`<rezept><titel>X</titel><schritt titel="Backen">Backen bei 180 °C.</schritt></rezept>`);
  assert.deepEqual(r.schritte, ["Backen bei 180 °C."]);
});

test("Mengen in CDATA und Sonderzeichen bleiben erhalten", () => {
  const r = lies(`<rezept><titel><![CDATA[Käse & Brot]]></titel>
    <zutat menge="1/2" einheit="TL"><![CDATA[Salz <grob>]]></zutat></rezept>`);
  assert.equal(r.titel, "Käse & Brot");
  assert.deepEqual(zutatenOhneId(r), [{ menge: "1/2", einheit: "TL", name: "Salz <grob>" }]);
  // Beim Speichern wird die Menge über parseNum gelesen – ein Bruch darf nicht zu 1 werden
  assert.equal(parseNum(r.zutaten[0].menge), 0.5);
});

test("Kaputtes XML ergibt null statt einer Exception", () => {
  assert.equal(lies("<rezept><titel>Offen"), null);
  assert.equal(lies("kein xml"), null);
  assert.equal(lies(""), null);
});

test("XML ohne Titel und ohne Zutaten ergibt null (dann greift der KI-Fallback)", () => {
  assert.equal(lies("<irgendwas><foo>bar</foo></irgendwas>"), null);
});

test("Rezept nur mit Zutaten, ohne Titel, wird trotzdem übernommen", () => {
  const r = lies(`<rezept><zutat menge="3">Äpfel</zutat></rezept>`);
  assert.equal(r.titel, "");
  assert.equal(r.zutaten[0].name, "Äpfel");
  assert.deepEqual(r.schritte, [""], "leerer Schritt als Platzhalter fürs Formular");
});

test("Leere Zutaten werden verworfen, fehlende Portionen werden 4", () => {
  const r = lies(`<rezept><titel>X</titel><zutat menge="1"></zutat><zutat>Mehl</zutat></rezept>`);
  assert.deepEqual(r.zutaten.map((z) => z.name), ["Mehl"]);
  assert.equal(r.portionen, 4);
});

test("Beispieldatei: Schlagwörter und Nährwerte werden übernommen", async () => {
  const xml = await readFile(new URL("../beispiel-rezept.xml", import.meta.url), "utf8");
  const r = lies(xml);
  assert.deepEqual(r.kategorieTags, ["vegetarisch", "schnell", "Hauptgericht"]);
  assert.deepEqual(r.zutatenTags, ["Gnocchi", "Cheddar", "Milch"]);
  assert.equal(r.naehrwerte.quelle, "import");
  assert.equal(r.naehrwerte.hinweis, "Grob geschätzt, ohne Toppings");
  assert.deepEqual(r.naehrwerte.proPortion, {
    kcal: 780, fett: 34, gesaettigt: 20, kohlenhydrate: 88, zucker: 8, eiweiss: 28, ballaststoffe: 4, salz: 2.6,
  });
});

test("Ohne Schlagwörter und Nährwerte bleiben die Felder leer", () => {
  const r = lies("<rezept><titel>Suppe</titel></rezept>");
  assert.deepEqual(r.kategorieTags, []);
  assert.deepEqual(r.zutatenTags, []);
  assert.equal(r.naehrwerte, null);
});

test("Englisches Schema für Schlagwörter und Nährwerte", () => {
  const r = lies(`<recipe><title>Pancakes</title>
    <categories><category>Breakfast</category><category>sweet</category></categories>
    <keywords><keyword>quick</keyword><keyword>sweet</keyword></keywords>
    <nutrition>
      <nutrient name="Energy (kcal)" value="350"/>
      <nutrient name="Energy (kJ)" value="1465"/>
      <nutrient><name>Protein</name><value>12.5</value></nutrient>
      <nutrient name="Saturated fat">4</nutrient>
      <nutrient name="Vitamin C" value="3"/>
    </nutrition></recipe>`);
  assert.deepEqual(r.kategorieTags, ["Breakfast", "sweet", "quick"]);
  assert.deepEqual(r.naehrwerte.proPortion, { kcal: 350, eiweiss: 12.5, gesaettigt: 4 });
});

test("Nährwerte ohne erkennbare Bezeichnung ergeben keine Tabelle", () => {
  const r = lies(`<rezept><titel>X</titel><naehrwerte><naehrwert bezeichnung="Vitamin C" pro_portion="3"/></naehrwerte></rezept>`);
  assert.equal(r.naehrwerte, null);
});

// 1×1-Pixel-PNG als Testbild
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

test("Titelbild als komplette Data-URL wird übernommen", () => {
  const r = lies(`<rezept><titel>X</titel><bild>data:image/png;base64,${PNG}</bild></rezept>`);
  assert.equal(r.bild, "data:image/png;base64," + PNG);
});

test("Titelbild als reines Base64 mit Typ und Zeilenumbrüchen", () => {
  const umgebrochen = PNG.slice(0, 30) + "\n    " + PNG.slice(30);
  const r = lies(`<rezept><titel>X</titel><bild typ="image/png">\n    ${umgebrochen}\n  </bild></rezept>`);
  assert.equal(r.bild, "data:image/png;base64," + PNG);
});

test("Titelbild ohne Typ gilt als JPEG, jpg wird zu jpeg", () => {
  assert.equal(lies(`<rezept><titel>X</titel><bild>${PNG}</bild></rezept>`).bild, "data:image/jpeg;base64," + PNG);
  assert.equal(lies(`<rezept><titel>X</titel><foto typ="jpg">${PNG}</foto></rezept>`).bild, "data:image/jpeg;base64," + PNG);
});

test("Fremde Links, SVG und Müll werden nicht als Titelbild übernommen", () => {
  assert.equal(lies(`<rezept><titel>X</titel><bild>https://example.com/bild.jpg</bild></rezept>`).bild, "");
  assert.equal(lies(`<rezept><titel>X</titel><bild>data:image/svg+xml;base64,PHN2Zz4=</bild></rezept>`).bild, "");
  assert.equal(lies(`<rezept><titel>X</titel><bild typ="image/svg+xml">PHN2Zz4=</bild></rezept>`).bild, "");
  assert.equal(lies(`<rezept><titel>X</titel><bild>kein base64!</bild></rezept>`).bild, "");
  assert.equal(lies(`<rezept><titel>X</titel></rezept>`).bild, "");
});

test("Mehrere Rezepte in einer Datei behalten jeweils ihr eigenes Titelbild", async () => {
  const { parseXmlRezepte } = await import("../src/logik.mjs");
  const { JSDOM } = await import("jsdom");
  const liste = parseXmlRezepte(`<rezepte>
    <rezept><titel>A</titel><bild typ="image/png">${PNG}</bild></rezept>
    <rezept><titel>B</titel></rezept>
  </rezepte>`, new JSDOM("").window.DOMParser);
  assert.equal(liste.length, 2);
  assert.equal(liste[0].bild, "data:image/png;base64," + PNG);
  assert.equal(liste[1].bild, "");
});
