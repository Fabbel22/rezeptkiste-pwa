/* ============================================================
   Einkaufslisten über das Konto auf allen Geräten (Gegenstück: worker/konto-listen.mjs).
   Die Einträge jeder Liste gleicht useEinkaufSync über ihre Operationen ab. Dieses Modul klärt,
   welche Listen es gibt, wie sie heißen und ob sie aktiv sind.

   einkauf.konto = { id, austragen: [listeId] }   Konto der Listen und noch nicht gemeldetes Löschen
   liste.konto   = { name, inaktiv, geteilt }     Stand auf dem Server beim letzten Abgleich;
                                                  fehlt er, steht die Liste (noch) nicht im Konto
   liste.sync.privat = true   eigene Liste, nur auf den Geräten des Kontos
   liste.sync.neu = true      wird gerade angelegt, der Server hat das noch nicht bestätigt
   ============================================================ */
import { abgleichUebernehmen, listeAktualisieren, neueEinkaufsliste } from "./logik.mjs";

const FELDER = ["name", "inaktiv", "geteilt"];
const kontoVon = (einkauf) => einkauf.konto || { id: null, austragen: [] };
const felderVon = (l) => ({ name: l.name, inaktiv: l.inaktiv === true, geteilt: !!l.sync && !l.sync.privat });
const mitListeId = (einkauf, listeId) => einkauf.listen.find((l) => l.sync && l.sync.listeId === listeId);

/** Machen auch andere bei der Liste mit? Eigene Listen gleichen sich nur zwischen den eigenen Geräten ab. */
export const istGeteilt = (l) => !!(l && l.sync && !l.sync.privat);

