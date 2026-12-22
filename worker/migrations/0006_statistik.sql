-- Einkaufsstatistik je Konto. Nur eine neue Tabelle, VOR dem Worker-Deploy ausführen:
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote

-- Wie oft hat das Konto in einem Monat einen Eintrag aufgeschrieben und abgehakt? Die Zeilen
-- hängen am Konto, nicht an der Liste: Sie bleiben, wenn die Liste gelöscht wird oder abläuft.
-- quelle: "liste:<Hash der Listen-ID>" (zählt der Server) oder "geraet:<Kennung>" (eigene Listen,
-- schickt die App). Listen-IDs stehen hier nie im Klartext, sie sind der Schlüssel zur Liste.
-- stand: Version der Liste, damit eine verspätete Schreibung keine neuere überschreibt.
CREATE TABLE einkauf_statistik (
  nutzer_id TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  quelle    TEXT NOT NULL,
  monat     TEXT NOT NULL,
  artikel   TEXT NOT NULL,
  name      TEXT NOT NULL,
  auf       INTEGER NOT NULL,
  ab        INTEGER NOT NULL,
  zuletzt   INTEGER NOT NULL,
  stand     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (nutzer_id, quelle, monat, artikel)
);
