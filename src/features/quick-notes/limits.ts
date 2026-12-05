/**
 * Grenzen aus Stufe 1 (docs/quick-notes/scaling.md), die Oberfläche und
 * Selbsttest teilen. Die Datenbank prüft dieselben Werte in
 * `20261128340000_quick_note_retention_and_limits.sql`; hier stehen sie, damit
 * niemand erst nach dem Absenden einen Serverfehler sieht.
 */

export const QUICK_NOTE_LIMITS = {
  /** `char_length(content) <= 100000`, wie in der CHECK-Constraint. */
  content: 100_000,
  /** `char_length(title) <= 300`. */
  title: 300,
} as const;

export const QUICK_NOTE_RETENTION = {
  receiptDays: 30,
  keepVersions: 20,
  versionDays: 90,
  batch: 5000,
} as const;

/**
 * Serverseitige Quoten aus Stufe 1.6 (QN-16). Die Datenbank prüft dieselben
 * Werte in `20261205144000_quick_note_write_quotas.sql`; abweichende Zahlen
 * fallen in `limits.test.ts`, im Selbsttest und im Datenbank-Harness auf.
 *
 * Schreibvorgänge zählen je Konto und Arbeitsbereich in einem festen Fenster;
 * Wiederholungen mit vorhandener Quittung und Konflikte verbrauchen nichts.
 * Versionen und Quittungen bleiben je Notiz begrenzt, wobei nur bestätigte,
 * ältere Quittungen weichen.
 */
export const QUICK_NOTE_QUOTAS = {
  windowMinutes: 10,
  writesPerWindow: 1800,
  versionsPerNote: 300,
  receiptsPerNote: 1000,
} as const;

/** Zeichen zählen wie PostgreSQL `char_length` (Code-Punkte, nicht UTF-16-Einheiten). */
export const characterCount = (value: string) => [...value].length;

/** `null`, wenn Titel und Inhalt passen; sonst eine Meldung für die Oberfläche. */
export function noteLengthError(title: string | null | undefined, content: string): string | null {
  const titleLength = title ? characterCount(title) : 0;
  if (titleLength > QUICK_NOTE_LIMITS.title) {
    return `Der Titel ist zu lang (${titleLength} von höchstens ${QUICK_NOTE_LIMITS.title} Zeichen).`;
  }
  const contentLength = characterCount(content);
  if (contentLength > QUICK_NOTE_LIMITS.content) {
    return `Der Inhalt ist zu lang (${contentLength} von höchstens ${QUICK_NOTE_LIMITS.content} Zeichen).`;
  }
  return null;
}

/** Sichtbarer Text einer Notiz: leere HTML-Gerüste zählen nicht als Inhalt. */
const noteText = (value: string | null | undefined) =>
  (value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").trim();

/**
 * Eine Neuanlage braucht sichtbaren Titel oder Inhalt. Die Oberfläche prüft das
 * bereits vor dem Absenden; dieselbe Regel steht hier, damit kein anderer
 * Aufrufer eine leere Notiz in den Ausgangskorb legen kann. Änderungen einer
 * vorhandenen Notiz und reine Metadaten sind nicht betroffen.
 */
export function newNoteEmptyError(
  title: string | null | undefined,
  content: string | null | undefined,
): string | null {
  if (noteText(title) || noteText(content)) return null;
  return "Eine neue Notiz braucht einen Titel oder Inhalt.";
}

export type VersionCandidate = { id: string; createdAt: number };

/**
 * Versionsaufbewahrung wie in der Datenbank: gelöscht wird nur, was älter als
 * `days` ist UND hinter den neuesten `keep` Versionen liegt. Die neueste
 * Version bleibt immer, auch wenn sie älter als die Frist ist.
 */
export function planVersionRetention(
  versions: VersionCandidate[],
  options: { now: number; keep?: number; days?: number },
): { kept: string[]; dropped: string[] } {
  const keep = options.keep ?? QUICK_NOTE_RETENTION.keepVersions;
  const days = options.days ?? QUICK_NOTE_RETENTION.versionDays;
  const cutoff = options.now - days * 24 * 60 * 60 * 1000;
  const ordered = [...versions].sort((left, right) =>
    right.createdAt - left.createdAt || right.id.localeCompare(left.id));
  const kept: string[] = [];
  const dropped: string[] = [];
  ordered.forEach((version, index) => {
    const rank = index + 1;
    if (rank > keep && version.createdAt < cutoff) dropped.push(version.id);
    else kept.push(version.id);
  });
  return { kept, dropped };
}
