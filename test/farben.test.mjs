// Farbwahl: eine Hauptfarbe färbt die App ein, einzelne Farben lassen sich überschreiben.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STANDARD_FARBEN, STANDARD_HAUPTFARBE, farbPalette, farbCss, normalisiereFarbwahl, istStandardFarbwahl,
  normalisiereHex, hexZuHsl, hslZuHex, kontrast, textAuf,
} from "../src/logik.mjs";

test("Standardwahl ergibt genau die Standardfarben und kein Zusatz-CSS", () => {
  for (const modus of ["hell", "dunkel"]) {
    const p = farbPalette(null, modus);
    for (const [k, v] of Object.entries(STANDARD_FARBEN[modus])) assert.equal(p[k].toLowerCase(), v.toLowerCase(), k);
  }
  assert.equal(farbCss(null), "");
  assert.equal(farbCss({ haupt: STANDARD_HAUPTFARBE }), "");
  assert.ok(istStandardFarbwahl({}));
});

test("Hex-Werte werden bereinigt, Unsinn verworfen", () => {
  assert.equal(normalisiereHex("#ABC"), "#aabbcc");
  assert.equal(normalisiereHex(" #2F5D7C "), "#2f5d7c");
  assert.equal(normalisiereHex("blau"), null);
  const w = normalisiereFarbwahl({ haupt: "rot", einzeln: { hell: { "--kopf": "#112233", "--unbekannt": "#000000", "--bg": "x" } } });
  assert.equal(w.haupt, STANDARD_HAUPTFARBE.toLowerCase());
  assert.deepEqual(w.einzeln, { hell: { "--kopf": "#112233" }, dunkel: {} });
});

test("HSL-Umrechnung ist umkehrbar", () => {
  for (const hex of ["#3d5a3e", "#2f5d7c", "#7a2e3b", "#808080"]) {
    const [h, s, l] = hexZuHsl(hex);
    assert.equal(hslZuHex(h, s, l), hex);
  }
});

test("Eine lesbare Hauptfarbe wird im hellen Modus genau übernommen", () => {
  const p = farbPalette({ haupt: "#2F5D7C" }, "hell");
  assert.equal(p["--gruen"], "#2f5d7c");
  assert.equal(p["--kopf"], "#2f5d7c");
  // Grautöne nehmen den Farbton an (bläulich statt grünlich)
  const [h] = hexZuHsl(p["--bg"]);
  assert.ok(Math.abs(h - hexZuHsl("#2F5D7C")[0]) < 2, "Hintergrund-Farbton " + h);
});

test("Zu helle Hauptfarben werden abgedunkelt, damit weiße Schrift lesbar bleibt", () => {
  for (const haupt of ["#ffd1dc", "#ffff00", "#a0e0ff"]) {
    const p = farbPalette({ haupt }, "hell");
    assert.ok(kontrast(p["--gruen"], "#ffffff") >= 4.5 || p["--auf-gruen"] !== "#FFFFFF", haupt + " -> " + p["--gruen"]);
    assert.ok(kontrast(p["--kopf"], p["--kopf-text"]) >= 4.5, haupt + " Kopf");
  }
});

test("Grau als Hauptfarbe macht auch die Grautöne neutral", () => {
  const p = farbPalette({ haupt: "#808080" }, "hell");
  assert.equal(hexZuHsl(p["--bg"])[1], 0);
  assert.equal(p["--karte"].toLowerCase(), "#ffffff");
});

test("Einzelne Farben gelten nur für ihren Modus und überschreiben die Hauptfarbe", () => {
  const w = { haupt: "#2F5D7C", einzeln: { hell: { "--kopf": "#f5e6c8" }, dunkel: { "--honig": "#ff8800" } } };
  const hell = farbPalette(w, "hell"), dunkel = farbPalette(w, "dunkel");
  assert.equal(hell["--kopf"], "#f5e6c8");
  assert.notEqual(hell["--kopf-text"], "#FFFFFF");          // heller Kopf -> dunkle Schrift
  assert.equal(hell["--honig"], STANDARD_FARBEN.hell["--honig"]);
  assert.equal(dunkel["--honig"], "#ff8800");
  assert.notEqual(dunkel["--kopf"], "#f5e6c8");
});

test("farbCss enthält Regeln für hell, dunkel und das System-Farbschema", () => {
  const css = farbCss({ haupt: "#7A2E3B" });
  assert.match(css, /^:root:root\{/);
  assert.match(css, /:root:root\[data-theme="dunkel"\]\{/);
  assert.match(css, /@media \(prefers-color-scheme:dark\)\{:root:root:not\(\[data-theme="hell"\]\)\{/);
  assert.match(css, /--gruen:#7a2e3b;/);
});

test("textAuf wählt die besser lesbare Schrift", () => {
  assert.equal(textAuf("#111111"), "#FFFFFF");
  assert.notEqual(textAuf("#fafafa"), "#FFFFFF");
});

test("Kopfleiste ist ohne eigene Kopffarbe hell, mit eigener farbig mit passender Schrift", async () => {
  const { statusleistenFarbe } = await import("../src/logik.mjs");
  const ohne = farbPalette({ haupt: "#2F5D7C" }, "hell");
  assert.equal(ohne["--kopf-bg"], undefined);
  assert.equal(statusleistenFarbe({ haupt: "#2F5D7C" }, "hell").toLowerCase(), "#ffffff");
  const mit = farbPalette({ haupt: "#2F5D7C", einzeln: { hell: { "--kopf": "#1f6b68" } } }, "hell");
  assert.equal(mit["--kopf-bg"], "#1f6b68");
  assert.equal(mit["--kopf-fg"], "#FFFFFF");
  assert.equal(statusleistenFarbe({ haupt: "#2F5D7C", einzeln: { hell: { "--kopf": "#1f6b68" } } }, "hell"), "#1f6b68");
});
