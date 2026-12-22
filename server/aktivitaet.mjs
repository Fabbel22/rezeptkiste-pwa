/* Was die Person getan hat, als Grundlage für Kochstatistik und Level: gekochte Gerichte und
   angelegte Rezepte. Jeder Eintrag hat einen festen Schlüssel, deshalb lassen sich mehrere Geräte
   einfach vereinigen, ohne etwas doppelt zu zählen. Einträge bleiben, wenn das Rezept gelöscht wird.

   aktivitaet = { konto, eintraege, offen }
     eintraege: { [schluessel]: { art, id, tag: "2026-12-22", name, weg, zeit } }
       gekocht: Schlüssel "gekocht|<Rezept>|<Tag>" – jedes Rezept zählt einmal am Tag
       rezept:  Schlüssel "rezept|<Rezept>", tag = Tag des Anlegens
     offen: Schlüssel, die das Konto noch nicht kennt; konto = zu wem die Einträge gehören */

export const leereAktivitaet = () => ({ konto: null, eintraege: {}, offen: [] });
export const schluesselVon = (e) => (e.art === "gekocht" ? ["gekocht", e.id, e.tag] : ["rezept", e.id]).join("|");

/** Kalendertag auf diesem Gerät, "2026-12-22". */
export function tagVon(zeit = Date.now()) {
  const d = new Date(zeit), zwei = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" + zwei(d.getDate());
}

const gueltig = (e) => !!e && (e.art === "gekocht" || e.art === "rezept") && typeof e.id === "string" && !!e.id
  && /^\d{4}-\d{2}-\d{2}$/.test(e.tag);
const bereinigt = (e) => ({
  art: e.art, id: e.id, tag: e.tag, name: String(e.name || "").slice(0, 200), weg: !!e.weg, zeit: Number(e.zeit) || 0,
});

export function normalisiereAktivitaet(a) {
  const neu = leereAktivitaet();
  if (!a || typeof a !== "object") return neu;
  for (const e of Object.values(a.eintraege || {})) if (gueltig(e)) neu.eintraege[schluesselVon(e)] = bereinigt(e);
  neu.offen = [...new Set(Array.isArray(a.offen) ? a.offen : [])].filter((k) => k in neu.eintraege);
  neu.konto = typeof a.konto === "string" ? a.konto : null;
  return neu;
}

function eintragen(a, neue) {
  if (!neue.length) return a;
  const eintraege = { ...a.eintraege }, offen = new Set(a.offen);
  for (const e of neue) { eintraege[schluesselVon(e)] = bereinigt(e); offen.add(schluesselVon(e)); }
  return { ...a, eintraege, offen: [...offen] };
}

export const istGekocht = (a, id, tag) => {
  const e = a.eintraege[schluesselVon({ art: "gekocht", id, tag })];
  return !!e && !e.weg;
};
/** Merkt „an diesem Tag gekocht“ oder nimmt es zurück (gekocht = false). */
export function kochenMerken(a, rezept, zeit = Date.now(), gekocht = true) {
  const tag = tagVon(zeit);
  if (istGekocht(a, rezept.id, tag) === gekocht) return a;
  return eintragen(a, [{ art: "gekocht", id: rezept.id, tag, name: rezept.titel, weg: !gekocht, zeit }]);
}

/** Nimmt Rezepte auf, die noch keinen Eintrag haben. Gibt dasselbe Objekt zurück, wenn nichts fehlt. */
export function rezepteErgaenzen(a, rezepte) {
  return eintragen(a, rezepte.filter((r) => !(("rezept|" + r.id) in a.eintraege))
    .map((r) => ({ art: "rezept", id: r.id, tag: tagVon(Number(r.erstellt) || Date.now()), name: r.titel, zeit: 0 })));
}

/** Einträge vom Server übernehmen. Was hier noch nicht gesendet ist, hat Vorrang. */
export function vomKonto(a, konto, zeilen) {
  const offen = new Set(a.offen), eintraege = { ...a.eintraege };
  for (const e of zeilen) if (gueltig(e) && !offen.has(schluesselVon(e))) eintraege[schluesselVon(e)] = bereinigt(e);
  return { ...a, konto, eintraege };
}

/** Gesendete Einträge abhaken, außer sie haben sich während der Anfrage geändert. */
export function gesendet(a, konto, zeilen) {
  const fertig = new Set(zeilen.filter((e) => {
    const jetzt = a.eintraege[schluesselVon(e)];
    return jetzt && jetzt.zeit === e.zeit && jetzt.weg === e.weg;
  }).map(schluesselVon));
  return { ...a, konto, offen: a.offen.filter((k) => !fertig.has(k)) };
}

/** Einträge aus einem Backup dazunehmen, Vorhandenes bleibt. */
export function ausBackup(a, backup) {
  return eintragen(a, Object.entries(normalisiereAktivitaet(backup).eintraege)
    .filter(([k]) => !(k in a.eintraege)).map(([, e]) => e));
}

/**
 * Kochstatistik, optional nur für einen Monat ("2026-12"). rezepte liefert die aktuellen Titel,
 * gelöschte Rezepte behalten den Namen von damals. Häufigstes zuerst.
 */
export function kochstatistik(a, rezepte = [], { monat } = {}) {
  const titel = new Map(rezepte.map((r) => [r.id, r.titel]));
  const gerichte = new Map();
  let gesamt = 0;
  for (const e of Object.values(a.eintraege)) {
    if (e.art !== "gekocht" || e.weg || (monat && !e.tag.startsWith(monat))) continue;
    gesamt += 1;
    const g = gerichte.get(e.id) || { id: e.id, name: "", anzahl: 0, zuletzt: "" };
    g.anzahl += 1;
    if (e.tag >= g.zuletzt) Object.assign(g, { zuletzt: e.tag, name: titel.get(e.id) || e.name || "Gelöschtes Rezept" });
    gerichte.set(e.id, g);
  }
  return {
    gesamt,
    gerichte: [...gerichte.values()].sort((x, y) => y.anzahl - x.anzahl || (x.zuletzt < y.zuletzt ? 1 : x.zuletzt > y.zuletzt ? -1 : 0)
      || x.name.localeCompare(y.name, "de")),
  };
}

/** Konto gelöscht: Die Einträge bleiben auf dem Gerät und gehen ans nächste Konto. */
export const vomKontoLoesen = (a) => ({ ...a, konto: null, offen: Object.keys(a.eintraege) });

/** Anderes Konto auf diesem Gerät: Gesendetes liegt beim bisherigen Konto, nur Ungesendetes kommt mit. */
export const nurUngesendetes = (a) => ({
  ...a, konto: null, eintraege: Object.fromEntries(a.offen.map((k) => [k, a.eintraege[k]])),
});
