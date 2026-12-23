import React, { useState, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useVerlauf, scrolleZu } from "./verlauf.mjs";
import {
  uid, parseNum, fmtMenge, leereZutat, leeresRezept, SCHEMA_VERSION, normalisiereRezept, normalisiereEinkauf, migriereDaten,
  normalisiereImport, parseXmlRezepte, importUebersicht, fasseZusammen, listeMitOps, abgleichUebernehmen,
  leseBackup, backupZusammenfuehren, neueEinkaufsliste, listeAktualisieren, offeneArtikel,
  parseArtikelEingabe, zutatenHinzufuegenOps, KATEGORIEN, istKategorie, kategorieRaten, kategorieVon,
  nachKategorien, kategorieAusOpenFoodFacts, emojiVon, zufallsRezepte, haeufigeTags, zuletztMerken, begruessung,
  offeneEinkaufslisten, alleTagsVon, listeIstAktiv, listeAktivSetzen, verlaufZeile, verlaufNachTagen, verlaufUhrzeit, verlaufBloecke, verlaufNachArt, verlaufZusammenfassung,
  istBildDaten, bildMasse, BILD_MAX_KANTE, BILD_MAX_ZEICHEN,
  REZEPT_SORTIERUNGEN, normalisiereRezeptAnsicht, sortiereRezepte,
  ZEIT_FELDER, parseDauer, fmtDauer, normalisiereZeiten, gesamtDauer,
  FARB_VORSCHLAEGE, EINZELFARBEN, normalisiereFarbwahl, istStandardFarbwahl, farbPalette, farbCss, normalisiereHex, statusleistenFarbe,
  zutatenJeSchritt, schritteMitZutaten,
} from "./logik.mjs";
import {
  STANDARD_KONTO_SERVER, liesEinladung, einladungsLink,
  PASSWORT_MIN, benutzernameFehler, emailFehler, passwortFehler, passwortSchluessel, liesPasswortLink, passwortLink,
  geraetVorschlag, kontoFehlerText, kontoAnfrage, kurzesDatum,
  erstellOptionenAusJson, anmeldeOptionenAusJson, erstellAntwortAlsJson, anmeldeAntwortAlsJson,
  passkeyFehlerText, istPasskeyAbbruch, passkeysMoeglich,
  zuletztAktivText, mitgliedAktionen,
} from "./konto.mjs";
import { statistikAuswerten, zeilenBeimTeilen, zeilenZusammenfassen } from "../server/statistik.mjs";
import {
  ausBackup, gesendet, istGekocht, kochenMerken, kochstatistik, leereAktivitaet, normalisiereAktivitaet, rezepteErgaenzen,
  nurUngesendetes, tagVon, vomKonto, vomKontoLoesen,
} from "../server/aktivitaet.mjs";
import { ergaenzeNaehrwerte, hatLuecken, ladeDatenbank, mitgegebeneWerte, nwAbstand, rechneNaehrwerte, rechneNeu, rechnungVeraltet, sucheLebensmittel, wasFehlt } from "./naehrwerte.mjs";
import { STAND as DATENSCHUTZ_STAND, datenschutzFertig, datenschutzText } from "./datenschutz.mjs";
import { RAENGE, einkaufJeMonat, fehltText, fortschrittZwischen, groessereMonate, levelStand, stueckText } from "./level.mjs";
import { Emblem } from "./emblem.jsx";
import { timerMinuten, restSekunden, fmtRest, fertigSeit, timerSpeicher, erzeugeKlingel } from "./timer.mjs";
import { pushLage, holeAbo, weckerAnfrage, weckerAbgleich, liesTimerLink, holeTimerZiel } from "./wecker.mjs";
import { CHANGELOG } from "./changelog.mjs";
import { rezeptLink, liesRezeptLink, rezeptFuerLink, ausLink, schonVorhanden, teilenAnfrage } from "./teilen.mjs";
import { anzulegen, austragenMerken, istGeteilt, listenAbgleichen, listenLoesen, offenSchluessel } from "./listen-abgleich.mjs";
import { abgleichen, leererStand, normalisiereStand, loeschungMerken, streuwert } from "./abgleich.mjs";

/* ============================================================
   REZEPTKISTE – Rezepte speichern, kochen, einkaufen
   ============================================================ */

/* ---------- Design ---------- */
/* Dunkle Farben: gelten bei data-theme="dunkel" oder, wenn nichts gewählt ist, wenn das System dunkel ist */
const DUNKEL = `
  color-scheme:dark;
  --bg:#141813; --karte:#1D221B; --tinte:#E4E9DB; --ton:#A0A994;
  --gruen:#4A774C; --gruen2:#A9CFA3; --gruen-tief:#2E462F; --auf-gruen:#FFFFFF; --honig:#E0A83A; --linie:#2F372C; --rot:#D0664D;
  --feld:#232920; --feldrand:#3A4436; --knopf:#2A3127; --gedimmt:#6F7867; --stern-aus:#454E41; --haken-rand:#5A6553;
  --erledigt:#181D17; --rot-rand:#5A3329; --kopf:#1F2D20; --koch:#16241A; --wuerfel:#2F4A31; --kopf-text:#E9EFE1;
  --tag-bg:#263024; --tag-text:#C3D2B9; --zutat-bg:#33291A; --zutat-rand:#4D3E20; --zutat-text:#E6C67E;
  --eigene-bg:#1F2C29; --eigene-rand:#34463F; --eigene-text:#A9CBBE; --schatten:rgba(0,0,0,.35);
  --ring:rgba(255,255,255,.06); --flaeche:0 1px 2px rgba(0,0,0,.3),0 0 0 1px var(--ring);`;
const CSS = `
@font-face{font-family:'Inter';font-style:normal;font-display:swap;font-weight:100 900;
  src:url(./schrift/inter-latin-ext.woff2) format('woff2');
  unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}
@font-face{font-family:'Inter';font-style:normal;font-display:swap;font-weight:100 900;
  src:url(./schrift/inter-latin.woff2) format('woff2');
  unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}
:root{
  color-scheme:light;
  --bg:#F3F5EE; --karte:#FFFFFF; --tinte:#232820; --ton:#6C7463;
  --gruen:#3D5A3E; --gruen2:#2E462F; --gruen-tief:#2E462F; --auf-gruen:#FFFFFF; --honig:#D99A1B; --linie:#DEE3D4; --rot:#A8442E;
  --feld:#FFFFFF; --feldrand:#CFD6C4; --knopf:#E7EBDD; --gedimmt:#9AA290; --stern-aus:#C9CFBD; --haken-rand:#B9C2AC;
  --erledigt:#F1F3EC; --rot-rand:#E0C4BB; --kopf:#3D5A3E; --koch:#2E462F; --wuerfel:#3D5A3E; --kopf-text:#FFFFFF;
  --tag-bg:#EDF1E4; --tag-text:#43503D; --zutat-bg:#FBF3DF; --zutat-rand:#EBDDB4; --zutat-text:#7A5A10;
  --eigene-bg:#E7ECE9; --eigene-rand:#CFD9D2; --eigene-text:#33534A; --schatten:rgba(35,40,32,.10);
  --seite-b:232px;
  --schrift-titel:'Inter',ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif; --schrift-text:var(--schrift-titel);
  --ring:rgba(35,40,32,.05); --flaeche:0 1px 2px rgba(35,40,32,.06),0 0 0 1px var(--ring);
}
:root[data-theme="dunkel"]{${DUNKEL}}
@media (prefers-color-scheme:dark){ :root:not([data-theme="hell"]){${DUNKEL}} }
*{box-sizing:border-box; -webkit-tap-highlight-color:transparent;}
.app{min-height:100vh;background:var(--bg);color:var(--tinte);
  font:16px/1.5 var(--schrift-text);padding-bottom:56px;}
.app{--tab-h:64px;}
.wrap{max-width:880px;margin:0 auto;padding:0 16px;}
.hdr{position:sticky;top:0;z-index:20;color:var(--kopf-fg,var(--tinte));box-shadow:0 1px 0 var(--linie);
  padding-top:env(safe-area-inset-top);}
/* Deckend, damit beim Scrollen kein Text durch Kopf und Tab-Leiste scheint */
.hdr::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:var(--kopf-bg,var(--karte));}
.hdr .wrap{display:flex;align-items:center;gap:8px;padding-top:10px;padding-bottom:10px;min-height:56px;}
.brand{font-family:var(--schrift-titel);font-weight:700;font-size:19px;margin-right:auto;letter-spacing:-.02em;color:var(--kopf-fg,var(--gruen2));
  display:inline-flex;align-items:center;gap:8px;background:none;border:none;padding:0;cursor:pointer;}
.tabs{display:flex;align-items:center;gap:6px;}
.plusknopf{display:inline-grid;place-items:center;flex:none;width:38px;height:38px;padding:0;border:none;border-radius:12px;background:var(--honig);color:#2B2005;cursor:pointer;}
.plusknopf svg{width:22px;height:22px;}
.plusknopf span{display:none;}
.hdr .zurueck.kopf{margin-right:auto;padding:6px 8px 6px 0;font-size:17px;color:var(--kopf-fg,var(--gruen2));}
.brand.verdeckt{display:none;}
main .zurueck.seite{display:none;}
/* Liegt ein Blatt oder der Kochmodus darüber, scrollt die Seite dahinter nicht mit */
html:has(.sheet-hg),html:has(.cook),html:has(.busy){overflow:hidden;}
.sheet-hg,.sheet,.cook .inhalt{overscroll-behavior:contain;}
.auswahl{display:flex;flex-direction:column;}
.auswahl button{display:flex;align-items:center;gap:12px;min-height:52px;padding:0 4px;border:none;border-top:1px solid var(--linie);background:none;color:var(--tinte);font:inherit;font-size:17px;font-weight:600;text-align:left;cursor:pointer;}
.auswahl button:disabled{opacity:.5;}
.navbtn{display:inline-flex;align-items:center;gap:6px;background:transparent;border:none;
  color:var(--kopf-fg,var(--ton));border-radius:10px;padding:0 12px;min-height:38px;font-size:14px;font-weight:500;cursor:pointer;white-space:nowrap;position:relative;}
.navbtn:hover:not(.on){background:color-mix(in srgb,currentColor 10%,transparent);}
.navbtn svg{width:18px;height:18px;flex:none;}
.navbtn.on{background:var(--kopf-fg,var(--gruen));color:var(--kopf-bg,var(--auf-gruen));font-weight:600;}
.navbtn.nurIcon{padding:0 10px;}
.navbtn .zahl{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:999px;
  background:var(--honig);color:#2B2005;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums;}
.navbtn.on .zahl{background:var(--karte);color:var(--tinte);}
/* Handy: Navigation als Tab-Leiste unten, in Daumenreichweite */
@media (max-width:719px){
  /* Nur der Inhalt scrollt, so läuft die Scrollleiste nicht über Kopf und Tab-Leiste */
  html,body{height:100%;overflow:hidden;}
  .app{position:fixed;inset:0;min-height:0;padding-bottom:0;display:flex;flex-direction:column;}
  .hdr{position:relative;flex:none;}
  .scrollflaeche{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;margin-bottom:calc(var(--tab-h) + 1px + env(safe-area-inset-bottom));padding-bottom:24px;}
  .app:has(.sheet-hg) .scrollflaeche,.app:has(.busy) .scrollflaeche{overflow:hidden;}
  .hdr .wrap{min-height:52px;padding-top:8px;padding-bottom:8px;}
  .brand{font-size:21px;}
  .tabs{position:fixed;left:0;right:0;bottom:0;z-index:40;display:grid;grid-template-columns:repeat(4,1fr);gap:0;
    background:var(--karte);border-top:1px solid var(--linie);box-shadow:none;
    padding:0 4px env(safe-area-inset-bottom);}
  .navbtn,.navbtn.nurIcon{flex-direction:column;justify-content:center;gap:3px;height:var(--tab-h);min-height:0;padding:6px 2px 4px;
    border:none;border-radius:0;background:transparent;color:var(--ton);font-size:11px;font-weight:500;}
  .navbtn svg{width:24px;height:24px;}
  .navbtn:hover:not(.on){background:transparent;}
  .navbtn.on{background:transparent;color:var(--gruen2);font-weight:600;}
  .navbtn .zahl{position:absolute;top:6px;left:calc(50% + 6px);min-width:18px;height:18px;font-size:11px;padding:0 5px;
    background:var(--rot);color:#fff;}
  .navbtn.on .zahl{background:var(--rot);color:#fff;}
  .navbtn .lang{display:none;}
  .toast{bottom:calc(var(--tab-h) + 14px + env(safe-area-inset-bottom));}
}
@media (min-width:720px){ .navbtn .kurz{display:none;} }
@media (min-width:720px) and (max-width:899px){ .tabs{gap:4px;} .navbtn{padding:0 10px;gap:5px;} .navbtn.nurIcon{padding:0 9px;} }
h1,h2,h3{font-family:var(--schrift-titel);font-weight:700;line-height:1.2;margin:0;letter-spacing:-.02em;}
h1{font-size:clamp(26px,4vw,32px);letter-spacing:-.03em;} h2{font-size:20px;} h3{font-size:17px;}
.ton{color:var(--ton);} .klein{font-size:13.5px;}
.karten{display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:18px;margin-top:18px;}
.karte{position:relative;background:var(--karte);border:none;border-radius:14px;padding:16px;
  cursor:pointer;box-shadow:var(--flaeche);transition:transform .12s ease,box-shadow .12s ease;text-align:left;}
.karte:hover{transform:translateY(-2px);box-shadow:0 6px 16px var(--schatten);}
/* Titelbilder: Kachel, Listenzeile, Detail, Formular */
.karte.mitbild{padding-top:0;display:flex;flex-direction:column;align-items:stretch;}
.kartenbild{display:block;width:calc(100% + 32px);margin:0 -16px 12px;aspect-ratio:16/9;object-fit:cover;
  border-radius:14px 14px 0 0;background:var(--tag-bg);}
.kartenbild.ohne,.zeilenbild.ohne{display:grid;place-items:center;font-size:34px;opacity:.55;}
.rezeptzeilen{margin-top:14px;background:var(--karte);border:none;box-shadow:var(--flaeche);border-radius:14px;overflow:hidden;}
.rezeptzeile{display:flex;align-items:center;gap:12px;width:100%;padding:10px 12px;border:none;border-top:1px solid var(--linie);
  background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer;min-height:64px;}
.rezeptzeile:first-child{border-top:none;}
.rezeptzeile:hover{background:var(--bg);}
.zeilenbild{flex:none;width:56px;height:56px;border-radius:10px;object-fit:cover;background:var(--tag-bg);}
.zeilenbild.ohne{font-size:24px;}
.rtext{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px;}
.rtitel{font-family:var(--schrift-titel);font-weight:700;letter-spacing:-.015em;font-size:17px;line-height:1.25;overflow-wrap:anywhere;}
.rbeschr{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.rtags{margin-top:4px;}
.rsterne{flex:none;align-self:flex-start;margin-top:2px;}
@media (max-width:460px){ .rsterne{display:none;} }
.titelbild{display:block;width:100%;max-height:340px;aspect-ratio:16/9;object-fit:cover;border-radius:14px;
  margin-bottom:16px;background:var(--tag-bg);}
.vorschlagbild{display:block;width:100%;aspect-ratio:16/9;max-height:220px;object-fit:cover;border-radius:10px;margin-bottom:12px;}
.bildwahl{display:flex;flex-direction:column;gap:10px;align-items:flex-start;}
.bildvorschau{width:220px;max-width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:10px;border:1px solid var(--linie);}
.bildvorschau.leer{display:grid;place-items:center;background:var(--tag-bg);color:var(--gedimmt);}
.bildvorschau.leer svg{width:40px;height:40px;}
.btn svg{width:18px;height:18px;flex:none;}
.sortwahl{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;}
.kartenmeta{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px;}
.dauer{display:inline-flex;align-items:center;gap:4px;font-size:13.5px;color:var(--ton);font-variant-numeric:tabular-nums;}
.dauer svg{width:15px;height:15px;flex:none;}
.zeitleiste{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0;}
.zeitleiste div{background:var(--karte);box-shadow:var(--flaeche);border-radius:12px;padding:6px 12px;min-width:96px;}
.zeitleiste dt{font-size:12px;color:var(--ton);font-weight:600;}
.zeitleiste dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums;}
.zeitfelder{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;max-width:440px;}
.zeitfeld{display:flex;flex-direction:column;gap:3px;}
.zeitfeld span:first-child{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.zeithinweis{font-size:12px;min-height:16px;}
.fortschritt{display:flex;gap:4px;margin:14px 0 6px;}
.fortschritt span{flex:1;height:5px;border-radius:999px;background:var(--knopf);}
.fortschritt span.an{background:var(--gruen);}
.assistent ul,.assistent ol{margin:0;padding-left:20px;overflow-wrap:anywhere;}
.assistentfuss{justify-content:space-between;margin-top:18px;padding-top:14px;border-top:1px solid var(--linie);}
.panel{background:var(--karte);border:none;box-shadow:var(--flaeche);border-radius:14px;padding:18px;margin-top:16px;}
.tag{display:inline-flex;align-items:center;gap:6px;background:var(--tag-bg);border:1px solid transparent;color:var(--tag-text);
  border-radius:7px;padding:2px 10px;font-size:13px;font-weight:500;line-height:1.5;}
.tag.zutat{background:var(--zutat-bg);border-color:var(--zutat-rand);color:var(--zutat-text);}
.tag.eigene{background:var(--eigene-bg);border-color:var(--eigene-rand);color:var(--eigene-text);}
.tag button{border:none;background:none;color:inherit;cursor:pointer;font-size:17px;padding:0 2px;margin:-4px -6px -4px 0;
  line-height:1;min-width:26px;min-height:26px;}
.chip{border:1px solid transparent;background:var(--knopf);color:var(--tinte);border-radius:10px;font-weight:500;padding:0 14px;min-height:36px;
  font-size:14px;cursor:pointer;}
.chip.on{background:var(--gruen);border-color:var(--gruen);color:var(--auf-gruen);font-weight:600;}
.btn{border:none;border-radius:12px;padding:0 16px;min-height:44px;font-size:15px;font-weight:600;cursor:pointer;
  background:var(--knopf);color:var(--tinte);display:inline-flex;align-items:center;justify-content:center;gap:6px;}
.btn:active:not(:disabled){transform:scale(.98);}
.btn.primaer{background:var(--gruen);color:var(--auf-gruen);}
.btn.honig{background:var(--honig);color:#2B2005;}
.btn.gefahr{background:var(--knopf);color:var(--rot);}
.btn.leise{background:var(--knopf);color:var(--gruen2);}
.btn:disabled{opacity:.55;cursor:default;}
input,textarea,select{font:inherit;color:inherit;background:var(--knopf);border:1px solid transparent;
  border-radius:12px;padding:9px 12px;width:100%;min-height:44px;}
input::placeholder,textarea::placeholder{color:var(--gedimmt);}
textarea{resize:vertical;}
input:focus,textarea:focus,select:focus{outline:2px solid var(--gruen);outline-offset:0;background:var(--feld);}
button:focus-visible{outline:2px solid var(--honig);outline-offset:1px;}
label.feld{display:block;font-size:13px;font-weight:600;color:var(--ton);margin:14px 0 5px;}
.zeile{display:flex;gap:8px;align-items:center;}
.farbwahl{margin-top:18px;padding-top:16px;border-top:1px solid var(--linie);}
.farbwahl h4{margin:0;font-size:15px;}
.farbpunkte{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:10px;}
.farbpunkt{width:40px;height:40px;border-radius:50%;border:2px solid var(--karte);box-shadow:0 0 0 1px var(--linie);
  cursor:pointer;padding:0;position:relative;display:grid;place-items:center;transition:transform .12s, box-shadow .12s;}
.farbpunkt:hover{transform:scale(1.06);}
.farbpunkt.on{box-shadow:0 0 0 2.5px var(--tinte);}
.farbpunkt.eigen{background:conic-gradient(#e0573d,#e8b33a,#5aa45c,#3a8bc0,#7a5cc0,#c0477d,#e0573d);color:#fff;font-weight:700;font-size:20px;}
.farbpunkt.eigen span{text-shadow:0 1px 2px rgba(0,0,0,.4);}
.farbpunkt input,.farbfeld input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;min-height:0;padding:0;border:none;}
.farbcode{font-size:13px;color:var(--ton);margin-left:4px;}
.farbdetails{margin-top:14px;}
.farbdetails summary{cursor:pointer;font-weight:600;font-size:14.5px;color:var(--gruen2);padding:6px 0;}
.farbliste{display:grid;gap:8px;margin-top:12px;}
.farbzeile{display:flex;align-items:center;gap:12px;min-height:44px;}
.farbfeld{width:44px;height:32px;border-radius:8px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);position:relative;flex:none;cursor:pointer;}
.farbname{flex:1;font-size:15px;}
.btn.klein{min-height:34px;padding:0 12px;font-size:13.5px;}
.sterne{display:inline-flex;gap:2px;}
.sterne button{background:none;border:none;cursor:pointer;font-size:22px;line-height:1;padding:1px;color:var(--stern-aus);}
.sterne button.an{color:var(--honig);}
.sterne.klein button{font-size:15px;cursor:default;}
.leer{text-align:center;padding:52px 20px;color:var(--ton);}
.leer .icon{font-size:40px;margin-bottom:10px;}
.toast{position:fixed;left:50%;bottom:calc(22px + env(safe-area-inset-bottom));transform:translateX(-50%);background:#232820;color:#fff;
  padding:11px 18px;border-radius:10px;font-size:14px;z-index:80;max-width:90vw;box-shadow:0 6px 20px rgba(0,0,0,.25);}
.busy{position:fixed;inset:0;background:rgba(35,40,32,.55);z-index:70;display:flex;align-items:center;justify-content:center;}
.busy .box{background:var(--karte);border-radius:14px;padding:26px 30px;text-align:center;max-width:320px;}
.spinner{width:30px;height:30px;border:3px solid var(--linie);border-top-color:var(--gruen);border-radius:50%;
  margin:0 auto 14px;animation:dreh 0.9s linear infinite;}
@keyframes dreh{to{transform:rotate(360deg)}}
.cook{position:fixed;inset:0;background:var(--koch);color:#F4F6EC;z-index:50;display:flex;flex-direction:column;}
.cook .balken{height:5px;background:rgba(255,255,255,.18);}
.cook .balken i{display:block;height:100%;background:var(--honig);transition:width .25s ease;}
.cook .kopf{display:flex;align-items:center;gap:10px;padding:12px 16px;padding-top:calc(12px + env(safe-area-inset-top));}
.cook .kopf strong{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.cook .fuss button:disabled{opacity:.4;}
.cook .beenden{flex:none;background:transparent;border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:999px;
  padding:0 14px;min-height:40px;font-size:14px;cursor:pointer;white-space:nowrap;}
.cook .num{font-family:var(--schrift-titel);font-weight:700;font-size:110px;line-height:1;opacity:.16;
  position:absolute;top:14px;right:22px;pointer-events:none;user-select:none;}
.cook .inhalt{flex:1;overflow:auto;padding:12px 22px 22px;max-width:760px;margin:0 auto;width:100%;position:relative;}
.cook .schritttext{font-size:clamp(20px,3.4vw,27px);line-height:1.55;font-family:var(--schrift-titel);font-weight:500;}
.cook .fuss{display:flex;gap:10px;padding:14px 16px calc(14px + env(safe-area-inset-bottom));}
.cook .fuss button{flex:1;font-size:17px;padding:15px;border-radius:12px;border:none;cursor:pointer;font-weight:700;}
.cook ul.mise{list-style:none;padding:0;margin:14px 0;}
.cook ul.mise li{padding:9px 0;border-bottom:1px solid rgba(255,255,255,.14);display:flex;gap:12px;font-size:17px;}
.cook ul.mise b{min-width:96px;color:#F2CE79;font-variant-numeric:tabular-nums;}
.cook .schrittzutaten{margin-top:18px;padding:10px 14px 2px;border-radius:12px;background:rgba(255,255,255,.07);}
.cook .schrittzutaten ul.mise{margin:6px 0 4px;}
.cook .schrittzutaten ul.mise li{font-size:16px;padding:7px 0;}
.cook .schrittzutaten ul.mise li:last-child{border-bottom:0;}
.cook .schrittzutaten small{opacity:.65;font-size:13px;}
.portion{display:inline-flex;align-items:center;gap:4px;background:rgba(255,255,255,.12);border-radius:999px;padding:3px;}
.portion button{width:38px;height:38px;border-radius:50%;border:none;background:rgba(255,255,255,.16);
  color:inherit;font-size:18px;cursor:pointer;font-weight:700;}
.portion span{min-width:74px;text-align:center;font-size:14px;font-weight:600;}
.shopitem{display:flex;align-items:center;gap:12px;padding:8px 4px;min-height:56px;border-bottom:1px solid var(--linie);}
.shopitem:last-child{border-bottom:none;}
.zutatwahl{margin:0 0 8px 34px;}
.zutatwahl label{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer;}
.zutatwahl label span:nth-of-type(1){flex:1;}
.sheetfuss{position:sticky;bottom:calc(-18px - env(safe-area-inset-bottom));background:var(--karte);
  margin:0 -18px;padding:12px 18px;}
.haken{appearance:none;-webkit-appearance:none;width:28px;height:28px;min-height:0;padding:0;margin:0;flex:none;cursor:pointer;
  border:2px solid var(--haken-rand);border-radius:8px;background:var(--feld) center/18px no-repeat;transition:background-color .12s ease,border-color .12s ease;}
.haken:checked{background-color:var(--gruen);border-color:var(--gruen);
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7.5'/%3E%3C/svg%3E");}
.artikel{cursor:pointer;user-select:none;}
.artikel .menge{font-variant-numeric:tabular-nums;min-width:76px;font-weight:700;color:var(--gruen2);}
.artikel .name{flex:1;font-size:17px;line-height:1.35;}
.artikel.done .menge,.artikel.done .name{color:var(--gedimmt);text-decoration:line-through;text-decoration-thickness:1.5px;}
.artikel .quelle{display:block;font-size:12.5px;color:var(--ton);text-decoration:none;}
.fortschritt{height:6px;border-radius:999px;background:var(--knopf);overflow:hidden;margin:10px 0 4px;}
.fortschritt i{display:block;height:100%;background:var(--gruen);border-radius:999px;transition:width .25s ease;}
.aktionen{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;}
@media (max-width:560px){
  .aktionen{display:grid;grid-template-columns:1fr 1fr;}
  .aktionen .gross{grid-column:1/-1;min-height:52px;font-size:16.5px;}
  .panel{padding:16px 14px;border-radius:14px;}
  .wrap{padding:0 12px;}
}
.zutzeile{display:grid;grid-template-columns:78px 88px 1fr 44px;gap:7px;margin-bottom:7px;}
.schrittzeile{display:grid;grid-template-columns:28px 1fr 44px;gap:8px;margin-bottom:8px;align-items:start;}
.schrittzeile .schrittinfo{grid-column:2;margin-top:-2px;}
.schrittzeile .schrittinfo button{background:none;border:none;padding:4px 0;color:var(--gruen2);font:inherit;text-decoration:underline;cursor:pointer;}
.schrittzeile .nr{font-family:var(--schrift-titel);font-weight:700;color:var(--ton);padding-top:9px;text-align:right;}
.xbtn{border:none;background:var(--knopf);color:var(--rot);border-radius:10px;cursor:pointer;font-size:20px;min-height:44px;}
.tabelle{width:100%;border-collapse:collapse;margin-top:8px;}
.tabelle td{padding:8px 6px;border-bottom:1px solid var(--linie);vertical-align:top;}
.tabelle td:first-child{white-space:nowrap;font-weight:600;font-variant-numeric:tabular-nums;width:120px;}
.timerbox{margin-top:18px;display:inline-flex;align-items:center;gap:12px;background:rgba(255,255,255,.1);
  border-radius:12px;padding:10px 16px;}
.timerbox .zeit{font-variant-numeric:tabular-nums;font-size:26px;font-weight:700;font-family:var(--schrift-titel);}
.timerbox.fertig{background:var(--honig);color:#2B2005;animation:timerpuls 1.4s ease-in-out infinite;}
.timerbox .btn.leise{background:transparent;color:inherit;border:1px solid currentColor;}
.timerfrage{display:block;margin-top:6px;min-height:44px;padding:0 4px;background:none;border:none;color:#F2CE79;font:inherit;font-size:15px;text-decoration:underline;cursor:pointer;}
@keyframes timerpuls{50%{filter:brightness(1.18);}}
/* Laufende Timer: im Kochmodus über den Knöpfen, sonst unter der Kopfleiste (breiter Bildschirm: unten rechts) */
.timerleiste{flex:none;display:flex;flex-direction:column;gap:6px;max-height:40vh;overflow-y:auto;padding:8px 16px;}
.timerleiste .lauf{display:flex;align-items:center;gap:10px;min-height:48px;padding:2px 6px 2px 14px;border-radius:12px;background:var(--koch);color:#F4F6EC;}
.timerleiste .lauf.fertig{background:var(--honig);color:#2B2005;animation:timerpuls 1.4s ease-in-out infinite;}
.timerleiste .hin{flex:1;min-width:0;min-height:44px;display:flex;align-items:center;gap:10px;background:none;border:none;padding:0;color:inherit;font:inherit;font-size:15px;text-align:left;cursor:pointer;}
.timerleiste .hin b{flex:none;font-size:17px;font-variant-numeric:tabular-nums;}
.timerleiste .hin span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.timerleiste .weg{flex:none;min-width:44px;min-height:40px;padding:0 12px;border:none;border-radius:10px;background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer;}
.timerleiste .fertig .weg{background:rgba(43,32,5,.16);}
.cook .timerleiste{width:100%;max-width:760px;margin:0 auto;}
.cook .timerleiste .lauf:not(.fertig){background:rgba(255,255,255,.12);}
@media (min-width:720px){ .app > .timerleiste{position:fixed;right:22px;bottom:22px;z-index:45;width:340px;padding:0;} .app > .timerleiste .lauf{box-shadow:0 6px 20px rgba(0,0,0,.25);} }
.offline{background:#8A6A12;color:#fff;font-size:13.5px;padding:8px 14px;text-align:center;}
.punkt{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;vertical-align:baseline;}
.tabelle.nwt td:first-child{font-weight:500;white-space:normal;width:auto;}
.tabelle.nwt td+td{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;width:110px;}
.ergaenzt{margin-left:4px;color:var(--ton);font-size:12px;font-weight:500;}
.tabelle.nwt.vergleich td+td{width:auto;padding-left:4px;padding-right:4px;font-size:14px;}
.tabelle.nwt.vergleich td:last-child{color:var(--ton);}
.rechenweg{margin-top:12px;}
.rechenweg button{display:flex;justify-content:space-between;gap:12px;width:100%;padding:10px 4px;text-align:left;background:none;
  border:0;border-bottom:1px solid var(--linie);color:var(--tinte);font:inherit;cursor:pointer;}
.rechenweg button>span:first-child{min-width:0;overflow-wrap:anywhere;}
.rechenweg small{display:block;color:var(--ton);font-size:13px;margin-top:2px;}
.rechenweg .fehlt small{color:var(--rot);}
.rechenweg .zahl{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;}
.rechensumme{margin:14px 0 6px;font-variant-numeric:tabular-nums;}
.nwfehlt{margin-top:8px;}
.nwfehlt button{background:none;border:0;padding:4px;color:var(--gruen);font:inherit;font-weight:600;text-decoration:underline;cursor:pointer;}
.tabelle.nwt th{font-size:12px;color:var(--ton);padding:6px;font-weight:700;text-align:right;
  text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid var(--linie);}
@media (max-width:560px){ .zutzeile{grid-template-columns:60px 58px 1fr 44px;gap:6px;} .zutzeile input{padding:9px 8px;} }
/* Einkaufslisten: Übersicht und Einträge als Kacheln */
.listenraster{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-top:16px;}
.listenkachel{display:flex;flex-direction:column;gap:6px;text-align:left;font:inherit;color:inherit;cursor:pointer;
  background:var(--karte);border:none;border-radius:14px;padding:14px 16px;min-height:96px;
  box-shadow:var(--flaeche);transition:transform .12s ease,box-shadow .12s ease;}
.listenkachel:hover{transform:translateY(-1px);box-shadow:0 6px 16px var(--schatten);}
.listenkachel .lname{font-family:var(--schrift-titel);font-weight:700;letter-spacing:-.015em;font-size:19px;line-height:1.25;min-width:0;overflow-wrap:anywhere;}
.listenkachel .fortschritt{display:block;margin:4px 0 0;}
.listenkachel .lvorschau{font-size:13px;color:var(--ton);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.kachelrahmen{position:relative;display:flex;flex-direction:column;}
.kachelrahmen .listenkachel{flex:1;}
.kachelrahmen .listenkachel > :first-child{padding-right:36px;}
.kachelmenue{position:absolute;right:4px;top:4px;width:44px;height:44px;display:grid;place-items:center;border:none;
  background:none;color:var(--ton);border-radius:12px;cursor:pointer;}
.kachelmenue:hover{background:var(--tag-bg);color:var(--gruen2);}
.kachelmenue svg,.iconknopf svg{width:22px;height:22px;}
.kachelmenue path,.iconknopf.punkte path{stroke-width:4;}
.kachelrahmen.inaktiv .listenkachel{background:transparent;border-style:dashed;box-shadow:none;}
.kachelrahmen.inaktiv .listenkachel > *{opacity:.6;}
.inaktivbereich{margin-top:22px;}
.inaktivbereich > summary{cursor:pointer;font-weight:600;color:var(--ton);list-style-position:inside;padding:6px 0;}
.inaktivhinweis{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:12px;
  padding:10px 14px;border:1px dashed var(--linie);border-radius:12px;}
.livestatus{font-size:12.5px;font-weight:700;white-space:nowrap;margin-right:10px;}
.zurueck{display:inline-flex;align-items:center;gap:4px;border:none;background:none;color:var(--gruen2);font:inherit;
  font-weight:600;font-size:15px;cursor:pointer;padding:8px 8px 8px 0;min-height:44px;}
.zurueck svg{width:20px;height:20px;}
.listenkopf{display:flex;justify-content:space-between;align-items:center;gap:10px;}
.listenkopf h1{min-width:0;overflow-wrap:anywhere;}
.listenstatus{display:flex;align-items:center;gap:8px;margin-top:2px;font-weight:600;}
.listenstatus .livestatus{margin-right:0;}
.iconknopf{flex:none;width:44px;height:44px;display:grid;place-items:center;border:none;border-radius:12px;
  background:var(--knopf);color:var(--gruen2);cursor:pointer;}
.iconknopf.primaer{background:var(--gruen);color:var(--auf-gruen);}
.iconknopf:disabled{opacity:.55;cursor:default;}
/* Menü-Blatt: gleichartige Aktionen als Zeilen in Gruppen */
.menuegruppe{background:var(--bg);border-radius:14px;margin-top:12px;padding:0 14px;}
.menuezeile{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:7px 0;border:none;border-top:1px solid var(--linie);
  background:none;color:var(--tinte);font:inherit;font-weight:600;text-align:left;}
button.menuezeile,label.menuezeile{cursor:pointer;}
button.menuezeile:disabled{opacity:.55;cursor:default;}
/* Aktionen am Ende einer Karte, statt Knöpfen neben der Überschrift */
.kartenzeilen{margin-top:12px;border-top:1px solid var(--linie);}
.kartenzeilen:last-child{margin-bottom:-10px;}
.kartenzeilen .menuezeile{font-size:15px;min-height:48px;}
.textknopf{background:none;border:0;padding:4px 0;color:var(--gruen2);font:inherit;font-weight:600;text-decoration:underline;cursor:pointer;}
.menuezeile:first-child{border-top:none;}
.menuezeile > svg{width:22px;height:22px;flex:none;color:var(--ton);}
.menuezeile .mtext{flex:1;min-width:0;line-height:1.3;}
.menuezeile small{display:block;font-weight:400;font-size:13px;color:var(--ton);}
.menuezeile .weiter{color:var(--gedimmt);font-size:22px;font-weight:400;line-height:1;}
.menuezeile.rot,.menuezeile.rot > svg{color:var(--rot);}
.menuezeile .schalter{margin:0;}
.menuezeile .schalter button{min-height:36px;padding:0 12px;font-size:14px;}
.menuezeile.umschalter{margin:0;gap:12px;font-weight:600;}
.kacheln{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin-top:14px;}
.kachel{position:relative;display:flex;background:var(--karte);border:none;border-radius:14px;
  box-shadow:var(--flaeche);min-height:88px;}
.kachel-haupt{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:10px 12px;
  border:none;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;border-radius:14px;user-select:none;}
.kachel-haupt:active{background:var(--bg);}
.kreis{width:26px;height:26px;flex:none;border:2px solid var(--haken-rand);border-radius:50%;margin-bottom:4px;
  background:var(--feld) center/16px no-repeat;transition:background-color .12s ease,border-color .12s ease;}
.kachel.done .kreis{background-color:var(--gruen);border-color:var(--gruen);
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7.5'/%3E%3C/svg%3E");}
.kkopf{display:flex;align-items:center;gap:8px;}
.kicon{font-size:24px;line-height:1;margin-bottom:4px;}
.kachel.done .kicon{opacity:.45;filter:grayscale(1);}
.zeilen{margin-top:6px;background:var(--karte);border:none;box-shadow:var(--flaeche);border-radius:14px;padding:0 6px 0 12px;}
.zeilenartikel{gap:4px;padding:0;}
.zeilenartikel .zhaupt{flex:1;min-width:0;display:flex;align-items:center;gap:12px;padding:8px 0;cursor:pointer;}
.zeilenartikel .zhaupt,.kachel-haupt{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;}
.zeilenartikel .kachel-edit{position:static;flex:none;}
.zzusatz{display:block;font-size:14px;font-weight:600;color:var(--gruen2);}
.zeilenartikel.done .zzusatz{color:var(--gedimmt);}
.zicon{font-size:22px;line-height:1;width:28px;text-align:center;flex:none;}
.zeilenartikel.done .zicon{opacity:.45;filter:grayscale(1);}
.einstellungen .gruppe{padding-top:22px;}
.einstellungen .gruppe > h2{font-size:14px;text-transform:uppercase;letter-spacing:.06em;color:var(--ton);margin:0 0 8px 4px;}
.einstellungen .gruppe > .panel + .panel{margin-top:12px;}
.einstellungen .gruppe > .panel:first-of-type{margin-top:0;}
.einstellungen .status{margin:18px 4px 0;}
.changelogtag + .changelogtag{margin-top:14px;}
.changelogtag h4{margin:0 0 4px;}
.changelogtag ul{margin:0;padding-left:18px;}
.changelogtag li{margin-top:4px;}
.kidetails{margin-top:16px;padding-top:14px;border-top:1px solid var(--linie);}
.schalter{display:inline-flex;background:var(--knopf);border-radius:12px;padding:3px;margin-top:8px;}
.schalter button{border:none;background:transparent;font:inherit;font-weight:600;font-size:15px;color:var(--ton);
  min-height:40px;padding:0 18px;border-radius:9px;cursor:pointer;}
.schalter button.on{background:var(--karte);color:var(--gruen2);box-shadow:0 1px 3px rgba(35,40,32,.15);}
.rechtstext{overflow-wrap:anywhere;font-size:15px;}
.rechtstext h3{margin:18px 0 4px;} .rechtstext p{margin:6px 0 0;} .rechtstext ul{margin:6px 0 0;padding-left:20px;} .rechtstext li{margin-top:4px;}
.rechtstext a,.textknopf{color:var(--gruen2);}
.textknopf{background:none;border:0;padding:0;min-height:0;font:inherit;text-decoration:underline;cursor:pointer;}
.umschalter{display:flex;align-items:center;gap:10px;margin-top:12px;cursor:pointer;font-weight:500;}
.umschalter input{appearance:none;-webkit-appearance:none;width:46px;height:28px;min-height:0;padding:0;border-radius:999px;
  background:var(--stern-aus);border:none;position:relative;cursor:pointer;transition:background-color .15s ease;flex:none;}
.umschalter input::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;
  box-shadow:0 1px 3px rgba(0,0,0,.2);transition:transform .15s ease;}
.umschalter input:checked{background:var(--gruen);}
.umschalter input:checked::after{transform:translateX(18px);}
.kname{font-size:16.5px;font-weight:600;line-height:1.3;overflow-wrap:anywhere;hyphens:auto;}
.kmenge{font-weight:600;color:var(--gruen2);font-variant-numeric:tabular-nums;font-size:15px;line-height:1.35;overflow-wrap:anywhere;}
.knotiz{font-size:13px;color:var(--ton);line-height:1.35;overflow-wrap:anywhere;}
.kquelle{font-size:12px;color:var(--ton);}
.kachel-edit{position:absolute;top:6px;right:6px;width:40px;height:40px;display:grid;place-items:center;border:none;
  background:transparent;color:var(--ton);border-radius:10px;cursor:pointer;}
.kachel-edit:hover{background:var(--tag-bg);color:var(--gruen2);}
.kachel-edit svg{width:18px;height:18px;}
.kachel.done{background:var(--erledigt);box-shadow:none;}
.kachel.done .kname,.kachel.done .kmenge{color:var(--gedimmt);text-decoration:line-through;text-decoration-thickness:1.5px;}
.kachel.done .knotiz,.kachel.done .kquelle{color:var(--gedimmt);}
.katkopf{display:flex;align-items:baseline;gap:8px;margin-top:20px;padding-bottom:2px;border-bottom:1px solid var(--linie);}
.katkopf h3{font-size:16px;color:var(--gruen2);}
.kacheln{margin-top:10px;}
/* Handy: immer drei Kacheln nebeneinander, dafür alles etwas kompakter */
@media (max-width:560px){
  .kacheln{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;}
  .kachel-haupt{padding:10px;}
  .kachel-edit{top:2px;right:2px;width:36px;height:36px;}
  .kachel-edit svg{width:16px;height:16px;}
  .kkopf{gap:4px;}
  .kreis{width:22px;height:22px;background-size:14px;}
  .kicon{font-size:22px;}
  .kname{font-size:15px;}
  /* ohne Icon steht der Name ganz oben: erste Zeile läuft um den Stift herum */
  .kname:first-child::before{content:"";float:right;width:24px;height:18px;}
  .kmenge{font-size:13.5px;}
}
.abschnitt{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:22px;}
.abschnitt .btn{min-height:36px;padding:0 12px;}
.zahnradknopf{display:inline-grid;place-items:center;width:44px;height:44px;margin:-8px -8px -8px 2px;border:none;background:transparent;
  color:var(--ton);border-radius:12px;cursor:pointer;font:inherit;line-height:1;}
.zahnradknopf:hover{background:var(--tag-bg);color:var(--gruen2);}
.zahnradknopf svg{width:24px;height:24px;}
.sheet-hg{position:fixed;inset:0;background:rgba(35,40,32,.45);z-index:60;display:flex;align-items:flex-end;justify-content:center;}
.sheet{background:var(--karte);width:100%;max-width:520px;border-radius:18px 18px 0 0;padding:20px 18px calc(18px + env(safe-area-inset-bottom));
  max-height:92vh;overflow:auto;box-shadow:0 -8px 30px rgba(0,0,0,.2);}
@media (min-width:720px){ .sheet-hg{align-items:center;} .sheet{border-radius:16px;} }
/* Konto */
.konto-geraete{list-style:none;margin:6px 0 0;padding:0;}
.konto-geraete li{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--linie);}
.konto-geraete li:last-child{border-bottom:0;}
.konto-marke{display:inline-block;margin-left:6px;padding:1px 7px;border:1px solid var(--linie);border-radius:999px;
  font-size:11px;font-weight:600;color:var(--ton);vertical-align:1px;}
/* Statistik einer Liste */
.stat-titel{margin:20px 0 8px;font-size:16px;font-weight:700;}
.stat-liste{list-style:none;margin:0;padding:0;}
.stat-liste li{padding:10px 0;border-bottom:1px solid var(--linie);}
.stat-liste li:last-child{border-bottom:0;}
.stat-name{display:block;font-weight:600;overflow-wrap:anywhere;}
.stat-balken{display:grid;grid-template-columns:1fr 122px;align-items:center;gap:10px;margin-top:5px;font-size:13px;line-height:1;
  color:var(--ton);font-variant-numeric:tabular-nums;}
.stat-balken span{text-align:right;}
.stat-balken i{display:block;height:8px;min-width:3px;border-radius:0 4px 4px 0;background:var(--gruen);}
.stat-balken.ab i{background:var(--honig);}
.stat-wer{margin:7px 0 0;line-height:1.45;overflow-wrap:anywhere;}
.stat-zahlen{display:flex;gap:8px;margin:14px 0 0;}
.stat-zahlen div{flex:1;min-width:0;background:var(--bg);border-radius:12px;padding:10px 12px;}
.stat-zahlen dt{font-size:13px;color:var(--ton);}
.stat-zahlen dd{margin:0;font-size:22px;font-weight:700;font-variant-numeric:tabular-nums;}
/* Level und Ränge */
.emblem{flex:none;display:block;}
.levelring{flex:none;display:block;}
.levelring text{fill:var(--tinte);font-weight:700;font-family:var(--schrift-titel);text-anchor:middle;}
.levelring .spur{fill:none;stroke:var(--knopf);stroke-width:9;}
.levelring .stand{fill:none;stroke:var(--honig);stroke-width:9;stroke-linecap:round;}
.levelkopf{display:flex;align-items:center;gap:18px;}
.rangzeile{gap:14px;padding:13px 14px;}
.rangzeile .rangkopf{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-weight:700;font-size:17px;}
.rangzeile .rangkopf span{font-size:14px;}
.rangzeile .fortschritt{display:block;height:7px;margin:7px 0 5px;}
.rangleiter{list-style:none;margin:8px 0 0;padding:0;}
.rangleiter li{display:flex;align-items:center;gap:12px;padding:3px 10px;border-radius:12px;}
.rangleiter li.hier{background:var(--tag-bg);}
.rangleiter li.offen .emblem{opacity:.5;}
.rangleiter b{flex:1;min-width:0;}
.rangleiter b small{display:block;font-size:13.5px;font-weight:500;color:var(--ton);}
.gekochtbox{display:flex;align-items:center;gap:12px;padding:12px 14px;}
.gekochtbox .gekochttext{flex:1;min-width:0;border:none;background:none;padding:4px 0;font:inherit;color:inherit;text-align:left;cursor:pointer;}
.abhaken{flex:none;display:inline-flex;align-items:center;gap:9px;min-height:44px;padding:0 4px;border:none;background:none;color:var(--gruen2);
  font:inherit;font-size:15px;font-weight:600;cursor:pointer;}
.abhaken .haken{display:grid;place-items:center;width:26px;height:26px;border:2px solid var(--gedimmt);border-radius:50%;font-size:15px;line-height:1;}
.abhaken.on .haken{background:var(--gruen);border-color:var(--gruen);color:var(--auf-gruen);}
.abschluss{text-align:center;padding-top:24px;}
.abschluss > .emblem{margin:18px auto 6px;}
.abschluss ul{list-style:none;margin:24px 0 0;padding:0;text-align:left;}
.abschluss li{display:flex;align-items:center;gap:14px;margin-top:10px;padding:13px 14px;border-radius:14px;background:rgba(255,255,255,.08);}
.abschluss li > span{flex:1;min-width:0;}
.abschluss li b{display:flex;justify-content:space-between;gap:8px;}
.abschluss small{display:block;margin-top:3px;font-size:14px;opacity:.8;}
.abschluss .plus,.abschluss .neu{color:#F2CE79;}
/* Verlauf einer geteilten Liste */
.verlauf-tag{margin:16px 0 4px;font-size:13px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--ton);}
.verlauf-liste{list-style:none;margin:0;padding:0;}
.verlauf-liste li{display:flex;align-items:baseline;gap:10px;padding:9px 0;border-bottom:1px solid var(--linie);}
.verlauf-liste li:last-child{border-bottom:0;}
.verlauf-text{flex:1;min-width:0;line-height:1.4;overflow-wrap:anywhere;}
.verlauf-zeit{flex:none;font-variant-numeric:tabular-nums;}
.verlauf-geraet{font-weight:600;color:var(--ton);}
.verlauf-liste li.verlauf-block{display:block;padding:0 0 10px;}
.verlauf-kopf{display:flex;align-items:baseline;gap:10px;width:100%;min-height:44px;padding:11px 0 4px;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;}
.verlauf-pfeil{flex:none;color:var(--ton);transition:transform .15s;}
.verlauf-kopf[aria-expanded="true"] .verlauf-pfeil{transform:rotate(90deg);}
.verlauf-summe{margin:2px 0 0;line-height:1.45;overflow-wrap:anywhere;}
.verlauf-einzeln{padding-left:12px;border-left:2px solid var(--linie);}
.verlauf-einzeln h4{margin:0;font-size:15px;font-weight:500;color:var(--ton);}
.verlauf-einzeln section + section{margin-top:10px;}
.verlauf-einzeln ul{list-style:none;margin:0;padding:0;}
.verlauf-einzeln li{padding:4px 0;border-bottom:0;}
.verlauf-marke{display:inline-block;margin-left:5px;padding:1px 6px;border:1px solid var(--linie);border-radius:999px;
  font-size:11px;font-weight:600;color:var(--ton);vertical-align:1px;}
/* Startseite: Begrüßung, Zufallsrezept, Schnellzugriff */
.gruss{margin-top:22px;}
.gruss .datum{font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--ton);}
.gruss h1{margin-top:2px;}
.gruss p{margin:4px 0 0;color:var(--ton);}
.wuerfelbox{margin-top:18px;background:var(--wuerfel);color:#fff;border-radius:20px;padding:18px 16px 16px;position:relative;overflow:hidden;
  box-shadow:0 6px 20px color-mix(in srgb,var(--wuerfel) 28%,transparent);}
.wuerfelbox::after{content:"";position:absolute;right:-40px;top:-40px;width:150px;height:150px;border-radius:50%;
  background:radial-gradient(circle,rgba(217,154,27,.35),rgba(217,154,27,0) 70%);pointer-events:none;}
.wuerfelbox h2{color:#fff;font-size:21px;}
.wuerfelkopf{display:flex;justify-content:space-between;align-items:center;gap:10px;position:relative;z-index:1;}
.segment{display:inline-flex;background:rgba(255,255,255,.14);border-radius:999px;padding:3px;flex:none;}
.segment button{border:none;background:transparent;color:#fff;font:inherit;font-size:13.5px;font-weight:600;border-radius:999px;
  min-height:32px;min-width:40px;padding:0 10px;cursor:pointer;}
.segment button.on{background:#fff;color:var(--gruen-tief);}
.chipreihe{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:12px -16px 0;padding:2px 16px;position:relative;z-index:1;}
.chipreihe::-webkit-scrollbar{display:none;}
.chipreihe .chip{flex:none;background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.3);color:#fff;min-height:34px;font-size:13.5px;}
.chipreihe .chip.on{background:var(--honig);border-color:var(--honig);color:#2B2005;}
.vorschlaege{display:grid;gap:10px;margin-top:14px;position:relative;z-index:1;}
.vorschlag{display:block;width:100%;text-align:left;font:inherit;color:var(--tinte);background:var(--karte);border:none;border-radius:14px;
  padding:16px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.12);animation:einwurf .32s cubic-bezier(.2,.8,.3,1.2) both;}
.vorschlag:nth-child(2){animation-delay:.05s;} .vorschlag:nth-child(3){animation-delay:.1s;}
.vorschlag h3{font-size:22px;line-height:1.2;overflow-wrap:anywhere;}
.vorschlag.kompakt{padding:12px 14px;display:flex;align-items:center;gap:12px;}
.vorschlag.kompakt h3{font-size:17px;}
.vorschlag .meta{font-size:13px;color:var(--ton);margin-top:6px;display:flex;gap:6px 12px;flex-wrap:wrap;}
.vorschlag .pfeil{margin-left:auto;color:var(--ton);flex:none;width:20px;height:20px;}
.vorschlag .pfeil svg{width:20px;height:20px;transform:rotate(180deg);}
@keyframes einwurf{from{opacity:0;transform:translateY(10px) rotate(-1.5deg) scale(.97);}to{opacity:1;transform:none;}}
.wuerfelfuss{display:flex;gap:8px;margin-top:12px;position:relative;z-index:1;}
.wuerfelfuss .btn{flex:1;min-height:50px;font-size:16px;}
.wuerfelfuss .btn.hell{background:rgba(255,255,255,.14);color:#fff;flex:0 1 auto;}
.wuerfelfuss .btn svg{width:22px;height:22px;}
.wuerfelfuss .btn.rollt svg{animation:rollen .45s ease;}
@keyframes rollen{50%{transform:rotate(200deg) scale(1.15);}to{transform:rotate(360deg);}}
.wuerfelleer{margin-top:14px;background:rgba(255,255,255,.1);border-radius:14px;padding:16px;font-size:14.5px;position:relative;z-index:1;}
.wuerfelhinweis{font-size:12.5px;color:rgba(255,255,255,.75);margin-top:8px;position:relative;z-index:1;}
.schnell{display:flex;align-items:center;gap:14px;width:100%;margin-top:14px;text-align:left;font:inherit;color:inherit;cursor:pointer;
  background:var(--karte);border:none;border-radius:14px;padding:14px 16px;box-shadow:var(--flaeche);}
.schnell .symbol{width:44px;height:44px;flex:none;border-radius:12px;display:grid;place-items:center;background:var(--zutat-bg);color:var(--zutat-text);}
.schnell .symbol svg{width:24px;height:24px;}
.schnell .text{flex:1;min-width:0;}
.schnell .titel{font-weight:700;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.schnell .unter{font-size:13px;color:var(--ton);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.schnell .zahl{flex:none;min-width:30px;height:30px;padding:0 8px;border-radius:999px;display:grid;place-items:center;
  background:var(--rot);color:#fff;font-weight:700;font-size:14px;font-variant-numeric:tabular-nums;}
.zuletzt{display:flex;gap:10px;overflow-x:auto;scrollbar-width:none;margin:10px -16px 0;padding:2px 16px 6px;scroll-snap-type:x proximity;}
.zuletzt::-webkit-scrollbar{display:none;}
.mini{flex:none;width:158px;min-height:92px;scroll-snap-align:start;display:flex;flex-direction:column;justify-content:space-between;gap:8px;
  text-align:left;font:inherit;color:inherit;cursor:pointer;background:var(--karte);border:none;box-shadow:var(--flaeche);border-radius:14px;padding:12px;}
.mini strong{font-family:var(--schrift-titel);font-weight:600;font-size:16px;line-height:1.25;overflow:hidden;display:-webkit-box;
  -webkit-line-clamp:3;-webkit-box-orient:vertical;overflow-wrap:anywhere;}
.schritte{display:grid;gap:10px;margin-top:16px;}
.schrittkarte{display:flex;gap:14px;align-items:flex-start;background:var(--karte);border:none;box-shadow:var(--flaeche);border-radius:14px;padding:14px 16px;}
.schrittkarte .nr{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--gruen);color:var(--auf-gruen);
  font-family:var(--schrift-titel);font-weight:700;}
.schrittkarte p{margin:2px 0 10px;font-size:14px;color:var(--ton);}
@media (max-width:560px){ .chipreihe,.zuletzt{margin-left:-12px;margin-right:-12px;padding-left:12px;padding-right:12px;} }
@media (min-width:720px){ .vorschlaege.drei{grid-template-columns:repeat(3,1fr);} .vorschlaege.drei .vorschlag.kompakt{align-items:flex-start;} }
/* Rezeptdetail: auf breiten Bildschirmen Zutaten links, Zubereitung rechts */
@media (min-width:1024px){
  .detailraster{display:grid;grid-template-columns:minmax(300px,2fr) 3fr;grid-template-rows:auto 1fr auto;column-gap:18px;
    grid-template-areas:"zut zub" "nw zub" "tags tags";align-items:start;}
  .detailraster .p-zut{grid-area:zut;} .detailraster .p-zub{grid-area:zub;}
  .detailraster .p-nw{grid-area:nw;} .detailraster .p-tags{grid-area:tags;}
  .detailraster .p-zub li{line-height:1.6;}
  .detailraster.ohne-nw{grid-template-rows:auto 1fr;grid-template-areas:"zut zub" "tags zub";}
  .einstellungen{columns:2;column-gap:16px;}
  .einstellungen > h1,.einstellungen > .status,.einstellungen > .changelog{column-span:all;}
  .einstellungen > .gruppe{break-inside:avoid;}
  .formular{max-width:920px;}
}
/* Desktop: Navigation als Seitenleiste links, Inhalt breiter */
@media (min-width:1024px){
  .app{padding-left:var(--seite-b);padding-bottom:40px;}
  .hdr{position:fixed;top:0;bottom:0;left:0;width:var(--seite-b);box-shadow:none;border-right:1px solid var(--linie);
    padding-top:0;}
  .hdr .wrap{flex-direction:column;align-items:stretch;max-width:none;height:100%;padding:22px 14px 18px;gap:0;}
  .brand{margin:0 0 26px 8px;font-size:24px;}
  .tabs{flex:1;flex-direction:column;align-items:stretch;gap:4px;}
  .navbtn,.navbtn.nurIcon{justify-content:flex-start;gap:12px;border:none;border-radius:10px;min-height:46px;padding:0 14px;
    font-size:15px;}
  .navbtn svg{width:20px;height:20px;}
  .navbtn .zahl{margin-left:auto;}
  .plusknopf{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:auto;min-height:46px;margin-bottom:18px;border-radius:10px;font:inherit;font-size:15px;font-weight:700;}
  .plusknopf span{display:inline;}
  .plusknopf:hover{filter:brightness(1.06);}
  .hdr .zurueck.kopf{display:none;}
  .brand.verdeckt{display:inline-flex;}
  main .zurueck.seite{display:inline-flex;margin-top:14px;padding:6px 8px 6px 0;}
  .navbtn.nurIcon{margin-top:auto;}
  .navbtn .seite{display:inline;}
  main.wrap{max-width:1180px;padding:0 36px;}
  .offline{margin-left:0;}
  .toast{left:calc(50% + var(--seite-b) / 2);}
  .karten{grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:20px;}
  .kacheln{grid-template-columns:repeat(auto-fill,minmax(170px,1fr));}
  .listenraster{grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;}
}
@media (max-width:1023px){ .navbtn .seite{display:none;} }
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important;}}
`;

/* ---------- Persistenz (lokal auf dem Geraet, offline verfuegbar) ---------- */
const P = "rezeptkiste-";
const ABGLEICH_ALLE_MS = 30_000;
const ABGLEICH_ZEITLIMIT_MS = 45_000; // großzügig: ein Paket kann mit Titelbildern 1 MB groß sein
function ladeStand() {
  try { return normalisiereStand(JSON.parse(localStorage.getItem(P + "abgleich"))); }
  catch (e) { return leererStand(); }
}
async function ladeAlles() {
  const roh = {};
  for (const key of ["rezepte", "kategorien", "einkauf"]) {
    try { roh[key] = localStorage.getItem(P + key); } catch (e) { roh[key] = null; }
  }
  // Migration: Daten aus aelteren App-Versionen auf das aktuelle Schema heben
  const { daten, unlesbar } = migriereDaten(roh);
  // Unlesbare Eintraege sichern, bevor der naechste Speichervorgang sie ueberschreibt
  // (jeden Inhalt nur einmal, sonst entsteht bei jedem Start eine neue Kopie)
  for (const key of unlesbar) {
    try {
      const praefix = P + key + "-unlesbar-";
      const schonGesichert = Object.keys(localStorage)
        .some(k => k.startsWith(praefix) && localStorage.getItem(k) === roh[key]);
      if (!schonGesichert) localStorage.setItem(praefix + Date.now(), roh[key]);
    } catch (e) {}
  }
  try { localStorage.setItem(P + "version", String(SCHEMA_VERSION)); } catch (e) {}
  return daten;
}
// Gibt false zurück, wenn localStorage voll ist (z. B. wegen vieler Titelbilder)
function speichere(key, wert) {
  try { localStorage.setItem(P + key, JSON.stringify(wert)); return true; }
  catch (e) { console.error("Speichern fehlgeschlagen:", e); return false; }
}
function ladeRezeptAnsicht() {
  try { return normalisiereRezeptAnsicht(JSON.parse(localStorage.getItem(P + "rezeptansicht"))); }
  catch (e) { return normalisiereRezeptAnsicht(null); }
}
function sichereRezeptAnsicht(a) { try { localStorage.setItem(P + "rezeptansicht", JSON.stringify(a)); } catch (e) {} }
function ladeApiKey() { try { return localStorage.getItem(P + "apikey") || ""; } catch (e) { return ""; } }
function sichereApiKey(k) { try { localStorage.setItem(P + "apikey", k); } catch (e) {} }
function ladeOpenAiKey() { try { return localStorage.getItem(P + "openaikey") || ""; } catch (e) { return ""; } }
function sichereOpenAiKey(k) { try { localStorage.setItem(P + "openaikey", k); } catch (e) {} }
function ladeAnbieter() { try { return localStorage.getItem(P + "kiprovider") === "openai" ? "openai" : "anthropic"; } catch (e) { return "anthropic"; } }
function sichereAnbieter(a) { try { localStorage.setItem(P + "kiprovider", a === "openai" ? "openai" : "anthropic"); } catch (e) {} }
// KI-Funktionen an/aus (Standard: an). Die Keys bleiben auch beim Ausschalten gespeichert.
function ladeKiAktiv() { try { return localStorage.getItem(P + "ki") !== "aus"; } catch (e) { return true; } }
function sichereKiAktiv(an) { try { localStorage.setItem(P + "ki", an ? "an" : "aus"); } catch (e) {} }
// „Alles auf einer Seite“ bleibt gemerkt, sonst wird geführt angelegt
function ladeGefuehrt() { try { return localStorage.getItem(P + "anlegen") !== "seite"; } catch (e) { return true; } }
function sichereGefuehrt(an) { try { localStorage.setItem(P + "anlegen", an ? "gefuehrt" : "seite"); } catch (e) {} }
/* Gerätename (früher für den Verlauf, jetzt nur noch Vorschlag für den Namen der Sitzung) */
function ladeGeraetename() { try { return localStorage.getItem(P + "geraetename") || ""; } catch (e) { return ""; } }
/* Sitzungs-Token eines Kontos – wird gesetzt, sobald es eine Anmeldung gibt (noch keine Oberfläche dafür) */
function ladeSitzung() { try { return localStorage.getItem(P + "sitzung") || ""; } catch (e) { return ""; } }
function sichereSitzung(t) { try { if (t) localStorage.setItem(P + "sitzung", t); else localStorage.removeItem(P + "sitzung"); } catch (e) {} }
/* Server für Konto und gemeinsame Listen: aus der Einladung übernommen, sonst der Standard-Worker */
function ladeKontoServer() { try { return localStorage.getItem(P + "kontoserver") || ""; } catch (e) { return ""; } }
function sichereKontoServer(u) { try { if (u) localStorage.setItem(P + "kontoserver", u); else localStorage.removeItem(P + "kontoserver"); } catch (e) {} }
const kontoServer = () => ladeKontoServer() || STANDARD_KONTO_SERVER;
/* Früher stand die Adresse als Sync-Server in den Einstellungen. Wer darüber angemeldet ist, bleibt auf seinem Server. */
(function syncAdresseUebernehmen() {
  try {
    const alt = (localStorage.getItem(P + "syncurl") || "").trim();
    if (alt && ladeSitzung() && !ladeKontoServer()) sichereKontoServer(alt);
    localStorage.removeItem(P + "syncurl");
  } catch (e) {}
})();
const sitzungsGeraet = () => ladeGeraetename() || geraetVorschlag(typeof navigator !== "undefined" ? navigator.userAgent : "");
function ladeZuletzt() {
  try { const j = JSON.parse(localStorage.getItem(P + "zuletzt") || "[]"); return Array.isArray(j) ? j.map(String) : []; }
  catch (e) { return []; }
}
function sichereZuletzt(l) { try { localStorage.setItem(P + "zuletzt", JSON.stringify(l)); } catch (e) {} }
let API_KEY = ladeApiKey();
let OPENAI_KEY = ladeOpenAiKey();
let KI_ANBIETER = ladeAnbieter();
let KI_AKTIV = ladeKiAktiv();
const aktiverKiKey = () => (KI_ANBIETER === "openai" ? OPENAI_KEY : API_KEY);

/* ---------- Darstellung: hell, dunkel oder wie das System ---------- */
const THEMES = [["system", "Wie System"], ["hell", "Hell"], ["dunkel", "Dunkel"]];
function ladeTheme() {
  try { const t = localStorage.getItem(P + "theme"); return t === "hell" || t === "dunkel" ? t : "system"; }
  catch (e) { return "system"; }
}
function sichereTheme(t) { try { localStorage.setItem(P + "theme", t); } catch (e) {} }
// Setzt data-theme am <html> (src/index.html macht das beim Laden schon, damit nichts aufblitzt)
// und passt die Farbe der Statusleiste an den Kopfbereich an.
function istDunkel(t) {
  return t === "dunkel" || (t === "system" && !!window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
}
function wendeThemeAn(t, farbwahl) {
  const root = document.documentElement;
  if (t === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", statusleistenFarbe(farbwahl, istDunkel(t) ? "dunkel" : "hell"));
}

/* ---------- Farben: Hauptfarbe + einzelne Farben (nur auf diesem Gerät) ---------- */
function ladeFarbwahl() {
  try { return normalisiereFarbwahl(JSON.parse(localStorage.getItem(P + "farben") || "null")); }
  catch (e) { return normalisiereFarbwahl(null); }
}
// Speichert die Wahl und das fertige CSS (src/index.html setzt es vor dem App-Start, damit nichts aufblitzt)
function sichereFarbwahl(w) {
  try {
    if (istStandardFarbwahl(w)) {
      localStorage.removeItem(P + "farben"); localStorage.removeItem(P + "farben-css"); localStorage.removeItem(P + "farben-kopf");
    } else {
      localStorage.setItem(P + "farben", JSON.stringify(w));
      localStorage.setItem(P + "farben-css", farbCss(w));
      localStorage.setItem(P + "farben-kopf", JSON.stringify({ hell: statusleistenFarbe(w, "hell"), dunkel: statusleistenFarbe(w, "dunkel") }));
    }
  } catch (e) {}
}
function wendeFarbenAn(w) {
  let el = document.getElementById("rezeptkiste-farben");
  if (!el) { el = document.createElement("style"); el.id = "rezeptkiste-farben"; document.head.appendChild(el); }
  const css = farbCss(w);
  el.textContent = css ? css + "body{background:var(--bg);}" : "";
}

/* ---------- KI-API (Anthropic oder OpenAI, Wahl in den Einstellungen) ---------- */
const KI_ANBIETER_LISTE = [["anthropic", "Anthropic (Claude)"], ["openai", "OpenAI (ChatGPT)"]];
const OPENAI_MODELL = "gpt-6.2-astra";

async function frageKI(content) {
  if (!KI_AKTIV) throw new Error("die KI-Funktionen sind in den Einstellungen ausgeschaltet");
  if (typeof navigator !== "undefined" && !navigator.onLine)
    throw new Error("du bist offline - KI-Funktionen brauchen eine Internetverbindung");
  if (!aktiverKiKey())
    throw new Error("kein API-Key hinterlegt - trag ihn unter Einstellungen ein");
  return KI_ANBIETER === "openai" ? frageOpenAI(content) : frageAnthropic(content);
}

async function frageAnthropic(content) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": API_KEY,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 4000,
      messages: [{ role: "user", content }],
    }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || "API-Fehler");
  return (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n");
}

// Anthropic-Inhaltsblöcke ins OpenAI-Chat-Format übersetzen (PDF als Datei, Text bleibt gleich)
function openAiInhalt(content) {
  if (typeof content === "string") return content;
  return (Array.isArray(content) ? content : []).map(b =>
    b && b.type === "document"
      ? { type: "file", file: { filename: "rezept.pdf", file_data: "data:" + b.source.media_type + ";base64," + b.source.data } }
      : b
  );
}

async function frageOpenAI(content) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": "Bearer " + OPENAI_KEY },
    body: JSON.stringify({
      model: OPENAI_MODELL,
      max_completion_tokens: 4000,
      messages: [{ role: "user", content: openAiInhalt(content) }],
    }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || "API-Fehler");
  const msg = data.choices && data.choices[0] && data.choices[0].message;
  return (msg && msg.content) || "";
}

function parseJsonLoose(text) {
  const clean = text.replace(/```json|```/g, "").trim();
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  return JSON.parse(start >= 0 && end > start ? clean.slice(start, end + 1) : clean);
}

async function generiereTags(rezept) {
  const prompt =
    "Analysiere dieses Rezept und vergib deutsche Schlagwörter. Antworte NUR mit JSON, ohne Markdown, exakt in diesem Format:\n" +
    '{"zutatenTags": ["..."], "kategorieTags": ["..."]}\n\n' +
    'zutatenTags: die Hauptzutaten einzeln als Tag, konkret benannt (z.B. "Hackfleisch Rind", "Paprika", "Zwiebel"), maximal 8. Gewürze, Salz, Öl und Wasser weglassen.\n' +
    'kategorieTags: Küche, Gerichtsart und Eigenschaften (z.B. "italienisch", "vegetarisch", "schnell", "Hauptgericht", "Backen"), maximal 6.\n\n' +
    "Rezept: " + rezept.titel + "\n" +
    "Portionen: " + rezept.portionen + "\n" +
    "Zutaten: " + rezept.zutaten.map(z => [fmtMenge(z.menge), z.einheit, z.name].filter(Boolean).join(" ")).join("; ") + "\n" +
    "Zubereitung: " + rezept.schritte.join(" | ").slice(0, 1500);
  const text = await frageKI(prompt);
  const j = parseJsonLoose(text);
  return {
    zutatenTags: Array.isArray(j.zutatenTags) ? j.zutatenTags.map(String) : [],
    kategorieTags: Array.isArray(j.kategorieTags) ? j.kategorieTags.map(String) : [],
  };
}

// Lebensmitteldatenbank: eigene Datei, damit die App ohne sie startet. Der Service Worker hält sie offline bereit.
let lebensmittelDb = null;
function holeLebensmittel() {
  lebensmittelDb ||= fetch("./naehrwerte.json")
    .then(a => { if (!a.ok) throw new Error("HTTP " + a.status); return a.json(); })
    .then(ladeDatenbank)
    .catch(e => { lebensmittelDb = null; throw e; });
  return lebensmittelDb;
}

// Neue Rezepte ohne Nährwerte bekommen welche aus der Datenbank, bei importierten kommen nur fehlende dazu.
// Vorhandene Werte bleiben unberührt.
// Gibt false zurück, wenn die Datenbank nicht geladen werden konnte.
async function naehrwerteErgaenzen(rezepte) {
  const ohne = rezepte.filter(r => !r.naehrwerte || hatLuecken(r.naehrwerte));
  if (!ohne.length) return true;
  try {
    const db = await holeLebensmittel();
    for (const r of ohne) {
      const berechnet = rechneNaehrwerte(r, db);
      r.naehrwerte = r.naehrwerte ? ergaenzeNaehrwerte(r.naehrwerte, berechnet) : berechnet;
    }
    return true;
  } catch (e) { return false; }
}
const OHNE_NW = " Die Nährwerte konnten nicht berechnet werden.";

async function berechneNaehrwerte(rezept) {
  const prompt =
    "Schaetze die Naehrwerte fuer dieses Rezept so genau wie moeglich. Antworte NUR mit JSON, ohne Markdown, exakt in diesem Format:\n" +
    '{"proPortion":{"kcal":0,"fett":0,"gesaettigt":0,"kohlenhydrate":0,"zucker":0,"eiweiss":0,"ballaststoffe":0,"salz":0},' +
    '"pro100g":{"kcal":0,"fett":0,"gesaettigt":0,"kohlenhydrate":0,"zucker":0,"eiweiss":0,"ballaststoffe":0,"salz":0},"hinweis":""}\n' +
    "kcal als ganze Zahl, alle anderen Werte in Gramm mit maximal einer Nachkommastelle (Punkt als Dezimaltrennzeichen). " +
    "pro100g bezieht sich auf das fertige Gericht. hinweis nur fuellen, wenn die Schaetzung besonders unsicher ist (kurz, deutsch).\n\n" +
    "Rezept: " + rezept.titel + "\n" +
    "Portionen: " + rezept.portionen + "\n" +
    "Zutaten: " + rezept.zutaten.map(z => [fmtMenge(z.menge), z.einheit, z.name].filter(Boolean).join(" ")).join("; ");
  const j = parseJsonLoose(await frageKI(prompt));
  if (!j.proPortion || typeof j.proPortion !== "object") throw new Error("Antwort unvollstaendig");
  return {
    proPortion: j.proPortion,
    pro100g: j.pro100g && typeof j.pro100g === "object" ? j.pro100g : null,
    hinweis: j.hinweis || "",
    stand: Date.now(),
  };
}

const EXTRAKT_PROMPT =
  "Extrahiere das Rezept aus diesem Dokument. Antworte NUR mit JSON, ohne Markdown, exakt in diesem Format:\n" +
  '{"titel":"...","beschreibung":"...","portionen":4,"zutaten":[{"menge":250,"einheit":"g","name":"Mehl"}],"schritte":[{"text":"...","zutaten":[{"menge":100,"einheit":"g","name":"Mehl"}]}],"backform":{"typ":"","mass":""},"zeiten":{"arbeit":15,"koch":30,"gesamt":45}}\n' +
  "Regeln: menge als Zahl mit Punkt als Dezimaltrennzeichen oder null, wenn keine Menge angegeben ist. " +
  'einheit leer lassen bei Stueckzahlen (z.B. 2 Eier -> menge 2, einheit "", name "Eier"). ' +
  "schritte als einzelne, vollstaendige Zubereitungsschritte, der Text vollstaendig in text. " +
  "zutaten je Schritt: nur was in diesem Schritt neu dazukommt, name genau wie in der Zutatenliste, menge nur der Anteil fuer diesen Schritt (null, wenn unklar); leere Liste, wenn nichts dazukommt. " +
  'backform.typ: "rund", "springform", "kasten" oder "blech", falls das Rezept eine Backform nennt, sonst leer; ' +
  "backform.mass: Durchmesser bzw. Laenge in cm als Zahl (ohne Einheit), sonst leer. " +
  "zeiten in Minuten als Zahl (arbeit = Arbeits-/Vorbereitungszeit, koch = Koch-/Backzeit, gesamt = Gesamtdauer), null wenn nicht genannt. Alles auf Deutsch.";

function dateiZuBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1]);
    r.onerror = () => rej(new Error("Datei konnte nicht gelesen werden"));
    r.readAsDataURL(file);
  });
}

async function extrahiereAusPdf(file) {
  const base64 = await dateiZuBase64(file);
  const text = await frageKI([
    { type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } },
    { type: "text", text: EXTRAKT_PROMPT },
  ]);
  return normalisiereImport(parseJsonLoose(text));
}

// Liefert alle Rezepte der Datei als Liste (eine XML kann mehrere Rezepte enthalten).
async function extrahiereAusXml(file) {
  const text = await file.text();
  // Lokaler Parser hat Vorrang – laeuft ohne API, also auch offline.
  // Alles Brauchbare (Titel ODER mindestens eine benannte Zutat) wird direkt uebernommen.
  const lokal = parseXmlRezepte(text).filter(r => r.titel.trim() || r.zutaten.some(z => z.name.trim()));
  if (lokal.length) {
    // Große Bilder aus der Datei wie ein ausgewähltes Foto verkleinern, damit der Speicher nicht vollläuft
    for (const r of lokal) {
      if (r.bild && r.bild.length > BILD_MAX_ZEICHEN) {
        try { r.bild = await bildVerkleinern(await (await fetch(r.bild)).blob()); }
        catch (e) { r.bild = ""; } // Rezept trotzdem übernehmen, nur ohne Bild
      }
    }
    return lokal;
  }
  // Nur wenn lokal gar nichts erkannt wurde UND ein API-Key hinterlegt ist, hilft die KI aus.
  if (!KI_AKTIV) {
    throw new Error("Diese XML konnte nicht gelesen werden. Prüfe das Format.");
  }
  if (!aktiverKiKey()) {
    throw new Error("Diese XML konnte lokal nicht gelesen werden und es ist kein API-Key hinterlegt. Prüfe das Format oder trag unter Einstellungen einen API-Key ein.");
  }
  const antwort = await frageKI(EXTRAKT_PROMPT + "\n\nXML-Inhalt:\n" + text.slice(0, 12000));
  return [normalisiereImport(parseJsonLoose(antwort))];
}

/* ---------- Gemeinsame Liste (Live-Sync): Server-Anfragen ---------- */
function syncBasis(url) { return String(url || "").trim().replace(/\/+$/, ""); }

// Gemeinsame Listen gibt es nur angemeldet: jede Anfrage trägt die Sitzung, der Server
// trägt das Konto als Urheber in den Verlauf ein. 401 heißt: Sitzung ungültig → abmelden.
// Ohne Zeitlimit kann eine Anfrage bei schlechtem Netz ewig hängen und den Abgleich blockieren.
const SYNC_ZEITLIMIT_MS = 10000;
async function syncAnfrage(url, pfad, options) {
  const headers = { "Content-Type": "application/json" };
  const sitzung = ladeSitzung();
  if (sitzung) headers.Authorization = "Bearer " + sitzung;
  const abbruch = new AbortController();
  const wecker = setTimeout(() => abbruch.abort(), SYNC_ZEITLIMIT_MS);
  try {
    const res = await fetch(syncBasis(url) + pfad, { headers, signal: abbruch.signal, ...options });
    if (!res.ok) {
      const fehler = new Error(res.status === 401 ? "Anmeldung nötig" : "Server antwortet mit Status " + res.status);
      fehler.status = res.status;
      throw fehler;
    }
    return await res.json(); // await: das Zeitlimit gilt auch für die Antwort selbst
  } catch (e) {
    if (abbruch.signal.aborted) throw new Error("Zeitüberschreitung");
    throw e;
  } finally {
    clearTimeout(wecker);
  }
}
const mitGeraet = (daten) => JSON.stringify(daten);
const erstelleListe = (url, artikel) =>
  syncAnfrage(url, "/api/listen", { method: "POST", body: mitGeraet({ artikel }) });
const holeListe = (url, id) =>
  syncAnfrage(url, "/api/listen/" + encodeURIComponent(id));
const sendeOps = (url, id, ops) =>
  syncAnfrage(url, "/api/listen/" + encodeURIComponent(id) + "/ops", { method: "POST", body: mitGeraet({ ops }) });
const holeVerlauf = (url, id, vor) =>
  syncAnfrage(url, "/api/listen/" + encodeURIComponent(id) + "/historie?limit=50" + (vor ? "&vor=" + encodeURIComponent(vor) : ""));
const holeStatistik = (url, id) =>
  syncAnfrage(url, "/api/listen/" + encodeURIComponent(id) + "/statistik");

/* ---------- Eigene Einkaufsstatistik ----------
   Hängt an der Person, nicht an der Liste. Geteilte Listen schreibt der Server dem Konto gut;
   eigene Listen zählt das Gerät und schickt seine Summen ans Konto. Was gelöschte oder inzwischen
   geteilte Listen gezählt haben, bleibt in `zeilen`.
     { geraet, konto, zeilen, gesendet }  konto = zu wem die Zählung gehört, gesendet = Streuwert */
const ladeGeraeteStatistik = () => {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(P + "statistik")); } catch (e) {}
  if (s && s.geraet && Array.isArray(s.zeilen)) return s;
  s = { geraet: uid(), konto: null, zeilen: [], gesendet: "" };
  sichereGeraeteStatistik(s);
  return s;
};
function sichereGeraeteStatistik(s) { try { localStorage.setItem(P + "statistik", JSON.stringify(s)); } catch (e) {} }
const statistikAufheben = (zeilen) => {
  if (!zeilen.length) return;
  const s = ladeGeraeteStatistik();
  sichereGeraeteStatistik({ ...s, zeilen: zeilenZusammenfassen([...s.zeilen, ...zeilen]) });
};
/** Alles, was dieses Gerät für eigene Listen gezählt hat, auch für schon gelöschte. */
const geraeteZeilen = (einkauf) => zeilenZusammenfassen([
  ...ladeGeraeteStatistik().zeilen, ...(einkauf.listen || []).flatMap(l => (l.statistik ? l.statistik.zeilen : [])),
]);
/** Gleicht mit dem Konto ab und liefert die Zeilen des Kontos über alle Listen und Geräte. */
async function meineStatistik(url, einkauf, setEinkauf) {
  const s = ladeGeraeteStatistik();
  const zeilen = geraeteZeilen(einkauf);
  const wert = streuwert(JSON.stringify(zeilen));
  try {
    const antwort = await syncAnfrage(url, "/api/statistik", s.konto && s.gesendet === wert ? {}
      : { method: "POST", body: JSON.stringify({ geraet: s.geraet, konto: s.konto, zeilen }) });
    // Auf dem Gerät gehört die Zählung jemand anderem (seit dem letzten Mal umgemeldet)
    if (s.konto && antwort.konto !== s.konto) throw Object.assign(new Error("anderes Konto"), { status: 409 });
    // Neu lesen: während der Anfrage kann eine Liste gelöscht worden sein
    sichereGeraeteStatistik({ ...ladeGeraeteStatistik(), konto: antwort.konto, gesendet: wert });
    return antwort.zeilen;
  } catch (e) {
    if (e.status !== 409) throw e;
    // Die bisherige Zählung liegt schon beim anderen Konto, hier beginnt eine neue
    sichereGeraeteStatistik({ geraet: uid(), konto: null, zeilen: [], gesendet: "" });
    setEinkauf(prev => ({ ...prev, listen: prev.listen.map(l => ({ ...l, statistik: null })) }));
    return meineStatistik(url, { listen: [] }, setEinkauf);
  }
}

/* ---------- Kochstatistik und Level ----------
   Gekochtes und angelegte Rezepte merkt sich das Gerät (server/aktivitaet.mjs) und gleicht sie mit
   dem Konto ab, wenn auch die Rezepte abgeglichen werden. Punkte berechnet level.mjs daraus. */
function ladeLevelAktiv() { try { return localStorage.getItem(P + "level") !== "aus"; } catch (e) { return true; } }
function sichereLevelAktiv(an) { try { localStorage.setItem(P + "level", an ? "an" : "aus"); } catch (e) {} }
const ladeAktivitaet = () => {
  try { return normalisiereAktivitaet(JSON.parse(localStorage.getItem(P + "aktivitaet"))); } catch (e) { return leereAktivitaet(); }
};
/** Zuletzt vom Konto geladene Einkaufszahlen je Monat, damit das Level auch offline stimmt. */
const ladeEinkaufMonate = () => {
  try { return JSON.parse(localStorage.getItem(P + "einkauf-monate")) || {}; } catch (e) { return {}; }
};
const AKTIVITAET_PAKET = 200; // wie MAX_EINTRAEGE in worker/aktivitaet.mjs
const AKTIVITAET_ALLE_MS = 60 * 1000;

function useAktivitaet({ geladen, rezepte, einkauf, setEinkauf, sitzung, mitKonto, server, online, seite, pruefeAbmeldung }) {
  const [akt, setAkt] = useState(ladeAktivitaet);
  const [kontoMonate, setKontoMonate] = useState(ladeEinkaufMonate);
  const ungesichert = useRef(null);
  const laeuft = useRef(false);
  const zuletzt = useRef(0);
  const aktuell = useRef({});
  aktuell.current = { rezepte, einkauf, sitzung };

  // Frisch lesen: ein zweiter Tab kann inzwischen geschrieben haben
  const lesen = () => ungesichert.current || ladeAktivitaet();
  const aendern = (fn) => {
    const alt = lesen(), neu = fn(alt);
    if (neu === alt) return alt;
    try { localStorage.setItem(P + "aktivitaet", JSON.stringify(neu)); ungesichert.current = null; }
    catch (e) { ungesichert.current = neu; }
    setAkt(neu);
    return neu;
  };

  const eintraegeAbgleichen = async () => {
    const anfrage = (body) => syncAnfrage(server, "/api/aktivitaet", body ? { method: "POST", body: JSON.stringify(body) } : {});
    try {
      for (let paket; (paket = lesen()).offen.length;) {
        const zeilen = paket.offen.slice(0, AKTIVITAET_PAKET).map(k => paket.eintraege[k]);
        const { konto } = await anfrage({ konto: paket.konto, eintraege: zeilen });
        aendern(a => gesendet(a, konto, zeilen));
      }
      const { konto, eintraege } = await anfrage();
      if (lesen().konto && lesen().konto !== konto) throw Object.assign(new Error("anderes Konto"), { status: 409 });
      aendern(a => vomKonto(a, konto, eintraege));
    } catch (e) {
      if (e.status !== 409) throw e;
      // Die Einträge gehören zu einem anderen Konto, hier beginnt eine neue Zählung (nächster Abgleich)
      aendern(a => rezepteErgaenzen(nurUngesendetes(a), aktuell.current.rezepte));
      zuletzt.current = 0;
    }
  };
  const abgleichen = async () => {
    if (laeuft.current) return;
    laeuft.current = true;
    zuletzt.current = Date.now();
    const token = sitzung;
    try {
      const zeilen = await meineStatistik(server, aktuell.current.einkauf, setEinkauf);
      if (aktuell.current.sitzung === token) {
        const monate = einkaufJeMonat(zeilen);
        try { localStorage.setItem(P + "einkauf-monate", JSON.stringify(monate)); } catch (e) {}
        setKontoMonate(monate);
        if (mitKonto) await eintraegeAbgleichen();
      }
    } catch (e) { pruefeAbmeldung(e); }
    laeuft.current = false;
  };

  useEffect(() => { if (geladen) aendern(a => rezepteErgaenzen(a, rezepte)); }, [geladen, rezepte]);
  useEffect(() => {
    if (!geladen || !sitzung || !online) return;
    if (!(mitKonto && akt.offen.length) && Date.now() - zuletzt.current < AKTIVITAET_ALLE_MS) return;
    const t = setTimeout(abgleichen, 1500);
    return () => clearTimeout(t);
  }, [geladen, sitzung, online, mitKonto, server, akt.offen.length, seite]);
  useEffect(() => {
    const andererTab = (e) => { if (e.key === P + "aktivitaet") setAkt(ladeAktivitaet()); };
    window.addEventListener("storage", andererTab);
    return () => window.removeEventListener("storage", andererTab);
  }, []);

  const monate = useMemo(() => groessereMonate(kontoMonate, einkaufJeMonat(geraeteZeilen(einkauf))), [kontoMonate, einkauf]);
  const level = useMemo(() => levelStand(akt, monate), [akt, monate]);
  return {
    akt, level, aendern,
    /** Merkt „heute gekocht“. null, wenn das Rezept heute schon gezählt ist. */
    gekocht: (rezept) => {
      const alt = lesen();
      if (istGekocht(alt, rezept.id, tagVon())) return null;
      const neu = aendern(a => kochenMerken(a, rezept));
      const gericht = kochstatistik(neu).gerichte.find(g => g.id === rezept.id);
      return { anzahl: gericht.anzahl, ...fortschrittZwischen(levelStand(alt, monate), levelStand(neu, monate)) };
    },
    nichtGekocht: (rezept) => { aendern(a => kochenMerken(a, rezept, Date.now(), false)); },
  };
}
const aufstiegText = (f) => [
  ...f.kategorien.filter(k => k.aufstieg).map(k => k.name + ": " + RAENGE[k.rang].name + " erreicht"),
  ...(f.level ? ["Level " + f.level + " erreicht"] : []),
].join(" · ");

/* ---------- Titelbild verkleinern ----------
   Foto (oft mehrere MB) -> JPEG mit höchstens BILD_MAX_KANTE px an der längsten Kante.
   Reicht das nicht für BILD_MAX_ZEICHEN, wird stärker komprimiert und weiter verkleinert. */
function ladeBildElement(file) {
  return new Promise((ok, fehler) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); fehler(new Error("Bild konnte nicht gelesen werden")); };
    img.src = url;
  });
}
async function bildVerkleinern(file) {
  if (!file || !/^image\//.test(file.type || "image/")) throw new Error("Das ist keine Bilddatei");
  const img = await ladeBildElement(file);
  let kante = BILD_MAX_KANTE;
  for (let versuch = 0; versuch < 6; versuch++) {
    const { breite, hoehe } = bildMasse(img.naturalWidth, img.naturalHeight, kante);
    const c = document.createElement("canvas");
    c.width = breite; c.height = hoehe;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; // transparente PNGs bekommen weißen statt schwarzen Hintergrund
    ctx.fillRect(0, 0, breite, hoehe);
    ctx.drawImage(img, 0, 0, breite, hoehe);
    for (const q of [0.78, 0.66, 0.55]) {
      const daten = c.toDataURL("image/jpeg", q);
      if (daten.length <= BILD_MAX_ZEICHEN && istBildDaten(daten)) return daten;
    }
    kante = Math.round(kante * 0.75);
  }
  throw new Error("Bild ließ sich nicht klein genug rechnen");
}

/* ---------- Teilen & Backup ---------- */
function rezeptAlsText(r) {
  const kopf = r.titel + "\n" + r.portionen + " Portionen"
    + (formLabel(r.backform) ? " · " + formLabel(r.backform) : "")
    + (zeitTeile(r).length ? "\n" + zeitTeile(r).join(" · ") : "");
  const z = r.zutaten.map(x => "- " + [fmtMenge(x.menge), x.einheit, x.name].filter(Boolean).join(" ")).join("\n");
  const s = r.schritte.map((x, i) => (i + 1) + ". " + x).join("\n");
  return kopf + (r.beschreibung ? "\n" + r.beschreibung : "")
    + "\n\nZutaten:\n" + z + "\n\nZubereitung:\n" + s + "\n\n– geteilt aus der Rezeptkiste";
}

function jsonDatei(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  try { return new File([blob], name, { type: "application/json" }); } catch (e) { return blob; }
}

async function teileInhalt({ titel, text, dateiName, daten }) {
  const datei = jsonDatei(daten, dateiName);
  try {
    if (navigator.canShare && typeof File !== "undefined" && datei instanceof File
        && navigator.canShare({ files: [datei] })) {
      await navigator.share({ title: titel, text, files: [datei] });
      return "Geteilt.";
    }
    if (navigator.share) {
      await navigator.share({ title: titel, text });
      return "Geteilt.";
    }
  } catch (e) {
    if (e && e.name === "AbortError") return null; // Nutzer hat den Teilen-Dialog geschlossen
  }
  const url = URL.createObjectURL(datei);
  const a = document.createElement("a");
  a.href = url; a.download = dateiName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "Als Datei gespeichert – verschick sie z.B. per Messenger, der Empfänger importiert sie in seiner Rezeptkiste.";
}

function rezeptZuFormular(r) {
  const n = normalisiereRezept(r);
  return {
    ...n,
    zutaten: n.zutaten.length
      ? n.zutaten.map(z => ({ ...z, menge: z.menge !== null && z.menge !== undefined ? fmtMenge(z.menge) : "" }))
      : [leereZutat()],
    schritte: n.schritte.length ? n.schritte : [""],
  };
}

/* ---------- Kleine Bausteine ---------- */
function Sterne({ wert = 0, onChange, klein }) {
  return (
    <span className={"sterne" + (klein ? " klein" : "")} aria-label={"Bewertung: " + wert + " von 5"}>
      {[1, 2, 3, 4, 5].map(i => (
        <button key={i} type="button" tabIndex={onChange ? 0 : -1}
          className={i <= wert ? "an" : ""}
          onClick={onChange ? () => onChange(i === wert ? 0 : i) : undefined}
          title={onChange ? i + " Sterne" : undefined}>★</button>
      ))}
    </span>
  );
}

function TagListe({ rezept, entfernbar, onEntfernen }) {
  const gruppen = [
    ["eigene", rezept.kategorien || []],
    ["kat", rezept.kategorieTags || []],
    ["zutat", rezept.zutatenTags || []],
  ];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
      {gruppen.map(([cls, liste]) => liste.map(t => (
        <span key={cls + t} className={"tag " + cls}>
          {t}
          {entfernbar && cls !== "eigene" && (
            <button type="button" title="Tag entfernen" onClick={() => onEntfernen(cls, t)}>×</button>
          )}
        </span>
      )))}
    </div>
  );
}

/* ---------- Icons (Strichzeichnungen, erben die Textfarbe) ---------- */
const ICONS = {
  buch: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8 7.5h8M8 11h5",
  korb: "M3 9h18l-1.8 10.2a2 2 0 0 1-2 1.8H6.8a2 2 0 0 1-2-1.8zM8 9l3.5-6M16 9l-3.5-6M9 13.5v3.5M15 13.5v3.5",
  plus: "M12 5v14M5 12h14",
  haus: "M3 10.5L12 3l9 7.5M5.5 8.5V20a1 1 0 0 0 1 1H10v-6h4v6h3.5a1 1 0 0 0 1-1V8.5",
  wuerfel: "M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM8.5 7.6a.9.9 0 1 0 0 1.8a.9.9 0 1 0 0-1.8M15.5 7.6a.9.9 0 1 0 0 1.8a.9.9 0 1 0 0-1.8M12 11.1a.9.9 0 1 0 0 1.8a.9.9 0 1 0 0-1.8M8.5 14.6a.9.9 0 1 0 0 1.8a.9.9 0 1 0 0-1.8M15.5 14.6a.9.9 0 1 0 0 1.8a.9.9 0 1 0 0-1.8",
  stift: "M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4",
  zurueck: "M15 5l-7 7 7 7",
  import: "M12 3v12M7 10l5 5 5-5M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17",
  kamera: "M4 8h3l1.6-2.4A1.5 1.5 0 0 1 9.9 5h4.2a1.5 1.5 0 0 1 1.3.6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 16.5a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7",
  uhr: "M12 21a9 9 0 1 0 0-18a9 9 0 1 0 0 18zM12 7v5l3 2",
  bild: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 16l5-5 4 4 3-3 6 6M15.5 8.5a1 1 0 1 0 0 .01",
  balken: "M4 20V11M10 20V4M16 20v-6M3 20h18M21 20v-3",
  info: "M12 21a9 9 0 1 0 0-18a9 9 0 1 0 0 18zM12 11v5M12 8h.01",
  funken: "M10 4l1.8 5.2L17 11l-5.2 1.8L10 18l-1.8-5.2L3 11l5.2-1.8zM18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z",
  punkte: "M5 12h.01M12 12h.01M19 12h.01",
  leute: "M9 11a3.5 3.5 0 1 0 0-7a3.5 3.5 0 1 0 0 7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.3a6.5 6.5 0 0 1 3.5 5.7",
  ansicht: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  archiv: "M4 5h16v4H4zM5.5 9v10h13V9M10 13h4",
  leeren: "M4 7h16M4 12h10M4 17h6M16 15l5 5M21 15l-5 5",
  papierkorb: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6",
  zahnrad: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.4 7.4 0 0 1-1.8 1l-.3 2h-4l-.3-2a7.4 7.4 0 0 1-1.8-1l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-3L3 9.3l2-3.4 1.9.7a7.4 7.4 0 0 1 1.8-1l.3-2h4l.3 2a7.4 7.4 0 0 1 1.8 1l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 3z",
};
function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={ICONS[name]} /></svg>
  );
}

/* ---------- Startseite ---------- */
const TAGESNAME = new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long" });

/* Fortschritt zum nächsten Gesamtlevel */
function LevelRing({ stand, gross }) {
  return (
    <svg className="levelring" viewBox="0 0 100 100" width={gross ? 104 : 52} height={gross ? 104 : 52} aria-hidden="true">
      <circle className="spur" cx="50" cy="50" r="43" />
      {stand.anteil > 0 && <circle className="stand" cx="50" cy="50" r="43" pathLength="100" transform="rotate(-90 50 50)"
        strokeDasharray={stand.anteil * 100 + " 200"} />}
      <text x="50" y="63" fontSize="36">{stand.level}</text>
    </svg>
  );
}
const punkteBisLevel = (l) => "Noch " + l.fehlt.toLocaleString("de-DE") + (l.fehlt === 1 ? " Punkt" : " Punkte") + " bis Level " + (l.level + 1);

function LevelKarte({ level, onClick }) {
  const beste = level.kategorien.reduce((a, b) => (b.rang > a.rang ? b : a));
  return (
    <button className="schnell" onClick={onClick}>
      <LevelRing stand={level} />
      <span className="text">
        <span className="titel" style={{ display: "block" }}>Level {level.level}</span>
        <span className="unter" style={{ display: "block" }}>{punkteBisLevel(level)}</span>
      </span>
      <Emblem rang={beste.rang} kategorie={beste.id} groesse={42} />
    </button>
  );
}

function StartView({ kiAktiv, rezepte, start, setStart, einkauf, zuletzt, oeffnen, zurListe, neu, importieren, zumEinkauf, level, zumLevel }) {
  const jetzt = new Date();
  const { gruss, frage } = begruessung(jetzt.getHours());
  const tags = useMemo(() => haeufigeTags(rezepte, 10), [rezepte]);
  const [rollt, setRollt] = useState(false);

  const wuerfeln = (aenderung = {}) => {
    const neuerStand = { ...start, ...aenderung };
    const auswahl = zufallsRezepte(rezepte, {
      anzahl: neuerStand.anzahl, tags: neuerStand.tags,
      // Beim reinen Neu-Würfeln das Gezeigte möglichst nicht wiederholen
      ausser: Object.keys(aenderung).length ? [] : start.ids,
    });
    setStart({ ...neuerStand, ids: auswahl.map(r => r.id), wurf: (start.wurf || 0) + 1 });
  };
  useEffect(() => { if (rezepte.length && !start.wurf) wuerfeln(); }, [rezepte.length]);

  const kopf = (
    <section className="gruss">
      <div className="datum">{TAGESNAME.format(jetzt)}</div>
      <h1>{gruss}!</h1>
      <p>{rezepte.length ? frage : "Schön, dass du da bist."}</p>
    </section>
  );

  if (!rezepte.length) {
    const schritt = (nr, titel, text, knopf) => (
      <div className="schrittkarte">
        <span className="nr">{nr}</span>
        <div><h3>{titel}</h3><p>{text}</p>{knopf}</div>
      </div>
    );
    return (
      <div>
        {kopf}
        <div className="panel">
          <h2>Willkommen in deiner Rezeptkiste</h2>
          <p className="klein ton" style={{ margin: "6px 0 0" }}>
            Hier sammelst du deine Rezepte, kochst Schritt für Schritt und schreibst die Einkaufsliste nebenbei.
            Sobald ein paar Rezepte drin sind, schlägt dir die Startseite vor, was du heute kochen könntest.
          </p>
        </div>
        <div className="schritte">
          {schritt(1, "Erstes Rezept anlegen", kiAktiv ? "Zutaten und Schritte eintippen, Schlagwörter vergibt die App." : "Zutaten und Schritte eintippen.",
            <button className="btn primaer" onClick={neu}>+ Rezept anlegen</button>)}
          {schritt(2, "Oder importieren", kiAktiv ? "Ein PDF oder eine XML-Datei einlesen, du prüfst nur noch." : "Eine XML-Datei einlesen, du prüfst nur noch.",
            <button className="btn leise" onClick={importieren}>Rezept importieren</button>)}
          {schritt(3, "Einkaufen", "Aus Rezepten eine Einkaufsliste machen und sie mit anderen teilen.",
            <button className="btn leise" onClick={() => zumEinkauf()}>Zur Einkaufsliste</button>)}
        </div>
      </div>
    );
  }

  const vorschlaege = (start.ids || []).map(id => rezepte.find(r => r.id === id)).filter(Boolean);
  const passend = start.tags.length
    ? rezepte.filter(r => start.tags.every(t => alleTagsVon(r).includes(t))).length
    : rezepte.length;
  const toggleTag = (t) => wuerfeln({ tags: start.tags.includes(t) ? start.tags.filter(x => x !== t) : [...start.tags, t] });
  const nochmal = () => {
    setRollt(false);
    requestAnimationFrame(() => setRollt(true));
    wuerfeln();
  };
  const meta = (r) => {
    const teile = [r.portionen + (r.portionen === 1 ? " Portion" : " Portionen"), r.zutaten.length + " Zutaten"];
    if (gesamtDauer(r)) teile.unshift(fmtDauer(gesamtDauer(r)));
    if (r.schritte.length) teile.push(r.schritte.length + (r.schritte.length === 1 ? " Schritt" : " Schritte"));
    return teile;
  };
  const einzeln = start.anzahl === 1;
  const offeneListen = offeneEinkaufslisten(einkauf);
  const verlauf = zuletzt.map(id => rezepte.find(r => r.id === id)).filter(Boolean).slice(0, 6);

  return (
    <div>
      {kopf}
      {level && <LevelKarte level={level} onClick={zumLevel} />}

      <section className="wuerfelbox" aria-labelledby="wuerfel-titel">
        <div className="wuerfelkopf">
          <h2 id="wuerfel-titel">Was koche ich heute?</h2>
          <div className="segment" role="group" aria-label="Anzahl Vorschläge">
            {[1, 3].map(n => (
              <button key={n} className={start.anzahl === n ? "on" : ""} aria-pressed={start.anzahl === n}
                onClick={() => start.anzahl !== n && wuerfeln({ anzahl: n })}>{n === 1 ? "1 Idee" : "3 Ideen"}</button>
            ))}
          </div>
        </div>

        {tags.length > 0 && (
          <div className="chipreihe" role="group" aria-label="Nach Schlagwort filtern">
            {tags.map(t => (
              <button key={t} className={"chip" + (start.tags.includes(t) ? " on" : "")}
                aria-pressed={start.tags.includes(t)} onClick={() => toggleTag(t)}>{t}</button>
            ))}
          </div>
        )}

        {vorschlaege.length ? (
          <div className={"vorschlaege" + (einzeln ? "" : " drei")} key={start.wurf}>
            {vorschlaege.map(r => einzeln ? (
              <button key={r.id} className="vorschlag" onClick={() => oeffnen(r.id)}>
                {r.bild && <img className="vorschlagbild" src={r.bild} alt="" />}
                <h3>{r.titel}</h3>
                {r.bewertung > 0 && <div style={{ marginTop: 4 }}><Sterne wert={r.bewertung} klein /></div>}
                {r.beschreibung && (
                  <p className="klein ton" style={{ margin: "8px 0 0", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                    {r.beschreibung}
                  </p>
                )}
                <div className="meta">{meta(r).map(m => <span key={m}>{m}</span>)}</div>
                <div style={{ marginTop: 10 }}>
                  <TagListe rezept={{
                    kategorien: (r.kategorien || []).slice(0, 2),
                    kategorieTags: (r.kategorieTags || []).slice(0, 3),
                    zutatenTags: (r.zutatenTags || []).slice(0, 2),
                  }} />
                </div>
              </button>
            ) : (
              <button key={r.id} className="vorschlag kompakt" onClick={() => oeffnen(r.id)}>
                <span style={{ minWidth: 0 }}>
                  <h3>{r.titel}</h3>
                  <span className="meta" style={{ marginTop: 3 }}>{meta(r).slice(0, 2).map(m => <span key={m}>{m}</span>)}</span>
                </span>
                <span className="pfeil"><Icon name="zurueck" /></span>
              </button>
            ))}
          </div>
        ) : (
          <div className="wuerfelleer">
            {start.tags.length
              ? <>Kein Rezept trägt {start.tags.length > 1 ? "alle gewählten Schlagwörter" : "das Schlagwort „" + start.tags[0] + "“"}.{" "}
                  <button className="btn leise" style={{ marginTop: 10, display: "flex" }} onClick={() => wuerfeln({ tags: [] })}>Filter zurücksetzen</button></>
              : "Tipp auf „Neu würfeln“, dann schlägt dir die Kiste etwas vor."}
          </div>
        )}

        <div className="wuerfelfuss">
          <button className={"btn honig" + (rollt ? " rollt" : "")} onClick={nochmal}
            disabled={!passend || (passend <= start.anzahl && vorschlaege.length > 0)}
            onAnimationEnd={() => setRollt(false)}>
            <Icon name="wuerfel" />Neu würfeln
          </button>
          {einzeln && vorschlaege[0] && (
            <button className="btn hell" onClick={() => oeffnen(vorschlaege[0].id)}>Ansehen</button>
          )}
        </div>
        {passend > 0 && passend <= start.anzahl && (
          <div className="wuerfelhinweis">
            {passend === 1 ? "Nur ein Rezept passt" : "Nur " + passend + " Rezepte passen"}
            {start.tags.length ? " zu diesem Filter." : ". Je mehr Rezepte in der Kiste, desto mehr Abwechslung."}
          </div>
        )}
      </section>

      {offeneListen.map(l => {
        const offen = l.artikel.filter(a => !a.checked);
        return (
          <button key={l.id} className="schnell" onClick={() => zumEinkauf(l.id)}>
            <span className="symbol"><Icon name="korb" /></span>
            <span className="text">
              <span className="titel" style={{ display: "block" }}>{l.name}</span>
              <span className="unter" style={{ display: "block" }}>{offen.slice(0, 5).map(a => a.name).join(" · ")}{offen.length > 5 ? " …" : ""}</span>
            </span>
            <span className="zahl" aria-label={offen.length + " offen"}>{offen.length}</span>
          </button>
        );
      })}

      {verlauf.length > 0 && (
        <section style={{ marginTop: 24 }}>
          <div className="zeile" style={{ justifyContent: "space-between" }}>
            <h2>Zuletzt angesehen</h2>
            <button className="zurueck" style={{ padding: "8px 0" }} onClick={zurListe}>Alle Rezepte</button>
          </div>
          <div className="zuletzt">
            {verlauf.map(r => (
              <button key={r.id} className="mini" onClick={() => oeffnen(r.id)}>
                <strong>{r.titel}</strong>
                {r.bewertung > 0 ? <Sterne wert={r.bewertung} klein /> : <span className="klein ton">{r.zutaten.length} Zutaten</span>}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------- Zeitangaben ---------- */
/* "Gesamt 45 Min.", "Arbeitszeit 15 Min.", "Koch-/Backzeit 30 Min." – nur was bekannt ist */
function zeitAngaben(r) {
  const z = normalisiereZeiten(r.zeiten);
  const g = gesamtDauer(r);
  return [["Gesamt", g], ["Arbeitszeit", z.arbeit], ["Koch-/Backzeit", z.koch]]
    .filter(([, m]) => m).map(([label, m]) => [label, fmtDauer(m)]);
}
const zeitTeile = (r) => zeitAngaben(r).map(([label, wert]) => label + " " + wert);
function Dauer({ rezept }) {
  const g = gesamtDauer(rezept);
  return g ? <span className="dauer" title="Gesamtdauer"><Icon name="uhr" />{fmtDauer(g)}</span> : null;
}

/* ---------- Übersicht ---------- */
/* Titelbild oder, wenn keins da ist, ein ruhiger Platzhalter */
function RezeptBild({ rezept, className }) {
  return rezept.bild
    ? <img className={className} src={rezept.bild} alt="" loading="lazy" decoding="async" />
    : <span className={className + " ohne"} aria-hidden="true">🍲</span>;
}

function ListeView({ kiAktiv, rezepte, oeffnen, neu, importieren, ansicht, setAnsicht, filter, setFilter }) {
  const { suche, filterAuf, aktiveTags } = filter;
  const feldSetzen = (feld) => (wert) => setFilter(f => ({ ...f, [feld]: typeof wert === "function" ? wert(f[feld]) : wert }));
  const setSuche = feldSetzen("suche"), setFilterAuf = feldSetzen("filterAuf"), setAktiveTags = feldSetzen("aktiveTags");
  const [menue, setMenue] = useState(false);
  useEffect(() => {
    if (!menue) return;
    const esc = (e) => { if (e.key === "Escape") setMenue(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [menue]);
  const einstellen = (felder) => setAnsicht({ ...ansicht, ...felder });
  const alsKachel = ansicht.ansicht !== "liste";
  // Platzhalter nur, wenn überhaupt Bilder im Spiel sind – sonst bleiben die Karten schlank
  const mitBildern = ansicht.bilder && rezepte.some(r => r.bild);

  const alleTags = useMemo(() => {
    const eigene = new Set(), kat = new Set(), zutat = new Set();
    for (const r of rezepte) {
      (r.kategorien || []).forEach(t => eigene.add(t));
      (r.kategorieTags || []).forEach(t => kat.add(t));
      (r.zutatenTags || []).forEach(t => zutat.add(t));
    }
    const s = (x) => [...x].sort((a, b) => a.localeCompare(b, "de"));
    return { eigene: s(eigene), kat: s(kat), zutat: s(zutat) };
  }, [rezepte]);

  const toggleTag = (t) =>
    setAktiveTags(a => a.includes(t) ? a.filter(x => x !== t) : [...a, t]);

  const gefiltert = useMemo(() => {
    const q = suche.trim().toLowerCase();
    const liste = rezepte.filter(r => {
      if (q) {
        const inTitel = r.titel.toLowerCase().includes(q);
        const inZutat = r.zutaten.some(z => (z.name || "").toLowerCase().includes(q));
        if (!inTitel && !inZutat) return false;
      }
      const alle = [...(r.kategorien || []), ...(r.kategorieTags || []), ...(r.zutatenTags || [])];
      return aktiveTags.every(t => alle.includes(t));
    });
    return sortiereRezepte(liste, ansicht.sort);
  }, [rezepte, suche, ansicht.sort, aktiveTags]);

  if (!rezepte.length) {
    return (
      <div className="leer">
        <div className="icon">🍲</div>
        <h2>Noch keine Rezepte in der Kiste</h2>
        <p className="klein" style={{ maxWidth: 420, margin: "10px auto 20px" }}>
          {kiAktiv
            ? "Leg dein erstes Rezept an oder importiere eins als PDF oder XML – Schlagwörter vergibt die App automatisch."
            : "Leg dein erstes Rezept an oder importiere eins als XML."}
        </p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn primaer" onClick={neu}>+ Rezept anlegen</button>
          <button className="btn leise" onClick={importieren}>Rezept importieren</button>
        </div>
      </div>
    );
  }

  const filterGruppe = (label, cls, liste) => !liste.length ? null : (
    <div style={{ marginTop: 10 }}>
      <div className="klein ton" style={{ fontWeight: 600, marginBottom: 6 }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {liste.map(t => (
          <button key={t} className={"chip" + (aktiveTags.includes(t) ? " on" : "")} onClick={() => toggleTag(t)}>{t}</button>
        ))}
      </div>
    </div>
  );

  // In der Listenansicht weniger Schlagwörter, damit die Zeilen kompakt bleiben
  const tagsVon = (r) => ({
    kategorien: (r.kategorien || []).slice(0, alsKachel ? 2 : 1),
    kategorieTags: (r.kategorieTags || []).slice(0, alsKachel ? 3 : 1),
    zutatenTags: (r.zutatenTags || []).slice(0, alsKachel ? 3 : 1),
  });
  const sortName = (REZEPT_SORTIERUNGEN.find(([id]) => id === ansicht.sort) || REZEPT_SORTIERUNGEN[0])[1];

  return (
    <div>
      <div className="zeile" style={{ marginTop: 18 }}>
        <input placeholder="Suchen: Titel oder Zutat …" value={suche} aria-label="Rezepte durchsuchen"
          onChange={e => setSuche(e.target.value)} style={{ flex: "1 1 auto", minWidth: 0 }} />
        <button className={"btn leise" + (aktiveTags.length ? " honig" : "")}
          style={aktiveTags.length ? { background: "var(--honig)", border: "none" } : {}}
          onClick={() => setFilterAuf(f => !f)}>
          Filter{aktiveTags.length ? " (" + aktiveTags.length + ")" : ""}
        </button>
        <button className="zahnradknopf" style={{ margin: "0 -6px 0 0" }} onClick={() => setMenue(true)}
          aria-label="Einstellungen der Rezeptliste" title="Einstellungen der Rezeptliste">
          <Icon name="zahnrad" />
        </button>
      </div>
      <div className="klein ton" style={{ marginTop: 8 }}>
        {gefiltert.length === rezepte.length ? rezepte.length + " Rezepte" : gefiltert.length + " von " + rezepte.length + " Rezepten"}
        {" · "}{sortName}
      </div>

      {filterAuf && (
        <div className="panel">
          <div className="zeile" style={{ justifyContent: "space-between" }}>
            <h3>Nach Schlagwörtern filtern</h3>
            {aktiveTags.length > 0 && (
              <button className="btn leise" onClick={() => setAktiveTags([])}>Zurücksetzen</button>
            )}
          </div>
          {filterGruppe("Eigene Kategorien", "eigene", alleTags.eigene)}
          {filterGruppe("Kategorie-Tags", "kat", alleTags.kat)}
          {filterGruppe("Zutaten-Tags", "zutat", alleTags.zutat)}
        </div>
      )}

      {!gefiltert.length ? (
        <div className="leer">
          <div className="icon">🔍</div>
          <p>Kein Rezept passt zu Suche und Filtern. Setz die Filter zurück oder ändere den Suchbegriff.</p>
        </div>
      ) : alsKachel ? (
        <div className="karten">
          {gefiltert.map(r => (
            <button key={r.id} className={"karte" + (mitBildern ? " mitbild" : "")} onClick={() => oeffnen(r.id)}>
              {mitBildern && <RezeptBild rezept={r} className="kartenbild" />}
              <h3 style={{ marginBottom: 4 }}>{r.titel}</h3>
              <div className="kartenmeta"><Sterne wert={r.bewertung} klein />{ansicht.zeiten && <Dauer rezept={r} />}</div>
              {ansicht.beschreibung && r.beschreibung && (
                <p className="klein ton" style={{ margin: "0 0 10px", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                  {r.beschreibung}
                </p>
              )}
              {ansicht.tags && <TagListe rezept={tagsVon(r)} />}
            </button>
          ))}
        </div>
      ) : (
        <div className="rezeptzeilen">
          {gefiltert.map(r => (
            <button key={r.id} className="rezeptzeile" onClick={() => oeffnen(r.id)}>
              {mitBildern && <RezeptBild rezept={r} className="zeilenbild" />}
              <span className="rtext">
                <span className="rtitel">{r.titel}</span>
                {ansicht.zeiten && gesamtDauer(r) && <span className="klein ton"><Dauer rezept={r} /></span>}
                {ansicht.beschreibung && r.beschreibung && <span className="klein ton rbeschr">{r.beschreibung}</span>}
                {ansicht.tags && <span className="rtags"><TagListe rezept={tagsVon(r)} /></span>}
              </span>
              {r.bewertung > 0 && <span className="rsterne"><Sterne wert={r.bewertung} klein /></span>}
            </button>
          ))}
        </div>
      )}

      {menue && (
      <div className="sheet-hg" onClick={() => setMenue(false)}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Einstellungen der Rezeptliste" onClick={e => e.stopPropagation()}>
        <div className="zeile" style={{ justifyContent: "space-between" }}>
          <h2>Einstellungen der Rezeptliste</h2>
          <button className="zahnradknopf" onClick={() => setMenue(false)} aria-label="Schließen" style={{ fontSize: 26 }}>×</button>
        </div>
        <h3 style={{ marginTop: 14 }}>Sortierung</h3>
        <div className="sortwahl" role="radiogroup" aria-label="Sortierung">
          {REZEPT_SORTIERUNGEN.map(([id, label]) => (
            <button key={id} role="radio" aria-checked={ansicht.sort === id}
              className={"chip" + (ansicht.sort === id ? " on" : "")} onClick={() => einstellen({ sort: id })}>{label}</button>
          ))}
        </div>
        <h3 style={{ marginTop: 18 }}>Darstellung</h3>
        <div className="schalter" role="group" aria-label="Darstellung der Rezepte">
          <button className={alsKachel ? "on" : ""} aria-pressed={alsKachel} onClick={() => einstellen({ ansicht: "kacheln" })}>Kacheln</button>
          <button className={!alsKachel ? "on" : ""} aria-pressed={!alsKachel} onClick={() => einstellen({ ansicht: "liste" })}>Liste</button>
        </div>
        <label className="umschalter">
          <input type="checkbox" checked={ansicht.bilder} onChange={e => einstellen({ bilder: e.target.checked })} />
          <span>Titelbilder anzeigen</span>
        </label>
        <label className="umschalter">
          <input type="checkbox" checked={ansicht.beschreibung} onChange={e => einstellen({ beschreibung: e.target.checked })} />
          <span>Kurzbeschreibung anzeigen</span>
        </label>
        <label className="umschalter">
          <input type="checkbox" checked={ansicht.tags} onChange={e => einstellen({ tags: e.target.checked })} />
          <span>Schlagwörter anzeigen</span>
        </label>
        <label className="umschalter">
          <input type="checkbox" checked={ansicht.zeiten} onChange={e => einstellen({ zeiten: e.target.checked })} />
          <span>Zubereitungsdauer anzeigen</span>
        </label>
        <p className="klein ton" style={{ marginTop: 16 }}>Gilt nur auf diesem Gerät.</p>
      </div>
      </div>
      )}
    </div>
  );
}

/* ---------- Rezept anlegen / bearbeiten / Import-Vorschau ---------- */
// Geführtes Anlegen eines neuen Rezepts: ein Thema pro Schritt
const ASSISTENT = ["Name und Bild", "Portionen und Zeit", "Zutaten", "Zubereitung", "Prüfen"];

function FormView({ start, modus, kategorien, aufKategorien, speichern, abbrechen, entwurf, merkeEntwurf, entwurfVerwerfen, assistent }) {
  const [wiederhergestellt] = useState(!!entwurf);
  const [r, setR] = useState(() => {
    if (entwurf) return entwurf;
    const x = JSON.parse(JSON.stringify(start));
    if (!x.backform) x.backform = { typ: "", mass: "" };
    // Zeiten im Formular als Text (Minuten), damit auch "1 Std. 30" eingetippt werden kann
    const z = normalisiereZeiten(x.zeiten);
    x.zeiten = { gesamt: z.gesamt ? String(z.gesamt) : "", koch: z.koch ? String(z.koch) : "", arbeit: z.arbeit ? String(z.arbeit) : "" };
    return x;
  });
  const unveraendert = useRef(r);
  // Halb ausgefüllt die Seite gewechselt: die Eingaben bleiben erhalten
  useEffect(() => { if (r !== unveraendert.current) merkeEntwurf(r); }, [r]);
  const [neueKat, setNeueKat] = useState("");
  const [bildStatus, setBildStatus] = useState(null);
  const kameraRef = useRef(null);
  const dateiRef = useRef(null);
  const set = (patch) => setR(x => ({ ...x, ...patch }));

  const bildGewaehlt = async (file) => {
    if (!file) return;
    setBildStatus("Bild wird verkleinert …");
    try {
      const bild = await bildVerkleinern(file);
      set({ bild });
      setBildStatus(null);
    } catch (e) {
      setBildStatus("Das Bild ging nicht: " + (e.message || "unbekannter Fehler"));
    }
  };

  const setZutat = (id, patch) =>
    set({ zutaten: r.zutaten.map(z => z.id === id ? { ...z, ...patch } : z) });
  const entfZutat = (id) =>
    set({ zutaten: r.zutaten.length > 1 ? r.zutaten.filter(z => z.id !== id) : r.zutaten });
  const setSchritt = (i, text) =>
    set({ schritte: r.schritte.map((s, j) => j === i ? text : s) });
  const entfSchritt = (i) =>
    r.schritte.length > 1 && set({
      schritte: r.schritte.filter((_, j) => j !== i),
      schrittZutaten: r.schritte.map((_, j) => (r.schrittZutaten || [])[j] || null).filter((_, j) => j !== i),
    });
  // Zuordnung aus dem Import verwerfen, danach gilt wieder die Erkennung aus dem Text
  const zuordnungWeg = (i) =>
    set({ schrittZutaten: r.schritte.map((_, j) => (j === i ? null : (r.schrittZutaten || [])[j] || null)) });
  const jeSchritt = useMemo(() => zutatenJeSchritt(r), [r.zutaten, r.schritte, r.schrittZutaten]);

  const toggleKat = (k) =>
    set({ kategorien: (r.kategorien || []).includes(k) ? r.kategorien.filter(x => x !== k) : [...(r.kategorien || []), k] });

  const katAnlegen = () => {
    const k = neueKat.trim();
    if (!k) return;
    if (!kategorien.includes(k)) aufKategorien([...kategorien, k]);
    if (!(r.kategorien || []).includes(k)) set({ kategorien: [...(r.kategorien || []), k] });
    setNeueKat("");
  };

  const titelFehlt = !r.titel.trim();
  const zutatenDa = r.zutaten.filter(z => z.name.trim());
  const schritteDa = r.schritte.filter(s => s.trim());
  const bildLaedt = bildStatus === "Bild wird verkleinert …";
  const speichernText = "Speichern" + (modus !== "bearbeiten" && !(r.zutatenTags || []).length && !(r.kategorieTags || []).length ? " & Tags generieren" : "");

  const teilGrundlagen = <>
      <label className="feld">Titel</label>
      <input value={r.titel} onChange={e => set({ titel: e.target.value })} placeholder="z.B. Gefüllte Paprika" />

      <label className="feld">Kurzbeschreibung (optional)</label>
      <input value={r.beschreibung} onChange={e => set({ beschreibung: e.target.value })} placeholder="Worum geht's, was ist besonders?" />

      <label className="feld">Titelbild (optional)</label>
      <div className="bildwahl">
        {r.bild
          ? <img className="bildvorschau" src={r.bild} alt="Titelbild" />
          : <div className="bildvorschau leer" aria-hidden="true"><Icon name="bild" /></div>}
        <div className="zeile" style={{ flexWrap: "wrap" }}>
          <button type="button" className="btn leise" onClick={() => kameraRef.current && kameraRef.current.click()}>
            <Icon name="kamera" />Foto aufnehmen</button>
          <button type="button" className="btn leise" onClick={() => dateiRef.current && dateiRef.current.click()}>
            <Icon name="bild" />{r.bild ? "Anderes Bild" : "Bild wählen"}</button>
          {r.bild && <button type="button" className="btn gefahr" onClick={() => set({ bild: "" })}>Entfernen</button>}
        </div>
        {bildStatus && <span className="klein ton" role="status">{bildStatus}</span>}
      </div>
      <input ref={kameraRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }}
        onChange={e => { bildGewaehlt(e.target.files[0]); e.target.value = ""; }} />
      <input ref={dateiRef} type="file" accept="image/*" style={{ display: "none" }}
        onChange={e => { bildGewaehlt(e.target.files[0]); e.target.value = ""; }} />
  </>;
  const teilMengen = <>
      <label className="feld">Portionen</label>
      <input type="number" min="1" value={r.portionen} style={{ maxWidth: 120 }}
        onChange={e => set({ portionen: e.target.value })} />

      <label className="feld">Zeiten in Minuten (optional)</label>
      <div className="zeitfelder">
        {ZEIT_FELDER.map(([k, label]) => {
          const summe = (parseDauer(r.zeiten.arbeit) || 0) + (parseDauer(r.zeiten.koch) || 0);
          const eingabe = r.zeiten[k];
          const verstanden = parseDauer(eingabe);
          return (
            <label key={k} className="zeitfeld">
              <span className="klein ton">{label}</span>
              <input value={eingabe} inputMode="numeric" aria-label={label + " in Minuten"}
                placeholder={k === "gesamt" && summe ? String(summe) : k === "arbeit" ? "15" : k === "koch" ? "30" : "45"}
                onChange={e => set({ zeiten: { ...r.zeiten, [k]: e.target.value } })} />
              <span className="klein ton zeithinweis">
                {eingabe && !verstanden ? "nicht erkannt" : verstanden && String(verstanden) !== eingabe.trim() ? "= " + fmtDauer(verstanden)
                  : k === "gesamt" && !eingabe && summe ? "leer = " + fmtDauer(summe) : "\u00a0"}
              </span>
            </label>
          );
        })}
      </div>

      <label className="feld">Backform (optional, fuer Backrezepte)</label>
      <div className="zeile" style={{ maxWidth: 440, flexWrap: "wrap" }}>
        <select value={(r.backform || {}).typ || ""} style={{ maxWidth: 210 }}
          onChange={e => set({ backform: { ...(r.backform || {}), typ: e.target.value } })}>
          <option value="">Keine</option>
          <option value="rund">Runde Form</option>
          <option value="springform">Springform</option>
          <option value="kasten">Kastenform</option>
          <option value="blech">Backblech</option>
        </select>
        {(r.backform || {}).typ && (r.backform || {}).typ !== "blech" && (
          <span className="zeile" style={{ gap: 6 }}>
            <input value={(r.backform || {}).mass || ""} placeholder="28" inputMode="decimal" style={{ width: 76 }}
              onChange={e => set({ backform: { ...(r.backform || {}), mass: e.target.value } })} />
            <span className="klein ton">{(r.backform || {}).typ === "kasten" ? "cm Laenge" : "cm Ø"}</span>
          </span>
        )}
      </div>
  </>;
  const teilZutaten = <>
      <label className="feld">Zutaten (Menge · Einheit · Zutat)</label>
      {r.zutaten.map(z => (
        <div className="zutzeile" key={z.id}>
          <input value={z.menge} placeholder="500" inputMode="decimal"
            onChange={e => setZutat(z.id, { menge: e.target.value })} />
          <input value={z.einheit} placeholder="g"
            onChange={e => setZutat(z.id, { einheit: e.target.value })} />
          <input value={z.name} placeholder="Hackfleisch (Rind)"
            onChange={e => setZutat(z.id, { name: e.target.value })} />
          <button className="xbtn" title="Zutat entfernen" onClick={() => entfZutat(z.id)}>×</button>
        </div>
      ))}
      <button className="btn leise" onClick={() => set({ zutaten: [...r.zutaten, leereZutat()] })}>+ Zutat</button>
  </>;
  const teilZubereitung = <>
      <label className="feld">Zubereitungsschritte</label>
      {r.schritte.map((s, i) => (
        <div className="schrittzeile" key={i}>
          <div className="nr">{i + 1}</div>
          <textarea rows={2} value={s} placeholder={"Schritt " + (i + 1) + " beschreiben …"}
            onChange={e => setSchritt(i, e.target.value)} />
          <button className="xbtn" title="Schritt entfernen" onClick={() => entfSchritt(i)}>×</button>
          {(jeSchritt[i] || []).length > 0 && (
            <div className="schrittinfo klein ton">
              Im Kochmodus: {jeSchritt[i].map(z => [z.gesamt ? "" : fmtMenge(z.menge), z.gesamt ? "" : z.einheit, z.name].filter(Boolean).join(" ")).join(" · ")}
              {(r.schrittZutaten || [])[i] && (
                <div><button type="button" onClick={() => zuordnungWeg(i)}>Zuordnung aus dem Import verwerfen</button></div>
              )}
            </div>
          )}
        </div>
      ))}
      <button className="btn leise" onClick={() => set({ schritte: [...r.schritte, ""] })}>+ Schritt</button>
  </>;
  const teilKategorien = <>
      <label className="feld">Eigene Kategorien</label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        {kategorien.length === 0 && <span className="klein ton">Noch keine Kategorien – leg unten eine an (z.B. „Feierabend“, „Meal Prep“).</span>}
        {kategorien.map(k => (
          <button key={k} className={"chip" + ((r.kategorien || []).includes(k) ? " on" : "")} onClick={() => toggleKat(k)}>{k}</button>
        ))}
      </div>
      <div className="zeile" style={{ maxWidth: 380 }}>
        <input value={neueKat} placeholder="Neue Kategorie …" onChange={e => setNeueKat(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") katAnlegen(); }} />
        <button className="btn leise" onClick={katAnlegen} style={{ whiteSpace: "nowrap" }}>Anlegen</button>
      </div>
  </>;

  const kopf = (
    <>
      <h1>{modus === "bearbeiten" ? "Rezept bearbeiten" : modus === "import" ? "Import prüfen" : "Neues Rezept"}</h1>
      {wiederhergestellt && (
        <p className="klein ton entwurf">Deine nicht gespeicherten Eingaben sind noch da.{" "}
          <button type="button" className="btn leise klein" onClick={entwurfVerwerfen}>Verwerfen</button></p>
      )}
    </>
  );
  const ansichtKnopf = assistent && (
    <button type="button" className="btn leise klein ansichtwahl" onClick={assistent.umschalten}>
      {assistent.gefuehrt ? "Alles auf einer Seite" : "Schritt für Schritt"}
    </button>
  );

  if (assistent && assistent.gefuehrt) {
    const nr = Math.min(Math.max(assistent.schritt || 1, 1), ASSISTENT.length);
    // Was fehlt, bevor es weitergeht
    const fehlt = [titelFehlt && "Gib dem Rezept noch einen Titel.", null,
      !zutatenDa.length && "Trag mindestens eine Zutat ein.", !schritteDa.length && "Beschreibe mindestens einen Schritt.",
      titelFehlt && "Gib dem Rezept noch einen Titel."][nr - 1];
    const letzter = nr === ASSISTENT.length;
    const zeiten = normalisiereZeiten(r.zeiten);
    return (
      <div className="panel formular assistent" style={{ marginBottom: 20 }}>
        {kopf}
        <div className="fortschritt" aria-hidden="true">
          {ASSISTENT.map((t, i) => <span key={t} className={i < nr ? "an" : ""} />)}
        </div>
        <p className="klein ton">Schritt {nr} von {ASSISTENT.length}</p>
        <h2>{ASSISTENT[nr - 1]}</h2>
        {nr === 1 && teilGrundlagen}
        {nr === 2 && teilMengen}
        {nr === 3 && teilZutaten}
        {nr === 4 && teilZubereitung}
        {letzter && (
          <>
            {r.bild && <img className="bildvorschau" src={r.bild} alt="Titelbild" style={{ marginTop: 12 }} />}
            <h3 style={{ marginTop: 12 }}>{r.titel.trim()}</h3>
            {r.beschreibung.trim() && <p className="ton">{r.beschreibung}</p>}
            <p className="klein ton">{[(parseNum(r.portionen) || 1) + " Portionen", ...zeitTeile({ zeiten })].join(" · ")}</p>
            <label className="feld">{zutatenDa.length === 1 ? "1 Zutat" : zutatenDa.length + " Zutaten"}</label>
            <ul>{zutatenDa.map(z => <li key={z.id}>{[z.menge, z.einheit, z.name].map(x => String(x).trim()).filter(Boolean).join(" ")}</li>)}</ul>
            <label className="feld">{schritteDa.length === 1 ? "1 Schritt" : schritteDa.length + " Schritte"}</label>
            <ol>{schritteDa.map((s, i) => <li key={i}>{s}</li>)}</ol>
            {teilKategorien}
          </>
        )}
        <div className="zeile" style={{ marginTop: 24, flexWrap: "wrap" }}>
          {nr > 1 && <button type="button" className="btn leise" onClick={assistent.zurueck}>Zurück</button>}
          {letzter
            ? <button type="button" className="btn primaer" disabled={!!fehlt || bildLaedt} onClick={() => speichern(r)}>{speichernText}</button>
            : <button type="button" className="btn primaer" disabled={!!fehlt || bildLaedt} onClick={() => assistent.weiter(nr + 1)}>Weiter</button>}
          {fehlt && <span className="klein ton">{fehlt}</span>}
        </div>
        <div className="zeile assistentfuss">
          {ansichtKnopf}
          <button type="button" className="btn leise klein" onClick={abbrechen}>Abbrechen</button>
        </div>
      </div>
    );
  }

  return (
    <div className="panel formular" style={{ marginBottom: 20 }}>
      {kopf}
      {ansichtKnopf}
      {modus === "import" && (
        <p className="klein ton">Prüfe die erkannten Daten und korrigiere sie bei Bedarf, bevor du speicherst.</p>
      )}

      {teilGrundlagen}
      {teilMengen}
      {teilZutaten}
      {teilZubereitung}
      {teilKategorien}

      <div className="zeile" style={{ marginTop: 24, flexWrap: "wrap" }}>
        <button className="btn primaer" disabled={titelFehlt || bildLaedt} onClick={() => speichern(r)}>
          {speichernText}
        </button>
        <button className="btn leise" onClick={abbrechen}>Abbrechen</button>
        {titelFehlt && <span className="klein ton">Gib dem Rezept noch einen Titel.</span>}
      </div>
    </div>
  );
}

/* ---------- Detailansicht ---------- */
const NW_ZEILEN = [
  ["kcal", "Energie", "kcal"],
  ["fett", "Fett", "g"],
  ["gesaettigt", "– davon gesättigte Fettsäuren", "g"],
  ["kohlenhydrate", "Kohlenhydrate", "g"],
  ["zucker", "– davon Zucker", "g"],
  ["eiweiss", "Eiweiß", "g"],
  ["ballaststoffe", "Ballaststoffe", "g"],
  ["salz", "Salz", "g"],
];

function formLabel(bf) {
  if (!bf || !bf.typ) return null;
  const namen = { rund: "Runde Form", springform: "Springform", kasten: "Kastenform", blech: "Backblech" };
  if (bf.typ === "blech" || !bf.mass) return namen[bf.typ];
  return namen[bf.typ] + " " + bf.mass + (bf.typ === "kasten" ? " cm Länge" : " cm Ø");
}

const hellerKnopf = { background: "var(--feld)", color: "var(--tinte)", border: "1px solid var(--linie)" };

/* Wie oft gekocht, und „Heute gekocht“ für alle, die ohne Kochmodus kochen */
function GekochtBox({ rezept, rezepte, akt, gekocht, nichtGekocht }) {
  const [offen, setOffen] = useState(false);
  const heute = tagVon();
  const g = kochstatistik(akt).gerichte.find(x => x.id === rezept.id);
  const schon = istGekocht(akt, rezept.id, heute);
  return (
    <div className="panel gekochtbox">
      <button type="button" className="gekochttext" onClick={() => setOffen(true)} aria-label="Kochstatistik öffnen">
        <b>{g ? g.anzahl + "× gekocht" : "Noch nicht gekocht"}</b>
        <span className="klein ton" style={{ display: "block" }}>
          {g ? "Zuletzt " + (g.zuletzt === heute ? "heute" : "am " + tagText(g.zuletzt)) : "Der Kochmodus zählt von selbst mit"}</span>
      </button>
      <button type="button" className={"abhaken" + (schon ? " on" : "")} aria-pressed={schon} onClick={schon ? nichtGekocht : gekocht}>
        <span className="haken" aria-hidden="true">{schon ? "✓" : ""}</span>Heute gekocht</button>
      {offen && <KochstatistikSheet akt={akt} rezepte={rezepte} schliessen={() => setOffen(false)} />}
    </div>
  );
}
function tagText(tag) {
  const [j, m, t] = tag.split("-").map(Number);
  return new Date(j, m - 1, t).toLocaleDateString("de-DE", {
    day: "numeric", month: "long", ...(j === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
}

function KochstatistikSheet({ akt, rezepte, schliessen }) {
  const [nurMonat, setNurMonat] = useState(false);
  const [alle, setAlle] = useState(false);
  const monat = tagVon().slice(0, 7);
  const { gesamt, gerichte } = kochstatistik(akt, rezepte, nurMonat ? { monat } : {});
  const imMonat = nurMonat ? gesamt : kochstatistik(akt, rezepte, { monat }).gesamt;
  const zahlen = [["gekocht", gesamt], [gerichte.length === 1 ? "Gericht" : "verschiedene", gerichte.length],
    ...(nurMonat ? [] : [["im " + new Date().toLocaleDateString("de-DE", { month: "long" }), imMonat]])];
  return (
    <Blatt titel="Kochstatistik" schliessen={schliessen}>
      <div className="schalter" role="group" aria-label="Zeitraum">
        <button className={!nurMonat ? "on" : ""} aria-pressed={!nurMonat} onClick={() => setNurMonat(false)}>Gesamt</button>
        <button className={nurMonat ? "on" : ""} aria-pressed={nurMonat} onClick={() => setNurMonat(true)}>Dieser Monat</button>
      </div>
      {!gesamt ? (
        <p className="klein ton">Noch nichts gezählt. Koch ein Rezept im Kochmodus zu Ende oder tipp im Rezept auf „Heute gekocht“.</p>
      ) : <>
        <dl className="stat-zahlen">
          {zahlen.map(([label, n]) => <div key={label}><dd>{n}</dd><dt>{label}</dt></div>)}
        </dl>
        <h3 className="stat-titel">Am häufigsten gekocht</h3>
        <ul className="stat-liste">
          {(alle ? gerichte : gerichte.slice(0, STATISTIK_KURZ)).map(g => (
            <li key={g.id}>
              <span className="stat-name">{g.name}</span>
              <span className="stat-balken"><i style={{ width: g.anzahl / gerichte[0].anzahl * 100 + "%" }} /><span>{g.anzahl}× gekocht</span></span>
            </li>
          ))}
        </ul>
        {gerichte.length > STATISTIK_KURZ && (
          <button className="btn leise" style={{ width: "100%", marginTop: 8 }} onClick={() => setAlle(!alle)}>
            {alle ? "Weniger anzeigen" : "Alle " + gerichte.length + " anzeigen"}</button>
        )}
      </>}
      <p className="klein ton" style={{ marginTop: 12 }}>Jedes Rezept zählt einmal am Tag. Nur du siehst diese Übersicht.</p>
    </Blatt>
  );
}

/* Alle Ränge einer Kategorie und wofür es Punkte gibt */
function RangSheet({ kategorie: k, schliessen }) {
  return (
    <Blatt titel={k.name} schliessen={schliessen}>
      <p className="klein ton" style={{ margin: "4px 0 0" }}>{k.regel}</p>
      <ol className="rangleiter">
        {RAENGE.map((r, i) => (
          <li key={r.name} className={i === k.rang ? "hier" : i > k.rang ? "offen" : ""} aria-current={i === k.rang ? "true" : undefined}>
            <Emblem rang={i} kategorie={k.id} groesse={50} />
            <b>{r.name}{i === k.rang && <small>Du bist hier: {stueckText(k, k.anzahl).replace(/ neues? /, " ")}</small>}</b>
            <span className="klein ton">{r.ab ? stueckText(k, Math.ceil(r.ab / k.je)).replace(/ neues? /, " ") : "Start"}</span>
          </li>
        ))}
      </ol>
    </Blatt>
  );
}

function LevelView({ level, akt, rezepte }) {
  const [offen, setOffen] = useState(null); // Kategorie-ID oder "statistik"
  const { gesamt, gerichte } = kochstatistik(akt);
  const zu = () => setOffen(null);
  return (
    <div style={{ marginTop: 18 }}>
      <h1>Mein Level</h1>
      <div className="panel levelkopf">
        <LevelRing stand={level} gross />
        <div>
          <h2>Level {level.level}</h2>
          <p className="klein ton" style={{ margin: "5px 0 0" }}>{level.punkte.toLocaleString("de-DE")} {level.punkte === 1 ? "Punkt" : "Punkte"}<br />{punkteBisLevel(level)}</p>
        </div>
      </div>
      <h2 style={{ margin: "22px 0 0" }}>Deine Ränge</h2>
      <div className="rezeptzeilen" style={{ marginTop: 10 }}>
        {level.kategorien.map(k => (
          <button key={k.id} className="rezeptzeile rangzeile" onClick={() => setOffen(k.id)}>
            <Emblem rang={k.rang} kategorie={k.id} groesse={64} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="rangkopf">{k.name}<span>{RAENGE[k.rang].name}</span></span>
              <span className="fortschritt"><i style={{ width: k.anteil * 100 + "%" }} /></span>
              <span className="klein ton">{fehltText(k)}</span>
            </span>
          </button>
        ))}
      </div>
      <button className="schnell" onClick={() => setOffen("statistik")}>
        <span className="symbol"><Icon name="balken" /></span>
        <span className="text">
          <span className="titel" style={{ display: "block" }}>Kochstatistik</span>
          <span className="unter" style={{ display: "block" }}>{gesamt ? gesamt + "× gekocht, " + (gerichte.length === 1 ? "1 Gericht" : gerichte.length + " verschiedene Gerichte") : "Noch nichts gekocht"}</span>
        </span>
      </button>
      <p className="klein ton" style={{ marginTop: 14 }}>Nur du siehst dein Level. Ausschalten kannst du es in den Einstellungen.</p>
      {offen === "statistik" ? <KochstatistikSheet akt={akt} rezepte={rezepte} schliessen={zu} />
        : offen && <RangSheet kategorie={level.kategorien.find(k => k.id === offen)} schliessen={zu} />}
    </div>
  );
}

/* So wurde gerechnet: je Zutat Lebensmittel, Gramm und kcal; beides lässt sich von Hand ändern */
function RechenwegBlatt({ rezept, aendern, schliessen }) {
  const [offen, setOffen] = useState(null); // ID der Zutat, die gerade zugeordnet wird
  const nw = rezept.naehrwerte;
  const gesamt = nw.rechnung.reduce((n, z) => n + (z.kcal || 0), 0);
  const zeile = nw.rechnung.find(z => z.id === offen);
  if (zeile) return (
    <Blatt titel={zeile.name} schliessen={schliessen}>
      <ZuordnungForm key={zeile.id} zeile={zeile} zurueck={() => setOffen(null)}
        speichern={(felder) => { aendern(zeile.id, felder); setOffen(null); }} />
    </Blatt>
  );
  return (
    <Blatt titel="So wird gerechnet" schliessen={schliessen}>
      <p className="klein ton" style={{ margin: "4px 0 0" }}>
        Jede Zutat wird in Gramm umgerechnet und mit den Werten je 100 g aus dem Bundeslebensmittelschlüssel
        multipliziert. Stückzahlen und Löffel sind Durchschnittsgewichte. Stimmt etwas nicht, tippe die Zutat an.
      </p>
      <div className="rechenweg">
        {nw.rechnung.map(z => {
          const fehlt = wasFehlt(z);
          return (
            <button key={z.id} className={fehlt ? "fehlt" : ""} onClick={() => setOffen(z.id)}>
              <span>
                <b>{[z.menge, z.name].filter(Boolean).join(" ")}</b>
                <small>{fehlt === "lebensmittel" ? "Nicht gefunden, bitte zuordnen"
                  : fehlt === "menge" ? z.lebensmittel + " · Gramm fehlen, zählt nicht mit"
                  : z.gering ? "Fällt kaum ins Gewicht, zählt nicht mit"
                  : !z.code ? "Zählt nicht mit" : z.lebensmittel}</small>
              </span>
              <span className="zahl">
                {z.gramm !== null && z.code ? fmtMenge(z.gramm) + " g" : "–"}
                <small>{z.kcal !== null ? z.kcal + " kcal" : ""}</small>
              </span>
            </button>
          );
        })}
      </div>
      <p className="rechensumme">
        {gesamt} kcal ÷ {fmtMenge(rezept.portionen)} {rezept.portionen === 1 ? "Portion" : "Portionen"} = <b>{fmtMenge(nw.quelle === "datenbank" ? nw.proPortion.kcal || 0 : Math.round(gesamt / rezept.portionen))} kcal pro Portion</b>
      </p>
      <p className="klein ton">
        Daten: Max Rubner-Institut (2025), <a href="https://doi.org/10.25826/Data20251217-134202-0" target="_blank" rel="noreferrer">Bundeslebensmittelschlüssel 4.0</a>,
        Lizenz <a href="https://creativecommons.org/licenses/by/4.0/deed.de" target="_blank" rel="noreferrer">CC BY 4.0</a>, Auszug, gerundet
      </p>
    </Blatt>
  );
}

/* Vorhandene Nährwerte neben der Berechnung aus der Datenbank. Ändert nichts am Rezept:
   Zuordnungen im Rechenweg gelten nur, solange der Vergleich offen ist. */
function VergleichBlatt({ rezept, schliessen }) {
  const [berechnet, setBerechnet] = useState(null);
  const [fehler, setFehler] = useState(false);
  const [rechenweg, setRechenweg] = useState(false);
  const rechne = (bisher) => holeLebensmittel().then(db => setBerechnet(rechneNaehrwerte(rezept, db, bisher)));
  useEffect(() => { rechne([]).catch(() => setFehler(true)); }, []);
  if (berechnet && rechenweg) return (
    <RechenwegBlatt rezept={{ ...rezept, naehrwerte: berechnet }} schliessen={() => setRechenweg(false)}
      aendern={(id, felder) => rechne(berechnet.rechnung.map(z => (z.id === id ? { ...z, ...felder } : z))).catch(() => {})} />
  );
  const alt = mitgegebeneWerte(rezept.naehrwerte);
  const fehlend = berechnet ? berechnet.rechnung.filter(wasFehlt) : [];
  return (
    <Blatt titel="Nährwerte vergleichen" schliessen={schliessen}>
      <p className="klein ton" style={{ margin: "4px 0 0" }}>Pro Portion. Die Werte im Rezept bleiben, wie sie sind.</p>
      {fehler ? <p>Die Lebensmittel konnten nicht geladen werden. Prüfe deine Verbindung.</p>
        : !berechnet ? <div className="spinner" /> : (
          <>
            <table className="tabelle nwt vergleich">
              <thead><tr><th></th><th>{rezept.naehrwerte.quelle === "import" ? "Import" : "KI"}</th><th>Berechnet</th><th>Abstand</th></tr></thead>
              <tbody>
                {NW_ZEILEN.map(([k, label, einheit]) => {
                  const a = alt[k] ?? null, b = berechnet.proPortion[k] ?? null;
                  const abstand = nwAbstand(a, b, k);
                  return (
                    <tr key={k}>
                      <td>{label}</td>
                      <td>{a === null ? "–" : fmtMenge(a) + " " + einheit}</td>
                      <td>{b === null ? "–" : fmtMenge(b) + " " + einheit}</td>
                      <td>{abstand === null ? "–" : (abstand > 0 ? "+" : abstand < 0 ? "−" : "") + fmtMenge(Math.abs(abstand)) + " " + einheit}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {fehlend.length > 0 && (
              <p className="klein nwfehlt">
                Nicht mitgerechnet: {fehlend.map(z => z.name).join(", ")}. Deshalb ist die Berechnung eher zu niedrig.
              </p>
            )}
            <button className="btn leise" style={{ marginTop: 12 }} onClick={() => setRechenweg(true)}>ⓘ So wird gerechnet</button>
          </>
        )}
    </Blatt>
  );
}

function ZuordnungForm({ zeile, speichern, zurueck }) {
  const [text, setText] = useState("");
  const [db, setDb] = useState(null);
  const [fehler, setFehler] = useState(false);
  const [wahl, setWahl] = useState({ code: zeile.code, name: zeile.lebensmittel });
  const [gramm, setGramm] = useState(zeile.gramm === null ? "" : fmtMenge(zeile.gramm));
  useEffect(() => {
    let da = true;
    holeLebensmittel().then(d => { if (da) setDb(d); }, () => { if (da) setFehler(true); });
    return () => { da = false; };
  }, []);
  const gefunden = useMemo(() => (db ? sucheLebensmittel(text, db) : []), [db, text]);
  const g = parseNum(gramm);
  const fertig = () => {
    const felder = {};
    if (wahl.code !== zeile.code) Object.assign(felder, { code: wahl.code, codeFest: true });
    if (g !== null && g >= 0 && g !== zeile.gramm) Object.assign(felder, { gramm: g, grammFest: true });
    speichern(felder);
  };
  return (
    <>
      <label className="klein ton" style={{ display: "block", marginTop: 10 }}>{zeile.menge ? "Gewicht von " + zeile.menge + " in Gramm" : "Gewicht in Gramm"}
        <input value={gramm} inputMode="decimal" onChange={e => setGramm(e.target.value)} style={{ display: "block", width: 120, marginTop: 4 }} />
      </label>
      <p style={{ margin: "14px 0 0" }}><span className="klein ton">Lebensmittel</span><br /><b>{wahl.name || "Noch keins zugeordnet"}</b></p>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Anderes Lebensmittel suchen …" aria-label="Lebensmittel suchen"
        disabled={!db} style={{ marginTop: 8 }} />
      {fehler && <p className="klein ton">Die Lebensmittel konnten nicht geladen werden. Prüfe deine Verbindung.</p>}
      {db && text.trim() && !gefunden.length && <p className="klein ton">Nichts gefunden. Versuch einen allgemeineren Namen.</p>}
      <div className="rechenweg">
        {gefunden.map(e => (
          <button key={e.code} onClick={() => { setWahl({ code: e.code, name: e.name }); setText(""); }}>
            <span>{e.name}</span><span className="zahl"><small>{typeof e.werte[0] === "number" ? Math.round(e.werte[0]) + " kcal/100 g" : ""}</small></span>
          </button>
        ))}
      </div>
      <div className="sheetfuss" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button className="btn primaer" onClick={fertig}>Übernehmen</button>
        <button className="btn leise" onClick={zurueck}>Zurück</button>
        <button className="btn leise" onClick={() => speichern({ code: "", codeFest: true })}>Nicht mitrechnen</button>
      </div>
    </>
  );
}

function DetailView({ rechnungAendern, naehrwerteErgaenzen, kiAktiv, rezept, online, bewerten, bearbeiten, loeschen, kochen, zurEinkaufsliste, tagsAendern, tagsNeu, naehrwerteBerechnen, teilen, gekochtBox }) {
  const [loeschenSicher, setLoeschenSicher] = useState(false);

  const basisP = rezept.portionen || 1;
  const bf = rezept.backform || {};
  const basisMass = parseNum(bf.mass);
  const [zielPortionen, setZielPortionen] = useState(basisP);
  const [zielMass, setZielMass] = useState(bf.mass || "");
  const zielM = parseNum(zielMass);
  const formSkalierbar = (bf.typ === "rund" || bf.typ === "springform" || bf.typ === "kasten") && basisMass;

  let faktor = zielPortionen / basisP;
  if (formSkalierbar && zielM) {
    faktor *= bf.typ === "kasten" ? zielM / basisMass : Math.pow(zielM / basisMass, 2);
  }
  const umgerechnet = Math.abs(faktor - 1) > 0.001;
  const zuruecksetzen = () => { setZielPortionen(basisP); setZielMass(bf.mass || ""); };

  const [tagsOffen, setTagsOffen] = useState(false);
  const hatTags = [rezept.zutatenTags, rezept.kategorieTags, rezept.kategorien].some(l => (l || []).length);

  const nw = rezept.naehrwerte;
  const ausDatenbank = !!nw && nw.quelle === "datenbank" && Array.isArray(nw.rechnung);
  const ergaenzt = (nw && Array.isArray(nw.rechnung) && nw.ergaenzt) || []; // Lücken im Import, aus der Datenbank gefüllt
  const mitRechenweg = ausDatenbank || ergaenzt.length > 0;
  const fehlend = mitRechenweg ? nw.rechnung.filter(wasFehlt) : [];
  const [rechenweg, setRechenweg] = useState(false);
  const [vergleich, setVergleich] = useState(false);
  const nwAktionen = (nw || kiAktiv) && (
    <div className="kartenzeilen">
      {!mitRechenweg && hatLuecken(nw) && <MenueZeile icon="info" text="Fehlende Werte berechnen" onClick={naehrwerteErgaenzen} />}
      {mitRechenweg && <MenueZeile icon="info" text="So wird gerechnet" weiter onClick={() => setRechenweg(true)} />}
      {nw && !ausDatenbank && <MenueZeile icon="balken" text="Mit Berechnung vergleichen" weiter onClick={() => setVergleich(true)} />}
      {kiAktiv && !ausDatenbank && (
        <MenueZeile icon="funken" text={nw ? "Per KI neu schätzen" : "Per KI schätzen"} disabled={!online}
          info={online ? null : "Braucht eine Internetverbindung"} onClick={naehrwerteBerechnen} />
      )}
    </div>
  );
  const nwWert = (obj, k, einheit) =>
    obj && obj[k] !== undefined && obj[k] !== null ? fmtMenge(obj[k]) + " " + einheit : "–";

  return (
    <div style={{ marginTop: 18 }}>
      {rezept.bild && <img className="titelbild" src={rezept.bild} alt={"Titelbild: " + rezept.titel} />}
      <div className="zeile" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1>{rezept.titel}</h1>
          <div className="klein ton" style={{ marginTop: 4 }}>
            {basisP} Portionen{formLabel(bf) ? " · " + formLabel(bf) : ""}{rezept.beschreibung ? " · " + rezept.beschreibung : ""}
          </div>
          {zeitAngaben(rezept).length > 0 && (
            <dl className="zeitleiste" aria-label="Zeiten">
              {zeitAngaben(rezept).map(([label, wert]) => (
                <div key={label}><dt>{label}</dt><dd>{wert}</dd></div>
              ))}
            </dl>
          )}
        </div>
        <div>
          <div className="klein ton" style={{ marginBottom: 2 }}>Deine Bewertung</div>
          <Sterne wert={rezept.bewertung} onChange={bewerten} />
        </div>
      </div>

      <div className="aktionen">
        <button className="btn honig gross" onClick={kochen}>▶ Kochmodus starten</button>
        <button className="btn" onClick={zurEinkaufsliste}>Zur Einkaufsliste</button>
        <button className="btn leise" onClick={teilen}>Teilen</button>
        <button className="btn leise" onClick={bearbeiten}>Bearbeiten</button>
        {!loeschenSicher ? (
          <button className="btn gefahr" onClick={() => setLoeschenSicher(true)}>Löschen</button>
        ) : (
          <>
            <button className="btn gefahr" style={{ background: "var(--rot)", color: "#fff", border: "none" }}
              onClick={loeschen}>Wirklich löschen?</button>
            <button className="btn leise" onClick={() => setLoeschenSicher(false)}>Behalten</button>
          </>
        )}
      </div>

      {gekochtBox}

      <div className={"detailraster" + (kiAktiv || nw ? "" : " ohne-nw")}>
      <div className="panel p-zut">
        <div className="zeile" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <h3>Zutaten</h3>
          <div className="zeile" style={{ flexWrap: "wrap" }}>
            <span className="portion" style={{ background: "var(--tag-bg)" }}>
              <button style={hellerKnopf} onClick={() => setZielPortionen(p => Math.max(1, p - 1))} aria-label="Weniger Portionen">−</button>
              <span style={{ color: "var(--tinte)" }}>{zielPortionen} Port.</span>
              <button style={hellerKnopf} onClick={() => setZielPortionen(p => p + 1)} aria-label="Mehr Portionen">+</button>
            </span>
            {formSkalierbar && (
              <span className="zeile klein" style={{ gap: 6 }}>
                <span className="ton">{bf.typ === "kasten" ? "Form-Länge" : "Form-Ø"}</span>
                <input value={zielMass} inputMode="decimal" style={{ width: 68, padding: "6px 8px" }}
                  onChange={e => setZielMass(e.target.value)} aria-label="Zielgröße der Backform in cm" />
                <span className="ton">cm</span>
              </span>
            )}
          </div>
        </div>
        {umgerechnet && (
          <p className="klein ton" style={{ margin: "8px 0 0" }}>
            Mengen umgerechnet (×{fmtMenge(faktor)}) – Original: {basisP} Portionen{formSkalierbar ? ", " + basisMass + (bf.typ === "kasten" ? " cm Länge" : " cm Ø") : ""}.{" "}
            <button type="button" className="textknopf" onClick={zuruecksetzen}>Zurücksetzen</button>
          </p>
        )}
        <table className="tabelle"><tbody>
          {rezept.zutaten.map(z => (
            <tr key={z.id}>
              <td>{[fmtMenge(z.menge !== null && z.menge !== undefined ? z.menge * faktor : null), z.einheit].filter(Boolean).join(" ")}</td>
              <td>{z.name}</td>
            </tr>
          ))}
        </tbody></table>
      </div>

      <div className="panel p-zub">
        <h3>Zubereitung</h3>
        <ol style={{ margin: "10px 0 0", paddingLeft: 22 }}>
          {rezept.schritte.map((s, i) => (
            <li key={i} style={{ marginBottom: 10 }}>{s}</li>
          ))}
        </ol>
      </div>

      {(kiAktiv || nw) && <div className="panel p-nw">
        <h3>Nährwerte</h3>
        {!nw ? (
          <p className="klein ton" style={{ marginTop: 6 }}>Noch keine Nährwerte hinterlegt.</p>
        ) : (
          <>
            <table className="tabelle nwt">
              <thead>
                <tr><th style={{ textAlign: "left" }}></th><th>pro Portion</th>{nw.pro100g && <th>pro 100 g</th>}</tr>
              </thead>
              <tbody>
                {NW_ZEILEN.map(([k, label, einheit]) => (
                  <tr key={k}>
                    <td>{label}{ergaenzt.includes(k) && <>{" "}<small className="ergaenzt">berechnet</small></>}</td>
                    <td>{nwWert(nw.proPortion, k, einheit)}</td>
                    {nw.pro100g && <td>{nwWert(nw.pro100g, k, einheit)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {fehlend.length > 0 && (
              <p className="klein nwfehlt">
                Nicht mitgerechnet: {fehlend.map(z => z.name).join(", ")}.{" "}
                <button onClick={() => setRechenweg(true)}>Ergänzen</button>
              </p>
            )}
            {nw.hinweis && <p className="klein ton" style={{ marginTop: 8 }}>{nw.hinweis}</p>}
            <p className="klein ton" style={{ marginTop: 8 }}>
              {nw.quelle === "import"
                ? (ergaenzt.length ? "Aus dem Import, Fehlendes berechnet mit dem Bundeslebensmittelschlüssel" : "Aus dem Import übernommen (pro Portion)")
                : nw.quelle === "datenbank" ? "Berechnet aus den Zutaten mit dem Bundeslebensmittelschlüssel"
                : `KI-Schätzung auf Basis der Zutaten (Portion = 1 von ${basisP} im Originalrezept)`} · Stand: {new Date(nw.stand).toLocaleDateString("de-DE")}
            </p>
          </>
        )}
        {nwAktionen}
      </div>}

      {vergleich && nw && !ausDatenbank && <VergleichBlatt rezept={rezept} schliessen={() => setVergleich(false)} />}
      {rechenweg && mitRechenweg && <RechenwegBlatt rezept={rezept} aendern={rechnungAendern} schliessen={() => setRechenweg(false)} />}

      <div className="panel p-tags">
        <h3>Schlagwörter</h3>
        <div style={{ marginTop: 12 }}>
          {hatTags ? <TagListe rezept={rezept} /> : <p className="klein ton">Noch keine Schlagwörter.</p>}
        </div>
        <div className="kartenzeilen">
          <MenueZeile icon="stift" text={hatTags ? "Schlagwörter bearbeiten" : "Schlagwörter hinzufügen"} weiter onClick={() => setTagsOffen(true)} />
        </div>
      </div>
      {tagsOffen && <TagsSheet rezept={rezept} aendern={tagsAendern} kiAktiv={kiAktiv} online={online} neu={tagsNeu} schliessen={() => setTagsOffen(false)} />}
      </div>
    </div>
  );
}

/* Schlagwörter eines Rezepts hinzufügen, entfernen oder per KI neu erzeugen */
function TagsSheet({ rezept, aendern, kiAktiv, online, neu, schliessen }) {
  const [text, setText] = useState("");
  const [art, setArt] = useState("kategorieTags");
  const hinzu = () => {
    const t = text.trim();
    if (!t) return;
    const liste = rezept[art] || [];
    if (!liste.includes(t)) aendern({ ...rezept, [art]: [...liste, t] });
    setText("");
  };
  const weg = (cls, t) => {
    const feld = cls === "zutat" ? "zutatenTags" : "kategorieTags";
    aendern({ ...rezept, [feld]: (rezept[feld] || []).filter(x => x !== t) });
  };
  return (
    <Blatt titel="Schlagwörter" schliessen={schliessen}>
      <div style={{ marginTop: 14 }}><TagListe rezept={rezept} entfernbar onEntfernen={weg} /></div>
      <div className="schalter" role="group" aria-label="Art des Schlagworts" style={{ marginTop: 18 }}>
        {[["kategorieTags", "Kategorie"], ["zutatenTags", "Zutat"]].map(([wert, name]) => (
          <button key={wert} className={art === wert ? "on" : ""} aria-pressed={art === wert} onClick={() => setArt(wert)}>{name}</button>
        ))}
      </div>
      <div className="zeile" style={{ marginTop: 10, gap: 8 }}>
        <input value={text} placeholder={art === "zutatenTags" ? "z. B. Käse" : "z. B. Schnell"} aria-label="Neues Schlagwort" enterKeyHint="done" style={{ flex: 1, minWidth: 0 }}
          onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") hinzu(); }} />
        <button className="iconknopf primaer" onClick={hinzu} disabled={!text.trim()} aria-label="Hinzufügen"><Icon name="plus" /></button>
      </div>
      {kiAktiv && (
        <div className="menuegruppe" style={{ marginTop: 18 }}>
          <MenueZeile icon="funken" text="Per KI neu erzeugen" disabled={!online} onClick={() => { schliessen(); neu(); }}
            info={online ? "Ersetzt Kategorie- und Zutaten-Schlagwörter" : "Braucht eine Internetverbindung"} />
        </div>
      )}
    </Blatt>
  );
}

/* ---------- Kochmodus ---------- */
const TIMER = timerSpeicher({
  lesen: () => { try { return JSON.parse(localStorage.getItem(P + "timer")); } catch (e) { return null; } },
  schreiben: (timer) => speichere("timer", timer),
  klingel: erzeugeKlingel(),
});
const useTimer = () => useSyncExternalStore(TIMER.abonnieren, TIMER.stand);

/* Hält die Timer am Leben, solange die App offen ist */
function useTimerBetrieb() {
  useEffect(() => {
    TIMER.laden();
    const andererTab = (e) => { if (e.key === P + "timer") TIMER.laden(); };
    // Nach dem Entsperren sofort die richtige Restzeit statt erst beim nächsten Takt
    const sichtbar = () => { if (!document.hidden) TIMER.ticken(); };
    // Nach einem Neuladen gibt das nächste Tippen den Ton wieder frei
    const getippt = () => { if (TIMER.stand().timer.length) TIMER.tonFreigeben(); };
    window.addEventListener("storage", andererTab);
    document.addEventListener("visibilitychange", sichtbar);
    window.addEventListener("click", getippt);
    return () => {
      window.removeEventListener("storage", andererTab);
      document.removeEventListener("visibilitychange", sichtbar);
      window.removeEventListener("click", getippt);
      TIMER.stoppen();
    };
  }, []);
}

/* Mitteilung angetippt: oeffnen({ rezeptId, schritt }), sobald die Rezepte da sind */
function useTimerZiel(geladen, oeffnen) {
  const [ziel, setZiel] = useState(null);
  useEffect(() => {
    const ausAdresse = () => {
      const z = liesTimerLink(window.location.hash);
      if (!z) return;
      try { history.replaceState(history.state, "", window.location.pathname + window.location.search); } catch (e) {}
      setZiel(z);
    };
    const ausAblage = async () => {
      const z = await holeTimerZiel(window.caches);
      if (z) setZiel(z);
    };
    // Beim Aufwecken kann die App schneller sein als der Service Worker, deshalb kurz darauf noch einmal
    const sichtbar = () => { if (!document.hidden) [0, 500, 2000].forEach(ms => setTimeout(ausAblage, ms)); };
    const nachricht = (e) => { if (e.data && e.data.type === "TIMER_ZIEL") ausAblage(); };
    const sw = navigator.serviceWorker;
    ausAdresse();
    sichtbar();
    window.addEventListener("hashchange", ausAdresse);
    document.addEventListener("visibilitychange", sichtbar);
    if (sw) { sw.addEventListener("message", nachricht); sw.startMessages(); }
    return () => {
      window.removeEventListener("hashchange", ausAdresse);
      document.removeEventListener("visibilitychange", sichtbar);
      if (sw) sw.removeEventListener("message", nachricht);
    };
  }, []);
  useEffect(() => {
    if (!geladen || !ziel) return;
    setZiel(null);
    oeffnen(ziel);
  }, [geladen, ziel]);
}

/* Mitteilung bei gesperrtem Handy: hält Server und Mitteilungen auf dem Stand der Timer.
   wahl: "an", "aus" oder "" (noch nie gefragt). */
function useTimerPush({ sitzung, server, melde }) {
  const [wahl, setWahlState] = useState(() => { try { return localStorage.getItem(P + "timerpush") || ""; } catch (e) { return ""; } });
  const [lage, setLage] = useState(pushLage);
  const setWahl = (w) => { setWahlState(w); try { localStorage.setItem(P + "timerpush", w); } catch (e) {} };
  const zugang = useRef(null);
  zugang.current = { sitzung, server };
  const anfrage = (pfad, opts) => weckerAnfrage(fetch, zugang.current.server, zugang.current.sitzung, pfad, opts);
  // Schlägt die Registrierung des Service Workers fehl, wird ready nie fertig
  const bereit = () => Promise.race([navigator.serviceWorker.ready,
    new Promise((_, nein) => setTimeout(() => nein(new Error("Service Worker nicht bereit")), 8000))]);
  const abo = async () => holeAbo(await bereit(), (await anfrage()).schluessel);
  const abgleich = useRef(null);
  if (!abgleich.current) abgleich.current = weckerAbgleich({
    lesen: () => { try { return JSON.parse(localStorage.getItem(P + "timer-gemeldet")); } catch (e) { return null; } },
    schreiben: (g) => speichere("timer-gemeldet", g),
    anfrage, abo, seite: window.location.origin + window.location.pathname,
  });
  const aktiv = wahl === "an" && lage === "bereit" && !!sitzung;

  useEffect(() => {
    if (!aktiv) return;
    let letzte = null;
    const melden = () => { if (Notification.permission === "granted") abgleich.current(TIMER.stand().timer); };
    const aufraeumen = async () => {
      try {
        const da = new Set(TIMER.stand().timer.map(t => "timer-" + t.id));
        for (const n of await (await bereit()).getNotifications()) if (/^timer-/.test(n.tag) && !da.has(n.tag)) n.close();
      } catch (e) {}
    };
    const geaendert = () => {
      const { timer } = TIMER.stand();
      if (timer === letzte) return; // nur eine Sekunde weiter
      letzte = timer;
      melden();
      aufraeumen();
    };
    const sichtbar = () => { if (!document.hidden) melden(); };
    geaendert();
    const ab = TIMER.abonnieren(geaendert);
    window.addEventListener("online", melden);
    document.addEventListener("visibilitychange", sichtbar);
    return () => { ab(); window.removeEventListener("online", melden); document.removeEventListener("visibilitychange", sichtbar); };
  }, [aktiv]);

  const einschalten = async () => {
    // Zuerst und ohne Umweg fragen: Safari erlaubt das nur direkt nach dem Tippen
    let erlaubnis = "denied";
    try { erlaubnis = await Notification.requestPermission(); } catch (e) {}
    setLage(pushLage());
    if (erlaubnis !== "granted") return melde("Ohne Erlaubnis für Mitteilungen klingeln Timer nur, solange die App offen ist.");
    try {
      await abo();
      setWahl("an");
      melde("Timer melden sich jetzt auch bei gesperrtem Handy.");
    } catch (e) {
      melde(e.status === 401 ? "Bitte melde dich neu an, um Mitteilungen einzuschalten."
        : "Mitteilungen ließen sich gerade nicht einschalten. Bitte später noch einmal versuchen.");
    }
  };
  const ausschalten = () => { setWahl("aus"); if (sitzung) abgleich.current([]); };
  return { lage, an: wahl === "an", fragen: !wahl && lage === "bereit" && !!sitzung, einschalten, ausschalten };
}

function StepTimer({ rezept, schritt, minuten, push }) {
  const { timer, jetzt } = useTimer();
  const t = timer.find(x => x.rezeptId === rezept.id && x.schritt === schritt);
  if (!t) {
    return <div className="timerbox"><button className="btn honig"
      onClick={() => TIMER.starten({ rezeptId: rezept.id, titel: rezept.titel, schritt, minuten })}>⏱ {Number.isInteger(minuten) ? fmtDauer(minuten) : fmtRest(Math.round(minuten * 60))} Timer starten</button></div>;
  }
  const rest = restSekunden(t, jetzt);
  return (<>
    <div className={"timerbox" + (rest ? "" : " fertig")}>
      <span className="zeit" role={rest ? "timer" : "alert"}>{rest ? fmtRest(rest) : "⏰ Fertig!"}</span>
      {!rest && fertigSeit(t, jetzt) && <span className="klein">{fertigSeit(t, jetzt)}</span>}
      <button className="btn leise" onClick={() => TIMER.beenden(t.id)}>{rest ? "Abbrechen" : "OK"}</button>
    </div>
    {rest > 0 && push.fragen && <button type="button" className="timerfrage" onClick={push.einschalten}>🔔 Auch bei gesperrtem Handy melden</button>}
  </>);
}

/* Alle laufenden Timer außer dem, der gerade groß zu sehen ist. Antippen führt zum Schritt. */
function TimerLeiste({ ausser, rezeptId, zumSchritt }) {
  const { timer, jetzt } = useTimer();
  const liste = timer.filter(t => !(ausser && t.rezeptId === rezeptId && t.schritt === ausser)).sort((a, b) => a.ende - b.ende);
  if (!liste.length) return null;
  return (
    <div className="timerleiste" role="group" aria-label="Laufende Timer">
      {liste.map(t => {
        const rest = restSekunden(t, jetzt);
        const wo = (t.rezeptId === rezeptId ? "" : t.titel + ", ") + "Schritt " + t.schritt;
        return (
          <div key={t.id} className={"lauf" + (rest ? "" : " fertig")}>
            <button type="button" className="hin" onClick={() => zumSchritt(t)}>
              <b>{rest ? "⏱ " + fmtRest(rest) : "⏰ Fertig!"}</b>
              <span>{[wo, !rest && fertigSeit(t, jetzt)].filter(Boolean).join(" · ")}</span>
            </button>
            <button type="button" className="weg" aria-label={(rest ? "Timer abbrechen: " : "Timer bestätigen: ") + wo}
              onClick={() => TIMER.beenden(t.id)}>{rest ? "✕" : "OK"}</button>
          </div>
        );
      })}
    </div>
  );
}

/* Letzte Seite im Kochmodus: was das Gericht gebracht hat */
function KochAbschluss({ rezept, ergebnis }) {
  const aufstieg = ergebnis.kategorien.find(k => k.aufstieg);
  return (
    <div className="abschluss" role="status">
      <h2 style={{ fontSize: 28 }}>Guten Appetit!</h2>
      <p style={{ opacity: .75, margin: "6px 0 0" }}>
        {rezept.titel} gekocht, {ergebnis.anzahl === 1 ? "zum ersten Mal" : "schon " + ergebnis.anzahl + "-mal"}.</p>
      {aufstieg && <Emblem rang={aufstieg.rang} kategorie={aufstieg.id} groesse={170} />}
      {ergebnis.kategorien.filter(k => k.aufstieg).map(k => <h2 key={k.id} className="neu">{k.name}: {RAENGE[k.rang].name} erreicht</h2>)}
      {ergebnis.level && <h2 className="neu" style={{ marginTop: 6 }}>Level {ergebnis.level} erreicht</h2>}
      <ul>
        {ergebnis.kategorien.map(k => (
          <li key={k.id}>
            <Emblem rang={k.rang} kategorie={k.id} groesse={58} />
            <span><b>{k.name}<span className="plus">+{k.plus}</span></b><small>{fehltText(k)}</small></span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function KochModus({ rezept, startSchritt = 0, schliessen, fertig, zuTimer, push, sprung }) {
  const [ergebnis, setErgebnis] = useState(null);
  const [idx, setIdx] = useState(Math.min(startSchritt, rezept.schritte.length)); // 0 = Zutatenübersicht, danach Schritte
  const [portionen, setPortionen] = useState(rezept.portionen || 1);
  const gesamt = rezept.schritte.length;
  const faktor = portionen / (rezept.portionen || 1);

  const zumSchritt = (schritt) => { setErgebnis(null); setIdx(Math.min(schritt, gesamt)); };
  // Mitteilung zu diesem Rezept angetippt, während der Kochmodus offen ist
  useEffect(() => { if (sprung) zumSchritt(sprung.schritt); }, [sprung]);

  // Bildschirm anlassen. Beim Sperren oder App-Wechsel verfällt das, deshalb danach neu anfordern.
  useEffect(() => {
    let lock = null, weg = false;
    const anfordern = async () => {
      if (document.hidden || !navigator.wakeLock) return;
      try {
        const neu = await navigator.wakeLock.request("screen");
        if (weg) neu.release().catch(() => {}); else lock = neu;
      } catch (e) {}
    };
    anfordern();
    document.addEventListener("visibilitychange", anfordern);
    return () => { weg = true; document.removeEventListener("visibilitychange", anfordern); if (lock) lock.release().catch(() => {}); };
  }, []);
  useEffect(() => {
    const tasten = (e) => {
      if (e.key === "ArrowRight") setIdx(i => Math.min(i + 1, gesamt));
      if (e.key === "ArrowLeft") setIdx(i => Math.max(i - 1, 0));
      if (e.key === "Escape") schliessen();
    };
    window.addEventListener("keydown", tasten);
    return () => window.removeEventListener("keydown", tasten);
  }, [gesamt, schliessen]);

  const schrittText = idx > 0 ? rezept.schritte[idx - 1] : "";
  const timerMin = timerMinuten(schrittText);
  const fortschritt = ((idx) / gesamt) * 100;
  // Zutaten des aktuellen Schritts: aus dem Import, sonst aus dem Text erkannt (auch bei alten Rezepten)
  const jeSchritt = useMemo(() => zutatenJeSchritt(rezept), [rezept]);
  const schrittZutaten = (idx > 0 && jeSchritt[idx - 1]) || [];

  return (
    <div className="cook" role="dialog" aria-label="Kochmodus">
      <div className="balken"><i style={{ width: fortschritt + "%" }} /></div>
      <div className="kopf">
        <strong style={{ fontFamily: "var(--schrift-titel)", fontSize: 17, marginRight: "auto", paddingRight: 8 }}>{rezept.titel}</strong>
        {!ergebnis && <span className="portion">
          <button onClick={() => setPortionen(p => Math.max(1, p - 1))} aria-label="Weniger Portionen">−</button>
          <span>{portionen} Port.</span>
          <button onClick={() => setPortionen(p => p + 1)} aria-label="Mehr Portionen">+</button>
        </span>}
        <button className="beenden" onClick={schliessen}>✕ Beenden</button>
      </div>

      <div className="inhalt">
        {!ergebnis && <div className="num">{idx === 0 ? "☰" : idx}</div>}
        {ergebnis ? <KochAbschluss rezept={rezept} ergebnis={ergebnis} /> : idx === 0 ? (
          <>
            <h2 style={{ color: "#F2CE79" }}>Alles bereitlegen</h2>
            <p className="klein" style={{ opacity: .75 }}>
              Mengen für {portionen} Portionen{portionen !== rezept.portionen ? " (umgerechnet)" : ""}.
            </p>
            <ul className="mise">
              {rezept.zutaten.map(z => (
                <li key={z.id}>
                  <b>{[fmtMenge(z.menge !== null && z.menge !== undefined ? z.menge * faktor : null), z.einheit].filter(Boolean).join(" ") || "–"}</b>
                  <span>{z.name}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="klein" style={{ opacity: .7, marginBottom: 10 }}>Schritt {idx} von {gesamt}</div>
            <div className="schritttext">{schrittText}</div>
            {schrittZutaten.length ? (
              <div className="schrittzutaten">
                <div className="klein" style={{ opacity: .7 }}>Dafür brauchst du</div>
                <ul className="mise">
                  {schrittZutaten.map((z, i) => (
                    <li key={i}>
                      <b>{[fmtMenge(z.menge !== null && z.menge !== undefined ? z.menge * faktor : null), z.einheit].filter(Boolean).join(" ") || "–"}</b>
                      <span>{z.name}{z.gesamt ? <small> (Menge fürs ganze Rezept)</small> : null}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {timerMin ? <StepTimer rezept={rezept} schritt={idx} minuten={timerMin} push={push} /> : null}
          </>
        )}
      </div>

      <TimerLeiste rezeptId={rezept.id} ausser={!ergebnis && timerMin ? idx : null}
        zumSchritt={(t) => {
          if (t.rezeptId !== rezept.id) return zuTimer(t);
          zumSchritt(t.schritt);
        }} />
      <div className="fuss">
        {!ergebnis && <button style={{ background: "rgba(255,255,255,.14)", color: "#F4F6EC" }}
          disabled={idx === 0} onClick={() => setIdx(i => Math.max(0, i - 1))}>← Zurück</button>}
        {ergebnis ? (
          <button style={{ background: "var(--honig)", color: "#2B2005" }} onClick={schliessen}>Fertig</button>
        ) : idx < gesamt ? (
          <button style={{ background: "var(--honig)", color: "#2B2005" }}
            onClick={() => setIdx(i => i + 1)}>{idx === 0 ? "Los geht's →" : "Weiter →"}</button>
        ) : (
          <button style={{ background: "var(--honig)", color: "#2B2005" }} onClick={() => { const e = fertig(); if (e) setErgebnis(e); else schliessen(); }}>Guten Appetit! ✓</button>
        )}
      </div>
    </div>
  );
}

/* ---------- Einkaufslisten ---------- */
const OPS_JE_ANFRAGE = 200; // wie in server/kern.mjs (opsAnwenden)
// Wie oft eine Liste nachgesehen wird: geöffnet, in der Übersicht, sonst in der App
const TAKT_MS = 4000, TAKT_UEBERSICHT_MS = 10000, TAKT_SONST_MS = 60000;
/* Live-Sync der Einträge aller Listen auf dem Server (geteilte und, mit `mitKonto`, eigene).
   `offen` ist die ID der geöffneten Liste, "alle" in der Übersicht, sonst null.
   Alle Änderungen laufen als Operationen, damit sie live synchronisiert werden können. */
function useEinkaufSync({ einkauf, ekRef, setEinkauf, syncUrl, offen, sitzung, mitKonto, sitzungUngueltig }) {
  const mitKontoRef = useRef(mitKonto);
  mitKontoRef.current = mitKonto;
  const ungueltigRef = useRef(sitzungUngueltig);
  ungueltigRef.current = sitzungUngueltig;
  // 401 vom Server: Sitzung verwerfen, Abgleich pausiert. Ausstehende Änderungen bleiben in
  // sync.ausstehend und gehen nach dem nächsten Anmelden automatisch raus.
  const pruefeAbmeldung = (e) => {
    if (!e || e.status !== 401) return false;
    if (ladeSitzung()) ungueltigRef.current();
    return true;
  };
  const laeuft = useRef({});
  const [verbunden, setVerbunden] = useState({});
  const markiere = (id, ok) => setVerbunden(v => (v[id] === ok ? v : { ...v, [id]: ok }));

  const abgleichen = async (id) => {
    const l = ((ekRef.current || {}).listen || []).find(x => x.id === id);
    const s = l && l.sync;
    // Neue Listen legt useListenKonto erst an; eigene ruhen, solange der Abgleich mit dem Konto aus ist
    if (!s || s.neu || (s.privat && !mitKontoRef.current) || laeuft.current[id]) return;
    if (!ladeSitzung()) { markiere(id, false); return; } // pausiert bis zur Anmeldung
    if (typeof navigator !== "undefined" && !navigator.onLine) { markiere(id, false); return; }
    laeuft.current[id] = true;
    try {
      // Der Server nimmt höchstens OPS_JE_ANFRAGE an, der Rest bleibt ausstehend
      const ops = (s.ausstehend || []).slice(0, OPS_JE_ANFRAGE);
      const anzahl = ops.length;
      const res = anzahl
        ? await sendeOps(syncUrl, s.listeId, ops)
        : await holeListe(syncUrl, s.listeId);
      // Nichts gesendet und nichts Neues auf dem Server: Liste weder neu speichern noch neu zeichnen
      if (anzahl || res.version !== s.version)
        setEinkauf(prev => listeAktualisieren(prev, id, x => abgleichUebernehmen(x, s.listeId, anzahl, res)));
      markiere(id, true);
      // Was während der Anfrage dazukam, gleich nachsenden statt auf den nächsten Takt zu warten
      if (anzahl) setTimeout(() => nachsenden(id), 60);
    } catch (e) { pruefeAbmeldung(e); markiere(id, false); }
    laeuft.current[id] = false;
  };
  const nachsenden = (id) => {
    const l = ((ekRef.current || {}).listen || []).find(x => x.id === id);
    if (l && l.sync && (l.sync.ausstehend || []).length) abgleichen(id);
  };

  const mutiere = (id, ops) => {
    if (!ops.length) return;
    setEinkauf(prev => listeAktualisieren(prev, id, l => listeMitOps(l, ops)));
    setTimeout(() => abgleichen(id), 60);
  };

  const syncIds = (einkauf.listen || []).filter(l => l.sync && !l.sync.neu).map(l => l.id).join(",");
  const zuletzt = useRef({});
  useEffect(() => {
    if (!syncIds || !sitzung) return;
    const nachsehen = (faellig) => syncIds.split(",").forEach(id => {
      if (!faellig(id, Date.now() - (zuletzt.current[id] || 0))) return;
      zuletzt.current[id] = Date.now();
      abgleichen(id);
    });
    const alle = () => nachsehen(() => true);
    const takt = (id) => id === offen ? TAKT_MS : offen === "alle" ? TAKT_UEBERSICHT_MS : TAKT_SONST_MS;
    // Beim Öffnen einer Liste oder der Übersicht sofort, sonst erst, wenn es Zeit ist
    nachsehen((id, seit) => id === offen || offen === "alle" || seit >= TAKT_SONST_MS);
    const t = setInterval(() => {
      if (document.visibilityState === "visible") nachsehen((id, seit) => seit >= takt(id) - 100);
    }, TAKT_MS);
    // Zurück in der App (Handy entsperrt, App gewechselt): sofort abgleichen
    const sichtbar = () => { if (document.visibilityState === "visible") alle(); };
    window.addEventListener("online", alle);
    document.addEventListener("visibilitychange", sichtbar);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", alle);
      document.removeEventListener("visibilitychange", sichtbar);
    };
  }, [offen, syncIds, syncUrl, sitzung, mitKonto]);

  return { verbunden, abgleichen, mutiere, pruefeAbmeldung, angemeldet: !!sitzung };
}

/* Welche Listen das Konto hat, samt Name und Status (Logik in listen-abgleich.mjs). Läuft wie der
   Rezept-Abgleich beim Start, beim Zurückkehren, alle 30 s und kurz nach Änderungen. */
function useListenKonto({ einkauf, ekRef, setEinkauf, server, sitzung, aktiv, pruefeAbmeldung, anderesKonto }) {
  const laeuft = useRef(null);
  const nochmal = useRef(false);
  const fehlend = useRef(new Set());
  const aktuell = useRef({});
  aktuell.current = { server, sitzung, aktiv, setEinkauf, pruefeAbmeldung, anderesKonto };

  const lauf = async () => {
    const token = aktuell.current.sitzung;
    try {
      const { anderesKonto: fremd } = await listenAbgleichen({
        anfrage: (pfad, body) => syncAnfrage(aktuell.current.server, pfad, { method: "POST", body: JSON.stringify(body) }),
        lesen: () => ekRef.current,
        schreiben: (fn) => aktuell.current.setEinkauf(fn),
        angelegt: (statistik, artikel) => statistikAufheben(zeilenBeimTeilen(statistik, artikel)),
        weiter: () => aktuell.current.sitzung === token && aktuell.current.aktiv,
        fehlend: fehlend.current,
      });
      if (fremd && aktuell.current.sitzung === token) {
        aktuell.current.setEinkauf(listenLoesen);
        aktuell.current.anderesKonto(fremd);
      }
    } catch (e) { aktuell.current.pruefeAbmeldung(e); }
  };
  const jetzt = () => {
    const c = aktuell.current;
    if (!c.sitzung || !c.aktiv || (typeof navigator !== "undefined" && !navigator.onLine)) return Promise.resolve();
    if (laeuft.current) { nochmal.current = true; return laeuft.current; }
    laeuft.current = lauf().then(() => {
      laeuft.current = null;
      if (nochmal.current) { nochmal.current = false; return jetzt(); }
    });
    return laeuft.current;
  };

  useEffect(() => {
    if (!sitzung || !aktiv) return;
    jetzt();
    const sichtbar = () => { if (document.visibilityState === "visible") jetzt(); };
    const t = setInterval(sichtbar, ABGLEICH_ALLE_MS);
    document.addEventListener("visibilitychange", sichtbar);
    window.addEventListener("online", sichtbar);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", sichtbar);
      window.removeEventListener("online", sichtbar);
    };
  }, [sitzung, aktiv, server]);
  const offen = offenSchluessel(einkauf);
  useEffect(() => {
    if (!sitzung || !aktiv || !offen) return;
    const t = setTimeout(jetzt, 1000);
    return () => clearTimeout(t);
  }, [offen]);
  return jetzt;
}

/* Rezepte und Kategorien über das Konto abgleichen (Logik in abgleich.mjs).
   Läuft beim Start, beim Zurückkehren in die App, alle 30 s und kurz nach Änderungen. */
function useRezeptSync({ sitzung, server, pausiert, rezepte, kategorien, lesen, schreiben, sitzungUngueltig, melde }) {
  const [stand, setStandState] = useState(ladeStand);
  const [info, setInfo] = useState({ laeuft: false, status: null, zuletzt: null, abgewiesen: 0 });
  const laeuft = useRef(false);
  const nochmal = useRef(false);
  const aktuell = useRef({});
  aktuell.current = { sitzung, server, pausiert, lesen, schreiben, sitzungUngueltig, melde };

  const setStand = (s) => {
    try { localStorage.setItem(P + "abgleich", JSON.stringify(s)); } catch (e) { return false; }
    setStandState(s);
    return true;
  };

  const jetzt = async () => {
    const c = aktuell.current;
    if (!c.sitzung || !ladeStand().aktiv) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) { setInfo(i => ({ ...i, status: "offline" })); return; }
    if (laeuft.current) { nochmal.current = true; return; }
    laeuft.current = true;
    setInfo(i => ({ ...i, laeuft: true }));
    const token = c.sitzung;
    const anfrage = async (pfad, body) => {
      const abbruch = new AbortController();
      const t = setTimeout(() => abbruch.abort(), ABGLEICH_ZEITLIMIT_MS);
      try {
        const res = await fetch(c.server.replace(/\/+$/, "") + pfad, {
          method: body ? "POST" : "GET", signal: abbruch.signal,
          headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) },
          body: body ? JSON.stringify(body) : undefined,
        });
        const daten = await res.json().catch(() => null);
        if (!res.ok || !daten) throw Object.assign(new Error((daten && daten.fehler) || "Fehler " + res.status), { status: res.status });
        return daten;
      } finally { clearTimeout(t); }
    };
    let ergebnis = null, status;
    try {
      ergebnis = await abgleichen({
        anfrage,
        lesen: () => ({ ...aktuell.current.lesen(), stand: ladeStand() }),
        schreiben: ({ stand: s, ...daten }) => aktuell.current.schreiben(daten) && setStand(s),
        pausiert: () => aktuell.current.pausiert || aktuell.current.sitzung !== token,
        geraet: sitzungsGeraet(),
      });
      status = ergebnis.status;
    } catch (e) {
      if (e.status === 401 && ladeSitzung() === token) aktuell.current.sitzungUngueltig();
      status = e.status === 404 ? "serverAlt" : e.status === 409 ? "zuViele" : "fehler";
    }
    setStandState(ladeStand());
    setInfo(i => ({
      laeuft: false, status,
      zuletzt: status === "ok" ? Date.now() : i.zuletzt,
      abgewiesen: ergebnis ? ergebnis.abgewiesen.length : 0,
    }));
    if (ergebnis && ergebnis.kopien) {
      aktuell.current.melde("Ein Rezept wurde auf zwei Geräten geändert. Deine Fassung liegt jetzt zusätzlich als Kopie vor.");
    }
    laeuft.current = false;
    if (nochmal.current) { nochmal.current = false; jetzt(); }
  };

  const aktiv = stand.aktiv === true;
  useEffect(() => {
    if (!sitzung || !aktiv) return;
    jetzt();
    const sichtbar = () => { if (document.visibilityState === "visible") jetzt(); };
    const t = setInterval(sichtbar, ABGLEICH_ALLE_MS);
    document.addEventListener("visibilitychange", sichtbar);
    window.addEventListener("online", sichtbar);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", sichtbar);
      window.removeEventListener("online", sichtbar);
    };
  }, [sitzung, aktiv, server]);
  // Kurz nach eigenen Änderungen und nach dem Verlassen des Formulars
  useEffect(() => {
    if (!sitzung || !aktiv || pausiert) return;
    const t = setTimeout(jetzt, 1500);
    return () => clearTimeout(t);
  }, [rezepte, kategorien, pausiert]);

  return {
    ...info, aktiv, entschieden: stand.aktiv !== null, angemeldet: !!sitzung, jetzt,
    einschalten: () => { setStand({ ...ladeStand(), aktiv: true }); },
    ausschalten: () => { setStand({ ...ladeStand(), aktiv: false }); },
    geloescht: (id) => { setStand(loeschungMerken(ladeStand(), id)); },
    /** Angemeldet ist ein anderes Konto als bisher: erst wieder abgleichen, wenn das bestätigt ist. */
    anderesKonto: (konto) => { if (ladeStand().kiste !== konto) setStand(leererStand()); },
    vergessen: () => { try { localStorage.removeItem(P + "abgleich"); } catch (e) {} setStandState(leererStand()); },
  };
}

function abgleichText(s) {
  if (s.laeuft) return "Wird abgeglichen …";
  const fehler = {
    offline: "Offline. Wird nachgeholt, sobald du wieder Netz hast.",
    serverAlt: "Der Server kennt den Abgleich noch nicht.",
    speicherVoll: "Der Speicher auf diesem Gerät ist voll, der Abgleich ist angehalten.",
    zuViele: "Zu viele Rezepte im Konto, neue werden nicht mehr hochgeladen.",
    fehler: "Gerade nicht erreichbar. Wird erneut versucht.",
  }[s.status];
  if (fehler) return fehler;
  if (s.abgewiesen) return s.abgewiesen + (s.abgewiesen === 1 ? " Rezept ist" : " Rezepte sind") + " zu groß und bleibt nur auf diesem Gerät.";
  return s.zuletzt ? "Zuletzt abgeglichen um " + new Date(s.zuletzt).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr." : "Eingeschaltet.";
}

/* Einmalige Frage, solange auf diesem Gerät noch nichts entschieden ist */
function AbgleichFrage({ sync, anzahl, listen }) {
  if (!sync.angemeldet || sync.entschieden || !(anzahl || listen)) return null;
  const was = [anzahl && (anzahl === 1 ? "Dein Rezept" : "Deine " + anzahl + " Rezepte"),
    listen && (listen === 1 ? "deine Einkaufsliste" : "deine " + listen + " Einkaufslisten")].filter(Boolean).join(" und ");
  return (
    <div className="panel" style={{ marginTop: 18 }}>
      <h3>Rezepte und Listen auf allen Geräten?</h3>
      <p className="klein ton" style={{ maxWidth: 560 }}>
        {was[0].toUpperCase() + was.slice(1)} {anzahl + listen === 1 ? "wird" : "werden"} mit deinem Konto verbunden und
        {anzahl + listen === 1 ? " ist" : " sind"} dann auf jedem Gerät gleich, auf dem du angemeldet bist.
      </p>
      <div className="zeile" style={{ marginTop: 10, flexWrap: "wrap" }}>
        <button className="btn primaer" onClick={sync.einschalten}>Verbinden</button>
        <button className="btn leise" onClick={sync.ausschalten}>Nicht jetzt</button>
      </div>
    </div>
  );
}

/* Kategorien für Einträge, die die eigene Wortliste nicht kennt, bei Open Food Facts
   nachschlagen (freie Produktdatenbank, gut für Markenprodukte). Ergebnisse – auch
   „nichts gefunden“ – merkt sich das Gerät, jeder Name wird nur einmal gefragt.
   Höchstens eine Anfrage alle 7 Sekunden (Open Food Facts erlaubt 10 Suchen pro Minute). */
const OFF_CACHE = P + "off-kategorien";
function ladeOffCache() { try { return JSON.parse(localStorage.getItem(OFF_CACHE)) || {}; } catch (e) { return {}; } }
const offSchluessel = (name) => String(name || "").trim().toLowerCase();

function useOffKategorien(einkauf, aktiv, online) {
  const [cache, setCache] = useState(ladeOffCache);
  const laeuft = useRef(false);
  const [tick, setTick] = useState(0);
  const fehlend = [];
  for (const l of (einkauf.listen || []).filter(listeIstAktiv)) for (const a of l.artikel) {
    const k = offSchluessel(a.name);
    if (!a.checked && k && !istKategorie(a.kategorie) && !(k in cache) && !kategorieRaten(a.name) && !fehlend.includes(k)) fehlend.push(k);
  }
  const naechster = fehlend[0] || null;
  useEffect(() => {
    if (!aktiv || !online || !naechster || laeuft.current) return;
    laeuft.current = true;
    let warten = 7000;
    (async () => {
      let kat = null, ok = false;
      try {
        const res = await fetch("https://search.openfoodfacts.org/search?q=" + encodeURIComponent(naechster)
          + "&page_size=10&langs=de&fields=categories");
        if (res.ok) { kat = kategorieAusOpenFoodFacts(await res.json()); ok = true; }
        else if (res.status === 429) warten = 60000;
      } catch (e) { warten = 30000; }
      if (ok) setCache(c => {
        const neu = { ...c, [naechster]: kat || "" };
        try { localStorage.setItem(OFF_CACHE, JSON.stringify(neu)); } catch (e) {}
        return neu;
      });
      // Pause vor der nächsten Anfrage; danach stößt die Änderung von `tick` den Effekt erneut an
      setTimeout(() => { laeuft.current = false; setTick(t => t + 1); }, warten);
    })();
  }, [aktiv, online, naechster, tick]);
  return (name) => cache[offSchluessel(name)] || null;
}

const mengeText = (a) => [fmtMenge(a.menge), a.einheit].filter(Boolean).join(" ");
// Was unter dem Namen steht: die Notiz. Einträge aus Rezepten haben noch Menge und Einheit, die stehen davor.
const zusatzText = (a) => [mengeText(a), a.notiz].filter(Boolean).join(", ");
function syncStatus(l, verbunden, angemeldet = true) {
  if (!istGeteilt(l)) return null;
  const ok = angemeldet && verbunden[l.id] !== false;
  return (
    <span className="livestatus" style={{ color: ok ? "var(--gruen)" : "var(--rot)" }}>
      <span className="punkt" style={{ background: ok ? "var(--gruen)" : "var(--rot)" }} />{ok ? "live" : angemeldet ? "getrennt" : "pausiert"}
    </span>
  );
}

/* Hinweis, wenn Teilen/Synchronisieren eine Anmeldung braucht. Lokale Listen gehen ohne. */
function AnmeldeHinweis({ text, zumAnmelden, children }) {
  return (
    <div style={{ margin: "6px 0 0" }}>
      <p className="klein ton" style={{ maxWidth: 620, margin: 0 }}>{text}</p>
      {children}
      <button className="btn primaer" style={{ marginTop: 10 }} onClick={zumAnmelden}>Anmelden</button>
    </div>
  );
}
const GAST_HINWEIS = "Gemeinsame Listen gibt es nur mit Konto, und Konten gibt es nur per Einladung. "
  + "Bitte die Person, die dir die Liste geschickt hat, um einen Einladungslink zur Rezeptkiste. "
  + "Hast du schon ein Konto? Dann melde dich an – danach geht es automatisch mit der Liste weiter.";
const BEITRITT_OFFEN = P + "beitritt-offen";

/* Blatt von unten mit Titel und Schließen; Escape und Tippen daneben schließen es auch */
function Blatt({ titel, schliessen, children }) {
  const zu = useRef(schliessen);
  zu.current = schliessen;
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") zu.current(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  return (
    <div className="sheet-hg" onClick={schliessen}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={titel} onClick={e => e.stopPropagation()}>
        <div className="zeile" style={{ justifyContent: "space-between" }}>
          <h2 style={{ minWidth: 0, overflowWrap: "anywhere" }}>{titel}</h2>
          <button className="zahnradknopf" onClick={schliessen} aria-label="Schließen" style={{ fontSize: 26 }}>×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------- Datenschutzerklärung (Text in datenschutz.mjs) ---------- */
/** Macht aus [Beschriftung](https://…) im Text Links. */
const mitLinks = (text) => text.split(/(\[[^\]]+\]\([^)]+\))/).map((teil, i) => {
  const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(teil);
  return m ? <a key={i} href={m[2]} target="_blank" rel="noreferrer">{m[1]}</a> : teil;
});
function DatenschutzBlatt({ schliessen }) {
  return (
    <Blatt titel="Datenschutzerklärung" schliessen={schliessen}>
      <div className="rechtstext">
        {datenschutzText().map(a => (
          <section key={a.titel}>
            <h3>{a.titel}</h3>
            {a.absaetze.map((t, i) => Array.isArray(t)
              ? <ul key={i}>{t.map(punkt => <li key={punkt}>{mitLinks(punkt)}</li>)}</ul>
              : <p key={i}>{mitLinks(t)}</p>)}
          </section>
        ))}
        <p className="klein ton">Stand: {DATENSCHUTZ_STAND.split("-").reverse().join(".")}</p>
      </div>
    </Blatt>
  );
}
function MenueZeile({ icon, text, info, rot, weiter, disabled, onClick }) {
  return (
    <button type="button" disabled={disabled} className={"menuezeile" + (rot ? " rot" : "")} onClick={onClick}>
      <Icon name={icon} />
      <span className="mtext">{text}{info && <small>{info}</small>}</span>
      {weiter && <span className="weiter" aria-hidden="true">›</span>}
    </button>
  );
}

/* Alle Aktionen einer Liste an einem Ort: das ⋯-Menü, gleich in der Übersicht und in der geöffneten Liste */
function ListenMenue({ liste, sync, setEinkauf, umbenennen, loeschen, melde, syncUrl, zumAnmelden, schliessen }) {
  const [blatt, setBlatt] = useState("menue");
  const [sicher, setSicher] = useState(null);
  const nameRef = useRef(null);
  const s = liste.sync && !liste.sync.neu ? liste.sync : null;
  const geteilt = istGeteilt(liste);
  const istAktiv = listeIstAktiv(liste);
  // Darstellung pro Liste, nur auf diesem Gerät (wird nicht synchronisiert)
  const alsKachel = liste.ansicht !== "liste";
  const einstellen = (felder) => setEinkauf(prev => listeAktualisieren(prev, liste.id, l => ({ ...l, ...felder })));
  const bestaetigt = (was, fn) => () => { if (sicher === was) { schliessen(); fn(); } else setSicher(was); };
  const aktivSetzen = () => {
    setEinkauf(prev => listeAktivSetzen(prev, liste.id, !istAktiv));
    melde("„" + liste.name + (istAktiv ? "“ ist jetzt inaktiv." : "“ ist wieder aktiv."));
    schliessen();
  };
  const namenSpeichern = () => {
    const name = nameRef.current.value.trim();
    if (!name) return;
    umbenennen(liste, name);
    schliessen();
  };

  if (blatt === "teilen") return <TeilenSheet liste={liste} sync={sync} setEinkauf={setEinkauf} syncUrl={syncUrl} melde={melde} zumAnmelden={zumAnmelden} schliessen={schliessen} />;
  if (blatt === "verlauf") return <VerlaufSheet liste={liste} syncUrl={syncUrl} sync={sync} schliessen={schliessen} />;
  if (blatt === "statistik") return <StatistikSheet liste={liste} syncUrl={syncUrl} sync={sync} schliessen={schliessen} />;
  if (blatt === "name") return (
    <Blatt titel="Liste umbenennen" schliessen={schliessen}>
      <input ref={nameRef} autoFocus defaultValue={liste.name} aria-label="Name der Liste" enterKeyHint="done"
        style={{ marginTop: 14 }} onKeyDown={e => { if (e.key === "Enter") namenSpeichern(); }} />
      <button className="btn primaer" style={{ marginTop: 12, width: "100%" }} onClick={namenSpeichern}>Speichern</button>
    </Blatt>
  );
  return (
    <Blatt titel={liste.name} schliessen={schliessen}>
      <div className="menuegruppe">
        <MenueZeile icon="leute" text="Teilen und einladen" weiter onClick={() => setBlatt("teilen")}
          info={!s ? null : !geteilt ? "Bisher nur auf deinen Geräten" : !sync.angemeldet ? "Pausiert, bitte anmelden" : (sync.verbunden[liste.id] !== false ? "Live" : "Getrennt") + " · Code " + s.listeId} />
        {s && <MenueZeile icon="uhr" text="Verlauf" weiter onClick={() => setBlatt("verlauf")} />}
        <MenueZeile icon="balken" text="Statistik" weiter onClick={() => setBlatt("statistik")}
          info={geteilt ? "Wer schreibt was auf, wer hakt was ab" : "Was wie oft auf der Liste steht"} />
      </div>
      <div className="menuegruppe">
        <div className="menuezeile">
          <Icon name="ansicht" /><span className="mtext">Ansicht</span>
          <div className="schalter" role="group" aria-label="Darstellung der Einträge">
            <button className={alsKachel ? "on" : ""} aria-pressed={alsKachel} onClick={() => einstellen({ ansicht: "kacheln" })}>Kacheln</button>
            <button className={!alsKachel ? "on" : ""} aria-pressed={!alsKachel} onClick={() => einstellen({ ansicht: "liste" })}>Liste</button>
          </div>
        </div>
        <label className="menuezeile umschalter">
          <Icon name="bild" /><span className="mtext">Icons anzeigen</span>
          <input type="checkbox" checked={liste.icons !== false} onChange={e => einstellen({ icons: e.target.checked })} />
        </label>
      </div>
      <div className="menuegruppe">
        <MenueZeile icon="stift" text="Umbenennen" onClick={() => setBlatt("name")} />
        <MenueZeile icon="archiv" text={istAktiv ? "Inaktiv setzen" : "Wieder aktivieren"} onClick={aktivSetzen}
          info={istAktiv ? "Bleibt erhalten, zählt aber nicht mehr mit" : "Zählt wieder mit und steht auf der Startseite"} />
      </div>
      <div className="menuegruppe">
        {liste.artikel.length > 0 && (
          <MenueZeile icon="leeren" rot text={sicher === "leeren" ? "Wirklich leeren?" : "Liste leeren"}
            info={geteilt && "Entfernt die Einträge für alle"}
            onClick={bestaetigt("leeren", () => sync.mutiere(liste.id, [{ typ: "leeren" }]))} />
        )}
        <MenueZeile icon="papierkorb" rot text={sicher === "loeschen" ? "Wirklich löschen?" : "Liste löschen"}
          info={liste.konto ? (geteilt ? "Auf allen deinen Geräten, die anderen behalten sie" : "Auf allen deinen Geräten")
            : geteilt && "Nur auf diesem Gerät, die anderen behalten sie"}
          onClick={bestaetigt("loeschen", () => loeschen(liste))} />
      </div>
    </Blatt>
  );
}

/* Übersicht: nur die Listen. Alles zum Anlegen steckt hinter „Neu“, alles zu einer Liste hinter ihrem ⋯ */
function EinkaufView({ rezepte, einkauf, setEinkauf, umbenennen, loeschen, sync, oeffnen, vorauswahl, melde, syncUrl, startCode, zumAnmelden }) {
  const listen = einkauf.listen || [];
  const aktiv = listen.filter(listeIstAktiv);
  const inaktiv = listen.filter(l => !listeIstAktiv(l));
  const juengste = [...aktiv].sort((a, b) => (b.geaendert || 0) - (a.geaendert || 0))[0];
  const [auswahl, setAuswahl] = useState(() => {
    const a = {};
    if (vorauswahl) { const r = rezepte.find(x => x.id === vorauswahl); if (r) a[r.id] = r.portionen; }
    return a;
  });
  const [ohne, setOhne] = useState({});
  const [ziel, setZiel] = useState(vorauswahl && juengste ? juengste.id : "neu");
  // Offenes Blatt: "neu" (Auswahl), "leer", "rezepte" oder "beitreten"
  const [blatt, setBlatt] = useState(vorauswahl ? "rezepte" : null);
  const [menueId, setMenueId] = useState(null);
  const nameRef = useRef(null);
  const [beitrittCode, setBeitrittCode] = useState(startCode || "");

  const anlegen = (liste) => {
    setEinkauf(prev => ({ ...prev, listen: [...(prev.listen || []), liste] }));
    return liste;
  };

  const neueListeAnlegen = () => {
    const l = anlegen(neueEinkaufsliste(nameRef.current.value.trim() || "Einkaufsliste"));
    oeffnen(l.id);
  };

  const beitreten = async (code) => {
    const id = String(code || "").trim().replace(/^.*#liste=/, "");
    if (!id) return;
    const schonDa = listen.find(l => l.sync && l.sync.listeId === id);
    if (schonDa) { oeffnen(schonDa.id); return; }
    if (!sync.angemeldet) {
      // Merken: nach dem Anmelden tritt die App der Liste automatisch bei
      try { localStorage.setItem(BEITRITT_OFFEN, id); } catch (e) {}
      zumAnmelden();
      return;
    }
    try {
      const res = await holeListe(syncUrl, id);
      const l = anlegen(neueEinkaufsliste("Gemeinsame Liste", {
        artikel: res.artikel, sync: { listeId: id, version: res.version, ausstehend: [] },
      }));
      setBeitrittCode("");
      melde("Gemeinsamer Liste beigetreten.");
      oeffnen(l.id);
    } catch (e) {
      if (sync.pruefeAbmeldung(e)) { melde("Bitte erneut anmelden, um der Liste beizutreten."); return; }
      setBlatt("beitreten"); // beim Öffnen über einen Link: Code steht im Feld, gleich noch einmal versuchen
      melde("Liste nicht gefunden oder Server nicht erreichbar.");
    }
  };
  useEffect(() => {
    if (!startCode) return;
    if (sync.angemeldet) beitreten(startCode);
    else try { localStorage.setItem(BEITRITT_OFFEN, String(startCode)); } catch (e) {}
  }, []);

  const anzahlRezepte = Object.keys(auswahl).length;
  // Zutaten aus Rezepten gehen nur in aktive Listen
  const zielListe = aktiv.find(l => l.id === ziel);

  const ausRezepten = () => {
    const gewaehlt = gewaehlteRezepte(rezepte, auswahl, ohne);
    const zutaten = fasseZusammen(gewaehlt);
    if (!zutaten.length) { melde("Wähle mindestens eine Zutat aus."); return; }
    if (zielListe) {
      sync.mutiere(zielListe.id, zutatenHinzufuegenOps(zielListe.artikel, zutaten));
      melde(hinzugefuegtText(zutaten.length, zielListe.name));
      oeffnen(zielListe.id);
    } else {
      const titel = gewaehlt.map(x => x.rezept.titel).filter(Boolean);
      const name = titel.length > 2 ? titel.slice(0, 2).join(", ") + " …" : titel.join(", ");
      const l = anlegen(neueEinkaufsliste(name || "Einkaufsliste", { artikel: zutaten }));
      oeffnen(l.id);
    }
  };

  const kachel = (l) => {
    const offen = l.artikel.filter(a => !a.checked).length;
    const erledigt = l.artikel.length - offen;
    const istAktiv = listeIstAktiv(l);
    return (
      <div key={l.id} className={"kachelrahmen" + (istAktiv ? "" : " inaktiv")}>
          <button className="listenkachel" onClick={() => oeffnen(l.id)}>
            <span className="zeile" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <span className="lname">{l.name}</span>
              {syncStatus(l, sync.verbunden, sync.angemeldet)}
            </span>
            <span className="klein ton">
              {!l.artikel.length ? "leer" : offen ? offen + " offen · " + l.artikel.length + " Artikel" : "alles erledigt"}
            </span>
            {l.artikel.length > 0 && (
              <span className="fortschritt"><i style={{ width: (erledigt / l.artikel.length * 100) + "%" }} /></span>
            )}
            {offen > 0 && (
              <span className="lvorschau">{l.artikel.filter(a => !a.checked).slice(0, 4).map(a => a.name).join(" · ")}{offen > 4 ? " …" : ""}</span>
            )}
          </button>
          <button className="kachelmenue" onClick={() => setMenueId(l.id)} aria-haspopup="dialog"
            aria-label={"Aktionen für „" + l.name + "“"} title="Aktionen"><Icon name="punkte" /></button>
      </div>
    );
  };

  const zu = () => setBlatt(null);
  const menueListe = menueId && listen.find(l => l.id === menueId);

  return (
    <div style={{ marginTop: 18 }}>
      <div className="listenkopf">
        <h1>Einkaufslisten</h1>
        <button className="btn primaer" aria-haspopup="dialog" onClick={() => setBlatt("neu")}><Icon name="plus" />Neu</button>
      </div>
      {startCode && !sync.angemeldet && (
        <div className="panel" role="status">
          <h3>Einladung zu einer gemeinsamen Liste</h3>
          <AnmeldeHinweis text={GAST_HINWEIS} zumAnmelden={zumAnmelden} />
        </div>
      )}
      {aktiv.length > 0 && <div className="listenraster">{aktiv.map(kachel)}</div>}
      {!aktiv.length && (
        <div className="leer" style={{ padding: "36px 16px" }}>
          <p>{inaktiv.length ? "Keine aktive Einkaufsliste." : "Noch keine Einkaufsliste."}</p>
          <p className="klein">Tipp oben auf „Neu“, um eine anzulegen oder einer gemeinsamen Liste beizutreten.</p>
        </div>
      )}
      {inaktiv.length > 0 && (
        <details className="inaktivbereich">
          <summary>Inaktiv ({inaktiv.length})</summary>
          <p className="klein ton" style={{ margin: "4px 0 0" }}>
            Zählen nicht beim Einkaufs-Badge, erscheinen nicht auf der Startseite und nicht als Ziel für Rezepte.</p>
          <div className="listenraster" style={{ marginTop: 10 }}>{inaktiv.map(kachel)}</div>
        </details>
      )}

      <div className="menuegruppe" style={{ marginTop: 22, background: "var(--karte)" }}>
        <MenueZeile icon="balken" text="Meine Statistik" info="Was du über alle Listen aufschreibst und abhakst" weiter
          onClick={() => setBlatt("statistik")} />
      </div>
      {blatt === "statistik" && <MeineStatistikSheet einkauf={einkauf} setEinkauf={setEinkauf} syncUrl={syncUrl} sync={sync} schliessen={zu} />}

      {blatt === "neu" && (
        <Blatt titel="Neue Liste" schliessen={zu}>
          <div className="menuegruppe">
            <MenueZeile icon="plus" text="Leere Liste" weiter onClick={() => setBlatt("leer")} />
            <MenueZeile icon="buch" text="Aus Rezepten" info="Rezepte und Zutaten auswählen" weiter onClick={() => setBlatt("rezepte")} />
            <MenueZeile icon="leute" text="Gemeinsamer Liste beitreten" info="Mit Code oder Einladungslink" weiter onClick={() => setBlatt("beitreten")} />
          </div>
        </Blatt>
      )}
      {blatt === "leer" && (
        <Blatt titel="Leere Liste" schliessen={zu}>
          <input ref={nameRef} autoFocus placeholder="Name, z. B. Wocheneinkauf" aria-label="Name der Liste" enterKeyHint="done"
            style={{ marginTop: 14 }} onKeyDown={e => { if (e.key === "Enter") neueListeAnlegen(); }} />
          <button className="btn primaer" style={{ marginTop: 12, width: "100%" }} onClick={neueListeAnlegen}>Anlegen</button>
        </Blatt>
      )}
      {blatt === "rezepte" && (
        <Blatt titel="Zutaten aus Rezepten" schliessen={zu}>
          {!rezepte.length && <p className="klein ton">Leg zuerst ein Rezept an, dann kannst du hier auswählen.</p>}
          {rezepte.length > 0 && aktiv.length > 0 && <>
            <label className="feld" htmlFor="ek-ziel">Wohin?</label>
            <select id="ek-ziel" value={zielListe ? ziel : "neu"} onChange={e => setZiel(e.target.value)}>
              <option value="neu">Neue Liste anlegen</option>
              {aktiv.map(l => <option key={l.id} value={l.id}>Zu „{l.name}“ hinzufügen</option>)}
            </select>
          </>}
          <RezeptAuswahl rezepte={rezepte} auswahl={auswahl} setAuswahl={setAuswahl} ohne={ohne} setOhne={setOhne} />
          {rezepte.length > 0 && (
            <div className="sheetfuss">
              <button className="btn primaer" style={{ width: "100%" }} disabled={!anzahlRezepte} onClick={ausRezepten}>
                {zielListe ? "Hinzufügen" : "Liste erstellen"} ({anzahlRezepte} {anzahlRezepte === 1 ? "Rezept" : "Rezepte"})
              </button>
            </div>
          )}
        </Blatt>
      )}
      {blatt === "beitreten" && (
        <Blatt titel="Gemeinsamer Liste beitreten" schliessen={zu}>
          {!sync.angemeldet ? (
            <AnmeldeHinweis text="Gemeinsame Listen gibt es nur mit Anmeldung, und Konten gibt es nur per Einladung." zumAnmelden={zumAnmelden} />
          ) : <>
            <p className="klein ton">
              Hat dir jemand einen Code oder Einladungslink geschickt? Die gemeinsame Liste kommt als neue Liste dazu.
            </p>
            <input value={beitrittCode} placeholder="Code oder Einladungslink" aria-label="Code oder Einladungslink"
              onChange={e => setBeitrittCode(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") beitreten(beitrittCode); }} />
            <button className="btn primaer" disabled={!beitrittCode.trim()} style={{ marginTop: 12, width: "100%" }}
              onClick={() => beitreten(beitrittCode)}>Beitreten</button>
          </>}
        </Blatt>
      )}

      {menueListe && <ListenMenue key={menueListe.id} liste={menueListe} sync={sync} setEinkauf={setEinkauf}
        umbenennen={umbenennen} loeschen={loeschen} melde={melde} syncUrl={syncUrl}
        zumAnmelden={zumAnmelden} schliessen={() => setMenueId(null)} />}
    </div>
  );
}

/* Eintrag bearbeiten: Name, Menge, Einheit und eine freie Notiz */
function ArtikelSheet({ artikel, nachschlagen, speichern, entfernen, schliessen }) {
  // Name und Notiz verwaltet der Browser selbst (siehe ArtikelEingabe)
  const nameRef = useRef(null);
  const notizRef = useRef(null);
  const [nameLeer, setNameLeer] = useState(!artikel.name);
  const [kategorie, setKategorie] = useState(istKategorie(artikel.kategorie) ? artikel.kategorie : "");
  // Die automatische Kategorie wird erst bestimmt, wenn der Name fertig eingegeben ist (Feld verlassen)
  const [fertigerName, setFertigerName] = useState(artikel.name || "");
  const automatisch = KATEGORIEN.find(k => k.id === kategorieVon({ name: fertigerName }, nachschlagen)).name;
  const ok = () => {
    const name = nameRef.current.value.trim();
    if (!name) return;
    speichern({ name, menge: null, einheit: "", notiz: notizRef.current.value.trim(), kategorie });
  };
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") schliessen(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  return (
    <div className="sheet-hg" onClick={schliessen}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Eintrag bearbeiten" onClick={e => e.stopPropagation()}>
        <h2>Eintrag bearbeiten</h2>
        <label className="feld" htmlFor="as-name">Name</label>
        <input id="as-name" ref={nameRef} defaultValue={artikel.name || ""} onChange={e => setNameLeer(!e.target.value.trim())}
          onBlur={e => setFertigerName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") ok(); }} />
        <label className="feld" htmlFor="as-notiz">Notiz</label>
        <input id="as-notiz" ref={notizRef} defaultValue={zusatzText(artikel)} placeholder="z. B. 500 g, 2 Packungen, Bio"
          onKeyDown={e => { if (e.key === "Enter") ok(); }} />
        <label className="feld" htmlFor="as-kategorie">Kategorie</label>
        <select id="as-kategorie" value={kategorie} onChange={e => setKategorie(e.target.value)}>
          <option value="">Automatisch ({automatisch})</option>
          {KATEGORIEN.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
        </select>
        {artikel.quellen && artikel.quellen.length > 0 && (
          <p className="klein ton" style={{ margin: "10px 0 0" }}>Aus: {artikel.quellen.join(", ")}</p>
        )}
        <div className="zeile" style={{ marginTop: 18, flexWrap: "wrap" }}>
          <button className="btn primaer" onClick={ok} disabled={nameLeer} style={{ flex: 1 }}>Speichern</button>
          <button className="btn leise" onClick={schliessen}>Abbrechen</button>
          <button className="btn gefahr" onClick={entfernen}>Entfernen</button>
        </div>
      </div>
    </div>
  );
}

/* Ein Eintrag, je nach Einstellung der Liste als Kachel (Tippen hakt ab, keine Checkbox)
   oder als Zeile mit Checkbox. */
/* Gedrückt halten (ca. ½ s) löst `aktion` aus; der Klick danach (Abhaken) wird geschluckt.
   Rechtsklick bzw. das Kontextmenü am Handy löst dasselbe aus. */
function useLangDruck(aktion, ms = 450) {
  const timer = useRef(null);
  const start = useRef(null);
  const ausgeloest = useRef(false);
  const stopp = () => { clearTimeout(timer.current); timer.current = null; };
  const ausloesen = () => {
    stopp();
    ausgeloest.current = true;
    try { if (navigator.vibrate) navigator.vibrate(15); } catch (e) {}
    aktion();
  };
  return {
    onPointerDown: (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      ausgeloest.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      stopp();
      timer.current = setTimeout(ausloesen, ms);
    },
    onPointerMove: (e) => {
      // Wer scrollt, will nicht bearbeiten
      if (timer.current && start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) stopp();
    },
    onPointerUp: stopp,
    onPointerCancel: stopp,
    onPointerLeave: stopp,
    onContextMenu: (e) => { e.preventDefault(); if (!ausgeloest.current) ausloesen(); },
    onClickCapture: (e) => {
      if (ausgeloest.current) { e.preventDefault(); e.stopPropagation(); ausgeloest.current = false; }
    },
  };
}

function ArtikelEintrag({ a, alsKachel, icon, abhaken, bearbeiten }) {
  const zusatz = zusatzText(a);
  const druck = useLangDruck(bearbeiten);
  const stift = (
    <button className="kachel-edit" onClick={bearbeiten} aria-label={"„" + a.name + "“ bearbeiten"} title="Bearbeiten">
      <Icon name="stift" />
    </button>
  );
  if (!alsKachel) return (
    <div className={"shopitem artikel zeilenartikel" + (a.checked ? " done" : "")}>
      <label className="zhaupt" {...druck}>
        <input type="checkbox" className="haken" checked={!!a.checked} onChange={abhaken} />
        {icon && <span className="zicon" aria-hidden="true">{icon}</span>}
        <span className="name">
          {a.name}
          {zusatz && <span className="zzusatz">{zusatz}</span>}
          {a.quellen && a.quellen.length > 1 && <span className="quelle">aus {a.quellen.length} Rezepten</span>}
        </span>
      </label>
      {stift}
    </div>
  );
  return (
    <div className={"kachel" + (a.checked ? " done" : "")}>
      <button className="kachel-haupt" onClick={abhaken} aria-pressed={!!a.checked} {...druck}
        aria-label={(a.checked ? "Erledigt: " : "") + [a.name, zusatz].filter(Boolean).join(", ")}>
        {(icon || a.checked) && (
          <span className="kkopf" aria-hidden="true">
            {a.checked && <span className="kreis" />}
            {icon && <span className="kicon">{icon}</span>}
          </span>
        )}
        <span className="kname">{a.name}</span>
        {zusatz && <span className="kmenge">{zusatz}</span>}
        {a.quellen && a.quellen.length > 1 && <span className="kquelle">aus {a.quellen.length} Rezepten</span>}
      </button>
      {stift}
    </div>
  );
}

/* Eingabezeile für neue Einträge. Den Text verwaltet der Browser selbst, nicht React: Ein Buchstabe
   zeichnet so nicht die ganze Liste neu, und nichts schreibt beim schnellen Tippen ins Feld zurück. */
function ArtikelEingabe({ hinzufuegen, ausRezepten }) {
  const feld = useRef(null);
  const [leer, setLeer] = useState(true);
  const dazu = () => {
    if (!hinzufuegen(feld.current.value)) return;
    feld.current.value = "";
    setLeer(true);
  };
  return (
    <div className="zeile" style={{ marginTop: 12 }}>
      <input ref={feld} placeholder="Artikel, z. B. 500 g Mehl" enterKeyHint="done" aria-label="Artikel hinzufügen"
        onChange={e => setLeer(!e.target.value.trim())}
        onKeyDown={e => { if (e.key === "Enter") dazu(); }} />
      <button className="iconknopf primaer" onClick={dazu} disabled={leer} aria-label="Artikel hinzufügen" title="Hinzufügen">
        <Icon name="plus" /></button>
      {ausRezepten && (
        <button className="iconknopf" onClick={ausRezepten} aria-haspopup="dialog" aria-label="Aus Rezepten hinzufügen" title="Aus Rezepten hinzufügen">
          <Icon name="buch" /></button>
      )}
    </div>
  );
}

/* Alles zum Teilen einer Liste: gemeinsame Liste starten, einladen, Status, verlassen. Geteilt wird immer per eigenem Knopfdruck, weil iOS den
   Teilen-Dialog nur direkt nach einem Tippen öffnet (nicht erst nach einer Server-Antwort). */
function TeilenSheet({ liste, sync, setEinkauf, syncUrl, melde, zumAnmelden, schliessen }) {
  const [admin, setAdmin] = useState(null);
  const [neuerLink, setNeuerLink] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const [sicher, setSicher] = useState(false);
  const { angemeldet } = sync;
  const s = istGeteilt(liste) ? liste.sync : null;
  const verbunden = sync.verbunden[liste.id] !== false;
  const ausstehend = s ? (s.ausstehend || []).length : 0;
  const anfrage = (pfad, opts) => kontoAnfrage((u, i) => fetch(u, i), syncUrl, pfad, { token: ladeSitzung(), ...opts });
  useEffect(() => {
    if (!angemeldet) return;
    let da = true;
    anfrage("").then(r => { if (da && r.ok) setAdmin(!!r.daten && r.daten.nutzer.rolle === "admin"); });
    return () => { da = false; };
  }, [angemeldet]);
  const starteGemeinsam = async () => {
    try {
      // Steht die Liste schon im Konto, wird sie nur freigegeben
      const imKonto = await sync.imKonto(liste.id);
      if (imKonto) {
        setEinkauf(prev => listeAktualisieren(prev, liste.id, l => {
          const { privat, ...rest } = l.sync;
          return { ...l, sync: rest };
        }));
        melde("Gemeinsame Liste gestartet – teile die Einladung.");
        return;
      }
      const res = await erstelleListe(syncUrl, liste.artikel);
      statistikAufheben(zeilenBeimTeilen(liste.statistik, res.artikel));
      setEinkauf(prev => listeAktualisieren(prev, liste.id, l => ({
        ...l, artikel: res.artikel, statistik: null, sync: { listeId: res.id, version: res.version, ausstehend: [] },
      })));
      melde("Gemeinsame Liste gestartet – teile die Einladung.");
    } catch (e) {
      if (sync.pruefeAbmeldung(e)) { melde("Bitte erneut anmelden, um die Liste zu teilen."); return; }
      melde("Server nicht erreichbar: " + (e.message || "unbekannter Fehler"));
    }
  };
  const verlassen = () => {
    if (!sicher) { setSicher(true); return; }
    // Die Kopie ist eine neue eigene Liste
    setEinkauf(prev => listeAktualisieren(austragenMerken(prev, liste), liste.id, ({ konto, ...l }) => ({ ...l, sync: null })));
    melde("„" + liste.name + "“ wird nicht mehr abgeglichen.");
    schliessen();
  };
  const codeTeilen = async () => {
    if (!s) return;
    const link = location.origin + location.pathname + "#liste=" + s.listeId;
    const text = "Mach bei unserer Einkaufsliste „" + liste.name + "“ mit!\nRezeptkiste öffnen → Einkauf → „Neu“ → „Gemeinsamer Liste beitreten“ → Code: "
      + s.listeId + "\nOder direkt per Link: " + link;
    try {
      if (navigator.share) { await navigator.share({ title: "Gemeinsame Einkaufsliste", text }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text); melde("Einladung in die Zwischenablage kopiert."); }
    catch (e) { melde("Code der Liste: " + s.listeId); }
  };

  const teilen = async () => { setLaeuft(true); await starteGemeinsam(); setLaeuft(false); };
  const linkErzeugen = async () => {
    setLaeuft(true);
    const r = await anfrage("/einladungen", { methode: "POST", body: { rolle: "nutzer" } });
    setLaeuft(false);
    if (!r.ok) { melde(kontoFehlerText(r)); return; }
    setNeuerLink(einladungsLink(location.origin + location.pathname, r.daten.einladung, syncUrl, s.listeId));
  };
  const linkSenden = async () => {
    const text = "Mach bei unserer Einkaufsliste „" + liste.name + "“ mit! Öffne den Link und leg dein Konto an "
      + "(7 Tage gültig, nur einmal nutzbar):\n" + neuerLink;
    try {
      if (navigator.share) { await navigator.share({ title: "Einladung zur Einkaufsliste", text }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(neuerLink); melde("Einladungslink kopiert."); }
    catch (e) { melde("Kopieren ging nicht – bitte den Link markieren und kopieren."); }
  };

  return (
    <Blatt titel="Teilen und einladen" schliessen={schliessen}>
      {!s ? <>
        <h3 style={{ marginTop: 14 }}>Gemeinsam einkaufen</h3>
        {!angemeldet ? (
          <AnmeldeHinweis zumAnmelden={zumAnmelden}
            text="Zum Teilen und Synchronisieren bitte anmelden. Diese Liste funktioniert auf diesem Gerät auch ohne Konto." />
        ) : <>
          <p className="klein ton">Alle Eingeladenen sehen diese Liste und können abhaken, ergänzen und bearbeiten, auch während jemand im Laden steht.</p>
          <button className="btn primaer" disabled={laeuft} onClick={teilen}>Gemeinsame Liste starten</button>
        </>}
      </> : <>
        <p className="klein" style={{ margin: "10px 0 0" }}>
          <span className="punkt" style={{ background: angemeldet && verbunden ? "var(--gruen)" : "var(--rot)" }} />
          {!angemeldet ? "Pausiert" : verbunden ? "Verbunden" : "Getrennt, Änderungen werden nachgereicht"}
          {ausstehend > 0 && <> {" · "}{ausstehend} Änderung{ausstehend === 1 ? "" : "en"} ausstehend</>}
        </p>
        {!angemeldet ? (
          <AnmeldeHinweis zumAnmelden={zumAnmelden}
            text="Deine Änderungen bleiben auf diesem Gerät gespeichert und gehen nach dem Anmelden automatisch raus." />
        ) : <>
          <h3 style={{ marginTop: 14 }}>Hat schon ein Konto</h3>
          <p className="klein ton" style={{ margin: "4px 0 8px" }}>
            Code der Liste: <b>{s.listeId}</b>. Nur mit Leuten teilen, die mitlesen dürfen.</p>
          <button className="btn primaer" onClick={codeTeilen}>Einladung senden</button>
          <h3 style={{ marginTop: 18 }}>Hat noch kein Konto</h3>
          {!admin ? (
            <p className="klein ton">{admin === false
              ? "Konten gibt es nur per Einladung. Bitte jemanden mit Admin-Konto, die Person einzuladen."
              : "Wird geprüft … (nur online möglich)"}</p>
          ) : neuerLink ? (
            <>
              <input readOnly value={neuerLink} aria-label="Einladungslink" onFocus={e => e.target.select()} />
              <button className="btn primaer" style={{ marginTop: 8 }} onClick={linkSenden}>Link senden</button>
            </>
          ) : (
            <>
              <p className="klein ton" style={{ margin: "4px 0 8px" }}>Ein Link für beides: Konto anlegen und dieser Liste beitreten.</p>
              <button className="btn" disabled={laeuft} onClick={linkErzeugen}>Einladungslink erzeugen</button>
            </>
          )}
        </>}
      </>}
      {s && (
        <div className="menuegruppe" style={{ marginTop: 18 }}>
          {angemeldet && <MenueZeile icon="uhr" text="Jetzt aktualisieren" onClick={() => sync.abgleichen(liste.id)} />}
          <MenueZeile icon="leute" rot text={sicher ? "Wirklich verlassen?" : "Gemeinsame Liste verlassen"}
            info={liste.konto ? "Du behältst eine eigene Kopie" : "Die Liste bleibt als Kopie auf diesem Gerät"} onClick={verlassen} />
        </div>
      )}
    </Blatt>
  );
}

// `ohne` merkt sich abgewählte Zutaten: { rezeptId: { Zutatenindex: true } }
const gewaehlteRezepte = (rezepte, auswahl, ohne) => Object.entries(auswahl)
  .map(([id, portionen]) => {
    const r = rezepte.find(x => x.id === id);
    return r && { portionen, rezept: { ...r, zutaten: r.zutaten.filter((z, i) => !(ohne[id] || {})[i]) } };
  })
  .filter(Boolean);
const hinzugefuegtText = (n, liste) => n + (n === 1 ? " Zutat" : " Zutaten") + " zu „" + liste + "“ hinzugefügt.";

/* Rezepte suchen und ankreuzen, Portionen wählen und einzelne Zutaten abwählen.
   `auswahl` ist { rezeptId: Portionen }, `ohne` siehe gewaehlteRezepte. */
function RezeptAuswahl({ rezepte, auswahl, setAuswahl, ohne, setOhne }) {
  const [suche, setSuche] = useState("");
  const q = suche.trim().toLowerCase();
  const treffer = rezepte.filter(r => String(r.titel || "").toLowerCase().includes(q));
  const toggle = (r) => {
    setAuswahl(a => {
      const n = { ...a };
      if (n[r.id]) delete n[r.id]; else n[r.id] = r.portionen || 1;
      return n;
    });
    setOhne(o => ({ ...o, [r.id]: {} }));
  };
  const portionen = (r, delta) => setAuswahl(a => ({ ...a, [r.id]: Math.max(1, (a[r.id] || 1) + delta) }));
  const zutatToggle = (r, i) => setOhne(o => ({ ...o, [r.id]: { ...o[r.id], [i]: !(o[r.id] || {})[i] } }));
  return (<>
    {rezepte.length > 0 && (
      <input type="search" value={suche} placeholder="Rezept suchen" aria-label="Rezept suchen" enterKeyHint="search"
        style={{ marginTop: 12, marginBottom: 4 }} onChange={e => setSuche(e.target.value)} />
    )}
    {rezepte.length > 0 && !treffer.length && <p className="klein ton">Kein Rezept gefunden.</p>}
    {treffer.map(r => {
      const port = auswahl[r.id];
      const faktor = (port || 1) / (r.portionen || 1);
      const zutaten = r.zutaten.map((z, i) => ({ z, i })).filter(x => (x.z.name || "").trim());
      const weg = ohne[r.id] || {};
      const alleAn = zutaten.every(x => !weg[x.i]);
      return (
        <div key={r.id}>
          <div className="shopitem">
            <input type="checkbox" className="haken" checked={!!port} onChange={() => toggle(r)} id={"ek-" + r.id} />
            <label htmlFor={"ek-" + r.id} style={{ flex: 1, cursor: "pointer" }}>{r.titel}</label>
            {!!port && (
              <span className="portion" style={{ background: "var(--tag-bg)" }}>
                <button style={hellerKnopf} onClick={() => portionen(r, -1)} aria-label="Weniger Portionen">−</button>
                <span style={{ color: "var(--tinte)" }}>{port} Port.</span>
                <button style={hellerKnopf} onClick={() => portionen(r, 1)} aria-label="Mehr Portionen">+</button>
              </span>
            )}
          </div>
          {!!port && zutaten.length > 0 && (
            <div className="zutatwahl" role="group" aria-label={"Zutaten von " + r.titel}>
              <button className="btn leise klein"
                onClick={() => setOhne(o => ({ ...o, [r.id]: alleAn ? Object.fromEntries(zutaten.map(x => [x.i, true])) : {} }))}>
                {alleAn ? "Keine" : "Alle"}</button>
              {zutaten.map(({ z, i }) => (
                <label key={i}>
                  <input type="checkbox" className="haken" checked={!weg[i]} onChange={() => zutatToggle(r, i)} />
                  <span>{z.name}</span>
                  <span className="ton">{[z.menge === null || z.menge === undefined ? "" : fmtMenge(Number(z.menge) * faktor), z.einheit].filter(Boolean).join(" ")}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      );
    })}
  </>);
}

/* Aus einer geöffneten Liste heraus: Zutaten von Rezepten auf genau diese Liste setzen */
function RezeptSheet({ rezepte, hinzufuegen, schliessen }) {
  const [auswahl, setAuswahl] = useState({});
  const [ohne, setOhne] = useState({});
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") schliessen(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const gewaehlt = gewaehlteRezepte(rezepte, auswahl, ohne);
  const anzahl = fasseZusammen(gewaehlt).length;
  return (
    <div className="sheet-hg" onClick={schliessen}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Rezepte hinzufügen" onClick={e => e.stopPropagation()}>
        <div className="zeile" style={{ justifyContent: "space-between" }}>
          <h2>Rezepte hinzufügen</h2>
          <button className="zahnradknopf" onClick={schliessen} aria-label="Schließen" style={{ fontSize: 26 }}>×</button>
        </div>
        {!rezepte.length && <p className="klein ton">Leg zuerst ein Rezept an, dann kannst du hier auswählen.</p>}
        <RezeptAuswahl rezepte={rezepte} auswahl={auswahl} setAuswahl={setAuswahl} ohne={ohne} setOhne={setOhne} />
        {rezepte.length > 0 && (
          <div className="sheetfuss">
            <button className="btn primaer" style={{ width: "100%" }} disabled={!anzahl}
              onClick={() => hinzufuegen(gewaehlt)}>
              Hinzufügen ({anzahl} {anzahl === 1 ? "Zutat" : "Zutaten"})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* Eine Liste zum Einkaufen: nur die Einträge (Kacheln oder Liste), alles andere im ⋯-Menü der Liste */
function EinkaufListeView({ rezepte, liste, sync, nachschlagen, zurueck, umbenennen, loeschen, setEinkauf, melde, syncUrl, zumAnmelden }) {
  const [bearbeite, setBearbeite] = useState(null);
  const [menue, setMenue] = useState(false);
  const [ausRezept, setAusRezept] = useState(false);
  const mutiere = (ops) => sync.mutiere(liste.id, ops);
  const artikel = liste.artikel;
  const offen = artikel.filter(a => !a.checked);
  const erledigt = artikel.filter(a => a.checked);

  const hinzufuegen = (eingabe) => {
    const p = parseArtikelEingabe(eingabe);
    if (!p.name) return false;
    // „500 g Mehl“: Mehl mit der Notiz „500 g“
    const notiz = [fmtMenge(p.menge), p.einheit].filter(Boolean).join(" ");
    mutiere([{ typ: "ergaenzen", artikel: { key: "eigen-" + uid(), name: p.name, einheit: "", menge: null, notiz, checked: false, quellen: [] } }]);
    return true;
  };
  const rezepteHinzufuegen = (gewaehlt) => {
    const zutaten = fasseZusammen(gewaehlt);
    mutiere(zutatenHinzufuegenOps(artikel, zutaten));
    melde(hinzugefuegtText(zutaten.length, liste.name));
    setAusRezept(false);
  };

  const alsKachel = liste.ansicht !== "liste";
  const mitIcons = liste.icons !== false;
  const istAktiv = listeIstAktiv(liste);
  const aktivSetzen = (ja) => setEinkauf(prev => listeAktivSetzen(prev, liste.id, ja));
  const kacheln = (eintraege) => (
    <div className={alsKachel ? "kacheln" : "zeilen"}>
      {eintraege.map(a => (
        <ArtikelEintrag key={a.key} a={a} alsKachel={alsKachel} icon={mitIcons ? emojiVon(a, nachschlagen) : null}
          abhaken={() => mutiere([{ typ: "haken", key: a.key, checked: !a.checked }])}
          bearbeiten={() => setBearbeite(a.key)} />
      ))}
    </div>
  );
  const aktuellBearbeitet = bearbeite && artikel.find(a => a.key === bearbeite);

  return (
    <div style={{ marginTop: 10 }}>
      <button className="zurueck" onClick={zurueck}><Icon name="zurueck" />Alle Listen</button>
      <div className="listenkopf">
        <h1>{liste.name}</h1>
        <button className="iconknopf punkte" onClick={() => setMenue(true)} aria-haspopup="dialog" aria-label="Aktionen der Liste" title="Aktionen">
          <Icon name="punkte" /></button>
      </div>
      <div className="listenstatus klein">
        {syncStatus(liste, sync.verbunden, sync.angemeldet)}
        {artikel.length > 0 && <span className="ton">{offen.length ? offen.length + " offen" : "alles erledigt"}</span>}
      </div>
      {artikel.length > 0 && (
        <div className="fortschritt" role="progressbar" aria-label="Erledigt" aria-valuemin={0}
          aria-valuemax={artikel.length} aria-valuenow={erledigt.length}>
          <i style={{ width: (erledigt.length / artikel.length * 100) + "%" }} />
        </div>
      )}

      {!istAktiv && (
        <div className="inaktivhinweis">
          <span className="klein ton">Diese Liste ist inaktiv: kein Badge, nicht auf der Startseite, kein Ziel für Rezepte.</span>
          <button className="btn leise klein" onClick={() => aktivSetzen(true)}>Aktivieren</button>
        </div>
      )}
      <ArtikelEingabe hinzufuegen={hinzufuegen} ausRezepten={istAktiv ? () => setAusRezept(true) : null} />
      {ausRezept && <RezeptSheet rezepte={rezepte} hinzufuegen={rezepteHinzufuegen} schliessen={() => setAusRezept(false)} />}

      {!artikel.length && (
        <div className="leer" style={{ padding: "36px 16px" }}>
          <p>Die Liste ist noch leer.</p>
          <p className="klein">Tipp oben ein, was du brauchst – bei „500 g Mehl“ landet „500 g“ in der Notiz.</p>
        </div>
      )}
      {nachKategorien(offen, nachschlagen).map(g => (
        <section key={g.id} aria-label={g.name}>
          <div className="katkopf"><h3>{g.name}</h3><span className="klein ton">{g.artikel.length}</span></div>
          {kacheln(g.artikel)}
        </section>
      ))}
      {erledigt.length > 0 && <>
        <div className="abschnitt">
          <h3>Erledigt ({erledigt.length})</h3>
          <button className="btn leise klein" onClick={() => mutiere(erledigt.map(a => ({ typ: "entfernen", key: a.key })))}>
            Erledigte entfernen</button>
        </div>
        {kacheln(erledigt)}
      </>}

      {menue && <ListenMenue liste={liste} sync={sync} setEinkauf={setEinkauf} umbenennen={umbenennen} loeschen={loeschen}
        melde={melde} syncUrl={syncUrl} zumAnmelden={zumAnmelden} schliessen={() => setMenue(false)} />}

      {aktuellBearbeitet && (
        <ArtikelSheet key={aktuellBearbeitet.key} artikel={aktuellBearbeitet} nachschlagen={nachschlagen}
          schliessen={() => setBearbeite(null)}
          speichern={(felder) => { mutiere([{ typ: "aendern", key: aktuellBearbeitet.key, felder }]); setBearbeite(null); }}
          entfernen={() => { mutiere([{ typ: "entfernen", key: aktuellBearbeitet.key }]); setBearbeite(null); }} />
      )}
    </div>
  );
}

/* Wer im Verlauf etwas gemacht hat; Gerätenamen ohne Anmeldung sind gekennzeichnet. */
function VerlaufWer({ zeile }) {
  return <>
    <b className={zeile.geraet ? "verlauf-geraet" : ""}>{zeile.wer}</b>
    {zeile.geraet && <span className="verlauf-marke" title="Gerätename, keine Anmeldung">Gerät</span>}
  </>;
}

/* Was eine Person innerhalb von zwei Stunden gemacht hat. Eine einzelne Änderung steht als Satz da,
   mehrere sind zusammengefasst und lassen sich mit Uhrzeiten aufklappen. */
function VerlaufBlock({ block }) {
  const [offen, setOffen] = useState(false);
  const { eintraege, von, bis } = block;
  const z = verlaufZeile(eintraege[0]);
  const [vorher, nachher] = z.was.split("{a}");
  if (eintraege.length === 1) return (
    <li>
      <span className="verlauf-text"><VerlaufWer zeile={z} /> {vorher}{nachher !== undefined && <><b>{z.artikel}</b>{nachher}</>}</span>
      <span className="klein ton verlauf-zeit">{verlaufUhrzeit(bis)}</span>
    </li>
  );
  const start = verlaufUhrzeit(von), ende = verlaufUhrzeit(bis);
  return (
    <li className="verlauf-block">
      <button type="button" className="verlauf-kopf" aria-expanded={offen} onClick={() => setOffen(!offen)}>
        <span className="verlauf-text"><VerlaufWer zeile={z} /></span>
        <span className="klein ton verlauf-zeit">{start === ende ? ende : start + "–" + ende}</span>
        <span className="verlauf-pfeil" aria-hidden="true">›</span>
      </button>
      {offen ? (
        <div className="verlauf-einzeln">
          {verlaufNachArt(eintraege).map(g => (
            <section key={g.label} aria-label={g.label}>
              <h4>{g.label}</h4>
              <ul>
                {g.eintraege.map(e => (
                  <li key={e.nr}>
                    <span className="verlauf-text">{e.name}{e.felder && <span className="ton"> ({e.felder})</span>}</span>
                    <span className="klein ton verlauf-zeit">{verlaufUhrzeit(e.zeit)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : verlaufZusammenfassung(eintraege).map(t => (
        <p key={t.label} className="verlauf-summe"><span className="ton">{t.label}:</span> {t.artikel.join(", ")}</p>
      ))}
    </li>
  );
}

/* Verlauf einer geteilten Liste: wer hat wann was hinzugefügt, geändert oder abgehakt.
   Kommt vom Sync-Server, daher nur online und nur für geteilte Listen. */
function VerlaufSheet({ liste, syncUrl, sync, schliessen }) {
  const s = liste.sync;
  const [eintraege, setEintraege] = useState([]);
  const [mehr, setMehr] = useState(false);
  const [status, setStatus] = useState(s && sync.angemeldet ? "laedt" : "fertig");
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") schliessen(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const laden = async (vor) => {
    if (!s || !sync.angemeldet) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) { setStatus("offline"); return; }
    setStatus("laedt");
    try {
      const res = await holeVerlauf(syncUrl, s.listeId, vor);
      const neu = Array.isArray(res.eintraege) ? res.eintraege : [];
      setEintraege(prev => vor ? [...prev, ...neu] : neu);
      setMehr(!!res.mehr && neu.length > 0);
      setStatus("fertig");
    } catch (e) {
      if (sync.pruefeAbmeldung(e)) { setStatus("fertig"); return; }
      setStatus(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "fehler");
    }
  };
  useEffect(() => { laden(); }, []);
  const gruppen = verlaufNachTagen(eintraege);

  return (
    <div className="sheet-hg" onClick={schliessen}>
      <div className="sheet verlauf" role="dialog" aria-modal="true" aria-label={"Verlauf von " + liste.name} onClick={e => e.stopPropagation()}>
        <div className="zeile" style={{ justifyContent: "space-between" }}>
          <h2>Verlauf</h2>
          <button className="zahnradknopf" onClick={schliessen} aria-label="Schließen" style={{ fontSize: 26 }}>×</button>
        </div>
        {!s ? (
          <p className="klein ton">Den Verlauf gibt es nur bei geteilten Listen. Starte unter „Teilen und einladen“ eine
            gemeinsame Liste – ab dann siehst du hier, wer was hinzugefügt, geändert oder abgehakt hat.</p>
        ) : !sync.angemeldet ? (
          <p className="klein ton">Den Verlauf gibt es nur angemeldet (Mehr → Einstellungen → Konto).</p>
        ) : <>
          {status === "offline" && <p className="klein ton">Verlauf nur online – sobald du wieder verbunden bist, kannst du ihn hier sehen.</p>}
          {status === "fehler" && (
            <p className="klein ton">Der Verlauf konnte nicht geladen werden.{" "}
              <button className="btn leise klein" onClick={() => laden(eintraege.length ? eintraege[eintraege.length - 1].nr : undefined)}>Erneut versuchen</button></p>
          )}
          {status === "fertig" && !eintraege.length && <p className="klein ton">Noch nichts passiert.</p>}
          {gruppen.map(g => (
            <section key={g.tag} aria-label={g.tag}>
              <h3 className="verlauf-tag">{g.tag}</h3>
              <ul className="verlauf-liste">
                {verlaufBloecke(g.eintraege).map(b => <VerlaufBlock key={b.eintraege[0].nr} block={b} />)}
              </ul>
            </section>
          ))}
          {status === "laedt" && <p style={{ textAlign: "center" }}><span className="spinner" style={{ display: "inline-block" }} /></p>}
          {mehr && status === "fertig" && (
            <button className="btn leise" style={{ width: "100%", marginTop: 8 }}
              onClick={() => laden(eintraege[eintraege.length - 1].nr)}>Mehr laden</button>
          )}
          <p className="klein ton" style={{ marginTop: 12 }}>
            Was eine Person innerhalb von zwei Stunden ändert, ist zusammengefasst. Antippen zeigt es einzeln.
            Der Server hebt die letzten 500 Änderungen der vergangenen 90 Tage auf. Namen kommen aus den Konten;
            mit „Gerät“ markierte Einträge stammen aus der Zeit vor der Anmeldepflicht.
          </p>
        </>}
      </div>
    </div>
  );
}

/* Statistik: was steht wie oft auf der Liste, wer schreibt auf, wer hakt ab.
   mitPersonen: aufgeschlüsselt nach allen, die bei einer geteilten Liste mitmachen. */
const STATISTIK_KURZ = 10;
function StatistikAnzeige({ zeilen, mitPersonen }) {
  const [nurMonat, setNurMonat] = useState(false);
  const [alle, setAlle] = useState(false);
  const { personen, artikel } = statistikAuswerten({ zeilen }, nurMonat ? { monat: new Date().toISOString().slice(0, 7) } : {});
  const sichtbar = alle ? artikel : artikel.slice(0, STATISTIK_KURZ);
  const balken = (wert, max, ab) => (
    <span className={"stat-balken" + (ab ? " ab" : "")}>
      <i style={{ width: (max ? wert / max * 100 : 0) + "%", ...(wert ? {} : { visibility: "hidden" }) }} />
      <span>{wert}× {ab ? "abgehakt" : "aufgeschrieben"}</span>
    </span>
  );
  const maxPerson = Math.max(0, ...personen.flatMap(p => [p.auf, p.ab]));
  const maxArtikel = Math.max(0, ...artikel.flatMap(a => [a.auf, a.ab]));
  const werText = (a, feld) => a.personen.filter(p => p[feld]).sort((x, y) => y[feld] - x[feld])
    .map(p => p.wer + " " + p[feld] + "×").join(", ");
  return <>
    <div className="schalter" role="group" aria-label="Zeitraum">
      <button className={!nurMonat ? "on" : ""} aria-pressed={!nurMonat} onClick={() => setNurMonat(false)}>Gesamt</button>
      <button className={nurMonat ? "on" : ""} aria-pressed={nurMonat} onClick={() => setNurMonat(true)}>Dieser Monat</button>
    </div>
    {!artikel.length && <p className="klein ton">Noch nichts gezählt. Sobald etwas aufgeschrieben oder abgehakt wird, siehst du es hier.</p>}
    {personen.length > 0 && <>
      <h3 className="stat-titel">{mitPersonen ? "Wer macht was?" : "Insgesamt"}</h3>
      <ul className="stat-liste">
        {personen.map(p => (
          <li key={p.nutzer || "ich"}>
            {mitPersonen && <span className="stat-name">{p.wer}</span>}
            {balken(p.auf, maxPerson)}
            {balken(p.ab, maxPerson, true)}
          </li>
        ))}
      </ul>
    </>}
    {artikel.length > 0 && <>
      <h3 className="stat-titel">Am häufigsten auf der Liste</h3>
      <ul className="stat-liste">
        {sichtbar.map(a => (
          <li key={a.artikel}>
            <span className="stat-name">{emojiVon({ name: a.name })} {a.name}</span>
            {balken(a.auf, maxArtikel)}
            {balken(a.ab, maxArtikel, true)}
            {mitPersonen && <p className="klein ton stat-wer">
              {a.auf > 0 && <>Aufgeschrieben: {werText(a, "auf")}<br /></>}
              {a.ab > 0 && <>Abgehakt: {werText(a, "ab")}</>}
            </p>}
          </li>
        ))}
      </ul>
      {artikel.length > STATISTIK_KURZ && (
        <button className="btn leise" style={{ width: "100%", marginTop: 8 }} onClick={() => setAlle(!alle)}>
          {alle ? "Weniger anzeigen" : "Alle " + artikel.length + " anzeigen"}</button>
      )}
    </>}
  </>;
}
const StatistikLaedt = () => <p style={{ textAlign: "center" }}><span className="spinner" style={{ display: "inline-block" }} /></p>;

/* Statistik einer Liste. Listen auf dem Server zählt der Server (nur online), alle anderen das Gerät. */
function StatistikSheet({ liste, syncUrl, sync, schliessen }) {
  const s = liste.sync && !liste.sync.neu ? liste.sync : null;
  const [geladen, setGeladen] = useState(null);
  const [status, setStatus] = useState(s && sync.angemeldet ? "laedt" : "fertig");
  const laden = async () => {
    if (!s || !sync.angemeldet) return;
    setStatus("laedt");
    try {
      setGeladen(await holeStatistik(syncUrl, s.listeId));
      setStatus("fertig");
    } catch (e) {
      if (sync.pruefeAbmeldung(e)) { setStatus("fertig"); return; }
      setStatus(typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "fehler");
    }
  };
  useEffect(() => { laden(); }, []);
  const statistik = s ? geladen : liste.statistik;
  return (
    <Blatt titel="Statistik" schliessen={schliessen}>
      {s && !sync.angemeldet ? (
        <p className="klein ton">Die Statistik dieser Liste gibt es nur angemeldet (Mehr → Einstellungen → Konto).</p>
      ) : status === "laedt" ? <StatistikLaedt /> : status === "offline" ? (
        <p className="klein ton">Statistik nur online – sobald du wieder verbunden bist, kannst du sie hier sehen.</p>
      ) : status === "fehler" ? (
        <p className="klein ton">Die Statistik konnte nicht geladen werden.{" "}
          <button className="btn leise klein" onClick={laden}>Erneut versuchen</button></p>
      ) : <>
        <StatistikAnzeige zeilen={statistik ? statistik.zeilen : []} mitPersonen={istGeteilt(liste)} />
        <p className="klein ton" style={{ marginTop: 12 }}>
          {statistik && "Gezählt seit " + new Date(statistik.seit).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" }) + ". "}
          {istGeteilt(liste) && "Alle, die bei der Liste mitmachen, sehen diese Statistik. "}
          Wird die Liste gelöscht, bleibt dein Anteil unter „Meine Statistik“ in der Übersicht erhalten.
        </p>
      </>}
    </Blatt>
  );
}

/* Eigene Statistik über alle Listen, auch über gelöschte. Ohne Konto oder Netz: nur dieses Gerät. */
function MeineStatistikSheet({ einkauf, setEinkauf, syncUrl, sync, schliessen }) {
  const [konto, setKonto] = useState(null);
  const [status, setStatus] = useState(sync.angemeldet ? "laedt" : "fertig");
  const laden = async () => {
    if (!sync.angemeldet) return;
    setStatus("laedt");
    try { setKonto(await meineStatistik(syncUrl, einkauf, setEinkauf)); setStatus("fertig"); }
    catch (e) { setStatus(sync.pruefeAbmeldung(e) ? "fertig" : "fehler"); }
  };
  useEffect(() => { laden(); }, []);
  return (
    <Blatt titel="Meine Statistik" schliessen={schliessen}>
      {status === "laedt" ? <StatistikLaedt /> : <>
        <StatistikAnzeige zeilen={konto || geraeteZeilen(einkauf)} />
        <p className="klein ton" style={{ marginTop: 12 }}>
          {konto ? "Alles, was du aufgeschrieben und abgehakt hast, auch in gelöschten Listen. Nur du siehst diese Übersicht."
            : status === "fehler" ? <>Dein Konto ist gerade nicht erreichbar, hier steht nur, was dieses Gerät selbst gezählt hat.{" "}
              <button className="btn leise klein" onClick={laden}>Erneut versuchen</button></>
              : "Eigene Listen auf diesem Gerät, auch gelöschte. Angemeldet kommen die Listen und Geräte deines Kontos dazu."}
        </p>
      </>}
    </Blatt>
  );
}

/* ---------- Konto ----------
   Anlegen per Einladungslink, Anmelden mit Benutzername und Passwort, Kontoseite.
   Ohne Konto funktioniert die App wie bisher; alle Daten bleiben lokal auf dem Gerät. */
function KontoView({ modus, einladung, ruecksetzen, sitzung, setSitzung, abgemeldet, syncUrl, online, melde, zurueck, setModus, rezeptSync, kontoLoesen, anzahlRezepte }) {
  const server = (einladung && einladung.server) || (ruecksetzen && ruecksetzen.server) || syncUrl;
  const anfrage = async (pfad, opts = {}) => {
    const r = await kontoAnfrage((u, i) => fetch(u, i), server, pfad, { token: opts.ohneToken ? undefined : sitzung, ...opts });
    if (r.abgemeldet) abgemeldet();
    return r;
  };
  if (modus === "anlegen") return <KontoAnlegen einladung={einladung} server={server} anfrage={anfrage} setSitzung={setSitzung} fertig={() => setModus("uebersicht")} zurueck={zurueck} />;
  if (modus === "passwort") return <PasswortNeu link={ruecksetzen} anfrage={anfrage} setSitzung={setSitzung} fertig={() => setModus("uebersicht")} zurueck={zurueck} />;
  if (!sitzung || modus === "anmelden") return <KontoAnmelden anfrage={anfrage} server={server} setSitzung={setSitzung} online={online} fertig={() => setModus("uebersicht")} zurueck={zurueck} />;
  if (modus === "mitglieder") return <MitgliederVerwalten anfrage={anfrage} server={server} online={online} melde={melde} zurueck={() => setModus("uebersicht")} />;
  return <KontoUebersicht anfrage={anfrage} server={server} sitzung={sitzung} setSitzung={setSitzung} online={online} melde={melde} zurueck={zurueck}
    rezeptSync={rezeptSync} kontoLoesen={kontoLoesen} anzahlRezepte={anzahlRezepte}
    mitglieder={() => { setModus("mitglieder"); scrolleZu(0); }} />;
}

/* Mitglieder verwalten (nur Admins): Konten, Rollen, Sperren, Passwort-Links, Einladungen */
function MitgliederVerwalten({ anfrage, server, online, melde, zurueck }) {
  const [nutzer, setNutzer] = useState(null);
  const [einladungen, setEinladungen] = useState({ offen: [], benutzt: [] });
  const [fehler, setFehler] = useState("");
  const [offen, setOffen] = useState(null);     // Konto, dessen Aktionen gerade sichtbar sind
  const [sicher, setSicher] = useState(null);   // zweistufige Bestätigung
  const [link, setLink] = useState(null);       // frischer Passwort-Link { anzeigename, url }
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [neueEinladung, setNeueEinladung] = useState(null);
  const [rolle, setRolle] = useState("nutzer");

  const laden = async () => {
    const [n, e] = await Promise.all([anfrage("/admin/nutzer"), anfrage("/admin/einladungen")]);
    if (n.ok) { setNutzer(n.daten.nutzer); setFehler(""); } else if (!n.abgemeldet) setFehler(kontoFehlerText(n));
    if (e.ok) setEinladungen(e.daten);
  };
  useEffect(() => { laden(); }, []);

  const aktion = async (pfad, opts, erfolg) => {
    setBeschaeftigt(true); setSicher(null);
    const r = await anfrage(pfad, opts);
    setBeschaeftigt(false);
    if (!r.ok) { if (!r.abgemeldet) melde(kontoFehlerText(r)); return null; }
    if (erfolg) melde(erfolg);
    setOffen(null);
    await laden();
    return r;
  };
  const bestaetigt = (was, fn) => () => { if (sicher === was) fn(); else setSicher(was); };
  const aendern = (n, felder, text) => aktion("/admin/nutzer/" + encodeURIComponent(n.id), { methode: "PATCH", body: felder }, text);
  const linkErzeugen = async (n) => {
    const r = await aktion("/admin/nutzer/" + encodeURIComponent(n.id) + "/passwortlink", { methode: "POST", body: {} });
    if (r) { setLink({ anzeigename: r.daten.anzeigename, url: passwortLink(location.origin + location.pathname, r.daten.link, server) }); scrolleZu(0); }
  };
  const entfernen = (n) => aktion("/admin/nutzer/" + encodeURIComponent(n.id), { methode: "DELETE" }, "„" + n.anzeigename + "“ wurde entfernt.");
  const widerrufen = (e) => aktion("/admin/einladungen/" + encodeURIComponent(e.id), { methode: "DELETE" }, "Einladung widerrufen.");
  const einladen = async () => {
    const r = await aktion("/einladungen", { methode: "POST", body: { rolle } });
    if (r) setNeueEinladung({ link: einladungsLink(location.origin + location.pathname, r.daten.einladung, server), laeuftAb: r.daten.laeuftAb });
  };
  const einladungTeilen = async () => {
    const text = "Du bist zur Rezeptkiste eingeladen! Öffne diesen Link, um dein Konto anzulegen (7 Tage gültig, nur einmal nutzbar):\n" + neueEinladung.link;
    try { if (navigator.share) { await navigator.share({ title: "Einladung zur Rezeptkiste", text }); return; } }
    catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(neueEinladung.link); melde("Einladungslink kopiert."); }
    catch (e) { melde("Kopieren ging nicht – bitte den Link markieren und kopieren."); }
  };
  const linkSenden = async () => {
    const text = "Hier legst du ein neues Passwort für die Rezeptkiste fest (24 Stunden gültig, nur einmal nutzbar):\n" + link.url;
    try { if (navigator.share) { await navigator.share({ title: "Neues Passwort", text }); return; } }
    catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(link.url); melde("Link kopiert."); }
    catch (e) { melde("Kopieren ging nicht – bitte den Link markieren und kopieren."); }
  };

  if (!nutzer) {
    return (
      <div className="konto" style={{ marginTop: 18 }}>
        <h1>Mitglieder</h1>
        {fehler ? <>
          <p className="ton" role="alert">{online ? fehler : "Du bist offline – die Mitglieder gibt es nur online."}</p>
          <div className="zeile" style={{ flexWrap: "wrap" }}>
            <button className="btn leise" onClick={laden}>Erneut versuchen</button>
            <button className="btn leise" onClick={zurueck}>Zurück zum Konto</button>
          </div>
        </> : <p style={{ textAlign: "center", marginTop: 30 }}><span className="spinner" style={{ display: "inline-block" }} /></p>}
      </div>
    );
  }

  return (
    <div className="konto" style={{ marginTop: 18 }}>
      <h1>Mitglieder</h1>
      {link && (
        <div className="panel" role="status">
          <h3>Passwort-Link für {link.anzeigename}</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Schick ihn {link.anzeigename} auf sicherem Weg. Er gilt 24 Stunden und nur einmal; das neue Passwort siehst du nicht.
          </p>
          <input readOnly value={link.url} aria-label="Passwort-Link" style={{ marginTop: 8 }} onFocus={e => e.target.select()} />
          <div className="zeile" style={{ marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn primaer" onClick={linkSenden}>Teilen</button>
            <button className="btn leise" onClick={() => setLink(null)}>Fertig, ausblenden</button>
          </div>
        </div>
      )}

      <div className="panel">
        <h3>Konten ({nutzer.length})</h3>
        <ul className="konto-geraete">
          {nutzer.map(n => {
            const a = mitgliedAktionen(n, nutzer);
            const auf = offen === n.id;
            return (
              <li key={n.id} style={{ flexWrap: "wrap" }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>{n.anzeigename}</b>
                  {n.du && <span className="konto-marke">du</span>}
                  {n.rolle === "admin" && <span className="konto-marke">Admin</span>}
                  {n.gesperrt && <span className="konto-marke" style={{ color: "var(--rot)" }}>gesperrt</span>}
                  <span className="klein ton" style={{ display: "block" }}>
                    {zuletztAktivText(n.zuletztAktiv)} · {n.geraete} Gerät{n.geraete === 1 ? "" : "e"}
                    {n.passkeys > 0 && <> · {n.passkeys} Passkey{n.passkeys === 1 ? "" : "s"}</>}
                    {!n.benutzername && " · noch ohne Passwort"}
                    {n.email && <span style={{ display: "block", overflowWrap: "anywhere" }}>{n.email}</span>}
                  </span>
                </span>
                <button className="btn leise klein" aria-expanded={auf} disabled={!online}
                  onClick={() => { setOffen(auf ? null : n.id); setSicher(null); }}>{auf ? "Schließen" : "Bearbeiten"}</button>
                {auf && (
                  <div className="zeile" style={{ flexBasis: "100%", flexWrap: "wrap", marginTop: 10 }}>
                    {a.adminMachen && <button className="btn leise klein" disabled={beschaeftigt}
                      onClick={() => aendern(n, { rolle: "admin" }, n.anzeigename + " ist jetzt Admin.")}>Zum Admin machen</button>}
                    {a.adminEntziehen && <button className="btn leise klein" disabled={beschaeftigt}
                      onClick={bestaetigt("rolle:" + n.id, () => aendern(n, { rolle: "nutzer" }, n.anzeigename + " ist jetzt Mitglied."))}>
                      {sicher === "rolle:" + n.id ? "Wirklich Admin entziehen?" : "Admin entziehen"}</button>}
                    {a.sperren && <button className={"btn klein " + (sicher === "sperren:" + n.id ? "gefahr" : "leise")} disabled={beschaeftigt}
                      onClick={bestaetigt("sperren:" + n.id, () => aendern(n, { gesperrt: true }, n.anzeigename + " ist gesperrt und auf allen Geräten abgemeldet."))}>
                      {sicher === "sperren:" + n.id ? "Wirklich sperren?" : "Sperren"}</button>}
                    {a.entsperren && <button className="btn leise klein" disabled={beschaeftigt}
                      onClick={() => aendern(n, { gesperrt: false }, n.anzeigename + " ist entsperrt.")}>Entsperren</button>}
                    {!n.gesperrt && <button className="btn leise klein" disabled={beschaeftigt}
                      onClick={() => linkErzeugen(n)}>Passwort-Link erzeugen</button>}
                    {a.entfernen && <button className={"btn klein " + (sicher === "entfernen:" + n.id ? "gefahr" : "leise")} disabled={beschaeftigt}
                      onClick={bestaetigt("entfernen:" + n.id, () => entfernen(n))}>
                      {sicher === "entfernen:" + n.id ? "„" + n.anzeigename + "“ wirklich entfernen?" : "Entfernen"}</button>}
                    {(sicher || "").startsWith("entfernen:") && sicher === "entfernen:" + n.id && (
                      <p className="klein ton" style={{ flexBasis: "100%", margin: "4px 0 0" }}>
                        Das Konto wird gelöscht und auf allen Geräten abgemeldet. Im Verlauf geteilter Listen bleibt der Name stehen.
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="klein ton" style={{ margin: "10px 0 0" }}>
          Gesperrte Konten können sich nicht anmelden und nicht synchronisieren. Der letzte Admin lässt sich nicht sperren oder entfernen.
        </p>
      </div>

      <div className="panel">
        <h3>Einladungen</h3>
        {einladungen.offen.length === 0
          ? <p className="klein ton">Keine offenen Einladungen.</p>
          : <ul className="konto-geraete">
            {einladungen.offen.map(e => (
              <li key={e.id}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b>{e.rolle === "admin" ? "Als Admin" : "Als Mitglied"}</b>
                  <span className="klein ton" style={{ display: "block" }}>
                    gültig bis {kurzesDatum(e.laeuftAb)} · von {e.erstelltVon || "Admin-Token"}
                  </span>
                </span>
                <button className={"btn klein " + (sicher === "einl:" + e.id ? "gefahr" : "leise")} disabled={beschaeftigt || !online}
                  onClick={bestaetigt("einl:" + e.id, () => widerrufen(e))}>{sicher === "einl:" + e.id ? "Wirklich widerrufen?" : "Widerrufen"}</button>
              </li>
            ))}
          </ul>}
        {einladungen.benutzt.length > 0 && <>
          <p className="klein ton" style={{ margin: "12px 0 4px" }}>Zuletzt angenommen:</p>
          <p className="klein" style={{ margin: 0 }}>
            {einladungen.benutzt.map(e => (e.benutztVon || "?") + " (" + kurzesDatum(e.benutztAm) + ")").join(", ")}
          </p>
        </>}

        <h3 style={{ marginTop: 18 }}>Person einladen</h3>
        <div className="zeile" role="radiogroup" aria-label="Rolle" style={{ marginTop: 6, flexWrap: "wrap" }}>
          {[["nutzer", "Mitglied"], ["admin", "Admin"]].map(([w, l]) => (
            <button key={w} role="radio" aria-checked={rolle === w} className={"chip" + (rolle === w ? " on" : "")}
              onClick={() => { setRolle(w); setNeueEinladung(null); }}>{l}</button>
          ))}
        </div>
        {!neueEinladung ? (
          <button className="btn primaer" style={{ marginTop: 12 }} disabled={beschaeftigt || !online} onClick={einladen}>Einladungslink erzeugen</button>
        ) : <>
          <input readOnly value={neueEinladung.link} aria-label="Einladungslink" style={{ marginTop: 12 }} onFocus={e => e.target.select()} />
          <div className="zeile" style={{ marginTop: 10, flexWrap: "wrap" }}>
            <button className="btn primaer" onClick={einladungTeilen}>Teilen</button>
            <button className="btn leise" onClick={() => setNeueEinladung(null)}>Neuen Link</button>
          </div>
          <p className="klein ton" style={{ margin: "8px 0 0" }}>Gültig bis {kurzesDatum(neueEinladung.laeuftAb)}, nur einmal nutzbar.</p>
        </>}
      </div>
      <p style={{ marginTop: 16 }}><button className="btn leise" onClick={zurueck}>Zurück zum Konto</button></p>
    </div>
  );
}

const EmailFeld = ({ email, setEmail }) => <>
  <label className="feldlabel" htmlFor="konto-email"><b>E-Mail-Adresse</b></label>
  <input id="konto-email" name="email" type="email" value={email} maxLength={254} autoComplete="email" autoCapitalize="none"
    autoCorrect="off" spellCheck={false} style={{ marginTop: 8, marginBottom: 12 }} onChange={e => setEmail(e.target.value)} />
</>;

/* Benutzername + Passwort als echtes Formular, damit iPhone, Android und Passwortmanager
   das Passwort speichern und wieder ausfüllen können. */
function PasswortFelder({ name, setName, nameFest, passwort, setPasswort, neu }) {
  const [zeigen, setZeigen] = useState(false);
  return <>
    <label className="feldlabel" htmlFor="konto-name"><b>Benutzername</b></label>
    <input id="konto-name" name="username" value={name} maxLength={40} autoComplete="username" autoCapitalize="none"
      autoCorrect="off" spellCheck={false} readOnly={nameFest} style={{ marginTop: 8 }} onChange={e => setName(e.target.value)} />
    <label className="feldlabel" htmlFor="konto-passwort" style={{ display: "block", marginTop: 12 }}>
      <b>{neu ? "Neues Passwort" : "Passwort"}</b></label>
    <input id="konto-passwort" name="password" type={zeigen ? "text" : "password"} value={passwort}
      autoComplete={neu ? "new-password" : "current-password"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
      style={{ marginTop: 8 }} onChange={e => setPasswort(e.target.value)} />
    {neu && <p className="klein ton" style={{ margin: "6px 0 0" }}>Mindestens {PASSWORT_MIN} Zeichen. Ein paar Wörter hintereinander sind gut zu merken.</p>}
    <label className="umschalter">
      <input type="checkbox" checked={zeigen} onChange={e => setZeigen(e.target.checked)} />
      <span>Passwort anzeigen</span>
    </label>
  </>;
}

const Fehlerzeile = ({ text }) => text
  ? <p className="klein" role="alert" style={{ color: "var(--rot)", margin: "10px 0 0" }}>{text}</p> : null;

function KontoAnlegen({ einladung, server, anfrage, setSitzung, fertig, zurueck }) {
  const [name, setName] = useState("");
  const [passwort, setPasswort] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState(null);
  const [fehler, setFehler] = useState("");
  const [gelesen, setGelesen] = useState(false);
  const [datenschutz, setDatenschutz] = useState(false);
  const mitDatenschutz = datenschutzFertig();

  const anlegen = async (ev) => {
    ev.preventDefault();
    if (status) return;
    const mangel = benutzernameFehler(name) || emailFehler(email) || passwortFehler(passwort);
    if (mangel) { setFehler(mangel); return; }
    if (mitDatenschutz && !gelesen) { setFehler("Bitte bestätige, dass du die Datenschutzerklärung gelesen hast."); return; }
    setStatus("laedt"); setFehler("");
    const schluessel = await passwortSchluessel(name, passwort);
    const r = await anfrage("/registrieren", { methode: "POST", ohneToken: true,
      body: { einladung: einladung.token, benutzername: name, email: email.trim(), schluessel, geraet: sitzungsGeraet() } });
    setStatus(null);
    if (!r.ok) { setFehler(kontoFehlerText(r, "registrieren")); return; }
    if (einladung.server) sichereKontoServer(einladung.server);
    setSitzung(r.daten.sitzung);
    fertig();
  };

  if (!einladung) {
    return (
      <div className="konto" style={{ marginTop: 18 }}>
        <h1>Konto anlegen</h1>
        <p className="ton">Konten gibt es nur mit Einladung. Bitte jemanden mit Admin-Konto um einen Einladungslink.</p>
        <button className="btn leise" onClick={zurueck}>Zurück</button>
      </div>
    );
  }

  return (
    <div className="konto" style={{ marginTop: 18 }}>
      <h1>Konto anlegen</h1>
      <p className="ton" style={{ maxWidth: 560 }}>
        Du wurdest zur Rezeptkiste eingeladen. Mit Benutzername und Passwort meldest du dich auf jedem Gerät an;
        der Name steht auch im Verlauf geteilter Einkaufslisten.
      </p>
      <form className="panel" onSubmit={anlegen} noValidate>
        <EmailFeld email={email} setEmail={setEmail} />
        <PasswortFelder name={name} setName={setName} passwort={passwort} setPasswort={setPasswort} neu />
        {mitDatenschutz && <>
          <label className="umschalter">
            <input type="checkbox" checked={gelesen} onChange={e => setGelesen(e.target.checked)} />
            <span>Ich habe die Datenschutzerklärung gelesen.</span>
          </label>
          <p style={{ margin: "8px 0 0" }}>
            <button type="button" className="textknopf" onClick={() => setDatenschutz(true)}>Datenschutzerklärung ansehen</button>
          </p>
        </>}
        <Fehlerzeile text={fehler} />
        <div className="zeile" style={{ marginTop: 14, flexWrap: "wrap" }}>
          <button type="submit" className="btn primaer" disabled={!name.trim() || !email.trim() || !passwort || !!status}>
            {status ? "Wird angelegt …" : "Konto anlegen"}</button>
          <button type="button" className="btn leise" onClick={zurueck}>Abbrechen</button>
        </div>
        <p className="klein ton" style={{ margin: "12px 0 0" }}>Server: {server.replace(/^https?:\/\//, "")}</p>
      </form>
      {datenschutz && <DatenschutzBlatt schliessen={() => setDatenschutz(false)} />}
    </div>
  );
}

/* Neues Passwort über den Einmal-Link eines Admins */
function PasswortNeu({ link, anfrage, setSitzung, fertig, zurueck }) {
  const [ziel, setZiel] = useState(null);
  const [name, setName] = useState("");
  const [passwort, setPasswort] = useState("");
  const [status, setStatus] = useState(null);
  const [fehler, setFehler] = useState("");

  useEffect(() => {
    if (!link) return;
    anfrage("/passwort/link/pruefen", { methode: "POST", ohneToken: true, body: { token: link.token } }).then(r => {
      if (!r.ok) { setFehler(kontoFehlerText(r)); return; }
      setZiel(r.daten);
      setName(r.daten.benutzername || r.daten.anzeigename || "");
    });
  }, [link && link.token]);

  const speichern = async (ev) => {
    ev.preventDefault();
    if (status) return;
    const mangel = (ziel.benutzername ? "" : benutzernameFehler(name)) || passwortFehler(passwort);
    if (mangel) { setFehler(mangel); return; }
    setStatus("laedt"); setFehler("");
    const schluessel = await passwortSchluessel(name, passwort);
    const r = await anfrage("/passwort/link", { methode: "POST", ohneToken: true,
      body: { token: link.token, benutzername: name, schluessel, geraet: sitzungsGeraet() } });
    setStatus(null);
    if (!r.ok) { setFehler(kontoFehlerText(r)); return; }
    if (link.server) sichereKontoServer(link.server);
    setSitzung(r.daten.sitzung);
    fertig();
  };

  return (
    <div className="konto" style={{ marginTop: 18 }}>
      <h1>Neues Passwort</h1>
      {!ziel ? <>
        {fehler ? <p className="ton" role="alert">{fehler}</p>
          : <p style={{ textAlign: "center", marginTop: 30 }}><span className="spinner" style={{ display: "inline-block" }} /></p>}
        <button className="btn leise" onClick={zurueck}>Zurück</button>
      </> : (
        <form className="panel" onSubmit={speichern}>
          <PasswortFelder name={name} setName={setName} nameFest={!!ziel.benutzername} passwort={passwort} setPasswort={setPasswort} neu />
          <Fehlerzeile text={fehler} />
          <div className="zeile" style={{ marginTop: 14, flexWrap: "wrap" }}>
            <button type="submit" className="btn primaer" disabled={!passwort || !!status}>
              {status ? "Wird gespeichert …" : "Passwort speichern"}</button>
            <button type="button" className="btn leise" onClick={zurueck}>Abbrechen</button>
          </div>
        </form>
      )}
    </div>
  );
}

function KontoAnmelden({ anfrage, server, setSitzung, online, fertig, zurueck }) {
  const [name, setName] = useState("");
  const [passwort, setPasswort] = useState("");
  const [status, setStatus] = useState(null);
  const [fehler, setFehler] = useState("");
  const anmelden = async (ev) => {
    ev.preventDefault();
    if (status || !name.trim() || !passwort) return;
    setStatus("laedt"); setFehler("");
    const body = { benutzername: name, schluessel: await passwortSchluessel(name, passwort) };
    const r = await anfrage("/anmelden/passwort",
      { methode: "POST", ohneToken: true, body: { ...body, geraet: sitzungsGeraet() } });
    setStatus(null);
    if (!r.ok) { setFehler(kontoFehlerText(r, "passwort")); return; }
    setSitzung(r.daten.sitzung);
    fertig();
  };
  const [pkHinweis, setPkHinweis] = useState("");
  const mitPasskey = async () => {
    if (status) return;
    setStatus("passkey"); setFehler(""); setPkHinweis("");
    try {
      const o = await anfrage("/anmelden/passkey/optionen", { methode: "POST", ohneToken: true, body: {} });
      if (!o.ok) { setFehler(kontoFehlerText(o)); return; }
      let cred;
      try { cred = await navigator.credentials.get({ publicKey: anmeldeOptionenAusJson(o.daten.optionen) }); }
      catch (e) { if (istPasskeyAbbruch(e)) setPkHinweis(passkeyFehlerText(e)); else setFehler(passkeyFehlerText(e)); return; }
      if (!cred) return;
      const r = await anfrage("/anmelden/passkey", { methode: "POST", ohneToken: true,
        body: { challengeId: o.daten.challengeId, antwort: anmeldeAntwortAlsJson(cred), geraet: sitzungsGeraet() } });
      if (!r.ok) { setFehler(r.status === 429 ? kontoFehlerText(r) : passkeyFehlerText(r, "anmelden")); return; }
      setSitzung(r.daten.sitzung);
      fertig();
    } finally { setStatus(null); }
  };
  return (
    <div className="konto" style={{ marginTop: 18 }}>
      <h1>Anmelden</h1>
      <p className="ton" style={{ maxWidth: 560 }}>
        Deine Rezepte und Listen auf diesem Gerät bleiben, wie sie sind.
      </p>
      <div className="panel">
        <form onSubmit={anmelden}>
          <PasswortFelder name={name} setName={v => { setName(v); setFehler(""); }}
            passwort={passwort} setPasswort={v => { setPasswort(v); setFehler(""); }} />
          {!online && <p className="klein ton" style={{ margin: "10px 0 0" }}>Du bist offline – Anmelden geht nur mit Internet.</p>}
          <Fehlerzeile text={fehler} />
          <div className="zeile" style={{ marginTop: 14, flexWrap: "wrap" }}>
            <button type="submit" className="btn primaer" disabled={!!status || !name.trim() || !passwort}>
              {status === "laedt" ? "Wird geprüft …" : "Anmelden"}</button>
            <button type="button" className="btn leise" onClick={zurueck}>Abbrechen</button>
          </div>
        </form>
        <p className="klein ton" style={{ margin: "14px 0 0" }}>
          Passwort vergessen oder noch keins? Ein Admin schickt dir einen Link für ein neues.
        </p>
        {passkeysMoeglich(window) && <>
          <p className="klein ton" style={{ margin: "16px 0 0" }}>Schon einen Passkey in deinem Profil hinterlegt?</p>
          <button className="btn leise" style={{ marginTop: 8 }} disabled={!!status || !online} onClick={mitPasskey}>
            {status === "passkey" ? "Warte auf Passkey …" : "Mit Passkey anmelden"}</button>
          {pkHinweis && <p className="klein ton" style={{ margin: "8px 0 0" }}>{pkHinweis}</p>}
        </>}
        <p className="klein ton" style={{ margin: "12px 0 0" }}>
          Noch kein Konto? Konten gibt es nur per Einladungslink. Server: {server.replace(/^https?:\/\//, "")}
        </p>
      </div>
    </div>
  );
}

/* E-Mail-Adresse nachtragen oder ändern */
function EmailPanel({ nutzer, anfrage, online, melde, geaendert }) {
  const [email, setEmail] = useState(nutzer.email || "");
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState("");
  const speichern = async (ev) => {
    ev.preventDefault();
    if (laeuft) return;
    const mangel = emailFehler(email);
    if (mangel) { setFehler(mangel); return; }
    setLaeuft(true); setFehler("");
    const r = await anfrage("/email", { methode: "POST", body: { email: email.trim() } });
    setLaeuft(false);
    if (!r.ok) { if (!r.abgemeldet) setFehler(kontoFehlerText(r)); return; }
    melde("E-Mail-Adresse gespeichert.");
    geaendert();
  };
  return (
    <form className="panel" onSubmit={speichern} noValidate>
      <EmailFeld email={email} setEmail={setEmail} />
      <Fehlerzeile text={fehler} />
      <button type="submit" className="btn leise" disabled={!email.trim() || email.trim() === nutzer.email || laeuft || !online}>
        {laeuft ? "Wird gespeichert …" : "E-Mail speichern"}</button>
    </form>
  );
}

/* Passwort festlegen (Konten von früher) oder ändern */
function PasswortPanel({ nutzer, anfrage, online, melde, geaendert }) {
  const hat = !!nutzer.benutzername;
  const [offen, setOffen] = useState(!hat);
  const [name, setName] = useState(nutzer.benutzername || nutzer.anzeigename || "");
  const [alt, setAlt] = useState("");
  const [passwort, setPasswort] = useState("");
  const [status, setStatus] = useState(null);
  const [fehler, setFehler] = useState("");

  const speichern = async (ev) => {
    ev.preventDefault();
    if (status) return;
    const mangel = (hat ? "" : benutzernameFehler(name)) || passwortFehler(passwort);
    if (mangel) { setFehler(mangel); return; }
    setStatus("laedt"); setFehler("");
    const body = { benutzername: name, schluessel: await passwortSchluessel(name, passwort) };
    if (hat) body.alterSchluessel = await passwortSchluessel(name, alt);
    const r = await anfrage("/passwort", { methode: "POST", body });
    setStatus(null);
    if (!r.ok) { if (!r.abgemeldet) setFehler(kontoFehlerText(r)); return; }
    setAlt(""); setPasswort(""); setOffen(false);
    melde(hat ? "Passwort geändert. Andere Geräte sind abgemeldet." : "Gespeichert. Ab jetzt meldest du dich mit Benutzername und Passwort an.");
    geaendert();
  };

  return (
    <div className="panel">
      <h3>Passwort</h3>
      {!hat && <p className="klein ton" style={{ maxWidth: 560 }}>
        Du hast noch keins. Leg es jetzt fest, damit du dich auch auf anderen Geräten anmelden kannst.
      </p>}
      {!offen ? <button className="btn leise" style={{ marginTop: 6 }} onClick={() => setOffen(true)}>Passwort ändern</button> : (
        <form onSubmit={speichern} style={{ marginTop: 8 }}>
          {hat && <>
            <label className="feldlabel" htmlFor="konto-altes"><b>Bisheriges Passwort</b></label>
            <input id="konto-altes" type="password" autoComplete="current-password" value={alt}
              style={{ marginTop: 8, marginBottom: 12 }} onChange={e => setAlt(e.target.value)} />
          </>}
          <PasswortFelder name={name} setName={setName} nameFest={hat} passwort={passwort} setPasswort={setPasswort} neu />
          <Fehlerzeile text={fehler} />
          <button type="submit" className="btn primaer" style={{ marginTop: 10 }} disabled={!passwort || (hat && !alt) || !!status || !online}>
            {status ? "Wird gespeichert …" : "Passwort speichern"}</button>
        </form>
      )}
    </div>
  );
}

function KontoUebersicht({ anfrage, server, sitzung, setSitzung, online, melde, zurueck, mitglieder, rezeptSync, kontoLoesen, anzahlRezepte }) {
  const [konto, setKonto] = useState(null);
  const [fehler, setFehler] = useState("");
  const [sicher, setSicher] = useState(null);
  const [datenLoeschen, setDatenLoeschen] = useState(false);
  const [einladung, setEinladung] = useState(null);
  const [rolle, setRolle] = useState("nutzer");
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [pkName, setPkName] = useState(sitzungsGeraet);
  const [pkStatus, setPkStatus] = useState(null);
  const [pkMeldung, setPkMeldung] = useState(null);

  const laden = async () => {
    setFehler("");
    const r = await anfrage("");
    if (r.ok) setKonto(r.daten);
    else if (!r.abgemeldet) setFehler(kontoFehlerText(r, "konto"));
  };
  useEffect(() => { laden(); }, [sitzung]);

  const bestaetigt = (was, fn) => () => { if (sicher === was) { setSicher(null); fn(); } else setSicher(was); };

  const geraetAbmelden = async (id) => {
    const r = await anfrage("/sitzungen/" + encodeURIComponent(id), { methode: "DELETE" });
    if (r.ok) { melde("Gerät abgemeldet."); laden(); } else if (!r.abgemeldet) melde(kontoFehlerText(r));
  };

  const passkeyHinzufuegen = async () => {
    if (pkStatus) return;
    setPkStatus("laedt"); setPkMeldung(null);
    try {
      const o = await anfrage("/passkeys/optionen", { methode: "POST", body: {} });
      if (!o.ok) { if (!o.abgemeldet) setPkMeldung({ fehler: true, text: passkeyFehlerText(o, "hinzufuegen") }); return; }
      let cred;
      try { cred = await navigator.credentials.create({ publicKey: erstellOptionenAusJson(o.daten.optionen) }); }
      catch (e) { setPkMeldung({ fehler: !istPasskeyAbbruch(e), text: passkeyFehlerText(e, "hinzufuegen") }); return; }
      if (!cred) return;
      const r = await anfrage("/passkeys/registrieren", { methode: "POST",
        body: { challengeId: o.daten.challengeId, antwort: erstellAntwortAlsJson(cred), name: pkName.trim() || sitzungsGeraet() } });
      if (!r.ok) { if (!r.abgemeldet) setPkMeldung({ fehler: true, text: passkeyFehlerText(r, "hinzufuegen") }); return; }
      melde("Passkey hinzugefügt.");
      laden();
    } finally { setPkStatus(null); }
  };
  const passkeyEntfernen = async (id) => {
    const r = await anfrage("/passkeys/" + encodeURIComponent(id), { methode: "DELETE" });
    if (r.ok) { melde("Passkey entfernt."); laden(); } else if (!r.abgemeldet) melde(kontoFehlerText(r));
  };

  const abmelden = async () => {
    setBeschaeftigt(true);
    // Auch offline lokal abmelden; die Sitzung läuft auf dem Server dann von selbst ab.
    await anfrage("/abmelden", { methode: "POST" });
    setSitzung("");
    if (datenLoeschen) {
      try { for (const k of ["rezepte", "kategorien", "einkauf", "zuletzt", "abgleich", "aktivitaet", "einkauf-monate"]) localStorage.removeItem(P + k); } catch (e) {}
      location.reload();
      return;
    }
    melde("Abgemeldet. Deine Daten auf diesem Gerät sind noch da.");
    zurueck();
  };

  const kontoLoeschen = async () => {
    setBeschaeftigt(true);
    const r = await anfrage("", { methode: "DELETE" });
    setBeschaeftigt(false);
    if (!r.ok) { if (!r.abgemeldet) melde(kontoFehlerText(r)); return; }
    setSitzung("");
    sichereKontoServer("");
    rezeptSync.vergessen();
    kontoLoesen();
    melde("Dein Konto wurde gelöscht. Deine Daten auf diesem Gerät sind noch da.");
    zurueck();
  };

  const einladen = async () => {
    setBeschaeftigt(true);
    const r = await anfrage("/einladungen", { methode: "POST", body: { rolle } });
    setBeschaeftigt(false);
    if (!r.ok) { if (!r.abgemeldet) melde(kontoFehlerText(r)); return; }
    const link = einladungsLink(location.origin + location.pathname, r.daten.einladung, server);
    setEinladung({ link, laeuftAb: r.daten.laeuftAb });
  };
  const einladungTeilen = async () => {
    const text = "Du bist zur Rezeptkiste eingeladen! Öffne diesen Link, um dein Konto anzulegen (7 Tage gültig, nur einmal nutzbar):\n" + einladung.link;
    try {
      if (navigator.share) { await navigator.share({ title: "Einladung zur Rezeptkiste", text }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(einladung.link); melde("Einladungslink kopiert."); }
    catch (e) { melde("Kopieren ging nicht – bitte den Link markieren und kopieren."); }
  };

  if (!konto) {
    return (
      <div className="konto" style={{ marginTop: 18 }}>
        <h1>Konto</h1>
        {fehler ? <>
          <p className="ton" role="alert">{online ? fehler : "Du bist offline – die Kontodaten gibt es nur online. Du bleibst angemeldet."}</p>
          <div className="zeile" style={{ flexWrap: "wrap" }}>
            <button className="btn leise" onClick={laden}>Erneut versuchen</button>
            <button className="btn gefahr" onClick={abmelden}>Abmelden</button>
          </div>
        </> : <p style={{ textAlign: "center", marginTop: 30 }}><span className="spinner" style={{ display: "inline-block" }} /></p>}
      </div>
    );
  }

  const { nutzer, sitzungen = [], passkeys = [] } = konto;
  const admin = nutzer.rolle === "admin";
  return (
    <div className="konto" style={{ marginTop: 18 }}>
      <h1>Konto</h1>
      <div className="panel">
        <h2 style={{ margin: 0 }}>{nutzer.anzeigename}</h2>
        <p className="klein ton" style={{ margin: "4px 0 0" }}>
          {admin ? "Admin" : "Mitglied"} · dabei seit {kurzesDatum(nutzer.erstellt)}
        </p>
        {nutzer.benutzername && <p className="klein" style={{ margin: "12px 0 0" }}>Benutzername: <b>{nutzer.benutzername}</b></p>}
      </div>

      <EmailPanel key={"mail:" + (nutzer.email || "")} nutzer={nutzer} anfrage={anfrage} online={online} melde={melde} geaendert={laden} />

      <PasswortPanel key={nutzer.benutzername || "neu"} nutzer={nutzer} anfrage={anfrage} online={online} melde={melde} geaendert={laden} />

      <div className="panel">
        <h3>Rezepte und Listen auf allen Geräten</h3>
        {rezeptSync.aktiv ? <>
          <p className="klein ton" role="status" style={{ maxWidth: 560 }}>{abgleichText(rezeptSync)}</p>
          <div className="zeile" style={{ marginTop: 10, flexWrap: "wrap" }}>
            <button className="btn primaer" disabled={rezeptSync.laeuft || !online} onClick={rezeptSync.jetzt}>Jetzt abgleichen</button>
            <button className="btn leise" onClick={rezeptSync.ausschalten}>Auf diesem Gerät ausschalten</button>
          </div>
        </> : <>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Aus. Beim Einschalten werden {anzahlRezepte === 1 ? "dein Rezept" : "deine " + anzahlRezepte + " Rezepte"} ,
            Kategorien, Einkaufslisten und die Kochstatistik mit dem Konto verbunden. Geteilte Listen gleichen sich auch ohne das ab.
          </p>
          <button className="btn primaer" style={{ marginTop: 10 }} onClick={rezeptSync.einschalten}>Mit dem Konto abgleichen</button>
        </>}
      </div>

      <div className="panel">
        <h3>Angemeldete Geräte</h3>
        <ul className="konto-geraete">
          {sitzungen.map(s => (
            <li key={s.id}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b>{s.geraet || "Unbekanntes Gerät"}</b>
                {s.aktuell && <span className="konto-marke">dieses Gerät</span>}
                <span className="klein ton" style={{ display: "block" }}>angemeldet am {kurzesDatum(s.erstellt)}</span>
              </span>
              {!s.aktuell && <button className="btn leise klein" onClick={() => geraetAbmelden(s.id)}>Abmelden</button>}
            </li>
          ))}
        </ul>
      </div>

      {passkeysMoeglich(window) && (
        <div className="panel">
          <h3>Passkeys</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Mit einem Passkey meldest du dich per Fingerabdruck, Gesicht oder Geräte-PIN an – ohne Passwort.
            Freiwillig: Benutzername und Passwort funktionieren weiterhin.
          </p>
          {passkeys.length > 0 && (
            <ul className="konto-geraete">
              {passkeys.map(pk => (
                <li key={pk.id}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b>{pk.name || "Passkey"}</b>
                    <span className="klein ton" style={{ display: "block" }}>
                      erstellt am {kurzesDatum(pk.erstellt)} · {pk.zuletztGenutzt ? "zuletzt genutzt am " + kurzesDatum(pk.zuletztGenutzt) : "noch nicht genutzt"}
                    </span>
                  </span>
                  <button className={"btn klein " + (sicher === "pk:" + pk.id ? "gefahr" : "leise")}
                    onClick={bestaetigt("pk:" + pk.id, () => passkeyEntfernen(pk.id))}>
                    {sicher === "pk:" + pk.id ? "Wirklich entfernen?" : "Entfernen"}</button>
                </li>
              ))}
            </ul>
          )}
          <label className="feldlabel" htmlFor="passkey-name" style={{ display: "block", marginTop: 12 }}>Name für den neuen Passkey</label>
          <input id="passkey-name" value={pkName} maxLength={60} placeholder="z. B. Handy" style={{ marginTop: 6 }}
            onChange={e => setPkName(e.target.value)} />
          <button className="btn primaer" style={{ marginTop: 10 }} disabled={!!pkStatus || !online} onClick={passkeyHinzufuegen}>
            {pkStatus ? "Warte auf Passkey …" : "Passkey hinzufügen"}</button>
          {pkMeldung && <p className="klein" role={pkMeldung.fehler ? "alert" : undefined}
            style={{ margin: "8px 0 0", color: pkMeldung.fehler ? "var(--rot)" : undefined }}>{pkMeldung.text}</p>}
          <p className="klein ton" style={{ margin: "12px 0 0" }}>
            Passkeys gelten nur für diese Web-Adresse ({location.hostname}). Zieht die App auf eine andere Adresse um, musst du sie dort neu anlegen.
          </p>
        </div>
      )}

      {admin && (
        <div className="panel">
          <h3>Mitglieder</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Rollen ändern, Konten sperren oder entfernen, Passwort-Links erzeugen und offene Einladungen widerrufen.
          </p>
          <button className="btn primaer" style={{ marginTop: 10 }} onClick={mitglieder}>Mitglieder verwalten</button>
        </div>
      )}

      {admin && (
        <div className="panel">
          <h3>Person einladen</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Erzeugt einen Einladungslink, der 7 Tage gilt und nur einmal benutzt werden kann.
          </p>
          <div className="zeile" role="radiogroup" aria-label="Rolle" style={{ marginTop: 10, flexWrap: "wrap" }}>
            {[["nutzer", "Mitglied"], ["admin", "Admin"]].map(([w, l]) => (
              <button key={w} role="radio" aria-checked={rolle === w} className={"chip" + (rolle === w ? " on" : "")}
                onClick={() => { setRolle(w); setEinladung(null); }}>{l}</button>
            ))}
          </div>
          {!einladung ? (
            <button className="btn primaer" style={{ marginTop: 12 }} disabled={beschaeftigt || !online} onClick={einladen}>Einladungslink erzeugen</button>
          ) : <>
            <input readOnly value={einladung.link} aria-label="Einladungslink" style={{ marginTop: 12 }} onFocus={e => e.target.select()} />
            <div className="zeile" style={{ marginTop: 10, flexWrap: "wrap" }}>
              <button className="btn primaer" onClick={einladungTeilen}>Teilen</button>
              <button className="btn leise" onClick={() => setEinladung(null)}>Neuen Link</button>
            </div>
            <p className="klein ton" style={{ margin: "8px 0 0" }}>Gültig bis {kurzesDatum(einladung.laeuftAb)}.</p>
          </>}
        </div>
      )}

      <div className="panel">
        <h3>Abmelden</h3>
        <label className="umschalter">
          <input type="checkbox" checked={datenLoeschen} onChange={e => { setDatenLoeschen(e.target.checked); setSicher(null); }} />
          <span>Auch Rezepte und Listen von diesem Gerät löschen</span>
        </label>
        <p className="klein ton" style={{ margin: "6px 0 0" }}>
          {datenLoeschen ? "Achtung: Rezepte und Einkaufslisten auf diesem Gerät werden gelöscht. Vorher ein Backup exportieren!"
            : "Standard: Deine Rezepte und Listen bleiben auf diesem Gerät."}
        </p>
        <button className={"btn " + (datenLoeschen ? "gefahr" : "leise")} style={{ marginTop: 12 }} disabled={beschaeftigt}
          onClick={datenLoeschen ? bestaetigt("abmelden", abmelden) : abmelden}>
          {datenLoeschen ? (sicher === "abmelden" ? "Wirklich alles löschen?" : "Abmelden und Daten löschen") : "Abmelden"}</button>
      </div>

      <div className="panel">
        <h3>Konto löschen</h3>
        <p className="klein ton" style={{ maxWidth: 560 }}>
          Löscht dein Konto mit allen Anmeldungen, Passkeys, abgeglichenen Rezepten und eigenen Einkaufslisten, deiner Einkaufs- und Kochstatistik auf dem Server. In geteilten Listen bleibt dein Name im Verlauf stehen.
          Rezepte und Listen auf diesem Gerät bleiben erhalten.
        </p>
        <button className="btn gefahr" disabled={beschaeftigt || !online} onClick={bestaetigt("loeschen", kontoLoeschen)}>
          {sicher === "loeschen" ? "Wirklich endgültig löschen?" : "Konto löschen"}</button>
      </div>
      <p style={{ marginTop: 16 }}><button className="btn leise" onClick={zurueck}>Zurück zu den Einstellungen</button></p>
    </div>
  );
}

/* ---------- Rezept per Link teilen ---------- */
async function linkKopieren(link, melde) {
  try { await navigator.clipboard.writeText(link); melde("Link kopiert."); }
  catch (e) { melde("Kopieren ging nicht – bitte den Link markieren und kopieren."); }
}

/* Link erstellen und senden sind zwei Schritte, weil iOS den Teilen-Dialog nur direkt nach
   einem Tippen öffnet (nicht erst nach der Server-Antwort). */
function RezeptTeilenSheet({ rezept, sitzung, server, alsDatei, melde, zumAnmelden, schliessen }) {
  const [geteilt, setGeteilt] = useState(null); // { token, laeuftAb }
  const [laeuft, setLaeuft] = useState(false);
  useEffect(() => {
    const esc = (e) => { if (e.key === "Escape") schliessen(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const link = geteilt ? rezeptLink(location.origin + location.pathname, geteilt.token, server) : "";

  const anfrage = async (pfad, opts, dann) => {
    setLaeuft(true);
    try { dann(await teilenAnfrage((u, i) => fetch(u, i), server, pfad, { sitzung, ...opts })); }
    catch (e) { melde(e.message); }
    setLaeuft(false);
  };
  const erstellen = () => anfrage("", { methode: "POST", body: { id: rezept.id, rezept: rezeptFuerLink(rezept) } }, setGeteilt);
  const beenden = () => anfrage("/" + geteilt.token, { methode: "DELETE" }, () => {
    setGeteilt(null);
    melde("Der Link funktioniert nicht mehr.");
  });
  const senden = async () => {
    try { await navigator.share({ title: rezept.titel, text: "Rezept „" + rezept.titel + "“ aus meiner Rezeptkiste:", url: link }); }
    catch (e) { if (!e || e.name !== "AbortError") linkKopieren(link, melde); }
  };

  return (
    <div className="sheet-hg" onClick={schliessen}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Rezept teilen" onClick={e => e.stopPropagation()}>
        <div className="zeile" style={{ justifyContent: "space-between" }}>
          <h2>Rezept teilen</h2>
          <button className="zahnradknopf" onClick={schliessen} aria-label="Schließen" style={{ fontSize: 26 }}>×</button>
        </div>
        <h3 style={{ marginTop: 14 }}>Per Link</h3>
        {!sitzung ? (
          <AnmeldeHinweis zumAnmelden={zumAnmelden}
            text="Zum Erstellen eines Links bitte anmelden. Wer ihn bekommt, braucht kein Konto." />
        ) : !geteilt ? (
          <>
            <p className="klein ton" style={{ margin: "4px 0 10px" }}>
              Wer den Link öffnet, sieht das Rezept und kann es bei sich hinzufügen, auch ohne Konto.
              Deine Bewertung und deine eigenen Kategorien werden nicht mitgeschickt.
            </p>
            <button className="btn primaer" disabled={laeuft} onClick={erstellen}>{laeuft ? "Einen Moment …" : "Link erstellen"}</button>
          </>
        ) : (
          <>
            <input readOnly value={link} aria-label="Link zum Rezept" style={{ marginTop: 6 }} onFocus={e => e.target.select()} />
            <div className="zeile" style={{ marginTop: 10, flexWrap: "wrap" }}>
              {navigator.share && <button className="btn primaer" onClick={senden}>Link senden</button>}
              <button className={"btn " + (navigator.share ? "leise" : "primaer")} onClick={() => linkKopieren(link, melde)}>Link kopieren</button>
              <button className="btn gefahr" disabled={laeuft} onClick={beenden}>Link beenden</button>
            </div>
            <p className="klein ton" style={{ marginTop: 10 }}>
              Gültig bis {kurzesDatum(geteilt.laeuftAb)}. Der Link zeigt das Rezept, wie es jetzt ist. Nach Änderungen
              einfach noch einmal teilen, der Link bleibt gleich.
            </p>
          </>
        )}
        <h3 style={{ marginTop: 18 }}>Als Datei</h3>
        <p className="klein ton" style={{ margin: "4px 0 10px" }}>Geht auch ohne Konto und offline.</p>
        <button className="btn leise" onClick={alsDatei}>Als Datei teilen</button>
      </div>
    </div>
  );
}

/* Seite hinter einem geteilten Link: ansehen und mit einem Tippen übernehmen */
function GeteiltesRezeptView({ link, server, rezepte, hinzufuegen, oeffnen, melde }) {
  const [rezept, setRezept] = useState(null);
  const [fehler, setFehler] = useState("");
  const [versuch, setVersuch] = useState(0);
  useEffect(() => {
    let da = true;
    setFehler("");
    teilenAnfrage((u, i) => fetch(u, i), server, "/" + link.token)
      .then(d => { if (da) setRezept(ausLink(d.rezept)); })
      .catch(e => { if (da) setFehler(e.message); });
    return () => { da = false; };
  }, [versuch]);
  const vorhanden = useMemo(() => rezept && schonVorhanden(rezepte, rezept), [rezepte, rezept]);

  if (fehler) return (
    <div className="leer"><p>{fehler}</p>
      <button className="btn primaer" onClick={() => setVersuch(v => v + 1)}>Erneut versuchen</button></div>
  );
  if (!rezept) return <div className="leer"><div className="spinner" /><p>Rezept wird geladen …</p></div>;
  return (
    <div style={{ marginTop: 18 }}>
      {rezept.bild && <img className="titelbild" src={rezept.bild} alt={"Titelbild: " + rezept.titel} />}
      <div className="klein ton">Mit dir geteilt</div>
      <h1>{rezept.titel}</h1>
      <div className="klein ton" style={{ marginTop: 4 }}>
        {rezept.portionen} Portionen{formLabel(rezept.backform) ? " · " + formLabel(rezept.backform) : ""}{rezept.beschreibung ? " · " + rezept.beschreibung : ""}
      </div>
      {zeitAngaben(rezept).length > 0 && (
        <dl className="zeitleiste" aria-label="Zeiten">
          {zeitAngaben(rezept).map(([label, wert]) => <div key={label}><dt>{label}</dt><dd>{wert}</dd></div>)}
        </dl>
      )}
      <div className="aktionen">
        {vorhanden
          ? <button className="btn primaer gross" onClick={() => oeffnen(vorhanden.id)}>Schon in deiner Rezeptkiste – öffnen</button>
          : <button className="btn primaer gross" onClick={() => hinzufuegen(rezept)}>Zu meinen Rezepten hinzufügen</button>}
      </div>
      {/* iOS öffnet Links im Browser, die App vom Home-Bildschirm hat dort einen eigenen Speicher */}
      {navigator.standalone === false && (
        <div className="panel">
          <p className="klein" style={{ margin: "0 0 10px" }}>
            Hast du die Rezeptkiste auf dem Home-Bildschirm? Dann kopiere den Link und füge ihn dort unter
            <b> + → Link einfügen</b> ein, damit das Rezept in der App landet.
          </p>
          <button className="btn leise" onClick={() => linkKopieren(rezeptLink(location.origin + location.pathname, link.token, link.server), melde)}>Link kopieren</button>
        </div>
      )}
      <div className="detailraster ohne-nw">
        <div className="panel p-zut">
          <h3>Zutaten</h3>
          <table className="tabelle"><tbody>
            {rezept.zutaten.map(z => (
              <tr key={z.id}><td>{[fmtMenge(z.menge), z.einheit].filter(Boolean).join(" ")}</td><td>{z.name}</td></tr>
            ))}
          </tbody></table>
        </div>
        <div className="panel p-zub">
          <h3>Zubereitung</h3>
          <ol style={{ margin: "10px 0 0", paddingLeft: 22 }}>
            {rezept.schritte.map((s, i) => <li key={i} style={{ marginBottom: 10 }}>{s}</li>)}
          </ol>
        </div>
      </div>
    </div>
  );
}

function LinkEinfuegen({ oeffnen, melde }) {
  const [text, setText] = useState("");
  return (
    <form className="zeile" style={{ margin: "4px 0 12px" }} onSubmit={e => {
      e.preventDefault();
      const link = liesRezeptLink(text);
      if (link) oeffnen(link); else melde("Das ist kein Link zu einem geteilten Rezept.");
    }}>
      <input value={text} onChange={e => setText(e.target.value)} autoFocus placeholder="Link hier einfügen"
        aria-label="Link zum geteilten Rezept" autoCapitalize="off" autoCorrect="off" style={{ flex: 1, minWidth: 0 }} />
      <button className="btn primaer" style={{ flexShrink: 0 }} disabled={!text.trim()}>Öffnen</button>
    </form>
  );
}

/* ---------- Import ----------
   Das Blatt hinter dem Plus: selbst schreiben, Datei auswählen oder Link einfügen */
function HinzufuegenBlatt({ kiAktiv, linkOeffnen, fertig, sammel, fehler, neu, schliessen }) {
  const pdfRef = useRef(null);
  const xmlRef = useRef(null);
  const jsonRef = useRef(null);
  const [status, setStatus] = useState(null);
  const [linkAuf, setLinkAuf] = useState(false);

  const verarbeite = async (file, art) => {
    if (!file) return;
    setStatus(art === "pdf" ? "PDF wird gelesen und analysiert …" : art === "xml" ? "XML wird gelesen …" : "Rezept-Datei wird gelesen …");
    try {
      const rezept = art === "pdf" ? await extrahiereAusPdf(file)
        : await (async () => {
            const j = JSON.parse(await file.text());
            const roh = j && j.typ === "rezept" && j.rezept ? j.rezept : j;
            if (!roh || !roh.titel) throw new Error("keine Rezeptkiste-Rezeptdatei erkannt");
            return rezeptZuFormular(roh);
          })();
      setStatus(null);
      fertig(rezept);
    } catch (e) {
      setStatus(null);
      fehler("Import fehlgeschlagen: " + (e.message || "Datei konnte nicht verarbeitet werden") + ". Prüfe die Datei und versuch es erneut.");
    }
  };

  // Eine oder mehrere XML-Dateien; jede darf auch mehrere Rezepte enthalten.
  const verarbeiteXml = async (dateien) => {
    if (!dateien.length) return;
    const gefunden = [], fehlgeschlagen = [];
    for (let i = 0; i < dateien.length; i++) {
      const datei = dateien[i];
      setStatus(dateien.length > 1 ? "XML wird gelesen … (" + (i + 1) + " von " + dateien.length + ")" : "XML wird gelesen …");
      try {
        const rs = await extrahiereAusXml(datei);
        rs.forEach(rezept => gefunden.push({ rezept, datei: datei.name }));
      } catch (e) {
        fehlgeschlagen.push({ datei: datei.name, grund: e.message || "Datei konnte nicht verarbeitet werden" });
      }
    }
    setStatus(null);
    if (gefunden.length === 1 && !fehlgeschlagen.length) return fertig(gefunden[0].rezept);
    if (!gefunden.length) {
      return fehler(fehlgeschlagen.length === 1
        ? "Import fehlgeschlagen: " + fehlgeschlagen[0].grund + ". Prüfe die Datei und versuch es erneut."
        : "Import fehlgeschlagen: in keiner der " + fehlgeschlagen.length + " Dateien wurde ein Rezept erkannt.");
    }
    sammel({ gefunden, fehlgeschlagen });
  };

  return (
    <div className="sheet-hg" onClick={() => !status && schliessen()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Rezept hinzufügen" onClick={e => e.stopPropagation()}>
        <h2>Rezept hinzufügen</h2>
        <div className="auswahl">
          <button type="button" disabled={!!status} onClick={neu}><span aria-hidden="true">✍️</span>Selbst schreiben</button>
          {kiAktiv && <button type="button" disabled={!!status} onClick={() => pdfRef.current && pdfRef.current.click()}><span aria-hidden="true">📄</span>PDF importieren</button>}
          <button type="button" disabled={!!status} onClick={() => xmlRef.current && xmlRef.current.click()}><span aria-hidden="true">🗂️</span>XML importieren</button>
          <button type="button" disabled={!!status} onClick={() => jsonRef.current && jsonRef.current.click()}><span aria-hidden="true">🤝</span>Geteilte Rezept-Datei öffnen</button>
          <button type="button" disabled={!!status} aria-expanded={linkAuf} onClick={() => setLinkAuf(!linkAuf)}><span aria-hidden="true">🔗</span>Link einfügen</button>
          {linkAuf && <LinkEinfuegen oeffnen={linkOeffnen} melde={fehler} />}
        </div>
        {status && <p style={{ marginTop: 16 }}><span className="spinner" style={{ display: "inline-block", verticalAlign: "middle", marginRight: 10 }} />{status}</p>}
        <input ref={pdfRef} type="file" accept=".pdf,application/pdf" style={{ display: "none" }}
          onChange={e => { verarbeite(e.target.files[0], "pdf"); e.target.value = ""; }} />
        <input ref={xmlRef} type="file" accept=".xml,text/xml,application/xml" multiple style={{ display: "none" }}
          onChange={e => { const d = [...e.target.files]; e.target.value = ""; verarbeiteXml(d); }} />
        <input ref={jsonRef} type="file" accept=".json,application/json" style={{ display: "none" }}
          onChange={e => { verarbeite(e.target.files[0], "json"); e.target.value = ""; }} />
        <button type="button" className="btn leise" style={{ marginTop: 12 }} disabled={!!status} onClick={schliessen}>Abbrechen</button>
      </div>
    </div>
  );
}

const SAMMEL_STATUS = {
  neu: { text: "Neu", farbe: "var(--gruen)" },
  vorhanden: { text: "Schon in deiner Rezeptkiste", farbe: "var(--honig)" },
  doppelt: { text: "Doppelt in dieser Auswahl", farbe: "var(--honig)" },
  unvollstaendig: { text: "Unvollständig – einzeln prüfen", farbe: "var(--rot)" },
};

function SammelImportView({ gefunden, fehlgeschlagen, rezepte, speichern, einzeln, abbrechen }) {
  const uebersicht = useMemo(() => importUebersicht(gefunden.map(g => g.rezept), rezepte), [gefunden, rezepte]);
  const [auswahl, setAuswahl] = useState(() => uebersicht.map(e => e.ausgewaehlt));
  const anzahl = auswahl.filter(Boolean).length;
  const zaehle = (st) => uebersicht.filter(e => e.status === st).length;
  const umschalten = (i) => setAuswahl(a => a.map((v, j) => j === i ? !v : v));
  const alleWaehlbaren = (an) => setAuswahl(uebersicht.map(e => an && e.status !== "unvollstaendig"));
  const dateien = new Set(gefunden.map(g => g.datei)).size;

  return (
    <div style={{ marginTop: 18 }}>
      <h1>Import prüfen</h1>
      <p className="klein ton" style={{ maxWidth: 560 }}>
        {gefunden.length} {gefunden.length === 1 ? "Rezept" : "Rezepte"} aus {dateien} {dateien === 1 ? "Datei" : "Dateien"} gefunden
        {" – "}{zaehle("neu")} neu{zaehle("vorhanden") ? ", " + zaehle("vorhanden") + " schon vorhanden" : ""}
        {zaehle("doppelt") ? ", " + zaehle("doppelt") + " doppelt" : ""}
        {zaehle("unvollstaendig") ? ", " + zaehle("unvollstaendig") + " unvollständig" : ""}.
        {" "}Vorhandene und doppelte Rezepte sind abgewählt; du kannst sie trotzdem dazunehmen.
      </p>
      <div className="panel">
        <div className="zeile" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
          <h3 style={{ margin: 0 }}>Rezepte</h3>
          <span className="zeile" style={{ gap: 6 }}>
            <button className="btn leise" onClick={() => alleWaehlbaren(true)}>Alle</button>
            <button className="btn leise" onClick={() => alleWaehlbaren(false)}>Keine</button>
          </span>
        </div>
        {uebersicht.map((e, i) => {
          const st = SAMMEL_STATUS[e.status];
          const zut = e.rezept.zutaten.filter(z => z.name.trim()).length;
          return (
            <div key={e.rezept.id} className="shopitem" style={{ alignItems: "flex-start" }}>
              <input type="checkbox" className="haken" id={"si-" + i} checked={!!auswahl[i]}
                disabled={e.status === "unvollstaendig"} onChange={() => umschalten(i)} />
              <label htmlFor={"si-" + i} style={{ flex: 1, cursor: e.status === "unvollstaendig" ? "default" : "pointer", minWidth: 0 }}>
                <strong>{e.rezept.titel || "(ohne Titel)"}</strong>
                <span className="klein ton" style={{ display: "block" }}>
                  {zut} {zut === 1 ? "Zutat" : "Zutaten"} · {gefunden[i].datei}
                </span>
                <span className="klein" style={{ display: "block", color: st.farbe, fontWeight: 600 }}>{st.text}</span>
              </label>
              <button className="btn leise" onClick={() => einzeln(e.rezept)} title="Dieses Rezept einzeln prüfen und bearbeiten">Prüfen</button>
            </div>
          );
        })}
      </div>
      {fehlgeschlagen.length > 0 && (
        <div className="panel" style={{ marginTop: 14 }}>
          <h3 style={{ marginTop: 0 }}>Nicht gelesen</h3>
          {fehlgeschlagen.map((f, i) => (
            <p key={i} className="klein" style={{ margin: "6px 0" }}>
              <strong>{f.datei}</strong>: <span className="ton">{f.grund}</span>
            </p>
          ))}
        </div>
      )}
      <div className="zeile" style={{ marginTop: 18, flexWrap: "wrap" }}>
        <button className="btn primaer" disabled={!anzahl}
          onClick={() => speichern(uebersicht.filter((e, i) => auswahl[i]).map(e => e.rezept))}>
          {anzahl === 1 ? "1 Rezept importieren" : anzahl + " Rezepte importieren"}
        </button>
        <button className="btn leise" onClick={abbrechen}>Abbrechen</button>
      </div>
    </div>
  );
}

/* ---------- Einstellungen ---------- */
/* ---------- Changelog: die neuesten Einträge offen, der Rest eingeklappt ---------- */
const CHANGELOG_OFFEN = 5;
function ChangelogListe({ eintraege }) {
  const tage = [];
  for (const e of eintraege) {
    if (!tage.length || tage[tage.length - 1].datum !== e.datum) tage.push({ datum: e.datum, texte: [] });
    tage[tage.length - 1].texte.push(e.text);
  }
  return tage.map(t => (
    <div key={t.datum} className="changelogtag">
      <h4>{t.datum.split("-").reverse().join(".")}</h4>
      <ul>{t.texte.map(text => <li key={text}>{text}</li>)}</ul>
    </div>
  ));
}

function Changelog() {
  const aeltere = CHANGELOG.slice(CHANGELOG_OFFEN);
  return (
    <section className="gruppe changelog">
      <h2>Was ist neu</h2>
      <div className="panel">
        <ChangelogListe eintraege={CHANGELOG.slice(0, CHANGELOG_OFFEN)} />
        {aeltere.length > 0 && (
          <details className="farbdetails">
            <summary>Ältere Änderungen ({aeltere.length})</summary>
            <ChangelogListe eintraege={aeltere} />
          </details>
        )}
      </div>
    </section>
  );
}

/* ---------- Farbwahl: eine Hauptfarbe für alles, einzelne Farben nach Wunsch ---------- */
function FarbWahl({ theme, farbwahl, setFarbwahl }) {
  const [modus, setModus] = useState(() => istDunkel(theme) ? "dunkel" : "hell");
  useEffect(() => { setModus(istDunkel(theme) ? "dunkel" : "hell"); }, [theme]);
  const haupt = farbwahl.haupt;
  const vorschlag = FARB_VORSCHLAEGE.some(([f]) => f.toLowerCase() === haupt);
  const palette = farbPalette(farbwahl, modus);
  const eigene = farbwahl.einzeln[modus];
  const setHaupt = (f) => { const h = normalisiereHex(f); if (h) setFarbwahl({ ...farbwahl, haupt: h }); };
  const setEinzeln = (v, f) => {
    const neu = { ...eigene };
    if (f) neu[v] = f; else delete neu[v];
    setFarbwahl({ ...farbwahl, einzeln: { ...farbwahl.einzeln, [modus]: neu } });
  };
  const anzahlEigene = Object.keys(farbwahl.einzeln.hell).length + Object.keys(farbwahl.einzeln.dunkel).length;
  return (
    <div className="farbwahl">
      <h4>Hauptfarbe</h4>
      <p className="klein ton" style={{ maxWidth: 560, marginTop: 2 }}>
        Färbt die ganze App ein: Kopfleiste, Knöpfe, Auswahl und die zarten Grautöne. Gilt nur auf diesem Gerät.
      </p>
      <div className="farbpunkte" role="radiogroup" aria-label="Hauptfarbe">
        {FARB_VORSCHLAEGE.map(([f, name]) => (
          <button key={f} role="radio" aria-checked={haupt === f.toLowerCase()} title={name} aria-label={name}
            className={"farbpunkt" + (haupt === f.toLowerCase() ? " on" : "")} style={{ background: f }}
            onClick={() => setHaupt(f)} />
        ))}
        <label className={"farbpunkt eigen" + (!vorschlag ? " on" : "")} title="Eigene Farbe"
          style={!vorschlag ? { background: haupt } : undefined}>
          <input type="color" value={haupt} aria-label="Eigene Hauptfarbe" onChange={e => setHaupt(e.target.value)} />
          {vorschlag && <span aria-hidden="true">+</span>}
        </label>
        <code className="farbcode">{haupt.toUpperCase()}</code>
      </div>
      <details className="farbdetails" open={anzahlEigene > 0 || undefined}>
        <summary>Einzelne Farben anpassen{anzahlEigene > 0 ? ` (${anzahlEigene} geändert)` : ""}</summary>
        <div className="schalter" role="radiogroup" aria-label="Farben für">
          {[["hell", "Für Hell"], ["dunkel", "Für Dunkel"]].map(([m, label]) => (
            <button key={m} role="radio" aria-checked={modus === m} className={modus === m ? "on" : ""}
              onClick={() => setModus(m)}>{label}</button>
          ))}
        </div>
        <div className="farbliste">
          {EINZELFARBEN.map(([v, name]) => (
            <div key={v} className="farbzeile">
              <label className="farbfeld" style={{ background: palette[v] }}>
                <input type="color" value={palette[v].toLowerCase()} aria-label={name + " wählen"}
                  onChange={e => setEinzeln(v, e.target.value)} />
              </label>
              <span className="farbname">{name}{eigene[v] ? <span className="klein ton"> · eigene</span> : null}</span>
              {eigene[v] && <button className="btn leise klein" onClick={() => setEinzeln(v, null)}>Zurücksetzen</button>}
            </div>
          ))}
        </div>
      </details>
      {!istStandardFarbwahl(farbwahl) && (
        <button className="btn leise" style={{ marginTop: 12 }}
          onClick={() => setFarbwahl(null)}>Alle Farben auf Standard</button>
      )}
    </div>
  );
}

function EinstellungenView({ timerPush, kiAktiv, setKiAktiv, apiKey, speichernKey, openAiKey, speichernOpenAiKey, anbieter, setAnbieter, online, backupExport, backupImport, theme, setTheme, farbwahl, setFarbwahl, sitzung, zumKonto, levelAktiv, setLevelAktiv }) {
  const backupRef = useRef(null);
  const [datenschutz, setDatenschutz] = useState(false);
  const [wert, setWert] = useState(apiKey);
  const [oaWert, setOaWert] = useState(openAiKey);
  const [zeigen, setZeigen] = useState(false);
  const [gespeichert, setGespeichert] = useState(false);
  const openai = anbieter === "openai";
  const keyWert = openai ? oaWert : wert;
  const hatKey = openai ? !!openAiKey : !!apiKey;
  return (
    <div className="einstellungen" style={{ marginTop: 18 }}>
      <h1>Einstellungen</h1>
      <section className="gruppe">
        <h2>Konto & Synchronisation</h2>
        <div className="panel">
          <h3>Konto</h3>
          {sitzung ? <>
            <p className="klein ton" style={{ maxWidth: 560 }}>Du bist angemeldet. Rezepte und Einkaufslisten gleichst du über dein Konto ab, im Verlauf der Listen steht dein Name.</p>
            <button className="btn primaer" style={{ marginTop: 10 }} onClick={() => zumKonto("uebersicht")}>Konto verwalten</button>
          </> : <>
            <p className="klein ton" style={{ maxWidth: 560 }}>
              Nicht angemeldet. Rezepte und Listen funktionieren auf diesem Gerät auch ohne Konto; zum Teilen und
              für den Abgleich mit anderen Geräten brauchst du eins. Konten gibt es nur per Einladung.
            </p>
            <button className="btn primaer" style={{ marginTop: 10 }} onClick={() => zumKonto("anmelden")}>Anmelden</button>
          </>}
        </div>
      </section>
      <section className="gruppe">
        <h2>Darstellung</h2>
        <div className="panel">
          <h3>Farbschema & Farben</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Hell, dunkel oder automatisch passend zur Einstellung deines Geräts.
          </p>
          <div className="zeile" role="radiogroup" aria-label="Farbschema" style={{ marginTop: 10, flexWrap: "wrap" }}>
            {THEMES.map(([wert, label]) => (
              <button key={wert} role="radio" aria-checked={theme === wert}
                className={"chip" + (theme === wert ? " on" : "")} onClick={() => setTheme(wert)}>{label}</button>
            ))}
          </div>
          <FarbWahl theme={theme} farbwahl={farbwahl} setFarbwahl={setFarbwahl} />
        </div>
      </section>
      <section className="gruppe">
        <h2>Kochtimer</h2>
        <div className="panel">
          <h3>Mitteilung bei gesperrtem Handy</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Läuft ein Timer ab, während das Handy gesperrt oder die App zu ist, bekommst du eine Mitteilung.
            Dafür gehen Rezepttitel, Schritt und Uhrzeit an den Server, und du brauchst Internet, wenn du den Timer startest und wenn er abläuft.
          </p>
          {timerPush.lage === "installieren" ? (
            <p className="klein" style={{ maxWidth: 560 }}>Am iPhone geht das nur mit der App auf dem Home-Bildschirm: In Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.</p>
          ) : timerPush.lage === "unmoeglich" ? (
            <p className="klein" style={{ maxWidth: 560 }}>Dieser Browser unterstützt keine Mitteilungen.</p>
          ) : timerPush.lage === "blockiert" ? (
            <p className="klein" style={{ maxWidth: 560 }}>Mitteilungen sind für die Rezeptkiste gesperrt. Erlaube sie in den Einstellungen deines Geräts und öffne die App neu.</p>
          ) : !sitzung ? (
            <p className="klein" style={{ maxWidth: 560 }}>Dafür musst du angemeldet sein.</p>
          ) : (
            <div className="schalter" role="radiogroup" aria-label="Mitteilung bei gesperrtem Handy">
              {[[true, "An"], [false, "Aus"]].map(([an, label]) => (
                <button key={label} role="radio" aria-checked={timerPush.an === an} className={timerPush.an === an ? "on" : ""}
                  onClick={an ? timerPush.einschalten : timerPush.ausschalten}>{label}</button>
              ))}
            </div>
          )}
        </div>
      </section>
      <section className="gruppe">
        <h2>Level</h2>
        <div className="panel">
          <h3>Level und Ränge</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Punkte fürs Kochen, für Rezepte und Einkäufe. Ausgeschaltet verschwinden Level und Ränge aus der App;
            deine Punkte bleiben erhalten.
          </p>
          <div className="schalter" role="radiogroup" aria-label="Level und Ränge">
            {[[true, "An"], [false, "Aus"]].map(([an, label]) => (
              <button key={label} role="radio" aria-checked={levelAktiv === an} className={levelAktiv === an ? "on" : ""}
                onClick={() => setLevelAktiv(an)}>{label}</button>
            ))}
          </div>
        </div>
      </section>
      <section className="gruppe">
        <h2>KI</h2>
        <div className="panel">
          <h3>KI-Funktionen</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Automatische Schlagwörter, PDF-Import und Nährwerte für ältere Rezepte. Ausgeschaltet sind alle KI-Knöpfe
            in der App ausgeblendet; gespeicherte Keys bleiben erhalten.
          </p>
          <div className="schalter" role="radiogroup" aria-label="KI-Funktionen">
            {[[true, "An"], [false, "Aus"]].map(([an, label]) => (
              <button key={label} role="radio" aria-checked={kiAktiv === an} className={kiAktiv === an ? "on" : ""}
                onClick={() => setKiAktiv(an)}>{label}</button>
            ))}
          </div>
          {kiAktiv && <div className="kidetails">
            <h4 style={{ margin: 0 }}>Anbieter & API-Key</h4>
            <p className="klein ton" style={{ maxWidth: 560 }}>
              Die App nutzt Anthropic (Claude) oder OpenAI (ChatGPT). Die Keys werden ausschließlich lokal auf diesem
              Gerät gespeichert und nur an den gewählten Anbieter gesendet.
            </p>
            <div className="zeile" role="radiogroup" aria-label="KI-Anbieter" style={{ marginTop: 10, flexWrap: "wrap" }}>
              {KI_ANBIETER_LISTE.map(([a, label]) => (
                <button key={a} role="radio" aria-checked={anbieter === a}
                  className={"chip" + (anbieter === a ? " on" : "")}
                  onClick={() => { setAnbieter(a); setGespeichert(false); }}>{label}</button>
              ))}
            </div>
            <p className="klein ton" style={{ maxWidth: 560, marginTop: 12 }}>
              {openai ? "API-Key von platform.openai.com" : "API-Key von console.anthropic.com"}
            </p>
            <div className="zeile" style={{ maxWidth: 560, marginTop: 6 }}>
              <input type={zeigen ? "text" : "password"} value={keyWert} placeholder={openai ? "sk-…" : "sk-ant-…"} autoComplete="off"
                aria-label={openai ? "OpenAI API-Key" : "Anthropic API-Key"}
                onChange={e => { (openai ? setOaWert : setWert)(e.target.value); setGespeichert(false); }} />
              <button className="btn leise" onClick={() => setZeigen(z => !z)} style={{ whiteSpace: "nowrap" }}>
                {zeigen ? "Verbergen" : "Zeigen"}
              </button>
            </div>
            <div className="zeile" style={{ marginTop: 12 }}>
              <button className="btn primaer" style={{ whiteSpace: "nowrap" }} onClick={() => { (openai ? speichernOpenAiKey : speichernKey)(keyWert.trim()); setGespeichert(true); }}>Key speichern</button>
              {gespeichert && <span className="klein" style={{ color: "var(--gruen)", fontWeight: 600 }}>✓ Gespeichert</span>}
              {!gespeichert && !hatKey && <span className="klein ton">Für diesen Anbieter ist noch kein Key hinterlegt.</span>}
            </div>
          </div>}
        </div>
      </section>
      <section className="gruppe">
        <h2>Daten</h2>
        <div className="panel">
          <h3>Daten, Backup & Gerätewechsel</h3>
          <p className="klein ton" style={{ maxWidth: 560 }}>
            Deine Daten liegen auf diesem Gerät und bleiben auch bei App-Updates erhalten. Mit einem Konto
            lassen sich Rezepte und Kategorien zusätzlich auf allen deinen Geräten abgleichen (oben unter „Konto“).
            Ein Backup sichert alles in einer Datei, auch die Einkaufslisten. Beim Importieren wird es mit den
            vorhandenen Rezepten zusammengeführt.
          </p>
          <div className="zeile" style={{ marginTop: 12, flexWrap: "wrap" }}>
            <button className="btn primaer" onClick={backupExport}>Backup exportieren</button>
            <button className="btn leise" onClick={() => backupRef.current && backupRef.current.click()}>Backup importieren</button>
          </div>
          <input ref={backupRef} type="file" accept=".json,application/json" style={{ display: "none" }}
            onChange={e => { backupImport(e.target.files[0]); e.target.value = ""; }} />
        </div>
      </section>
      <section className="gruppe">
        <h2>{datenschutzFertig() ? "Datenschutz & Quellen" : "Quellen"}</h2>
        <div className="panel">
          {datenschutzFertig() && <button className="btn leise" style={{ marginBottom: 14 }} onClick={() => setDatenschutz(true)}>Datenschutzerklärung</button>}
          <h3>Datenquellen</h3>
          <p className="klein ton rechtstext" style={{ maxWidth: 560 }}>
            {mitLinks("Kategorien der Einkaufsliste: eigene Wortliste und [Open Food Facts](https://world.openfoodfacts.org), Datenbank unter der [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).")}
          </p>
          <p className="klein ton rechtstext" style={{ maxWidth: 560 }}>
            {mitLinks("Nährwerte: Max Rubner-Institut (2025), [Bundeslebensmittelschlüssel 4.0](https://doi.org/10.25826/Data20251217-134202-0), Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de), Auszug, gerundet.")}
          </p>
        </div>
      </section>
      {datenschutz && <DatenschutzBlatt schliessen={() => setDatenschutz(false)} />}
      <p className="klein ton status">
        Verbindung: {online ? "online" : "offline"}
        {kiAktiv && <> · KI: {openai ? "OpenAI" : "Anthropic"}, API-Key {hatKey ? "hinterlegt" : "noch nicht hinterlegt"}</>}
        <br />
        Offline kannst du Rezepte anlegen, bearbeiten, kochen und die Einkaufsliste nutzen.
        {kiAktiv ? " KI-Funktionen sind nur online verfügbar." : ""}
      </p>
      <Changelog />
    </div>
  );
}

/* ---------- App ---------- */
// Unter diesem Schlüssel liegen die nicht gespeicherten Eingaben eines Formulars
const entwurfSchluessel = (v) => v.name === "bearbeiten" ? "bearbeiten:" + v.id : v.name === "importVorschau" ? v.rezept : v.name;
export default function App() {
  const [geladen, setGeladen] = useState(false);
  const [rezepte, setRezepte] = useState([]);
  const [kategorien, setKategorien] = useState([]);
  const [einkauf, setEinkaufState] = useState({ listen: [] });
  const { view, davor, gehe, ersetzen, zurueck, zurueckZu, zumErsten } = useVerlauf({ name: "start" });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [hinzuAuf, setHinzuAuf] = useState(false);
  const [rezeptFilter, setRezeptFilter] = useState({ suche: "", filterAuf: false, aktiveTags: [] });
  const entwuerfe = useRef(new Map());
  const [formStand, setFormStand] = useState(0);
  const [gefuehrt, setGefuehrt] = useState(ladeGefuehrt);
  const [teilenAuf, setTeilenAuf] = useState(false);
  useEffect(() => { setHinzuAuf(false); setTeilenAuf(false); }, [view]);
  const [start, setStart] = useState({ ids: [], tags: [], anzahl: 1, wurf: 0 });
  const [zuletzt, setZuletzt] = useState(ladeZuletzt);
  const [busy, setBusy] = useState(null);
  const [toast, setToast] = useState(null);
  const [apiKey, setApiKey] = useState(ladeApiKey());
  const [openAiKey, setOpenAiKey] = useState(ladeOpenAiKey());
  const [anbieter, setAnbieterState] = useState(ladeAnbieter());
  const [kiAktiv, setKiAktivState] = useState(ladeKiAktiv);
  const [levelAktiv, setLevelAktivState] = useState(ladeLevelAktiv);
  const [theme, setThemeState] = useState(ladeTheme);
  const [farbwahl, setFarbwahlState] = useState(ladeFarbwahl);
  const [rezeptAnsicht, setRezeptAnsichtState] = useState(ladeRezeptAnsicht);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [sitzung, setSitzungState] = useState(ladeSitzung);
  const setSitzung = (t) => { sichereSitzung(t); setSitzungState(t || ""); };
  const toastRef = useRef(null);
  // Immer der neueste Stand, auch nach einem await oder wenn gerade der Abgleich geschrieben hat
  const rezepteRef = useRef(rezepte);
  const kategorienRef = useRef(kategorien);
  const einkaufRef = useRef(einkauf);
  const nichtGesichert = useRef(false);
  const uebernehmeRezepte = (neu) => { rezepteRef.current = neu; setRezepte(neu); };
  const uebernehmeKategorien = (neu) => { kategorienRef.current = neu; setKategorien(neu); };
  const uebernehmeEinkauf = (neu) => { einkaufRef.current = neu; setEinkaufState(neu); };

  useEffect(() => {
    (async () => {
      const d = await ladeAlles();
      uebernehmeRezepte(Array.isArray(d.rezepte) ? d.rezepte : []);
      uebernehmeKategorien(Array.isArray(d.kategorien) ? d.kategorien : []);
      uebernehmeEinkauf(d.einkauf && Array.isArray(d.einkauf.listen) ? d.einkauf : { listen: [] });
      setGeladen(true);
    })();
  }, []);

  useEffect(() => { API_KEY = apiKey; OPENAI_KEY = openAiKey; KI_ANBIETER = anbieter; }, [apiKey, openAiKey, anbieter]);
  const hatKiKey = anbieter === "openai" ? !!openAiKey : !!apiKey;
  useEffect(() => {
    wendeFarbenAn(farbwahl);
    wendeThemeAn(theme, farbwahl);
    if (theme !== "system" || !window.matchMedia) return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const neu = () => wendeThemeAn("system", farbwahl);
    mq.addEventListener("change", neu);
    return () => mq.removeEventListener("change", neu);
  }, [theme, farbwahl]);
  useEffect(() => {
    // Verlauf für „Zuletzt angesehen“ auf der Startseite
    if (view.name !== "detail" || !view.id) return;
    setZuletzt(prev => {
      const neu = zuletztMerken(prev, view.id);
      sichereZuletzt(neu);
      return neu;
    });
  }, [view.name, view.id]);
  useEffect(() => {
    // Einladung zu einem Konto (#einladung=TOKEN): Konto anlegen, Token sofort aus der Adresse entfernen.
    // Auch wenn die App schon offen ist und nur die Adresse wechselt (hashchange).
    const pruefen = () => {
      const g = liesRezeptLink(window.location.hash);
      if (g) {
        ersetzen({ name: "geteilt", link: g });
        try { history.replaceState(history.state, "", window.location.pathname + window.location.search); } catch (x) {}
        return;
      }
      const e = liesEinladung(window.location.hash);
      const p = e ? null : liesPasswortLink(window.location.hash);
      if (!e && !p) return;
      // Einladung mit Einkaufsliste: nach dem Anlegen des Kontos automatisch beitreten
      if (e && e.liste) try { localStorage.setItem(BEITRITT_OFFEN, e.liste); } catch (x) {}
      ersetzen(e ? { name: "konto", modus: "anlegen", einladung: e } : { name: "konto", modus: "passwort", ruecksetzen: p });
      try { history.replaceState(history.state, "", window.location.pathname + window.location.search); } catch (x) {}
      scrolleZu(0);
    };
    pruefen();
    window.addEventListener("hashchange", pruefen);
    return () => window.removeEventListener("hashchange", pruefen);
  }, []);
  useEffect(() => {
    // Einladungslink einer gemeinsamen Liste (#liste=ID) direkt oeffnen
    const m = (window.location.hash || "").match(/#liste=([A-Za-z0-9_-]+)/);
    if (m) {
      ersetzen({ name: "einkauf", beitretenCode: m[1] });
      try { history.replaceState(history.state, "", window.location.pathname + window.location.search); } catch (e) {}
    }
  }, []);
  useEffect(() => {
    // Ein zweiter Tab hat gespeichert: seinen Stand übernehmen, damit nichts Altes zurückgeschrieben wird
    const andererTab = (e) => {
      if (![P + "rezepte", P + "kategorien", P + "einkauf"].includes(e.key)) return;
      try {
        const wert = JSON.parse(e.newValue);
        if (e.key === P + "einkauf") { if (wert) uebernehmeEinkauf(normalisiereEinkauf(wert)); return; }
        if (!Array.isArray(wert)) return;
        if (e.key === P + "rezepte") uebernehmeRezepte(wert.map(normalisiereRezept));
        else uebernehmeKategorien(wert);
      } catch (x) {}
    };
    window.addEventListener("storage", andererTab);
    return () => window.removeEventListener("storage", andererTab);
  }, []);
  useEffect(() => {
    const auf = () => setOnline(true), zu = () => setOnline(false);
    window.addEventListener("online", auf);
    window.addEventListener("offline", zu);
    return () => { window.removeEventListener("online", auf); window.removeEventListener("offline", zu); };
  }, []);

  const zeigeToast = (msg) => {
    setToast(msg);
    clearTimeout(toastRef.current);
    toastRef.current = setTimeout(() => setToast(null), 4600);
  };

  // aendern bekommt die aktuelle Liste und gibt die neue zurück
  const speichereRezepte = (aendern) => {
    const neu = aendern(rezepteRef.current);
    uebernehmeRezepte(neu);
    nichtGesichert.current = !speichere("rezepte", neu);
    if (nichtGesichert.current) {
      zeigeToast("Der Speicher auf diesem Gerät ist voll – die letzte Änderung ist nicht dauerhaft gesichert. "
        + "Entferne ein paar Titelbilder oder exportiere ein Backup.");
      return false;
    }
    return true;
  };
  const setRezeptAnsicht = (a) => { const n = normalisiereRezeptAnsicht(a); setRezeptAnsichtState(n); sichereRezeptAnsicht(n); };
  const speichereKategorien = (neu) => { uebernehmeKategorien(neu); speichere("kategorien", neu); };
  const setEinkauf = (neu) => {
    const wert = typeof neu === "function" ? neu(einkaufRef.current) : neu;
    if (wert === einkaufRef.current) return;
    uebernehmeEinkauf(wert);
    speichere("einkauf", wert);
  };
  const speichernKey = (k) => { setApiKey(k); sichereApiKey(k); };
  const speichernOpenAiKey = (k) => { setOpenAiKey(k); sichereOpenAiKey(k); };
  const setAnbieter = (a) => { setAnbieterState(a); sichereAnbieter(a); };
  // KI_AKTIV sofort setzen, damit frageKI nie mit dem alten Stand arbeitet
  const setKiAktiv = (an) => { KI_AKTIV = an; setKiAktivState(an); sichereKiAktiv(an); };
  const setLevelAktiv = (an) => { setLevelAktivState(an); sichereLevelAktiv(an); };
  const setTheme = (t) => { setThemeState(t); sichereTheme(t); };
  const setFarbwahl = (w) => { const n = normalisiereFarbwahl(w); setFarbwahlState(n); sichereFarbwahl(n); };

  const aktualisiereRezept = (rezept) =>
    speichereRezepte(liste => liste.map(r => r.id === rezept.id ? rezept : r));
  // Nur einzelne Felder ändern, z. B. nach einer KI-Antwort, die auf sich warten ließ
  const ergaenzeRezept = (id, felder) =>
    speichereRezepte(liste => liste.map(r => r.id === id ? { ...r, ...felder } : r));

  const normalisiereForm = (f) => ({
    ...f,
    titel: f.titel.trim(),
    beschreibung: f.beschreibung.trim(),
    portionen: parseNum(f.portionen) || 1,
    backform: f.backform
      ? { typ: f.backform.typ || "", mass: String(f.backform.mass || "").trim() }
      : { typ: "", mass: "" },
    zutaten: f.zutaten
      .filter(z => z.name.trim())
      .map(z => ({ ...z, name: z.name.trim(), einheit: z.einheit.trim(), menge: parseNum(z.menge) })),
    ...schritteMitZutaten(f.schritte, f.schrittZutaten, f.zutaten.filter(z => z.name.trim()), { ohneLeere: true }),
    zeiten: normalisiereZeiten(f.zeiten),
  });

  // Mehrere importierte Rezepte auf einmal speichern (ohne Vorschau je Rezept).
  // KI-Schlagwörter gibt es hier nicht automatisch, sonst wären es viele Anfragen auf einmal.
  const speichernSammel = async (liste) => {
    const neue = liste.map(normalisiereForm);
    const mitNw = await naehrwerteErgaenzen(neue);
    const gesichert = speichereRezepte(liste => [...liste, ...neue]);
    ersetzen({ name: "liste" });
    if (!gesichert) return;
    const ohneTags = neue.filter(r => !r.zutatenTags.length && !r.kategorieTags.length).length;
    zeigeToast((neue.length === 1 ? "1 Rezept importiert." : neue.length + " Rezepte importiert.")
      + (ohneTags && kiAktiv ? " Schlagwörter kannst du im Rezept per KI ergänzen." : "") + (mitNw ? "" : OHNE_NW));
  };

  const speichernAusForm = async (form, modus, sammelSeite) => {
    const seite = viewRef.current;
    const schluessel = entwurfSchluessel(seite);
    const rezept = normalisiereForm(form);
    if (!rezept.zutaten.length) { zeigeToast("Trag mindestens eine Zutat ein."); return; }
    if (!rezept.schritte.length) { zeigeToast("Trag mindestens einen Zubereitungsschritt ein."); return; }
    let hinweis = "Rezept gespeichert.";
    if (modus !== "bearbeiten") {
      if (rezept.zutatenTags.length || rezept.kategorieTags.length) {
        // Schlagwörter kamen schon mit dem Import – nicht per KI überschreiben
      } else if (!kiAktiv) {
        // KI ausgeschaltet: ohne Hinweis speichern
      } else if (online && hatKiKey) {
        setBusy("Schlagwörter werden generiert …");
        try {
          const t = await generiereTags(rezept);
          rezept.zutatenTags = t.zutatenTags;
          rezept.kategorieTags = t.kategorieTags;
        } catch (e) {
          hinweis = "Gespeichert – Tags konnten nicht generiert werden. Generiere sie im Rezept neu.";
        }
        setBusy(null);
      } else {
        hinweis = online
          ? "Gespeichert. Für KI-Tags fehlt der API-Key (Einstellungen)."
          : "Offline gespeichert. Schlagwörter kannst du online per KI ergänzen.";
      }
      if (!await naehrwerteErgaenzen([rezept])) hinweis += OHNE_NW;
    } else if (rezept.naehrwerte && (rezept.naehrwerte.quelle === "datenbank" || rezept.naehrwerte.ergaenzt)) {
      // Aus den Zutaten berechnet: bei geänderten Zutaten neu rechnen, eigene Zuordnungen behalten
      const vorher = rezepte.find(r => r.id === rezept.id);
      if (!vorher || rechnungVeraltet(vorher, rezept)) {
        try { rezept.naehrwerte = rechneNeu(rezept, await holeLebensmittel(), rezept.naehrwerte.rechnung || []); }
        catch (e) { hinweis += " Die Nährwerte sind noch auf dem alten Stand."; }
      }
    }
    const gesichert = speichereRezepte(liste => liste.some(r => r.id === rezept.id)
      ? liste.map(r => r.id === rezept.id ? rezept : r) : [...liste, rezept]);
    entwuerfe.current.delete(schluessel);
    // Aus dem Sammel-Import einzeln geprüft: zurück zur Übersicht, ohne das gespeicherte Rezept
    const rest = sammelSeite && sammelSeite.gefunden ? sammelSeite.gefunden.filter(g => g.rezept.id !== rezept.id) : [];
    // Während der KI-Anfrage schon zurückgewischt: dann nicht noch woanders hinspringen
    if (viewRef.current === seite) {
      if (rest.length) zurueckZu({ ...sammelSeite, gefunden: rest });
      else if (modus === "bearbeiten") zurueckZu({ name: "detail", id: rezept.id });
      else zumErsten(() => ersetzen({ name: "detail", id: rezept.id }));
    }
    if (gesichert) zeigeToast(hinweis);
  };

  const tagsNeuGenerieren = async (rezept) => {
    setBusy("Schlagwörter werden generiert …");
    try {
      const t = await generiereTags(rezept);
      ergaenzeRezept(rezept.id, { zutatenTags: t.zutatenTags, kategorieTags: t.kategorieTags });
      zeigeToast("Schlagwörter aktualisiert.");
    } catch (e) {
      zeigeToast("Tags konnten nicht generiert werden: " + (e.message || "unbekannter Fehler"));
    }
    setBusy(null);
  };

  const naehrwerteBerechnen = async (rezept) => {
    setBusy("Nährwerte werden berechnet …");
    try {
      const nw = await berechneNaehrwerte(rezept);
      ergaenzeRezept(rezept.id, { naehrwerte: nw });
      zeigeToast("Nährwerte aktualisiert.");
    } catch (e) {
      zeigeToast("Nährwerte konnten nicht berechnet werden: " + (e.message || "unbekannter Fehler"));
    }
    setBusy(null);
  };

  // Zutat im Rechenweg von Hand zuordnen oder wiegen
  const rechnungAendern = async (rezept, id, felder) => {
    if (!Object.keys(felder).length) return;
    try {
      const db = await holeLebensmittel();
      const bisher = rezept.naehrwerte.rechnung.map(z => (z.id === id ? { ...z, ...felder } : z));
      ergaenzeRezept(rezept.id, { naehrwerte: rechneNeu(rezept, db, bisher) });
    } catch (e) { zeigeToast("Die Lebensmittel konnten nicht geladen werden. Prüfe deine Verbindung."); }
  };

  // Schon früher importiertes Rezept: Lücken auf Wunsch füllen
  const fehlendeNaehrwerte = async (rezept) => {
    const neu = { ...rezept };
    if (!await naehrwerteErgaenzen([neu])) { zeigeToast("Die Lebensmittel konnten nicht geladen werden. Prüfe deine Verbindung."); return; }
    if (!neu.naehrwerte.ergaenzt) { zeigeToast("Aus den Zutaten ließ sich nichts ergänzen."); return; }
    ergaenzeRezept(rezept.id, { naehrwerte: neu.naehrwerte });
    zeigeToast("Fehlende Nährwerte ergänzt.");
  };

  const geteiltesHinzufuegen = async (geteilt) => {
    const rezept = { ...geteilt };
    await naehrwerteErgaenzen([rezept]);
    if (!speichereRezepte(liste => [...liste, rezept])) return;
    ersetzen({ name: "detail", id: rezept.id });
    zeigeToast("Rezept hinzugefügt.");
  };

  const teilenRezept = async (rezept) => {
    const m = await teileInhalt({
      titel: rezept.titel,
      text: rezeptAlsText(rezept),
      dateiName: (rezept.titel.replace(/[^\wäöüÄÖÜß-]+/g, "-").toLowerCase() || "rezept") + ".rezept.json",
      daten: { app: "rezeptkiste", typ: "rezept", version: SCHEMA_VERSION, rezept },
    });
    if (m) zeigeToast(m);
  };

  const listeUmbenennen = (liste, name) => setEinkauf(prev => listeAktualisieren(prev, liste.id, l => ({ ...l, name })));
  const listeLoeschen = (liste) => {
    if (liste.statistik) statistikAufheben(liste.statistik.zeilen);
    setEinkauf(prev => ({ ...austragenMerken(prev, liste), listen: prev.listen.filter(l => l.id !== liste.id) }));
    zeigeToast("Liste „" + liste.name + "“ gelöscht.");
  };
  const backupExport = async () => {
    const m = await teileInhalt({
      titel: "Rezeptkiste-Backup",
      text: "Rezeptkiste-Backup vom " + new Date().toLocaleDateString("de-DE"),
      dateiName: "rezeptkiste-backup.json",
      daten: { app: "rezeptkiste", typ: "backup", version: SCHEMA_VERSION, rezepte, kategorien, einkauf, aktivitaet: { eintraege: aktivitaet.akt.eintraege } },
    });
    if (m) zeigeToast(m);
  };

  const backupImport = async (file) => {
    if (!file) return;
    try {
      const j = JSON.parse(await file.text());
      const backup = leseBackup(j);
      if (!backup) throw new Error("kein Rezeptkiste-Backup erkannt");
      const neu = backupZusammenfuehren({ rezepte: rezepteRef.current, kategorien, einkauf: einkaufRef.current }, backup);
      const gesichert = speichereRezepte(() => neu.rezepte);
      if (neu.kategorien !== kategorien) speichereKategorien(neu.kategorien);
      setEinkauf(neu.einkauf);
      aktivitaet.aendern(a => ausBackup(a, backup.aktivitaet));
      if (gesichert) zeigeToast(neu.anzahl + " Rezepte übernommen (mit vorhandenen zusammengeführt).");
    } catch (e) {
      zeigeToast("Backup-Import fehlgeschlagen: " + (e.message || "ungültige Datei"));
    }
  };

  const loeschen = (rezept) => {
    rezeptSync.geloescht(rezept.id);
    speichereRezepte(liste => liste.filter(r => r.id !== rezept.id));
    entwuerfe.current.delete("bearbeiten:" + rezept.id);
    zurueck({ name: "liste" });
    zeigeToast("Rezept gelöscht.");
  };

  const aktuelles = view.id ? rezepte.find(r => r.id === view.id) : null;
  const imEinkauf = view.name === "einkauf" || view.name === "einkaufListe";
  const syncUrl = kontoServer();
  const rezeptSync = useRezeptSync({
    sitzung: geladen ? sitzung : "", server: syncUrl, rezepte, kategorien,
    // Während bearbeitet wird, ruht der Abgleich: so merkt das Speichern, wenn es woanders eine neuere Fassung gibt
    pausiert: ["neu", "bearbeiten", "importVorschau"].includes(view.name) || !!busy,
    lesen: () => ({ rezepte: rezepteRef.current, kategorien: kategorienRef.current }),
    schreiben: ({ rezepte: r, kategorien: k }) => {
      if (k) speichereKategorien(k);
      if (r) return speichereRezepte(() => r);
      return !nichtGesichert.current;
    },
    sitzungUngueltig: () => { setSitzung(""); zeigeToast("Du wurdest abgemeldet. Deine Änderungen bleiben auf diesem Gerät."); },
    melde: zeigeToast,
  });
  const listenOnline = geladen ? sitzung : "";
  const einkaufSync = useEinkaufSync({
    einkauf, ekRef: einkaufRef, setEinkauf, syncUrl, sitzung: listenOnline, mitKonto: rezeptSync.aktiv,
    offen: view.name === "einkaufListe" ? view.listeId : view.name === "einkauf" ? "alle" : null,
    sitzungUngueltig: () => {
      setSitzung("");
      zeigeToast("Du wurdest abgemeldet. Der Abgleich deiner Listen ist pausiert, deine Änderungen bleiben gespeichert.");
    },
  });
  const listenJetzt = useListenKonto({
    einkauf, ekRef: einkaufRef, setEinkauf, server: syncUrl, sitzung: listenOnline, aktiv: rezeptSync.aktiv,
    pruefeAbmeldung: einkaufSync.pruefeAbmeldung, anderesKonto: rezeptSync.anderesKonto,
  });
  // Steht die Liste im Konto? Eine gerade erst angelegte wird vorher noch gemeldet.
  einkaufSync.imKonto = async (id) => {
    const finde = () => einkaufRef.current.listen.find(l => l.id === id);
    if (!rezeptSync.aktiv) { const l = finde(); return !!(l && l.sync && !l.sync.neu); }
    if (anzulegen(einkaufRef.current).some(l => l.id === id)) await listenJetzt();
    const l = finde();
    if (!l || !l.sync || l.sync.neu) throw new Error("Bitte gleich noch einmal versuchen");
    return true;
  };
  // Eigene Zählung ans Konto geben, damit sie auch ein verlorenes Gerät übersteht. Fehler: nächstes Mal.
  useEffect(() => {
    if (!geladen || !sitzung) return;
    const zeilen = geraeteZeilen(einkauf);
    if (!zeilen.length || ladeGeraeteStatistik().gesendet === streuwert(JSON.stringify(zeilen))) return;
    meineStatistik(syncUrl, einkauf, setEinkauf).catch(einkaufSync.pruefeAbmeldung);
  }, [geladen, sitzung, view.name]);
  const aktivitaet = useAktivitaet({
    geladen, rezepte, einkauf, setEinkauf, sitzung, mitKonto: rezeptSync.aktiv, server: syncUrl, online,
    seite: view.name, pruefeAbmeldung: einkaufSync.pruefeAbmeldung,
  });
  const heuteGekocht = (rezept) => {
    const f = aktivitaet.gekocht(rezept);
    if (!f) return;
    const punkte = f.kategorien.reduce((s, k) => s + k.plus, 0);
    zeigeToast(levelAktiv ? ["+" + punkte + " Punkte", aufstiegText(f)].filter(Boolean).join(" · ") : "Als gekocht gezählt.");
  };
  // Letzter Schritt im Kochmodus. Mit Level folgt die Seite mit den Punkten, sonst schließt er sich.
  const zuEndeGekocht = (rezept) => {
    const f = aktivitaet.gekocht(rezept);
    return levelAktiv ? f : null;
  };
  // Ein Gerät ohne Rezepte und Listen braucht keine Rückfrage
  useEffect(() => {
    if (geladen && sitzung && !rezeptSync.entschieden && !rezepte.length && !einkauf.listen.length) rezeptSync.einschalten();
  }, [geladen, sitzung, rezeptSync.entschieden, rezepte.length, einkauf.listen.length]);
  const zumAnmelden = () => gehe({ name: "konto", modus: "anmelden" });
  // Nach dem Anmelden: einer gemerkten Einladung zu einer gemeinsamen Liste beitreten
  const legtKontoAn = view.name === "konto" && view.modus === "anlegen"; // erst das Konto fertig anlegen
  useEffect(() => {
    if (!sitzung || legtKontoAn) return;
    let offen = "";
    try { offen = localStorage.getItem(BEITRITT_OFFEN) || ""; localStorage.removeItem(BEITRITT_OFFEN); } catch (e) {}
    if (offen) gehe({ name: "einkauf", beitretenCode: offen });
  }, [sitzung, legtKontoAn]);
  const offNachschlagen = useOffKategorien(einkauf, imEinkauf, online);
  const offeneListe = view.name === "einkaufListe" ? (einkauf.listen || []).find(l => l.id === view.listeId) : null;

  useTimerBetrieb();
  const timerPush = useTimerPush({ sitzung, server: syncUrl, melde: zeigeToast });
  const zumTimer = (t, wechseln) => {
    if (rezepte.some(r => r.id === t.rezeptId)) wechseln({ name: "kochen", id: t.rezeptId, schritt: t.schritt });
    else zeigeToast("Dieses Rezept gibt es nicht mehr.");
  };
  const [sprung, setSprung] = useState(null);
  useTimerZiel(geladen, (z) => {
    setHinzuAuf(false);
    setTeilenAuf(false);
    if (view.name === "kochen" && view.id === z.rezeptId) setSprung(z); // Portionen bleiben eingestellt
    else { setSprung(null); zumTimer(z, view.name === "kochen" ? ersetzen : gehe); }
  });
  const offenAnzahl = offeneArtikel(einkauf);
  const navKnopf = (name, aktiv, label, icon, extra = {}) => (
    <button key={name} className={"navbtn" + (aktiv ? " on" : "") + (extra.cls ? " " + extra.cls : "")}
      aria-current={aktiv ? "page" : undefined} aria-label={extra.aria} title={extra.aria}
      onClick={() => gehe({ name })}>
      <Icon name={icon} />
      {label}
      {extra.zahl > 0 && <span className="zahl" aria-label={extra.zahl + " offen"}>{extra.zahl}</span>}
    </button>
  );
  const nav = () => (
    <nav className="tabs" aria-label="Hauptnavigation">
      {navKnopf("start", view.name === "start" || view.name === "level", "Start", "haus")}
      {navKnopf("liste", view.name === "liste" || view.name === "detail", "Rezepte", "buch")}
      {navKnopf("einkauf", imEinkauf, "Einkauf", "korb", { zahl: offenAnzahl })}
      {navKnopf("einstellungen", view.name === "einstellungen" || view.name === "konto", <><span className="kurz">Mehr</span><span className="seite">Einstellungen</span></>, "zahnrad", { cls: "nurIcon", aria: "Einstellungen" })}
    </nav>
  );

  // Unterseiten bekommen oben links einen Zurück-Knopf
  const ersatzSeite = view.name === "konto" ? { name: "einstellungen" } : view.name === "level" ? { name: "start" } : { name: "liste" };
  const zeigtZurueck = ["detail", "neu", "bearbeiten", "importVorschau", "sammelImport", "konto", "geteilt", "level"].includes(view.name);
  const zurueckName = { start: "Start", liste: "Rezepte", detail: "Rezept", einkauf: "Einkauf", einkaufListe: "Einkauf",
    einstellungen: "Einstellungen", konto: "Konto" }[(davor || ersatzSeite).name] || "Zurück";
  const zurueckKnopf = (cls) => (
    <button type="button" className={"zurueck " + cls} onClick={() => zurueck(ersatzSeite)}><Icon name="zurueck" />{zurueckName}</button>
  );

  // Entwurf des offenen Formulars
  const formEigenschaften = () => {
    const schluessel = entwurfSchluessel(view);
    return {
      key: String(view.name) + (view.id || (view.rezept && view.rezept.id) || "") + ":" + formStand,
      entwurf: entwuerfe.current.get(schluessel),
      merkeEntwurf: (r) => entwuerfe.current.set(schluessel, r),
      entwurfVerwerfen: () => { entwuerfe.current.delete(schluessel); setFormStand(n => n + 1); },
    };
  };
  const formAbbrechen = (ersatz) => () => { entwuerfe.current.delete(entwurfSchluessel(view)); zurueck(ersatz); };
  const importFertig = (rezept) => gehe({ name: "importVorschau", rezept });
  const linkOeffnen = (link) => gehe({ name: "geteilt", link });
  const importSammel = ({ gefunden, fehlgeschlagen }) => gehe({ name: "sammelImport", gefunden, fehlgeschlagen });

  return (
    <div className="app">
      <style>{CSS}</style>
      <header className="hdr">
        <div className="wrap">
          {zeigtZurueck && zurueckKnopf("kopf")}
          <button type="button" className={"brand" + (zeigtZurueck ? " verdeckt" : "")} onClick={() => gehe({ name: "start" })} aria-label="Rezeptkiste, zur Startseite">
            <span aria-hidden="true">🥕</span>Rezeptkiste
          </button>
          <button type="button" className="plusknopf" aria-label="Rezept hinzufügen" title="Rezept hinzufügen" aria-haspopup="dialog"
            onClick={() => setHinzuAuf(true)}><Icon name="plus" /><span>Rezept hinzufügen</span></button>
          {nav()}
        </div>
      </header>
      {view.name !== "kochen" && <TimerLeiste zumSchritt={(t) => zumTimer(t, gehe)} />}
      <div className="scrollflaeche">
      {!online && (
        <div className="offline">
          Offline-Modus: Rezepte & Einkaufsliste funktionieren.{kiAktiv ? " KI-Funktionen sind nur online verfügbar." : ""}
        </div>
      )}

      <main className="wrap">
        {zeigtZurueck && zurueckKnopf("seite")}
        {!geladen ? (
          <div className="leer"><div className="spinner" /><p>Rezepte werden geladen …</p></div>
        ) : view.name === "start" ? (
          <><AbgleichFrage sync={rezeptSync} anzahl={rezepte.length} listen={einkauf.listen.length} />
          <StartView kiAktiv={kiAktiv} rezepte={rezepte} start={start} setStart={setStart} einkauf={einkauf} zuletzt={zuletzt}
            oeffnen={(id) => gehe({ name: "detail", id })}
            zurListe={() => gehe({ name: "liste" })}
            neu={() => gehe({ name: "neu" })}
            importieren={() => setHinzuAuf(true)}
            zumEinkauf={(listeId) => gehe(listeId ? { name: "einkaufListe", listeId } : { name: "einkauf" })}
            level={levelAktiv ? aktivitaet.level : null} zumLevel={() => gehe({ name: "level" })} /></>
        ) : view.name === "level" ? (
          <LevelView level={aktivitaet.level} akt={aktivitaet.akt} rezepte={rezepte} />
        ) : view.name === "liste" ? (
          <><AbgleichFrage sync={rezeptSync} anzahl={rezepte.length} listen={einkauf.listen.length} />
          <ListeView filter={rezeptFilter} setFilter={setRezeptFilter} kiAktiv={kiAktiv} rezepte={rezepte} ansicht={rezeptAnsicht} setAnsicht={setRezeptAnsicht}
            oeffnen={(id) => gehe({ name: "detail", id })}
            neu={() => gehe({ name: "neu" })}
            importieren={() => setHinzuAuf(true)} /></>
        ) : view.name === "neu" ? (
          <FormView {...formEigenschaften()} start={leeresRezept()} modus="neu" kategorien={kategorien}
            aufKategorien={speichereKategorien}
            speichern={(f) => speichernAusForm(f, "neu")}
            entwurfVerwerfen={() => zumErsten(() => {
              entwuerfe.current.delete("neu"); ersetzen({ name: "neu" }); setFormStand(n => n + 1);
            })}
            assistent={{
              gefuehrt, schritt: view.schritt,
              weiter: (schritt) => gehe({ name: "neu", schritt }),
              zurueck: () => zurueck({ name: "neu" }),
              umschalten: () => { sichereGefuehrt(!gefuehrt); setGefuehrt(!gefuehrt); scrolleZu(0); },
            }}
            abbrechen={() => zumErsten(formAbbrechen({ name: "liste" }))} />
        ) : view.name === "bearbeiten" && aktuelles ? (
          <FormView {...formEigenschaften()}
            start={{ ...aktuelles, zutaten: aktuelles.zutaten.map(z => ({ ...z, menge: z.menge !== null && z.menge !== undefined ? fmtMenge(z.menge) : "" })) }}
            modus="bearbeiten" kategorien={kategorien}
            aufKategorien={speichereKategorien}
            speichern={(f) => speichernAusForm(f, "bearbeiten")}
            abbrechen={formAbbrechen({ name: "detail", id: aktuelles.id })} />
        ) : view.name === "importVorschau" && view.rezept ? (
          <FormView {...formEigenschaften()} start={view.rezept} modus="import" kategorien={kategorien}
            aufKategorien={speichereKategorien}
            speichern={(f) => speichernAusForm(f, "import", view.zurueck)}
            abbrechen={formAbbrechen(view.zurueck || { name: "liste" })} />
        ) : view.name === "detail" && aktuelles ? (
          <DetailView kiAktiv={kiAktiv} key={aktuelles.id} rezept={aktuelles} online={online}
            bewerten={(w) => aktualisiereRezept({ ...aktuelles, bewertung: w })}
            bearbeiten={() => gehe({ name: "bearbeiten", id: aktuelles.id })}
            loeschen={() => loeschen(aktuelles)}
            kochen={() => gehe({ name: "kochen", id: aktuelles.id })}
            zurEinkaufsliste={() => gehe({ name: "einkauf", vorauswahl: aktuelles.id })}
            tagsAendern={aktualisiereRezept}
            tagsNeu={() => tagsNeuGenerieren(aktuelles)}
            naehrwerteErgaenzen={() => fehlendeNaehrwerte(aktuelles)}
            rechnungAendern={(id, felder) => rechnungAendern(aktuelles, id, felder)}
            naehrwerteBerechnen={() => naehrwerteBerechnen(aktuelles)}
            teilen={() => setTeilenAuf(true)}
            gekochtBox={<GekochtBox rezept={aktuelles} rezepte={rezepte} akt={aktivitaet.akt}
              gekocht={() => heuteGekocht(aktuelles)} nichtGekocht={() => aktivitaet.nichtGekocht(aktuelles)} />} />
        ) : view.name === "einkauf" ? (
          <EinkaufView key={view.vorauswahl || view.beitretenCode || "einkauf"} rezepte={rezepte}
            einkauf={einkauf} setEinkauf={setEinkauf} umbenennen={listeUmbenennen} loeschen={listeLoeschen}
            sync={einkaufSync} vorauswahl={view.vorauswahl}
            oeffnen={(listeId) => gehe({ name: "einkaufListe", listeId })}
            melde={zeigeToast} syncUrl={syncUrl} startCode={view.beitretenCode} zumAnmelden={zumAnmelden} />
        ) : view.name === "einkaufListe" && offeneListe ? (
          <EinkaufListeView key={offeneListe.id} rezepte={rezepte} liste={offeneListe} sync={einkaufSync} nachschlagen={offNachschlagen}
            zurueck={() => zurueckZu({ name: "einkauf" })}
            umbenennen={listeUmbenennen} loeschen={(l) => { listeLoeschen(l); zurueckZu({ name: "einkauf" }); }}
            setEinkauf={setEinkauf}
            melde={zeigeToast} syncUrl={syncUrl} zumAnmelden={zumAnmelden} />
        ) : view.name === "geteilt" ? (
          <GeteiltesRezeptView key={view.link.token} link={view.link} server={view.link.server || STANDARD_KONTO_SERVER} rezepte={rezepte}
            hinzufuegen={geteiltesHinzufuegen} oeffnen={(id) => ersetzen({ name: "detail", id })} melde={zeigeToast} />
        ) : view.name === "sammelImport" ? (
          <SammelImportView gefunden={view.gefunden} fehlgeschlagen={view.fehlgeschlagen} rezepte={rezepte}
            speichern={speichernSammel}
            einzeln={(rezept) => gehe({ name: "importVorschau", rezept, zurueck: view })}
            abbrechen={() => zurueck({ name: "liste" })} />
        ) : view.name === "einstellungen" ? (
          <EinstellungenView timerPush={timerPush} kiAktiv={kiAktiv} setKiAktiv={setKiAktiv} apiKey={apiKey} speichernKey={speichernKey} openAiKey={openAiKey} speichernOpenAiKey={speichernOpenAiKey} anbieter={anbieter} setAnbieter={setAnbieter} online={online} backupExport={backupExport} backupImport={backupImport}
            theme={theme} setTheme={setTheme} farbwahl={farbwahl} setFarbwahl={setFarbwahl} sitzung={sitzung} levelAktiv={levelAktiv} setLevelAktiv={setLevelAktiv}
            zumKonto={(modus) => gehe({ name: "konto", modus })} />
        ) : view.name === "konto" ? (
          <KontoView key={view.modus} modus={view.modus} einladung={view.einladung} ruecksetzen={view.ruecksetzen} sitzung={sitzung} setSitzung={setSitzung}
            abgemeldet={() => { setSitzung(""); zeigeToast("Du wurdest abgemeldet. Deine Daten auf diesem Gerät sind noch da."); ersetzen({ name: "konto", modus: "anmelden" }); }}
            syncUrl={syncUrl} online={online} melde={zeigeToast} rezeptSync={rezeptSync} kontoLoesen={() => { aktivitaet.aendern(vomKontoLoesen); setEinkauf(listenLoesen); }} anzahlRezepte={rezepte.length}
            setModus={(modus) => modus === "mitglieder" ? gehe({ name: "konto", modus })
              : view.modus === "mitglieder" ? zurueckZu({ name: "konto", modus }) : ersetzen({ name: "konto", modus })}
            zurueck={() => zurueckZu({ name: "einstellungen" })} />
        ) : (
          <div className="leer"><p>Dieses Rezept gibt es nicht mehr.</p>
            <button className="btn primaer" onClick={() => gehe({ name: "liste" })}>Zur Übersicht</button></div>
        )}
      </main>
      </div>

      {view.name === "kochen" && aktuelles && (
        <KochModus key={aktuelles.id + ":" + (view.schritt || 0)} rezept={aktuelles} startSchritt={view.schritt}
          push={timerPush} sprung={sprung && sprung.rezeptId === aktuelles.id ? sprung : null} zuTimer={(t) => zumTimer(t, ersetzen)} fertig={() => zuEndeGekocht(aktuelles)} schliessen={() => zurueckZu({ name: "detail", id: aktuelles.id })} />
      )}

      {teilenAuf && view.name === "detail" && aktuelles && (
        <RezeptTeilenSheet rezept={aktuelles} sitzung={sitzung} server={syncUrl} melde={zeigeToast}
          alsDatei={() => teilenRezept(aktuelles)} zumAnmelden={zumAnmelden} schliessen={() => setTeilenAuf(false)} />
      )}

      {hinzuAuf && (
        <HinzufuegenBlatt kiAktiv={kiAktiv} linkOeffnen={linkOeffnen} schliessen={() => setHinzuAuf(false)}
          neu={() => { setHinzuAuf(false); gehe({ name: "neu" }); }}
          fertig={(rezept) => { setHinzuAuf(false); importFertig(rezept); }}
          sammel={(x) => { setHinzuAuf(false); importSammel(x); }}
          fehler={zeigeToast} />
      )}

      {busy && (
        <div className="busy"><div className="box"><div className="spinner" />{busy}</div></div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
