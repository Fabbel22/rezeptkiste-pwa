// Seitenwechsel mit Verlauf: Zurück, Scrollposition, keine doppelten Einträge.
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React from "react";
import { useVerlauf } from "../src/verlauf.mjs";

const dom = new JSDOM("<!doctype html><div id=r></div>", { url: "https://app.example/" });
const { window } = dom;
let scrollY = 0;
Object.defineProperty(window, "scrollY", { get: () => scrollY });
window.scrollTo = (x, y) => { scrollY = y; };
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });

const { createRoot } = await import("react-dom/client");
const { act } = React;

test("useVerlauf: vor, zurück und Scrollposition", async () => {
  let v;
  const Probe = () => { v = useVerlauf({ name: "start" }); return null; };
  const root = createRoot(window.document.getElementById("r"));
  await act(async () => root.render(React.createElement(Probe)));
  const tu = (fn) => act(async () => fn());
  const zurueck = (fn) => act(async () => {
    const da = new Promise((fertig) => window.addEventListener("popstate", fertig, { once: true }));
    fn();
    await da;
  });

  await tu(() => v.gehe({ name: "liste" }));
  scrollY = 300;
  await tu(() => v.gehe({ name: "detail", id: "a" }));
  assert.equal(scrollY, 0, "neue Seite beginnt oben");
  assert.equal(v.davor.name, "liste");

  // Dieselbe Seite noch einmal antippen legt keinen Eintrag an
  const laenge = window.history.length;
  await tu(() => v.gehe({ name: "detail", id: "a" }));
  assert.equal(window.history.length, laenge);

  await zurueck(() => v.zurueck({ name: "liste" }));
  assert.equal(v.view.name, "liste");
  assert.equal(scrollY, 300, "alte Stelle wieder da");

  // Speichern nach dem Bearbeiten: zurück zum Rezept statt ein zweites Mal darauf
  await tu(() => v.gehe({ name: "detail", id: "a" }));
  await tu(() => v.gehe({ name: "bearbeiten", id: "a" }));
  await zurueck(() => v.zurueckZu({ name: "detail", id: "a" }));
  assert.equal(v.view.name, "detail");
  assert.equal(v.davor.name, "liste");

  await tu(() => root.unmount());
  window.close();
});

test("useVerlauf: mehrteilige Seite als Ganzes verlassen", async () => {
  const d = new JSDOM("<!doctype html><div id=r></div>", { url: "https://app.example/" });
  const w = d.window;
  w.scrollTo = () => {};
  Object.assign(globalThis, { window: w, document: w.document });
  let v;
  const Probe = () => { v = useVerlauf({ name: "start" }); return null; };
  const root = createRoot(w.document.getElementById("r"));
  await act(async () => root.render(React.createElement(Probe)));
  const tu = (fn) => act(async () => fn());
  const mitZurueck = (fn) => act(async () => {
    const da = new Promise((fertig) => w.addEventListener("popstate", fertig, { once: true }));
    fn();
    await da;
  });

  await tu(() => v.gehe({ name: "liste" }));
  await tu(() => v.gehe({ name: "neu" }));
  await tu(() => v.gehe({ name: "neu", schritt: 2 }));
  await tu(() => v.gehe({ name: "neu", schritt: 3 }));
  // Zurück geht einen Schritt zurück, nicht aus dem Assistenten hinaus
  await mitZurueck(() => v.zurueck({ name: "liste" }));
  assert.equal(v.view.schritt, 2);
  await tu(() => v.gehe({ name: "neu", schritt: 3 }));
  // Nach dem Speichern führt Zurück vom Rezept nicht wieder in den Assistenten
  await mitZurueck(() => v.zumErsten(() => v.ersetzen({ name: "detail", id: "a" })));
  assert.equal(v.view.name, "detail");
  assert.equal(v.davor.name, "liste");

  await tu(() => root.unmount());
  w.close();
});
