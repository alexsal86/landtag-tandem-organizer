import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DaySlipList, DaySlipListToolbar } from "../DaySlipList";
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
    expect(row).toHaveClass("min-h-9", "pl-1.5", "pr-[7.75rem]");
    expect(check).toHaveClass("day-slip-toggle", "size-7");
    // Bestehende Punkte zeigen sofort das X, ohne Drehübergang.
    expect(check.querySelector("svg")?.getAttribute("class")).toContain("lucide-x");
    // Der Sprung steckt jetzt in einem farbigen Typ-Chip statt in einem Pfeil.
    expect(preview).toHaveClass("workflow-chip", "h-6");
    expect(preview).toHaveTextContent("Aufgabe");
    expect(preview.querySelector("svg")).not.toBeNull();
    expect(line).toHaveClass("group-hover/line:pl-[26px]");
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
    expect(row).toHaveClass("min-h-9", "pl-1.5", "pr-1");
    expect(check).toHaveClass("day-slip-toggle", "size-7");
    expect(check).not.toHaveClass("before:absolute");
  });

  it("bietet unter der Liste eine neue Zeile mit Plus an", () => {
    const entries = getDaySlipList([{ id: "line", text: "Bericht prüfen" }], {}, new Set(), new Set());
    const onAddLine = vi.fn();
    render(<DaySlipList
      entries={entries}
      html={toParagraphHtml({ id: "line", text: "Bericht prüfen" })}
      filter="all"
      grouped={false}
      readOnly={false}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
      onAddLine={onAddLine}
    />);

    const add = screen.getByRole("button", { name: "Neue Zeile schreiben" });
    expect(add).toHaveClass("size-7");
    expect(add.querySelector("svg")).not.toHaveClass("rotate-45");
    fireEvent.click(add);
    expect(onAddLine).toHaveBeenCalledTimes(1);
  });

  it("bietet in der verknüpften Gruppe kein neues Anlegen an", () => {
    const entries = getDaySlipList(
      [{ id: "line", text: "Aufgabe" }],
      { line: { type: "task", id: "task-1" } },
      new Set(),
      new Set(),
    );
    render(<DaySlipList
      entries={entries}
      html={toParagraphHtml({ id: "line", text: "Aufgabe" })}
      filter="all"
      grouped
      readOnly={false}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
      onAddLine={vi.fn()}
    />);

    // Eine neue Zeile kann nicht verknüpft sein, deshalb fehlt der Einstieg hier.
    expect(screen.queryByRole("button", { name: "Neue Zeile schreiben" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vorschau: Aufgabe" })).toBeInTheDocument();
  });

  it("blendet die Anlegezeile unter „Verknüpft“ aus und lässt Alle, Dringend und Offen unberührt", () => {
    const entries = getDaySlipList(
      [{ id: "line", text: "Aufgabe" }],
      { line: { type: "task", id: "task-1" } },
      new Set(["line"]),
      new Set(),
    );
    const list = (filter: "all" | "urgent" | "linked" | "open") => render(<DaySlipList
      entries={entries}
      html={toParagraphHtml({ id: "line", text: "Aufgabe" })}
      filter={filter}
      grouped={false}
      readOnly={false}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
      onAddLine={vi.fn()}
    />);

    for (const filter of ["all", "urgent", "open"] as const) {
      const view = list(filter);
      expect(view.getByRole("button", { name: "Neue Zeile schreiben" })).toBeInTheDocument();
      view.unmount();
    }
    const linked = list("linked");
    // Die neue Zeile wäre unverknüpft und würde sofort wieder aus der Ansicht fallen.
    expect(linked.queryByRole("button", { name: "Neue Zeile schreiben" })).not.toBeInTheDocument();
    expect(linked.queryByText("Neuen Punkt eintragen")).not.toBeInTheDocument();
  });

  it("zeigt am Chip den Friststatus und fängt den leeren Verknüpft-Filter auf", () => {
    const linked = getDaySlipList(
      [{ id: "line", text: "Aufgabe" }],
      { line: { type: "task", id: "task-1" } },
      new Set(),
      new Set(),
    );
    const view = render(<DaySlipList
      entries={linked}
      html={toParagraphHtml({ id: "line", text: "Aufgabe" })}
      filter="all"
      grouped={false}
      readOnly={false}
      chipStatuses={{ line: "overdue" }}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
    />);
    const chip = view.getByRole("button", { name: "Vorschau: Aufgabe – überfällig" });
    expect(chip).toHaveAttribute("data-chip-status", "overdue");
    view.unmount();

    const none = getDaySlipList([{ id: "line", text: "Aufgabe" }], {}, new Set(), new Set());
    const empty = render(<DaySlipList
      entries={none}
      html={toParagraphHtml({ id: "line", text: "Aufgabe" })}
      filter="linked"
      grouped={false}
      readOnly={false}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
      onAddLine={vi.fn()}
    />);
    expect(empty.getByText(/Keine verknüpften Punkte/)).toBeInTheDocument();
    expect(empty.queryByRole("button", { name: "Neue Zeile schreiben" })).not.toBeInTheDocument();
  });

  it("blendet den Plus-Button der Werkzeugleiste unter „Verknüpft“ aus", () => {
    const entries = getDaySlipList([{ id: "line", text: "Aufgabe" }], {}, new Set(["line"]), new Set());
    const toolbar = (filter: "all" | "urgent" | "linked" | "open") => render(<DaySlipListToolbar
      entries={entries}
      filter={filter}
      grouped={false}
      onFilter={vi.fn()}
      onToggle={vi.fn()}
      onAdd={vi.fn()}
    />);

    for (const filter of ["all", "urgent", "open"] as const) {
      const view = toolbar(filter);
      expect(view.getByRole("button", { name: "Neue Zeile" })).toBeInTheDocument();
      view.unmount();
    }
    const linked = toolbar("linked");
    expect(linked.queryByRole("button", { name: "Neue Zeile" })).not.toBeInTheDocument();
  });

  it("hängt das neue Anlegen in der gruppierten Ansicht an jede Gruppe", () => {
    const entries = getDaySlipList([{ id: "line", text: "Bericht prüfen" }], {}, new Set(), new Set());
    const onAddLine = vi.fn();
    render(<DaySlipList
      entries={entries}
      html={toParagraphHtml({ id: "line", text: "Bericht prüfen" })}
      filter="all"
      grouped
      readOnly={false}
      onOpenLine={vi.fn()}
      onToggleDone={vi.fn()}
      onOpenSource={vi.fn()}
      onAddLine={onAddLine}
    />);

    // Eine Gruppe mit einer Zeile trägt genau eine Anlegezeile, nicht zusätzlich eine am Ende.
    const adds = screen.getAllByRole("button", { name: "Neue Zeile schreiben" });
    expect(adds).toHaveLength(1);
    expect(screen.getByText("Neuen Punkt eintragen")).toBeInTheDocument();
    fireEvent.click(adds[0]);
    expect(onAddLine).toHaveBeenCalledTimes(1);
  });
});
