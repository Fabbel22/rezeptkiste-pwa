/* ---------- Nährwerte aus der Lebensmitteldatenbank ----------
   Rechnet die Nährwerte eines Rezepts aus seinen Zutaten aus: Lebensmittel suchen,
   Menge in Gramm umrechnen, zusammenzählen. Die Daten liegen in naehrwerte.json
   (gebaut mit scripts/naehrwerte-daten.mjs) und sind auch offline da.
   Der Rechenweg wird im Rezept gespeichert (naehrwerte.rechnung), damit man ihn ansehen
   und einzelne Zutaten selbst zuordnen kann. */
import { fmtMenge, parseNum } from "./logik.mjs";

export const NW_FELDER = ["kcal", "fett", "gesaettigt", "kohlenhydrate", "zucker", "eiweiss", "ballaststoffe", "salz"];

const glatt = (s) => String(s || "").normalize("NFC").toLowerCase()
  .replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss");
const inWorte = (s) => glatt(s).split(/[^\p{L}\d]+/u).filter(Boolean);

/* ---------- Mengen in Gramm ---------- */
const GEWICHT = { g: 1, gr: 1, gramm: 1, kg: 1000, kilo: 1000, kilogramm: 1000, mg: 0.001 };
const VOLUMEN = {
  ml: 1, milliliter: 1, cl: 10, dl: 100, l: 1000, liter: 1000,
  el: 15, essloffel: 15, tl: 5, teeloffel: 5, tasse: 200, tassen: 200, becher: 200, glas: 200, glaser: 200,
  schuss: 20, spritzer: 3, tropfen: 0.05, msp: 0.5, messerspitze: 0.5,
};
// Gramm je Milliliter, der erste Treffer im Namen zählt. Alles andere rechnet wie Wasser.
const DICHTE = [
  [/backpulver|natron|starke|kakao|puderzucker/, 0.6], [/mehl|griess|paniermehl|semmelbrosel/, 0.65],
  [/haferflocken|flocken/, 0.4], [/salz/, 1.2], [/zucker/, 0.87], [/honig|sirup|dicksaft/, 1.38], [/ol$|ol\b/, 0.92],
  [/reis|linsen|couscous|bulgur|quinoa/, 0.8], [/parmesan|reibekase|kase\b/, 0.45], [/nuss|mandel|kerne|sesam|samen/, 0.6],
  [/petersilie|schnittlauch|basilikum|dill|koriander|minze|krauter/, 0.25],
  [/paprikapulver|pfeffer|curry|kurkuma|kreuzkummel|zimt|oregano|thymian|rosmarin|gewurz|pulver|chili/, 0.45],
];
// Durchschnittsgewicht für ein Stück (essbarer Anteil), der erste Treffer im Namen zählt
const STUECK = [
  [/eigelb/, 19], [/eiweiss|eiklar/, 33], [/^(huhner)?ei(er)?\b|\b(huhner)?ei(er)?$/, 55],
  [/knoblauchzehe/, 3], [/fruhlingszwiebel|lauchzwiebel/, 20], [/schalotte/, 25], [/zwiebel/, 90],
  [/cherrytomate|kirschtomate|cocktailtomate/, 15], [/tomate/, 90], [/susskartoffel/, 250], [/kartoffel/, 90],
  [/spitzpaprika|paprikaschote|paprika$/, 150], [/mohre|karotte/, 80], [/zucchini/, 200], [/aubergine/, 250], [/salatgurke|gurke$/, 350],
  [/champignon/, 15], [/brokkoli/, 350], [/blumenkohl/, 600], [/kohlrabi/, 200], [/lauch|porree/, 180], [/selleriestange|staudensellerie/, 40],
  [/chilischote|peperoni/, 10], [/avocado/, 150], [/apfel/, 130], [/birne/, 140], [/banane/, 115], [/orange/, 150], [/limette/, 45],
  [/zitronensaft/, 40], [/zitronenschale|zitronenabrieb/, 3], [/zitrone/, 60], [/mango/, 250], [/pfirsich/, 110],
  [/lorbeerblatt/, 0.2], [/vanilleschote/, 3], [/toast/, 25], [/brotchen|semmel/, 50], [/tortilla|wrap/, 60], [/blatterteig/, 270],
  [/hahnchenbrust|putenbrust/, 160], [/lachsfilet/, 130], [/schnitzel/, 140], [/steak/, 200], [/bratwurst/, 100], [/mozzarella/, 125],
];
// Einheiten, deren Gewicht von der Zutat abhängt; ohne passenden Namen gilt der letzte Wert (null = unbekannt)
const GEBINDE = {
  zehe: [[/./, 3]], prise: [[/./, 0.4]], handvoll: [[/./, 30]],
  scheibe: [[/toast/, 25], [/brot/, 45], [/kase|gouda|cheddar/, 25], [/schinken|salami|speck|bacon/, 15], [/./, null]],
  bund: [[/fruhlingszwiebel|lauchzwiebel/, 120], [/mohre|karotte/, 500], [/radieschen/, 150], [/suppengrun|suppengemuse/, 400], [/spargel/, 500], [/./, 30]],
  kopf: [[/blumenkohl/, 600], [/brokkoli/, 350], [/knoblauch/, 40], [/salat/, 250], [/kohl|wirsing/, 1000], [/./, null]],
  knolle: [[/knoblauch/, 40], [/sellerie/, 600], [/fenchel/, 230], [/./, null]],
  stange: [[/lauch|porree/, 180], [/sellerie/, 40], [/zimt/, 3], [/./, null]],
  zweig: [[/./, 2]], stiel: [[/./, 2]], blatt: [[/gelatine/, 1.7], [/lorbeer/, 0.2], [/./, 0.5]],
  wurfel: [[/hefe/, 42], [/bruhe/, 10], [/./, null]],
  packchen: [[/backpulver/, 15], [/vanillezucker|vanillinzucker/, 8], [/trockenhefe|hefe/, 7], [/pudding/, 37], [/sahnesteif/, 8], [/./, null]],
  dose: [[/thunfisch/, 150], [/kokosmilch/, 400], [/tomatenmark/, 70], [/tomate/, 400], [/mais/, 285], [/bohne|kichererbse|linse/, 250], [/./, null]],
};
const GEBINDE_NAMEN = {
  zehen: "zehe", knoblauchzehe: "zehe", prisen: "prise", pr: "prise", scheiben: "scheibe", bunde: "bund", bd: "bund", kopfe: "kopf", knollen: "knolle",
  stangen: "stange", zweige: "zweig", stiele: "stiel", blatter: "blatt", pck: "packchen", pkg: "packchen", pack: "packchen", packung: "packchen",
  packungen: "packchen", packch: "packchen", tute: "packchen", tuten: "packchen", beutel: "packchen", dosen: "dose",
};
const STUECK_NAMEN = new Set(["", "stk", "stuck", "stucke", "st", "x", "ganze", "mittelgrosse", "mittlere", "kleine", "kleiner", "grosse", "grosser", "groser"]);
const treffer = (tabelle, name) => { const z = tabelle.find(([muster]) => muster.test(name)); return z ? z[1] : null; };

