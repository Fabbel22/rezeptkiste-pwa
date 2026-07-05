/* Rezeptkiste Sync-Server – gemeinsame Einkaufslisten in Echtzeit.
   Start:  node rezeptkiste-sync.js     (Node 18+, keine Abhängigkeiten)
   Port:   Umgebungsvariable PORT (Standard 8787)
   Daten:  listen.json neben dieser Datei (per DATEN_DATEI überschreibbar) */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 8787;
const DATEI = process.env.DATEN_DATEI || path.join(__dirname, "listen.json");
const MAX_ARTIKEL = 500;
const MAX_BODY = 300 * 1024;
const AUFBEWAHRUNG_TAGE = 90;

let listen = {};
try { listen = JSON.parse(fs.readFileSync(DATEI, "utf8")); } catch (e) {}

let timer = null;
function persistieren() {
  clearTimeout(timer);
  timer = setTimeout(() => fs.writeFile(DATEI, JSON.stringify(listen), () => {}), 250);
}

function aufraeumen() {
  const limit = Date.now() - AUFBEWAHRUNG_TAGE * 24 * 3600 * 1000;
  let geloescht = false;
  for (const id of Object.keys(listen)) {
    if ((listen[id].aktualisiert || 0) < limit) { delete listen[id]; geloescht = true; }
  }
  if (geloescht) persistieren();
}
setInterval(aufraeumen, 6 * 3600 * 1000);

function bereinigeArtikel(liste) {
  return (Array.isArray(liste) ? liste : []).slice(0, MAX_ARTIKEL).map((a) => ({
    key: String((a && a.key) || crypto.randomBytes(6).toString("hex")).slice(0, 80),
    name: String((a && a.name) || "").slice(0, 200),
    einheit: String((a && a.einheit) || "").slice(0, 40),
    menge: a && typeof a.menge === "number" && isFinite(a.menge) ? a.menge : null,
    checked: !!(a && a.checked),
    quellen: Array.isArray(a && a.quellen) ? a.quellen.slice(0, 20).map((q) => String(q).slice(0, 120)) : [],
  })).filter((a) => a.name);
}

function opsAnwenden(artikel, ops) {
  let neu = [...artikel];
  for (const op of (Array.isArray(ops) ? ops : []).slice(0, 200)) {
    if (!op || typeof op !== "object") continue;
    if (op.typ === "setzen") neu = bereinigeArtikel(op.artikel);
    else if (op.typ === "leeren") neu = [];
    else if (op.typ === "ergaenzen") {
      const [a] = bereinigeArtikel([op.artikel]);
      if (a) neu = [...neu.filter((x) => x.key !== a.key), a];
    } else if (op.typ === "haken") {
      neu = neu.map((x) => (x.key === String(op.key) ? { ...x, checked: !!op.checked } : x));
    } else if (op.typ === "entfernen") {
      neu = neu.filter((x) => x.key !== String(op.key));
    }
  }
  return neu.slice(0, MAX_ARTIKEL);
}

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
      try { resolve(daten ? JSON.parse(daten) : {}); } catch (e) { reject(new Error("ungültiges JSON")); }
    });
    req.on("error", reject);
  });
}

http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, "http://intern");
  const teile = url.pathname.split("/").filter(Boolean); // ["api","listen",id?,"ops"?]

  try {
    if (teile[0] !== "api" || teile[1] !== "listen") return json(res, 404, { fehler: "unbekannter Pfad" });

    // Neue gemeinsame Liste anlegen
    if (req.method === "POST" && teile.length === 2) {
      const b = await body(req);
      const id = crypto.randomBytes(9).toString("base64url");
      listen[id] = { version: 1, artikel: bereinigeArtikel(b.artikel), aktualisiert: Date.now() };
      persistieren();
      return json(res, 200, { id, version: 1, artikel: listen[id].artikel });
    }

    const id = decodeURIComponent(teile[2] || "");
    const liste = id && listen[id];
    if (!liste) return json(res, 404, { fehler: "Liste nicht gefunden" });

    // Aktuellen Stand abrufen
    if (req.method === "GET" && teile.length === 3) {
      return json(res, 200, { version: liste.version, artikel: liste.artikel });
    }

    // Änderungen (Operationen) anwenden
    if (req.method === "POST" && teile[3] === "ops") {
      const b = await body(req);
      liste.artikel = opsAnwenden(liste.artikel, b.ops);
      liste.version += 1;
      liste.aktualisiert = Date.now();
      persistieren();
      return json(res, 200, { version: liste.version, artikel: liste.artikel });
    }

    return json(res, 405, { fehler: "Methode nicht erlaubt" });
  } catch (e) {
    return json(res, 400, { fehler: e.message || "ungültige Anfrage" });
  }
}).listen(PORT, () => console.log("Rezeptkiste-Sync läuft auf Port " + PORT));
