// Nutzerkonten im Cloudflare Worker (Entwurf): Einladungen, Registrierung, Sitzungen,
// Wiederherstellungscodes, Passkeys, Drosselung und CORS. D1 wird durch node:sqlite ersetzt.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { bearbeiteAnfrage } from "../worker/app.mjs";
import {
  bearbeiteKonto, normalisiereCode, neuerCode, CHALLENGE_MS, EINLADUNG_MS, SITZUNG_MS, DROSSEL_MAX,
} from "../worker/konto.mjs";

const MIGRATION = await readFile(new URL("../worker/migrations/0001_konten.sql", import.meta.url), "utf8");

/** Minimaler D1-Ersatz: prepare().bind().first()/all()/run() und batch() (als Transaktion). */
function d1(sqlite) {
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

const ADMIN_TOKEN = "geheimes-admin-token-fuer-tests";
const APP = "https://fabbel22.github.io";

let sqlite, env, uhr, webauthn;

beforeEach(() => {
  sqlite = new DatabaseSync(":memory:");
  sqlite.exec(MIGRATION);
  env = { DB: d1(sqlite), ADMIN_TOKEN };
  uhr = 1_800_000_000_000;
  webauthn = undefined;
});

/** Ruft den Konten-Teil direkt auf, mit steuerbarer Uhr und optional gemocktem WebAuthn. */
async function api(methode, pfad, { token, body, ip = "203.0.113.1", origin = APP, ueberApp = false } = {}) {
  const headers = { "CF-Connecting-IP": ip };
  if (origin) headers.Origin = origin;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const request = new Request("https://sync.test/api/konto" + pfad, {
    method: methode, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = ueberApp
    ? await bearbeiteAnfrage(request, env)
    : await bearbeiteKonto(request, env, { jetzt: () => uhr, webauthn });
  const text = await res.text();
  return { status: res.status, headers: res.headers, daten: text ? JSON.parse(text) : null };
}

async function einladung(rolle = "nutzer", token = ADMIN_TOKEN) {
  const r = await api("POST", "/einladungen", { token, body: { rolle } });
  assert.equal(r.status, 200, JSON.stringify(r.daten));
  return r.daten.einladung;
}

async function registriere(anzeigename = "Anna", rolle = "nutzer") {
  const r = await api("POST", "/registrieren", { body: { einladung: await einladung(rolle), anzeigename, geraet: "Handy" } });
  assert.equal(r.status, 200, JSON.stringify(r.daten));
  return r.daten;
}

/* ---------- Ohne Datenbank, CORS, Weiterleitung ---------- */

test("ohne DB-Binding antworten die Konten-Endpunkte mit 503, Listen laufen weiter", async () => {
  env = {};
  const r = await api("GET", "", { ueberApp: true });
  assert.equal(r.status, 503);
  assert.equal(r.daten.fehler, "Konten nicht eingerichtet");
  // Listen-Pfad bleibt unverändert (hier ohne LISTEN-Binding nur der Pfad-Check)
  const liste = await bearbeiteAnfrage(new Request("https://sync.test/api/listen/a.b"), {});
  assert.equal(liste.status, 404);
  const pre = await bearbeiteAnfrage(new Request("https://sync.test/api/listen", { method: "OPTIONS" }), {});
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), "*");
});

test("CORS: nur die App und localhost, Authorization erlaubt", async () => {
  for (const [origin, erlaubt] of [
    [APP, true], ["http://localhost:5173", true], ["http://127.0.0.1:8080", true],
    ["https://boese.example", false], ["http://localhost.boese.example", false], [null, false],
  ]) {
    const r = await api("OPTIONS", "", { origin, ueberApp: true });
    assert.equal(r.status, 204);
    assert.equal(r.headers.get("Access-Control-Allow-Origin"), erlaubt ? origin : null, String(origin));
    assert.match(r.headers.get("Access-Control-Allow-Headers"), /Authorization/);
    assert.match(r.headers.get("Access-Control-Allow-Methods"), /DELETE/);
  }
  env.APP_ORIGIN = "https://rezepte.example";
  const r = await api("GET", "", { origin: "https://rezepte.example" });
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), "https://rezepte.example");
  assert.equal((await api("GET", "", { origin: APP })).headers.get("Access-Control-Allow-Origin"), null);
});

