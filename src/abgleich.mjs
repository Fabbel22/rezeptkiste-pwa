/* ============================================================
   Rezept-Abgleich über das Konto (Gegenstück: worker/rezepte.mjs).
   Die App bleibt local-first: Sie arbeitet immer mit den Daten auf dem Gerät, dieses
   Modul gleicht sie im Hintergrund ab. Was geändert wurde, erkennt es am Vergleich mit
   dem zuletzt abgeglichenen Stand, die Rezepte selbst brauchen keine Zusatzfelder.

   stand = { aktiv, kiste, seit, rezepte: { id: {v, h} }, geloescht: [id], kategorien: [] }
     v = Version auf dem Server, h = Fingerabdruck des Inhalts beim letzten Abgleich.
   Gelöscht wird auf dem Server nur, was in `geloescht` steht (bewusst gelöscht).
   Fehlt ein Rezept aus anderem Grund, wird es neu geholt.
   ============================================================ */
import { normalisiereRezept, uid } from "./logik.mjs";

export const PAKET_ANZAHL = 20;
export const PAKET_ZEICHEN = 1_000_000;

export const leererStand = () => ({ aktiv: null, kiste: null, seit: 0, rezepte: {}, geloescht: [], kategorien: [] });

export function normalisiereStand(s) {
  const x = s && typeof s === "object" ? s : {};
  return {
    ...leererStand(), ...x,
    rezepte: x.rezepte && typeof x.rezepte === "object" ? x.rezepte : {},
    geloescht: Array.isArray(x.geloescht) ? x.geloescht : [],
    kategorien: Array.isArray(x.kategorien) ? x.kategorien : [],
  };
}

export const loeschungMerken = (stand, id) => ({ ...stand, geloescht: [...new Set([...stand.geloescht, id])] });

// Gleicher Inhalt = gleicher Text, egal in welcher Reihenfolge die Felder stehen
function kanonisch(x) {
  if (Array.isArray(x)) return "[" + x.map(kanonisch).join(",") + "]";
  if (x && typeof x === "object") {
    return "{" + Object.keys(x).filter((k) => x[k] !== undefined).sort()
      .map((k) => JSON.stringify(k) + ":" + kanonisch(x[k])).join(",") + "}";
  }
  return JSON.stringify(x === undefined ? null : x);
}

// 53-Bit-Fingerabdruck (cyrb53), reicht zum Erkennen von Änderungen
export function streuwert(text) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export const fingerabdruck = (rezept) => streuwert(kanonisch(normalisiereRezept(rezept)));

/** Inhalt ohne IDs und Anlagezeit: erkennt dasselbe Rezept, das auf zwei Geräten einzeln angelegt wurde. */
export function inhaltsSchluessel(rezept) {
  const { id, erstellt, ...r } = normalisiereRezept(rezept);
  let text = kanonisch(r);
  r.zutaten.forEach((z, i) => { text = text.split(JSON.stringify(z.id)).join('"z' + i + '"'); });
  return text;
}

const merke = (r, version) => ({ v: version, h: fingerabdruck(r) });

/** Fehlt ein abgeglichenes Rezept, ohne gelöscht worden zu sein (Speicher geleert), alles neu holen. */
export function vorbereiten(rezepte, stand) {
  const da = new Set(rezepte.map((r) => r.id));
  const weg = new Set(stand.geloescht);
  const verloren = Object.keys(stand.rezepte).filter((id) => !da.has(id) && !weg.has(id));
  const geloescht = stand.geloescht.filter((id) => !da.has(id) && stand.rezepte[id]);
  const bekannt = { ...stand.rezepte };
  for (const id of verloren) delete bekannt[id];
  return { ...stand, rezepte: bekannt, geloescht, seit: verloren.length ? 0 : stand.seit };
}

