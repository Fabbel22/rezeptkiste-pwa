// Kochtimer: Zeit aus dem Text, Restzeit nach dem Entsperren, mehrere Timer, Klingeln.
import { test } from "node:test";
import assert from "node:assert/strict";
import { timerMinuten, restSekunden, fmtRest, fertigSeit, timerSpeicher, erzeugeKlingel, KLINGELDAUER_MS } from "../src/timer.mjs";

function aufbau(t, gespeichert = null) {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: 1_000_000 });
  const o = { gespeichert, an: 0, aus: 0, entsperrt: 0 };
  o.sp = timerSpeicher({
    lesen: () => o.gespeichert, schreiben: (x) => { o.gespeichert = x; },
    klingel: { an: () => { o.an += 1; }, aus: () => { o.aus += 1; }, entsperren: () => { o.entsperrt += 1; } },
  });
  o.vor = (s) => { while (s-- > 0) t.mock.timers.tick(1000); }; // einzeln, sonst springt die Uhr gleich ans Ende
  t.after(() => o.sp.stoppen());
  return o;
}
const S = (schritt, minuten, rezeptId = "r") => ({ rezeptId, titel: "Suppe", schritt, minuten });

test("timerMinuten: erkennt Minuten, Stunden und beides zusammen", () => {
  const faelle = {
    "10 Minuten kochen": 10, "5 Min. ruhen": 5, "10-15 Minuten backen": 15, "1 Minute rühren": 1, "2 Std. schmoren": 120,
    "1 Stunde 30 Minuten garen": 90, "1 Std. und 15 Min. backen": 75, "1,5 Stunden gehen lassen": 90, "1/2 Stunde ziehen": 30,
    "2,5 Minuten blanchieren": 2.5,
  };
  for (const [text, soll] of Object.entries(faelle)) assert.equal(timerMinuten(text), soll, text);
  for (const text of ["Zwiebeln schneiden", "0 Minuten", "200 g Mehl", "", undefined]) assert.equal(timerMinuten(text), null);
});

test("Anzeige: Restzeit und „vor …“", () => {
  assert.equal(fmtRest(59), "00:59");
  assert.equal(fmtRest(3600 * 2 + 65), "2:01:05");
  assert.equal(fertigSeit({ ende: 0 }, 30_000), "");
  assert.equal(fertigSeit({ ende: 0 }, 3 * 60_000), "vor 3 Min");
  assert.equal(fertigSeit({ ende: 0 }, 125 * 60_000), "vor 2 Std");
});

test("Timer klingelt genau einmal und bleibt bis zum OK stehen", (t) => {
  const o = aufbau(t);
  const timer = o.sp.starten(S(1, 1));
  assert.equal(o.entsperrt, 1);
  o.vor(59);
  assert.equal(o.an, 0);
  assert.equal(restSekunden(timer, o.sp.stand().jetzt), 1);
  o.vor(1);
  assert.equal(o.an, 1);
  o.vor(30);
  assert.equal(o.an, 1);
  assert.equal(o.sp.stand().timer.length, 1);
  const vorher = o.aus;
  o.sp.beenden(timer.id);
  assert.equal(o.aus, vorher + 1);
  assert.deepEqual(o.gespeichert, []);
});

test("mehrere Timer: je Schritt einer, OK beim ersten lässt den zweiten klingeln", (t) => {
  const o = aufbau(t);
  const a = o.sp.starten(S(1, 1));
  o.sp.starten(S(2, 2));
  o.sp.starten(S(2, 3));
  o.sp.starten(S(1, 5, "anderes"));
  assert.equal(o.sp.stand().timer.length, 3);
  o.vor(180);
  assert.equal(o.an, 2);
  const vorher = o.aus;
  o.sp.beenden(a.id);
  assert.equal(o.aus, vorher, "der zweite ist noch nicht bestätigt");
});

test("nach Sperre oder Neuladen stimmt die Restzeit", (t) => {
  const o = aufbau(t);
  const timer = o.sp.starten(S(1, 10));
  o.sp.stoppen(); // Takt steht, wie bei gesperrtem Handy
  t.mock.timers.setTime(1_000_000 + 4 * 60_000);
  o.sp.laden();
  assert.equal(restSekunden(timer, o.sp.stand().jetzt), 6 * 60);
});

test("während der Sperre abgelaufen: klingelt nach, aber nicht nach langer Zeit", (t) => {
  const n = 1_000_000;
  const T = (id, vorMin) => ({ id, ...S(1, 5), ende: n - vorMin * 60_000 });
  const o = aufbau(t, [T("a", 3)]);
  o.sp.laden();
  assert.equal(o.an, 1);
  const p = timerSpeicher({ lesen: () => [T("b", 60), T("c", 13 * 60), { id: "kaputt" }], schreiben: () => {},
    klingel: { an: () => assert.fail("zu spät"), aus() {}, entsperren() {} } });
  p.laden();
  assert.deepEqual(p.stand().timer.map(x => x.id), ["b"]);
  p.stoppen();
});

test("Klingel: Töne laufen, enden von selbst und geben die Tonart zurück", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  let toene = 0;
  const knoten = () => ({ frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (x) => x, start: () => { toene += 1; }, stop() {} });
  class Ton { state = "suspended"; currentTime = 0; resume() { this.state = "running"; return Promise.resolve(); } createOscillator() { return knoten(); } createGain() { return knoten(); } }
  const navigator = { audioSession: { type: "auto" } };
  const k = erzeugeKlingel({ AudioContext: Ton, navigator });
  k.entsperren();
  k.an();
  assert.equal(toene, 3);
  assert.equal(navigator.audioSession.type, "playback");
  t.mock.timers.tick(KLINGELDAUER_MS);
  const bis = toene;
  assert.ok(bis > 100);
  assert.equal(navigator.audioSession.type, "auto");
  t.mock.timers.tick(10_000);
  assert.equal(toene, bis);
});
