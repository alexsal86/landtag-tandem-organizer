import React from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { ExternalCalendarSettings } from "@/features/calendar/components/ExternalCalendarSettings";
import { mockSupabaseClient } from "@/test/mockSupabaseClient";

const { toastSuccess, toastError, toastWarning, authState } = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastWarning: vi.fn(),
  authState: {
    user: { id: "user-1" } as { id: string } | null,
    tenant: { id: "tenant-a" } as { id: string } | null,
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: authState.user }),
}));

vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({ currentTenant: authState.tenant }),
}));

vi.mock("@/lib/notify", () => ({
  notify: {
    success: toastSuccess,
    error: toastError,
    warning: toastWarning,
    info: vi.fn(),
  },
}));

vi.mock("@/utils/debugConsole", () => ({
  debugConsole: { error: vi.fn(), log: vi.fn(), warn: vi.fn() },
}));

const calendar = (overrides: Record<string, unknown> = {}) => ({
  id: "cal-1",
  name: "Team Kalender",
  ics_url: "https://example.com/test.ics",
  calendar_type: "google",
  sync_enabled: true,
  last_sync: null,
  sync_interval: 60,
  color: "#3b82f6",
  is_active: true,
  user_id: "user-1",
  ...overrides,
});

const renderComponent = async () => {
  const view = render(<ExternalCalendarSettings />);
  await waitFor(() => expect(mockSupabaseClient.supabase.from).toHaveBeenCalledWith("external_calendars"));
  return view;
};

const openForm = async () => {
  fireEvent.click(screen.getByRole("button", { name: /kalender hinzufügen/i }));
  await waitFor(() => expect(screen.getByText("Neuen Kalender hinzufügen")).toBeInTheDocument());
  return document.querySelector("form") as HTMLFormElement;
};

