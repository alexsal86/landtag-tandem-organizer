import { describe, expect, it } from "vitest";
import { groupSearchHits, highlightSearchText, lineMatchesQuery, searchDayLines, searchLineStatus } from "../daySlipSearch";
import { toParagraphHtml, type DaySlipDayData } from "../dayslipTypes";

const day = (html: string, extra: Partial<DaySlipDayData> = {}): DaySlipDayData => ({ html, plainText: "", ...extra });

describe("Tageszettel-Suche", () => {
  it("findet Teilwörter, alle Suchwörter und ignoriert Groß-/Kleinschreibung sowie Umlaute", () => {
    expect(lineMatchesQuery("Ausschuss Beschluss", "aussch")).toBe(true);
    expect(lineMatchesQuery("Ausschuss Beschluss", "schuss be")).toBe(true);
    expect(lineMatchesQuery("Müller Termin", "muller")).toBe(true);
    expect(lineMatchesQuery("Ausschuss Beschluss", "ausschuss protokoll")).toBe(false);
    expect(lineMatchesQuery("Rabatt 100%", "100%")).toBe(true);
    expect(lineMatchesQuery("irgendetwas", "")).toBe(true);
  });

  it("ordnet einer Zeile genau einen Status zu: Zuordnung vor Häkchen", () => {
    const data = day(
      toParagraphHtml({ id: "offen", text: "Offen" })
      + toParagraphHtml({ id: "haken", text: "Abgehakt" })
      + toParagraphHtml({ id: "notiz", text: "Notiz" })
      + toParagraphHtml({ id: "snooze", text: "Später" })
      + toParagraphHtml({ id: "archiv", text: "Archiv" }),
      {
        struckLineIds: ["haken", "notiz", "snooze", "archiv"],
        resolved: [
          { lineId: "notiz", text: "Notiz", target: "note" },
          { lineId: "snooze", text: "Später", target: "snoozed" },
          { lineId: "archiv", text: "Archiv", target: "archived" },
        ],
      },
    );
    expect(searchLineStatus(data, "offen")).toBe("open");
    expect(searchLineStatus(data, "haken")).toBe("done");
    expect(searchLineStatus(data, "notiz")).toBe("assigned");
    expect(searchLineStatus(data, "snooze")).toBe("snoozed");
    expect(searchLineStatus(data, "archiv")).toBe("archived");
    // Ein Häkchen ohne Auflösung im HTML gilt ebenfalls als erledigt.
    expect(searchLineStatus(day('<p data-line-id="h" data-done="true">Haken</p>'), "h")).toBe("done");
  });

  it("filtert Zeilen nach Suchtext, Status, Entität und Zeitraum", () => {
    const data = day(
      toParagraphHtml({ id: "aufgabe", text: "Ausschuss vorbereiten", source: { type: "task", id: "task-1" } })
      + toParagraphHtml({ id: "offen", text: "Ausschuss nachbereiten" })
      + toParagraphHtml({ id: "notiz", text: "Ausschuss notieren", source: { type: "note", id: "note-1" } }),
      {
        struckLineIds: ["aufgabe"],
        resolved: [{ lineId: "aufgabe", text: "Ausschuss vorbereiten", target: "task" }],
        sources: { aufgabe: { type: "task", id: "task-1" }, notiz: { type: "note", id: "note-1" } },
      },
    );
    const keys = (hits: ReturnType<typeof searchDayLines>) => hits.map(hit => hit.lineId);

    expect(keys(searchDayLines("2026-12-01", data, { query: "ausschuss" }))).toEqual(["aufgabe", "offen", "notiz"]);
    expect(keys(searchDayLines("2026-12-01", data, { query: "ausschuss", status: "assigned" }))).toEqual(["aufgabe"]);
    expect(keys(searchDayLines("2026-12-01", data, { query: "ausschuss", status: "open" }))).toEqual(["offen", "notiz"]);
    expect(keys(searchDayLines("2026-12-01", data, { query: "ausschuss", entity: "note" }))).toEqual(["notiz"]);
    expect(keys(searchDayLines("2026-12-01", data, { query: "ausschuss", entity: "decision" }))).toEqual([]);
    expect(keys(searchDayLines("2026-12-01", data, { query: "ausschuss", from: "2026-12-02" }))).toEqual([]);
    expect(keys(searchDayLines("2026-12-01", data, { query: "ausschuss", to: "2026-11-30" }))).toEqual([]);

    const [hit] = searchDayLines("2026-12-01", data, { query: "vorbereiten" });
    expect(hit).toMatchObject({ dayKey: "2026-12-01", lineId: "aufgabe", status: "assigned", entity: { type: "task", id: "task-1" } });
  });

  it("gruppiert Treffer tageweise, neueste zuerst, und behält den Zeilenschlüssel", () => {
    const hits = [
      { dayKey: "2026-11-01", lineId: "a", text: "Alt", status: "open" as const },
      { dayKey: "2026-12-01", lineId: "b", text: "Neu", status: "done" as const },
      { dayKey: "2026-12-01", lineId: "c", text: "Auch neu", status: "assigned" as const },
    ];
    const groups = groupSearchHits(hits);
    expect(groups.map(group => group.dayKey)).toEqual(["2026-12-01", "2026-11-01"]);
    expect(groups[0].hits.map(hit => hit.lineId)).toEqual(["b", "c"]);
  });

  it("hebt alle Suchwörter hervor, ohne den Rest zu verlieren", () => {
    const segments = highlightSearchText("Ausschuss und Beschluss", "ausschuss beschluss");
    expect(segments.filter(segment => segment.match).map(segment => segment.text)).toEqual(["Ausschuss", "Beschluss"]);
    expect(segments.map(segment => segment.text).join("")).toBe("Ausschuss und Beschluss");
    expect(highlightSearchText("Ohne Treffer", "xyz")).toEqual([{ text: "Ohne Treffer", match: false }]);
  });
});
