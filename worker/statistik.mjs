/* Einkaufsstatistik je Konto – Endpunkt /api/statistik (nur angemeldet, nur die eigene).
   GET  /api/statistik  → { konto, zeilen } über alle Listen, auch über gelöschte
   POST /api/statistik  { geraet, konto?, zeilen } ersetzt, was dieses Gerät für seine eigenen
                        (nicht geteilten) Listen gezählt hat; antwortet wie GET.
                        konto = Konto, zu dem die Zählung gehört; passt es nicht: 409.
   Geteilte Listen zählt das Durable Object, statistikMerken übernimmt die Summen hierher. */
import { MAX_BODY, parseBody } from "../server/kern.mjs";
import { STATISTIK_MAX, artikelSchluessel } from "../server/statistik.mjs";
import { corsHeader, kontoZurAnfrage, sha256 } from "./konto.mjs";

/** Übernimmt geänderte Zeilen einer geteilten Liste (Summen, keine Differenzen) zu den Konten. */
export async function statistikMerken(db, listeId, stand, zeilen) {
  const daten = zeilen.filter((z) => z.nutzer.startsWith("konto:")).map((z) => ({ ...z, nutzer: z.nutzer.slice(6) }));
  if (!daten.length) return;
  await db.prepare(
    `INSERT INTO einkauf_statistik (nutzer_id, quelle, monat, artikel, name, auf, ab, zuletzt, stand)
     SELECT n.id, ?1, j.value ->> 'monat', j.value ->> 'artikel', j.value ->> 'name',
            j.value ->> 'auf', j.value ->> 'ab', j.value ->> 'zuletzt', ?2
       FROM json_each(?3) j JOIN nutzer n ON n.id = j.value ->> 'nutzer' AND n.geloescht_am IS NULL
      WHERE true
     ON CONFLICT (nutzer_id, quelle, monat, artikel) DO UPDATE
       SET name = excluded.name, auf = excluded.auf, ab = excluded.ab, zuletzt = excluded.zuletzt, stand = excluded.stand
       WHERE excluded.stand >= einkauf_statistik.stand`,
  ).bind("liste:" + (await sha256(listeId)).slice(0, 32), stand, JSON.stringify(daten)).run();
}

async function lesen(db, nutzerId) {
  // name ist eine "bare column": SQLite nimmt sie aus der Zeile mit MAX(zuletzt)
  const { results } = await db.prepare(
    `SELECT monat, artikel, name, SUM(auf) AS auf, SUM(ab) AS ab, MAX(zuletzt) AS zuletzt
       FROM einkauf_statistik WHERE nutzer_id = ? AND auf + ab > 0 GROUP BY monat, artikel`,
  ).bind(nutzerId).all();
  return { konto: nutzerId, zeilen: results };
}

const anzahl = (n) => Math.min(100000, Math.max(0, Math.floor(Number(n)) || 0));
function bereinigeZeilen(zeilen) {
  const map = new Map();
  for (const z of (Array.isArray(zeilen) ? zeilen : []).slice(-STATISTIK_MAX)) {
    const name = String((z && z.name) || "").trim().slice(0, 200);
    if (!name || !/^\d{4}-(0[1-9]|1[0-2])$/.test(z.monat)) continue;
    const artikel = artikelSchluessel(name);
    map.set(z.monat + "|" + artikel, { monat: z.monat, artikel, name, auf: anzahl(z.auf), ab: anzahl(z.ab), zuletzt: Math.floor(Number(z.zuletzt)) || 0 });
  }
  return [...map.values()];
}

async function ersetzen(db, nutzerId, geraet, zeilen) {
  const quelle = "geraet:" + geraet;
  await db.batch([
    db.prepare("DELETE FROM einkauf_statistik WHERE nutzer_id = ? AND quelle = ?").bind(nutzerId, quelle),
    db.prepare(
      `INSERT INTO einkauf_statistik (nutzer_id, quelle, monat, artikel, name, auf, ab, zuletzt)
       SELECT ?1, ?2, value ->> 'monat', value ->> 'artikel', value ->> 'name',
              value ->> 'auf', value ->> 'ab', value ->> 'zuletzt' FROM json_each(?3)`,
    ).bind(nutzerId, quelle, JSON.stringify(bereinigeZeilen(zeilen))),
  ]);
}

export async function bearbeiteStatistik(request, env, jetzt = Date.now()) {
  const cors = corsHeader(request, env);
  const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors },
  });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (!env.DB) return json(503, { fehler: "Konten nicht eingerichtet" });
  try {
    const konto = await kontoZurAnfrage(request, env, jetzt, { strikt: true });
    if (!konto) return json(401, { fehler: "Anmeldung nötig" });
    if (request.method === "POST") {
      if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY * 2) return json(413, { fehler: "Anfrage zu groß" });
      const text = await request.text();
      let body;
      try { body = parseBody(text); } catch (e) { return json(400, { fehler: e.message }); }
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(String(body.geraet || ""))) return json(400, { fehler: "ungültiges Gerät" });
      if (body.konto && body.konto !== konto.id) return json(409, { fehler: "gehört zu einem anderen Konto" });
      await ersetzen(env.DB, konto.id, body.geraet, body.zeilen);
    } else if (request.method !== "GET") return json(405, { fehler: "Methode nicht erlaubt" });
    return json(200, await lesen(env.DB, konto.id));
  } catch {
    return json(503, { fehler: "Statistik gerade nicht erreichbar" });
  }
}
