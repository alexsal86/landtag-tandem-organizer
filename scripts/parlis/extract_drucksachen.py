#!/usr/bin/env python3
"""Parlis-Drucksachen (WP18) holen, Text extrahieren, Metadaten und Unterzeichner ableiten.

Beispiel:
    python scripts/parlis/extract_drucksachen.py \
        --ids V-246384,V-246399 --out /tmp/parlis.csv --sql /tmp/parlis.sql
    python scripts/parlis/extract_drucksachen.py --limit 20

Benötigt pypdf (pip install pypdf). Eingabe sind die Zeilen der Import-Migration
(--input-sql), damit der Lauf ohne Datenbankzugriff reproduzierbar ist. Ausgabe ist eine CSV (eine Zeile je Dokument)
und optional ein SQL-Skript mit UPDATEs auf public.parlis_proceedings.

Rotation: Drucksachen enthalten quer gedruckte Tabellen (Seite steht hochkant, der
Text ist um 90 Grad gedreht). Solche Seiten werden erkannt und in rotated_pages /
rotated_page_numbers ausgewiesen. Für die reine Textextraktion ist eine Seitendrehung
nicht nötig - gemessen liefert pypdf mit und ohne Drehung denselben Text. Tabellenzellen
dürfen auf gedrehten Seiten aber nicht aus Zeichenkoordinaten rekonstruiert werden (die
Zellen kommen dann als Zeichensalat zurück); dafür ist ein gerenderter Seitenausschnitt
vorgesehen, und genau dafür ist das Flag da.
"""

from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import http.cookiejar
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

from pypdf import PdfReader

REPO = Path(__file__).resolve().parents[2]
DEFAULT_INPUT_SQL = REPO / "supabase/legacy/migrations/20261127141000_import_parlis_wp18.sql"
DEFAULT_ROSTER = REPO / "docs/election-analysis/sources/district-history-workbook.json"

DATE_RE = re.compile(r"^(\d{1,2})\.(\d{1,2})\.(\d{4})$")
ITEM_RE = re.compile(r"^(\d{1,2})\.\s")
SECTION_RE = re.compile(r"^[IVX]{1,4}\.(?:\s|$)")
HEAD_RE = re.compile(
    r"^(?:Kleine Anfrage|Große Anfrage|Mündliche Anfrage|Antrag|Begründung|Antwort|Stellungnahme)$"
)
ANCHOR_RE = re.compile(
    r"^(?:Ich frage die Landesregierung:|Der Landtag wolle beschließen,"
    r"|Die Landesregierung wird (?:gebeten|ersucht),)"
)
FURNITURE_RE = [
    re.compile(p)
    for p in (
        r"^Landtag von Baden-Württemberg( Drucksache \d+ / \d+)?$",
        r"^Drucksache \d+ / \d+$",
        r"^\d{1,2}\. Wahlperiode$",
        r"^\d{1,3}$",
        r"^Drucksachen und Plenarprotokolle sind im Internet$",
        r"^abrufbar unter: www\.landtag-bw\.de/Dokumente$",
        r"^Der Landtag druckt auf Recyclingpapier, ausgezeich-$",
        r"^net mit dem Umweltzeichen „Der Blaue Engel“\.$",
    )
]
PARTIES = r"AfD|CDU|SPD|GRÜNE|Bündnis 90/Die Grünen|FDP|fraktionslos|parteilos"
NAME_PARTY_RE = re.compile(rf"^(.+?)\s({PARTIES})$")
NAME_ITEM_RE = re.compile(
    r"^(?:(?:Dr\.|Prof\.)\s+)?(?:von\s+|van\s+|de\s+|zu\s+|Freiherr\s+von\s+)?"
    r"[A-ZÄÖÜ][\wäöüß.\-']*(?:\s+[A-ZÄÖÜ][\wäöüß\-']+)*$"
)
MINISTER_RE = re.compile(
    r"^(?:Dr\. )?([A-ZÄÖÜ][\wäöüß\-.]+)\s+"
    r"(Minister(?:in)?|Staatssekretär(?:in)?|Präsident(?:in)?)\b(.*)$"
)
MONTHS = "Januar Februar März April Mai Juni Juli August September Oktober November Dezember".split()


# --------------------------------------------------------------------------- Eingabe


def parse_input_rows(path: Path) -> list[dict]:
    """Liest die VALUES-Tupel der Import-Migration (SQL-Stringliterale inkl. '')."""
    sql = path.read_text(encoding="utf-8")
    body = sql[sql.index("VALUES") + len("VALUES") :]
    columns = [
        "legislature", "vorgangs_id", "dokumentnummer_intern", "drucksache",
        "vorgangstyp", "datum", "urheber", "ressort", "titel", "deskriptoren",
        "pdf_url", "dokument_url", "vorgang_text", "id",
    ]
    rows, current, value, i, n = [], [], None, 0, len(body)
    while i < n:
        ch = body[i]
        if ch == "'":
            i += 1
            buf = []
            while i < n:
                if body[i] == "'" and i + 1 < n and body[i + 1] == "'":
                    buf.append("'")
                    i += 2
                    continue
                if body[i] == "'":
                    break
                buf.append(body[i])
                i += 1
            value = "".join(buf)
            i += 1
            continue
        if ch == ",":
            if value is not None:
                current.append(value)
                value = None
            i += 1
            continue
        if ch == ")":
            if value is not None:
                current.append(value)
                value = None
            rows.append(current)
            current = []
            i += 1
            continue
        if ch in "( \n\r\t;":
            i += 1
            continue
        if ch.isdigit():
            j = i
            while j < n and body[j].isdigit():
                j += 1
            value = int(body[i:j])
            i = j
            continue
        i += 1
    return [dict(zip(columns, r)) for r in rows if len(r) == len(columns)]


