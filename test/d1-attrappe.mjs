// Hilfen für Tests: D1-Ersatz über node:sqlite und die Migration der Konten-Datenbank.
import { readFile } from "node:fs/promises";

export const ladeMigration = () => readFile(new URL("../worker/migrations/0001_konten.sql", import.meta.url), "utf8");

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
