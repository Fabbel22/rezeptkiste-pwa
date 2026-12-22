#!/usr/bin/env python3
"""Baut naehrwerte.json aus dem Bundeslebensmittelschlüssel (BLS) 4.0.

Quelle: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 –
Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0, Lizenz CC BY 4.0.
Download: https://blsdb.de/download (ZIP mit BLS_4_0_Daten_2025_DE.xlsx)

  pip install openpyxl
  python3 scripts/naehrwerte-daten.py BLS_4_0_Daten_2025_DE.xlsx

Übernommen werden Name und acht Nährwerte je 100 g. Die geläufigen Kurznamen
(„Mehl“, „Ei“) stehen in scripts/naehrwerte-kurznamen.json.
"""
import json
import pathlib
import sys

import openpyxl

ORDNER = pathlib.Path(__file__).resolve().parent
# Reihenfolge wie NW_FELDER in src/naehrwerte.mjs
FELDER = ["ENERCC", "FAT", "FASAT", "CHO", "SUGAR", "PROT625", "FIBT", "NACL"]
SPUREN = {"TR", "LOD", "LOQ"}  # nachgewiesen, aber nicht messbar viel


def zahl(wert):
    if isinstance(wert, (int, float)):
        gerundet = round(wert, 2)
        return int(gerundet) if gerundet == int(gerundet) else gerundet
    text = str(wert or "").strip()
    if text.upper().lstrip("<") in SPUREN or text.startswith("<"):
        return 0
    try:
        return zahl(float(text.replace(",", ".")))
    except ValueError:
        return None


def main(datei):
    blatt = openpyxl.load_workbook(datei, read_only=True, data_only=True).worksheets[0]
    zeilen = blatt.iter_rows(values_only=True)
    kopf = [str(k or "") for k in next(zeilen)]
    spalten = [next(i for i, k in enumerate(kopf) if k.startswith(f + " ") and "/100g]" in k) for f in FELDER]
    lebensmittel = [[z[0], z[1].strip(), *(zahl(z[i]) for i in spalten)] for z in zeilen if z[0]]
    lebensmittel.sort(key=lambda z: z[0])
    codes = {z[0] for z in lebensmittel}
    kurznamen = json.loads((ORDNER / "naehrwerte-kurznamen.json").read_text("utf-8"))
    fehlend = sorted({c for c in kurznamen.values() if c not in codes})
    if fehlend:
        sys.exit(f"Kurznamen verweisen auf unbekannte Codes: {fehlend}")
    ohne = sum(1 for z in lebensmittel if None in z)
    ziel = ORDNER.parent / "naehrwerte.json"
    with ziel.open("w", encoding="utf-8", newline="\n") as f:
        f.write('{"quelle":"Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0. DOI 10.25826/Data20251217-134202-0. '
                'Lizenz CC BY 4.0. Auszug: acht Nährwerte je 100 g, gerundet.",\n"kurznamen":')
        f.write(json.dumps(kurznamen, ensure_ascii=False, separators=(",", ":")))
        f.write(',\n"lebensmittel":[\n')
        f.write(",\n".join(json.dumps(z, ensure_ascii=False, separators=(",", ":")) for z in lebensmittel))
        f.write("\n]}\n")
    print(f"{len(lebensmittel)} Lebensmittel, {ohne} mit Lücken, {ziel.stat().st_size // 1024} KB")


main(sys.argv[1])