def load_roster(path: Path, period: int = 18) -> list[dict]:
    """Abgeordnete der laufenden Wahlperiode aus dem Mitglieder-Workbook."""
    if path.suffix == ".csv":
        with path.open(encoding="utf-8") as fh:
            return [
                {"name": r["name"], "partei": r.get("partei", "")}
                for r in csv.DictReader(fh, delimiter=";")
            ]
    sheets = json.loads(path.read_text(encoding="utf-8"))["sheets"]
    roster = []
    for row in sheets.get("Abgeordnete 1952–2026", []):
        if isinstance(row, list) and len(row) > 8 and str(row[3]) == str(period):
            name, party = (row[7] or "").strip(), (row[8] or "").strip()
            if name:
                roster.append({"name": name, "partei": party})
    return roster


# --------------------------------------------------------------------------- Abruf


class Downloader:
    """Holt PDFs von landtag-bw.de. Die Seite schützt Downloads mit einer
    Proof-of-Work-Schranke (Enodia): einmal lösen, Cookie für den Rest des Laufs
    verwenden, danach mit Pause weiterladen."""

    def __init__(self, cache: Path, delay: float = 1.0):
        self.cache = cache
        self.delay = delay
        self.cookies = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(self.cookies)
        )
        self.headers = {
            "User-Agent": (
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ),
            "Accept": "application/pdf,text/html;q=0.9,*/*;q=0.8",
            "Accept-Language": "de-DE,de;q=0.9",
        }
        self.cache.mkdir(parents=True, exist_ok=True)

    def _fetch(self, url: str) -> bytes:
        request = urllib.request.Request(url, headers=self.headers)
        try:
            return self.opener.open(request, timeout=120).read()
        except urllib.error.HTTPError as error:
            return error.read()

    @staticmethod
    def _envelope(html: str) -> str:
        match = re.search(r'window\.chl\s*=\s*"([^"]+)"', html)
        if not match:
            raise RuntimeError("Bot-Schranke ohne lösbare Aufgabe")
        return match.group(1)

    def _verify(self, envelope: str) -> tuple[int, str]:
        challenge = json.loads(base64.b64decode(envelope.split(".")[0]))["content"]["challenge"]
        solution = 0
        while hashlib.sha256(f"{challenge}{solution}".encode()).hexdigest()[:4] != "0000":
            solution += 1
        request = urllib.request.Request(
            "https://www.landtag-bw.de/.enodia/verify",
            data=f"{solution}-{envelope}".encode(),
            headers=self.headers,
            method="POST",
        )
        try:
            response = self.opener.open(request, timeout=60)
            return response.status, response.read().decode().strip()
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode("utf-8", "replace").strip()

    def _solve(self, html: str) -> None:
        """Löst die Schranke und setzt das Cookie.

        Antwortet der Verifikations-Endpunkt mit 400, ist der Rumpf keine
        Schlüssel, sondern die nächste Aufgabe - dann wird diese gelöst. Erst
        ein 200-Rumpf ist das Cookie.
        """
        envelope = self._envelope(html)
        for _ in range(4):
            status, body = self._verify(envelope)
            if status == 200 and body:
                self.cookies.set_cookie(
                    http.cookiejar.Cookie(
                        0, "enodia", body, None, False, ".landtag-bw.de", False, False,
                        "/", True, False, None, False, None, None, {},
                    )
                )
                return
            if status == 400 and "." in body:
                envelope = body
                continue
            time.sleep(5)
        raise RuntimeError("Bot-Schranke nach mehreren Versuchen nicht gelöst")

    def get(self, url: str, key: str) -> bytes:
        cached = self.cache / f"{key}.pdf"
        if cached.exists():
            return cached.read_bytes()
        for attempt in range(8):
            body = self._fetch(url)
            if body[:4] == b"%PDF":
                cached.write_bytes(body)
                time.sleep(self.delay)
                return body
            html = body.decode("utf-8", "replace")
            if "enodia" not in html.lower():
                # Manche Drucksachen sind nicht als PDF abrufbar. Das ist kein
                # Rate-Limit: sofort melden, damit der Lauf weiterläuft.
                detail = " ".join(html.split())[:120]
                raise RuntimeError(f"kein PDF ({len(body)} Byte): {detail}")
            try:
                self._solve(html)
            except RuntimeError:
                # Rate-Limit: abwarten statt den Lauf zu verlieren.
                time.sleep(20 * (attempt + 1))
            else:
                time.sleep(2)
        raise RuntimeError(f"Download fehlgeschlagen: {url}")


# --------------------------------------------------------------------------- Rotation


def rotated_text_share(page) -> float:
    """Anteil der Textoperationen, die um 90/270 Grad gedreht gesetzt werden.

    Ausgewertet wird die Textmatrix (Tm): bei gedrehtem Text sind b und c
    ungleich null. Das erkennt quer gedruckte Tabellenseiten, ohne die Seite
    vorher rendern zu müssen.
    """
    total = rotated = 0
    try:
        for operands, operation in page.get_contents().operations:
            if operation != b"Tm" or len(operands) < 6:
                continue
            a, b, c, d = (float(x) for x in operands[:4])
            total += 1
            # b/c ungleich null = um 90/270 Grad gesetzter Text
            if abs(b) > 0.01 or abs(c) > 0.01:
                rotated += 1
    except Exception:  # beschädigte Streams dürfen den Lauf nicht abbrechen
        return 0.0
    return rotated / total if total else 0.0