/** Menge einer Zutat in Gramm, oder null, wenn sie sich nicht bestimmen lässt. */
export function inGramm({ menge, einheit, name }) {
  const zahl = typeof menge === "number" ? menge : parseNum(menge);
  if (zahl === null || zahl === undefined || !Number.isFinite(zahl) || zahl < 0) return null;
  const e = glatt(einheit).replace(/[.()]/g, " ").trim().split(/\s+/)[0] || "";
  const voll = glatt(name);
  const n = voll.replace(/\([^)]*\)?/g, " ").replace(/\s+/g, " ").trim().split(/,/)[0].trim();
  if (Object.hasOwn(GEWICHT, e)) return zahl * GEWICHT[e];
  // „2 Dosen Tomaten (à 400 g)“: die Angabe in der Klammer ist genauer als jeder Durchschnitt
  const jeStueck = `${glatt(einheit)} ${voll}`.match(/\(\s*(?:a|à|je|ca\.?)?\s*(?:ca\.?\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/);
  if (jeStueck && !(Object.hasOwn(VOLUMEN, e) && !/becher|glas/.test(e))) {
    return zahl * parseNum(jeStueck[1]) * (/^(kg|l)$/.test(jeStueck[2]) ? 1000 : 1);
  }
  if (Object.hasOwn(VOLUMEN, e)) return zahl * VOLUMEN[e] * (treffer(DICHTE, n) || 1);
  const gebinde = Object.hasOwn(GEBINDE_NAMEN, e) ? GEBINDE_NAMEN[e] : e;
  if (Object.hasOwn(GEBINDE, gebinde)) { const g = treffer(GEBINDE[gebinde], n); return g === null ? null : zahl * g; }
  if (!STUECK_NAMEN.has(e)) return null;
  const stueck = treffer(STUECK, n);
  if (stueck === null) return null;
  const groesse = `${e} ${voll}`;
  return zahl * stueck * (/\bklein/.test(groesse) ? 0.7 : /(^|\s)gross/.test(groesse) ? 1.35 : 1);
}

/* ---------- Lebensmittel suchen ---------- */
// Wörter, die an den Nährwerten nichts Wesentliches ändern
const EGAL = new Set(("frisch frische frischer frisches gehackt gehackte gehackter gehacktes gewurfelt gewurfelte gepresst gepresste geschalt geschalte "
  + "gerieben geriebene geriebener geriebenes fein feine feines grob grobe grobes gross grosse grosser klein kleine kleiner mittelgross mittelgrosse bio warm warme warmes kalt "
  + "kalte kaltes reif reife ganz ganze ganzer halbe optional oder und etwas ca weich weiche zimmerwarm lauwarm lauwarmes "
  + "stuck stucke scheibe scheiben wurfel streifen ringe dose dosen glas packung packchen becher bund prise beutel abgetropft tk aufgetaut "
  + "gestrichen gehauft nach geschmack belieben bedarf evtl eventuell guter gute gutes edelsuss").split(" "));
// Zubereitetes und Fertiges nur nehmen, wenn die Zutat selbst so heißt
const ZUBEREITET = /^(gekocht|gebraten|gebacken|gegart|gedunstet|geschmort|gegrillt|frittiert|mikrowelle|zubereitet|konserve|abgetropft|getrocknet|tiefgefroren|paniert|gerauchert|gesalzen|gesauert|gezuckert|mit|instant|pulver|light|fettreduziert)/;

// Gewürze und Ähnliches: stehen meist nicht im BLS und fallen in Rezeptmengen kaum ins Gewicht
const GERING = /^(pfeffer|pfefferkorner|paprikapulver|currypulver|curry|kreuzkummel|cumin|kummel|kurkuma|zimt|zimtstange|muskat|muskatnuss|nelken?|piment|kardamom|koriander|korianderpulver|koriandersamen|korianderblatter|koriandergrun|thymian|oregano|rosmarin|majoran|salbei|dill|minze|basilikum|schnittlauch|petersilie|krauter|kerbel|estragon|lorbeerblatt|lorbeer|bohnenkraut|liebstockel|chiliflocken|chilipulver|cayennepfeffer|safran|sumach|wacholderbeeren|sternanis|fenchelsamen|natron|backpulver|vanille|vanilleschote|vanillemark|vanilleextrakt|zitronenabrieb|zitronenschale|orangenabrieb|orangenschale|tabasco|wasser|leitungswasser|nudelwasser|zitronengras|garam|\p{L}*(gewurz|gewurzmischung|krauter|wurze))$/u;
const GERING_ZUSATZ = /^(salz|masala|gemahlen(e|er|es)?|getrocknet(e|er|es)?|scharf(e|er|es)?|rosenscharf(es)?|italienische|gemischte|blattchen|zweige?|extrakt|abrieb|schale)$/;
const istGering = (name) => {
  const worte = zutatWorte(name);
  return worte.some((w) => GERING.test(w)) && worte.every((w) => GERING.test(w) || GERING_ZUSATZ.test(w) || FARBE.test(w));
};
const FARBE = /^(rot|gelb|grun|weiss|schwarz|bunt|orange|hell|dunkel)(e|er|es|en)?$/;
// Backwaren, Gerichte und fertige Menüs nur, wenn die Zutat genau so heißt
const GERICHT = /^[DXY]/;

const zutatWorte = (name) => {
  const text = String(name || "").replace(/\([^)]*\)?/g, " ").split(/,/)[0]
    .replace(/(^|\s)(für|zum|zur|nach|in|aus|mit|ohne|von|à)\s.*$/i, " ");
  return inWorte(text).filter((w) => !EGAL.has(w) && !/^\d+$/.test(w));
};
const ENDUNG = /^(e|n|s|en|er|ern|es|nen)$/;
const gleich = (a, b) => {
  if (a === b) return true;
  const [k, l] = a.length < b.length ? [a, b] : [b, a];
  return k.length >= 2 && l.startsWith(k) && ENDUNG.test(l.slice(k.length));
};