test("Weiterleitung aus app.mjs und unbekannte Pfade", async () => {
  assert.equal((await api("GET", "", { ueberApp: true })).status, 401);
  assert.equal((await api("GET", "/gibtsnicht")).status, 404);
  assert.equal((await api("POST", "/registrieren", { body: [1, 2] })).status, 400);
});

/* ---------- Einladungen ---------- */

test("Einladung: ohne oder mit falschem Admin-Token abgelehnt, mit Admin-Token erlaubt", async () => {
  assert.equal((await api("POST", "/einladungen", { body: {} })).status, 401);
  assert.equal((await api("POST", "/einladungen", { token: "falsch", body: {} })).status, 401);
  const r = await api("POST", "/einladungen", { token: ADMIN_TOKEN, body: { rolle: "admin" } });
  assert.equal(r.status, 200);
  assert.equal(r.daten.rolle, "admin");
  assert.equal(r.daten.laeuftAb, uhr + EINLADUNG_MS);
  assert.ok(r.daten.einladung.length >= 43); // 256 Bit base64url
  // Gespeichert wird nur der Hash
  const zeile = sqlite.prepare("SELECT * FROM einladungen").get();
  assert.notEqual(zeile.token_hash, r.daten.einladung);
  assert.match(zeile.token_hash, /^[0-9a-f]{64}$/);
});

test("Einladung: ohne gesetztes ADMIN_TOKEN geht es nur als angemeldeter Admin", async () => {
  const admin = await registriere("Admin", "admin");
  delete env.ADMIN_TOKEN;
  assert.equal((await api("POST", "/einladungen", { token: ADMIN_TOKEN, body: {} })).status, 401);
  const r = await api("POST", "/einladungen", { token: admin.sitzung, body: {} });
  assert.equal(r.status, 200);
  assert.equal(r.daten.rolle, "nutzer");
  assert.equal(sqlite.prepare("SELECT erstellt_von FROM einladungen WHERE erstellt_von IS NOT NULL").get().erstellt_von, admin.nutzer.id);
});

test("Einladung: normale Nutzer dürfen nicht einladen", async () => {
  const nutzer = await registriere();
  assert.equal((await api("POST", "/einladungen", { token: nutzer.sitzung, body: {} })).status, 403);
});

/* ---------- Registrierung ---------- */

test("Registrieren verbraucht die Einladung und liefert Sitzung und 10 Codes", async () => {
  const e = await einladung();
  const r = await api("POST", "/registrieren", { body: { einladung: e, anzeigename: "  Ben  " } });
  assert.equal(r.status, 200);
  assert.equal(r.daten.nutzer.anzeigename, "Ben");
  assert.equal(r.daten.nutzer.rolle, "nutzer");
  assert.equal(r.daten.wiederherstellungscodes.length, 10);
  assert.equal(new Set(r.daten.wiederherstellungscodes).size, 10);
  assert.equal(r.daten.laeuftAb, uhr + SITZUNG_MS);

  const nochmal = await api("POST", "/registrieren", { body: { einladung: e, anzeigename: "Carla" } });
  assert.equal(nochmal.status, 400);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM nutzer").get().n, 1);
  // Codes und Sitzung nur als Hash gespeichert
  const hashes = sqlite.prepare("SELECT code_hash FROM wiederherstellung").all().map((z) => z.code_hash);
  for (const c of r.daten.wiederherstellungscodes) assert.ok(!hashes.includes(c));
  assert.notEqual(sqlite.prepare("SELECT token_hash FROM sitzungen").get().token_hash, r.daten.sitzung);
});

test("Registrieren: abgelaufene, unbekannte Einladung oder fehlender Name abgelehnt", async () => {
  const e = await einladung();
  assert.equal((await api("POST", "/registrieren", { body: { einladung: e, anzeigename: " " } })).status, 400);
  assert.equal((await api("POST", "/registrieren", { body: { einladung: "gibtsnicht", anzeigename: "X" } })).status, 400);
  uhr += EINLADUNG_MS + 1;
  assert.equal((await api("POST", "/registrieren", { body: { einladung: e, anzeigename: "X" } })).status, 400);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM nutzer").get().n, 0);
});

