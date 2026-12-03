/**
 * Gliederung des Tageszettels: Unterpunkte und Reihenfolge.
 *
 * Eine Zeile ist ein Unterpunkt, wenn ihre Einrückung größer ist als die der Zeile
 * davor („Pressemitteilung“ mit drei Teilschritten). Diese Regeln sind rein und
 * arbeiten nur auf Zeilen-IDs und Einrückungen; der Editor wendet das Ergebnis an,
 * und dieselben Regeln prüft der Selbsttest.
 */

export type DaySlipOutlineLine = {
  id: string;
  /** 0 = eigene Zeile, 1..3 = Unterpunkt einer Zeile davor. */
  indent: number;
};

export type DaySlipOutlineAction = "indent" | "outdent" | "up" | "down";

/** Höchstens drei Ebenen: darüber ist eine Zeile kein Unterpunkt mehr zu lesen. */
export const MAX_DAY_SLIP_INDENT = 3;

/** Ende des Blocks einer Zeile: ihre Unterpunkte gehören dazu. */
function blockEnd(lines: DaySlipOutlineLine[], start: number): number {
  let end = start + 1;
  while (end < lines.length && lines[end].indent > lines[start].indent) end += 1;
  return end;
}

/** Einrücken bewegt die Zeile mit ihren Unterpunkten, damit die Gliederung erhalten bleibt. */
function shift(lines: DaySlipOutlineLine[], start: number, delta: number): DaySlipOutlineLine[] {
  const end = blockEnd(lines, start);
  const next = [...lines];
  for (let index = start; index < end; index += 1) {
    const indent = lines[index].indent + delta;
    if (indent < 0 || indent > MAX_DAY_SLIP_INDENT) return lines;
    next[index] = { ...lines[index], indent };
  }
  return next;
}

/**
 * Wendet eine Gliederungsaktion an. Gibt dieselbe Liste zurück, wenn die Aktion
 * nicht erlaubt ist: keine Zeile davor, keine Ebene darüber, keine Geschwisterzeile
 * oder keine Einrückung mehr.
 */
export function applyOutlineAction(
  lines: DaySlipOutlineLine[],
  index: number,
  action: DaySlipOutlineAction,
): DaySlipOutlineLine[] {
  if (index < 0 || index >= lines.length) return lines;
  const line = lines[index];

  if (action === "indent") {
    const previous = lines[index - 1];
    // Ein Unterpunkt braucht eine Zeile davor auf gleicher oder höherer Ebene.
    if (line.indent >= MAX_DAY_SLIP_INDENT || !previous || previous.indent < line.indent) return lines;
    return shift(lines, index, 1);
  }

  if (action === "outdent") {
    if (line.indent <= 0) return lines;
    return shift(lines, index, -1);
  }

  if (action === "up") {
    let previousStart = index - 1;
    while (previousStart >= 0 && lines[previousStart].indent > line.indent) previousStart -= 1;
    // Ohne Geschwisterzeile davor bleibt die Zeile hinter ihrer Elternzeile.
    if (previousStart < 0 || lines[previousStart].indent !== line.indent) return lines;
    const currentEnd = blockEnd(lines, index);
    return [
      ...lines.slice(0, previousStart),
      ...lines.slice(index, currentEnd),
      ...lines.slice(previousStart, index),
      ...lines.slice(currentEnd),
    ];
  }

  const currentEnd = blockEnd(lines, index);
  if (currentEnd >= lines.length || lines[currentEnd].indent !== line.indent) return lines;
  const nextEnd = blockEnd(lines, currentEnd);
  return [
    ...lines.slice(0, index),
    ...lines.slice(currentEnd, nextEnd),
    ...lines.slice(index, currentEnd),
    ...lines.slice(nextEnd),
  ];
}
