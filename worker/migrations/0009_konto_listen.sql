-- Einkaufslisten auf allen Geräten eines Kontos. Nur eine neue Tabelle, VOR dem Worker-Deploy ausführen:
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote

-- Welche Listen gehören zu einem Konto? Die Einträge selbst liegen im Durable Object der Liste,
-- hier stehen nur ihr Name und Status, wie das Konto sie sieht.
-- liste_id ist der Schlüssel zur Liste und muss lesbar sein, damit ein neues Gerät sie öffnen kann.
-- geteilt = 0: eigene Liste, die sonst niemand kennt; sie wird gelöscht, wenn das Konto sie entfernt.
CREATE TABLE konto_listen (
  nutzer_id TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  liste_id  TEXT NOT NULL,
  name      TEXT NOT NULL,
  inaktiv   INTEGER NOT NULL DEFAULT 0,
  geteilt   INTEGER NOT NULL DEFAULT 1,
  erstellt  INTEGER NOT NULL,
  PRIMARY KEY (nutzer_id, liste_id)
);
CREATE INDEX konto_listen_liste ON konto_listen (liste_id);
