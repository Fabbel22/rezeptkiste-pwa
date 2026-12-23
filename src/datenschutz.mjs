// Datenschutzerklärung der App, angezeigt in den Einstellungen und beim Anlegen eines Kontos.
//
// Solange in VERANTWORTLICHER Name oder E-Mail fehlt, zeigt die App weder die Erklärung noch die Checkbox
// beim Konto-Anlegen. Achtung: Die Angaben stehen öffentlich in der App und im Repository.
//
// Wer ändert, welche Daten die App oder der Worker speichert oder wohin sie gehen, passt den Text
// hier mit an und setzt STAND neu. Die Fristen prüft test/datenschutz.test.mjs.
// Links im Text: [Beschriftung](https://…).

export const VERANTWORTLICHER = {
  name: "Fabian Hallmann",
  // Bewusst leer: Die App ist nur für Familie und Freunde. Wird sie öffentlich, neu prüfen (auch Impressum).
  anschrift: "",
  email: "RezeptKiste@devtekk.com",
};
export const STAND = "2026-12-23";

export const datenschutzFertig = (v = VERANTWORTLICHER) => !!(v.name && v.email);

/** [{ titel, absaetze: [Text oder [Listenpunkt, …]] }] */
export function datenschutzText(v = VERANTWORTLICHER) {
  return [
    { titel: "Kurz gesagt", absaetze: [
      "Die Rezeptkiste ist eine private App für Familie und Freunde. Es gibt keine Werbung, kein Tracking und keine Analyse-Dienste. Ohne Konto bleiben deine Rezepte und Listen auf deinem Gerät. Mit Konto liegen die Daten, die du abgleichst oder teilst, auf einem Server bei Cloudflare.",
    ] },
    { titel: "Verantwortlich", absaetze: [
      `${[v.name, v.anschrift].filter(Boolean).join(", ")}, E-Mail: [${v.email}](mailto:${v.email})`,
    ] },
    { titel: "Aufruf der App", absaetze: [
      "Die App wird über GitHub Pages ausgeliefert (GitHub, Inc., USA, und GitHub B.V., Niederlande). Dabei verarbeitet GitHub technisch nötige Daten wie deine IP-Adresse und [speichert die IP-Adresse aus Sicherheitsgründen](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages). Wie lange, legt GitHub fest, siehe [Datenschutzerklärung von GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).",
      "Rechtsgrundlage ist unser berechtigtes Interesse, die App sicher und zuverlässig bereitzustellen (Art. 6 Abs. 1 Buchst. f DSGVO).",
    ] },
    { titel: "Daten auf deinem Gerät", absaetze: [
      "Rezepte, Einkaufslisten, Statistik, Einstellungen, deine Anmeldung und gegebenenfalls deine KI-Schlüssel speichert die App im Speicher deines Browsers, dazu eine Kopie der App, damit sie offline läuft. Das ist für die Funktionen nötig, die du nutzt (§ 25 Abs. 2 Nr. 2 TDDDG). Cookies setzt die App nicht. Die Daten bleiben, bis du sie in der App oder die Websitedaten im Browser löschst.",
    ] },
    { titel: "Konto", absaetze: [
      "Konten gibt es nur per Einladung. Gespeichert werden:",
      [
        "Benutzername und E-Mail-Adresse. Beides ist nötig, um ein Konto anzulegen. Die E-Mail-Adresse dient dazu, dich zu deinem Konto erreichen zu können, die App selbst verschickt keine E-Mails.",
        "ein Prüfwert deines Passworts; das Passwort selbst verlässt dein Gerät nicht",
        "falls du Passkeys nutzt: der öffentliche Schlüssel, ein Name und die letzte Nutzung",
        "deine Anmeldungen mit Gerätename (zum Beispiel „iPhone“), gültig bis 90 Tage nach der letzten Nutzung",
        "Einladungen: wer eingeladen hat, wer sie genutzt hat und wann; gültig sind sie 7 Tage",
      ],
      "Admins der App sehen Name, E-Mail-Adresse und Status der Konten, um sie zu verwalten.",
      "Schlägt eine Anmeldung fehl, speichert der Server die IP-Adresse und den eingegebenen Benutzernamen mit Uhrzeit, um das Erraten von Passwörtern zu bremsen. Einträge, die älter als 24 Stunden sind, werden beim nächsten Fehlversuch gelöscht.",
      "Rechtsgrundlage für das Konto und die Funktionen, die du damit nutzt, ist Art. 6 Abs. 1 Buchst. b DSGVO (Nutzungsverhältnis), für den Schutz vor Missbrauch Art. 6 Abs. 1 Buchst. f DSGVO (Sicherheit).",
    ] },
    { titel: "Was du mit Konto abgleichst und teilst", absaetze: [
      [
        "Rezepte samt Titelbild, Kategorien und Kochstatistik, wenn du den Abgleich eingeschaltet hast. Sie bleiben, bis du sie löschst oder dein Konto löschst.",
        "Eigene Einkaufslisten mit Name und Einträgen, wenn du den Abgleich eingeschaltet hast. Dazu gehören wie bei gemeinsamen Listen ein Verlauf und eine Statistik. Sie bleiben, bis du die Liste oder dein Konto löschst.",
        "Einkaufsstatistik: was du wie oft aufschreibst und abhakst, je Monat. Sie wird mit dem Konto abgeglichen, sobald du angemeldet bist, und bleibt bis zum Löschen des Kontos.",
        "Gemeinsame Einkaufslisten: Einträge, ein Verlauf und eine Statistik mit deinem Namen. Das sehen alle, die an der Liste teilnehmen. Der Verlauf umfasst höchstens 500 Änderungen aus 90 Tagen. Der Server merkt sich, welche Listen zu deinem Konto gehören. Ist eine Liste mit keinem Konto mehr verbunden, wird sie gelöscht, wenn sie danach 90 Tage lang niemand ändert.",
        "Rezepte, die du per Link teilst: Wer den Link hat, kann eine Kopie des Rezepts 30 Tage lang ohne Konto ansehen. Du kannst das Teilen jederzeit beenden.",
      ],
    ] },
    { titel: "Server bei Cloudflare", absaetze: [
      "Server und Datenbank betreibt Cloudflare, Inc. (USA) in unserem Auftrag. Die Konten-Datenbank liegt in der EU. Einkaufslisten und gestellte Timer liegen in einem Rechenzentrum nahe dem Ort, an dem sie angelegt wurden; auf die EU sind sie nicht festgelegt.",
      "Um deine Anfragen zu beantworten, verarbeitet Cloudflare deine IP-Adresse. Ein Protokoll der einzelnen Anfragen speichern wir nicht. Nur bei Fehlern entsteht eine technische Meldung, die Angaben zur Anfrage enthalten kann und nach höchstens 7 Tagen gelöscht wird; sie dient der Fehlersuche und Sicherheit (Art. 6 Abs. 1 Buchst. f DSGVO). Gelöschte Daten können noch bis zu 30 Tage in Sicherungen enthalten sein.",
    ] },
    { titel: "Mitteilungen für Kochtimer", absaetze: [
      "Nur wenn du sie einschaltest: Startest du einen Timer, gehen Rezepttitel, Schritt, Endzeit und die Push-Adresse deines Browsers an den Server. Zum Ablauf schickt er die Mitteilung verschlüsselt über den Push-Dienst deines Geräts (Apple, Google, Mozilla oder Microsoft) und löscht den Timer danach.",
      "Rechtsgrundlage ist Art. 6 Abs. 1 Buchst. b DSGVO. Du kannst die Mitteilungen in den Einstellungen jederzeit ausschalten.",
    ] },
    { titel: "Kategorien von Open Food Facts", absaetze: [
      "Kennt die App einen Eintrag deiner Einkaufsliste nicht, fragt sie bei [Open Food Facts](https://world.openfoodfacts.org) (Frankreich) nach der Kategorie. Übertragen werden der Name des Eintrags und, technisch bedingt, deine IP-Adresse, aber nicht dein Name oder dein Konto. Schreib deshalb nichts Persönliches als Eintrag auf.",
      "Rechtsgrundlage ist unser berechtigtes Interesse, Listen sinnvoll zu sortieren (Art. 6 Abs. 1 Buchst. f DSGVO). Open Food Facts speichert IP-Adressen nach eigenen Angaben bis zu 3 Jahre, siehe [Datenschutz bei Open Food Facts](https://world.openfoodfacts.org/privacy).",
    ] },
    { titel: "KI-Funktionen", absaetze: [
      "Nur wenn du einen eigenen API-Schlüssel hinterlegst und eine KI-Funktion nutzt, schickt die App das Rezept oder die PDF-Datei direkt von deinem Gerät an den Anbieter, den du gewählt hast: [Anthropic](https://www.anthropic.com/legal/privacy) oder [OpenAI](https://openai.com/policies/privacy-policy/) (beide USA). Es gilt dein eigener Vertrag mit dem Anbieter. Der Schlüssel bleibt auf deinem Gerät und geht nur an diesen Anbieter. Abschalten kannst du die KI in den Einstellungen.",
    ] },
    { titel: "Übermittlung in die USA", absaetze: [
      "Cloudflare und GitHub sind nach dem EU-US Data Privacy Framework zertifiziert, für das ein Angemessenheitsbeschluss der EU-Kommission besteht (Art. 45 DSGVO). Ergänzend sehen beide Standardvertragsklauseln vor, siehe [Cloudflare](https://www.cloudflare.com/cloudflare-customer-dpa/) und [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).",
    ] },
    { titel: "Konto löschen", absaetze: [
      "Unter „Konto“ kannst du dein Konto jederzeit selbst löschen. Dann werden Name, E-Mail-Adresse, Zugangsdaten, abgeglichene Rezepte, eigene Einkaufslisten, Statistiken und geteilte Links gelöscht. Zurück bleibt eine Zeile ohne Namen mit einer zufälligen Kennung und den Zeitpunkten.",
      "In gemeinsamen Einkaufslisten bleiben deine Einträge stehen, im Verlauf und in der Statistik steht statt deines Namens „Gelöschter Nutzer“. Dafür merkt sich der Server, in welchen Listen dein Name vorkommt. Daten auf deinem Gerät löschst du dort selbst.",
    ] },
    { titel: "Deine Rechte", absaetze: [
      "Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit (Art. 15 bis 20 DSGVO). Schreib dafür an die oben genannte E-Mail-Adresse. Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel an deinem Wohnort (Art. 77 DSGVO).",
      "Widerspruchsrecht: Soweit die Verarbeitung auf einem berechtigten Interesse beruht, kannst du ihr aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO).",
      "Automatisierte Entscheidungen oder Profiling im Sinne von Art. 22 DSGVO gibt es nicht.",
    ] },
  ];
}
