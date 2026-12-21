# Rezeptkiste – PWA

Rezepte speichern, kochen, einkaufen. Läuft als installierbare Web-App auf
Android und iOS und funktioniert offline.

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Die komplette App (React, gebündelt) |
| `sw.js` | Service Worker – cached die App für Offline-Nutzung (wird aus `src/sw.js` gebaut) |
| `manifest.json` | PWA-Manifest (Name, Icons, Farben) |
| `icon-192.png` / `icon-512.png` | App-Icons |
| `src/` | Quellcode (app.jsx, main.jsx, logik.mjs), Build siehe unten |
| `test/` | Tests für Import, Migration, Sync und Backup (`npm test`) |
| `server/rezeptkiste-sync.js` | Sync-Server für gemeinsame Einkaufslisten |

## Bereitstellen

Der Service Worker braucht **HTTPS** (oder `localhost`). Am einfachsten:

- **GitHub Pages / Netlify / Cloudflare Pages**: alle Dateien (außer `src/`) in ein Repo bzw. per Drag&Drop hochladen – fertig. Für GitHub Pages übernimmt das die GitHub Action (siehe „Bauen & Veröffentlichen").
- **Lokal testen**: `npx serve .` im Ordner, dann `http://localhost:3000` öffnen.

## Auf dem Handy installieren

- **Android (Chrome)**: Seite öffnen → Menü (⋮) → „App installieren" / „Zum Startbildschirm hinzufügen"
- **iOS (Safari)**: Seite öffnen → Teilen-Symbol → „Zum Home-Bildschirm"

Danach startet die App wie eine native App im Vollbild – auch offline.

## API-Key für KI-Funktionen

Automatische Schlagwörter, Nährwertberechnung und PDF-Import nutzen die
Anthropic-API. Dafür in der App unter **⚙ Einstellungen** einen API-Key von
https://console.anthropic.com eintragen. Der Key wird nur lokal auf dem Gerät
gespeichert (localStorage) und ausschließlich an die Anthropic-API gesendet.

### Unterstütztes XML-Schema (Import ohne API)

XML-Rezepte werden lokal auf dem Gerät eingelesen – ganz ohne API/Internet.
Erkannt wird u.a. dieses Format (Mengen als Attribute, Schritte mit Titel):

```xml
<rezept>
  <titel>Cheddar-Gnocchi</titel>
  <beschreibung>…</beschreibung>
  <portionen>2</portionen>
  <zutaten>
    <zutat menge="500" einheit="g">Gnocchi</zutat>
  </zutaten>
  <zubereitung>
    <schritt nr="1" titel="Gnocchi kochen">Gnocchi garen …</schritt>
  </zubereitung>
  <notizen>Optionaler Tipp …</notizen>
</rezept>
```

Alternativ funktionieren auch Kind-Elemente (`<menge>`, `<einheit>`, `<name>`)
sowie englische Tags (`recipe/ingredient/step` mit `amount/unit`). Notizen
werden als letzter Schritt übernommen. Passt eine Datei in keins der Muster
und ein API-Key ist hinterlegt, springt online der KI-Import ein.

## Teilen

- **Rezept teilen**: im Rezept auf „Teilen" – auf dem Handy öffnet sich der System-Teilen-Dialog
  (WhatsApp, Mail, …) mit dem Rezept als Text **und** als `.rezept.json`-Datei. Der Empfänger
  importiert die Datei über **Import → Geteiltes Rezept** (funktioniert auch offline).
- **Einkaufsliste teilen**: in der Einkaufsliste auf „Teilen"; der Empfänger lädt sie über
  „Geteilte Liste laden". Geteilt wird ein Snapshot. Wer gleichzeitig auf mehreren Geräten
  abhaken will, nutzt die gemeinsame Liste (siehe unten).

## Gemeinsame Einkaufsliste (Live-Sync)

Mehrere Leute nutzen dieselbe Liste gleichzeitig – einer hakt im Laden ab,
ein anderer ergänzt von zu Hause. Dafür läuft ein kleiner Sync-Server:

1. **Server starten**: `node server/rezeptkiste-sync.js` (Node 18+, keine
   Abhängigkeiten, speichert in `listen.json`). Läuft überall: Render, Railway,
   Fly.io (Free Tier reicht), Raspberry Pi oder NAS. **Wichtig:** hinter HTTPS
   betreiben (Reverse Proxy oder Plattform-Standard), sonst blockt der Browser
   die Anfragen aus der PWA (Mixed Content). Port über `PORT` konfigurierbar.
2. **In der App**: ⚙ Einstellungen → Sync-Server-URL eintragen.
3. **Einkauf → „Gemeinsame Liste starten"** → „Einladung teilen". Die anderen
   treten per Code oder Einladungslink (`…#liste=CODE`) bei.

Verhalten: Abgleich alle ~4 Sekunden, Änderungen sind Operationen (abhaken,
ergänzen, …) und gehen nicht verloren, wenn zwei gleichzeitig tippen. Offline
gemachte Änderungen werden automatisch nachgereicht. Der Listen-Code ist
zugleich der Zugriffsschlüssel – nur mit Vertrauten teilen; Listen ohne
Aktivität werden nach 90 Tagen serverseitig gelöscht.

## Daten, Updates & Gerätewechsel

- Alle Daten liegen lokal im Gerätespeicher (localStorage) und **überleben App-Updates** –
  der Service Worker aktualisiert nur den App-Code, nie die Daten.
- Das Datenformat ist versioniert; ältere Datenstände werden beim Start automatisch migriert.
- **Gerätewechsel**: Einstellungen → „Backup exportieren", Datei aufs neue Gerät bringen,
  dort „Backup importieren" (wird zusammengeführt, nichts wird überschrieben gelöscht).

## Offline vs. Online

| Funktion | Offline | Online |
|---|---|---|
| Rezepte anlegen, bearbeiten, löschen | ✅ | ✅ |
| Kochmodus, Bewertungen, Kategorien | ✅ | ✅ |
| Einkaufsliste erstellen & abhaken | ✅ | ✅ |
| XML-Import | ✅ (lokaler Parser) | ✅ |
| Geteilte Rezepte/Listen importieren | ✅ | ✅ |
| Gemeinsame Liste: ändern/abhaken | ✅ (wird nachgereicht) | ✅ live |
| Rezepte & Listen teilen, Backup | ✅ | ✅ |
| KI-Schlagwörter | ❌ | ✅ (API-Key) |
| Nährwerttabellen anzeigen/berechnen | ❌ | ✅ (API-Key) |
| PDF-Import | ❌ | ✅ (API-Key) |

Rezepte und Kategorien liegen nur lokal im Browser-Speicher des Geräts; zwischen Geräten
wandern sie per Backup oder geteilter Rezept-Datei. Live zwischen Geräten abgeglichen wird
nur die gemeinsame Einkaufsliste (über den eigenen Sync-Server).

## Bauen & Veröffentlichen

Der Quellcode liegt in `src/` (`app.jsx`, `main.jsx` und die Vorlagen `index.html` und `sw.js`).
Das Build-Skript bündelt ihn mit esbuild, bettet das Ergebnis in `index.html` ein und
erzeugt `sw.js`:

```bash
npm install
npm run build            # schreibt index.html und sw.js
npm run build -- --dist  # zusätzlich dist/ mit allen Dateien fürs Hosting
```

`index.html` und `sw.js` bleiben eingecheckt, damit die App auch ohne Build direkt aus dem
Repo läuft. Nach Änderungen in `src/` (oder an Manifest/Icons) also `npm run build` ausführen
und beide Dateien mit committen – die GitHub Action prüft das und schlägt sonst fehl.

**Updates:** Die Cache-Version im Service Worker ist ein Hash über alle ausgelieferten Dateien
und wird beim Build automatisch gesetzt – von Hand muss nichts mehr erhöht werden. Ändert sich
die App, ändert sich `sw.js`; der Browser lädt den neuen Service Worker im Hintergrund, und die
App zeigt oben „Neue Version verfügbar" mit einem Knopf „Neu laden". Wer den Hinweis wegklickt,
bekommt die neue Version, sobald die App das nächste Mal komplett geschlossen und neu geöffnet
wird. Nach Updates sucht die App beim Start und jedes Mal, wenn sie wieder in den Vordergrund kommt.

**Automatisches Deployment:** Die Action `.github/workflows/pages.yml` baut bei jedem Push auf
`master` und veröffentlicht `dist/` auf GitHub Pages. Einmalig nötig: im Repo unter
*Settings → Pages → Build and deployment* als *Source* „GitHub Actions" wählen.
Bei Pull Requests wird nur gebaut und geprüft, nicht veröffentlicht.

## Tests

Die Datenlogik (XML-Import, Migration beim Start, Abgleich der gemeinsamen Liste,
Backup-Import) liegt in `src/logik.mjs` und ist ohne Browser testbar:

```bash
npm test
```

Die Tests nutzen den eingebauten Test-Runner von Node (`node --test`), für den
XML-Import `jsdom` als DOMParser. Die Sync-Tests starten den echten Sync-Server auf
einem freien Port mit einer temporären Datendatei. Die GitHub Action führt die Tests
bei jedem Push und Pull Request vor dem Build aus.