describe("ExternalCalendarSettings integration", () => {
  beforeEach(() => {
    mockSupabaseClient.reset();
    toastSuccess.mockClear();
    toastError.mockClear();
    toastWarning.mockClear();
    authState.user = { id: "user-1" };
    authState.tenant = { id: "tenant-a" };

    mockSupabaseClient.setTableResult("external_calendars", {
      data: [calendar()],
      error: null,
    });
    mockSupabaseClient.setFunctionResult("sync-external-calendar", { data: { success: true }, error: null });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("triggers sync-external-calendar function from UI", async () => {
    await renderComponent();

    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());

    const syncButton = screen.getByRole("button", { name: /synchronisieren/i });
    fireEvent.click(syncButton);

    await waitFor(() =>
      expect(mockSupabaseClient.supabase.functions.invoke).toHaveBeenCalledWith(
        "sync-external-calendar",
        { body: { calendar_id: "cal-1" } },
      ),
    );
    expect(toastSuccess).toHaveBeenCalledWith("Kalender erfolgreich synchronisiert");
  });

  it("rendert Kalenderarten, Herkunft, letzte Synchronisation und den Inaktiv-Hinweis", async () => {
    mockSupabaseClient.setTableResult("external_calendars", {
      data: [
        calendar({ id: "cal-google", calendar_type: "google", profiles: { display_name: "Anna" }, last_sync: "2026-01-05T10:30:00.000Z" }),
        calendar({ id: "cal-outlook", name: "Outlook Kalender", calendar_type: "outlook" }),
        calendar({ id: "cal-generic", name: "ICS", calendar_type: "generic", sync_enabled: false }),
      ],
      error: null,
    });

    await renderComponent();

    await waitFor(() => expect(screen.getByText("Outlook Kalender")).toBeInTheDocument());
    expect(screen.getByText("Google Calendar")).toBeInTheDocument();
    expect(screen.getByText("ICS Kalender")).toBeInTheDocument();
    expect(screen.getByText(/von Anna/)).toBeInTheDocument();
    expect(screen.getByText("Inaktiv")).toBeInTheDocument();
    expect(screen.getAllByText("Aktiv").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Noch nie synchronisiert/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/05\.01\.2026/)).toBeInTheDocument();
  });

  it("zeigt den Leerzustand ohne konfigurierte Kalender", async () => {
    mockSupabaseClient.setTableResult("external_calendars", { data: [], error: null });
    await renderComponent();
    await waitFor(() => expect(screen.getByText(/Noch keine externen Kalender konfiguriert/i)).toBeInTheDocument());
  });

  it("lädt und speichert ohne Konto nicht", async () => {
    authState.user = null;
    render(<ExternalCalendarSettings />);
    expect(mockSupabaseClient.supabase.from).not.toHaveBeenCalled();
    expect(screen.getByText(/Noch keine externen Kalender konfiguriert/i)).toBeInTheDocument();

    const form = await openForm();
    fireEvent.submit(form);
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("meldet Ladefehler", async () => {
    mockSupabaseClient.setTableResult("external_calendars", { data: null, error: new Error("kaputt") });
    await renderComponent();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Fehler beim Laden der externen Kalender"));
  });

  it("legt einen Kalender über das Formular an und deckt die Feldeingaben ab", async () => {
    await renderComponent();
    const form = await openForm();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Neuer Kalender" } });
    fireEvent.change(screen.getByLabelText("ICS-URL"), { target: { value: "https://example.com/new.ics" } });
    const colorButton = Array.from(document.querySelectorAll("button")).find(
      (button) => button.style.backgroundColor !== "" && button.type === "button",
    );
    if (colorButton) fireEvent.click(colorButton);
    fireEvent.submit(form);

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Kalender erfolgreich hinzugefügt"));
    expect(toastError).not.toHaveBeenCalled();
  });

  it("weist eine ICS-URL ohne .ics und ohne calendar ab", async () => {
    await renderComponent();
    const form = await openForm();

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ungültig" } });
    fireEvent.change(screen.getByLabelText("ICS-URL"), { target: { value: "https://example.com/feed" } });
    fireEvent.submit(form);

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Bitte geben Sie eine gültige ICS-URL ein"));
  });

  it("meldet Fehler beim Anlegen", async () => {
    await renderComponent();
    const form = await openForm();
    mockSupabaseClient.setTableResult("external_calendars", { data: null, error: new Error("insert") });

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Fehler" } });
    fireEvent.change(screen.getByLabelText("ICS-URL"), { target: { value: "https://calendar.example.com/x" } });
    fireEvent.submit(form);

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Fehler beim Hinzufügen des Kalenders"));
  });

  it("zeigt einen teilweisen Sync als Warnung", async () => {
    mockSupabaseClient.setFunctionResult("sync-external-calendar", {
      data: { status: "partial", message: "3 von 5 übernommen" },
      error: null,
    });
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /synchronisieren/i }));

    await waitFor(() => expect(toastWarning).toHaveBeenCalledWith("3 von 5 übernommen"));
  });

  it("zeigt einen Fehlerstatus der Synchronisation", async () => {
    mockSupabaseClient.setFunctionResult("sync-external-calendar", {
      data: { status: "error", message: "ICS nicht erreichbar" },
      error: null,
    });
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /synchronisieren/i }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("ICS nicht erreichbar"));
  });

  it("meldet Ausnahmen der Synchronisation", async () => {
    mockSupabaseClient.setFunctionResult("sync-external-calendar", { data: null, error: new Error("network") });
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /synchronisieren/i }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Fehler bei der Synchronisation"));
  });

  it("entfernt einen Kalender erst nach Bestätigung", async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal("confirm", confirm);
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /entfernen/i }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Kalender erfolgreich entfernt"));
    expect(confirm).toHaveBeenCalled();
  });

  it("bricht das Entfernen ohne Bestätigung ab", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /entfernen/i }));

    expect(toastSuccess).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("meldet Fehler beim Entfernen", async () => {
    vi.stubGlobal("confirm", vi.fn(() => true));
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());
    mockSupabaseClient.setTableResult("external_calendars", { data: null, error: new Error("delete") });

    fireEvent.click(screen.getByRole("button", { name: /entfernen/i }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Fehler beim Entfernen des Kalenders"));
  });

  it("deaktiviert die Synchronisation", async () => {
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /deaktivieren/i }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Synchronisation deaktiviert"));
  });

  it("aktiviert die Synchronisation wieder", async () => {
    mockSupabaseClient.setTableResult("external_calendars", {
      data: [calendar({ sync_enabled: false })],
      error: null,
    });
    await renderComponent();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Aktivieren$/ })).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^Aktivieren$/ }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith("Synchronisation aktiviert"));
  });

  it("meldet Fehler beim Umschalten der Synchronisation", async () => {
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());
    mockSupabaseClient.setTableResult("external_calendars", { data: null, error: new Error("update") });

    fireEvent.click(screen.getByRole("button", { name: /deaktivieren/i }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Fehler beim Ändern der Synchronisation"));
  });

  it("blendet Aktionen fremder Kalender aus", async () => {
    mockSupabaseClient.setTableResult("external_calendars", {
      data: [calendar({ user_id: "user-2" })],
      error: null,
    });
    await renderComponent();
    await waitFor(() => expect(screen.getByText("Team Kalender")).toBeInTheDocument());

    expect(screen.queryByRole("button", { name: /entfernen/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /deaktivieren/i })).not.toBeInTheDocument();
  });
});
