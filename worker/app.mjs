/* Rezeptkiste Sync als Cloudflare Worker – die eigentliche Logik, ohne Cloudflare-Importe,
   damit sie auch in Node testbar ist. Einstieg für Cloudflare ist index.mjs.
   Gleiche API wie server/rezeptkiste-sync.mjs.
   Jede gemeinsame Liste ist ein eigenes Durable Object (SQLite-basiert, läuft im
   kostenlosen Workers-Plan). Das Objekt verarbeitet Anfragen nacheinander, gleichzeitige
   Änderungen mehrerer Geräte können sich also nicht gegenseitig überschreiben.
   Nach 90 Tagen ohne Änderung löscht ein Alarm die Liste. */
import {
  AUFBEWAHRUNG_MS, CORS, MAX_BODY, bestimmeAkteur, historieSeite, istAbgelaufen, istGueltigeListeId, listeAendern,
  neueListe, neueListeId, parseBody,
} from "../server/kern.mjs";
import { bearbeiteKonto, kontoZurAnfrage } from "./konto.mjs";

const json = (status, obj) => new Response(JSON.stringify(obj), {
  status, headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
});

async function leseBody(request) {
  const laenge = Number(request.headers.get("Content-Length") || 0);
  if (laenge > MAX_BODY) throw new Error("Anfrage zu groß");
  return parseBody(await request.text());
}

/** Einstieg des Workers; env.LISTEN ist der Durable-Object-Namespace, env.DB (optional) die Konten-Datenbank. */
export async function bearbeiteAnfrage(request, env) {
  const url = new URL(request.url);
  const teile = url.pathname.split("/").filter(Boolean); // ["api","listen",id?,"ops"?]

  // Konten haben eigene, strengere CORS-Regeln und eine eigene Datenbank (siehe konto.mjs)
  if (teile[0] === "api" && teile[1] === "konto") return bearbeiteKonto(request, env);

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  try {
    if (teile[0] !== "api" || teile[1] !== "listen") return json(404, { fehler: "unbekannter Pfad" });

    let id, aktion, daten;
    // Wer ändert: geprüftes Konto (Bearer-Sitzung) oder ungeprüfter Gerätename aus dem Body.
    // Nur ausgewählte Felder gehen ans Durable Object – ein mitgeschicktes "akteur" wird ignoriert.
    const aenderung = async () => {
      const b = await leseBody(request);
      const akteur = bestimmeAkteur({ konto: await kontoZurAnfrage(request, env), geraet: b.geraet });
      return { artikel: b.artikel, ops: b.ops, akteur };
    };
    if (request.method === "POST" && teile.length === 2) {
      id = neueListeId(); aktion = "erstellen"; daten = await aenderung();
    } else {
      id = decodeURIComponent(teile[2] || "");
      if (!istGueltigeListeId(id)) return json(404, { fehler: "Liste nicht gefunden" });
      if (request.method === "GET" && teile.length === 3) aktion = "holen";
      else if (request.method === "GET" && teile[3] === "historie" && teile.length === 4) {
        aktion = "historie"; daten = { vor: url.searchParams.get("vor"), limit: url.searchParams.get("limit") };
      } else if (request.method === "POST" && teile[3] === "ops" && teile.length === 4) {
        aktion = "ops"; daten = await aenderung();
      } else return json(405, { fehler: "Methode nicht erlaubt" });
    }

    const objekt = env.LISTEN.get(env.LISTEN.idFromName(id));
    const { status, antwort } = await objekt.bearbeite(aktion, daten || {});
    return json(status, status === 200 && aktion === "erstellen" ? { id, ...antwort } : antwort);
  } catch (e) {
    return json(400, { fehler: e.message || "ungültige Anfrage" });
  }
}

/** Logik des Durable Objects für genau eine Liste. ctx ist der DurableObjectState. */
export class ListenLogik {
  constructor(ctx) {
    this.ctx = ctx;
  }

  async bearbeite(aktion, daten) {
    const speicher = this.ctx.storage;
    let liste = await speicher.get("liste");
    if (liste && istAbgelaufen(liste)) {
      await speicher.deleteAll();
      liste = undefined;
    }

    if (aktion === "erstellen") {
      if (liste) return { status: 409, antwort: { fehler: "Liste existiert schon" } };
      liste = neueListe(daten.artikel, Date.now(), daten.akteur);
    } else if (!liste) {
      return { status: 404, antwort: { fehler: "Liste nicht gefunden" } };
    } else if (aktion === "ops") {
      liste = listeAendern(liste, daten.ops, Date.now(), daten.akteur);
    } else if (aktion === "historie") {
      return { status: 200, antwort: historieSeite(liste, daten) };
    } else {
      return { status: 200, antwort: { version: liste.version, artikel: liste.artikel } };
    }

    await speicher.put("liste", liste);
    await speicher.setAlarm(liste.aktualisiert + AUFBEWAHRUNG_MS);
    return { status: 200, antwort: { version: liste.version, artikel: liste.artikel } };
  }

  async alarm() {
    const liste = await this.ctx.storage.get("liste");
    if (!liste || istAbgelaufen(liste)) await this.ctx.storage.deleteAll();
    else await this.ctx.storage.setAlarm(liste.aktualisiert + AUFBEWAHRUNG_MS);
  }
}
