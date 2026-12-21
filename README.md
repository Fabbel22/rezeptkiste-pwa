# Rezeptkiste – PWA

Rezepte speichern, kochen, einkaufen. Läuft als installierbare Web-App auf
Android und iOS und funktioniert offline.

## Dateien

| Datei | Zweck |
|---|---|
| `index.html` | Die komplette App (React, gebündelt) |
| `sw.js` | Service Worker – cached die App für Offline-Nutzung |
| `manifest.json` | PWA-Manifest (Name, Icons, Farben) |
| `icon-192.png` / `icon-512.png` | App-Icons |
| `src/` | Quellcode (app.jsx + main.jsx), Build siehe unten |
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
  „Geteilte Liste laden". Geteilt wird ein Snapshot – für gleichzeitiges Live-Abhaken auf
  mehreren Geräten wäre ein Server nötig.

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

Die Daten liegen lokal im Browser-Speicher des Geräts (kein Sync zwischen Geräten).

## Bauen & Veröffentlichen

Der Quellcode liegt in `src/` (`app.jsx`, `main.jsx` und die HTML-Vorlage `index.html`).
Das Build-Skript bündelt ihn mit esbuild und bettet das Ergebnis in `index.html` ein:

```bash
npm install
npm run build            # schreibt index.html
npm run build -- --dist  # zusätzlich dist/ mit allen Dateien fürs Hosting
```

`index.html` bleibt eingecheckt, damit die App auch ohne Build direkt aus dem Repo läuft.
Nach Änderungen in `src/` also `npm run build` ausführen und `index.html` mit committen –
die GitHub Action prüft das und schlägt sonst fehl.

**Automatisches Deployment:** Die Action `.github/workflows/pages.yml` baut bei jedem Push auf
`master` und veröffentlicht `dist/` auf GitHub Pages. Einmalig nötig: im Repo unter
*Settings → Pages → Build and deployment* als *Source* „GitHub Actions" wählen.
Bei Pull Requests wird nur gebaut und geprüft, nicht veröffentlicht.
