/**
 * Zerlegt eine Notiz in Aufzählungspunkte (Audit QN-07). Reine Funktionen, damit
 * die Aufteilung ohne Editor, Hook und Schreibpfad testbar bleibt.
 */

/**
 * Punkte aus `<li>`-Elementen; ohne solche aus Zeilen, die mit `-`, `•` oder `*`
 * beginnen; sonst aus mehrzeiligen Absätzen mit mehr als fünf Zeichen.
 * Leere Punkte werden verworfen, die Reihenfolge bleibt erhalten.
 */
export function extractBulletItems(content: string): string[] {
  const items: string[] = [];
  const listItemRegex = /<li[^>]*>(.*?)<\/li>/gi;
  let match: RegExpExecArray | null;
  while ((match = listItemRegex.exec(content)) !== null) {
    const text = match[1].replace(/<[^>]*>/g, "").trim();
    if (text) items.push(text);
  }
  if (items.length > 0) return items;
  const plainText = content.replace(/<[^>]*>/g, "");
  const dashBulletRegex = /^[-•*]\s+(.+)$/gm;
  while ((match = dashBulletRegex.exec(plainText)) !== null) {
    if (match[1].trim()) items.push(match[1].trim());
  }
  if (items.length > 0) return items;
  const lines = plainText.split(/\n+/).map(line => line.trim()).filter(line => line.length > 5);
  return lines.length > 1 ? lines : [];
}

type GraphemeSegmenter = { segment: (input: string) => Iterable<{ segment: string }> };

/**
 * Zerlegt in Graphem-Cluster, damit ein Titel nicht mitten in einem Emoji oder
 * zwischen Buchstabe und kombinierendem Akzent endet. Ohne `Intl.Segmenter`
 * bleibt die Zerlegung pro Code-Punkt (keine halben Surrogatpaare).
 */
function graphemes(value: string): string[] {
  const Segmenter = (Intl as unknown as {
    Segmenter?: new (locales?: string, options?: { granularity: "grapheme" }) => GraphemeSegmenter;
  }).Segmenter;
  try {
    if (Segmenter) {
      return [...new Segmenter("de", { granularity: "grapheme" }).segment(value)].map(part => part.segment);
    }
  } catch { /* Ältere Umgebung: unten pro Code-Punkt */ }
  return [...value];
}

/**
 * Titel einer Punktnotiz: höchstens `max` Graphem-Cluster, `...` nur bei
 * tatsächlicher Kürzung. `substring` würde Emoji und Akzente zerschneiden.
 */
export function splitNoteTitle(content: string, max = 30): string {
  const characters = graphemes(content);
  if (characters.length <= max) return content;
  return `${characters.slice(0, max).join("").trimEnd()}...`;
}
