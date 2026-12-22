/* Statistik einer Einkaufsliste: wer schreibt was wie oft auf, wer hakt was wie oft ab.
   Genutzt vom Server (geteilte Listen, Urheber = Konto) und von der App (eigene Listen, nur
   auf dem Gerät), damit beide gleich zählen. Grundlage sind die Protokoll-Einträge aus
   opsAnwenden in kern.mjs. Anders als der Verlauf wird summiert statt aufgelistet, deshalb
   bleibt die Statistik erhalten, solange es die Liste gibt.

   statistik = { seit, zeilen, marken }
     zeilen: [{ monat: "2026-12", artikel: "milch", name: "Milch", nutzer, wer, auf, ab, zuletzt }]
     marken: [{ key, artikel, monat, nutzer, zeit }] = wer die gerade abgehakten Einträge abgehakt hat */

export const STATISTIK_MAX = 2000;
/** So lange gilt ein zurückgenommener Haken als Vertipper und zählt nicht. */
export const VERTIPPT_MS = 10 * 60 * 1000;

export const artikelSchluessel = (name) => String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
const monatVon = (zeit) => new Date(zeit).toISOString().slice(0, 7);

/** Konten zählen nach ihrer ID, damit ein neuer Anzeigename niemanden verdoppelt. */
function nutzerSchluessel(akteur) {
  if (akteur && akteur.art === "konto") return "konto:" + akteur.nutzer_id;
  if (akteur && akteur.art === "geraet") return "geraet:" + akteur.name;
  return "unbekannt";
}

/** Zählt Protokoll-Einträge [{ typ, key, name, checked?, … }] dazu und gibt eine neue Statistik zurück. */
export function statistikErgaenzen(statistik, eintraege, akteur, zeit) {
  const s = statistik || { seit: zeit, zeilen: [], marken: [] };
  if (!eintraege.length) return s;
  const zeilen = s.zeilen.map((z) => ({ ...z }));
  let marken = s.marken;
  const nutzer = nutzerSchluessel(akteur);
  const monat = monatVon(zeit);

  const zaehle = (roh, feld) => {
    const name = String(roh).trim(), artikel = artikelSchluessel(name);
    let z = zeilen.find((x) => x.monat === monat && x.nutzer === nutzer && x.artikel === artikel);
    if (!z) zeilen.push(z = { monat, artikel, name, nutzer, wer: "", auf: 0, ab: 0, zuletzt: zeit });
    Object.assign(z, { name, wer: String((akteur && akteur.name) || ""), zuletzt: zeit, [feld]: z[feld] + 1 });
  };
  const ohneMarke = (key) => { marken = marken.filter((m) => m.key !== key); };

  for (const e of eintraege) {
    if (e.typ === "ergaenzen") {
      // Schon vorhandene Einträge zählen nur, wenn sie abgehakt waren und nun wieder gebraucht werden
      if (!e.vorhanden || e.wieder) { zaehle(e.name, "auf"); ohneMarke(e.key); }
    } else if (e.typ === "aendern" && e.vorher) {
      // Umbenannt (meist ein Tippfehler): das letzte Aufschreiben zählt für den neuen Namen
      const alt = zeilen.filter((z) => z.artikel === artikelSchluessel(e.vorher) && z.auf)
        .sort((a, b) => b.zuletzt - a.zuletzt)[0];
      if (!alt) continue;
      alt.auf -= 1;
      const artikel = artikelSchluessel(e.name);
      const neu = zeilen.find((z) => z.monat === alt.monat && z.nutzer === alt.nutzer && z.artikel === artikel);
      if (neu) Object.assign(neu, { name: e.name, auf: neu.auf + 1 });
      else zeilen.push({ ...alt, artikel, name: e.name, auf: 1, ab: 0 });
    } else if (e.typ === "haken" && e.checked) {
      zaehle(e.name, "ab");
      ohneMarke(e.key);
      marken = [...marken, { key: e.key, artikel: artikelSchluessel(e.name), monat, nutzer, zeit }];
    } else if (e.typ === "haken") {
      const m = marken.find((x) => x.key === e.key);
      const vertippt = m && zeit - m.zeit < VERTIPPT_MS
        && zeilen.find((z) => z.monat === m.monat && z.nutzer === m.nutzer && z.artikel === m.artikel);
      if (vertippt) vertippt.ab = Math.max(0, vertippt.ab - 1);
      else zaehle(e.name, "auf"); // Haken später wieder weg: steht erneut auf der Liste
      ohneMarke(e.key);
    } else if (e.typ === "entfernen") ohneMarke(e.key);
    else if (e.typ === "leeren" || e.typ === "setzen") marken = [];
  }
  return { ...s, zeilen: zeilen.filter((z) => z.auf || z.ab).slice(-STATISTIK_MAX), marken };
}

/** Einträge, mit denen eine Liste beginnt: aufgeschrieben von dem, der sie anlegt. */
export const startEintraege = (artikel) => (artikel || []).flatMap((a) => [
  { typ: "ergaenzen", key: a.key, name: a.name },
  ...(a.checked ? [{ typ: "haken", key: a.key, name: a.name, checked: true }] : []),
]);

/** Statistik für Listen von vor der Einführung: so weit nachgezählt, wie der Verlauf zurückreicht. */
export function statistikAusHistorie(historie, jetzt) {
  const h = historie || [];
  return h.reduce((s, e) => statistikErgaenzen(s, [e], e.akteur, e.zeit),
    { seit: h.length ? h[0].zeit : jetzt, zeilen: [], marken: [] });
}

/**
 * Fasst die Zeilen für die Anzeige zusammen, optional nur für einen Monat ("2026-12").
 * Ergebnis: { personen: [{ nutzer, wer, auf, ab }], artikel: [{ artikel, name, auf, ab, zuletzt, personen }] },
 * jeweils das Häufigste zuerst.
 */
export function statistikAuswerten(statistik, { monat } = {}) {
  const zeilen = ((statistik && statistik.zeilen) || []).filter((z) => !monat || z.monat === monat);
  // Der zuletzt benutzte Name gilt für alle Zeilen einer Person
  const namen = new Map();
  for (const z of [...zeilen].sort((a, b) => a.zuletzt - b.zuletzt)) namen.set(z.nutzer, z.wer || "Jemand");
  const dazu = (map, id, anfang, z) => {
    if (!map.has(id)) map.set(id, { ...anfang, auf: 0, ab: 0 });
    const x = map.get(id);
    x.auf += z.auf;
    x.ab += z.ab;
    return x;
  };
  const haeufigste = (map, name) => [...map.values()]
    .sort((a, b) => b.auf - a.auf || b.ab - a.ab || a[name].localeCompare(b[name], "de"));

  const personen = new Map(), artikel = new Map();
  for (const z of zeilen) {
    const wer = namen.get(z.nutzer);
    dazu(personen, z.nutzer, { nutzer: z.nutzer, wer }, z);
    const a = dazu(artikel, z.artikel, { artikel: z.artikel, name: z.name, zuletzt: 0, personen: new Map() }, z);
    if (z.zuletzt >= a.zuletzt) Object.assign(a, { name: z.name, zuletzt: z.zuletzt });
    dazu(a.personen, z.nutzer, { nutzer: z.nutzer, wer }, z);
  }
  return {
    personen: haeufigste(personen, "wer"),
    artikel: haeufigste(artikel, "name").map((a) => ({ ...a, personen: haeufigste(a.personen, "wer") })),
  };
}
