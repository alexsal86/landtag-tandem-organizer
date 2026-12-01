/** Pure rules for handing a report's promise or insight to the contact memory. */
import { promiseMemory, promiseTask } from "./debriefActions";

export interface HandoffTarget {
  appointmentId: string | null;
  contactId: string | null;
  contactName?: string | null;
}

/** Arguments of save_office_debrief_memory: memory entry plus optional follow-up task. */
export interface OfficeDebriefMemoryArgs {
  _content: string;
  _task_title: string | null;
  _task_description: string | null;
  _due: string | null;
}

/**
 * Ein Eintrag im Kontaktgedächtnis braucht einen Terminbezug. Externe Termine haben
 * keinen Termin im Kalender, und ohne Kontakt gibt es niemanden, bei dem etwas hängt.
 */
export function handoffBlockedReason(target: Pick<HandoffTarget, "appointmentId" | "contactId">) {
  if (!target.appointmentId) return "Externe Termine haben keinen Terminbezug im Kontaktgedächtnis.";
  if (!target.contactId) return "Zuerst einen Kontakt am Termin hinterlegen.";
  return null;
}

/** Zusage als Folgeaufgabe und als Gedächtnis-Eintrag in einem Schritt. */
export function promiseHandoff(input: { promise: string | null | undefined; due?: string | null; target: HandoffTarget }) {
  if (handoffBlockedReason(input.target)) return null;
  const task = promiseTask(input.promise ?? "", input.target.contactName);
  const memory = promiseMemory(input.promise ?? "", input.due, input.target.contactName);
  if (!task || !memory) return null;
  const due = input.due?.trim();
  return {
    _content: memory.content,
    _task_title: task.title,
    _task_description: task.description,
    _due: due || null,
  } satisfies OfficeDebriefMemoryArgs;
}

/** Erkenntnis ohne Aufgabe; leerer Text ergibt keinen Eintrag. */
export function insightHandoff(input: { text: string; target: HandoffTarget }) {
  const text = input.text.trim();
  if (!text || handoffBlockedReason(input.target)) return null;
  return { _content: text, _task_title: null, _task_description: null, _due: null } satisfies OfficeDebriefMemoryArgs;
}
