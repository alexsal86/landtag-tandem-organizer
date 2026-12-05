import { describe, expect, it } from "vitest";
import {
  clampLawChronologyPageSize,
  groupLawChronology,
  hasLawChronologyFilters,
  lawChronologyEventLabel,
  lawChronologyKindLabel,
  lawChronologyKnowledgeStateLabel,
  lawChronologyQuestionPath,
  normalizeLawChronologyDate,
  normalizeLawChronologyKind,
  normalizeLawChronologyProvision,
  readLawChronologyFilters,
} from "./chronology";
import type { LawChronologyItem } from "./chronology";

function item(
  overrides: Partial<LawChronologyItem> = {},
): LawChronologyItem {
  return {
    kind: "knowledge",
    id: "link-1",
    event_at: "2026-06-10T09:00:00Z",
    event_date: "2026-06-10",
    knowledge_as_of: "2026-06-10T09:00:00Z",
    legal_as_of: "2025-12-31",
    recorded_at: "2026-07-01T09:00:00Z",
    legislature: null,
    relation_type: null,
    provision_reference: "Art. 1",
    note: null,
    title: "Welche Fristen gelten?",
    drucksache: null,
    vorgangs_id: null,
    vorgangstyp: null,
    source_url: null,
    question_id: "question-1",
    event_type: null,
    answer_short: "Drei Monate.",
    law: { id: "law-1", title: "Bauordnung", short_title: "BauO" },
    ...overrides,
  };
}

describe("Chronikfilter", () => {
  it("liest gültige Filter aus der URL", () => {
    expect(
      readLawChronologyFilters(
        new URLSearchParams(
          "chronik_art=knowledge&chronik_von=2025-01-01&chronik_bis=2026-12-31&chronik_norm=%C2%A7%207",
        ),
      ),
    ).toEqual({
      kind: "knowledge",
      from: "2025-01-01",
      to: "2026-12-31",
      provision: "§ 7",
    });
  });

  it("verwirft unbekannte Arten, ungültige Daten und umgekehrte Zeiträume", () => {
    expect(
      readLawChronologyFilters(
        new URLSearchParams(
          "chronik_art=erfunden&chronik_von=2026-02-30&chronik_bis=2026-13-01&chronik_norm=%01",
        ),
      ),
    ).toEqual({ kind: "all", from: "", to: "", provision: "" });
    expect(
      readLawChronologyFilters(
        new URLSearchParams(
          "chronik_von=2026-06-01&chronik_bis=2026-05-01",
        ),
      ),
    ).toEqual({ kind: "all", from: "", to: "", provision: "" });
  });

  it("prüft Datum, Normbezug und Seitengröße streng", () => {
    expect(normalizeLawChronologyDate("2026-02-28")).toBe("2026-02-28");
    expect(normalizeLawChronologyDate("2026-02-29")).toBeNull();
    expect(normalizeLawChronologyDate("01.02.2026")).toBeNull();
    expect(normalizeLawChronologyProvision("  § 7  ")).toBe("§ 7");
    expect(normalizeLawChronologyProvision("x".repeat(201))).toBe("");
    expect(normalizeLawChronologyKind("event")).toBe("event");
    expect(normalizeLawChronologyKind("erfunden")).toBe("all");
    expect(clampLawChronologyPageSize(999)).toBe(50);
    expect(clampLawChronologyPageSize(0)).toBe(1);
    expect(clampLawChronologyPageSize(Number.NaN)).toBe(20);
  });

  it("erkennt gesetzte Filter und liefert deutsche Bezeichnungen", () => {
    expect(hasLawChronologyFilters({ kind: "all", from: "", to: "", provision: "" })).toBe(false);
    expect(hasLawChronologyFilters({ kind: "event", from: "", to: "", provision: "" })).toBe(true);
    expect(lawChronologyKindLabel("proceeding")).toBe("Öffentlicher Vorgang");
    expect(lawChronologyKindLabel("knowledge")).toBe("Internes Wissen");
    expect(lawChronologyKindLabel("event")).toBe("Wissensereignis");
    expect(lawChronologyKnowledgeStateLabel(true)).toBe(
      "Offene Wissensfrage – noch keine Antwort",
    );
    expect(lawChronologyKnowledgeStateLabel(false)).toBe("Beantwortetes Wissen");
    expect(lawChronologyKnowledgeStateLabel(null)).toBe("Internes Wissen");
    expect(lawChronologyEventLabel("verified")).toContain("geprüft");
    expect(lawChronologyEventLabel("law_link_updated")).toContain("Gesetzesbezug");
    expect(lawChronologyEventLabel("unbekannt")).toBe("Wissensereignis");
    expect(lawChronologyQuestionPath("question-1")).toBe(
      "/wissen?frage=question-1",
    );
    expect(lawChronologyQuestionPath(null)).toBeNull();
  });
});

describe("Chronikgruppierung", () => {
  it("gruppiert nach Jahren und übernimmt Wahlperioden nur aus Vorgängen", () => {
    const groups = groupLawChronology([
      item({
        kind: "event",
        id: "event-1",
        event_date: "2026-06-11",
        event_type: "verified",
        legislature: 18,
      }),
      item({
        kind: "proceeding",
        id: "link-2",
        event_date: "2026-05-02",
        legislature: 18,
        event_at: "2026-05-02T00:00:00Z",
      }),
      item({ id: "link-1", event_date: "2026-04-15" }),
      item({
        id: "link-3",
        event_date: "2025-01-10",
        title: "Alter Sachverhalt",
      }),
    ]);

    expect(groups.map((group) => group.year)).toEqual(["2026", "2025"]);
    expect(groups[0].items).toHaveLength(3);
    expect(groups[0].legislatures).toEqual([18]);
    expect(groups[1].legislatures).toEqual([]);
    expect(groups[1].items[0].title).toBe("Alter Sachverhalt");
  });

  it("führt Einträge ohne Datum am Ende in einer eigenen Gruppe", () => {
    const groups = groupLawChronology([
      item({ id: "dated", event_date: "2026-01-01" }),
      item({ id: "undated", event_date: null, event_at: null }),
    ]);
    expect(groups.map((group) => group.year)).toEqual(["2026", "Ohne Datum"]);
  });

  it("erfindet für internes Wissen keine Wahlperiode", () => {
    const groups = groupLawChronology([
      item({ kind: "knowledge", legislature: null, event_date: "2026-01-01" }),
    ]);
    expect(groups[0].legislatures).toEqual([]);
  });
});
