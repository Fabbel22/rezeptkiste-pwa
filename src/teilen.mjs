/* Rezepte per Link teilen: reine Logik ohne React (Gegenstück: worker/teilen.mjs).
   Das Rezept liegt als Momentaufnahme auf dem Server, der Link enthält nur einen zufälligen
   Token im Fragment: https://…/#rezept=<token>[&server=<url>] */
import { normalisiereRezept, uid } from "./logik.mjs";
import { inhaltsSchluessel } from "./abgleich.mjs";
import { STANDARD_KONTO_SERVER } from "./konto.mjs";

const basis = (url) => String(url || "").trim().replace(/\/+$/, "");

export function rezeptLink(appUrl, token, server) {
  const s = basis(server);
  return String(appUrl || "").replace(/#.*$/, "") + "#rezept=" + token
    + (s && s !== STANDARD_KONTO_SERVER ? "&server=" + encodeURIComponent(s) : "");
}

/** Findet den Link in einer Adresse oder in eingefügtem Text; { token, server } (server ggf. "") oder null. */
export function liesRezeptLink(text) {
  const m = String(text || "").match(/#rezept=([A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])(?:&server=([^\s&#]+))?/);
  if (!m) return null;
  let server = "";
  try { server = basis(decodeURIComponent(m[2] || "")); } catch (e) {}
  return { token: m[1], server: /^https?:\/\/[^\s/]+/i.test(server) ? server : "" };
}

const zahlen = (o) => (o && typeof o === "object"
  ? Object.fromEntries(Object.entries(o).filter(([, w]) => typeof w === "number")) : null);

const rechenzeile = (z) => ({
  id: String(z.id), name: String(z.name || ""), menge: String(z.menge || ""), code: String(z.code || ""), lebensmittel: String(z.lebensmittel || ""),
  gramm: typeof z.gramm === "number" ? z.gramm : null, kcal: typeof z.kcal === "number" ? z.kcal : null,
  ...(z.codeFest === true ? { codeFest: true } : {}), ...(z.grammFest === true ? { grammFest: true } : {}), ...(z.gering === true ? { gering: true } : {}),
});

/**
 * Nur der Inhalt des Rezepts, ohne Persönliches (Bewertung, eigene Kategorien, Anlagezeit).
 * Läuft beim Senden und beim Empfangen: Vom Server kommt damit nur an, was die App kennt.
 */
export function rezeptFuerLink(rezept) {
  const r = normalisiereRezept(rezept);
  const n = r.naehrwerte;
  return {
    titel: r.titel, beschreibung: r.beschreibung, portionen: r.portionen,
    zutaten: r.zutaten.map(z => ({ ...z, id: String(z.id) })),
    schritte: r.schritte, schrittZutaten: r.schrittZutaten,
    zutatenTags: r.zutatenTags, kategorieTags: r.kategorieTags,
    backform: { typ: String(r.backform.typ), mass: r.backform.mass },
    naehrwerte: n && {
      proPortion: zahlen(n.proPortion), pro100g: zahlen(n.pro100g),
      hinweis: String(n.hinweis || ""), quelle: String(n.quelle || ""), stand: Number(n.stand) || Date.now(),
      ...(Array.isArray(n.ergaenzt) ? { ergaenzt: n.ergaenzt.filter(f => typeof f === "string") } : {}),
      ...(Array.isArray(n.rechnung) ? { rechnung: n.rechnung.filter(z => z && typeof z === "object").map(rechenzeile) } : {}),
    },
    bild: r.bild, zeiten: r.zeiten,
  };
}

/** Geteiltes Rezept als neues eigenes Rezept. */
export const ausLink = (daten) => normalisiereRezept({ ...rezeptFuerLink(daten), id: uid(), erstellt: Date.now() });

/** Das eigene Rezept mit demselben Inhalt, falls es schon in der Kiste liegt. */
export function schonVorhanden(rezepte, rezept) {
  // Ohne Nährwerte: Die rechnet die App beim Hinzufügen aus, das Rezept bleibt dasselbe
  const schluessel = (r) => inhaltsSchluessel({ ...rezeptFuerLink(r), naehrwerte: null });
  const gesucht = schluessel(rezept);
  return rezepte.find(r => r.titel === rezept.titel && schluessel(r) === gesucht) || null;
}

/** Anfrage an /api/teilen; wirft Error mit verständlichem Text und .status (0 = keine Verbindung). */
export async function teilenAnfrage(fetchFn, server, pfad = "", { methode = "GET", body, sitzung } = {}) {
  const fehler = (text, status) => Object.assign(new Error(text), { status });
  let res;
  try {
    res = await fetchFn(basis(server || STANDARD_KONTO_SERVER) + "/api/teilen" + pfad, {
      method: methode,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(sitzung ? { Authorization: "Bearer " + sitzung } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw fehler("Keine Verbindung zum Server. Bitte prüfe deine Internetverbindung und versuch es erneut.", 0);
  }
  const daten = await res.json().catch(() => null);
  if (res.ok && daten) return daten;
  throw fehler(res.status === 401 ? "Bitte melde dich neu an, um einen Link zu erstellen."
    : res.status === 404 ? "Dieser Link ist abgelaufen oder wurde beendet. Bitte um einen neuen."
      : res.status === 409 && daten && daten.fehler ? "Das geht so nicht: " + daten.fehler + "."
        : res.status === 413 ? "Das Rezept ist zu groß für einen Link. Teile es als Datei."
          : "Der Server antwortet gerade nicht richtig. Bitte später erneut versuchen.", res.status);
}