/** Bereitet die Daten aus naehrwerte.json für die Suche auf. */
export function ladeDatenbank(json) {
  const eintraege = json.lebensmittel.map(([code, name, ...werte]) => ({ code, name, werte, worte: inWorte(name) }));
  return {
    quelle: json.quelle || "", eintraege,
    nachCode: new Map(eintraege.map((e) => [e.code, e])),
    kurz: Object.entries(json.kurznamen || {}).map(([name, code]) => ({ worte: inWorte(name), code })),
  };
}

function bewerte(gesucht, e) {
  let punkte = 0;
  for (const w of gesucht) {
    const i = e.worte.findIndex((x) => gleich(w, x));
    if (i >= 0) punkte += i === 0 ? 12 : 8;
    else return 0;
  }
  for (const x of e.worte) {
    if (gesucht.some((w) => gleich(w, x)) || x === "roh") continue;
    punkte -= ZUBEREITET.test(x) ? 5 : 1;
  }
  return punkte + (e.worte.includes("roh") ? 2 : 0);
}

function suche(gesucht, db) {
  // Geläufige Namen („Mehl“, „Ei“, „Sahne“) haben eine feste Zuordnung
  const kurz = db.kurz.find((k) => k.worte.length === gesucht.length
    && gesucht.every((g) => k.worte.some((w) => gleich(g, w))) && k.worte.every((w) => gesucht.some((g) => gleich(g, w))));
  if (kurz) return db.nachCode.get(kurz.code) || null;
  let bester = null, punkte = 0;
  for (const e of db.eintraege) {
    if (GERICHT.test(e.code) && e.worte.length !== gesucht.length) continue;
    const p = bewerte(gesucht, e);
    if (p > punkte) { bester = e; punkte = p; }
  }
  return punkte >= 4 ? bester : null;
}

