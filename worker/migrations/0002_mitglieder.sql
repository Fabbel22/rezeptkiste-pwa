-- Mitglieder verwalten: Konten sperren, Einladungen auflisten und widerrufen.
-- Rückwärtskompatibel (nur neue Spalten). VOR dem Worker-Deploy ausführen:
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote

-- Gesperrte Konten können sich nicht anmelden; NULL = nicht gesperrt.
ALTER TABLE nutzer ADD COLUMN gesperrt_am INTEGER;

-- Öffentliche Kennung einer Einladung (zum Widerrufen); der Token selbst bleibt nur als Hash gespeichert.
ALTER TABLE einladungen ADD COLUMN id TEXT;
ALTER TABLE einladungen ADD COLUMN erstellt INTEGER;
UPDATE einladungen SET id = lower(hex(randomblob(16))) WHERE id IS NULL;
UPDATE einladungen SET erstellt = laeuft_ab - 7 * 24 * 3600 * 1000 WHERE erstellt IS NULL;
CREATE UNIQUE INDEX einladungen_id ON einladungen (id);
