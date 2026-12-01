/**
 * Ergebnis einer Benutzeraktion, die als Fortschritt begonnen hat.
 *
 * Eine Aktion zeigt genau eine Meldung: Sie wird im selben Hinweis zum Erfolg
 * oder – wenn Teile nicht übernommen wurden – zu einer Warnung, die diese Teile
 * benennt. So entstehen weder ein stehenbleibendes „Bitte warten“ noch mehrere
 * aufeinanderfolgende Toasts für denselben Vorgang.
 */
export interface ActionOutcome {
  severity: "success" | "warning";
  title: string;
  description: string;
}

export interface ActionOutcomeInput {
  /** Titel bei vollständigem Erfolg. */
  successTitle: string;
  /** Titel, wenn Teile nicht übernommen wurden. */
  warningTitle: string;
  /** Nicht übernommene Teile, z. B. „Kalendereintrag“. */
  gaps?: readonly string[];
  /** Zusätzliche Erfolgsangaben, z. B. „3 Folgetermine angelegt.“. */
  details?: string;
  /** Beschreibung, wenn weder Lücken noch Zusatzangaben vorliegen. */
  fallbackDescription?: string;
}

const normalizePart = (value: string | undefined): string => (value ?? "").replace(/\s+/g, " ").trim();

export const resolveActionOutcome = (input: ActionOutcomeInput): ActionOutcome => {
  const gaps = (input.gaps ?? []).map(normalizePart).filter(Boolean);
  const details = normalizePart(input.details);
  const gapText = gaps.length > 0
    ? `Nicht übernommen: ${gaps.join(", ")}. Bitte prüfen.`
    : "";
  const description = [details, gapText].filter(Boolean).join(" ");

  return gaps.length > 0
    ? { severity: "warning", title: input.warningTitle, description }
    : {
        severity: "success",
        title: input.successTitle,
        description: description || normalizePart(input.fallbackDescription),
      };
};
