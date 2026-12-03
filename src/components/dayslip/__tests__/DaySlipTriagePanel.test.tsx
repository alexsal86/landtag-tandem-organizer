import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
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

function renderPanel(resolvedByLineId = new Map<string, "task">()) {
  return render(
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
      onDismiss={vi.fn()}
      onAssign={vi.fn()}
      onUpdateTaskOptions={vi.fn()}
      onOpenSource={vi.fn()}
    />,
  );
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
});
