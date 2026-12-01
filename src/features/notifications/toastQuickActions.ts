/**
 * Sofort-Aktionen in einem Toast.
 *
 * Nur Vorgänge mit eindeutigem Ausgang und einer bestehenden, rollengeprüften
 * Datenbankfunktion bekommen eine Schnellaktion. Bewusst höchstens zwei
 * Schaltflächen: Alles Weitere gehört in den Arbeitsbereich, den der Toast
 * weiterhin als Hauptaktion anbietet.
 */
import type { NotificationData } from "@/hooks/useNotifications";

/** Mehr als zwei Schaltflächen überladen den Hinweis. */
export const MAX_TOAST_QUICK_ACTIONS = 2;

export type ToastQuickActionKind = "task-complete" | "task-seen" | "protocol-acknowledge";

export interface ToastQuickActionPlan {
  kind: ToastQuickActionKind;
  label: string;
  tone: "primary" | "neutral";
  /** Bestätigung im selben Toast nach erfolgreicher Ausführung. */
  successMessage: string;
  /** Vorlesehilfe: Was die Schaltfläche bewirkt. */
  description: string;
  /** Objekt, auf das die Aktion wirkt (Aufgabe oder Gespräch). */
  targetId: string;
  /**
   * Freigegebene Prüfsumme des Protokolls. Nur damit kann die Datenbank eine
   * zwischenzeitliche Neu-Freigabe erkennen, bevor bestätigt wird.
   */
  protocolHash?: string;
  /**
   * Serverseitig bestätigt: Die Fassung war für den Empfänger einsehbar.
   * Ohne dieses Kennzeichen bleibt die Bestätigung im Gesprächsbereich.
   */
  protocolViewable?: boolean;
}

const asId = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

/**
 * Leitet die Sofort-Aktionen aus Meldungstyp und Objektbezug ab.
 *
 * - Aufgaben-Erinnerung (`task_due`): „Erledigt“ geht denselben Weg wie im
 *   Arbeitsbereich (`archive_completed_task`), „Gesehen“ bestätigt nur die
 *   Erinnerung; die Aufgabe bleibt offen.
 * - Protokollbestätigung (`employee_protocol_requested`): „Gelesen &
 *   einverstanden“ bestätigt ausschließlich die in der Meldung festgehaltene
 *   Protokollfassung. Fehlt die Prüfsumme, bleibt die Bestätigung dem
 *   Gesprächsbereich vorbehalten, damit keine geänderte Fassung blind
 *   bestätigt wird; ein Einspruch mit Begründung bleibt ohnehin dort. Die
 *   Aktion erscheint außerdem nur, wenn der Freigabe-Trigger die Fassung
 *   ausdrücklich als für den Empfänger einsehbar gekennzeichnet hat.
 */
export const planToastQuickActions = (
  typeName: string | null | undefined,
  data: NotificationData | null | undefined,
): ToastQuickActionPlan[] => {
  const type = (typeName ?? data?.type ?? "").trim().toLowerCase();

  if (type === "task_due") {
    const taskId = asId(data?.task_id ?? data?.taskId);
    if (!taskId) return [];
    return [
      {
        kind: "task-complete",
        label: "Erledigt",
        tone: "primary",
        successMessage: "Aufgabe erledigt",
        description: "Aufgabe als erledigt markieren",
        targetId: taskId,
      },
      {
        kind: "task-seen",
        label: "Gesehen",
        tone: "neutral",
        successMessage: "Erinnerung bestätigt",
        description: "Erinnerung bestätigen, Aufgabe bleibt offen",
        targetId: taskId,
      },
    ];
  }

  if (type === "employee_protocol_requested") {
    const meetingId = asId(data?.meeting_id);
    const protocolHash = asId(data?.protocol_hash ?? data?.protocolHash);
    // Der Freigabe-Trigger setzt das Kennzeichen nur für die eigene,
    // freigegebene und damit einsehbare Fassung. Alte Meldungen ohne Nachweis
    // und nachträglich wieder geöffnete Protokolle bieten keine Bestätigung
    // an; dann führt nur der Weg in den Gesprächsbereich weiter.
    const protocolViewable = data?.protocol_viewable === true || data?.protocolViewable === true;
    if (!meetingId || !protocolHash || !protocolViewable) return [];
    return [
      {
        kind: "protocol-acknowledge",
        label: "Gelesen & einverstanden",
        tone: "primary",
        successMessage: "Protokoll bestätigt",
        description: "Freigegebene Protokollfassung ohne Einspruch bestätigen",
        targetId: meetingId,
        protocolHash,
      },
    ];
  }

  return [];
};
