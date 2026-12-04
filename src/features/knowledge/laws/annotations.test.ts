import { describe, expect, it } from "vitest";
import {
  appendLawNoteMention,
  lawAnnotationVersionLabel,
  lawHighlightIsCarriable,
  lawNoteHistoryEventLabel,
  lawNoteMentionIds,
  lawParagraphAnchorId,
  lawParagraphLabel,
  lawPrivateNoteIsCarriable,
  lawQuoteCopyText,
  lawVersionBadgeLabel,
  plainLawNoteBody,
  sortLawProvisionTasks,
  validateLawHighlightInput,
} from "./annotations";
import type { LawProvisionTask } from "./types";

const userId = "11111111-1111-4111-8111-111111111111";

describe("law annotation helpers", () => {
  it("prüft Markierungen vor dem Absenden", () => {
    expect(validateLawHighlightInput({ quote: "  " })).toMatch(/markieren/);
    expect(validateLawHighlightInput({ quote: "x".repeat(1001) })).toMatch(/1000/);
    expect(validateLawHighlightInput({ quote: "Satz", paragraphLabel: "x".repeat(41) })).toMatch(
      /40/,
    );
    expect(validateLawHighlightInput({ quote: "Satz", paragraphLabel: "(2)" })).toBeNull();
  });

  it("formatiert Absatz- und Fassungsangaben", () => {
    expect(lawParagraphLabel("(2)")).toBe("Abs. 2");
    expect(lawParagraphLabel("Abs. 3")).toBe("Abs. 3");
    expect(lawParagraphLabel(null)).toBe("");
    expect(lawParagraphAnchorId("(2)")).toBe("law-abs-2");
    expect(lawParagraphAnchorId("")).toBeNull();
    expect(
      lawVersionBadgeLabel({
        version_label: "Fassung 2024",
        is_other_version: true,
        version_valid_from: "2024-01-01",
      }),
    ).toContain("Fassung 2024");
    expect(
      lawVersionBadgeLabel({
        version_label: "Fassung 2024",
        is_other_version: false,
        version_valid_from: "2024-01-01",
      }),
    ).toBe("");
    expect(lawAnnotationVersionLabel({ version_label: "2024" })).toBe("2024");
    expect(lawAnnotationVersionLabel({ version_valid_from: "2024-02-01" })).toBe("2024-02-01");
    expect(lawHighlightIsCarriable({ is_other_version: true })).toBe(true);
    expect(lawPrivateNoteIsCarriable({ is_other_version: false })).toBe(false);
  });

  it("baut ein kopierfertiges Zitat mit Fundstelle", () => {
    expect(
      lawQuoteCopyText({
        quote: "  Der   Satz  ",
        lawTitle: "Schulgesetz",
        provisionReference: "§ 1 Abs. 2",
        versionLabel: "2024",
        url: "https://example.test/wissen/gesetze/a?fassung=b",
      }),
    ).toBe(
      "„Der Satz“\n— Schulgesetz, § 1 Abs. 2 (Fassung 2024)\nhttps://example.test/wissen/gesetze/a?fassung=b",
    );
  });

  it("erkennt und ersetzt Erwähnungen", () => {
    const token = `@[Anna Muster](${userId})`;
    expect(lawNoteMentionIds(`Hinweis ${token}`)).toEqual([userId]);
    expect(plainLawNoteBody(`Hinweis ${token}`)).toBe("Hinweis @Anna Muster");
    expect(
      appendLawNoteMention("Text", { name: "Anna Muster", userId }),
    ).toBe(`Text ${token} `);
    expect(appendLawNoteMention(`Text ${token}`, { name: "Anna Muster", userId })).toBe(
      `Text ${token}`,
    );
    expect(appendLawNoteMention("", { name: "Anna Muster", userId })).toBe(`${token} `);
  });

  it("benennt Historieneinträge und sortiert Aufgaben", () => {
    expect(lawNoteHistoryEventLabel("created")).toBe("Angelegt");
    expect(lawNoteHistoryEventLabel("updated")).toBe("Geändert");
    expect(lawNoteHistoryEventLabel("deleted")).toBe("Gelöscht");

    const task = (overrides: Partial<LawProvisionTask>): LawProvisionTask => ({
      link_id: "link",
      task_id: "task",
      title: "Aufgabe",
      status: "todo",
      priority: "medium",
      due_date: null,
      assigned_to: null,
      assignee_name: "",
      paragraph_label: null,
      is_done: false,
      ...overrides,
    });
    const sorted = sortLawProvisionTasks([
      task({ link_id: "done", is_done: true, due_date: "2026-01-01T00:00:00Z" }),
      task({ link_id: "late", due_date: "2026-03-01T00:00:00Z" }),
      task({ link_id: "soon", due_date: "2026-02-01T00:00:00Z" }),
      task({ link_id: "none" }),
    ]).map((entry) => entry.link_id);
    expect(sorted).toEqual(["soon", "late", "none", "done"]);
  });
});
