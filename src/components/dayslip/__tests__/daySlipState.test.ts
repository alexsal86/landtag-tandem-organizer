import { describe, expect, it } from "vitest";
import { webcrypto } from "node:crypto";
import { appendEntries, attachLineToAppointment, carryLines, collectCarryLines, completedArchiveDays, emptyDay, exportId, legacyExportId, moveLineToDay, normalizeStore, removeLineFromDay, restoreLineToDay, sourcePath } from "../daySlipState";
import { extractLinesFromHtml, isRuleLine, stripHtml, toParagraphHtml, toRuleHtml, type DaySlipStore } from "../dayslipTypes";

const day = (id: string, text = id) => ({ html: toParagraphHtml({ id, text }), plainText: text });

describe("Tageszettel state", () => {
  it("offers an item snoozed on Monday on Thursday, and open items across weekends", () => {
    const store: DaySlipStore = {
      "2026-11-02": { ...day("later"), struckLineIds: ["later"], resolved: [{ lineId: "later", text: "later", target: "snoozed", snoozeUntil: "2026-11-05" }] },
      "2026-10-30": day("friday"),
    };
    expect(collectCarryLines(store, "2026-11-04").map(line => line.id)).toEqual(["friday"]);
    expect(collectCarryLines(store, "2026-11-05").map(line => line.id)).toEqual(["friday", "later"]);
  });
  it("does not offer completed, exported, archived or already transferred items", () => {
    const store: DaySlipStore = {
      "2026-11-01": { ...day("done"), struckLineIds: ["done"] },
      "2026-11-02": { ...day("exported"), resolved: [{ lineId: "exported", text: "exported", target: "task", persisted: true }] },
      "2026-11-03": { ...day("archived"), resolved: [{ lineId: "archived", text: "archived", target: "archived" }] },
    };
    expect(collectCarryLines(store, "2026-11-04")).toEqual([]);
    const original = { "2026-10-30": day("open") };
    const next = carryLines(original, "2026-11-04", collectCarryLines(original, "2026-11-04"));
    expect(collectCarryLines(next, "2026-11-04")).toEqual([]);
    expect(extractLinesFromHtml(next["2026-11-04"].html)).toHaveLength(1);
    expect(next["2026-10-30"].carriedTo?.open).toBe("2026-11-04");
  });
  it("keeps the actual line ID and source together, including after carry-over", () => {
    const added = appendEntries(emptyDay(), [{ id: "line-actual", text: "Due", source: { type: "task", id: "task-1" } }]);
    expect(extractLinesFromHtml(added.html)[0].id).toBe("line-actual");
    expect(added.sources?.["line-actual"]).toEqual({ type: "task", id: "task-1" });
    const store = { "2026-11-02": added };
    const next = carryLines(store, "2026-11-04", collectCarryLines(store, "2026-11-04"));
    const newId = extractLinesFromHtml(next["2026-11-04"].html)[0].id;
    expect(next["2026-11-04"].sources?.[newId]).toEqual({ type: "task", id: "task-1" });
  });
  it("preserves distinct unlinked carry-over entries with the same title", () => {
    const store = { "2026-11-02": day("first", "Call back"), "2026-11-03": day("second", "Call back") };
    const next = carryLines(store, "2026-11-04", collectCarryLines(store, "2026-11-04"));
    expect(extractLinesFromHtml(next["2026-11-04"].html)).toHaveLength(2);
  });
  it("deduplicates sources rather than titles, preserving formatted content", () => {
    const initial = { html: '<div class="labeled-hr" data-label="Focus"></div><p data-line-id="formatted"><strong>Hello &amp; bye</strong></p>', plainText: "Hello & bye" };
    const next = appendEntries(initial, [
      { id: "a", text: "Same title", source: { type: "task", id: "1" } },
      { id: "b", text: "Same title", source: { type: "task", id: "2" } },
      { id: "c", text: "Renamed title", source: { type: "task", id: "1" } },
    ]);
    expect(next.html).toContain('<strong>Hello &amp; bye</strong>');
    expect(next.html).toContain('data-label="Focus"');
    expect(extractLinesFromHtml(next.html)).toHaveLength(3);
  });
  it("normalizes missing legacy IDs once and excludes labeled headings from open work", () => {
    const store = normalizeStore({ "2026-11-04": { html: "<p>Hello</p><p>--- Heutige Fristen ---</p>" }, invalid: { html: "<p>No</p>" } });
    expect(Object.keys(store)).toEqual(["2026-11-04"]);
    expect(extractLinesFromHtml(store["2026-11-04"].html)).toHaveLength(1);
    expect(extractLinesFromHtml(store["2026-11-04"].html)).toEqual(extractLinesFromHtml(store["2026-11-04"].html));
    expect(isRuleLine("--- Focus ---")).toBe(true);
    expect(stripHtml("<p>A &amp; B</p><p>C</p>")).toBe("A & B\nC");
  });
  it("archives only explicitly completed days, including today, without losing open work", () => {
    const store: DaySlipStore = {
      "2026-11-01": day("still-open"),
      "2026-11-02": { ...day("done"), completedAt: "2026-11-02T17:00:00Z" },
      "2026-11-03": { ...day("invalid"), completedAt: "invalid" },
      "2026-11-04": { ...day("today-done"), completedAt: "2026-11-04T17:00:00Z" },
      "2026-11-05": { ...day("future"), completedAt: "2026-11-05T17:00:00Z" },
    };
    expect(completedArchiveDays(store, "2026-11-04")).toEqual(["2026-11-04", "2026-11-02"]);
    expect(collectCarryLines(store, "2026-11-04").some((line) => line.id === "still-open")).toBe(true);
    expect(store["2026-11-01"].plainText).toBe("still-open");
    expect(completedArchiveDays({ ...store, "2026-11-04": { ...store["2026-11-04"], completedAt: undefined } }, "2026-11-04")).toEqual(["2026-11-02"]);
  });

  it("deletes a line and restores its text, position, link, check state and pending assignment", () => {
    const linked = { type: "task" as const, id: "task-1" };
    const html = toRuleHtml("Block") + toParagraphHtml({ id: "first", text: "First" }) + toParagraphHtml({ id: "second", text: "Second", source: linked });
    const original = {
      html,
      plainText: "First\nSecond",
      struckLineIds: ["second"],
      sources: { second: linked },
      lineTimestamps: { second: { addedAt: "2026-11-06T08:00:00.000Z", checkedAt: "2026-11-06T09:00:00.000Z" } },
      resolved: [{ lineId: "second", text: "Second", target: "task" as const }],
    };
    const { day, removed } = removeLineFromDay(original, "second");
    expect(removed).toMatchObject({ lineId: "second", text: "Second", source: linked, struck: true, index: 2 });
    expect(extractLinesFromHtml(day.html).map(line => line.id)).toEqual(["first"]);
    expect(day.html).toContain('data-label="Block"');
    expect(day.sources?.second).toBeUndefined();
    expect(day.struckLineIds).toEqual([]);
    expect(day.resolved).toEqual([]);

    const restored = restoreLineToDay(day, removed!);
    expect(extractLinesFromHtml(restored.html).map(line => line.id)).toEqual(["first", "second"]);
    expect(restored.html.indexOf('data-label="Block"')).toBeLessThan(restored.html.indexOf('data-line-id="first"'));
    expect(restored.sources?.second).toEqual(linked);
    expect(restored.struckLineIds).toEqual(["second"]);
    expect(restored.lineTimestamps?.second).toEqual({ addedAt: "2026-11-06T08:00:00.000Z", checkedAt: "2026-11-06T09:00:00.000Z" });
    expect(restored.resolved).toEqual([{ lineId: "second", text: "Second", target: "task" }]);
    // Undo twice must not duplicate the line.
    expect(restoreLineToDay(restored, removed!)).toBe(restored);
  });

  it("keeps lines whose object already exists instead of deleting a real destination", () => {
    const exported = { ...day("exported"), resolved: [{ lineId: "exported", text: "exported", target: "task" as const, persisted: true }] };
    const result = removeLineFromDay(exported, "exported");
    expect(result.removed).toBeNull();
    expect(result.day).toBe(exported);
  });

  it("uses stable export primary keys scoped to account, tenant, day, line and destination", async () => {
    Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
    const id = await exportId("user-1", "tenant-1", "2026-11-04", "line", "task");
    expect(await exportId("user-1", "tenant-1", "2026-11-04", "line", "task")).toBe(id);
    expect(await exportId("user-2", "tenant-1", "2026-11-04", "line", "task")).not.toBe(id);
    // Derselbe Tag, dieselbe Zeile, derselbe Benutzer: in zwei Büros zwei Ziele.
    expect(await exportId("user-1", "tenant-2", "2026-11-04", "line", "task")).not.toBe(id);
    expect(await exportId("user-1", "tenant-1", "2026-11-04", "line", "note")).not.toBe(id);
    // Alt-Schlüssel bleiben auffindbar, sind aber nicht der neue Schlüssel.
    expect(await legacyExportId("user-1", "2026-11-04", "line", "task")).not.toBe(id);
    expect(id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-5[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(sourcePath({ type: "task", id: "task-1" })).toBe("/tasks?highlight=task-1");
    expect(sourcePath({ type: "note", id: "note-1" })).toBe("/notes?highlight=note-1");
    expect(sourcePath({ type: "case", id: "case-1" })).toBe("/mywork?tab=cases&caseItemId=case-1&highlight=case-1");
  });

  it("schiebt eine Zeile auf einen Tag, ohne sie zu doppeln oder frühere Tage zu verändern", () => {
    const source = "2026-11-26";
    const store: DaySlipStore = { [source]: day("moved", "Bericht prüfen") };
    const next = moveLineToDay(store, source, "moved", "Bericht prüfen", undefined, "2026-11-27");
    expect(extractLinesFromHtml(next["2026-11-27"].html).map(line => line.text)).toEqual(["Bericht prüfen"]);
    expect(extractLinesFromHtml(next[source].html)).toHaveLength(1);
    expect(next[source].carriedTo?.moved).toBe("2026-11-27");
    // Ein zweites Schieben desselben Ziels ändert nichts (keine Dublette).
    expect(moveLineToDay(next, source, "moved", "Bericht prüfen", undefined, "2026-11-27")).toBe(next);
    // Frühere Tage bleiben ein Nachweis, abgeschlossene Tage und leere Zeilen ebenfalls.
    expect(moveLineToDay(store, source, "moved", "Bericht prüfen", undefined, "2026-11-25")).toBe(store);
    expect(moveLineToDay(store, source, "moved", "   ", undefined, "2026-11-27")).toBe(store);
    const completed: DaySlipStore = { ...store, "2026-11-27": { ...day("done"), completedAt: "2026-11-27T17:00:00Z" } };
    expect(moveLineToDay(completed, source, "moved", "Bericht prüfen", undefined, "2026-11-27")).toBe(completed);
  });

  it("hängt eine Zeile genau einmal an die Terminzeit und lässt Priorität und Formatierung stehen", () => {
    const formatted = {
      html: '<p data-line-id="appt"><strong>!! Wichtig</strong> Vorbereitung</p>',
      plainText: "!! Wichtig Vorbereitung",
    };
    const attached = attachLineToAppointment(formatted, "appt", "14:30");
    expect(extractLinesFromHtml(attached.html)[0].text).toBe("!! 14:30 Wichtig Vorbereitung");
    expect(attached.html).toContain("<strong>!! 14:30 Wichtig</strong>");
    expect(attached.plainText).toBe("!! 14:30 Wichtig Vorbereitung");
    // Dieselbe Uhrzeit ändert nichts; eine andere ersetzt sie, statt sie zu doppeln.
    expect(attachLineToAppointment(attached, "appt", "14:30")).toBe(attached);
    expect(extractLinesFromHtml(attachLineToAppointment(attached, "appt", "09:05").html)[0].text)
      .toBe("!! 09:05 Wichtig Vorbereitung");
    expect(attachLineToAppointment(formatted, "fremd", "14:30")).toBe(formatted);
  });
});
