-- Rezepte per Link teilen. Nur eine neue Tabelle, VOR dem Worker-Deploy ausführen:
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote

-- Eine Momentaufnahme je geteiltem Rezept. Wer den Token kennt, darf sie lesen (ohne Konto).
-- Erneutes Teilen desselben Rezepts frischt die Zeile auf, der Link bleibt gleich.
CREATE TABLE geteilte_rezepte (
  token     TEXT PRIMARY KEY,
  nutzer_id TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  rezept_id TEXT NOT NULL,
  daten     TEXT NOT NULL,
  laeuft_ab INTEGER NOT NULL,
  UNIQUE (nutzer_id, rezept_id)
);
CREATE INDEX geteilte_rezepte_ablauf ON geteilte_rezepte (laeuft_ab);
