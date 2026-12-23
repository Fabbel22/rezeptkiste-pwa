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
| `test/` | Tests für Import (auch Sammel-Import), Migration, Sync und Backup (`npm test`) |
| `worker/` | Sync-Server für gemeinsame Einkaufslisten als Cloudflare Worker (empfohlen) |
| `server/` | Derselbe Sync-Server für Node (eigener Server, Pi, NAS) und der gemeinsame Kern `kern.mjs` |

## Bereitstellen

Der Service Worker braucht **HTTPS** (oder `localhost`). Am einfachsten:

- **GitHub Pages / Netlify / Cloudflare Pages**: alle Dateien (außer `src/`) in ein Repo bzw. per Drag&Drop hochladen – fertig. Für GitHub Pages übernimmt das die GitHub Action (siehe „Bauen & Veröffentlichen").
- **Lokal testen**: `npx serve .` im Ordner, dann `http://localhost:3000` öffnen.

## Auf dem Handy installieren

- **Android (Chrome)**: Seite öffnen → Menü (⋮) → „App installieren" / „Zum Startbildschirm hinzufügen"
- **iOS (Safari)**: Seite öffnen → Teilen-Symbol → „Zum Home-Bildschirm"

Danach startet die App wie eine native App im Vollbild – auch offline.

## API-Key für KI-Funktionen

Automatische Schlagwörter, PDF-Import und die Nährwerte älterer Rezepte nutzen ein
KI-Modell. Wählbar sind zwei Anbieter:

Unter **⚙ Einstellungen → KI** lassen sich die KI-Funktionen auch ganz ausschalten.
Dann sind alle KI-Knöpfe samt PDF-Import ausgeblendet; gespeicherte Keys bleiben erhalten.

- **Anthropic (Claude)** – API-Key von https://console.anthropic.com
- **OpenAI (ChatGPT)** – API-Key von https://platform.openai.com

In der App unter **⚙ Einstellungen → KI → Anbieter & API-Key** den Anbieter wählen
und den passenden Key eintragen. Die Keys werden nur lokal auf dem Gerät
gespeichert (localStorage) und ausschließlich an den gewählten Anbieter gesendet.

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
    <schritt nr="1" titel="Gnocchi kochen">Gnocchi garen …
      <zutat menge="500" einheit="g">Gnocchi</zutat> <!-- optional: Zutaten dieses Schritts -->
    </schritt>
  </zubereitung>
  <notizen>Optionaler Tipp …</notizen>
  <!-- optional: -->
  <arbeitszeit>10 Minuten</arbeitszeit>
  <kochzeit>10 Minuten</kochzeit>
  <gesamtzeit>20 Minuten</gesamtzeit>
  <schlagwoerter>
    <kategorien><schlagwort>vegetarisch</schlagwort></kategorien>
    <hauptzutaten><schlagwort>Gnocchi</schlagwort></hauptzutaten>
  </schlagwoerter>
  <naehrwerte hinweis="geschätzt">
    <naehrwert bezeichnung="Energie" pro_portion="780" einheit="kcal"/>
    <naehrwert bezeichnung="Eiweiß" pro_portion="28" einheit="g"/>
  </naehrwerte>
  <bild typ="image/jpeg">/9j/4AAQSkZJRgABAQ…</bild>
</rezept>
```

**Zutaten pro Schritt** (für den Kochmodus): `<zutat>` innerhalb eines `<schritt>` sagt, was dieser
Schritt braucht. Der Name steht am besten genau wie in `<zutaten>`, die Menge ist nur der Anteil für
diesen Schritt (ohne Menge gilt die aus der Zutatenliste). Die Angaben zählen nicht zusätzlich zur
Zutatenliste. Was keinem
Schritt zugeordnet ist, erkennt die App im Text des Schritts, auch bei vorhandenen
Rezepten. Kommt eine Zutat dabei in mehreren Schritten vor, steht „Menge fürs ganze Rezept“ dabei.

Das **Titelbild** (`<bild>`, auch `<titelbild>`/`<foto>`) ist Base64 – entweder als
komplette Data-URL (`data:image/jpeg;base64,…`) oder als reines Base64 mit `typ`
(`image/jpeg`, `image/png`, `image/webp`). Zeilenumbrüche im Base64 sind erlaubt.
Links auf fremde Bilder und SVG werden aus Sicherheitsgründen ignoriert. Große
Bilder werden beim Import wie ein ausgewähltes Foto verkleinert.

Alternativ funktionieren auch Kind-Elemente (`<menge>`, `<einheit>`, `<name>`)
sowie englische Tags (`recipe/ingredient/step` mit `amount/unit`). Notizen
werden als letzter Schritt übernommen. Schlagwörter (auch `categories/category`,
`keywords/keyword`) und Nährwerte pro Portion (auch `nutrition/nutrient` mit
`name`/`value`) sind optional. Zeiten (`<arbeitszeit>`, `<kochzeit>`, `<gesamtzeit>`, auch
`prepTime`/`cookTime`/`totalTime`) sind ebenfalls optional; Angaben wie „20“, „1 Std. 30 Min.“ oder
`PT45M` werden erkannt. Das ältere `<zubereitungszeit>` zählt als Gesamtdauer. Sind sie dabei, werden beim Speichern keine
KI-Schlagwörter erzeugt, und die Nährwerte stehen auch offline im Rezept. Passt eine Datei in keins der Muster
und ein API-Key ist hinterlegt, springt online der KI-Import ein.

### Mehrere Rezepte auf einmal importieren

- **Mehrere Dateien**: im Dateidialog von „XML importieren" einfach mehrere XML-Dateien markieren.
- **Mehrere Rezepte in einer Datei**: die `<rezept>`-Elemente in ein gemeinsames Wurzelelement
  packen, z. B. `<rezepte>` (englisch auch `<recipes>` oder `<cookbook>` mit `<recipe>`):

```xml
<rezepte>
  <rezept><titel>Tomatensuppe</titel> … </rezept>
  <rezept><titel>Cheddar-Gnocchi</titel> … </rezept>
</rezepte>
```

Kommt dabei mehr als ein Rezept heraus, zeigt die App vor dem Speichern eine Übersicht:
Jedes Rezept ist als **neu**, **schon in deiner Rezeptkiste** (gleicher Titel, Groß/Klein und
Satzzeichen egal), **doppelt in dieser Auswahl** oder **unvollständig** (kein Titel oder keine
Zutat) markiert. Vorausgewählt sind nur die neuen; Duplikate lassen sich trotzdem dazunehmen.
Über „Prüfen" öffnet sich ein Rezept einzeln im gewohnten Formular, danach geht es zurück zur
Übersicht. Dateien, die nicht gelesen werden konnten, stehen mit Grund darunter. Beim
Sammel-Import werden keine KI-Schlagwörter erzeugt (das wären viele Anfragen auf einmal);
Schlagwörter aus der XML werden übernommen, fehlende lassen sich im Rezept per KI ergänzen.

## Teilen

- **Rezept per Link teilen** (mit Konto): im Rezept auf „Teilen → Link erstellen". Wer den Link öffnet,
  sieht das Rezept und übernimmt es mit „Zu meinen Rezepten hinzufügen" – ein Konto ist dafür nicht nötig.
  Der Link zeigt den Stand beim Teilen, gilt 30 Tage und lässt sich vorher beenden; erneutes Teilen
  frischt ihn auf. Bewertung und eigene Kategorien werden nicht mitgeschickt. Auf dem iPhone öffnen Links
  im Browser statt in der App vom Home-Bildschirm: Link kopieren und in der App unter
  **+ → Link einfügen** öffnen. Endpunkte: `/api/teilen` (`worker/teilen.mjs`), Migration `0005_teilen.sql`
  vor dem Worker-Deploy ausführen.
- **Rezept als Datei teilen**: „Teilen → Als Datei teilen" – auf dem Handy öffnet sich der System-Teilen-Dialog
  (WhatsApp, Mail, …) mit dem Rezept als Text **und** als `.rezept.json`-Datei. Der Empfänger
  öffnet sie über **+ → Geteilte Rezept-Datei öffnen** (funktioniert auch offline).
- **Einkaufsliste teilen**: als gemeinsame Liste (siehe unten), dafür braucht es ein Konto.

## Gemeinsame Einkaufsliste (Live-Sync)

Mehrere Leute nutzen dieselbe Liste gleichzeitig – einer hakt im Laden ab,
ein anderer ergänzt von zu Hause. Dafür läuft ein kleiner Sync-Server.

**Nur mit Anmeldung:** Der Worker beantwortet `/api/listen…` nur mit gültiger Sitzung
(`Authorization: Bearer <Sitzung>`, siehe [Konten](#konten-entwurf)), sonst 401 „Anmeldung nötig“,
ohne Konten-Datenbank 503. Die Listen-ID bleibt der Schlüssel zur Liste. In der App gehen lokale
Listen weiter ohne Konto; Teilen, Beitreten und Synchronisieren verlangen eine Anmeldung. Wer über
den Link einer geteilten Liste kommt und kein Konto hat, sieht, dass er eine Einladung braucht; nach
dem Anmelden tritt die App der Liste automatisch bei. Antwortet der Server mit 401, verwirft die App
die Sitzung und pausiert den Abgleich – ausstehende Änderungen bleiben gespeichert und gehen nach
dem nächsten Anmelden raus.

1. **Server einrichten**, eine der beiden Varianten:
   - **Cloudflare Worker (empfohlen, kostenlos, kein eigener Server):** siehe
     [Sync-Server bei Cloudflare](#sync-server-bei-cloudflare) unten. HTTPS ist automatisch dabei.
   - **Eigener Server (nur lokale Entwicklung):** `node server/rezeptkiste-sync.mjs` (Node 20+,
     keine Abhängigkeiten, speichert in `listen.json`, Port über `PORT`). Er kennt **keine Konten
     und prüft keine Anmeldung** – die App kann ihn deshalb nicht direkt nutzen, er dient den Tests
     und dem Entwickeln.
     **Wichtig:** hinter HTTPS betreiben (Reverse Proxy wie Caddy, oder Cloudflare Tunnel),
     sonst blockt der Browser die Anfragen aus der PWA (Mixed Content). Plattformen ohne
     dauerhaften Speicher (z. B. Render Free) verlieren dort die Listen bei jedem Neustart.
2. **In der App** ist nichts einzutragen: Sie nutzt den Server aus dem Einladungslink, sonst
   `STANDARD_KONTO_SERVER` in `src/konto.mjs`. Für einen eigenen Worker diese Adresse dort anpassen.
3. **Einkauf → ⋯ der Liste → „Teilen und einladen"** → „Gemeinsame Liste starten" → „Einladung senden".
   Die anderen treten per Einladungslink (`…#liste=CODE`) oder über **Einkauf → „Neu"** mit dem Code bei. Admins können dort auch Personen ohne Konto einladen: ein Link
   (`…#einladung=TOKEN&liste=CODE`) legt das Konto an und tritt danach der Liste bei.

Verhalten: Abgleich der geöffneten Liste alle ~4 Sekunden (Übersicht 10 s, sonst in der App 60 s), Änderungen sind Operationen (abhaken,
ergänzen, …) und gehen nicht verloren, wenn zwei gleichzeitig tippen. Offline
gemachte Änderungen werden automatisch nachgereicht. Der Listen-Code ist
zugleich der Zugriffsschlüssel – nur mit Vertrauten teilen; Listen, die in keinem
Konto stehen, werden nach 90 Tagen ohne Aktivität serverseitig gelöscht.

**Verlauf:** Für geteilte Listen merkt sich der Server, wer wann was hinzugefügt, geändert,
entfernt oder abgehakt hat (⋯ der Liste → „Verlauf“; letzte 500 Änderungen der vergangenen
90 Tage, wird mit der Liste gelöscht). Als Urheber steht dort das angemeldete Konto. Ältere
Einträge (vor der Anmeldepflicht) oder Einträge vom Node-Server tragen ggf. einen ungeprüften
Gerätenamen und sind im Verlauf als „Gerät“ markiert. Abruf:
`GET /api/listen/<id>/historie?limit=50&vor=<nr>` (neueste zuerst; zum Nachladen die `nr` des
letzten Eintrags als `vor` übergeben).

**Statistik:** ⋯ der Liste → „Statistik“ zeigt, was wie oft aufgeschrieben und abgehakt wurde, bei
geteilten Listen auch von wem. Gezählt wird je Monat, Eintrag (nach Name) und Konto in
`server/statistik.mjs`: bei geteilten Listen auf dem Server (`GET /api/listen/<id>/statistik`), bei
Listen, die nicht im Konto stehen, nur auf dem Gerät. Listen von vor der Einführung zählen ihren Verlauf nach. Ein Haken,
der binnen 10 Minuten zurückgenommen wird, zählt nicht.

**Meine Statistik** (Einkauf, unter den Listen) hängt am Konto statt an der Liste und bleibt, wenn
Listen gelöscht werden oder ablaufen. Tabelle `einkauf_statistik` (Migration 0006): Geteilte Listen
schreibt der Worker bei jeder Änderung gut, eigene Listen schickt die App als Summe je Gerät
(`GET`/`POST /api/statistik`). Beim Löschen des Kontos wird sie mit gelöscht. Backups enthalten sie nicht.
Ausrollen: Migration 0006, dann Worker, dann App.

**Kochstatistik und Level:** Ein Gericht zählt, wenn der Kochmodus zu Ende geklickt oder im Rezept
„Heute gekocht“ getippt wird, jedes Rezept einmal am Tag. Gekochtes und angelegte Rezepte stehen als
einzelne Einträge in `server/aktivitaet.mjs` auf dem Gerät und, wenn der Rezept-Abgleich an ist, in der
Tabelle `aktivitaet` (Migration 0007, `GET`/`POST /api/aktivitaet`). Punkte, Ränge und Gesamtlevel
werden nie gespeichert, sondern in `src/level.mjs` daraus und aus der Einkaufsstatistik berechnet.
Backups enthalten die Einträge. Ausrollen: Migration 0007, dann Worker, dann App.

**Kochtimer und Mitteilungen:** Timer (`src/timer.mjs`) merken sich ihre Endzeit im lokalen Speicher und
klingeln, solange die App offen ist. Für das gesperrte Handy meldet die App sie bei `/api/wecker` an
(`src/wecker.mjs`, nur angemeldet und nach Zustimmung). Je Konto stellt ein Durable Object (`Wecker` in
`worker/wecker.mjs`) einen Alarm und schickt zur Endzeit eine Web-Push-Mitteilung; danach ist der Eintrag weg.
Am iPhone geht das ab iOS 16.4 und nur mit der App auf dem Home-Bildschirm. Der Worker braucht das Secret
`VAPID_SCHLUESSEL`, sonst antwortet der Endpunkt mit 503. Es darf sich nicht mehr ändern, sonst werden alle
Push-Abos ungültig. Einmalig erzeugen und setzen:

```bash
cd worker
node -e 'crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign"]).then(k=>crypto.subtle.exportKey("jwk",k.privateKey)).then(({x,y,d})=>console.log(JSON.stringify({x,y,d})))' \
  | npx wrangler secret put VAPID_SCHLUESSEL
```

Ausrollen: Secret, dann Worker, dann App.

### Sync-Server bei Cloudflare

Der Worker in `worker/` bietet dieselbe API wie der Node-Server. Jede gemeinsame Liste ist ein
eigenes Durable Object; das läuft im kostenlosen Workers-Plan (100.000 Anfragen pro Tag, das
reicht für rund 100 Stunden offene Liste auf einem Gerät pro Tag). Einmalig einrichten:

1. Kostenloses Konto auf [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) anlegen.
2. Im Repo:
   ```bash
   cd worker
   npm install
   npx wrangler login     # öffnet den Browser zur Anmeldung bei Cloudflare
   npx wrangler deploy
   ```
   Beim ersten Deploy fragt Wrangler nach einer kostenlosen `workers.dev`-Subdomain.
   Am Ende steht die Adresse, z. B. `https://rezeptkiste-pwa.<name>.workers.dev`.
3. Diese Adresse als `STANDARD_KONTO_SERVER` in `src/konto.mjs` eintragen und die App neu bauen.

Updates: nach Änderungen an `worker/` oder `server/kern.mjs` erneut `npx wrangler deploy`.
Lokal ausprobieren mit `npx wrangler dev`; die Sync-Tests laufen mit
`SYNC_TEST_URL=http://localhost:8787 npm test` auch gegen den Node-Server (der Worker verlangt
seit der Anmeldepflicht eine Sitzung, dafür gibt es `test/listen-anmeldung.test.mjs`).
Fehlermeldungen und Anfragezahlen stehen im Cloudflare-Dashboard unter *Workers & Pages*. Einzelne Anfragen
werden bewusst nicht protokolliert (`invocation_logs: false`), weil darin IP-Adressen stünden.

Cloudflare baut außerdem für jeden Branch eine Vorschau (`npx wrangler preview`, Einstellungen im
Block `previews` in `worker/wrangler.jsonc`). Sie hat eigene, leere Listen und keine
Konten-Datenbank, Anmelden geht dort also nicht.

### Konten (Entwurf)

Erster Entwurf für Nutzerkonten im selben Worker (`worker/konto.mjs`, Daten in einer
D1-Datenbank). Konten gibt es nur per Einladung; angemeldet wird mit Benutzername und Passwort oder
per Passkey, danach gilt ein Sitzungs-Token (`Authorization: Bearer …`, 90 Tage, verlängert sich bei
Nutzung). Das Passwort verlässt den Browser nicht: er leitet daraus mit PBKDF2 (600 000 Runden) einen
Schlüssel ab, so bleibt der Worker im CPU-Limit des kostenlosen Plans. In der Datenbank stehen Tokens
und Schlüssel nur als SHA-256-Hash. Ohne Datenbank antwortet `/api/konto…` mit 503
„Konten nicht eingerichtet“ – und weil Listen eine Anmeldung brauchen, dann auch `/api/listen…`.

Einrichten (einmalig, im Ordner `worker/`):

1. Datenbank in der EU anlegen (erledigt, die `database_id` steht schon in `wrangler.jsonc`):
   ```bash
   npx wrangler d1 create rezeptkiste-konten --jurisdiction eu
   ```
2. Den Block `d1_databases` in `wrangler.jsonc` gibt es schon. **Vor dem Merge bzw. Deploy** müssen
   die Schritte 3 und 4 gelaufen sein, sonst fehlen dem Worker die Tabellen bzw. das Admin-Token.
3. Tabellen anlegen:
   ```bash
   npx wrangler d1 migrations apply rezeptkiste-konten --remote
   ```
4. Admin-Token als Secret setzen (langer Zufallswert, z. B. aus einem Passwortmanager):
   ```bash
   npx wrangler secret put ADMIN_TOKEN
   ```
5. `npx wrangler deploy` (oder auf master pushen, falls der Cloudflare-Deploy verbunden ist).
6. Erste Einladung (für ein Admin-Konto) erzeugen:
   ```bash
   curl -X POST https://rezeptkiste-pwa.<name>.workers.dev/api/konto/einladungen \
     -H "Authorization: Bearer <ADMIN_TOKEN>" -H "Content-Type: application/json" \
     -d '{"rolle":"admin"}'
   ```
   Die Antwort enthält `einladung` (einmalig, 7 Tage gültig). Damit registrieren:
   ```bash
   curl -X POST https://rezeptkiste-pwa.<name>.workers.dev/api/konto/registrieren \
     -H "Content-Type: application/json" -d '{"einladung":"…","benutzername":"Fabian","email":"…","schluessel":"…"}'
   ```
   Einfacher: in der App den Link `…/#einladung=<einladung>` öffnen, sie berechnet den `schluessel`.

Optional lassen sich `RP_ID` (Standard `fabbel22.github.io`) und `APP_ORIGIN` (Standard
`https://fabbel22.github.io`, mehrere durch Komma getrennt) unter `vars` setzen. CORS für
`/api/konto` erlaubt nur `APP_ORIGIN` und `http://localhost:*`.

| Endpunkt | Zweck |
|---|---|
| `POST /api/konto/einladungen` `{rolle?}` | Einladung erzeugen (angemeldeter Admin oder `ADMIN_TOKEN`) |
| `POST /api/konto/registrieren` `{einladung, benutzername, email, schluessel, geraet?}` | Konto anlegen → Sitzung |
| `POST /api/konto/anmelden/passwort` `{benutzername, schluessel, geraet?}` | Anmelden mit Benutzername und Passwort |
| `POST /api/konto/email` `{email}` | E-Mail-Adresse ändern (angemeldet) |
| `POST /api/konto/passwort` `{benutzername?, schluessel, alterSchluessel?}` | Passwort festlegen oder ändern (angemeldet) |
| `POST /api/konto/passwort/link/pruefen` `{token}` | Für wen ist der Passwort-Link? |
| `POST /api/konto/passwort/link` `{token, benutzername?, schluessel, geraet?}` | Neues Passwort per Link → Sitzung |
| `POST /api/konto/anmelden/passkey/optionen` | WebAuthn-Optionen zum Anmelden → `{challengeId, optionen}` |
| `POST /api/konto/anmelden/passkey` `{challengeId, antwort, geraet?}` | Anmelden mit Passkey |
| `GET /api/konto` | eigene Daten, Passkeys, Sitzungen |
| `POST /api/konto/passkeys/optionen` | WebAuthn-Optionen zum Hinzufügen eines Passkeys |
| `POST /api/konto/passkeys/registrieren` `{challengeId, antwort, name?}` | Passkey speichern |
| `DELETE /api/konto/passkeys/:id` | eigenen Passkey entfernen |
| `POST /api/konto/abmelden` | aktuelle Sitzung beenden |
| `DELETE /api/konto/sitzungen/:id` | eine eigene Sitzung (anderes Gerät) beenden |
| `DELETE /api/konto` | Konto löschen (Passwort, Passkeys, Sitzungen werden entfernt) |

Challenges gelten 5 Minuten und nur einmal. Nach 10 Fehlversuchen (Passwort, Passkey,
Einladung, Admin-Token) innerhalb von 15 Minuten antwortet der Worker für diese IP mit 429, nach 30
falschen Passwörtern auch für den Benutzernamen.

**In der App:** Mehr → Einstellungen → Konto. Admins erzeugen dort unter „Person einladen“ einen
Einladungslink (`…/#einladung=<token>`, bei eigenem Server mit `&server=<url>`). Wer ihn öffnet,
legt mit E-Mail-Adresse (Pflicht, nur das Format wird geprüft – es gibt keinen Mailversand),
Benutzername und Passwort (mindestens 10 Zeichen) ein Konto an und meldet sich damit auf jedem
Gerät an. Ältere Konten ohne Passwort legen auf
der Kontoseite eines fest oder bekommen vom Admin einen Passwort-Link. Die
Kontoseite zeigt außerdem die angemeldeten Geräte (einzeln abmeldbar), Abmelden (lokale Daten bleiben,
außer man wählt es ausdrücklich) und Konto löschen. **Passwort vergessen:** Ein Admin erzeugt unter
„Mitglieder verwalten“ einen Passwort-Link (`…/#passwort=<token>`, 24 Stunden, einmal).
Passkeys sind freiwillig und werden nachträglich auf der Kontoseite hinzugefügt (benennen, entfernen);
danach bietet die Anmeldung zusätzlich „Mit Passkey anmelden“. Sie gelten nur für die Domain der App
(`RP_ID`), ein Umzug auf eine andere Adresse heißt: Passkeys neu anlegen. Benutzername und Passwort bleiben der Rückweg.
Das Sitzungs-Token liegt in `localStorage` unter `rezeptkiste-sitzung`; antwortet der Server mit 401,
verwirft die App es und zeigt die Anmeldung. Server der Konten und Listen: aus der
Einladung, sonst `https://rezeptkiste-pwa.rezeptkiste.workers.dev`.

**Mitglieder verwalten (Admins):** Kontoseite → „Mitglieder verwalten“. Dort stehen alle Konten mit
Rolle, „zuletzt aktiv“ (tagesgenau), Geräten. Pro Konto: zum Admin machen bzw. Admin
entziehen, sperren/entsperren (Sperren meldet sofort alle Geräte ab; gesperrte Konten können sich weder
mit Passwort noch per Passkey anmelden – 403 „Konto gesperrt“ – und nicht synchronisieren),
Passwort-Link erzeugen und
entfernen (wie die Selbstlöschung: anonymisiert, alles abgemeldet). Darunter die offenen Einladungen
(widerrufbar), die zuletzt angenommenen und „Person einladen“. Der letzte aktive Admin kann nicht
herabgestuft, gesperrt oder entfernt werden (409); sich selbst sperren geht nie. Endpunkte (nur mit
Admin-Sitzung, sonst 403): `GET /api/konto/admin/nutzer`, `PATCH /api/konto/admin/nutzer/<id>`
(`{ rolle?, gesperrt? }`), `DELETE /api/konto/admin/nutzer/<id>`, `POST /api/konto/admin/nutzer/<id>/passwortlink`,
`GET /api/konto/admin/einladungen`, `DELETE /api/konto/admin/einladungen/<id>`.

Dafür braucht die Datenbank die Migration `0002_mitglieder.sql` (Spalte `gesperrt_am`, öffentliche
Einladungs-ID), die Anmeldung mit Passwort `0004_passwort.sql`. **Reihenfolge beim Ausrollen:** erst
`npx wrangler d1 migrations apply rezeptkiste-konten --remote`, dann den Worker deployen, dann die App.

**Konto gelöscht:** In gemeinsamen Listen steht danach „Gelöschter Nutzer“ statt des Namens. Dafür merkt sich
die Tabelle `listen_konten` (Migration `0008_listen_konten.sql`), in welchen Listen ein Name vorkommt.

## Rezepte auf allen Geräten (Konto)

Wer angemeldet ist, kann Rezepte und Kategorien mit dem Konto abgleichen (einmalige Frage in der App,
später unter Einstellungen → Konto). Die App bleibt offline nutzbar und gleicht beim Start, beim
Zurückkehren, alle 30 s und kurz nach Änderungen ab. Wird dasselbe Rezept auf zwei Geräten geändert,
bleibt die zuerst hochgeladene Fassung und die andere entsteht als „… (Kopie von <Gerät>)“; bei Löschen
gegen Ändern gewinnt die Änderung. KI-Schlüssel und Theme gehören nicht dazu.

Endpunkt: `GET/POST /api/sync` (`worker/rezepte.mjs`), Logik in der App: `src/abgleich.mjs`.
Vor dem ersten Deploy: `npx wrangler d1 migrations apply rezeptkiste-konten --remote` (0003).

**Einkaufslisten** gehören zum selben Schalter. Jede eigene Liste bekommt wie eine gemeinsame ein Durable
Object, ihre Einträge laufen über dieselben Operationen (`/api/listen/<id>/ops`). Welche Listen ein Konto hat,
wie sie heißen und ob sie aktiv sind, steht in der Tabelle `konto_listen` (Migration 0009, Endpunkt
`GET/POST /api/konto-listen`, `worker/konto-listen.mjs`; in der App `src/listen-abgleich.mjs`). Löschen gilt auf
allen Geräten; eine geteilte Liste behalten die anderen. Ansicht und Icons stellt jedes Gerät selbst ein.
Ausrollen: Migration 0009, dann Worker, dann App.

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
| Rezept-Dateien öffnen | ✅ | ✅ |
| Gemeinsame Liste: ändern/abhaken | ✅ (wird nachgereicht) | ✅ live |
| Rezept als Datei teilen, Backup | ✅ | ✅ |
| Rezept per Link teilen, Liste gemeinsam nutzen | ❌ | ✅ (Konto) |
| KI-Schlagwörter | ❌ | ✅ (API-Key) |
| Nährwerte neuer Rezepte berechnen (Lebensmitteldatenbank) | ✅ | ✅ |
| Nährwerte älterer Rezepte schätzen | ❌ | ✅ (API-Key) |
| PDF-Import | ❌ | ✅ (API-Key) |

Rezepte und Kategorien liegen im Browser-Speicher des Geräts. Mit einem Konto werden sie auf Wunsch
zwischen Geräten abgeglichen, sonst wandern sie per Backup oder geteilter Rezept-Datei.

## Nährwerte

Neue Rezepte ohne eigene Nährwerte rechnet die App beim Speichern selbst aus (`src/naehrwerte.mjs`):
Lebensmittel suchen, Menge in Gramm umrechnen, zusammenzählen. Der Rechenweg steht im Rezept unter
„So wird gerechnet“ und lässt sich je Zutat ändern. Mitgelieferte Werte und ältere Rezepte bleiben unverändert;
fehlen in einem Import einzelne Werte, kommen nur diese aus der Berechnung und sind als „berechnet“ gekennzeichnet.

Die Daten in `naehrwerte.json` sind ein Auszug (acht Nährwerte je 100 g, gerundet) aus:
Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 – Deutsche Nährstoffdatenbank.
Karlsruhe. DOI: [10.25826/Data20251217-134202-0](https://doi.org/10.25826/Data20251217-134202-0),
Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de).
Neu bauen: `python3 scripts/naehrwerte-daten.py BLS_4_0_Daten_2025_DE.xlsx` ([Download](https://blsdb.de/download)).
Geläufige Namen wie „Mehl“ oder „Ei“ stehen in `scripts/naehrwerte-kurznamen.json`.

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

**Changelog:** Ganz unten in den Einstellungen steht „Was ist neu“. Die Einträge stehen in
`src/changelog.mjs`; jeder Pull Request mit sichtbaren Änderungen ergänzt dort oben einen (die
Action prüft das, Ausnahme: `[kein-changelog]` in einer Commit-Nachricht).

**Schrift:** Inter (Lizenz SIL OFL 1.1, `schrift/LIZENZ.txt`) liegt im Ordner `schrift/` und wird mit der App
ausgeliefert, damit beim Öffnen nichts von Google geladen wird. Quelle: npm-Paket `@fontsource-variable/inter` 5.3.2.

**Datenschutzerklärung:** Der Text steht in `src/datenschutz.mjs`. Er erscheint in den Einstellungen und als
Checkbox beim Konto-Anlegen, sobald dort Name und E-Mail in `VERANTWORTLICHER` eingetragen sind
(die Angaben sind öffentlich, die Anschrift ist freiwillig). Ändert sich, was gespeichert oder übertragen wird, den Text mit anpassen.

## Tests

Die Datenlogik (XML-Import auch mit mehreren Rezepten und Duplikat-Erkennung, Migration beim Start, Abgleich der gemeinsamen Liste,
Backup-Import) liegt in `src/logik.mjs` und ist ohne Browser testbar:

```bash
npm test
```

Die Tests nutzen den eingebauten Test-Runner von Node (`node --test`), für den
XML-Import `jsdom` als DOMParser. Die Sync-Tests laufen gegen beide Sync-Server: den echten
Node-Server auf einem freien Port mit einer temporären Datendatei und den Cloudflare Worker
mit nachgebauten Durable Objects im Speicher. Die GitHub Action führt die Tests
bei jedem Push und Pull Request vor dem Build aus.