test("Admin-Einladung erzeugt ein Admin-Konto", async () => {
  const admin = await registriere("Fabian", "admin");
  const r = await api("GET", "", { token: admin.sitzung });
  assert.equal(r.daten.nutzer.rolle, "admin");
});

/* ---------- Sitzungen ---------- */

test("Sitzung: gültig, rollierend verlängert, abgelaufen", async () => {
  const k = await registriere();
  const r = await api("GET", "", { token: k.sitzung });
  assert.equal(r.status, 200);
  assert.equal(r.daten.nutzer.anzeigename, "Anna");
  assert.equal(r.daten.sitzungen.length, 1);
  assert.equal(r.daten.sitzungen[0].aktuell, true);
  assert.equal(r.daten.sitzungen[0].geraet, "Handy");
  assert.equal(r.daten.wiederherstellungscodesUebrig, 10);
  assert.equal(r.headers.get("Cache-Control"), "no-store");

  // nach 60 Tagen benutzt → wieder 90 Tage ab dann
  uhr += 60 * 24 * 3600 * 1000;
  assert.equal((await api("GET", "", { token: k.sitzung })).status, 200);
  assert.equal(sqlite.prepare("SELECT laeuft_ab FROM sitzungen").get().laeuft_ab, uhr + SITZUNG_MS);

  uhr += SITZUNG_MS;
  assert.equal((await api("GET", "", { token: k.sitzung })).status, 401);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM sitzungen").get().n, 0);
});

test("Sitzung: Abmelden macht das Token ungültig, falsches Token wird abgelehnt", async () => {
  const k = await registriere();
  assert.equal((await api("GET", "", { token: "quatsch" })).status, 401);
  assert.equal((await api("POST", "/abmelden", { token: k.sitzung })).status, 200);
  assert.equal((await api("GET", "", { token: k.sitzung })).status, 401);
  assert.equal((await api("POST", "/abmelden", { token: k.sitzung })).status, 401);
});

test("Sitzung eines anderen Geräts beenden; fremde Sitzung nicht löschbar", async () => {
  const anna = await registriere("Anna");
  const ben = await registriere("Ben");
  const zweite = await api("POST", "/anmelden/code", { body: { code: anna.wiederherstellungscodes[0], geraet: "Laptop" } });
  const annaKonto = await api("GET", "", { token: anna.sitzung });
  const laptop = annaKonto.daten.sitzungen.find((s) => s.geraet === "Laptop");
  assert.ok(laptop && !laptop.aktuell);

  // Ben kennt die ID, darf sie aber nicht löschen
  assert.equal((await api("DELETE", `/sitzungen/${laptop.id}`, { token: ben.sitzung })).status, 404);
  assert.equal((await api("GET", "", { token: zweite.daten.sitzung })).status, 200);

  assert.equal((await api("DELETE", `/sitzungen/${laptop.id}`, { token: anna.sitzung })).status, 200);
  assert.equal((await api("GET", "", { token: zweite.daten.sitzung })).status, 401);
  assert.equal((await api("GET", "", { token: anna.sitzung })).status, 200);
});

/* ---------- Wiederherstellungscodes ---------- */

test("Code-Format: 125 Bit, Fünfergruppen, tolerant beim Eintippen", () => {
  const c = neuerCode();
  assert.match(c, /^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){4}$/);
  assert.equal(normalisiereCode(c.toLowerCase().replace(/-/g, " ")), c.replace(/-/g, ""));
  assert.equal(normalisiereCode("OIL"), "011");
});

test("Anmelden per Wiederherstellungscode: findet das Konto, Code nur einmal gültig", async () => {
  await registriere("Ben");
  const anna = await registriere("Anna");
  const code = anna.wiederherstellungscodes[3];
  const r = await api("POST", "/anmelden/code", { body: { code: code.toLowerCase() } });
  assert.equal(r.status, 200);
  assert.equal(r.daten.wiederherstellungscodesUebrig, 9);
  const konto = await api("GET", "", { token: r.daten.sitzung });
  assert.equal(konto.daten.nutzer.anzeigename, "Anna");

  assert.equal((await api("POST", "/anmelden/code", { body: { code } })).status, 401);
  assert.equal((await api("POST", "/anmelden/code", { body: { code: "falsch" } })).status, 401);
});