/** Das passende Lebensmittel zu einem Zutatennamen, oder null. Lieber nichts als etwas Falsches. */
export function findeLebensmittel(name, db, einheit = "") {
  const gesucht = zutatWorte(name);
  if (!gesucht.length) return null;
  // Aus der Dose ist es gekocht statt trocken, und löffelweise ist Brühe Pulver
  const e = glatt(einheit);
  const form = /^(dose|glas)/.test(e) || /\bdosen?\b/.test(glatt(name)) ? "dose" : /^(el|tl|essl|teel|wurfel)/.test(e) ? "wurfel" : "";
  if (form) {
    const kurz = db.kurz.find((k) => k.worte[0] === form && k.worte.length === gesucht.length + 1
      && gesucht.every((g) => k.worte.some((w) => gleich(g, w))));
    if (kurz) return db.nachCode.get(kurz.code) || null;
  }
  const ohneFarbe = gesucht.filter((w) => !FARBE.test(w));
  return suche(gesucht, db) || (ohneFarbe.length && ohneFarbe.length < gesucht.length ? suche(ohneFarbe, db) : null);
}

/** Treffer für die Suche von Hand, beste zuerst. Auch Wortanfänge und Wortteile zählen. */
export function sucheLebensmittel(text, db, max = 30) {
  const gesucht = inWorte(text);
  if (!gesucht.length) return [];
  const liste = [];
  for (const e of db.eintraege) {
    let p = 0;
    for (const w of gesucht) {
      const i = e.worte.findIndex((x) => x.startsWith(w));
      if (i >= 0) p += (gleich(w, e.worte[i]) ? 12 : 8) - Math.min(i, 4);
      else if (w.length >= 3 && e.worte.some((x) => x.includes(w))) p += 2;
      else { p = 0; break; }
    }
    if (p) liste.push([p - e.worte.length + (e.worte.includes("roh") ? 1 : 0), e]);
  }
  return liste.sort((a, b) => b[0] - a[0]).slice(0, max).map(([, e]) => e);
}