/** Übernimmt Rezepte vom Server. Lokal Geändertes bleibt stehen, den Konflikt klärt das Senden. */
export function nachHolen(rezepte, stand, vomServer) {
  let liste = rezepte;
  const bekannt = { ...stand.rezepte };
  const weg = new Set(stand.geloescht);
  for (const s of vomServer) {
    const alt = bekannt[s.id];
    if (alt && alt.v >= s.version) continue;
    const lokal = liste.find((r) => r.id === s.id);
    const geaendert = lokal ? !alt || fingerabdruck(lokal) !== alt.h : weg.has(s.id);
    if (s.daten === null) {
      if (geaendert) continue;
      if (lokal) liste = liste.filter((r) => r.id !== s.id);
      delete bekannt[s.id];
      weg.delete(s.id);
      continue;
    }
    const neu = normalisiereRezept({ ...s.daten, id: s.id });
    if (geaendert) {
      if (lokal && fingerabdruck(lokal) === fingerabdruck(neu)) bekannt[s.id] = merke(neu, s.version);
      continue;
    }
    if (lokal) liste = liste.map((r) => (r.id === s.id ? neu : r));
    else {
      // Noch nie abgeglichen, aber inhaltsgleich: zu einem Rezept zusammenführen statt doppelt anzeigen
      const schluessel = inhaltsSchluessel(neu);
      const zwilling = liste.find((r) => !bekannt[r.id] && r.titel === neu.titel && inhaltsSchluessel(r) === schluessel);
      liste = zwilling ? liste.map((r) => (r === zwilling ? neu : r)) : [...liste, neu];
    }
    bekannt[s.id] = merke(neu, s.version);
  }
  return { rezepte: liste, stand: { ...stand, rezepte: bekannt, geloescht: [...weg] } };
}

/** Das nächste Paket an lokalen Änderungen. `auslassen`: vom Server abgewiesene IDs. */
export function naechstesPaket(rezepte, stand, auslassen = new Set()) {
  const paket = [];
  let zeichen = 0;
  const passt = (a) => {
    const n = a.daten ? JSON.stringify(a.daten).length : 40;
    if (paket.length >= PAKET_ANZAHL || (paket.length && zeichen + n > PAKET_ZEICHEN)) return false;
    paket.push(a);
    zeichen += n;
    return true;
  };
  for (const id of stand.geloescht) {
    if (!auslassen.has(id) && stand.rezepte[id] && !passt({ id, basis: stand.rezepte[id].v, daten: null })) return paket;
  }
  for (const r of rezepte) {
    const alt = stand.rezepte[r.id];
    if (auslassen.has(r.id) || (alt && alt.h === fingerabdruck(r))) continue;
    if (!passt({ id: r.id, basis: alt ? alt.v : 0, daten: normalisiereRezept(r) })) break;
  }
  return paket;
}

export const kopieTitel = (titel, geraet) => `${titel} (Kopie von ${geraet || "anderem Gerät"})`;

/**
 * Verarbeitet die Antwort auf ein Paket. Regeln bei Konflikten:
 *  - beide geändert: die Server-Fassung bleibt, die eigene wird als Kopie gespeichert
 *  - gelöscht gegen geändert: die Änderung gewinnt
 * Mit `nurBestaetigtes` (während ein Rezept bearbeitet wird) bleiben die Rezepte unangetastet.
 */
export function nachSenden(rezepte, stand, paket, ergebnisse, { geraet, nurBestaetigtes = false } = {}) {
  let liste = rezepte;
  let kopien = 0;
  const bekannt = { ...stand.rezepte };
  const weg = new Set(stand.geloescht);
  const abgewiesen = [];
  paket.forEach((a, i) => {
    const e = ergebnisse[i];
    if (!e || e.fehler) { abgewiesen.push({ id: a.id, grund: (e && e.fehler) || "keine Antwort" }); return; }
    if (e.ok) {
      if (a.daten) bekannt[a.id] = merke(a.daten, e.version);
      else { delete bekannt[a.id]; weg.delete(a.id); }
      return;
    }
    if (nurBestaetigtes) return;
    if (e.daten === null) {
      if (a.daten) bekannt[a.id] = { v: e.version, h: "" }; // Änderung gewinnt: erneut senden
      else { delete bekannt[a.id]; weg.delete(a.id); }
      return;
    }
    const server = normalisiereRezept({ ...e.daten, id: a.id });
    const lokal = liste.find((r) => r.id === a.id);
    weg.delete(a.id);
    bekannt[a.id] = merke(server, e.version);
    if (!lokal) { liste = [...liste, server]; return; }
    liste = liste.map((r) => (r.id === a.id ? server : r));
    if (a.daten && fingerabdruck(lokal) !== fingerabdruck(server)) {
      liste = [...liste, { ...normalisiereRezept(lokal), id: uid(), titel: kopieTitel(lokal.titel, geraet) }];
      kopien++;
    }
  });
  return { rezepte: liste, stand: { ...stand, rezepte: bekannt, geloescht: [...weg] }, kopien, abgewiesen };
}

