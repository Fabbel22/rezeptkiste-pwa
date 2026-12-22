// Konto-Oberfläche der App: Code-Eingabe, Einladungslinks, Fehlertexte und das Verhalten bei 401.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STANDARD_KONTO_SERVER, normalisiereCode, formatiereCode, istVollstaendigerCode, liesEinladung, einladungsLink,
  codesAlsText, geraetVorschlag, kontoFehlerText, kontoAnfrage, kurzesDatum,
  base64urlZuBuffer, bufferZuBase64url, erstellOptionenAusJson, anmeldeOptionenAusJson,
  erstellAntwortAlsJson, anmeldeAntwortAlsJson, passkeyFehlerText, istPasskeyAbbruch, passkeysMoeglich,
} from "../src/konto.mjs";
import { generateRegistrationOptions, generateAuthenticationOptions } from "@simplewebauthn/server";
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

test("Einladungslink mit Einkaufsliste: Listen-Code reist mit, Unsinn wird ignoriert", () => {
  const app = "https://fabbel22.github.io/rezeptkiste-pwa/";
  const link = einladungsLink(app, TOKEN, STANDARD_KONTO_SERVER, "ERseyb2gRKAb");
  assert.deepEqual(liesEinladung(new URL(link).hash), { token: TOKEN, server: "", liste: "ERseyb2gRKAb" });
  assert.deepEqual(liesEinladung("#einladung=" + TOKEN + "&liste=%3Cscript%3E"), { token: TOKEN, server: "" });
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

const bytes = (...b) => new Uint8Array(b).buffer;

test("Passkeys: base64url hin und zurück, ohne Padding und URL-sicher", () => {
  for (const len of [0, 1, 2, 3, 4, 31, 32, 33]) {
    const b = new Uint8Array(len).map((_, i) => (i * 97 + 251) & 255);
    const t = bufferZuBase64url(b);
    assert.doesNotMatch(t, /[+/=]/);
    assert.deepEqual(new Uint8Array(base64urlZuBuffer(t)), b);
  }
  assert.equal(bufferZuBase64url(bytes(0xfb, 0xff, 0xbf)), "-_-_");
  assert.equal(Buffer.from(base64urlZuBuffer("-_-_")).toString("hex"), "fbffbf");
  assert.equal(bufferZuBase64url(undefined), undefined);
});

test("Passkeys: Optionen vom Server werden zu Browser-Optionen (ArrayBuffer)", async () => {
  const reg = await generateRegistrationOptions({
    rpName: "Rezeptkiste", rpID: "fabbel22.github.io", userName: "Anna", userID: new TextEncoder().encode("nutzer-1"),
    attestationType: "none", excludeCredentials: [{ id: "AQID", transports: ["internal"] }],
    authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
  });
  const o = erstellOptionenAusJson(JSON.parse(JSON.stringify(reg)));
  assert.ok(o.challenge instanceof ArrayBuffer);
  assert.equal(bufferZuBase64url(o.challenge), reg.challenge);
  assert.equal(new TextDecoder().decode(o.user.id), "nutzer-1");
  assert.equal(o.user.name, "Anna");
  assert.equal(o.rp.id, "fabbel22.github.io");
  assert.deepEqual(new Uint8Array(o.excludeCredentials[0].id), new Uint8Array([1, 2, 3]));
  assert.deepEqual(o.excludeCredentials[0].transports, ["internal"]);
  assert.equal(o.authenticatorSelection.residentKey, "required");
  assert.equal("hints" in o, false);

  const an = await generateAuthenticationOptions({ rpID: "fabbel22.github.io", userVerification: "preferred" });
  const a = anmeldeOptionenAusJson(JSON.parse(JSON.stringify(an)));
  assert.equal(bufferZuBase64url(a.challenge), an.challenge);
  assert.deepEqual(a.allowCredentials, []); // discoverable: Browser bietet alle Passkeys an
  assert.equal(a.rpId, "fabbel22.github.io");
});

test("Passkeys: Antworten des Browsers werden zu JSON für den Server", () => {
  const erstellt = {
    id: "AQID", rawId: bytes(1, 2, 3), type: "public-key", authenticatorAttachment: "platform",
    response: { clientDataJSON: bytes(123, 125), attestationObject: bytes(0xa0), getTransports: () => ["internal", "hybrid"] },
    getClientExtensionResults: () => ({ credProps: { rk: true } }),
  };
  assert.deepEqual(erstellAntwortAlsJson(erstellt), {
    id: "AQID", rawId: "AQID", type: "public-key",
    response: { clientDataJSON: "e30", attestationObject: "oA", transports: ["internal", "hybrid"] },
    clientExtensionResults: { credProps: { rk: true } }, authenticatorAttachment: "platform",
  });
  const geholt = {
    id: "AQID", rawId: bytes(1, 2, 3), type: "public-key",
    response: { clientDataJSON: bytes(123, 125), authenticatorData: bytes(9), signature: bytes(8, 7), userHandle: bytes(110) },
  };
  const j = anmeldeAntwortAlsJson(geholt);
  assert.deepEqual(j.response, { clientDataJSON: "e30", authenticatorData: "CQ", signature: "CAc", userHandle: "bg" });
  assert.deepEqual(j.clientExtensionResults, {});
  assert.equal(anmeldeAntwortAlsJson({ ...geholt, response: { ...geholt.response, userHandle: null } }).response.userHandle, undefined);
  assert.doesNotThrow(() => JSON.stringify(j));
});

test("Passkeys: Fehlertexte, Abbruch ist kein Fehler", () => {
  const ex = (name) => Object.assign(new Error("x"), { name });
  assert.ok(istPasskeyAbbruch(ex("NotAllowedError")));
  assert.ok(istPasskeyAbbruch(ex("AbortError")));
  assert.ok(!istPasskeyAbbruch(ex("InvalidStateError")));
  assert.match(passkeyFehlerText(ex("NotAllowedError")), /Abgebrochen/);
  assert.match(passkeyFehlerText(ex("InvalidStateError")), /schon einen Passkey/);
  assert.match(passkeyFehlerText(ex("SecurityError")), /Adresse/);
  assert.match(passkeyFehlerText(ex("NotSupportedError")), /unterstützt keine/);
  assert.match(passkeyFehlerText({ status: 401 }, "anmelden"), /keinem Konto/);
  assert.match(passkeyFehlerText({ status: 409 }, "hinzufuegen"), /schon registriert/);
  assert.match(passkeyFehlerText({ status: 400 }, "hinzufuegen"), /nicht geprüft/);
  assert.match(passkeyFehlerText({ status: 0, offline: true }), /Keine Verbindung/);
  assert.match(passkeyFehlerText(new Error("??")), /nicht geklappt/);
  assert.equal(passkeysMoeglich(undefined), false);
  assert.equal(passkeysMoeglich({ navigator: { credentials: {} } }), false);
  assert.equal(passkeysMoeglich({ PublicKeyCredential: function () {}, navigator: { credentials: {} } }), true);
});

test("Mitglieder: „zuletzt aktiv“-Text, Aktionen je Konto, Fehlertexte gesperrt/409", async () => {
  const { zuletztAktivText, mitgliedAktionen } = await import("../src/konto.mjs");
  const jetzt = new Date(2026, 11, 21, 20, 0).getTime();
  assert.equal(zuletztAktivText(null, jetzt), "noch nie aktiv");
  assert.equal(zuletztAktivText(new Date(2026, 11, 21, 0, 5).getTime(), jetzt), "heute aktiv");
  assert.equal(zuletztAktivText(new Date(2026, 11, 20, 23, 59).getTime(), jetzt), "gestern aktiv");
  assert.equal(zuletztAktivText(new Date(2026, 11, 17, 12).getTime(), jetzt), "vor 4 Tagen aktiv");
  assert.equal(zuletztAktivText(new Date(2026, 10, 2, 12).getTime(), jetzt), "zuletzt aktiv am " + kurzesDatum(new Date(2026, 10, 2, 12).getTime()));

  const ich = { id: "a", rolle: "admin", gesperrt: false, du: true };
  const ben = { id: "b", rolle: "nutzer", gesperrt: false, du: false };
  const clara = { id: "c", rolle: "admin", gesperrt: true, du: false };
  const alle = [ich, ben, clara];
  // ich bin der einzige aktive Admin: nicht entziehen, nicht sperren, nicht entfernen
  assert.deepEqual(mitgliedAktionen(ich, alle), { adminMachen: false, adminEntziehen: false, sperren: false, entsperren: false, neueCodes: true, entfernen: false });
  assert.deepEqual(mitgliedAktionen(ben, alle), { adminMachen: true, adminEntziehen: false, sperren: true, entsperren: false, neueCodes: true, entfernen: true });
  assert.deepEqual(mitgliedAktionen(clara, alle), { adminMachen: false, adminEntziehen: true, sperren: false, entsperren: true, neueCodes: true, entfernen: true });
  // mit einem zweiten aktiven Admin darf ich mir den Admin entziehen (aber mich nie selbst sperren)
  const zwei = [ich, { ...ben, rolle: "admin" }];
  assert.equal(mitgliedAktionen(ich, zwei).adminEntziehen, true);
  assert.equal(mitgliedAktionen(ich, zwei).sperren, false);

  assert.match(kontoFehlerText({ status: 403, daten: { fehler: "Konto gesperrt" } }, "code"), /gesperrt.*Admin/);
  assert.match(kontoFehlerText({ status: 403, daten: { fehler: "Nur für Admins" } }), /Rechte/);
  assert.match(kontoFehlerText({ status: 409, daten: { fehler: "Das ist der letzte Admin – ernenne zuerst jemand anderen zum Admin" } }), /letzte Admin/);
});
