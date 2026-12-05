/**
 * Ergebnis eines Teilschritts beim Anlegen einer Aufgabe aus einer
 * Textmarkierung. `skipped` heißt: Dieser Schritt war für den Vorgang nicht
 * vorgesehen (keine Normverknüpfung oder keine andere zuständige Person).
 */
export type LawTaskStepResult = "ok" | "failed" | "skipped";

export interface LawTaskOutcomeInput {
  /** Ergebnis der Normverknüpfung; ohne strukturierten Bezug `skipped`. */
  link: LawTaskStepResult;
  /** Ergebnis der Benachrichtigung; ohne andere zuständige Person `skipped`. */
  notification: LawTaskStepResult;
}

export interface LawTaskOutcome {
  level: "success" | "warning";
  title: string;
  description?: string;
  /**
   * Nur der Normbezug lässt sich nachholen. Solange er fehlt, bleibt der
   * Dialog offen; ein erneuter Versuch verknüpft ausschließlich die bereits
   * angelegte Aufgabe und legt keine zweite an.
   */
  keepDialogOpen: boolean;
}

const STEP_LABELS = {
  link: "Normverknüpfung",
  notification: "Benachrichtigung",
} as const;

/**
 * Fasst Aufgabenerstellung, Normverknüpfung und Benachrichtigung zu genau
 * einem Ergebnis zusammen. Die Aufgabe selbst gilt erst als angelegt, wenn der
 * Insert gelungen ist; dieser Helfer beschreibt nur die Schritte danach, damit
 * ein Teilfehler weder den Erfolg der Aufgabe noch einen Fehlschlag der
 * Aufgabenerstellung vortäuscht.
 */
export function lawTaskCreationOutcome(
  input: LawTaskOutcomeInput,
): LawTaskOutcome {
  const failed = (["link", "notification"] as const).filter(
    (step) => input[step] === "failed",
  );
  if (failed.length === 0) {
    return {
      level: "success",
      title: "Aufgabe erstellt",
      keepDialogOpen: false,
    };
  }

  const sentences = ["Die Aufgabe wurde angelegt."];
  if (input.link === "failed") {
    sentences.push("Der Normbezug konnte nicht gespeichert werden.");
  } else if (input.link === "ok") {
    sentences.push("Der Normbezug wurde gespeichert.");
  }
  if (input.notification === "failed") {
    sentences.push("Die zuständige Person wurde nicht benachrichtigt.");
  }
  if (input.link === "failed") {
    sentences.push(
      "Erneut versuchen speichert nur den Normbezug und legt keine zweite Aufgabe an.",
    );
  }

  return {
    level: "warning",
    title: `Aufgabe erstellt – ${failed
      .map((step) => STEP_LABELS[step])
      .join(" und ")} fehlgeschlagen`,
    description: sentences.join(" "),
    keepDialogOpen: input.link === "failed",
  };
}
