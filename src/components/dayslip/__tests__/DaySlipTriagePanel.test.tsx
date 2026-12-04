import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DaySlipTriagePanel } from "../DaySlipTriagePanel";
import type { DaySlipCloseOverview } from "../daySlipCloseOverview";

const overview: DaySlipCloseOverview = {
  deadlines: [],
  promises: [],
  tasks: [],
  unassigned: [
    { id: "day", text: "Bericht prüfen @Fr", section: "unassigned" },
    { id: "time", text: "Ausschuss vorbereiten 14:30", section: "unassigned" },
  ],
  followUps: [],
  assigned: [],
  archived: [],
  openToday: 2,
  earlierOpen: [],
  earlierFollowUps: [],
  requiresAcknowledgement: false,
};

function renderPanel(
  resolvedByLineId = new Map<string, "task">(),
  onAssign = vi.fn(),
  onDismiss = vi.fn(),
) {
  const view = render(
    <DaySlipTriagePanel
      overview={overview}
      resolvedByLineId={resolvedByLineId}
      resolvedItems={[]}
      unresolvedCount={2}
      isProcessing={false}
      snoozeOptions={[]}
      todayKey="2026-12-03"
      userId="u1"
      users={[{ id: "u1", display_name: "Joschka Fischer" }]}
      acknowledged={false}
      onAcknowledge={vi.fn()}
      onCarryOver={vi.fn()}
      onDismiss={onDismiss}
      onAssign={onAssign}
      onUpdateTaskOptions={vi.fn()}
      onOpenSource={vi.fn()}
    />,
  );
  return { ...view, onAssign, onDismiss };
}

describe("Abschlussübersicht", () => {
  it("nennt vor dem Abschluss Ziel-Tag und Termin der Kürzel", () => {
    renderPanel();
    expect(screen.getByLabelText("Beim Abschluss wird die Zeile auf Fr., 04.12. geschoben.")).toBeInTheDocument();
    expect(screen.getByLabelText("Beim Abschluss wird die Zeile an den Termin um 14:30 gehängt.")).toBeInTheDocument();
    expect(screen.getByText(/Kürzel wirken beim Abschluss/)).toBeInTheDocument();
  });

  it("zeigt keine Vorschau für bereits zugewiesene Zeilen", () => {
    renderPanel(new Map([["time", "task"]]));
    expect(screen.queryByLabelText("Beim Abschluss wird die Zeile an den Termin um 14:30 gehängt.")).not.toBeInTheDocument();
  });

  it("zeigt die Tastaturlegende in besser lesbarer Schrift", () => {
    renderPanel();
    expect(screen.getByText(/Tastatur:/)).toHaveClass("text-[11px]", "leading-relaxed");
  });
});

describe("Tastatur-Triage", () => {
  it("führt mit den Pfeiltasten durch offene Einträge und zeigt den Fokus", async () => {
    renderPanel();
    const first = screen.getByLabelText("Eintrag: Bericht prüfen @Fr");
    const second = screen.getByLabelText("Eintrag: Ausschuss vorbereiten 14:30");
    await waitFor(() => expect(first).toHaveFocus());

    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "ArrowUp" });
    expect(first).toHaveFocus();
    // Das Pfeil-Wrap bleibt bestehen: oben weiter nach unten, unten weiter nach oben.
    fireEvent.keyDown(first, { key: "ArrowUp" });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "ArrowDown" });
    expect(first).toHaveFocus();
    // Ohne Ziel weist keine Pfeiltaste etwas zu; es gibt keine Sammelaktion.
    expect(screen.getByText(/Tastatur: ↑\/↓ Eintrag/)).toBeInTheDocument();
    expect(screen.getByText(/noch keines/)).toBeInTheDocument();
  });

  it("springt mit Home und End an die Enden der offenen Einträge", async () => {
    renderPanel();
    const first = screen.getByLabelText("Eintrag: Bericht prüfen @Fr");
    const last = screen.getByLabelText("Eintrag: Ausschuss vorbereiten 14:30");
    await waitFor(() => expect(first).toHaveFocus());

    fireEvent.keyDown(first, { key: "End" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "Home" });
    expect(first).toHaveFocus();
  });

  it("weist mit Enter nur dem fokussierten Eintrag das gewählte Ziel zu", async () => {
    const onAssign = vi.fn();
    renderPanel(new Map(), onAssign);
    const first = screen.getByLabelText("Eintrag: Bericht prüfen @Fr");
    await waitFor(() => expect(first).toHaveFocus());

    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(screen.getByText("Notiz")).toBeInTheDocument();
    fireEvent.keyDown(first, { key: "Enter" });
    expect(onAssign).toHaveBeenCalledTimes(1);
    expect(onAssign).toHaveBeenCalledWith("day", "Bericht prüfen @Fr", "note");

    // Nach der Zuweisung bleibt die Tastatur im Fluss: der nächste Eintrag ist
    // fokussiert, das Ziel bleibt gewählt, und Enter weist ohne Tabben zu.
    const second = screen.getByLabelText("Eintrag: Ausschuss vorbereiten 14:30");
    await waitFor(() => expect(second).toHaveFocus());
    expect(screen.getByText("Notiz")).toBeInTheDocument();
    fireEvent.keyDown(second, { key: "ArrowRight" });
    fireEvent.keyDown(second, { key: "Enter" });
    expect(onAssign).toHaveBeenLastCalledWith("time", "Ausschuss vorbereiten 14:30", "task");
    expect(onAssign).toHaveBeenCalledTimes(2);
  });

  it("geht mit Escape eine Ebene zurück: erst Ziel, dann Zuordnung", async () => {
    const onDismiss = vi.fn();
    renderPanel(new Map(), vi.fn(), onDismiss);
    const first = screen.getByLabelText("Eintrag: Bericht prüfen @Fr");
    await waitFor(() => expect(first).toHaveFocus());

    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(screen.getByText("Notiz")).toBeInTheDocument();
    fireEvent.keyDown(first, { key: "Escape" });
    expect(screen.getByText(/noch keines/)).toBeInTheDocument();
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.keyDown(first, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("weist ohne Ziel oder mit einer Pfeiltaste nichts zu", async () => {
    const onAssign = vi.fn();
    renderPanel(new Map(), onAssign);
    const first = screen.getByLabelText("Eintrag: Bericht prüfen @Fr");
    await waitFor(() => expect(first).toHaveFocus());

    fireEvent.keyDown(first, { key: "Enter" });
    fireEvent.keyDown(first, { key: "ArrowDown" });
    fireEvent.keyDown(first, { key: "Enter" });
    expect(onAssign).not.toHaveBeenCalled();
  });
});
