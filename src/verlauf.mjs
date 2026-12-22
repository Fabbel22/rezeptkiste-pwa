// Seitenwechsel mit Browser-Verlauf: Zurück-Wischen und Zurück-Knopf funktionieren,
// neue Seiten beginnen oben, beim Zurückgehen steht man wieder an derselben Stelle.
import { useState, useEffect, useLayoutEffect, useRef } from "react";

// Am Handy scrollt nur der Inhalt zwischen Kopf und Tab-Leiste, auf größeren Bildschirmen die ganze Seite
const flaeche = () => {
  const el = window.document.querySelector(".scrollflaeche");
  return el && window.getComputedStyle(el).overflowY !== "visible" ? el : null;
};
const stelle = () => { const el = flaeche(); return el ? el.scrollTop : window.scrollY || 0; };
export const scrolleZu = (y) => { const el = flaeche(); if (el) el.scrollTop = y; else window.scrollTo(0, y); };

const FELDER = ["name", "id", "listeId", "modus", "schritt"];
export const gleicheSeite = (a, b) => !!a && !!b && FELDER.every(f => a[f] === b[f]);
// Ohne Zusatzdaten (Import-Vorschau, Vorauswahl …) ist ein erneutes Antippen kein neuer Schritt
const schlicht = (v) => Object.keys(v).every(k => FELDER.includes(k));

export function useVerlauf(start) {
  const stapel = useRef([{ view: start, scroll: 0 }]);
  const pos = useRef(0);
  const danach = useRef(null);
  const [stand, setStand] = useState({ view: start, scroll: 0, schritt: 0 });
  const zeige = (view, scroll) => setStand(s => ({ view, scroll, schritt: s.schritt + 1 }));
  const merkeStelle = () => { stapel.current[pos.current].scroll = stelle(); };
  const eintragen = (art) => {
    try { window.history[art]({ rk: pos.current }, ""); } catch (e) {}
  };

  const ersetzen = (view) => {
    stapel.current[pos.current] = { view, scroll: 0 };
    eintragen("replaceState");
    zeige(view, 0);
  };
  const gehe = (view) => {
    const jetzt = stapel.current[pos.current];
    if (gleicheSeite(jetzt.view, view) && schlicht(view) && schlicht(jetzt.view)) { scrolleZu(0); return; }
    merkeStelle();
    // Beitrittscode und Rezept-Vorauswahl gelten nur einmal, beim Zurückgehen nicht noch einmal öffnen
    if (jetzt.view.beitretenCode || jetzt.view.vorauswahl) jetzt.view = { name: jetzt.view.name };
    pos.current += 1;
    stapel.current.length = pos.current;
    stapel.current.push({ view, scroll: 0 });
    eintragen("pushState");
    zeige(view, 0);
  };
  // Eine Seite zurück; gibt es keine (App direkt hier gestartet), zur Ersatzseite
  const zurueck = (ersatz) => {
    if (pos.current > 0) window.history.back();
    else ersetzen(ersatz);
  };
  // Zu einer bestimmten Seite: liegt sie direkt davor, zurückgehen (und ihren Stand auffrischen), sonst hier ersetzen
  const zurueckZu = (view) => {
    const davor = stapel.current[pos.current - 1];
    if (davor && gleicheSeite(davor.view, view)) { davor.view = view; window.history.back(); }
    else ersetzen(view);
  };

  // Mehrteilige Seite (geführtes Rezept) als Ganzes verlassen: erst zu ihrem ersten Schritt zurück, dann weiter
  const zumErsten = (dann) => {
    const name = stapel.current[pos.current].view.name;
    let i = pos.current;
    while (i > 0 && stapel.current[i - 1].view.name === name) i -= 1;
    if (i === pos.current) return dann();
    danach.current = dann;
    window.history.go(i - pos.current);
  };

  useEffect(() => {
    try { window.history.scrollRestoration = "manual"; } catch (e) {}
    eintragen("replaceState");
    const beiZurueck = (e) => {
      if (!e.state || typeof e.state.rk !== "number") return; // z. B. nur der Teil nach # hat sich geändert
      merkeStelle();
      const ziel = stapel.current[e.state.rk];
      if (ziel) {
        pos.current = e.state.rk;
        const dann = danach.current;
        danach.current = null;
        if (dann) dann(); else zeige(ziel.view, ziel.scroll);
        return;
      }
      // Einträge von vor einem Neuladen kennen wir nicht mehr
      pos.current = 0;
      stapel.current = [{ view: start, scroll: 0 }];
      eintragen("replaceState");
      zeige(start, 0);
    };
    window.addEventListener("popstate", beiZurueck);
    return () => window.removeEventListener("popstate", beiZurueck);
  }, []);
  useLayoutEffect(() => {
    if (stand.schritt) scrolleZu(stand.scroll);
  }, [stand.schritt]);

  const davor = pos.current > 0 ? stapel.current[pos.current - 1].view : null;
  return { view: stand.view, davor, gehe, ersetzen, zurueck, zurueckZu, zumErsten };
}