# --------------------------------------------------------------------------- Aufbereitung


def iso(day: str, month: str, year: str) -> str:
    return f"{year}-{int(month):02d}-{int(day):02d}"


def join_hyphen(previous: str, following: str) -> str:
    """Trennstrich am Zeilenende entfernen, echte Bindestriche behalten."""
    return previous + ("-" if following[:1].isupper() else "") + following


def normalized(text: str) -> str:
    return re.sub(r"[\s\-–]+", "", text).lower()


def is_item(line: str) -> bool:
    match = ITEM_RE.match(line)
    return bool(match) and int(match.group(1)) <= 20


# Zahlen, Platzhalter ('-', '–', '.', '...') und Drucksachennummern gelten als
# Zellwerte; ohne die Platzhalter reissen Zeilen wie 'Kolleg 15 . .' die Tabelle auf.
NUMBER_CELL_RE = re.compile(r"^(?:[-–.]+|\d[\d.,]*%?|\d{4}/\d+)$")
YEAR_CELL_RE = re.compile(r"^(?:\d{4}|\d{1,2}\.\d{1,2}\.\d{4})$")
TABLE_MARKER_RE = re.compile(r"^<<TABELLE (\d+)>>$")


def split_cells(line: str) -> list[str]:
    """Zerlegt eine Tabellenzeile in Zellen.

    Die PDFs setzen Tabellen als Textzeilen; Spalten sind im extrahierten Text
    nur noch an den Leerzeichen erkennbar. Gibt es 2+ Leerzeichen, sind das die
    Spaltengrenzen. Sonst trennt der Beginn der Zahlenspalten die Beschriftung
    von den Werten: 'Beschäftigte insgesamt1) A-U 139.311 143.353' ->
    ['Beschäftigte insgesamt1) A-U', '139.311', '143.353'].
    """
    # '30,7 %' ist ein Wert, kein Wert plus Spalte.
    line = re.sub(r"(?<=\d)\s+%", "%", line)
    wide = [part.strip() for part in re.split(r"\s{2,}", line) if part.strip()]
    if len(wide) >= 3:
        cells = wide
    else:
        tokens = line.split()
        if len(tokens) < 3:
            return [line.strip()]
        start = len(tokens)
        for index in range(len(tokens) - 1, -1, -1):
            if NUMBER_CELL_RE.match(tokens[index]):
                start = index
            else:
                break
        if len(tokens) - start < 3:
            return [line.strip()]
        label = " ".join(tokens[:start]).strip()
        cells = ([label] if label else [""]) + tokens[start:]
    # In der ersten Zelle kann eine Zahl haengen, die eine eigene Spalte ist:
    # 'Rems-Murr-Kreis 11.493' -> ['Rems-Murr-Kreis', '11.493', ...].
    if len(cells) >= 3 and cells[0]:
        tokens = cells[0].split()
        start = len(tokens)
        while start > 0 and NUMBER_CELL_RE.match(tokens[start - 1]):
            start -= 1
        if 0 < start < len(tokens) and len(tokens) - start <= 6:
            cells = [" ".join(tokens[:start])] + tokens[start:] + cells[1:]
    # Zeichenabstaende im PDF reissen Zahlen auseinander ('12 .7 3 1').
    return [re.sub(r"(?<=[\d.,])\s+(?=[\d.,])", "", cell) for cell in cells]


# Spaltenüberschriften beginnen mit diesen Begriffen; daran wird eine Kopfzeile
# in ihre Zellen zerlegt.
HEADER_WORD_RE = re.compile(
    r"\b(?:Schulart|Schulform|Gebietseinheit|Region|Kreis|Stadtkreis|Landkreis|Jahr|Stichtag"
    r"|Stand|Gesamtzahl|Gesamt|Anzahl|Prozentzahl|Prozentanteil|Anteil|davon|darunter"
    r"|aktuelle Dauer|Dauer|Maßnahme|Bereich|Merkmal|Merkmale|Insgesamt)\b"
)


# Abschnittsüberschrift, die im PDF vor den Spaltentiteln steht ('5.1 Regierungs-
# bezirk Freiburg', 'Anlage 5').
HEADER_SECTION_RE = re.compile(r"^(?:\d+(?:\.\d+)+\.?\s|Anlage\s+\d+|Übersicht\s+\d+)")


