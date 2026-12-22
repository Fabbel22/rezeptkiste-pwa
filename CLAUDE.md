# Rezeptkiste

- Jeder Merge auf `master` ist ein Release (GitHub Pages veröffentlicht automatisch).
- Jeder Pull Request, der etwas für Nutzer Sichtbares ändert, ergänzt oben in `src/changelog.mjs`
  einen Eintrag `{ datum: "JJJJ-MM-TT", text: "…" }`: Datum des Merges, ein Satz auf Deutsch
  aus Sicht der Nutzer. Die CI bricht sonst ab, wenn sich `src/` ändert. Rein interne
  Änderungen: `[kein-changelog]` in eine Commit-Nachricht.
- Nach Änderungen in `src/`: `npm test`, `npm run build`, dann `index.html` und `sw.js` mit committen.
