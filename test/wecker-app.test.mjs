// App-Seite der Timer-Mitteilungen: Anmelden und Abstellen beim Server, Push-Abo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { weckerAbgleich, holeAbo, pushLage, timerLink, liesTimerLink, holeTimerZiel } from "../src/wecker.mjs";

const T = (id, ende) => ({ id, ende, titel: "Suppe", schritt: 2 });
function aufbau() {
  const o = { merker: null, rufe: [], offline: false };
  o.lauf = weckerAbgleich({
    lesen: () => o.merker, schreiben: (g) => { o.merker = { ...g }; }, jetzt: () => 1000, seite: "https://app/", abo: async () => "abo",
    anfrage: async (pfad, { methode, body }) => {
      await null;
      if (o.offline) throw new Error("offline");
      o.rufe.push(methode + (body ? " " + body.id : pfad));
    },
  });
  return o;
}

test("meldet laufende Timer einmal an und abgebrochene ab", async () => {
  const o = aufbau();
  await o.lauf([T("a", 5000), T("alt", 500)]);
  await o.lauf([T("a", 5000), T("b", 6000)]);
  await o.lauf([T("b", 6000)]);
  assert.deepEqual(o.rufe, ["POST a", "POST b", "DELETE/a"]);
  assert.deepEqual(o.merker, { b: 6000 });
});

test("offline gestartet: wird beim nächsten Abgleich nachgeholt", async () => {
  const o = aufbau();
  o.offline = true;
  await o.lauf([T("a", 5000)]);
  o.offline = false;
  await o.lauf([T("a", 5000)]);
  assert.deepEqual(o.rufe, ["POST a"]);
});

test("schnell gestartet und abgebrochen: am Ende ist der Wecker aus", async () => {
  const o = aufbau();
  await Promise.all([o.lauf([T("a", 5000)]), o.lauf([])]);
  assert.deepEqual(o.rufe, ["POST a", "DELETE/a"]);
  assert.deepEqual(o.merker, {});
});

test("Push-Abo: vorhandenes behalten, bei neuem Schlüssel ersetzen", async () => {
  const rufe = [];
  const reg = (bytes) => ({ pushManager: {
    getSubscription: async () => bytes && { options: { applicationServerKey: new Uint8Array(bytes).buffer }, toJSON: () => "alt", unsubscribe: async () => { rufe.push("ab"); } },
    subscribe: async (o) => { rufe.push("an"); assert.equal(o.userVisibleOnly, true); return { toJSON: () => "neu" }; },
  } });
  assert.equal(await holeAbo(reg([1, 2, 3]), "AQID"), "alt");
  assert.deepEqual(rufe, []);
  assert.equal(await holeAbo(reg([9, 2, 3]), "AQID"), "neu");
  assert.equal(await holeAbo(reg(null), "AQID"), "neu");
  assert.deepEqual(rufe, ["ab", "an", "an"]);
});

test("pushLage", () => {
  const da = (permission) => ({ navigator: { serviceWorker: {} }, PushManager: {}, Notification: { permission } });
  assert.equal(pushLage(da("default")), "bereit");
  assert.equal(pushLage(da("denied")), "blockiert");
  assert.equal(pushLage({ navigator: { serviceWorker: {}, standalone: false } }), "installieren");
  assert.equal(pushLage({ navigator: {} }), "unmoeglich");
});

test("Link zum Schritt: hin und zurück, Unsinn wird ignoriert", () => {
  for (const rezeptId of ["abc123", "a:b/ü #1"]) {
    assert.deepEqual(liesTimerLink(timerLink("https://app/x/", { rezeptId, schritt: 12 })), { rezeptId, schritt: 12 });
  }
  for (const h of ["", "#liste=abc", "#timer=abc", "#timer=abc:x", "#timer=%E0%A4%A:1", null]) assert.equal(liesTimerLink(h), null);
});

test("angetippte Mitteilung gilt einmal und nur kurz", async () => {
  let inhalt = null;
  const ablage = { has: async () => true, open: async () => ({
    match: async () => inhalt && new Response(inhalt), delete: async () => { const da = !!inhalt; inhalt = null; return da; } }) };
  const lege = () => { inhalt = JSON.stringify({ url: "https://app/#timer=r:3", zeit: 1000 }); };
  lege();
  assert.deepEqual(await holeTimerZiel(ablage, 2000), { rezeptId: "r", schritt: 3 });
  assert.equal(await holeTimerZiel(ablage, 2000), null);
  lege();
  assert.equal(await holeTimerZiel(ablage, 1000 + 61_000), null);
  assert.equal(await holeTimerZiel(undefined), null);
});
