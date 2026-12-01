import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { OfficePreparationList } from "./OfficePreparationList";
import type { OfficePreparationRow } from "../hooks/useOfficePreparationList";

const { navigateMock, rows } = vi.hoisted(() => {
  const navigateMock = vi.fn();
  const rows: OfficePreparationRow[] = [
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
      start_time: "2026-12-03T14:00:00+01:00",
      appointment: {
        id: "a2", title: "Presse", start_time: "2026-12-03T14:00:00+01:00", end_time: "2026-12-03T15:00:00+01:00",
        is_all_day: false, location: "Landtag", contact_id: "contact", briefing_status: "approved", briefing_depth: "full",
        briefing_assignee_id: "employee", briefing_due_at: "2026-12-02T18:00:00+01:00",
      },
      preparation: { id: "p2", preparation_data: { agenda: { items: ["Begrüßung"] } } },
    },
  ];
  return { navigateMock, rows };
});

vi.mock("../hooks/useOfficePreparationList", () => ({
  useOfficePreparationList: () => ({ data: rows, isLoading: false, isError: false, refetch: vi.fn() }),
}));

vi.mock("react-router-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-router-dom")>();
  return { ...actual, useNavigate: () => navigateMock };
});

function renderList() {
  return render(<MemoryRouter><OfficePreparationList /></MemoryRouter>);
}

describe("OfficePreparationList", () => {
  it("zeigt Briefingstatus, Ausfüllstand und fehlende Angaben", () => {
    renderList();
    expect(screen.getByRole("heading", { name: /Vorbereitung · nächste 7 Tage/ })).toBeInTheDocument();
    expect(screen.getByText("1 Briefing offen")).toBeInTheDocument();
    expect(screen.getByText("In Zuarbeit")).toBeInTheDocument();
    expect(screen.getByText(/·\s*Offen/)).toBeInTheDocument();
    expect(screen.getByText("Freigegeben")).toBeInTheDocument();
    expect(screen.getByText(/·\s*Ausgefüllt/)).toBeInTheDocument();
    expect(screen.getByText("Briefing fehlt")).toBeInTheDocument();
    expect(screen.getByText("Ort fehlt")).toBeInTheDocument();
    expect(screen.getByText("Ansprechperson fehlt")).toBeInTheDocument();
  });

  it("öffnet die bestehende Vorbereitung und den Kalendertermin", () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Briefing bearbeiten: Ausschuss" }));
    expect(navigateMock).toHaveBeenCalledWith("/appointment-preparation?appointmentId=a1&view=preparation&depth=compact");

    fireEvent.click(screen.getByRole("button", { name: "Briefing öffnen: Presse" }));
    expect(navigateMock).toHaveBeenCalledWith("/appointment-preparation/p2?view=preparation&depth=full");

    fireEvent.click(screen.getByRole("button", { name: "Termin bearbeiten: Ausschuss" }));
    expect(navigateMock).toHaveBeenCalledWith("/calendar?date=2026-12-02&event=a1");
  });
});
