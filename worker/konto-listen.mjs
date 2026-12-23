/* Einkaufslisten des eigenen Kontos – Endpunkt /api/konto-listen (nur angemeldet).
   Jede Liste ist ein Durable Object (app.mjs), Änderungen an den Einträgen laufen weiter über
   /api/listen/:id. Hier steht, welche Listen ein Konto hat, wie sie heißen und ob sie aktiv sind.
   GET  /api/konto-listen       → { konto, listen: [{ listeId, name, inaktiv, geteilt, erstellt }] }
   POST /api/konto-listen       { konto?, aenderungen, austragen } → wie GET, dazu fehlt: [listeId]
        aenderungen: [{ listeId, eintragen?, name?, inaktiv?, geteilt? }], nur geänderte Felder.
        konto = Konto, zu dem die Listen auf dem Gerät gehören; passt es nicht: 409.
   POST /api/konto-listen/:id   { artikel, name, inaktiv } legt eine eigene Liste an. Die ID würfelt die
        App: So darf sie nach einem Verbindungsabbruch erneut senden, ohne dass eine zweite Liste entsteht. */
import { MAX_BODY, bestimmeAkteur, istGueltigeListeId, parseBody } from "../server/kern.mjs";
import { corsHeader, kontoZurAnfrage } from "./konto.mjs";
import { statistikMerken } from "./statistik.mjs";

export const MAX_LISTEN = 200;
const MAX_AENDERUNGEN = 500;

const listenName = (name) => String(name || "").trim().slice(0, 100) || "Einkaufsliste";
const liste = (env, id) => env.LISTEN.get(env.LISTEN.idFromName(id));

/** Zur Statistik der Konten. Schlägt das fehl, ist die Liste trotzdem gespeichert. */
const zaehlen = (db, id, antwort, gezaehlt) => statistikMerken(db, id, antwort.version, gezaehlt || [])
  .catch((e) => console.error("Statistik nicht gespeichert:", e.message));

async function holen(db, nutzerId) {
  const { results } = await db.prepare(
    "SELECT liste_id, name, inaktiv, geteilt, erstellt FROM konto_listen WHERE nutzer_id = ? ORDER BY erstellt, liste_id",
  ).bind(nutzerId).all();
  return {
    konto: nutzerId,
    listen: results.map((z) => ({ listeId: z.liste_id, name: z.name, inaktiv: !!z.inaktiv, geteilt: !!z.geteilt, erstellt: z.erstellt })),
  };
}

/** Trägt eine Liste ein, sofern sie noch nicht da ist. Ergebnis: true, wenn sie neu ist. */
async function eintragen(db, nutzerId, { listeId, name, inaktiv }, geteilt, jetzt) {
  const r = await db.prepare(
    `INSERT INTO konto_listen (nutzer_id, liste_id, name, inaktiv, geteilt, erstellt)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE (SELECT COUNT(*) FROM konto_listen WHERE nutzer_id = ?1) < ?7
     ON CONFLICT (nutzer_id, liste_id) DO NOTHING`,
  ).bind(nutzerId, listeId, listenName(name), inaktiv ? 1 : 0, geteilt ? 1 : 0, jetzt, MAX_LISTEN).run();
  return !!r.meta.changes;
}

/**
 * Nimmt eine Liste aus einem Konto. Kennt sie sonst niemand, wird sie gelöscht. Eine geteilte Liste
 * bleibt für die anderen; steht sie in keinem Konto mehr, läuft wieder die Aufbewahrungsfrist.
 */
async function austragen(env, nutzerId, listeId) {
  const z = await env.DB.prepare(
    `SELECT geteilt, (SELECT COUNT(*) FROM konto_listen a WHERE a.liste_id = k.liste_id AND a.nutzer_id <> k.nutzer_id) AS andere
       FROM konto_listen k WHERE nutzer_id = ? AND liste_id = ?`,
  ).bind(nutzerId, listeId).first();
  if (!z) return;
  // Erst die Liste, dann die Zeile: Schlägt es dazwischen fehl, holt es der nächste Versuch nach
  if (!z.andere) await liste(env, listeId).bearbeite(z.geteilt ? "loslassen" : "loeschen", {});
  await env.DB.prepare("DELETE FROM konto_listen WHERE nutzer_id = ? AND liste_id = ?").bind(nutzerId, listeId).run();
}

/** Räumt die Listen gelöschter Konten auf, auch was bei einem früheren Löschen fehlgeschlagen ist. */
export async function listenGeloeschterKonten(env) {
  if (!env.LISTEN) return;
  const { results } = await env.DB.prepare(
    `SELECT k.nutzer_id, k.liste_id FROM konto_listen k JOIN nutzer n ON n.id = k.nutzer_id
      WHERE n.geloescht_am IS NOT NULL ORDER BY n.geloescht_am DESC LIMIT ${MAX_LISTEN}`,
  ).all();
  // Nacheinander: Bei zwei gelöschten Konten derselben Liste muss das zweite sehen, dass es das letzte ist
  for (const z of results) {
    await austragen(env, z.nutzer_id, z.liste_id).catch((e) => console.error("Liste nicht aufgeräumt:", e.message));
  }
}