def split_header(line: str, columns: int) -> tuple[list[str] | None, str]:
    """Zerlegt eine Kopfzeile in ihre Spaltentitel.

    Im PDF stehen die Titel nebeneinander in einer Zeile, getrennt nur durch
    Leerzeichen ('Schulart Gesamtzahl der Schulen Anzahl vakanter …'). Die
    Zellgrenzen ergeben sich aus den Begriffen, mit denen Spaltentitel beginnen;
    passt die Zahl der Teile nicht zur Spaltenzahl der Tabelle, bleibt die Zeile
    Text.
    """
    if not line or len(line) > 700 or re.search(r"[.!?]$", line) or columns < 2:
        return None, ""
    # Endet der Text auf einem Wert, ist die erste Datenzeile mit hineingeraten.
    if re.search(r"\d\s*$", line):
        return None, ""
    starts = [match.start() for match in HEADER_WORD_RE.finditer(line) if match.start() > 0]
    if not starts:
        return None, ""
    parts, last = [], 0
    for start in starts:
        parts.append(line[last:start].strip())
        last = start
    parts.append(line[last:].strip())
    parts = [part for part in parts if part]
    # Ohne Leerzeichen zusammengeklebte Titel ('AbgängeRegionale Einheit') sind
    # ein Zeichen dafür, dass die Spaltenreihenfolge nicht stimmt.
    if any(re.search(r"[a-zäöüß][A-ZÄÖÜ]", part) for part in parts):
        return None, ""
    heading = ""
    if len(parts) == columns + 1 and HEADER_SECTION_RE.match(parts[0]):
        heading, parts = parts[0], parts[1:]
    if len(parts) != columns or any(len(part.split()) > 14 for part in parts):
        return None, ""
    return parts, heading


def is_tabular(line: str) -> bool:
    return len(split_cells(line)) >= 3


def is_header(line: str) -> bool:
    """Kopfzeile einer Tabelle: nur Jahre, z. B. '2015 2016 … 2025'.

    Reine Zahlenzeilen sind keine Kopfzeilen: '2008 8333 3,8 4,3' ist eine
    Datenzeile ohne Beschriftung.
    """
    tokens = line.split()
    return len(tokens) >= 3 and all(YEAR_CELL_RE.match(token) for token in tokens)


def is_group_label(line: str) -> bool:
    """Beschriftungszeile innerhalb einer Tabelle.

    Sie kann selbst mehrzeilig sein: '- davon Straftaten gegen das' / 'Leben'
    gehören zur selben Tabellenzeile. Erkannt wird sie daran, dass sie keine
    Zellen hat, kurz ist und keinen Satz beendet.
    """
    if len(split_cells(line)) != 1:
        return False
    words = line.split()
    return 1 <= len(words) <= 10 and not re.search(r"[.;:!?]$", line)


# Auf um 90 Grad gedrehten Seiten ist die Lesereihenfolge von pypdf nicht
# verlässlich; dort wird eine Kopfzeile nur übernommen, wenn sie mit einer
# eindeutigen Beschriftungsspalte beginnt.
HEADER_LABEL_RE = re.compile(
    r"^(?:Schulart|Schulform|Jahr|Stichtag|Gebietseinheit|Region|Kreis|Landkreis"
    r"|Stadtkreis|Stand|Maßnahme|Bereich|Merkmal|Merkmale|Einheit|Gebiet)$",
    re.IGNORECASE,
)


def is_year_header(row: list[str]) -> bool:
    """Kopfzeile mit Jahres- oder Stichtagsspalten ('', '2015', '2016', …)."""
    rest = row[1:]
    if len(rest) < 2:
        return False
    years = sum(1 for cell in rest if YEAR_CELL_RE.match(cell))
    return years >= max(2, len(rest) - 1)


