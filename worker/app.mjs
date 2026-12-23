/* Rezeptkiste Sync als Cloudflare Worker – die eigentliche Logik, ohne Cloudflare-Importe,
   damit sie auch in Node testbar ist. Einstieg für Cloudflare ist index.mjs.
   Gleiche API wie server/rezeptkiste-sync.mjs, aber nur für angemeldete Konten
   (Authorization: Bearer <Sitzung>, geprüft über die D1-Datenbank in konto.mjs).
   Jede gemeinsame Liste ist ein eigenes Durable Object (SQLite-basiert, läuft im
   kostenlosen Workers-Plan). Das Objekt verarbeitet Anfragen nacheinander, gleichzeitige
   Änderungen mehrerer Geräte können sich also nicht gegenseitig überschreiben.
   Nach 90 Tagen ohne Änderung löscht ein Alarm die Liste, außer sie steht in einem Konto
   (dauerhaft, siehe konto-listen.mjs). */
import {
  AUFBEWAHRUNG_MS, MAX_BODY, bestimmeAkteur, historieSeite, istAbgelaufen, istGueltigeListeId, listeAendern,
  kontenInListe, kontoVergessen, neueListe, neueListeId, parseBody, statistikAntwort, statistikVon,
} from "../server/kern.mjs";
import { bearbeiteKonto, corsHeader, kontoZurAnfrage } from "./konto.mjs";
import { bearbeiteRezeptSync } from "./rezepte.mjs";
import { bearbeiteStatistik, statistikMerken } from "./statistik.mjs";
import { bearbeiteAktivitaet } from "./aktivitaet.mjs";
import { bearbeiteKontoListen } from "./konto-listen.mjs";
import { bearbeiteTeilen } from "./teilen.mjs";
import { bearbeiteWecker } from "./wecker.mjs";
import { geaenderteZeilen } from "../server/statistik.mjs";

async function leseBody(request) {
  const laenge = Number(request.headers.get("Content-Length") || 0);
  if (laenge > MAX_BODY) throw new Error("Anfrage zu groß");
  return parseBody(await request.text());
}

