import { QUICK_NOTE_FILTERS, matchesNoteFilter } from "@/components/shared/quickNoteBoard";
import { overlayWrites } from "./overlay";
import { normalizeNoteWrites, orderNoteWrites, scopeKey, type NoteScope, type NoteWrite } from "./storage";
import type { NoteCounts } from "./api";

export type NoteCountDelta = { total: number; byFilter: Record<string, number> };

const emptyDelta = (): NoteCountDelta => ({
  total: 0,
  byFilter: Object.fromEntries(QUICK_NOTE_FILTERS.map(filter => [filter.value, 0])),
});

/**
 * Zählt wartende, offline angelegte Notizen für die Filterzähler (Audit QN-18).
 *
 * Der Serverzähler kennt nur übertragene Zeilen. Deshalb zählt jeder Vorgang nur
 * dann, wenn seine Kette mit einer Anlage beginnt – die Notiz existiert dann auf
 * dem Server noch nicht. Pro Notiz zählt ausschließlich der jüngste Vorgang der
 * Kette, sodass „anlegen und danach bearbeiten“ genau einmal erscheint. Eine
 * zwischenzeitlich archivierte oder gelöschte Neuanlage zählt nicht, weil ihre
 * Kette ausgeblendet wird.
 */
export function pendingNoteCountDelta(
  writes: NoteWrite[],
  scope: NoteScope,
  now: Date = new Date(),
): NoteCountDelta {
  const delta = emptyDelta();
  const chains = new Map<string, NoteWrite[]>();
  for (const write of orderNoteWrites(normalizeNoteWrites(writes.filter(item => item.scope === scopeKey(scope))))) {
    chains.set(write.noteId, [...(chains.get(write.noteId) ?? []), write]);
  }
  for (const chain of chains.values()) {
    if (chain[0].kind !== "create") continue;
    const [note] = overlayWrites([], chain, scope);
    if (!note) continue;
    delta.total += 1;
    for (const { value } of QUICK_NOTE_FILTERS) {
      if (matchesNoteFilter(note, value, null, now)) delta.byFilter[value] += 1;
    }
  }
  return delta;
}

/** Legt den lokalen Ausgleich auf die Serverzähler; nie unter null. */
export function applyCountDelta(counts: NoteCounts, delta: NoteCountDelta): NoteCounts {
  const byFilter = { ...counts.byFilter };
  for (const [filter, value] of Object.entries(delta.byFilter)) {
    byFilter[filter] = Math.max(0, (byFilter[filter] ?? 0) + value);
  }
  return { total: Math.max(0, counts.total + delta.total), byFilter };
}
