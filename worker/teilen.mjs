/* Rezepte per Link teilen – Endpunkte unter /api/teilen.
   POST   /api/teilen          { id, rezept } → { token, laeuftAb }   (nur angemeldet)
   GET    /api/teilen/<token>  → { rezept, laeuftAb }                 (ohne Konto, der Token ist der Schlüssel)
   DELETE /api/teilen/<token>  beendet das Teilen                     (nur wer geteilt hat)
   Geteilt wird eine Momentaufnahme; erneutes Teilen frischt sie unter demselben Link auf.
   Der Inhalt der Rezepte wird nur gespeichert, nie geloggt. */
import { base64url, corsHeader, kontoZurAnfrage } from "./konto.mjs";
import { MAX_REZEPT_ZEICHEN } from "./rezepte.mjs";

export const TEILEN_MS = 30 * 24 * 3600 * 1000;
export const MAX_GETEILT = 500; // je Konto

const istObjekt = (x) => !!x && typeof x === "object" && !Array.isArray(x);

async function teilen(db, nutzerId, body, jetzt) {
  const { id, rezept } = istObjekt(body) ? body : {};
  if (typeof id !== "string" || !id || id.length > 100 || !istObjekt(rezept)
      || typeof rezept.titel !== "string" || !rezept.titel.trim()) return [400, { fehler: "ungültiges Rezept" }];
  const daten = JSON.stringify(rezept);
  if (daten.length > MAX_REZEPT_ZEICHEN) return [413, { fehler: "Rezept zu groß" }];

  await db.prepare("DELETE FROM geteilte_rezepte WHERE laeuft_ab <= ?").bind(jetzt).run();
  const z = await db.prepare("SELECT COUNT(*) AS n FROM geteilte_rezepte WHERE nutzer_id = ? AND rezept_id <> ?")
    .bind(nutzerId, id).first();
  if (z.n >= MAX_GETEILT) return [409, { fehler: `höchstens ${MAX_GETEILT} geteilte Rezepte pro Konto` }];

  const laeuftAb = jetzt + TEILEN_MS;
  const token = base64url(crypto.getRandomValues(new Uint8Array(16)));
  const zeile = await db.prepare(
    `INSERT INTO geteilte_rezepte (token, nutzer_id, rezept_id, daten, laeuft_ab) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (nutzer_id, rezept_id) DO UPDATE SET daten = excluded.daten, laeuft_ab = excluded.laeuft_ab
     RETURNING token`,
  ).bind(token, nutzerId, id, daten, laeuftAb).first();
  return [200, { token: zeile.token, laeuftAb }];
}

async function holen(db, token, jetzt) {
  const z = await db.prepare(
    `SELECT g.daten, g.laeuft_ab FROM geteilte_rezepte g JOIN nutzer n ON n.id = g.nutzer_id
      WHERE g.token = ? AND g.laeuft_ab > ? AND n.gesperrt_am IS NULL AND n.geloescht_am IS NULL`,
  ).bind(token, jetzt).first();
  return z ? [200, { rezept: JSON.parse(z.daten), laeuftAb: z.laeuft_ab }] : [404, { fehler: "Link ungültig oder abgelaufen" }];
}

export async function bearbeiteTeilen(request, env, jetzt = Date.now()) {
  const cors = corsHeader(request, env);
  const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors },
  });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (!env.DB) return json(503, { fehler: "Konten nicht eingerichtet" });
  const teile = new URL(request.url).pathname.split("/").filter(Boolean).slice(2);
  const token = teile[0] || "";
  if (teile.length > 1 || (token && !/^[A-Za-z0-9_-]{22}$/.test(token))) return json(404, { fehler: "Link ungültig oder abgelaufen" });
  try {
    if (request.method === "GET" && token) return json(...await holen(env.DB, token, jetzt));
    if (!(request.method === "POST" && !token) && !(request.method === "DELETE" && token)) {
      return json(405, { fehler: "Methode nicht erlaubt" });
    }

    const konto = await kontoZurAnfrage(request, env, jetzt, { strikt: true });
    if (!konto) return json(401, { fehler: "Anmeldung nötig" });
    if (token) {
      const r = await env.DB.prepare("DELETE FROM geteilte_rezepte WHERE token = ? AND nutzer_id = ?").bind(token, konto.id).run();
      return r.meta && r.meta.changes ? json(200, { ok: true }) : json(404, { fehler: "Link ungültig oder abgelaufen" });
    }
    const maximum = MAX_REZEPT_ZEICHEN + 1000;
    if (Number(request.headers.get("Content-Length") || 0) > maximum * 4) return json(413, { fehler: "Rezept zu groß" });
    const text = await request.text();
    if (text.length > maximum) return json(413, { fehler: "Rezept zu groß" });
    let body;
    try { body = JSON.parse(text); } catch { return json(400, { fehler: "ungültiges JSON" }); }
    return json(...await teilen(env.DB, konto.id, body, jetzt));
  } catch {
    return json(503, { fehler: "Teilen gerade nicht möglich" });
  }
}