/** Einstieg des Workers; env.LISTEN ist der Durable-Object-Namespace, env.DB die Konten-Datenbank. */
export async function bearbeiteAnfrage(request, env, ctx) {
  const url = new URL(request.url);
  const teile = url.pathname.split("/").filter(Boolean); // ["api","listen",id?,"ops"?]

  // Konten haben eine eigene Datenbank und eigene Endpunkte (siehe konto.mjs)
  if (teile[0] === "api" && teile[1] === "konto") return bearbeiteKonto(request, env);

  // Rezept-Abgleich über das Konto (siehe rezepte.mjs)
  if (teile[0] === "api" && teile[1] === "sync" && teile.length === 2) return bearbeiteRezeptSync(request, env);

  // Welche Einkaufslisten ein Konto hat (siehe konto-listen.mjs)
  if (teile[0] === "api" && teile[1] === "konto-listen" && teile.length <= 3) return bearbeiteKontoListen(request, env, ctx);

  // Rezepte per Link teilen (siehe teilen.mjs)
  if (teile[0] === "api" && teile[1] === "teilen") return bearbeiteTeilen(request, env);

  // Mitteilung, wenn ein Kochtimer abläuft (siehe wecker.mjs)
  if (teile[0] === "api" && teile[1] === "wecker") return bearbeiteWecker(request, env);

  // Einkaufsstatistik des eigenen Kontos (siehe statistik.mjs)
  if (teile[0] === "api" && teile[1] === "statistik" && teile.length === 2) return bearbeiteStatistik(request, env);

  // Kochstatistik und angelegte Rezepte des eigenen Kontos (siehe aktivitaet.mjs)
  if (teile[0] === "api" && teile[1] === "aktivitaet" && teile.length === 2) return bearbeiteAktivitaet(request, env);

  // Listen: dieselben CORS-Regeln wie für Konten (nur die App-Adresse und localhost)
  const cors = corsHeader(request, env);
  const json = (status, obj) => new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors },
  });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  try {
    if (teile[0] !== "api" || teile[1] !== "listen") return json(404, { fehler: "unbekannter Pfad" });

    // Listen gibt es nur noch für angemeldete Konten. Die Listen-ID bleibt der Schlüssel zur Liste.
    if (!env.DB) return json(503, { fehler: "Konten nicht eingerichtet" });
    let konto;
    try { konto = await kontoZurAnfrage(request, env, Date.now(), { strikt: true }); }
    catch { return json(503, { fehler: "Konten gerade nicht erreichbar" }); }
    if (!konto) return json(401, { fehler: "Anmeldung nötig" });

    let id, aktion, daten;
    // Wer ändert, ist immer das angemeldete Konto. Nur ausgewählte Felder gehen ans
    // Durable Object – ein mitgeschicktes "akteur" oder "geraet" wird ignoriert.
    const aenderung = async () => {
      const b = await leseBody(request);
      return { artikel: b.artikel, ops: b.ops, akteur: bestimmeAkteur({ konto }) };
    };
    if (request.method === "POST" && teile.length === 2) {
      id = neueListeId(); aktion = "erstellen"; daten = await aenderung();
    } else {
      id = decodeURIComponent(teile[2] || "");
      if (!istGueltigeListeId(id)) return json(404, { fehler: "Liste nicht gefunden" });
      if (request.method === "GET" && teile.length === 3) aktion = "holen";
      else if (request.method === "GET" && teile[3] === "historie" && teile.length === 4) {
        aktion = "historie"; daten = { vor: url.searchParams.get("vor"), limit: url.searchParams.get("limit") };
      } else if (request.method === "GET" && teile[3] === "statistik" && teile.length === 4) {
        aktion = "statistik";
      } else if (request.method === "POST" && teile[3] === "ops" && teile.length === 4) {
        aktion = "ops"; daten = await aenderung();
      } else return json(405, { fehler: "Methode nicht erlaubt" });
    }

    const objekt = env.LISTEN.get(env.LISTEN.idFromName(id));
    const { status, antwort, gezaehlt } = await objekt.bearbeite(aktion, daten || {});
    if (gezaehlt && gezaehlt.length) {
      // Zur Statistik der Konten. Schlägt das fehl, ist die Änderung an der Liste trotzdem gespeichert.
      const merken = statistikMerken(env.DB, id, antwort.version || 0, gezaehlt)
        .catch((e) => console.error("Statistik nicht gespeichert:", e.message));
      if (ctx && ctx.waitUntil) ctx.waitUntil(merken); else await merken;
    }
    return json(status, status === 200 && aktion === "erstellen" ? { id, ...antwort } : antwort);
  } catch (e) {
    return json(400, { fehler: e.message || "ungültige Anfrage" });
  }
}

/** Logik des Durable Objects für genau eine Liste. ctx ist der DurableObjectState. */
export class ListenLogik {
  constructor(ctx, env = {}) {
    this.ctx = ctx;
    this.db = env.DB;
  }

  async bearbeite(aktion, daten) {
    if (aktion === "vergessen") return this.vergessen([daten.nutzerId]);
    const ergebnis = await this.ausfuehren(aktion, daten);
    // Schlägt das fehl (z. B. Datenbank nicht erreichbar), versucht es die nächste Anfrage erneut
    if (ergebnis.status === 200) await this.kontenMelden().catch((e) => console.error("Konten der Liste nicht gemeldet:", e.message));
    return ergebnis;
  }

  /**
   * Trägt neue Namen dieser Liste in die Datenbank ein (einmal je Konto), damit der Worker sie beim
   * Löschen des Kontos wiederfindet. Ist ein Konto schon gelöscht, verschwindet sein Name sofort.
   */
  async kontenMelden() {
    if (!this.db) return;
    const speicher = this.ctx.storage;
    const vorher = await speicher.get("liste");
    if (!vorher) return;
    const neue = kontenInListe(vorher).filter((id) => !(vorher.gemeldet || []).includes(id));
    if (!neue.length) return;
    // In einem Schritt prüfen und eintragen, falls das Konto gerade gelöscht wird
    const { results } = await this.db.prepare(
      `INSERT INTO listen_konten (nutzer_id, objekt_id)
       SELECT n.id, ?1 FROM json_each(?2) j JOIN nutzer n ON n.id = j.value AND n.geloescht_am IS NULL WHERE true
       ON CONFLICT (nutzer_id, objekt_id) DO UPDATE SET objekt_id = excluded.objekt_id
       RETURNING nutzer_id`,
    ).bind(String(this.ctx.id), JSON.stringify(neue)).all();
    const aktiv = new Set(results.map((z) => z.nutzer_id));
    await this.vergessen(neue.filter((id) => !aktiv.has(id)), neue.filter((id) => aktiv.has(id)));
  }

