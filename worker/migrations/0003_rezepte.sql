-- Rezept-Abgleich über das Konto. Nur neue Tabellen, VOR dem Worker-Deploy ausführen:
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote

-- Eine Zeile je Rezept. kiste_id ist heute die Konto-ID (persönliche Kiste); geteilte Kisten
-- können später eigene IDs bekommen. version steigt je Kiste mit jeder Änderung und dient
-- zugleich als Lesezeichen für den Abgleich. Gelöschte Rezepte bleiben ohne Inhalt stehen
-- (daten = NULL), damit auch andere Geräte vom Löschen erfahren.
CREATE TABLE rezepte (
  kiste_id  TEXT NOT NULL,
  id        TEXT NOT NULL,
  daten     TEXT,
  version   INTEGER NOT NULL,
  geaendert INTEGER NOT NULL,
  PRIMARY KEY (kiste_id, id)
);
CREATE INDEX rezepte_version ON rezepte (kiste_id, version);

CREATE TABLE kategorien (
  kiste_id TEXT PRIMARY KEY,
  daten    TEXT NOT NULL                       -- JSON-Array von Namen
);
