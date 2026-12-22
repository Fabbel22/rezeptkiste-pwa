/* Rang-Abzeichen: Wappen mit dem Symbol der Kategorie. Je höher der Rang, desto mehr Blätter, zuletzt eine Krone. */
import React, { useId } from "react";
import { RAENGE } from "./level.mjs";

// [hell, dunkel, Blattpaare] je Rang
const FARBEN = [
  ["#8b8782", "#4a4643", 0], ["#cf8a58", "#7c4423", 0], ["#d3dde2", "#7d8d96", 1], ["#f6cf5b", "#b57a0c", 2], ["#7fd6ca", "#1f7f78", 2],
  ["#4fd08a", "#0c6b3c", 3], ["#9cc4ff", "#3566cf", 3], ["#cf95f5", "#6f2aa8", 4], ["#ff8a76", "#a81f2b", 4], ["#ffd75e", "#a8740a", 5],
];
const SYMBOLE = {
  kochen: "M5 10h14v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM3 11h2M19 11h2M9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3",
  rezepte: "M6 4h12v16H8a2 2 0 0 1-2-2zM6 18a2 2 0 0 1 2-2h10M10 8h5",
  vielfalt: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z",
  einkauf: "M4 10h16l-1.6 8.5a1.5 1.5 0 0 1-1.5 1.2H7.1a1.5 1.5 0 0 1-1.5-1.2zM8 10l3-6M16 10l-3-6M10 13.5v3M14 13.5v3",
};

export function Emblem({ rang, kategorie, groesse = 56 }) {
  const id = useId();
  const [hell, dunkel, paare] = FARBEN[rang];
  const challenger = rang === RAENGE.length - 1;
  const blattFarbe = challenger || rang === 3 ? "#e2ab2c" : dunkel;
  const blaetter = [];
  for (let i = 0; i < paare; i++) for (const seite of [1, -1]) {
    const winkel = (118 + i * 24) * Math.PI / 180;
    const x = 50 + seite * Math.abs(Math.cos(winkel)) * 41, y = 52 + Math.sin(winkel) * 41;
    blaetter.push(<ellipse key={i + "|" + seite} cx={x} cy={y} rx="4.6" ry="9.5" fill={blattFarbe} stroke={hell} strokeWidth="1"
      transform={`rotate(${seite * (48 - i * 24)} ${x} ${y})`} />);
  }
  return (
    <svg className="emblem" viewBox="0 0 100 100" width={groesse} height={groesse} aria-hidden="true" focusable="false">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={challenger ? "#7cc4ff" : hell} /><stop offset="1" stopColor={challenger ? "#1d6fb8" : dunkel} />
      </linearGradient></defs>
      {blaetter}
      <path d="M50 17L77 28V54C77 70 65 80 50 87C35 80 23 70 23 54V28Z" fill={hell} stroke={dunkel} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M50 24L71 32.5V54C71 66 62 74 50 80C38 74 29 66 29 54V32.5Z" fill={`url(#${id})`} />
      <path d="M50 24L71 32.5V54C71 66 62 74 50 80Z" fill="#000" opacity=".1" />
      {rang >= 7 && <path d="M36 20l-3-14 9 6 8-10 8 10 9-6-3 14z" fill={hell} stroke={dunkel} strokeWidth="2" strokeLinejoin="round" />}
      {rang >= 8 && <circle cx="50" cy="13" r="2.8" fill={challenger ? "#1d6fb8" : "#fff"} />}
      <g transform="translate(34 35) scale(1.34)" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d={SYMBOLE[kategorie]} /></g>
    </svg>
  );
}