def collect_tables(
    lines: list[tuple[int, str]], rotated_pages: list[int] | None = None
) -> tuple[list[str], list[dict]]:
    """Ersetzt zusammenhaengende Tabellenzeilen durch einen Marker.

    Eine Tabelle ist ein Lauf von mindestens zwei Tabellenzeilen auf derselben
    Seite, die Zahlen in mehreren Spalten fuehren. Die Kopfzeile mit den Jahren
    und Zwischenlabels wie 'Baden-Württemberg' gehoeren dazu, sonst waeren die
    Zahlenspalten ohne Bedeutung. Der Marker bleibt als eigene Zeile im Text,
    damit die Reihenfolge erhalten bleibt.
    """
    stream: list[str] = []
    tables: list[dict] = []
    index = 0
    while index < len(lines):
        page, line = lines[index]
        header: str | None = None
        if (
            is_header(line)
            and index + 1 < len(lines)
            and lines[index + 1][0] == page
            and is_tabular(lines[index + 1][1])
        ):
            header = line
            start = index + 1
        elif is_tabular(line):
            start = index
        else:
            stream.append(line)
            index += 1
            continue
        end = start
        rows: list[list[str]] = []
        pending: list[str] = []
        while end < len(lines) and lines[end][0] == page:
            current = lines[end][1]
            if is_tabular(current):
                cells = split_cells(current)
                if pending:
                    # Umbrochene Beschriftung gehoert zur naechsten Zahlenzeile.
                    label = " ".join(pending)
                    cells = ([f"{label} {cells[0]}".strip()] + cells[1:]) if cells[0] else ([label] + cells[1:])
                    pending = []
                rows.append(cells)
                end += 1
                continue
            if is_group_label(current):
                pending.append(current)
                end += 1
                continue
            break
        numeric_rows = sum(
            1 for row in rows if sum(1 for cell in row if NUMBER_CELL_RE.match(cell)) >= 2
        )
        # Eine Tabelle hat Beschriftungen in der ersten Spalte. Reine Zahlen-
        # kolonnen sind Achsenbeschriftungen aus Grafiken und bleiben Text.
        # Bricht das PDF die letzte Zelle um, beginnt die nächste Zeile mit dem
        # Wert davor: 'Grundschulen 464 33 7,1% 29 87,9%' / '16 Grund- und
        # Hauptschulen / …'. Der Wert gehört zur vorigen Zeile.
        columns = max(len(row) for row in rows)
        for position in range(1, len(rows)):
            match = re.match(r"^(\d[\d.,]*)\s+([A-ZÄÖÜ].*)$", rows[position][0] or "")
            if match and columns > 2 and len(rows[position - 1]) == columns - 1:
                rows[position - 1] = rows[position - 1] + [match.group(1)]
                rows[position][0] = match.group(2)
        # Tabellen ohne Beschriftungsspalte ('2020 50 3,57') haben eine leere
        # erste Zelle; die fällt weg, damit Kopfzeile und Datenzeilen passen.
        if rows and all(row and row[0] == "" for row in rows):
            rows = [row[1:] for row in rows]
        # Jahres- und Stichtagstabellen (Anlage 1) haben keine Beschriftungs-
        # spalte; ihr Bezug ist das Jahr.
        labeled_rows = sum(
            1
            for row in rows
            if (row[0] or (row[1] if len(row) > 1 else ""))
            and (
                not NUMBER_CELL_RE.match(row[0] or row[1])
                or YEAR_CELL_RE.match(row[0] or row[1])
            )
        )
        if numeric_rows >= 2 and labeled_rows >= 2 and len(rows) >= 3:
            columns = max(len(row) for row in rows)
            header_cells: list[str] | None = None
            # Kopfzeile über der Tabelle: mehrere Zeilen ohne Zellen, die sich
            # genau in die Spaltenzahl zerlegen lassen. pypdf setzt bei senkrecht
            # zentrierten Titeln erst die ganze erste Spalte, dann die zweite –
            # die Titelblöcke stehen also hintereinander, nicht nebeneinander.
            for span in range(1, 21):
                if index - span < 0:
                    break
                tail = [lines[index - back][1] for back in range(span, 0, -1)]
                if any(lines[index - back][0] != page for back in range(1, span + 1)):
                    break
                if any(len(split_cells(item)) != 1 for item in tail):
                    break
                header_cells, heading = split_header(" ".join(tail), columns)
                # Nur übernehmen, wenn die Zeilen wirklich noch im Text stehen;
                # sonst bliebe die Kopfzeile doppelt erhalten.
                if header_cells and page in (rotated_pages or []):
                    if not HEADER_LABEL_RE.match(header_cells[0]):
                        header_cells = None
                if header_cells and stream[-span:] == tail:
                    del stream[-span:]
                    if heading:
                        stream.append(heading)
                    break
                header_cells = None
            if header_cells:
                rows.insert(0, header_cells)
                if header:
                    # Zeile, die als Kopfzeile galt, ist eine Datenzeile.
                    cells = split_cells(header)
                    rows.insert(1, cells[1:] if cells and cells[0] == "" else cells)
            elif header:
                rows.insert(0, split_cells(header))
            tables.append({
                "page": page,
                "rows": rows,
                "header": bool(header_cells) or bool(header) or is_year_header(rows[0]),
            })
            stream.append(f"<<TABELLE {len(tables)}>>")
            # Beschriftungen ohne folgende Zahlenzeile bleiben Text.
            stream.extend(pending)
            index = end
            continue
        for position in range(index, end):
            stream.append(lines[position][1])
        index = end
    return stream, tables


def read_blocks(pdf: bytes) -> tuple[list[str], dict, int, list[int], list[dict]]:
    reader = PdfReader(io.BytesIO(pdf))
    meta: dict = {}
    raw: list[tuple[int, str]] = []
    rotated_pages: list[int] = []
    for number, page in enumerate(reader.pages, start=1):
        if rotated_text_share(page) >= 0.3:
            rotated_pages.append(number)
        for line in (page.extract_text() or "").replace("\r", "").split("\n"):
            line = line.strip()
            if not line:
                continue
            match = re.match(
                r"^Eingegangen: (\d{1,2})\.(\d{1,2})\.(\d{4}) / "
                r"Ausgegeben: (\d{1,2})\.(\d{1,2})\.(\d{4})$",
                line,
            )
            if match:
                meta["eingegangen"] = iso(*match.group(1, 2, 3))
                meta["ausgegeben"] = iso(*match.group(4, 5, 6))
                continue
            raw.append((number, line))
    kept: list[tuple[int, str]] = []
    for page, line in raw:
        if any(pattern.match(line) for pattern in FURNITURE_RE):
            continue
        match = DATE_RE.match(line)
        if match and meta.get("eingegangen") == iso(*match.group(1, 2, 3)):
            continue  # Fußzeilendatum = Eingangsdatum
        kept.append((page, line))
    kept_lines, tables = collect_tables(kept, rotated_pages)
    blocks: list[str] = []
    modes: list[str] = []
    for line in kept_lines:
        heading = bool(
            HEAD_RE.match(line) or DATE_RE.match(line) or ANCHOR_RE.match(line)
            or MINISTER_RE.match(line) or TABLE_MARKER_RE.match(line)
        )
        if not blocks or heading or is_item(line) or SECTION_RE.match(line):
            blocks.append(line)
            modes.append("heading" if heading else "item")
            continue
        if modes[-1] == "heading":
            blocks.append(line)
            modes.append("item")
            continue
        previous = blocks[-1]
        if previous.endswith(("-", "–")):
            blocks[-1] = join_hyphen(previous[:-1].rstrip(), line)
        elif previous.endswith((".", "!", "?", ":", ";")):
            blocks.append(line)
            modes.append("item")
        else:
            blocks[-1] = previous + " " + line
    cleaned = [
        block if TABLE_MARKER_RE.match(block) else re.sub(r"[ \t]{2,}", " ", block).strip()
        for block in blocks
    ]
    return [block for block in cleaned if block], meta, len(reader.pages), rotated_pages, tables


