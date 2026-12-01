// Private Rückmeldungsentwürfe: lokal als schneller Puffer, in der Datenbank
// für alle Geräte derselben Person. Lesen und Schreiben erlaubt die Datenbank
// ausschließlich dem Eigentümer; das Büro sieht keine Entwürfe.

export interface FeedbackDraftRef {
  appointmentId: string | null;
  externalEventId: string | null;
}

const uuid = /^[0-9a-f-]{36}$/i;

/** `appointment:<id>` bzw. `external_event:<id>`; alles andere ist kein Entwurf. */
export function feedbackDraftRef(eventKey: string): FeedbackDraftRef | null {
  const [kind, id] = eventKey.split(":");
  if (!id || !uuid.test(id)) return null;
  if (kind === "appointment") return { appointmentId: id, externalEventId: null };
  if (kind === "external_event") return { appointmentId: null, externalEventId: id };
  return null;
}

export function feedbackDraftKey(kind: "appointment" | "external_event", id: string) {
  return `${kind}:${id}`;
}

/** Lokale Entwürfe des Kontos, die noch nicht in der Datenbank liegen. */
export function listLocalFeedbackDrafts(
  tenant: string, user: string, prefix = "office-feedback-draft:",
): Record<string, string> {
  const start = `${prefix}${tenant}:${user}:`;
  const drafts: Record<string, string> = {};
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const storageKey = localStorage.key(index);
      if (!storageKey?.startsWith(start)) continue;
      const value = localStorage.getItem(storageKey);
      const eventKey = storageKey.slice(start.length);
      if (value && feedbackDraftRef(eventKey)) drafts[eventKey] = value;
    }
  } catch {
    // Storage kann deaktiviert sein; die Datenbank bleibt die Quelle.
  }
  return drafts;
}

/** Datenbankstand über lokale Fassungen legen, aber laufende Eingaben nicht überschreiben. */
export function mergeFeedbackDrafts(
  local: Record<string, string>,
  remote: Record<string, string>,
  dirty: ReadonlySet<string>,
): Record<string, string> {
  const merged = { ...local };
  for (const [key, value] of Object.entries(remote)) {
    if (!dirty.has(key)) merged[key] = value;
  }
  return merged;
}
