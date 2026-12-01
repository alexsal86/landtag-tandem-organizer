import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { AppointmentDetailsSidebar } from "./AppointmentDetailsSidebar";
import { mockSupabaseClient } from "@/test/mockSupabaseClient";
import type { CalendarEvent } from "./types";

vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({ currentTenant: { id: "tenant-1" }, tenants: [], memberships: [], loading: false }),
}));

vi.mock("@/features/appointments/departureBuffer", async () => {
  const actual = await vi.importActual<typeof import("@/features/appointments/departureBuffer")>("@/features/appointments/departureBuffer");
  return {
    ...actual,
    useDepartureBuffer: () => 5,
    useDepartureBufferPreference: () => [5, () => undefined] as const,
  };
});

vi.mock("@/features/appointments/components/useTravelEstimate", () => ({
  useTravelEstimate: () => ({ estimate: null }),
}));

vi.mock("@/features/appointments/components/useFocusSuggestionSources", () => ({
  useFocusSuggestionSources: () => ({ contacts: [], preparation: null }),
}));

vi.mock("@/hooks/useResolvedUserRole", () => ({
  useResolvedUserRole: () => ({ role: "mitarbeiter", isAdmin: false }),
}));

vi.mock("@/features/appointments/components/FocusTemplatePicker", () => ({
  FocusTemplatePicker: () => null,
}));

vi.mock("@/features/appointments/components/DashboardContactField", () => ({
  DashboardContactField: () => null,
}));

vi.mock("@/components/my-work/DeputyAppointmentDetails", () => ({
  DeputyAppointmentDetails: () => null,
}));

vi.mock("@/features/appointments/briefing/AppointmentBriefingStatusCard", () => ({
  AppointmentBriefingStatusCard: () => null,
}));

vi.mock("./AppointmentContactCards", () => ({
  AppointmentContactCards: () => null,
}));

vi.mock("@/features/appointments/components/GuestManager", () => ({
  GuestManager: () => null,
}));

const start = new Date(Date.now() + 3 * 60 * 60_000);
const appointment: CalendarEvent = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Ausschusssitzung",
  time: "18:00",
  duration: "60",
  date: start,
  endTime: new Date(start.getTime() + 60 * 60_000),
  location: "Landtag",
  type: "meeting",
  priority: "medium",
  is_all_day: false,
};

function renderSidebar() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <AppointmentDetailsSidebar appointment={appointment} open onClose={() => undefined} onUpdate={() => undefined} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("AppointmentDetailsSidebar focus preview", () => {
  it("reflects unsaved mode and travel edits", async () => {
    mockSupabaseClient.setTableResult("appointments", {
      data: {
        dashboard_focus: "compact",
        travel_minutes: 20,
        dashboard_contribution: null,
        dashboard_contact_id: null,
        dashboard_contribution_minutes: null,
        dashboard_dress_code: null,
        dashboard_key_points: null,
        departure_buffer_minutes: null,
        briefing_status: null,
      },
      error: null,
    });
    renderSidebar();

    fireEvent.click(await screen.findByRole("button", { name: /Bearbeiten/ }));
    expect(await screen.findByText("Für den Abgeordneten")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Abfahrt")).toBeInTheDocument());

    // Der persönliche Puffer ist in der Kalenderbearbeitung direkt einstellbar.
    const personalBuffer = screen.getByLabelText("Persönlicher Standard für alle Termine");
    expect(personalBuffer).toHaveValue("5");
    expect(within(personalBuffer).getByRole("option", { name: "0 Min." })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Darstellung in „Als Nächstes“/), { target: { value: "hint" } });
    expect(screen.queryByText("Abfahrt")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Darstellung in „Als Nächstes“/), { target: { value: "compact" } });
    fireEvent.change(screen.getByLabelText(/Fahrtzeit in Minuten/), { target: { value: "45" } });
    expect(screen.queryByText(/20 Min\. Fahrt/)).not.toBeInTheDocument();
    expect(screen.getByText(/45 Min\. Fahrt/)).toBeInTheDocument();
  });
});
