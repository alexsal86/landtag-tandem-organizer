import type { NoteWrite } from "./storage";

/**
 * Konfliktstrategie des Ausgangskorbs (Audit QN-12).
 *
 * Ein Textkonflikt bleibt stehen, bis der Nutzer entscheidet. Eine
 * Metadatenänderung wird einmalig auf den aktuellen Serverstand gehoben; ein
 * zweiter Konflikt ist ein wiederholbarer Fehler, keine Textentscheidung.
 */

/** Meldung, wenn ein bereits gehobener Metadatenvorgang erneut kollidiert. */
export const METADATA_CONFLICT_MESSAGE =
  "Die Eigenschaften wurden an anderer Stelle geändert. Erneut versuchen übernimmt den aktuellen Stand.";

const NOTE_CONFLICT_PATTERN = /NOTE_CONFLICT|inzwischen geändert/i;

export type WriteFailure = {
  /** Einmalig den Serverstand holen und denselben Vorgang erneut senden. */
  rebase: boolean;
  status: "error" | "conflict";
  message: string;
};

/** Klassifiziert einen fehlgeschlagenen Schreibversuch (ohne Netzfehler). */
export function classifyWriteFailure(write: NoteWrite, message: string): WriteFailure {
  const conflict = NOTE_CONFLICT_PATTERN.test(message);
  const metadataConflict = conflict && write.kind === "patch";
  return {
    rebase: conflict && write.kind === "patch" && !write.rebased,
    status: conflict && !metadataConflict ? "conflict" : "error",
    message: metadataConflict ? METADATA_CONFLICT_MESSAGE : message,
  };
}