/** 12 Zeichen base64url wie neueListeId in server/kern.mjs, zugleich der Zugriffsschlüssel. */
export const neueId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9))))
  .replace(/\+/g, "-").replace(/\//g, "_");

/** Was der Server noch nicht weiß: geänderte Felder, beigetretene und entfernte Listen. */
export function offeneAenderungen(einkauf) {
  const aenderungen = [];
  for (const l of einkauf.listen) {
    if (!l.sync || l.sync.neu) continue;
    const jetzt = felderVon(l);
    if (!l.konto) { aenderungen.push({ listeId: l.sync.listeId, eintragen: true, name: jetzt.name, inaktiv: jetzt.inaktiv }); continue; }
    const anders = FELDER.filter((f) => jetzt[f] !== l.konto[f]);
    if (anders.length) aenderungen.push({ listeId: l.sync.listeId, ...Object.fromEntries(anders.map((f) => [f, jetzt[f]])) });
  }
  return { aenderungen, austragen: kontoVon(einkauf).austragen };
}

/** Listen, die es bisher nur auf diesem Gerät gibt. */
export const anzulegen = (einkauf) => einkauf.listen.filter((l) => !l.sync || l.sync.neu);

/** Ändert sich, sobald es etwas zu melden gibt; leer = alles abgeglichen. */
export function offenSchluessel(einkauf) {
  const { aenderungen, austragen } = offeneAenderungen(einkauf);
  const neu = anzulegen(einkauf).map((l) => l.id);
  return aenderungen.length || austragen.length || neu.length ? JSON.stringify([aenderungen, austragen, neu]) : "";
}

/**
 * Übernimmt die Listen des Kontos. `vorher` ist der Stand beim Senden: Was seitdem auf dem Gerät
 * geändert wurde, bleibt und geht beim nächsten Mal raus. Eine Liste, die im Konto stand und jetzt
 * fehlt, wurde auf einem anderen Gerät gelöscht.
 */
export function kontoUebernehmen(einkauf, vorher, antwort) {
  const gesendet = new Set(kontoVon(vorher).austragen);
  const austragen = kontoVon(einkauf).austragen.filter((id) => !gesendet.has(id));
  const server = new Map(antwort.listen.map((s) => [s.listeId, s]));

  const listen = [];
  for (const l of einkauf.listen) {
    const s = l.sync && server.get(l.sync.listeId);
    const alt = l.sync && mitListeId(vorher, l.sync.listeId);
    if (!s) {
      if (!(l.konto && alt && alt.konto)) listen.push(l);
      continue;
    }
    server.delete(s.listeId);
    if (l.sync.neu) { listen.push(l); continue; } // Anlegen erst abschließen
    const damals = alt ? felderVon(alt) : felderVon(l), jetzt = felderVon(l);
    const wert = Object.fromEntries(FELDER.map((f) => [f, jetzt[f] !== damals[f] ? jetzt[f] : s[f]]));
    const konto = { name: s.name, inaktiv: s.inaktiv, geteilt: s.geteilt };
    if (FELDER.every((f) => wert[f] === jetzt[f] && l.konto && l.konto[f] === konto[f])) { listen.push(l); continue; }
    const { inaktiv, ...rest } = l;
    const { privat, ...sync } = l.sync;
    listen.push({
      ...rest, name: wert.name, ...(wert.inaktiv ? { inaktiv: true } : {}), konto,
      sync: wert.geteilt ? sync : { ...sync, privat: true },
    });
  }
  for (const s of server.values()) {
    if (austragen.includes(s.listeId)) continue;
    listen.push({
      ...neueEinkaufsliste(s.name, {
        id: s.listeId, erstellt: s.erstellt, geaendert: s.erstellt, ...(s.inaktiv ? { inaktiv: true } : {}),
        sync: { listeId: s.listeId, version: 0, ausstehend: [], ...(s.geteilt ? {} : { privat: true }) },
      }),
      konto: { name: s.name, inaktiv: s.inaktiv, geteilt: s.geteilt },
    });
  }
  const gleich = listen.length === einkauf.listen.length && listen.every((l, i) => l === einkauf.listen[i]);
  const k = einkauf.konto;
  if (gleich && k && k.id === antwort.konto && k.austragen.length === austragen.length) return einkauf;
  return { ...einkauf, listen, konto: { id: antwort.konto, austragen } };
}

/** Vor dem Anlegen: Die ID wird gemerkt, damit ein zweiter Versuch dieselbe Liste trifft. */
export const anlegenBeginnen = (einkauf, id, listeId = neueId()) => listeAktualisieren(einkauf, id, (l) =>
  (l.sync ? l : { ...l, sync: { listeId, version: 0, ausstehend: [], privat: true, neu: true } }));

/** Nach dem Anlegen. `gesendet` ist die Liste, wie sie an den Server ging. */
export const anlegenAbschliessen = (einkauf, id, gesendet, antwort) => listeAktualisieren(einkauf, id, (l) => {
  if (!l.sync || !l.sync.neu || l.sync.listeId !== gesendet.sync.listeId) return l;
  const { neu, ...sync } = l.sync;
  // Gab es die Liste schon (Antwort ging beim ersten Mal verloren), alle Änderungen noch einmal senden
  const enthalten = antwort.neu ? gesendet.sync.ausstehend.length : 0;
  return {
    ...abgleichUebernehmen({ ...l, sync }, sync.listeId, enthalten, antwort),
    statistik: null, konto: { name: gesendet.name, inaktiv: gesendet.inaktiv === true, geteilt: false },
  };
});

/** Die Liste soll auch aus dem Konto verschwinden (gelöscht oder verlassen). */
export function austragenMerken(einkauf, liste) {
  if (!liste.sync || !(liste.konto || liste.sync.neu)) return einkauf;
  const k = kontoVon(einkauf);
  return { ...einkauf, konto: { ...k, austragen: [...new Set([...k.austragen, liste.sync.listeId])] } };
}

/**
 * Löst die Listen vom Konto (Konto gelöscht oder ein anderes angemeldet). Eigene Listen bleiben als
 * Kopie auf dem Gerät, geteilte gleichen sich weiter über ihren Code ab.
 */
export function listenLoesen(einkauf) {
  const { konto, ...rest } = einkauf;
  return {
    ...rest,
    listen: einkauf.listen.map(({ konto: k, ...l }) => (l.sync && l.sync.privat ? { ...l, sync: null } : l)),
  };
}

/**
 * Ein vollständiger Abgleich: Änderungen melden, Listen des Kontos übernehmen, eigene Listen anlegen.
 *  anfrage(pfad, body) -> Antwort als Objekt, wirft bei Fehlern (status = HTTP-Status)
 *  lesen()             -> einkauf, immer der aktuelle Stand
 *  schreiben(fn)       -> ändert einkauf
 *  angelegt(statistik, artikel) -> die Liste zählt ab jetzt der Server
 *  weiter()            -> false, wenn sich inzwischen jemand ab- oder umgemeldet hat
 *  fehlend             -> Set mit Listen, die es auf dem Server nicht mehr gibt
 * Gehören die Listen auf dem Gerät zu einem anderen Konto, passiert nichts: { anderesKonto: id }.
 */
export async function listenAbgleichen({ anfrage, lesen, schreiben, angelegt, weiter = () => true, fehlend = new Set() }) {
  const vorher = lesen();
  const konto = kontoVon(vorher).id;
  const offen = offeneAenderungen(vorher);
  let antwort;
  try {
    antwort = await anfrage("/api/konto-listen", {
      konto, austragen: offen.austragen, aenderungen: offen.aenderungen.filter((a) => !fehlend.has(a.listeId)),
    });
  } catch (e) {
    if (e.status !== 409) throw e;
    return { anderesKonto: (await anfrage("/api/konto-listen", {})).konto };
  }
  if (!weiter()) return {};
  for (const id of antwort.fehlt || []) fehlend.add(id);
  schreiben((e) => kontoUebernehmen(e, vorher, antwort));

  for (const { id } of anzulegen(lesen())) {
    schreiben((e) => anlegenBeginnen(e, id));
    const l = lesen().listen.find((x) => x.id === id);
    if (!l || !l.sync || !l.sync.neu) continue;
    const r = await anfrage("/api/konto-listen/" + encodeURIComponent(l.sync.listeId),
      { konto: antwort.konto, artikel: l.artikel, name: l.name, inaktiv: l.inaktiv === true });
    if (!weiter()) return {};
    angelegt(l.statistik, r.artikel);
    schreiben((e) => anlegenAbschliessen(e, id, l, r));
  }
  return {};
}
