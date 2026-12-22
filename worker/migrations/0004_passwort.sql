-- Anmelden mit Benutzername und Passwort. Nur neue Spalten/Tabellen, VOR dem Worker-Deploy ausführen:
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote

-- benutzername ist die normalisierte Form (klein geschrieben) und bleibt NULL, bis ein Konto ein
-- Passwort hat. Das Passwort selbst kommt nie an: der Browser leitet daraus einen Schlüssel ab
-- (PBKDF2), gespeichert wird nur SHA-256(salz, Schlüssel).
ALTER TABLE nutzer ADD COLUMN benutzername TEXT;
ALTER TABLE nutzer ADD COLUMN passwort_hash TEXT;
ALTER TABLE nutzer ADD COLUMN passwort_salz TEXT;
CREATE UNIQUE INDEX nutzer_benutzername ON nutzer (benutzername);

-- Einmal-Links zum Neusetzen eines vergessenen Passworts, von einem Admin erzeugt
CREATE TABLE passwort_links (
  token_hash TEXT PRIMARY KEY,
  nutzer_id  TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  laeuft_ab  INTEGER NOT NULL
);