  /** Liest die Liste frisch: Während der Datenbankabfrage kann sie sich geändert haben. */
  async vergessen(ids, gemeldet = []) {
    const speicher = this.ctx.storage;
    let liste = await speicher.get("liste");
    if (!liste) return { status: 404 };
    for (const id of ids) liste = kontoVergessen(liste, id);
    const drin = new Set(kontenInListe(liste));
    liste = { ...liste, gemeldet: [...new Set([...(liste.gemeldet || []), ...gemeldet])].filter((id) => drin.has(id)) };
    await speicher.put("liste", liste);
    return { status: 200 };
  }

  /** Liste löschen, samt der Einträge in der Datenbank. */
  async aufraeumen() {
    await this.ctx.storage.deleteAll();
    if (this.db) await this.db.prepare("DELETE FROM listen_konten WHERE objekt_id = ?").bind(String(this.ctx.id)).run()
      .catch((e) => console.error("Konten der Liste nicht ausgetragen:", e.message));
  }

  async ausfuehren(aktion, daten) {
    const speicher = this.ctx.storage;
    let liste = await speicher.get("liste");
    if (liste && istAbgelaufen(liste)) {
      await this.aufraeumen();
      liste = undefined;
    }

    // Listen von vor der Statistik: Verlauf einmal nachzählen und den Konten gutschreiben
    const vorher = liste && liste.statistik;
    if (liste && !vorher) {
      liste = { ...liste, statistik: statistikVon(liste, Date.now()) };
      if (aktion !== "ops") await speicher.put("liste", liste);
    }
    const gezaehlt = () => geaenderteZeilen(vorher, liste.statistik);

    if (aktion === "erstellen") {
      if (liste) return { status: 409, antwort: { fehler: "Liste existiert schon" } };
      liste = { ...neueListe(daten.artikel, Date.now(), daten.akteur), ...(daten.dauerhaft ? { dauerhaft: true } : {}) };
    } else if (!liste) {
      return { status: 404, antwort: { fehler: "Liste nicht gefunden" } };
    } else if (aktion === "loeschen") {
      await this.aufraeumen();
      return { status: 200 };
    } else if (aktion === "behalten") {
      if (!liste.dauerhaft) await speicher.put("liste", { ...liste, dauerhaft: true });
      return { status: 200, antwort: { version: liste.version }, gezaehlt: gezaehlt() };
    } else if (aktion === "loslassen") {
      // Steht in keinem Konto mehr: Die Frist beginnt jetzt, falls noch jemand mit dem Code dabei ist
      const { dauerhaft, ...rest } = liste;
      liste = { ...rest, aktualisiert: Date.now() };
      await speicher.put("liste", liste);
      await speicher.setAlarm(liste.aktualisiert + AUFBEWAHRUNG_MS);
      return { status: 200 };
    } else if (aktion === "ops") {
      liste = listeAendern(liste, daten.ops, Date.now(), daten.akteur);
    } else if (aktion === "historie") {
      return { status: 200, antwort: historieSeite(liste, daten), gezaehlt: gezaehlt() };
    } else if (aktion === "statistik") {
      return { status: 200, antwort: statistikAntwort(liste), gezaehlt: gezaehlt() };
    } else {
      return { status: 200, antwort: { version: liste.version, artikel: liste.artikel }, gezaehlt: gezaehlt() };
    }

    await speicher.put("liste", liste);
    await speicher.setAlarm(liste.aktualisiert + AUFBEWAHRUNG_MS);
    return { status: 200, antwort: { version: liste.version, artikel: liste.artikel }, gezaehlt: gezaehlt() };
  }

  async alarm() {
    const liste = await this.ctx.storage.get("liste");
    if (!liste || istAbgelaufen(liste)) await this.aufraeumen();
    else if (!liste.dauerhaft) await this.ctx.storage.setAlarm(liste.aktualisiert + AUFBEWAHRUNG_MS);
  }
}