def parse_name_list(block: str) -> tuple[list[str], str] | None:
    """'A, Dr. B, von C AfD' -> (['A','Dr. B','von C'], 'AfD')."""
    body, party = block, ""
    match = NAME_PARTY_RE.match(block)
    if match:
        body, party = match.group(1), match.group(2)
    parts = [part.strip(" ,") for part in body.split(",") if part.strip(" ,")]
    if not parts or len(parts) > 40:
        return None
    for part in parts:
        if len(part.split()) > 5 or not NAME_ITEM_RE.match(part):
            return None
        if re.search(r"\b(und|der|die|das|für|mit)\s*$", part):
            return None
    return parts, party


def take_signature(lines: list[str]) -> tuple[list[str], dict]:
    signature = {
        "names": [], "party": "", "whole_faction": False, "raw": "",
    }
    while lines and DATE_RE.match(lines[-1].strip()):
        lines.pop()
    if lines and re.fullmatch(r"und (die )?Fraktion", lines[-1].strip()):
        signature["whole_faction"] = True
        lines.pop()
    elif lines and re.search(r"\s+und\s+(?:die\s+)?Fraktion$", lines[-1].strip()):
        signature["whole_faction"] = True
        lines[-1] = re.sub(r"\s+und\s+(?:die\s+)?Fraktion$", "", lines[-1].strip())
    if lines:
        parsed = parse_name_list(lines[-1].strip())
        if parsed:
            signature["names"], signature["party"] = parsed
            signature["raw"] = lines[-1].strip()
            lines.pop()
    return lines, signature


def take_answer_signature(lines: list[str]) -> tuple[list[str], dict]:
    """Zieht Name und Amtsbezeichnung der antwortenden Person ab (z. B. 'Hagel
    Minister des Inneren, für Digitalisierung und Europa')."""
    while lines and DATE_RE.match(lines[-1].strip()):
        lines.pop()
    if lines:
        match = MINISTER_RE.match(lines[-1].strip())
        if match:
            lines.pop()
            return lines, {"name": match.group(1), "role": (match.group(2) + match.group(3)).strip(" ,")}
    return lines, {}


def resolve_signer(name: str, party: str, roster: list[dict]) -> tuple[str, str]:
    """Löst einen Nachnamen gegen die Abgeordneten der Wahlperiode auf.

    Es wird nur gegen Amtsinhaber verglichen. Bleiben mehrere Kandidaten übrig,
    bleibt der Rohname stehen - eine falsche Zuordnung ist schlimmer als keine.
    """
    base = re.sub(r"^(?:Dr\.|Prof\.)\s+", "", name).strip()
    tokens = [token.lower() for token in base.split()]
    candidates = [
        entry for entry in roster
        if entry["name"].lower().split()[-len(tokens):] == tokens
    ]
    if party:
        candidates = [c for c in candidates if c["partei"] == party] or candidates
    unique = {entry["name"] for entry in candidates}
    if len(unique) == 1:
        return candidates[0]["name"], "sicher"
    return name, ("mehrdeutig" if unique else "unbekannt")


def renumber_tables(sections: list[str], tables: list[dict]) -> tuple[list[str], list[dict]]:
    """Nummeriert die Tabellen nach ihrer Reihenfolge im ausgelieferten Text.

    Tabellen vor dem Dokumentenanfang (Titelseite) fallen aus dem Text heraus;
    ohne Neunummerierung zeigten die Marker dann auf die falsche Tabelle.
    """
    order: list[int] = []
    for section in sections:
        for match in re.finditer(r"<<TABELLE (\d+)>>", section):
            number = int(match.group(1))
            if number not in order and 0 < number <= len(tables):
                order.append(number)
    if order == list(range(1, len(order) + 1)) and len(order) == len(tables):
        return sections, tables
    mapping = {old: position + 1 for position, old in enumerate(order)}
    kept = [tables[old - 1] for old in order]
    rewritten = [
        re.sub(
            r"<<TABELLE (\d+)>>",
            lambda match: f"<<TABELLE {mapping[int(match.group(1))]}>>"
            if int(match.group(1)) in mapping
            else "",
            section,
        ).replace("\n\n", "\n")
        for section in sections
    ]
    return [section.strip() for section in rewritten], kept


