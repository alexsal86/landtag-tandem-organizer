import type { TablesInsert } from "@/integrations/supabase/types";
import type { TimelineEvent } from "@/components/my-work/hooks/useCaseItemEdit";

/**
 * Verlaufseinträge entstehen nur noch in `case_item_timeline`. Der JSON-Verlauf in
 * `case_items.intake_payload.timeline_events` ist ein serverseitig gepflegter
 * Anzeige-Cache: die Trigger-Funktion spiegelt jede neue Zeile dorthin, Clients
 * schreiben ihn nicht mehr. Diese Datei hält die Abbildung an einer Stelle.
 */

export type CaseTimelineRow = {
  id: string;
  event_type: string;
  title: string;
  description: string | null;
  metadata: unknown;
  created_at: string;
};

export const CASE_TIMELINE_TYPES: TimelineEvent["type"][] = ["status", "interaktion", "entscheidung", "system"];

export function normalizeTimelineType(value: string | null | undefined): TimelineEvent["type"] {
  return CASE_TIMELINE_TYPES.includes(value as TimelineEvent["type"]) ? (value as TimelineEvent["type"]) : "system";
}

const metadataOf = (row: CaseTimelineRow): Record<string, unknown> =>
  row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? (row.metadata as Record<string, unknown>)
    : {};

/** Datenbankzeile in das Anzeigeformat der Oberfläche. */
export function toTimelineEvent(row: CaseTimelineRow): TimelineEvent {
  const meta = metadataOf(row);
  return {
    id: row.id,
    type: normalizeTimelineType(row.event_type),
    title: row.title,
    note: row.description ?? undefined,
    timestamp: typeof meta.timestamp === "string" && meta.timestamp ? meta.timestamp : row.created_at,
    statusValue: typeof meta.statusValue === "string" ? meta.statusValue : undefined,
    interactionType: typeof meta.interactionType === "string" ? (meta.interactionType as TimelineEvent["interactionType"]) : undefined,
    responsibleName: typeof meta.responsibleName === "string" ? meta.responsibleName : undefined,
    documents: Array.isArray(meta.documents) ? (meta.documents as TimelineEvent["documents"]) : undefined,
  };
}

export type CaseTimelineEventInput = {
  type: TimelineEvent["type"];
  title: string;
  note?: string | null;
  /** Zeitpunkt des Ereignisses (z. B. Interaktion), nicht der Schreibzeitpunkt. */
  timestamp?: string;
  statusValue?: string | null;
  interactionType?: string | null;
  responsibleName?: string | null;
  documents?: unknown[];
};

/** Einfüge-Payload für `case_item_timeline`; `created_by` ist Pflicht der RLS-Policy. */
export function toCaseTimelineInsert(
  params: { caseItemId: string; tenantId: string; createdBy: string },
  event: CaseTimelineEventInput,
): TablesInsert<"case_item_timeline"> {
  const metadata: Record<string, unknown> = {};
  if (event.timestamp) metadata.timestamp = event.timestamp;
  if (event.statusValue) metadata.statusValue = event.statusValue;
  if (event.interactionType) metadata.interactionType = event.interactionType;
  if (event.responsibleName) metadata.responsibleName = event.responsibleName;
  if (event.documents?.length) metadata.documents = event.documents;

  return {
    case_item_id: params.caseItemId,
    tenant_id: params.tenantId,
    event_type: event.type,
    title: event.title.trim(),
    description: event.note?.trim() ? event.note : null,
    metadata: metadata as TablesInsert<"case_item_timeline">["metadata"],
    created_by: params.createdBy,
  };
}