async function aendern(env, nutzerId, body, jetzt) {
  const db = env.DB;
  if (body.konto && body.konto !== nutzerId) return [409, { fehler: "anderes Konto" }];
  const aenderungen = (Array.isArray(body.aenderungen) ? body.aenderungen : []).filter((a) => a && istGueltigeListeId(a.listeId));
  const weg = (Array.isArray(body.austragen) ? body.austragen : []).filter(istGueltigeListeId);
  if (aenderungen.length + weg.length > MAX_AENDERUNGEN) return [413, { fehler: "zu viele Änderungen auf einmal" }];

  const fehlt = [];
  for (const a of aenderungen) {
    if (a.eintragen) {
      if (!(await eintragen(db, nutzerId, a, true, jetzt))) continue;
      const { status, antwort, gezaehlt } = await liste(env, a.listeId).bearbeite("behalten", {});
      if (status === 200) { await zaehlen(db, a.listeId, antwort, gezaehlt); continue; }
      // Die Liste gibt es auf dem Server nicht mehr
      await db.prepare("DELETE FROM konto_listen WHERE nutzer_id = ? AND liste_id = ?").bind(nutzerId, a.listeId).run();
      fehlt.push(a.listeId);
      continue;
    }
    await db.prepare(
      `UPDATE konto_listen SET name = COALESCE(?3, name), inaktiv = COALESCE(?4, inaktiv), geteilt = MAX(geteilt, ?5)
        WHERE nutzer_id = ?1 AND liste_id = ?2`,
    ).bind(nutzerId, a.listeId, typeof a.name === "string" ? listenName(a.name) : null,
      typeof a.inaktiv === "boolean" ? Number(a.inaktiv) : null, a.geteilt === true ? 1 : 0).run();
  }
  for (const id of weg) await austragen(env, nutzerId, id);
  return [200, { ...(await holen(db, nutzerId)), fehlt }];
}

async function anlegen(env, konto, id, body, jetzt, ctx) {
  const db = env.DB;
  if (body.konto && body.konto !== konto.id) return [409, { fehler: "anderes Konto" }];
  const neu = await eintragen(db, konto.id, { ...body, listeId: id }, false, jetzt);
  const zeile = neu || await db.prepare("SELECT 1 AS da FROM konto_listen WHERE nutzer_id = ? AND liste_id = ?").bind(konto.id, id).first();
  if (!zeile) return [409, { fehler: `höchstens ${MAX_LISTEN} Listen pro Konto` }];

  const objekt = liste(env, id);
  const { status, antwort, gezaehlt } = await objekt.bearbeite("erstellen",
    { artikel: body.artikel, akteur: bestimmeAkteur({ konto }), dauerhaft: true });
  if (status === 200) {
    const merken = zaehlen(db, id, antwort, gezaehlt);
    if (ctx && ctx.waitUntil) ctx.waitUntil(merken); else await merken;
    return [200, { konto: konto.id, neu: true, ...antwort }];
  }
  if (neu) {
    // Eine fremde Liste mit dieser ID: nicht über diesen Weg übernehmen
    await db.prepare("DELETE FROM konto_listen WHERE nutzer_id = ? AND liste_id = ?").bind(konto.id, id).run();
    return [409, { fehler: "Liste existiert schon" }];
  }
  // Der erste Versuch kam an, nur die Antwort nicht
  const da = await objekt.bearbeite("holen", {});
  return [da.status, da.status === 200 ? { konto: konto.id, neu: false, ...da.antwort } : da.antwort];
}

export async function bearbeiteKontoListen(request, env, ctx, jetzt = Date.now()) {
  const cors = corsHeader(request, env);
  const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors },
  });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (!env.DB) return json(503, { fehler: "Konten nicht eingerichtet" });
  try {
    const konto = await kontoZurAnfrage(request, env, jetzt, { strikt: true });
    if (!konto) return json(401, { fehler: "Anmeldung nötig" });
    const id = new URL(request.url).pathname.split("/").filter(Boolean)[2];
    if (id !== undefined && !istGueltigeListeId(id)) return json(404, { fehler: "Liste nicht gefunden" });
    if (request.method === "GET" && !id) return json(200, await holen(env.DB, konto.id));
    if (request.method !== "POST") return json(405, { fehler: "Methode nicht erlaubt" });
    if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY) return json(413, { fehler: "Anfrage zu groß" });
    let body;
    try { body = parseBody(await request.text()); } catch (e) { return json(400, { fehler: e.message }); }
    const [status, antwort] = id ? await anlegen(env, konto, id, body, jetzt, ctx) : await aendern(env, konto.id, body, jetzt);
    return json(status, antwort);
  } catch (e) {
    console.error("Konto-Listen:", e.message);
    return json(503, { fehler: "Abgleich gerade nicht möglich" });
  }
}