const vereint = (a, b) => [...new Set([...a, ...b])];

/**
 * Ein vollständiger Abgleich: erst holen, dann senden.
 *  anfrage(pfad, body?)  -> Antwort als Objekt, wirft bei Fehlern
 *  lesen()               -> { rezepte, kategorien, stand } (immer der aktuelle Stand)
 *  schreiben({rezepte?, kategorien?, stand}) -> false, wenn der Speicher voll ist
 *  pausiert()            -> true, solange ein Rezept bearbeitet wird
 */
export async function abgleichen({ anfrage, lesen, schreiben, pausiert = () => false, geraet }) {
  const bericht = { status: "ok", kopien: 0, abgewiesen: [] };
  const ende = (status) => ({ ...bericht, status });
  let { rezepte, stand } = lesen();
  if (!stand.aktiv) return ende("aus");
  if (pausiert()) return ende("pausiert");
  if (!schreiben({ stand: vorbereiten(rezepte, stand) })) return ende("speicherVoll");

  // Passt das Konto nicht zum Stand, nichts senden und neu fragen
  const fremd = (kiste) => {
    const s = lesen().stand;
    if (!s.kiste || s.kiste === kiste) return false;
    schreiben({ stand: { ...leererStand(), kiste } });
    return true;
  };

  let mehr = true;
  while (mehr) {
    const antwort = await anfrage("/api/sync?seit=" + lesen().stand.seit);
    if (fremd(antwort.kiste)) return ende("anderesKonto");
    if (pausiert()) return ende("pausiert");
    const jetzt = lesen();
    if (!jetzt.stand.aktiv) return ende("aus");
    const n = nachHolen(jetzt.rezepte, jetzt.stand, antwort.rezepte);
    if (!schreiben({
      rezepte: n.rezepte === jetzt.rezepte ? undefined : n.rezepte,
      kategorien: antwort.kategorien.some((k) => !jetzt.kategorien.includes(k))
        ? vereint(jetzt.kategorien, antwort.kategorien) : undefined,
      stand: { ...n.stand, kiste: antwort.kiste, seit: antwort.seit, kategorien: antwort.kategorien },
    })) return ende("speicherVoll");
    mehr = antwort.mehr;
  }

  const auslassen = new Set();
  for (let runde = 0; runde < 500; runde++) {
    if (pausiert()) return ende("pausiert");
    const vorher = lesen();
    const paket = naechstesPaket(vorher.rezepte, vorher.stand, auslassen);
    const neueKategorien = vorher.kategorien.filter((k) => !vorher.stand.kategorien.includes(k));
    if (!paket.length && (runde > 0 || !neueKategorien.length)) break;
    const antwort = await anfrage("/api/sync", { aenderungen: paket, kategorien: neueKategorien });
    if (fremd(antwort.kiste)) return ende("anderesKonto");
    const jetzt = lesen();
    const n = nachSenden(jetzt.rezepte, jetzt.stand, paket, antwort.ergebnisse,
      { geraet, nurBestaetigtes: pausiert() });
    if (!schreiben({
      rezepte: n.rezepte === jetzt.rezepte ? undefined : n.rezepte,
      stand: { ...n.stand, kategorien: antwort.kategorien },
    })) return ende("speicherVoll");
    bericht.kopien += n.kopien;
    for (const a of n.abgewiesen) { auslassen.add(a.id); bericht.abgewiesen.push(a); }
  }
  return bericht;
}
