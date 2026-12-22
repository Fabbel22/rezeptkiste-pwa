/* Rezept-Abgleich über das Konto – Endpunkt /api/sync (nur angemeldet).
   GET  /api/sync?seit=N  liefert alles, was sich nach Version N geändert hat.
   POST /api/sync         nimmt Änderungen an. Jede nennt die Version, auf der sie beruht
                          (basis); passt die nicht mehr, wird sie abgelehnt und der Stand
                          des Servers zurückgegeben. Den Konflikt löst die App (src/abgleich.mjs).
   Der Inhalt der Rezepte wird nur gespeichert, nie geloggt. */
import { corsHeader, kontoZurAnfrage } from "./konto.mjs";

export const MAX_AENDERUNGEN = 20;
export const MAX_REZEPTE = 3000;
export const MAX_REZEPT_ZEICHEN = 600_000;
export const MAX_ANFRAGE_ZEICHEN = 2_500_000;
export const SEITE_REZEPTE = 25;
const MAX_KATEGORIEN = 500;

const namen = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string" && x && x.length <= 80) : []);
const gueltigeId = (id) => typeof id === "string" && id.length > 0 && id.length <= 100;

async function leseKategorien(db, kiste) {
  const z = await db.prepare("SELECT daten FROM kategorien WHERE kiste_id = ?").bind(kiste).first();
  return z ? namen(JSON.parse(z.daten)) : [];
}

const alsAntwort = (z) => ({ id: z.id, version: z.version, daten: z.daten === null ? null : JSON.parse(z.daten) });

async function holen(db, kiste, seit) {
  const { results } = await db.prepare(
    "SELECT id, daten, version FROM rezepte WHERE kiste_id = ? AND version > ? ORDER BY version LIMIT ?",
  ).bind(kiste, seit, SEITE_REZEPTE + 1).all();
  const seite = results.slice(0, SEITE_REZEPTE);
  return {
    kiste,
    rezepte: seite.map(alsAntwort),
    seit: seite.length ? seite[seite.length - 1].version : seit,
    mehr: results.length > SEITE_REZEPTE,
    kategorien: await leseKategorien(db, kiste),
  };
}

async function annehmen(db, kiste, body, jetzt) {
  const aenderungen = Array.isArray(body.aenderungen) ? body.aenderungen : [];
  if (aenderungen.length > MAX_AENDERUNGEN) return [413, { fehler: "zu viele Änderungen auf einmal" }];

  const ergebnisse = new Array(aenderungen.length);
  const gueltig = [];
  aenderungen.forEach((a, i) => {
    const daten = a && a.daten;
    if (!a || !gueltigeId(a.id) || (daten !== null && (typeof daten !== "object" || Array.isArray(daten)))) {
      ergebnisse[i] = { id: a && a.id, ok: false, fehler: "ungültig" };
      return;
    }
    const text = daten === null ? null : JSON.stringify(daten);
    if (text && text.length > MAX_REZEPT_ZEICHEN) ergebnisse[i] = { id: a.id, ok: false, fehler: "zu groß" };
    else gueltig.push({ i, id: a.id, basis: Number(a.basis) || 0, text });
  });

  const neue = gueltig.filter((g) => !g.basis && g.text !== null).length;
  if (neue) {
    const z = await db.prepare("SELECT COUNT(*) AS n FROM rezepte WHERE kiste_id = ? AND daten IS NOT NULL")
      .bind(kiste).first();
    if (z.n + neue > MAX_REZEPTE) return [409, { fehler: `höchstens ${MAX_REZEPTE} Rezepte pro Konto` }];
  }

  if (gueltig.length) {
    // Prüfen und Schreiben in einer Anweisung: zwei Geräte können sich nicht gegenseitig überschreiben
    const antworten = await db.batch(gueltig.map((g) => db.prepare(
      `INSERT INTO rezepte (kiste_id, id, daten, version, geaendert)
       VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(version), 0) + 1 FROM rezepte WHERE kiste_id = ?1), ?4)
       ON CONFLICT (kiste_id, id) DO UPDATE
         SET daten = excluded.daten, version = excluded.version, geaendert = excluded.geaendert
         WHERE rezepte.version = ?5
       RETURNING version`,
    ).bind(kiste, g.id, g.text, jetzt, g.basis)));
    const abgelehnt = [];
    gueltig.forEach((g, n) => {
      const zeile = antworten[n].results[0];
      if (zeile) ergebnisse[g.i] = { id: g.id, ok: true, version: zeile.version };
      else abgelehnt.push(g);
    });
    if (abgelehnt.length) {
      const staende = await db.batch(abgelehnt.map((g) => db.prepare(
        "SELECT id, daten, version FROM rezepte WHERE kiste_id = ? AND id = ?").bind(kiste, g.id)));
      abgelehnt.forEach((g, n) => { ergebnisse[g.i] = { ok: false, ...alsAntwort(staende[n].results[0]) }; });
    }
  }

  // Kategorien werden nur ergänzt (die App kann sie nicht löschen)
  let kategorien = await leseKategorien(db, kiste);
  const vereint = [...new Set([...kategorien, ...namen(body.kategorien)])].slice(0, MAX_KATEGORIEN);
  if (vereint.length > kategorien.length) {
    await db.prepare(
      "INSERT INTO kategorien (kiste_id, daten) VALUES (?, ?) ON CONFLICT (kiste_id) DO UPDATE SET daten = excluded.daten",
    ).bind(kiste, JSON.stringify(vereint)).run();
    kategorien = vereint;
  }
  return [200, { kiste, ergebnisse, kategorien }];
}

export async function bearbeiteRezeptSync(request, env, jetzt = Date.now()) {
  const cors = corsHeader(request, env);
  const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors },
  });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (!env.DB) return json(503, { fehler: "Konten nicht eingerichtet" });
  try {
    const konto = await kontoZurAnfrage(request, env, jetzt, { strikt: true });
    if (!konto) return json(401, { fehler: "Anmeldung nötig" });
    const kiste = konto.id; // persönliche Kiste
    if (request.method === "GET") {
      const seit = Number(new URL(request.url).searchParams.get("seit")) || 0;
      return json(200, await holen(env.DB, kiste, seit));
    }
    if (request.method !== "POST") return json(405, { fehler: "Methode nicht erlaubt" });
    if (Number(request.headers.get("Content-Length") || 0) > MAX_ANFRAGE_ZEICHEN) return json(413, { fehler: "Anfrage zu groß" });
    const text = await request.text();
    if (text.length > MAX_ANFRAGE_ZEICHEN) return json(413, { fehler: "Anfrage zu groß" });
    let body;
    try { body = JSON.parse(text); } catch { return json(400, { fehler: "ungültiges JSON" }); }
    const [status, antwort] = await annehmen(env.DB, kiste, body || {}, jetzt);
    return json(status, antwort);
  } catch {
    return json(503, { fehler: "Abgleich gerade nicht möglich" });
  }
}
