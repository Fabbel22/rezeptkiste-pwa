-- Namen gelöschter Konten aus gemeinsamen Listen entfernen. Nur eine neue Tabelle, VOR dem Worker-Deploy ausführen:
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote

-- In welchen gemeinsamen Listen steht der Name eines Kontos (Verlauf, Statistik)? Trägt das
-- Durable Object der Liste selbst ein. objekt_id ist dessen interne Kennung: Damit findet der
-- Worker die Liste, die Listen-ID (der Schlüssel zur Liste) lässt sich daraus nicht ableiten.
CREATE TABLE listen_konten (
  nutzer_id TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  objekt_id TEXT NOT NULL,
  PRIMARY KEY (nutzer_id, objekt_id)
);
CREATE INDEX listen_konten_objekt ON listen_konten (objekt_id);