def parse_document(pdf: bytes, row: dict, roster: list[dict]) -> dict:
    blocks, meta, pages, rotated_pages, tables = read_blocks(pdf)
    start = next((i for i, block in enumerate(blocks) if ANCHOR_RE.match(block)), 0)
    body = blocks[start:]
    begin = next((i for i, block in enumerate(body) if block == "Begründung"), None)
    answer_heading = "Stellungnahme" if row["vorgangstyp"] == "Antrag" else "Antwort"
    occurrences = [i for i, block in enumerate(body) if block == answer_heading]
    # Eine "Antwort"-Überschrift vor der Begründung gehört zur Titelseite; die
    # inhaltliche Antwort steht immer nach der Begründung.
    after_reasoning = [i for i in occurrences if begin is None or i > begin]
    answer_start = after_reasoning[0] if after_reasoning else (occurrences[0] if occurrences else None)
    question_end = (
        begin if begin is not None
        else answer_start if answer_start is not None
        else len(body)
    )
    question, signature = take_signature(body[:question_end].copy())
    reasoning = body[begin + 1 : answer_start] if (begin is not None and answer_start is not None) else []
    answer, answer_signature = take_answer_signature(
        body[answer_start + 1 :] if answer_start is not None else []
    )
    repeated = {normalized(block) for block in question}
    answer = [block for block in answer if normalized(block) not in repeated]

    main_name = row["urheber"].split("(")[0].strip()
    main_surname = re.sub(r"^(?:Dr\.|Prof\.)\s+", "", main_name).split()[-1] if main_name else ""
    party_hint = signature["party"]
    if not party_hint:
        match = re.match(r"Fraktion der (\w+)", row["urheber"])
        party_hint = match.group(1) if match else ""

    signers, statuses = [], []
    for name in signature["names"]:
        full_name, status = resolve_signer(name, party_hint, roster)
        statuses.append(status)
        if name.split()[-1].lower() == main_surname.lower():
            continue  # Haupteinbringer steht bereits in urheber
        signers.append(full_name)

    full_text = "\n".join(blocks)
    sections, tables = renumber_tables(
        ["\n".join(question).strip(), "\n".join(reasoning).strip(), "\n".join(answer).strip()],
        tables,
    )
    result = {
        **row,
        **meta,
        "wahlperiode": row["legislature"],
        "drucksache_nr": (re.search(r"(\d+/\d+)", row["drucksache"]) or [None, ""])[1],
        "pdf_seiten": pages,
        "pdf_bytes": len(pdf),
        "rotated_pages": ";".join(str(page) for page in rotated_pages),
        "tables": tables,
        "signers": "; ".join(signers),
        "signer_count": len(signers),
        "signer_party": signature["party"] or party_hint,
        "signers_raw": signature["raw"],
        "faction_co_signed": signature["whole_faction"],
        "signer_resolution": ", ".join(sorted(set(statuses))) if statuses else "",
        "answer_signatory": answer_signature.get("name", ""),
        "answer_signatory_role": answer_signature.get("role", ""),
        "question_count": 0,
        "question_text": sections[0],
        "reasoning_text": sections[1],
        "answer_text": sections[2],
    }

    match = re.search(
        r"Mit Schreiben vom (\d{1,2})\. (\w+) (\d{4}) Nr\. ([\w.\-/]+)", full_text
    )
    if match:
        result["answer_letter_date"] = iso(
            match.group(1), MONTHS.index(match.group(2)) + 1, match.group(3)
        )
        result["answer_file_reference"] = match.group(4)
    match = re.search(
        r"im Einvernehmen mit dem (.+?) die (?:Kleine|Große) Anfrage", full_text, re.S
    )
    if match:
        result["answer_co_ministries"] = "; ".join(
            part.strip(" ,.")
            for part in re.split(r",\s*dem\s+|\s+und\s+dem\s+", match.group(1))
        )
    result["answer_references"] = "; ".join(
        dict.fromkeys(re.findall(r"auf die Drucksache (\d+/\d+)", full_text))
    )
    grouped = re.search(
        r"(?:Die )?Ziffer(?:n)? ([\d][\d,\s]*(?:bis\s+\d+|und\s+\d+)?) "
        r"(?:wird|werden) aufgrund des Sachzusammenhangs gemeinsam",
        full_text,
    )
    result["answer_mode"] = (
        f"gebündelt: {re.sub(r'\s+', ' ', grouped.group(1)).strip()}"
        if grouped
        else ("gebündelt" if "Stellung genommen" in full_text else "einzeln")
    )

    count, expected = 0, 1
    for block in question:
        if SECTION_RE.match(block):
            expected = 1
            continue
        match = ITEM_RE.match(block)
        if match and int(match.group(1)) == expected:
            count += 1
            expected += 1
    result["question_count"] = count

    try:
        result["processing_days"] = (
            date.fromisoformat(result["ausgegeben"])
            - date.fromisoformat(result["eingegangen"])
        ).days
    except (KeyError, ValueError):
        result["processing_days"] = ""
    return result


# --------------------------------------------------------------------------- Ausgabe

CSV_COLUMNS = [
    "vorgangs_id", "drucksache", "drucksache_nr", "vorgangstyp", "wahlperiode",
    "datum", "eingegangen", "ausgegeben", "processing_days", "urheber",
    "signers", "signer_count", "signer_party", "signers_raw", "faction_co_signed",
    "signer_resolution", "ressort", "answer_signatory", "answer_signatory_role",
    "answer_letter_date", "answer_file_reference", "answer_co_ministries",
    "answer_references", "answer_mode", "question_count", "titel", "deskriptoren",
    "pdf_seiten", "pdf_bytes", "rotated_pages", "question_text", "reasoning_text",
    "answer_text", "pdf_url",
]


