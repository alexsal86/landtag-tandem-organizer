/**
 * Richtlinie für ungesendete Änderungen, wenn eine Sitzung **ohne** bewusste
 * Abmeldung endet.
 *
 * Bei einer bestätigten Abmeldung wird vorher begrenzt synchronisiert, und der
 * Nutzer bestätigt den verbleibenden Verlust. Bei einem abgelaufenen Token oder
 * einer widerrufenen Sitzung ist beides nicht möglich: Die Anmeldedaten, mit
 * denen ein Upload autorisiert würde, sind bereits weg. Ein Übertragungsversuch
 * scheitert deshalb zwangsläufig – er würde nur das Löschen verzögern und den
 * Eindruck erwecken, die Änderungen seien noch zu retten.
 *
 * Deshalb gilt ausdrücklich:
 *
 * - **Kein Upload nach Verlust der Anmeldedaten** (`uploadAttempts: 0`). Nur
 *   eine gültige Sitzung darf schreiben; ohne sie werden ungesendete Änderungen
 *   nicht mehr übertragen.
 * - **Sofortiges Löschen statt Aufbewahrungsfrist.** Die Fristen aus
 *   `localRetention` (Offline-Kopie 14 Tage, Entwurf 30 Tage) gelten für
 *   bestehende Sitzungen. Endet die Sitzung, ist niemand mehr berechtigt, die
 *   Kopie zu lesen; sie wird mit der Bereinigung sofort entfernt, nicht erst
 *   nach Fristablauf.
 * - **Verlust wird benannt.** Was verworfen wurde, wird gezählt und dem Nutzer
 *   nach dem Sitzungsende gemeldet – samt Grund (abgelaufen oder anderweitig
 *   beendet) und dem Hinweis auf den Matrix-Wiederherstellungsschlüssel, wenn
 *   dafür keine zweite Kopie bestätigt ist.
 *
 * Die Regeln sind rein, damit Selbsttest und Oberfläche dieselbe Zusage prüfen.
 */

import { DRAFT_MAX_AGE_MS, SNAPSHOT_MAX_AGE_MS } from "@/features/quick-notes/localRetention";

export type ForcedSignOutEndReason = "expired" | "ended-elsewhere";

/** Verbindliche Eckwerte der Richtlinie; der Selbsttest prüft sie mit. */
export const FORCED_SIGN_OUT_POLICY = {
  /** Ein Upload braucht die Sitzung, die hier endet – Versuche sind zwecklos. */
  uploadAttempts: 0,
  /** Kein Warten auf Fristen: lokale Inhalte verschwinden mit der Bereinigung. */
  purgeImmediately: true,
  /** Fristen, die nur für angemeldete Sitzungen gelten. */
  snapshotMaxAgeMs: SNAPSHOT_MAX_AGE_MS,
  draftMaxAgeMs: DRAFT_MAX_AGE_MS,
} as const;

/** Was beim Sitzungsende noch ungesendet auf dem Gerät liegt. */
export type ForcedSignOutPending = {
  /** Wartende Notiz-Schreibvorgänge im lokalen Ausgangskorb. */
  noteWrites: number;
  /** Tageszettel-Tage mit noch nicht übertragenen Änderungen. */
  daySlipDays: number;
  /** Noch nicht übertragene Tageszettel-Einstellungen. */
  daySlipSettings: boolean;
  /** Nicht abgeschickte Entwürfe (Notizen, Büro-Feedback, Wahlkreis-Editor). */
  drafts: number;
  /** Matrix-Wiederherstellungsschlüssel ohne bestätigte zweite Kopie. */
  recoveryKeyUnconfirmed: boolean;
};

/** Die tatsächlich verworfenen Bestände, gezählt für die Meldung. */
export type ForcedSignOutDiscard = {
  noteWrites: number;
  daySlipDays: number;
  daySlipSettings: boolean;
  drafts: number;
  /** Summe der verworfenen Einträge (Einstellungen zählen als einer). */
  total: number;
};

export type ForcedSignOutLoss = {
  reason: ForcedSignOutEndReason;
  discard: ForcedSignOutDiscard;
  /** Immer `false`: ohne Sitzung wird nichts mehr übertragen. */
  uploadAttempted: false;
  /** Der Matrix-Schlüssel dieses Geräts ist ohne bestätigte Kopie verloren. */
  recoveryKeyLost: boolean;
  title: string;
  description: string;
};

const count = (value: number | undefined): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
};

