// Hilfen für Tests: D1-Ersatz über node:sqlite und die Migration der Konten-Datenbank.
import { readFile, readdir } from "node:fs/promises";

const MIGRATIONEN = new URL("../worker/migrations/", import.meta.url);
/** Alle Migrationen der Konten-Datenbank in Reihenfolge (wie `wrangler d1 migrations apply`). */
export const ladeMigration = async () => {
  const dateien = (await readdir(MIGRATIONEN)).filter((d) => d.endsWith(".sql")).sort();
  return (await Promise.all(dateien.map((d) => readFile(new URL(d, MIGRATIONEN), "utf8")))).join("\n");
};
/** Einzelne Migration, z. B. für den Test „0002 auf bestehender Datenbank“. */
export const ladeMigrationsDatei = (name) => readFile(new URL(name, MIGRATIONEN), "utf8");

/** Minimaler D1-Ersatz: prepare().bind().first()/all()/run() und batch() (als Transaktion). */
export function d1(sqlite) {
  const umwandeln = (zeile) => (zeile ? { ...zeile } : null);
  class Stmt {
    constructor(sql, werte = []) { this.sql = sql; this.werte = werte; }
    bind(...werte) { return new Stmt(this.sql, werte); }
    async first(spalte) {
      const z = umwandeln(sqlite.prepare(this.sql).get(...this.werte));
      return spalte && z ? z[spalte] : z;
    }
    async all() { return { success: true, results: sqlite.prepare(this.sql).all(...this.werte).map(umwandeln), meta: {} }; }
    async run() {
      const r = sqlite.prepare(this.sql).run(...this.werte);
      return { success: true, meta: { changes: Number(r.changes) } };
    }
  }
  return {
    prepare: (sql) => new Stmt(sql),
    async batch(stmts) {
      sqlite.exec("BEGIN");
      try {
        const ergebnisse = [];
        for (const s of stmts) ergebnisse.push(await s.all());
        sqlite.exec("COMMIT");
        return ergebnisse;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
}

/**
 * Konten-Datenbank mit einem angemeldeten Konto, z. B. für die Listen-Endpunkte, die seit
 * „Sync nur mit Anmeldung“ eine Sitzung verlangen. Liefert { DB, sqlite, sitzung, nutzer, konto }.
 */
export async function kontoUmgebung(anzeigename = "Anna") {
  const { DatabaseSync } = await import("node:sqlite");
  const { bearbeiteKonto } = await import("../worker/konto.mjs");
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await ladeMigration());
  const env = { DB: d1(sqlite), ADMIN_TOKEN: "admin-test" };
  const konto = async (methode, p, { token, body } = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const res = await bearbeiteKonto(new Request("https://sync.test/api/konto" + p, {
      method: methode, headers, body: body ? JSON.stringify(body) : undefined,
    }), env);
    return res.json();
  };
  const neuesKonto = async (name) => {
    const { einladung } = await konto("POST", "/einladungen", { token: env.ADMIN_TOKEN, body: {} });
    return konto("POST", "/registrieren", { body: { einladung, benutzername: name, email: "a@example.org", schluessel: "k".repeat(43) } });
  };
  const erstes = await neuesKonto(anzeigename);
  return { DB: env.DB, ADMIN_TOKEN: env.ADMIN_TOKEN, sqlite, sitzung: erstes.sitzung, nutzer: erstes.nutzer, konto, neuesKonto };
}

/** Was der Browser aus dem Passwort ableitet – für den Server nur 43 Zeichen base64url. */
export const testSchluessel = (zeichen = "k") => zeichen.repeat(43);

/** Ein Code wie aus der Zeit vor Benutzername und Passwort, z. B. "7Q2MX-…". */
export function testCode() {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  return Array.from(crypto.getRandomValues(new Uint8Array(25)), (b) => alphabet[b & 31]).join("").match(/.{5}/g).join("-");
}

/** Macht aus einem Konto eines von früher: ohne Passwort, dafür mit 10 Wiederherstellungscodes. */
export async function alteCodes(sqlite, nutzerId) {
  const { normalisiereCode, sha256 } = await import("../worker/konto.mjs");
  sqlite.prepare("UPDATE nutzer SET benutzername = NULL, passwort_hash = NULL, passwort_salz = NULL WHERE id = ?").run(nutzerId);
  const codes = Array.from({ length: 10 }, testCode);
  for (const c of codes) {
    sqlite.prepare("INSERT INTO wiederherstellung (nutzer_id, code_hash) VALUES (?, ?)").run(nutzerId, await sha256("code:" + normalisiereCode(c)));
  }
  return codes;
}