test("Drosselung: nach zu vielen Fehlversuchen 429, andere IP nicht betroffen, Fenster läuft ab", async () => {
  const anna = await registriere();
  for (let i = 0; i < DROSSEL_MAX; i++) {
    assert.equal((await api("POST", "/anmelden/code", { body: { code: neuerCode() } })).status, 401);
  }
  // auch ein richtiger Code wird jetzt abgewiesen
  assert.equal((await api("POST", "/anmelden/code", { body: { code: anna.wiederherstellungscodes[0] } })).status, 429);
  assert.equal((await api("POST", "/registrieren", { body: { einladung: "x", anzeigename: "X" } })).status, 429);
  assert.equal((await api("POST", "/anmelden/code", { ip: "198.51.100.7", body: { code: anna.wiederherstellungscodes[0] } })).status, 200);
  uhr += 16 * 60 * 1000;
  assert.equal((await api("POST", "/anmelden/code", { body: { code: anna.wiederherstellungscodes[1] } })).status, 200);
});

test("Drosselung schützt auch das Admin-Token", async () => {
  for (let i = 0; i < DROSSEL_MAX; i++) {
    assert.equal((await api("POST", "/einladungen", { token: "rate-" + i, body: {} })).status, 401);
  }
  assert.equal((await api("POST", "/einladungen", { token: ADMIN_TOKEN, body: {} })).status, 429);
});

/* ---------- Konto löschen ---------- */

test("Konto löschen: Sitzungen, Codes und Passkeys weg, Anmeldung nicht mehr möglich", async () => {
  const anna = await registriere();
  sqlite.prepare("INSERT INTO passkeys (credential_id, nutzer_id, public_key, erstellt) VALUES ('cred', ?, 'pk', 1)").run(anna.nutzer.id);
  assert.equal((await api("DELETE", "", { token: anna.sitzung })).status, 200);
  assert.equal((await api("GET", "", { token: anna.sitzung })).status, 401);
  assert.equal((await api("POST", "/anmelden/code", { body: { code: anna.wiederherstellungscodes[0] } })).status, 401);
  const zeile = sqlite.prepare("SELECT * FROM nutzer WHERE id = ?").get(anna.nutzer.id);
  assert.equal(zeile.anzeigename, "");
  assert.equal(zeile.geloescht_am, uhr);
  for (const t of ["passkeys", "wiederherstellung", "sitzungen"]) {
    assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
  }
});

/* ---------- Passkeys ---------- */