/* ---------- Rezept ausrechnen ---------- */
const mengenText = (z) => [fmtMenge(typeof z.menge === "number" ? z.menge : parseNum(z.menge)), z.einheit].filter(Boolean).join(" ");
const runde = (n, stellen) => Math.round(n * 10 ** stellen) / 10 ** stellen;

/**
 * Nährwerte je Portion samt Rechenweg. Jede Zeile der Rechnung:
 *   { id, name, menge, code, lebensmittel, gramm, kcal, codeFest?, grammFest?, gering? }
 * code "" = kein Lebensmittel, gramm null = Menge unbekannt; solche Zeilen zählen nicht mit.
 * *Fest = von Hand gesetzt. Das bleibt beim Neuberechnen, solange die Zutat gleich heißt.
 */
export function rechneNaehrwerte(rezept, db, bisher = [], jetzt = Date.now()) {
  const summe = NW_FELDER.map(() => null);
  const rechnung = rezept.zutaten.map((z) => {
    const menge = mengenText(z);
    const alt = bisher.find((x) => x.id === z.id && x.name === z.name);
    const codeFest = !!(alt && alt.codeFest && (!alt.code || db.nachCode.has(alt.code)));
    const grammFest = !!(alt && alt.grammFest && alt.menge === menge);
    const e = codeFest ? db.nachCode.get(alt.code) || null : findeLebensmittel(z.name, db, z.einheit);
    const gramm = grammFest ? alt.gramm : inGramm(z);
    const zeile = { id: z.id, name: z.name, menge, code: e ? e.code : "", lebensmittel: e ? e.name : "", gramm: gramm === null ? null : runde(gramm, 1), kcal: null };
    if (codeFest) zeile.codeFest = true;
    if (grammFest) zeile.grammFest = true;
    // Gewürze ohne Eintrag und „Salz“ ohne Menge sind kein Fehler, sie zählen nur nicht mit
    if (!codeFest && ((!e && istGering(z.name)) || (gramm === null && !menge && (istGering(z.name) || /^(meer)?salz$/.test(zutatWorte(z.name).join(" ")))))) zeile.gering = true;
    if (e && gramm !== null) {
      e.werte.forEach((w, i) => { if (typeof w === "number") summe[i] = (summe[i] || 0) + (w * gramm) / 100; });
      if (typeof e.werte[0] === "number") zeile.kcal = Math.round((e.werte[0] * gramm) / 100);
    }
    return zeile;
  });
  const portionen = rezept.portionen || 1;
  const proPortion = {};
  NW_FELDER.forEach((f, i) => { if (summe[i] !== null) proPortion[f] = runde(summe[i] / portionen, f === "kcal" ? 0 : 1); });
  return { proPortion, pro100g: null, hinweis: "", quelle: "datenbank", stand: jetzt, rechnung };
}

