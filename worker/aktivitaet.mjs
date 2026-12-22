/* Kochstatistik und angelegte Rezepte je Konto – Endpunkt /api/aktivitaet (nur angemeldet, nur die eigene).
   GET  /api/aktivitaet → { konto, eintraege: [{ art, id, tag, name, weg, zeit }] }
   POST /api/aktivitaet { konto?, eintraege } nimmt höchstens MAX_EINTRAEGE auf; antwortet { konto }.
                        konto = Konto, zu dem die Einträge gehören; passt es nicht: 409. */
import { MAX_BODY, parseBody } from "../server/kern.mjs";
import { schluesselVon } from "../server/aktivitaet.mjs";
import { corsHeader, kontoZurAnfrage } from "./konto.mjs";

export const MAX_EINTRAEGE = 200;
export const MAX_JE_KONTO = 20000;

function bereinigen(eintraege, jetzt) {
  const map = new Map();
  for (const e of eintraege) {
    if (!e || (e.art !== "gekocht" && e.art !== "rezept") || typeof e.id !== "string" || !e.id || e.id.length > 100) continue;
    if (typeof e.tag !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(e.tag)) continue;
    const zeile = {
      art: e.art, id: e.id, tag: e.tag, name: String(e.name || "").slice(0, 200), weg: e.weg ? 1 : 0,
      // Eine vorgehende Uhr darf spätere Änderungen nicht blockieren
      zeit: Math.min(jetzt, Math.max(0, Math.floor(Number(e.zeit)) || 0)),
    };
    map.set(schluesselVon(zeile), { schluessel: schluesselVon(zeile), ...zeile });
  }
  return [...map.values()];
}

async function aufnehmen(db, nutzerId, zeilen) {
  await db.prepare(
    `INSERT INTO aktivitaet (nutzer_id, schluessel, art, id, tag, name, weg, zeit)
     SELECT ?1, value ->> 'schluessel', value ->> 'art', value ->> 'id', value ->> 'tag', value ->> 'name',
            value ->> 'weg', value ->> 'zeit' FROM json_each(?2) WHERE true
     ON CONFLICT (nutzer_id, schluessel) DO UPDATE
       SET name = excluded.name, weg = excluded.weg, zeit = excluded.zeit
       WHERE excluded.zeit > aktivitaet.zeit`,
  ).bind(nutzerId, JSON.stringify(zeilen)).run();
}

export async function bearbeiteAktivitaet(request, env, jetzt = Date.now()) {
  const cors = corsHeader(request, env);
  const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors },
  });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (!env.DB) return json(503, { fehler: "Konten nicht eingerichtet" });
  try {
    const konto = await kontoZurAnfrage(request, env, jetzt, { strikt: true });
    if (!konto) return json(401, { fehler: "Anmeldung nötig" });
    if (request.method === "GET") {
      const { results } = await env.DB.prepare("SELECT art, id, tag, name, weg, zeit FROM aktivitaet WHERE nutzer_id = ?").bind(konto.id).all();
      return json(200, { konto: konto.id, eintraege: results });
    }
    if (request.method !== "POST") return json(405, { fehler: "Methode nicht erlaubt" });
    if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY) return json(413, { fehler: "Anfrage zu groß" });
    const text = await request.text();
    let body;
    try { body = parseBody(text); } catch (e) { return json(400, { fehler: e.message }); }
    if (body.konto && body.konto !== konto.id) return json(409, { fehler: "gehört zu einem anderen Konto" });
    if (!Array.isArray(body.eintraege) || body.eintraege.length > MAX_EINTRAEGE) return json(400, { fehler: "ungültige Einträge" });
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM aktivitaet WHERE nutzer_id = ?").bind(konto.id).first("n");
    if (n + body.eintraege.length > MAX_JE_KONTO) return json(413, { fehler: "zu viele Einträge" });
    await aufnehmen(env.DB, konto.id, bereinigen(body.eintraege, jetzt));
    return json(200, { konto: konto.id });
  } catch {
    return json(503, { fehler: "Kochstatistik gerade nicht erreichbar" });
  }
}
