/* Rezeptkiste Sync-Server – gemeinsame Einkaufslisten in Echtzeit.
   Start:  node server/rezeptkiste-sync.mjs     (Node 20+, keine Abhängigkeiten)
   Port:   Umgebungsvariable PORT (Standard 8787)
   Daten:  listen.json neben dieser Datei (per DATEN_DATEI überschreibbar)
   Ohne eigenen Server geht es auch mit dem Cloudflare Worker in worker/ (siehe README).
   Nur für lokale Entwicklung bzw. das eigene Netz: Dieser Server kennt keine Konten und prüft
   keine Anmeldung (der Worker schon – dort gibt es /api/listen nur mit gültiger Sitzung).
   Eine Prüfung hier hieße, für jede Anfrage den Konten-Worker zu fragen; das lohnt sich für
   einen Entwicklungsserver nicht. Mitgeschickte Bearer-Tokens werden ignoriert. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CORS, MAX_BODY, bestimmeAkteur, historieSeite, istAbgelaufen, istGueltigeListeId, listeAendern, neueListe, neueListeId,
  parseBody, statistikAntwort,
} from "./kern.mjs";

const PORT = process.env.PORT || 8787;
const DATEI = process.env.DATEN_DATEI || path.join(path.dirname(fileURLToPath(import.meta.url)), "listen.json");

let listen = {};
try {
  listen = JSON.parse(fs.readFileSync(DATEI, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") {
    // Lieber nicht starten, als eine kaputte Datei mit einer leeren Liste zu überschreiben
    console.error(`Datendatei ${DATEI} ist nicht lesbar: ${e.message}`);
    process.exit(1);
  }
}

// Gebündelt speichern; erst in eine Temp-Datei, dann umbenennen, damit ein Absturz
// mitten im Schreiben nie eine halbe listen.json hinterlässt
let timer = null;
function persistieren() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const tmp = DATEI + ".tmp";
    fs.writeFile(tmp, JSON.stringify(listen), (fehler) => {
      if (fehler) return console.error("Speichern fehlgeschlagen:", fehler.message);
      fs.rename(tmp, DATEI, (f2) => { if (f2) console.error("Speichern fehlgeschlagen:", f2.message); });
    });
  }, 250);
}

function aufraeumen() {
  let geloescht = false;
  for (const id of Object.keys(listen)) {
    if (istAbgelaufen(listen[id])) { delete listen[id]; geloescht = true; }
  }
  if (geloescht) persistieren();
}
setInterval(aufraeumen, 6 * 3600 * 1000).unref();

function json(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function body(req) {
  return new Promise((resolve, reject) => {
    let daten = "";
    req.on("data", (c) => {
      daten += c;
      if (daten.length > MAX_BODY) { reject(new Error("Anfrage zu groß")); req.destroy(); }
    });
    req.on("end", () => {
      try { resolve(parseBody(daten)); } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, "http://intern");
  const teile = url.pathname.split("/").filter(Boolean); // ["api","listen",id?,"ops"?]

  try {
    if (teile[0] !== "api" || teile[1] !== "listen") return json(res, 404, { fehler: "unbekannter Pfad" });

    // Neue gemeinsame Liste anlegen
    if (req.method === "POST" && teile.length === 2) {
      const b = await body(req);
      const id = neueListeId();
      // Der Node-Server kennt keine Konten: Akteur ist nur der (ungeprüfte) Gerätename
      listen[id] = neueListe(b.artikel, Date.now(), bestimmeAkteur({ geraet: b.geraet }));
      persistieren();
      return json(res, 200, { id, version: 1, artikel: listen[id].artikel });
    }

    const id = decodeURIComponent(teile[2] || "");
    const liste = istGueltigeListeId(id) && Object.hasOwn(listen, id) && listen[id];
    if (!liste) return json(res, 404, { fehler: "Liste nicht gefunden" });

    // Aktuellen Stand abrufen
    if (req.method === "GET" && teile.length === 3) {
      return json(res, 200, { version: liste.version, artikel: liste.artikel });
    }

    // Verlauf der Liste, neueste zuerst
    if (req.method === "GET" && teile[3] === "historie" && teile.length === 4) {
      return json(res, 200, historieSeite(liste, { vor: url.searchParams.get("vor"), limit: url.searchParams.get("limit") }));
    }

    // Statistik der Liste: wer hat was wie oft aufgeschrieben und abgehakt
    if (req.method === "GET" && teile[3] === "statistik" && teile.length === 4) {
      return json(res, 200, statistikAntwort(liste));
    }

    // Änderungen (Operationen) anwenden
    if (req.method === "POST" && teile[3] === "ops" && teile.length === 4) {
      const b = await body(req);
      listen[id] = listeAendern(liste, b.ops, Date.now(), bestimmeAkteur({ geraet: b.geraet }));
      persistieren();
      return json(res, 200, { version: listen[id].version, artikel: listen[id].artikel });
    }

    return json(res, 405, { fehler: "Methode nicht erlaubt" });
  } catch (e) {
    return json(res, 400, { fehler: e.message || "ungültige Anfrage" });
  }
}).listen(PORT, () => console.log("Rezeptkiste-Sync läuft auf Port " + PORT));
