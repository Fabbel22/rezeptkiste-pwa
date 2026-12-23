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

/** Nimmt in der jüngsten passenden Zeile eins zurück (verändert zeilen) und gibt sie zurück. */
function zuruecknehmen(zeilen, name, feld) {
  const artikel = artikelSchluessel(name);
  const z = zeilen.filter((x) => x.artikel === artikel && x[feld]).sort((a, b) => b.zuletzt - a.zuletzt)[0];
  if (z) z[feld] -= 1;
  return z;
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
      const alt = zuruecknehmen(zeilen, e.vorher, "auf");
      if (!alt) continue;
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

/** So heißt in Verlauf und Statistik, wer sein Konto gelöscht hat. */
export const GELOESCHT_NAME = "Gelöschter Nutzer";

/** Macht die Zeilen eines gelöschten Kontos namenlos. Mehrere gelöschte Konten verschmelzen zu einer Person. */
export function statistikVergessen(statistik, nutzerId) {
  const alt = "konto:" + nutzerId, neu = "geloescht";
  const map = new Map();
  for (const z of statistik.zeilen) {
    const zeile = z.nutzer === alt ? { ...z, nutzer: neu, wer: GELOESCHT_NAME } : z;
    const id = JSON.stringify([zeile.monat, zeile.nutzer, zeile.artikel]), x = map.get(id);
    map.set(id, x ? { ...zeile, auf: x.auf + zeile.auf, ab: x.ab + zeile.ab, zuletzt: Math.max(x.zuletzt, zeile.zuletzt) } : zeile);
  }
  return {
    ...statistik, zeilen: [...map.values()],
    marken: statistik.marken.map((m) => (m.nutzer === alt ? { ...m, nutzer: neu } : m)),
  };
}

/** Einträge, mit denen eine Liste beginnt: aufgeschrieben von dem, der sie anlegt. */
export const startEintraege = (artikel) => (artikel || []).flatMap((a) => [
  { typ: "ergaenzen", key: a.key, name: a.name },
  ...(a.checked ? [{ typ: "haken", key: a.key, name: a.name, checked: true }] : []),
]);

/**
 * Zeilen einer eigenen Liste, wenn sie geteilt wird: Was gerade darauf steht, zählt ab jetzt der
 * Server (startEintraege) und wird hier abgezogen, sonst stünde es doppelt in der Statistik.
 */
export function zeilenBeimTeilen(statistik, artikel) {
  const zeilen = ((statistik && statistik.zeilen) || []).map((z) => ({ ...z }));
  for (const e of startEintraege(artikel)) zuruecknehmen(zeilen, e.name, e.typ === "haken" ? "ab" : "auf");
  return zeilen.filter((z) => z.auf || z.ab);
}

/** Fasst Zeilen mehrerer Listen zu einer je Monat und Eintrag zusammen, ohne Person. */
export function zeilenZusammenfassen(zeilen) {
  const map = new Map();
  for (const { monat, artikel, name, auf, ab, zuletzt } of zeilen) {
    const id = monat + "|" + artikel, x = map.get(id);
    if (!x) map.set(id, { monat, artikel, name, auf, ab, zuletzt });
    else map.set(id, {
      ...x, auf: x.auf + auf, ab: x.ab + ab, ...(zuletzt >= x.zuletzt ? { name, zuletzt } : {}),
    });
  }
  return [...map.values()];
}

/** Zeilen, die sich von vorher zu nachher geändert haben; ganz zurückgenommene mit 0. */
export function geaenderteZeilen(vorher, nachher) {
  const id = (z) => [z.monat, z.nutzer, z.artikel].join("|");
  const alt = new Map(((vorher && vorher.zeilen) || []).map((z) => [id(z), z]));
  const geaendert = nachher.zeilen.filter((z) => {
    const a = alt.get(id(z));
    alt.delete(id(z));
    return !a || a.auf !== z.auf || a.ab !== z.ab || a.name !== z.name;
  });
  // Volle Statistik: was fehlt, ist nur hinten herausgefallen und beim Konto weiter gültig
  const weg = nachher.zeilen.length < STATISTIK_MAX ? [...alt.values()].map((z) => ({ ...z, auf: 0, ab: 0 })) : [];
  return [...geaendert, ...weg];
}

/** Statistik für Listen von vor der Einführung: so weit nachgezählt, wie der Verlauf zurückreicht. */
export function statistikAusHistorie(historie, jetzt) {
  const h = historie || [];
  return h.reduce((s, e) => statistikErgaenzen(s, [e], e.akteur, e.zeit),
    { seit: h.length ? h[0].zeit : jetzt, zeilen: [], marken: [] });
}

/**
 * Fasst die Zeilen für die Anzeige zusammen, optional nur für einen Monat ("2026-12").
 * Zeilen ohne nutzer (eigene Statistik eines Kontos) gelten als eine Person.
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