/** Was einer Zeile fehlt: "lebensmittel", "menge" oder "". Bewusst Weggelassenes fehlt nicht. */
export const wasFehlt = (zeile) => (zeile.gering ? "" : !zeile.code ? (zeile.codeFest ? "" : "lebensmittel") : zeile.gramm === null ? "menge" : "");

/** Hat sich etwas geändert, das in die Rechnung eingeht? */
export const rechnungVeraltet = (alt, neu) => {
  const kern = (r) => JSON.stringify([r.portionen, r.zutaten.map((z) => [z.id, z.name, mengenText(z)])]);
  return kern(alt) !== kern(neu);
};

/** Berechnet minus vorhanden, gerundet wie angezeigt; null, wenn einer der Werte fehlt. */
export const nwAbstand = (vorhanden, berechnet, feld) =>
  (typeof vorhanden === "number" && typeof berechnet === "number" ? runde(berechnet - vorhanden, feld === "kcal" ? 0 : 1) || 0 : null);

const vorhandenerWert = (nw, f) => {
  const w = nw.proPortion && !(nw.ergaenzt || []).includes(f) ? nw.proPortion[f] : null;
  return w === null || w === undefined || w === "" ? null : parseNum(w);
};
/** Nährwerte, die mitgegeben wurden, also ohne später ergänzte. */
export const mitgegebeneWerte = (nw) => Object.fromEntries(NW_FELDER.map((f) => [f, vorhandenerWert(nw, f)]).filter(([, w]) => w !== null));
/** Importierte Nährwerte, bei denen etwas fehlt? */
export const hatLuecken = (nw) => !!nw && nw.quelle === "import" && Object.keys(mitgegebeneWerte(nw)).length < NW_FELDER.length;

/**
 * Importierte Werte und Berechnung ergänzen sich: Was der Import mitbringt, gilt, der Rest kommt aus
 * der Berechnung. Fehlt der Berechnung etwas, bleibt also der Wert aus dem Import stehen.
 * `ergaenzt` nennt die berechneten Felder, damit sie erkennbar bleiben und neu gerechnet werden können.
 */
export function ergaenzeNaehrwerte(nw, berechnet) {
  const proPortion = mitgegebeneWerte(nw);
  const ergaenzt = NW_FELDER.filter((f) => !(f in proPortion) && typeof berechnet.proPortion[f] === "number");
  for (const f of ergaenzt) proPortion[f] = berechnet.proPortion[f];
  // Ein Teil kann nicht größer sein als das Ganze, wenn beide aus verschiedenen Quellen kommen
  for (const [teil, ganzes] of [["gesaettigt", "fett"], ["zucker", "kohlenhydrate"]]) {
    if (!(teil in proPortion) || !(ganzes in proPortion) || proPortion[teil] <= proPortion[ganzes]) continue;
    if (ergaenzt.includes(teil)) proPortion[teil] = proPortion[ganzes];
    else if (ergaenzt.includes(ganzes)) proPortion[ganzes] = proPortion[teil];
  }
  const { rechnung, ergaenzt: _, ...rest } = nw;
  return ergaenzt.length ? { ...rest, proPortion, ergaenzt, rechnung: berechnet.rechnung } : { ...rest, proPortion };
}

/** Berechnete Nährwerte (ganz oder teilweise) nach einer Änderung neu rechnen. */
export function rechneNeu(rezept, db, bisher) {
  const berechnet = rechneNaehrwerte(rezept, db, bisher);
  return rezept.naehrwerte.quelle === "datenbank" ? berechnet : ergaenzeNaehrwerte(rezept.naehrwerte, berechnet);
}
