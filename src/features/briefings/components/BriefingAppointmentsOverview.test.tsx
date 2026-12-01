import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BriefingAppointmentsOverview } from "./BriefingAppointmentsOverview";
import type { BriefingDayRow } from "../hooks/useBriefingDayAppointments";

const { mutateMock, navigateMock, rows } = vi.hoisted(() => {
  const mutateMock = vi.fn();
  const navigateMock = vi.fn();
  const rows: BriefingDayRow[] = [
    {
      start_time: "2026-12-02T09:00:00+01:00",
      appointment: {
        id: "a1", title: "Ausschuss", start_time: "2026-12-02T09:00:00+01:00", end_time: "2026-12-02T11:00:00+01:00",
        is_all_day: false, location: null, contact_id: null, briefing_status: "assigned", briefing_depth: "compact",
        briefing_assignee_id: "employee", briefing_due_at: "2026-12-01T18:00:00+01:00",
      },
      preparation: null,
    },
    {
      start_time: "2026-12-02T14:00:00+01:00",
      appointment: {
        id: "a2", title: "Presse", start_time: "2026-12-02T14:00:00+01:00", end_time: "2026-12-02T15:00:00+01:00",
        is_all_day: false, location: "Landtag", contact_id: "contact", briefing_status: "assigned", briefing_depth: "full",
        briefing_assignee_id: "employee", briefing_due_at: "2026-12-01T18:00:00+01:00",
      },
      preparation: { id: "p2", preparation_data: { agenda: { items: ["Begrüßung"] } } },
    },
  ];
  return { mutateMock, navigateMock, rows };
});

vi.mock("../hooks/useBriefingDayAppointments", () => ({
  useBriefingDayAppointments: () => ({ data: rows, isLoading: false, isError: false, refetch: vi.fn() }),
  useSetBriefingDepth: () => ({ mutate: mutateMock, isPending: false, variables: undefined }),
}));

vi.mock("react-router-dom", () => ({ useNavigate: () => navigateMock }));

describe("BriefingAppointmentsOverview", () => {
  it("zeigt zuerst fehlende Angaben und den Ausfüllstand", () => {
    render(<BriefingAppointmentsOverview date="2026-12-02" />);
    expect(screen.getByRole("heading", { name: /Termine am Mittwoch, 2. Dezember/ })).toBeInTheDocument();
    expect(screen.getByText("1 Briefing offen")).toBeInTheDocument();
    expect(screen.getByText("2 Angaben fehlen")).toBeInTheDocument();
    expect(screen.getByText("Briefing fehlt")).toBeInTheDocument();
    expect(screen.getByText("Ort fehlt")).toBeInTheDocument();
    expect(screen.getByText("Ansprechperson fehlt")).toBeInTheDocument();
    expect(screen.getByText("Ausgefüllt")).toBeInTheDocument();
  });

  it("ändert die Ausführlichkeit und öffnet ein offenes Briefing", () => {
    render(<BriefingAppointmentsOverview date="2026-12-02" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Lang" })[0]);
    expect(mutateMock).toHaveBeenCalledWith({ appointmentId: "a1", depth: "full" }, expect.any(Object));

    fireEvent.click(screen.getByRole("button", { name: /Briefing ausfüllen/ }));
    expect(navigateMock).toHaveBeenCalledWith("/appointment-preparation?appointmentId=a1&view=preparation&depth=compact");
  });
});
