// Konto-Oberfläche der App: Code-Eingabe, Einladungslinks, Fehlertexte und das Verhalten bei 401.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STANDARD_KONTO_SERVER, normalisiereCode, formatiereCode, istVollstaendigerCode, liesEinladung, einladungsLink,
  codesAlsText, geraetVorschlag, kontoFehlerText, kontoAnfrage, kurzesDatum,
} from "../src/konto.mjs";
import { normalisiereCode as normalisiereCodeServer, neuerCode } from "../worker/konto.mjs";

const TOKEN = "AbC_dEf-0123456789abcdefghijklmnopqrstuvwx"; // 43 Zeichen base64url wie vom Server

test("Code-Eingabe: normalisiert wie das Backend und in Fünfergruppen", () => {
  for (let i = 0; i < 20; i++) {
    const c = neuerCode();
    assert.equal(formatiereCode(c), c);
    assert.equal(formatiereCode(c.toLowerCase().replace(/-/g, " ")), c);
    assert.equal(normalisiereCode(c), normalisiereCodeServer(c));
  }
  assert.equal(formatiereCode("abcde fghij"), "ABCDE-FGH1J");
  assert.equal(formatiereCode("oil"), "011");
  assert.equal(formatiereCode("a!b?c"), "ABC");
  assert.equal(formatiereCode("1".repeat(40)).replace(/-/g, "").length, 25);
  assert.equal(formatiereCode(""), "");
  assert.equal(istVollstaendigerCode("x".repeat(24)), false);
  assert.equal(istVollstaendigerCode(neuerCode()), true);
});

test("Einladungslink lesen: Token, optional Server, sonst null", () => {
  assert.deepEqual(liesEinladung("#einladung=" + TOKEN), { token: TOKEN, server: "" });
  assert.deepEqual(liesEinladung("einladung=" + TOKEN + "&server=" + encodeURIComponent("https://sync.example/")),
    { token: TOKEN, server: "https://sync.example" });
  assert.deepEqual(liesEinladung("#einladung=" + TOKEN + "&server=javascript%3Aalert(1)"), { token: TOKEN, server: "" });
  assert.equal(liesEinladung(""), null);
  assert.equal(liesEinladung("#liste=abc"), null);
  assert.equal(liesEinladung("#einladung=kurz"), null);
  assert.equal(liesEinladung("#einladung=" + TOKEN.slice(0, 30) + "<script>"), null);
});

test("Einladungslink bauen: Server nur, wenn er vom Standard abweicht; Rundreise klappt", () => {
  const app = "https://fabbel22.github.io/rezeptkiste-pwa/";
  assert.equal(einladungsLink(app + "#alt", TOKEN, STANDARD_KONTO_SERVER), app + "#einladung=" + TOKEN);
  const link = einladungsLink(app, TOKEN, "https://eigener.example/");
  assert.equal(link, app + "#einladung=" + TOKEN + "&server=" + encodeURIComponent("https://eigener.example"));
  assert.deepEqual(liesEinladung(new URL(link).hash), { token: TOKEN, server: "https://eigener.example" });
});

test("Codes als Textdatei: alle Codes nummeriert, mit Name und Datum", () => {
  const codes = Array.from({ length: 10 }, neuerCode);
  const text = codesAlsText("Anna", codes, new Date(2026, 11, 21).getTime());
  assert.match(text, /Konto: Anna/);
  assert.match(text, /Erstellt am 21\.12\.2026/);
  for (const c of codes) assert.ok(text.includes(c));
  assert.match(text, /^10\. /m);
  assert.equal(kurzesDatum(new Date(2026, 0, 5).getTime()), "5.1.2026");
});

