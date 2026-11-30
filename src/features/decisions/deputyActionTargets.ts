/**
 * Ziel einer Erinnerung aus „Beim Abgeordneten“: Der Abgeordnete landet direkt bei
 * der Handlung. Freigaben aus der Unterschriftenmappe öffnen dort genau den Vorgang
 * (`folderEntry`), damit Freigeben und Änderungswunsch ohne Suchen erreichbar sind.
 * Reine Abbildung, die Benachrichtigung und Selbsttest teilen.
 */
export function deputyActionTarget(itemKind: string, itemId: string): string {
  const id = encodeURIComponent(itemId);
  switch (itemKind) {
    case "letter":
      return `/letters/${id}`;
    case "press":
    case "social":
    case "protocol":
      return `/mywork?tab=dashboard&folderEntry=${encodeURIComponent(`${itemKind}:${itemId}`)}#unterschriftenmappe`;
    case "briefing":
      return `/appointment-preparation/${id}`;
    case "appointment_request":
      return `/mywork?tab=dashboard&appointmentRequest=${id}`;
    case "leave":
      return `/employee?tab=overview&leaveRequest=${id}`;
    case "case_item":
      return `/vorgaenge/${id}`;
    case "employee_meeting_request":
      return "/employee?tab=overview";
    case "decision":
      return `/decisions?highlight=${id}&respond=1`;
    case "task":
      return `/tasks?highlight=${id}`;
    default:
      return "/mywork?tab=dashboard";
  }
}
