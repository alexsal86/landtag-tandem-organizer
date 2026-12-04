import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DaySlipList } from "../DaySlipList";
import { getDaySlipList } from "../daySlipListModel";
import { toParagraphHtml } from "../dayslipTypes";

describe("Tageszettel-Liste", () => {
  it("nennt beim Öffnen das aus Vortagen abgeleitete Alterszeichen samt Herkunft", () => {
    const text = "Alte Anfrage ohne Zähler";
    const entries = getDaySlipList(
      [{ id: "old-4", text }],
      { "old-4": { type: "task", id: "task-1" } },
      new Set(["old-4"]),
      new Set(),
    );
    render(<DaySlipList
      entries={entries}
      html={toParagraphHtml({ id: "old-4", text })}
      filter="all"
      grouped={false}
      readOnly={false}
      carryAges={{ "old-4": { count: 3, derived: true, sinceDayKey: "2026-11-30" } }}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
    />);

    const marker = document.querySelector('[data-derived="true"]');
    expect(marker).toHaveAttribute("title", expect.stringContaining("aus Vortagen abgeleitet"));
    expect(marker).toHaveTextContent(/3×/);
    // Quellpfeil und Alterszeichen stehen in derselben Zeile nebeneinander.
    const row = marker?.closest("li");
    expect(row).toContainElement(screen.getByRole("button", { name: `Vorschau: ${text}` }));
  });

  it("zeigt das Abhaken erst beim Hovern und verschiebt nur den Titel", () => {
    const text = "Bericht prüfen";
    const entries = getDaySlipList(
      [{ id: "line", text }],
      { line: { type: "task", id: "task-1" } },
      new Set(),
      new Set(),
    );
    render(<DaySlipList
      entries={entries}
      html={toParagraphHtml({ id: "line", text })}
      filter="all"
      grouped={false}
      readOnly={false}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
    />);

    const check = screen.getByRole("button", { name: `Abhaken: ${text}` });
    const preview = screen.getByRole("button", { name: `Vorschau: ${text}` });
    const line = screen.getByRole("button", { name: text });
    const row = check.closest("li");
    // Die Zeile beginnt links mit kleinem Abstand; das X erscheint nur bei Hover
    // oder Tastaturfokus und schiebt ausschließlich den Titel etwas nach innen.
    expect(row).toHaveClass("min-h-11", "pl-1.5", "pr-11");
    expect(check).toHaveClass("size-7", "opacity-0", "group-hover:opacity-100");
    expect(preview).toHaveClass("size-10");
    expect(line).toHaveClass("group-hover:pl-7");
    expect(check).not.toHaveClass("before:absolute");
    expect(preview).not.toHaveClass("after:absolute");
    expect(row).toContainElement(line);
  });

  it("reserviert die 40-Pixel-Fläche auch ohne Quellvorschau in der Zeile", () => {
    const text = "Nur abhaken";
    const entries = getDaySlipList(
      [{ id: "line", text }],
      {},
      new Set(),
      new Set(),
    );
    render(<DaySlipList
      entries={entries}
      html={toParagraphHtml({ id: "line", text })}
      filter="all"
      grouped={false}
      readOnly={false}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
    />);

    const check = screen.getByRole("button", { name: `Abhaken: ${text}` });
    const row = check.closest("li");
    expect(row).toHaveClass("min-h-11", "pl-1.5", "pr-1");
    expect(check).toHaveClass("size-7", "opacity-0");
    expect(check).not.toHaveClass("before:absolute");
    expect(screen.queryByRole("button", { name: `Vorschau: ${text}` })).not.toBeInTheDocument();
  });
});