const reasonIntro = (reason: ForcedSignOutEndReason): string =>
  reason === "expired"
    ? "Die Sitzung ist abgelaufen und ließ sich nicht verlängern."
    : "Die Sitzung wurde beendet – widerrufen, gesperrt oder auf einem anderen Gerät abgemeldet.";

const countText = (done: ForcedSignOutDiscard): string[] => {
  const parts: string[] = [];
  if (done.noteWrites > 0) {
    parts.push(done.noteWrites === 1
      ? "eine noch nicht übertragene Notizänderung"
      : `${done.noteWrites} noch nicht übertragene Notizänderungen`);
  }
  if (done.daySlipDays > 0) {
    parts.push(done.daySlipDays === 1
      ? "ein Tageszettel mit noch nicht übertragenen Änderungen"
      : `${done.daySlipDays} Tageszettel mit noch nicht übertragenen Änderungen`);
  }
  if (done.daySlipSettings) parts.push("noch nicht übertragene Tageszettel-Einstellungen");
  if (done.drafts > 0) {
    parts.push(done.drafts === 1
      ? "ein nicht abgeschickter Entwurf"
      : `${done.drafts} nicht abgeschickte Entwürfe`);
  }
  return parts;
};

/**
 * Entscheidet, was mit den ungesendeten Änderungen geschieht, und formuliert die
 * Meldung. Es gibt keinen Upload: Die Sitzung, die ihn autorisieren würde, ist
 * bereits beendet.
 */
export function planForcedSignOutDisposition(input: {
  reason: ForcedSignOutEndReason;
  pending: ForcedSignOutPending;
}): ForcedSignOutLoss {
  const discard: ForcedSignOutDiscard = {
    noteWrites: count(input.pending.noteWrites),
    daySlipDays: count(input.pending.daySlipDays),
    daySlipSettings: input.pending.daySlipSettings === true,
    drafts: count(input.pending.drafts),
    total: 0,
  };
  discard.total = discard.noteWrites + discard.daySlipDays + discard.drafts + (discard.daySlipSettings ? 1 : 0);
  const lost = countText(discard);

  const sentences: string[] = [reasonIntro(input.reason)];
  if (lost.length > 0) {
    sentences.push(
      `Auf diesem Gerät ${lost.length === 1 ? "lag" : "lagen"} ${lost.join(", ")}. `
      + "Diese Änderungen wurden nicht übertragen: Ohne die beendete Sitzung darf das Gerät nicht mehr schreiben, "
      + "und ein Übertragungsversuch würde nur scheitern. Sie sind mit der lokalen Kopie gelöscht.",
    );
  } else {
    sentences.push("Auf diesem Gerät lagen keine ungesendeten Änderungen; die lokalen Bestände wurden trotzdem entfernt.");
  }
  sentences.push(
    "Die Fristen für die Offline-Kopie (14 Tage) und für Entwürfe (30 Tage) gelten nur für angemeldete Sitzungen; "
    + "mit dem Sitzungsende wird sofort gelöscht.",
  );

  const recoveryKeyLost = input.pending.recoveryKeyUnconfirmed === true;
  if (recoveryKeyLost) {
    sentences.push(
      "Der Matrix-Wiederherstellungsschlüssel dieses Geräts wurde mitgelöscht, und es war keine zweite Kopie bestätigt: "
      + "Verschlüsselte Nachrichten bleiben ohne eine Sicherung auf einem anderen Gerät oder als Passphrase gesperrt.",
    );
  }

  return {
    reason: input.reason,
    discard,
    uploadAttempted: false,
    recoveryKeyLost,
    title: input.reason === "expired"
      ? "Sitzung abgelaufen: ungesendete Änderungen verworfen"
      : "Sitzung beendet: ungesendete Änderungen verworfen",
    description: sentences.join(" "),
  };
}

/** Gibt es etwas zu melden, oder war der Lauf still? */
export function hasForcedSignOutLoss(loss: ForcedSignOutLoss | null | undefined): boolean {
  if (!loss) return false;
  return loss.discard.total > 0 || loss.recoveryKeyLost;
}

/** Eine Zeile für Bericht und Oberfläche. */
export function describeForcedSignOutLoss(loss: ForcedSignOutLoss): string {
  if (!hasForcedSignOutLoss(loss)) return "";
  const parts: string[] = [];
  if (loss.discard.total > 0) {
    parts.push(`${loss.discard.total} ungesendete${loss.discard.total === 1 ? "r Eintrag" : " Einträge"} verworfen`);
  }
  if (loss.recoveryKeyLost) parts.push("Matrix-Schlüssel ohne bestätigte Kopie gelöscht");
  return parts.join(", ");
}