test("Gerätename-Vorschlag aus dem User-Agent", () => {
  assert.equal(geraetVorschlag("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "iPhone");
  assert.equal(geraetVorschlag("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)"), "iPad");
  assert.equal(geraetVorschlag("Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Safari"), "Android-Handy");
  assert.equal(geraetVorschlag("Mozilla/5.0 (Linux; Android 15; Tab S9) Safari"), "Android-Tablet");
  assert.equal(geraetVorschlag("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "Windows-PC");
  assert.equal(geraetVorschlag("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)"), "Mac");
  assert.equal(geraetVorschlag(""), "Browser");
});

test("Fehlertexte: falscher Code, gedrosselt, offline, Einladung, nicht eingerichtet", () => {
  assert.match(kontoFehlerText({ status: 401 }, "code"), /stimmt nicht oder wurde schon benutzt/);
  assert.match(kontoFehlerText({ status: 429 }, "code"), /15 Minuten/);
  assert.match(kontoFehlerText({ offline: true }), /Keine Verbindung/);
  assert.match(kontoFehlerText({ status: 400 }, "registrieren"), /Einladung ist ungültig/);
  assert.match(kontoFehlerText({ status: 503 }), /nicht eingerichtet/);
  assert.match(kontoFehlerText({ status: 500 }), /\(500\)/);
});

/** fetch-Attrappe: merkt sich Aufrufe und antwortet mit status/json. */
function attrappe(status, json, { wirft = false } = {}) {
  const aufrufe = [];
  const fn = async (url, init) => {
    aufrufe.push({ url, init });
    if (wirft) throw new TypeError("Failed to fetch");
    return { ok: status >= 200 && status < 300, status, json: async () => json };
  };
  return { fn, aufrufe };
}

test("kontoAnfrage: Token als Bearer, JSON-Body, Standard-Server", async () => {
  const { fn, aufrufe } = attrappe(200, { ok: true });
  const r = await kontoAnfrage(fn, "", "/abmelden", { methode: "POST", body: { a: 1 }, token: "t0k" });
  assert.deepEqual(r, { ok: true, status: 200, daten: { ok: true }, offline: false, abgemeldet: false });
  assert.equal(aufrufe[0].url, STANDARD_KONTO_SERVER + "/api/konto/abmelden");
  assert.equal(aufrufe[0].init.method, "POST");
  assert.equal(aufrufe[0].init.headers.Authorization, "Bearer t0k");
  assert.equal(aufrufe[0].init.body, '{"a":1}');

  const ohne = attrappe(200, {});
  await kontoAnfrage(ohne.fn, "https://eigener.example/", "");
  assert.equal(ohne.aufrufe[0].url, "https://eigener.example/api/konto");
  assert.equal(ohne.aufrufe[0].init.headers.Authorization, undefined);
  assert.equal(ohne.aufrufe[0].init.body, undefined);
});

test("kontoAnfrage: 401 mit Token heißt abgemeldet, 401 ohne Token (falscher Code) nicht", async () => {
  const mit = await kontoAnfrage(attrappe(401, { fehler: "Nicht angemeldet" }).fn, "", "", { token: "alt" });
  assert.equal(mit.abgemeldet, true);
  assert.equal(mit.ok, false);
  const ohne = await kontoAnfrage(attrappe(401, { fehler: "Code ungültig" }).fn, "", "/anmelden/code", { methode: "POST", body: { code: "x" } });
  assert.equal(ohne.abgemeldet, false);
  const verboten = await kontoAnfrage(attrappe(403, {}).fn, "", "/einladungen", { methode: "POST", body: {}, token: "t" });
  assert.equal(verboten.abgemeldet, false);
});

test("kontoAnfrage: Netzwerkfehler → offline, kaputtes JSON → daten null", async () => {
  const off = await kontoAnfrage(attrappe(0, null, { wirft: true }).fn, "", "", { token: "t" });
  assert.deepEqual(off, { ok: false, status: 0, daten: null, offline: true, abgemeldet: false });
  const kaputt = await kontoAnfrage(async () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError("x"); } }), "", "");
  assert.equal(kaputt.daten, null);
  assert.equal(kaputt.status, 502);
});
