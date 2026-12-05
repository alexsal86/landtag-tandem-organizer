/**
 * Einstellungen des ablenkungsfreien Lesemodus im Gesetzesreader.
 *
 * Die Regeln sind rein: Sie begrenzen Schriftgröße und Zeilenabstand, ordnen
 * die Textbreite zu und liefern deutsche Bezeichnungen. Es wird nichts
 * gespeichert, keine Berechtigung geprüft und kein Inhalt verändert; der Reader
 * hält die Einstellungen nur für die laufende Ansicht.
 */

export type LawReadingTextWidth = "narrow" | "normal" | "wide";

export interface LawReadingSettings {
  /** Schriftgröße des Normtexts in Pixeln. */
  fontSize: number;
  /** Zeilenabstand als Vielfaches der Schriftgröße. */
  lineHeight: number;
  /** Maximale Textbreite des Normtexts. */
  textWidth: LawReadingTextWidth;
}

export const LAW_READING_DEFAULT_SETTINGS: LawReadingSettings = {
  fontSize: 17,
  lineHeight: 1.75,
  textWidth: "normal",
};

export const LAW_READING_FONT_SIZE_MIN = 14;
export const LAW_READING_FONT_SIZE_MAX = 24;
export const LAW_READING_FONT_SIZE_STEP = 1;

export const LAW_READING_LINE_HEIGHT_MIN = 1.4;
export const LAW_READING_LINE_HEIGHT_MAX = 2.2;
export const LAW_READING_LINE_HEIGHT_STEP = 0.05;

/**
 * Begrenzt die Schriftgröße auf den lesbaren Bereich und rundet auf ganze
 * Pixel. Ein fehlender oder unbrauchbarer Wert fällt auf die Voreinstellung
 * zurück, statt eine unlesbare Größe zu übernehmen.
 */
export function clampLawReadingFontSize(value: number): number {
  if (!Number.isFinite(value)) return LAW_READING_DEFAULT_SETTINGS.fontSize;
  const clamped = Math.min(
    Math.max(value, LAW_READING_FONT_SIZE_MIN),
    LAW_READING_FONT_SIZE_MAX,
  );
  return Math.round(clamped / LAW_READING_FONT_SIZE_STEP) * LAW_READING_FONT_SIZE_STEP;
}

/** Begrenzt den Zeilenabstand und rundet auf die nächste Stufe (0,05). */
export function clampLawReadingLineHeight(value: number): number {
  if (!Number.isFinite(value)) return LAW_READING_DEFAULT_SETTINGS.lineHeight;
  const clamped = Math.min(
    Math.max(value, LAW_READING_LINE_HEIGHT_MIN),
    LAW_READING_LINE_HEIGHT_MAX,
  );
  return Number(
    (
      Math.round(clamped / LAW_READING_LINE_HEIGHT_STEP) *
      LAW_READING_LINE_HEIGHT_STEP
    ).toFixed(2),
  );
}

export function normalizeLawReadingTextWidth(
  value: unknown,
): LawReadingTextWidth {
  return value === "narrow" || value === "normal" || value === "wide"
    ? value
    : LAW_READING_DEFAULT_SETTINGS.textWidth;
}

/**
 * Setzt beliebige Eingaben auf gültige Leseeinstellungen zusammen. Unbekannte
 * Werte werden nicht übernommen, sondern durch die Voreinstellung ersetzt.
 */
export function normalizeLawReadingSettings(
  value:
    | {
        fontSize?: unknown;
        lineHeight?: unknown;
        textWidth?: unknown;
      }
    | null
    | undefined,
): LawReadingSettings {
  return {
    fontSize: clampLawReadingFontSize(
      typeof value?.fontSize === "number"
        ? value.fontSize
        : LAW_READING_DEFAULT_SETTINGS.fontSize,
    ),
    lineHeight: clampLawReadingLineHeight(
      typeof value?.lineHeight === "number"
        ? value.lineHeight
        : LAW_READING_DEFAULT_SETTINGS.lineHeight,
    ),
    textWidth: normalizeLawReadingTextWidth(value?.textWidth),
  };
}

/** Maximale Textbreite in Zeichen; `ch` hängt an der Schriftgröße. */
export function lawReadingTextWidthCh(
  width: LawReadingTextWidth,
): number {
  if (width === "narrow") return 62;
  if (width === "wide") return 88;
  return 74;
}

export function lawReadingTextWidthLabel(
  width: LawReadingTextWidth,
): string {
  if (width === "narrow") return "Schmal";
  if (width === "wide") return "Breit";
  return "Normal";
}

export function lawReadingTextWidthOptions(): Array<{
  value: LawReadingTextWidth;
  label: string;
}> {
  return (["narrow", "normal", "wide"] as const).map((value) => ({
    value,
    label: lawReadingTextWidthLabel(value),
  }));
}
