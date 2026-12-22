// Baut die App: bündelt src/main.jsx mit esbuild und bettet das Ergebnis
// in die Vorlage src/index.html ein. Ergebnis: index.html im Projektordner.
// Danach wird sw.js aus src/sw.js erzeugt, mit einer Cache-Version, die aus
// einem Hash über alle ausgelieferten Dateien entsteht. So kommt jede neue
// Version der App bei den Nutzern an, ohne dass jemand den Cache-Namen erhöht.
//
//   npm run build             -> schreibt index.html
//   npm run build -- --dist   -> zusätzlich dist/ mit allen Dateien für das Hosting
import { build } from "esbuild";
import { readFile, writeFile, mkdir, copyFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLATZHALTER = "<!-- APP_SCRIPT -->";
const SW_PLATZHALTER = "__CACHE_VERSION__";

// Dateien, die neben index.html ausgeliefert werden
const STATISCH = ["sw.js", "manifest.json", "icon-192.png", "icon-512.png", "beispiel-rezept.xml", "naehrwerte.json",
  "schrift/inter-latin.woff2", "schrift/inter-latin-ext.woff2", "schrift/LIZENZ.txt"];

const ergebnis = await build({
  entryPoints: [path.join(root, "src/main.jsx")],
  bundle: true,
  minify: true,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  write: false,
  outfile: "app.js",
  logLevel: "warning",
});

let js = ergebnis.outputFiles[0].text;
// Ein "</script" im Code würde das eingebettete <script>-Tag vorzeitig beenden
js = js.replace(/<\/script/gi, "<\\/script");

const vorlage = await readFile(path.join(root, "src/index.html"), "utf8");
if (!vorlage.includes(PLATZHALTER)) {
  throw new Error(`Platzhalter ${PLATZHALTER} fehlt in src/index.html`);
}
// Funktion statt String, damit "$&" o.ä. im Bundle nicht als Ersetzungsmuster gilt
const html = vorlage.replace(PLATZHALTER, () => `<script>${js}</script>`);

await writeFile(path.join(root, "index.html"), html);
console.log(`index.html geschrieben (${(html.length / 1024).toFixed(1)} KB)`);

// Cache-Version = Hash über index.html und alle übrigen ausgelieferten Dateien
const hash = createHash("sha256").update(html);
for (const datei of STATISCH) {
  if (datei === "sw.js") continue;
  hash.update(`\0${datei}\0`).update(await readFile(path.join(root, datei)));
}
const version = hash.digest("hex").slice(0, 12);

const swVorlage = await readFile(path.join(root, "src/sw.js"), "utf8");
if (!swVorlage.includes(SW_PLATZHALTER)) {
  throw new Error(`Platzhalter ${SW_PLATZHALTER} fehlt in src/sw.js`);
}
await writeFile(path.join(root, "sw.js"), swVorlage.replaceAll(SW_PLATZHALTER, version));
console.log(`sw.js geschrieben (Cache rezeptkiste-${version})`);

if (process.argv.includes("--dist")) {
  const dist = path.join(root, "dist");
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist);
  await writeFile(path.join(dist, "index.html"), html);
  for (const datei of STATISCH) {
    await mkdir(path.dirname(path.join(dist, datei)), { recursive: true });
    await copyFile(path.join(root, datei), path.join(dist, datei));
  }
  console.log(`dist/ erstellt (index.html + ${STATISCH.length} Dateien)`);
}