describe("Passkeys", () => {
  test("Registrierungs-Optionen (echte Bibliothek): Challenge gespeichert, läuft nach 5 Minuten ab", async () => {
    const anna = await registriere();
    const r = await api("POST", "/passkeys/optionen", { token: anna.sitzung });
    assert.equal(r.status, 200, JSON.stringify(r.daten));
    assert.equal(r.daten.optionen.rp.id, "fabbel22.github.io");
    assert.equal(r.daten.optionen.authenticatorSelection.residentKey, "required");
    const gespeichert = sqlite.prepare("SELECT * FROM challenges WHERE id = ?").get(r.daten.challengeId);
    assert.equal(gespeichert.challenge, r.daten.optionen.challenge);
    assert.equal(gespeichert.zweck, "registrieren");
    assert.equal(gespeichert.nutzer_id, anna.nutzer.id);
    assert.equal(gespeichert.laeuft_ab, uhr + CHALLENGE_MS);

    assert.equal((await api("POST", "/passkeys/optionen")).status, 401);

    // abgelaufen: Registrierung wird abgelehnt, bevor die Bibliothek gefragt wird
    uhr += CHALLENGE_MS + 1;
    const spaet = await api("POST", "/passkeys/registrieren", { token: anna.sitzung, body: { challengeId: r.daten.challengeId, antwort: {} } });
    assert.equal(spaet.status, 400);
    assert.match(spaet.daten.fehler, /Challenge/);
  });

  test("Anmelde-Optionen (echte Bibliothek): ohne Konto abrufbar, RP_ID aus env", async () => {
    env.RP_ID = "rezepte.example";
    const r = await api("POST", "/anmelden/passkey/optionen");
    assert.equal(r.status, 200);
    assert.equal(r.daten.optionen.rpId, "rezepte.example");
    const gespeichert = sqlite.prepare("SELECT * FROM challenges").get();
    assert.equal(gespeichert.nutzer_id, null);
    assert.equal(gespeichert.zweck, "anmelden");
    assert.equal(gespeichert.challenge, r.daten.optionen.challenge);
  });

  /** Gemockte Bibliothek: Optionen wie echt, Verifikation steuerbar und protokolliert. */
  function mock({ zaehler = 0, verified = true } = {}) {
    const aufrufe = [];
    return {
      aufrufe,
      generateRegistrationOptions: async (o) => ({ challenge: "reg-" + aufrufe.push(["genReg", o]), rp: { id: o.rpID } }),
      generateAuthenticationOptions: async (o) => ({ challenge: "auth-" + aufrufe.push(["genAuth", o]), rpId: o.rpID }),
      verifyRegistrationResponse: async (o) => {
        aufrufe.push(["verReg", o]);
        if (o.response.kaputt) throw new Error("kaputt");
        return { verified, registrationInfo: { credential: { id: o.response.id, publicKey: new Uint8Array([1, 2, 3]), counter: 0, transports: ["internal"] } } };
      },
      verifyAuthenticationResponse: async (o) => {
        aufrufe.push(["verAuth", o]);
        return { verified, authenticationInfo: { newCounter: typeof zaehler === "function" ? zaehler() : zaehler } };
      },
    };
  }

  async function passkeyAnlegen(sitzung, id = "cred-1") {
    const o = await api("POST", "/passkeys/optionen", { token: sitzung });
    const r = await api("POST", "/passkeys/registrieren", { token: sitzung, body: { challengeId: o.daten.challengeId, antwort: { id }, name: "iPhone" } });
    assert.equal(r.status, 200, JSON.stringify(r.daten));
    return o;
  }

  test("Passkey registrieren: prüft gegen gespeicherte Challenge, Origin und RP-ID", async () => {
    webauthn = mock();
    const anna = await registriere();
    const o = await passkeyAnlegen(anna.sitzung);
    const [, opts] = webauthn.aufrufe.find(([n]) => n === "verReg");
    assert.equal(opts.expectedChallenge, o.daten.optionen.challenge);
    assert.deepEqual(opts.expectedOrigin, [APP]);
    assert.equal(opts.expectedRPID, "fabbel22.github.io");

    const p = sqlite.prepare("SELECT * FROM passkeys").get();
    assert.equal(p.nutzer_id, anna.nutzer.id);
    assert.equal(p.public_key, "AQID");
    assert.equal(p.transports, '["internal"]');
    const konto = await api("GET", "", { token: anna.sitzung });
    assert.deepEqual(konto.daten.passkeys.map((k) => [k.id, k.name]), [["cred-1", "iPhone"]]);

    // Challenge ist verbraucht
    const nochmal = await api("POST", "/passkeys/registrieren", { token: anna.sitzung, body: { challengeId: o.daten.challengeId, antwort: { id: "cred-2" } } });
    assert.equal(nochmal.status, 400);
    // beim nächsten Mal wird der vorhandene Passkey ausgeschlossen
    await api("POST", "/passkeys/optionen", { token: anna.sitzung });
    const genReg = webauthn.aufrufe.filter(([n]) => n === "genReg").at(-1)[1];
    assert.deepEqual(genReg.excludeCredentials, [{ id: "cred-1", transports: ["internal"] }]);
  });

  test("Passkey registrieren: Challenge eines anderen Nutzers oder fehlgeschlagene Prüfung abgelehnt", async () => {
    webauthn = mock();
    const anna = await registriere("Anna");
    const ben = await registriere("Ben");
    const o = await api("POST", "/passkeys/optionen", { token: anna.sitzung });
    assert.equal((await api("POST", "/passkeys/registrieren", { token: ben.sitzung, body: { challengeId: o.daten.challengeId, antwort: { id: "x" } } })).status, 400);
    const o2 = await api("POST", "/passkeys/optionen", { token: anna.sitzung });
    assert.equal((await api("POST", "/passkeys/registrieren", { token: anna.sitzung, body: { challengeId: o2.daten.challengeId, antwort: { id: "x", kaputt: true } } })).status, 400);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM passkeys").get().n, 0);
  });

  test("Anmelden per Passkey: Sitzung, Zähler wird gespeichert, Challenge nur einmal", async () => {
    let zaehler = 5;
    webauthn = mock({ zaehler: () => zaehler });
    const anna = await registriere();
    await passkeyAnlegen(anna.sitzung);

    const o = await api("POST", "/anmelden/passkey/optionen");
    const r = await api("POST", "/anmelden/passkey", { body: { challengeId: o.daten.challengeId, antwort: { id: "cred-1" }, geraet: "Tablet" } });
    assert.equal(r.status, 200, JSON.stringify(r.daten));
    const konto = await api("GET", "", { token: r.daten.sitzung });
    assert.equal(konto.daten.nutzer.id, anna.nutzer.id);
    const p = sqlite.prepare("SELECT zaehler, zuletzt_genutzt FROM passkeys").get();
    assert.deepEqual({ ...p }, { zaehler: 5, zuletzt_genutzt: uhr });
    const verAuth = webauthn.aufrufe.find(([n]) => n === "verAuth")[1];
    assert.equal(verAuth.expectedChallenge, o.daten.optionen.challenge);
    assert.deepEqual([...verAuth.credential.publicKey], [1, 2, 3]);
    assert.equal(verAuth.credential.counter, 0);

    // dieselbe Challenge nochmal: abgelehnt
    assert.equal((await api("POST", "/anmelden/passkey", { body: { challengeId: o.daten.challengeId, antwort: { id: "cred-1" } } })).status, 400);

    // Zähler geht nicht weiter → abgelehnt (möglicher Klon)
    const o2 = await api("POST", "/anmelden/passkey/optionen");
    assert.equal((await api("POST", "/anmelden/passkey", { body: { challengeId: o2.daten.challengeId, antwort: { id: "cred-1" } } })).status, 401);
    zaehler = 6;
    const o3 = await api("POST", "/anmelden/passkey/optionen");
    assert.equal((await api("POST", "/anmelden/passkey", { body: { challengeId: o3.daten.challengeId, antwort: { id: "cred-1" } } })).status, 200);
  });

  test("Anmelden per Passkey: unbekannter Passkey, abgelaufene Challenge, fehlgeschlagene Prüfung", async () => {
    webauthn = mock();
    const anna = await registriere();
    await passkeyAnlegen(anna.sitzung);
    const o = await api("POST", "/anmelden/passkey/optionen");
    assert.equal((await api("POST", "/anmelden/passkey", { body: { challengeId: o.daten.challengeId, antwort: { id: "fremd" } } })).status, 401);

    const o2 = await api("POST", "/anmelden/passkey/optionen");
    uhr += CHALLENGE_MS + 1;
    assert.equal((await api("POST", "/anmelden/passkey", { body: { challengeId: o2.daten.challengeId, antwort: { id: "cred-1" } } })).status, 400);

    webauthn = mock({ verified: false });
    const o3 = await api("POST", "/anmelden/passkey/optionen");
    assert.equal((await api("POST", "/anmelden/passkey", { body: { challengeId: o3.daten.challengeId, antwort: { id: "cred-1" } } })).status, 401);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM anmeldeversuche").get().n, 2);
  });

  test("Passkey löschen: nur eigene", async () => {
    webauthn = mock();
    const anna = await registriere("Anna");
    const ben = await registriere("Ben");
    await passkeyAnlegen(anna.sitzung);
    assert.equal((await api("DELETE", "/passkeys/cred-1", { token: ben.sitzung })).status, 404);
    assert.equal((await api("DELETE", "/passkeys/cred-1", { token: anna.sitzung })).status, 200);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM passkeys").get().n, 0);
  });
});
