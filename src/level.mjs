/* Level-System: vier Kategorien mit Rängen von Eisen bis Challenger, dazu ein Gesamtlevel.
   Punkte werden nie gespeichert, sondern immer aus Aktivität und Einkaufsstatistik berechnet. */

export const RAENGE = [
  ["Eisen", 0], ["Bronze", 50], ["Silber", 150], ["Gold", 300], ["Platin", 500],
  ["Smaragd", 800], ["Diamant", 1200], ["Meister", 1800], ["Großmeister", 2700], ["Challenger", 4000],
].map(([name, ab]) => ({ name, ab }));

export const REZEPTE_JE_MONAT = 10;
export const EINKAUF_JE_MONAT = 150;
/** je = Punkte pro Stück */
export const KATEGORIEN = [
  { id: "kochen", name: "Kochen", je: 10, einzahl: "Gericht", mehrzahl: "Gerichte",
    regel: "10 Punkte für jedes Gericht, das du im Kochmodus zu Ende kochst oder als gekocht markierst. Jedes Rezept zählt einmal am Tag." },
  { id: "rezepte", name: "Rezepte", je: 20, einzahl: "Rezept", mehrzahl: "Rezepte",
    regel: "20 Punkte für jedes neue Rezept, egal ob angelegt oder importiert. Pro Monat zählen höchstens " + REZEPTE_JE_MONAT + "." },
  { id: "vielfalt", name: "Vielfalt", je: 20, einzahl: "neues Gericht", mehrzahl: "neue Gerichte",
    regel: "20 Punkte für jedes Rezept, das du zum ersten Mal kochst." },
  { id: "einkauf", name: "Einkauf", je: 1, einzahl: "Eintrag", mehrzahl: "Einträge",
    regel: "1 Punkt für jeden Eintrag, den du aufschreibst oder abhakst. Pro Monat zählen höchstens " + EINKAUF_JE_MONAT + "." },
];

/** Rang zu einer Punktzahl: { rang, naechster (oder null), fehlt, anteil 0..1 } */
export function rangVon(punkte) {
  let rang = 0;
  while (rang + 1 < RAENGE.length && punkte >= RAENGE[rang + 1].ab) rang += 1;
  const naechster = RAENGE[rang + 1] || null, ab = RAENGE[rang].ab;
  return {
    rang, naechster, fehlt: naechster ? naechster.ab - punkte : 0,
    anteil: naechster ? (punkte - ab) / (naechster.ab - ab) : 1,
  };
}

/** Punkte, ab denen ein Gesamtlevel erreicht ist: 0, 50, 150, 300, 500 … nach oben offen. */
export const levelAb = (level) => 25 * level * (level - 1);
export function levelVon(punkte) {
  let level = 1;
  while (punkte >= levelAb(level + 1)) level += 1;
  return {
    level, fehlt: levelAb(level + 1) - punkte,
    anteil: (punkte - levelAb(level)) / (levelAb(level + 1) - levelAb(level)),
  };
}

const gedeckelt = (monate, max) => Object.values(monate).reduce((s, n) => s + Math.min(max, n), 0);

/** Einträge der Einkaufsstatistik je Monat: { "2026-12": 43 } */
export function einkaufJeMonat(zeilen) {
  const monate = {};
  for (const z of zeilen) monate[z.monat] = (monate[z.monat] || 0) + z.auf + z.ab;
  return monate;
}
/** Konto und Gerät zählen teils dasselbe, deshalb gilt je Monat der größere Wert. */
export function groessereMonate(a, b) {
  const monate = { ...a };
  for (const [m, n] of Object.entries(b)) monate[m] = Math.max(monate[m] || 0, n);
  return monate;
}

export function levelStand(aktivitaet, einkauf = {}) {
  let gekocht = 0;
  const verschiedene = new Set(), rezepte = {};
  for (const e of Object.values(aktivitaet.eintraege)) {
    if (e.weg) continue;
    if (e.art === "gekocht") { gekocht += 1; verschiedene.add(e.id); }
    else { const m = e.tag.slice(0, 7); rezepte[m] = (rezepte[m] || 0) + 1; }
  }
  const anzahl = {
    kochen: gekocht, vielfalt: verschiedene.size,
    rezepte: gedeckelt(rezepte, REZEPTE_JE_MONAT), einkauf: gedeckelt(einkauf, EINKAUF_JE_MONAT),
  };
  const kategorien = KATEGORIEN.map((k) => {
    const punkte = anzahl[k.id] * k.je;
    return { ...k, anzahl: anzahl[k.id], punkte, ...rangVon(punkte) };
  });
  const punkte = kategorien.reduce((s, k) => s + k.punkte, 0);
  return { punkte, ...levelVon(punkte), kategorien };
}

export const stueckText = (k, n) => n.toLocaleString("de-DE") + " " + (n === 1 ? k.einzahl : k.mehrzahl);
export const fehltText = (k) => (k.naechster
  ? "Noch " + stueckText(k, Math.ceil(k.fehlt / k.je)) + " bis " + k.naechster.name : "Höchster Rang erreicht");

/** Was sich zwischen zwei Ständen verbessert hat: { level (neu erreicht) oder null, kategorien: [{ …, plus, aufstieg }] } */
export function fortschrittZwischen(vorher, nachher) {
  return {
    level: nachher.level > vorher.level ? nachher.level : null,
    kategorien: nachher.kategorien.map((k, i) => ({
      ...k, plus: k.punkte - vorher.kategorien[i].punkte, aufstieg: k.rang > vorher.kategorien[i].rang,
    })).filter((k) => k.plus > 0),
  };
}
