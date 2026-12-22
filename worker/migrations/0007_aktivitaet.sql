-- Kochstatistik und Level je Konto. Nur eine neue Tabelle, VOR dem Worker-Deploy ausführen:
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote

-- Gekochte Gerichte (je Rezept und Tag eine Zeile) und angelegte Rezepte. Die Zeilen hängen am
-- Konto, nicht am Rezept: Sie bleiben, wenn das Rezept gelöscht wird. Punkte und Ränge stehen
-- nicht hier, die berechnet die App (src/level.mjs).
-- weg = 1: „Heute gekocht“ zurückgenommen. zeit: Zeitpunkt der Änderung, die neuere gewinnt.
CREATE TABLE aktivitaet (
  nutzer_id TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  schluessel TEXT NOT NULL,
  art       TEXT NOT NULL,
  id        TEXT NOT NULL,
  tag       TEXT NOT NULL,
  name      TEXT NOT NULL,
  weg       INTEGER NOT NULL DEFAULT 0,
  zeit      INTEGER NOT NULL,
  PRIMARY KEY (nutzer_id, schluessel)
);
