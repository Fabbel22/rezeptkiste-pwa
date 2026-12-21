-- Nutzerkonten der Rezeptkiste (Entwurf). Ausführen mit
--   npx wrangler d1 migrations apply rezeptkiste-konten --remote
-- Zeitangaben sind Millisekunden seit 1970 (Date.now()).
-- Tokens und Codes stehen hier nie im Klartext, nur als SHA-256-Hash (hex).

CREATE TABLE nutzer (
  id           TEXT PRIMARY KEY,
  anzeigename  TEXT NOT NULL,
  email        TEXT,
  rolle        TEXT NOT NULL DEFAULT 'nutzer' CHECK (rolle IN ('admin', 'nutzer')),
  erstellt     INTEGER NOT NULL,
  geloescht_am INTEGER
);

CREATE TABLE passkeys (
  credential_id   TEXT PRIMARY KEY,            -- base64url, wie vom Browser geliefert
  nutzer_id       TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  public_key      TEXT NOT NULL,               -- COSE-Schlüssel, base64url
  zaehler         INTEGER NOT NULL DEFAULT 0,
  transports      TEXT,                        -- JSON-Array, z. B. ["internal","hybrid"]
  name            TEXT,
  erstellt        INTEGER NOT NULL,
  zuletzt_genutzt INTEGER
);
CREATE INDEX passkeys_nutzer ON passkeys (nutzer_id);

CREATE TABLE wiederherstellung (
  nutzer_id  TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL UNIQUE,             -- global eindeutig, darüber wird das Konto gefunden
  benutzt_am INTEGER
);
CREATE INDEX wiederherstellung_nutzer ON wiederherstellung (nutzer_id);

CREATE TABLE sitzungen (
  token_hash TEXT PRIMARY KEY,
  id         TEXT NOT NULL UNIQUE,             -- öffentliche Kennung, z. B. zum Abmelden eines anderen Geräts
  nutzer_id  TEXT NOT NULL REFERENCES nutzer(id) ON DELETE CASCADE,
  geraet     TEXT,
  erstellt   INTEGER NOT NULL,
  laeuft_ab  INTEGER NOT NULL
);
CREATE INDEX sitzungen_nutzer ON sitzungen (nutzer_id);

CREATE TABLE einladungen (
  token_hash  TEXT PRIMARY KEY,
  erstellt_von TEXT,                           -- NULL: per ADMIN_TOKEN erzeugt
  rolle       TEXT NOT NULL DEFAULT 'nutzer' CHECK (rolle IN ('admin', 'nutzer')),
  laeuft_ab   INTEGER NOT NULL,
  benutzt_von TEXT,
  benutzt_am  INTEGER
);

CREATE TABLE challenges (
  id        TEXT PRIMARY KEY,
  nutzer_id TEXT,                              -- NULL bei der Anmeldung (Nutzer noch unbekannt)
  challenge TEXT NOT NULL,
  zweck     TEXT NOT NULL CHECK (zweck IN ('registrieren', 'anmelden')),
  laeuft_ab INTEGER NOT NULL
);

-- Fehlgeschlagene Anmelde- und Registrierungsversuche, für eine einfache Drosselung
CREATE TABLE anmeldeversuche (
  schluessel TEXT NOT NULL,                    -- z. B. "ip:203.0.113.5"
  zeit       INTEGER NOT NULL
);
CREATE INDEX anmeldeversuche_schluessel ON anmeldeversuche (schluessel, zeit);
