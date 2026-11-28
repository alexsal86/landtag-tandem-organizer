import { describe, expect, it } from "vitest";

import { normalizeTimelineType, toCaseTimelineInsert, toTimelineEvent } from "./timelineEvents";

const params = { caseItemId: "case-1", tenantId: "tenant-1", createdBy: "user-1" };

describe("Vorgangsverlauf", () => {
  it("bildet ein Ereignis auf eine Zeile in case_item_timeline ab", () => {
    const insert = toCaseTimelineInsert(params, {
      type: "interaktion",
      title: "  Telefonat mit Erika  ",
      note: "Rückruf zugesagt",
      timestamp: "2026-11-28T09:15:00.000Z",
      interactionType: "anruf",
      responsibleName: "Alex",
    });

    expect(insert).toMatchObject({
      case_item_id: "case-1",
      tenant_id: "tenant-1",
      event_type: "interaktion",
      title: "Telefonat mit Erika",
      description: "Rückruf zugesagt",
      created_by: "user-1",
    });
    expect(insert.metadata).toMatchObject({
      timestamp: "2026-11-28T09:15:00.000Z",
      interactionType: "anruf",
      responsibleName: "Alex",
    });
  });

  it("lässt leere Zusatzfelder aus dem Metadatenobjekt weg", () => {
    const insert = toCaseTimelineInsert(params, { type: "system", title: "Eingang", note: "   " });

    expect(insert.description).toBeNull();
    expect(insert.metadata).toEqual({});
  });

  it("liest Zeitpunkt und Zusatzfelder aus den Metadaten zurück", () => {
    const event = toTimelineEvent({
      id: "evt-1",
      event_type: "interaktion",
      title: "Telefonat",
      description: "Rückruf",
      metadata: {
        timestamp: "2026-11-28T09:15:00.000Z",
        interactionType: "anruf",
        responsibleName: "Alex",
        documents: [{ id: "doc-1", filePath: "x/y.pdf", fileName: "y.pdf", title: "Notiz" }],
      },
      created_at: "2026-11-28T10:00:00.000Z",
    });

    expect(event.type).toBe("interaktion");
    expect(event.timestamp).toBe("2026-11-28T09:15:00.000Z");
    expect(event.interactionType).toBe("anruf");
    expect(event.responsibleName).toBe("Alex");
    expect(event.documents).toHaveLength(1);
  });

  it("fällt bei unbekannten Typen und fehlenden Metadaten auf System und Schreibzeitpunkt zurück", () => {
    const event = toTimelineEvent({
      id: "evt-2",
      event_type: "escalation_rejected",
      title: "Eskalation abgelehnt",
      description: null,
      metadata: null,
      created_at: "2026-11-28T10:00:00.000Z",
    });

    expect(event.type).toBe("system");
    expect(event.timestamp).toBe("2026-11-28T10:00:00.000Z");
    expect(normalizeTimelineType("entscheidung")).toBe("entscheidung");
    expect(normalizeTimelineType(null)).toBe("system");
  });
});