def sql_literal(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def details_payload(row: dict) -> dict:
    """JSON, das die App beim Öffnen eines Vorgangs nachlädt.

    Der Volltext bleibt bewusst außerhalb der Datenbank: 730 Dokumente mit
    zusammen mehreren Megabyte Text gehören nicht in Zeilen, die bei jeder
    Listenabfrage mitgelesen werden.
    """
    return {
        "schemaVersion": 1,
        "vorgangsId": row["vorgangs_id"],
        "drucksache": row["drucksache_nr"],
        "vorgangstyp": row["vorgangstyp"],
        "titel": row["titel"],
        "eingegangen": row.get("eingegangen", ""),
        "ausgegeben": row.get("ausgegeben", ""),
        "signers": [name.strip() for name in row["signers"].split(";") if name.strip()],
        "signerParty": row["signer_party"],
        "wholeFaction": bool(row["faction_co_signed"]),
        "signersRaw": row["signers_raw"],
        "signerResolution": row["signer_resolution"],
        "answer": {
            "signatory": row.get("answer_signatory", ""),
            "role": row.get("answer_signatory_role", ""),
            "letterDate": row.get("answer_letter_date", ""),
            "fileReference": row.get("answer_file_reference", ""),
            "coMinistries": [
                part.strip()
                for part in (row.get("answer_co_ministries") or "").split(";")
                if part.strip()
            ],
            "references": [
                part.strip()
                for part in (row.get("answer_references") or "").split(";")
                if part.strip()
            ],
            "mode": row.get("answer_mode", ""),
        },
        "questionCount": row["question_count"],
        "questionText": row["question_text"],
        "reasoningText": row["reasoning_text"],
        "answerText": row["answer_text"],
        "rotatedPages": [int(page) for page in (row["rotated_pages"] or "").split(";") if page],
        "tables": row.get("tables") or [],
        "pdfUrl": row["pdf_url"],
    }


def write_details(directory: Path, row: dict) -> None:
    """Schreibt die Detaildatei eines Vorgangs sofort.

    Damit überlebt ein langer Lauf einen Abbruch: bereits ausgelesene Vorgänge
    liegen als JSON vor, der Rest wird beim nächsten Start nachgeholt.
    """
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"{row['vorgangs_id']}.json").write_text(
        json.dumps(details_payload(row), ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )


def sql_updates(rows: list[dict]) -> str:
    lines = ["-- Unterzeichner und Extraktionsmetadaten je Vorgang.", "BEGIN;"]
    for row in rows:
        lines.append(
            "UPDATE public.parlis_proceedings SET "
            f"signers = {sql_literal(row['signers'])}, "
            f"signer_count = {sql_literal(row['signer_count'])}, "
            f"signer_party = {sql_literal(row['signer_party'])}, "
            f"signers_raw = {sql_literal(row['signers_raw'])}, "
            f"faction_co_signed = {sql_literal(row['faction_co_signed'])} "
            f"WHERE legislature = {row['legislature']} "
            f"AND vorgangs_id = {sql_literal(row['vorgangs_id'])};"
        )
    lines.append("COMMIT;")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input-sql", type=Path, default=DEFAULT_INPUT_SQL)
    parser.add_argument("--roster", type=Path, default=DEFAULT_ROSTER,
                        help="Mitglieder-Workbook (JSON) oder CSV mit name;partei")
    parser.add_argument("--ids", default="", help="Kommagetrennte vorgangs_id-Liste")
    parser.add_argument("--types", default="Kleine Anfrage,Große Anfrage,Antrag")
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--sql", type=Path)
    parser.add_argument(
        "--json-dir", type=Path,
        help="Ein JSON je Vorgang ablegen (z. B. public/parlis)",
    )
    parser.add_argument("--cache", type=Path, default=REPO / ".cache/parlis-pdf")
    parser.add_argument("--delay", type=float, default=1.0, help="Pause zwischen Downloads")
    args = parser.parse_args()

    rows = parse_input_rows(args.input_sql)
    roster = load_roster(args.roster)
    if not roster:
        print("Kein Abgeordnetenregister geladen - Abbruch.", file=sys.stderr)
        return 1
    wanted_types = {value.strip() for value in args.types.split(",") if value.strip()}
    selected = [row for row in rows if row["vorgangstyp"] in wanted_types]
    if args.ids:
        ids = {value.strip() for value in args.ids.split(",") if value.strip()}
        selected = [row for row in selected if row["vorgangs_id"] in ids]
    if args.limit:
        selected = selected[: args.limit]
    if not selected:
        print("Keine Vorgänge ausgewählt.", file=sys.stderr)
        return 1

    downloader = Downloader(args.cache, delay=args.delay)
    results = []
    skipped = []
    for index, row in enumerate(selected, start=1):
        try:
            pdf = downloader.get(row["pdf_url"], row["vorgangs_id"])
        except RuntimeError as error:
            skipped.append((row["vorgangs_id"], str(error)))
            print(f"[{index}/{len(selected)}] {row['vorgangs_id']} FEHLER: {error}", flush=True)
            continue
        parsed = parse_document(pdf, row, roster)
        results.append(parsed)
        print(
            f"[{index}/{len(selected)}] {parsed['drucksache_nr']:>7} "
            f"{parsed['vorgangstyp']:<15} Unterzeichner: {parsed['signer_count']:>2} "
            f"({parsed['signer_resolution'] or '-'}) "
            f"rotierte Seiten: {parsed['rotated_pages'] or '-'}",
            flush=True,
        )
        if args.json_dir:
            write_details(args.json_dir, parsed)

    with args.out.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(
            handle, fieldnames=CSV_COLUMNS, quoting=csv.QUOTE_ALL, extrasaction="ignore"
        )
        writer.writeheader()
        writer.writerows(results)
    print(f"CSV: {args.out} ({len(results)} Dokumente)")
    if skipped:
        print(f"Nicht abrufbar ({len(skipped)}): " + ", ".join(entry[0] for entry in skipped))

    if args.sql:
        args.sql.write_text(sql_updates(results), encoding="utf-8")
        print(f"SQL: {args.sql}")

    if args.json_dir:
        print(f"JSON: {args.json_dir} ({len(results)} Dateien)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
