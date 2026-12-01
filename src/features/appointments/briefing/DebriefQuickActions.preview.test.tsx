import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DebriefQuickActions } from "./DebriefQuickActions";
import { mockSupabaseClient } from "@/test/mockSupabaseClient";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user-1" } }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: { id: "tenant-1" } }) }));

const notifyMocks = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/notify", () => ({ notify: notifyMocks }));

const contacts = [{ contacts: { id: "contact-1", name: "Bürgermeister Müller" } }];

function renderActions() {
  return render(<DebriefQuickActions appointmentId="appointment-1" title="Ausschuss" debrief="Wir haken nach."
    preparationId="preparation-1" />);
}

async function submitInsight(text = "Legt Wert auf einen Anruf vor Pressemitteilungen.") {
  fireEvent.change(await screen.findByPlaceholderText("z. B. Legt Wert auf einen Anruf vor Pressemitteilungen."), { target: { value: text } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Beim Kontakt merken" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Beim Kontakt merken" }));
}

async function submitPromise(text = "Beim Ministerium nachhaken") {
  fireEvent.change(await screen.findByLabelText("Zusage"), { target: { value: text } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Zusage festhalten" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Zusage festhalten" }));
}

describe("DebriefQuickActions Erkenntnis", () => {
  it("speichert Erkenntnisse über dieselbe Serverfunktion statt direkt in contact_briefing_memory", async () => {
    notifyMocks.success.mockClear();
    notifyMocks.error.mockClear();
    mockSupabaseClient.setTableResult("appointment_contacts", { data: contacts, error: null });
    renderActions();
    await submitInsight();

    await waitFor(() => expect(mockSupabaseClient.rpcCalls.some(call => call.fn === "save_appointment_debrief_memory")).toBe(true));
    const call = mockSupabaseClient.rpcCalls.find(entry => entry.fn === "save_appointment_debrief_memory");
    expect(call?.params).toEqual({
      _tenant: "tenant-1", _appointment_id: "appointment-1", _contact_id: "contact-1",
      _content: "Legt Wert auf einen Anruf vor Pressemitteilungen.",
      _source_preparation_id: "preparation-1",
    });
    expect(mockSupabaseClient.supabase.from.mock.calls.some(([table]) => table === "contact_briefing_memory")).toBe(false);
    expect(notifyMocks.success).toHaveBeenCalledWith("Gemerkt – wird beim nächsten Briefing vorgeschlagen.");
    expect(notifyMocks.error).not.toHaveBeenCalled();
  });

  it("behauptet bei abgelehntem Eintrag keinen Erfolg", async () => {
    notifyMocks.success.mockClear();
    notifyMocks.error.mockClear();
    mockSupabaseClient.setTableResult("appointment_contacts", { data: contacts, error: null });
    mockSupabaseClient.setRpcResult("save_appointment_debrief_memory", { data: null, error: { message: "Kontakt nicht gefunden" } });
    renderActions();
    await submitInsight();

    await waitFor(() => expect(notifyMocks.error).toHaveBeenCalledWith("Erkenntnis konnte nicht gespeichert werden."));
    expect(notifyMocks.success).not.toHaveBeenCalled();
    expect(mockSupabaseClient.supabase.from.mock.calls.some(([table]) => table === "contact_briefing_memory")).toBe(false);
  });
});

describe("DebriefQuickActions Zusage", () => {
  it("speichert Aufgabe und Gedächtnis-Eintrag in einem atomaren Aufruf", async () => {
    mockSupabaseClient.setTableResult("appointment_contacts", { data: contacts, error: null });
    renderActions();
    await submitPromise();

    await waitFor(() => expect(mockSupabaseClient.rpcCalls.some(call => call.fn === "save_appointment_debrief_memory")).toBe(true));
    const call = mockSupabaseClient.rpcCalls.find(entry => entry.fn === "save_appointment_debrief_memory");
    expect(call?.params).toMatchObject({
      _tenant: "tenant-1", _appointment_id: "appointment-1", _contact_id: "contact-1",
      _content: "Zusage an Bürgermeister Müller: Beim Ministerium nachhaken",
      _task_title: "Zusage: Beim Ministerium nachhaken",
      _source_preparation_id: "preparation-1",
    });
    expect(mockSupabaseClient.rpcCalls.some(entry => entry.fn === "create_briefing_follow_up_task")).toBe(false);
  });

  it("legt bei fehlgeschlagenem Eintrag keine Aufgabe an", async () => {
    mockSupabaseClient.setTableResult("appointment_contacts", { data: contacts, error: null });
    mockSupabaseClient.setRpcResult("save_appointment_debrief_memory", { data: null, error: { message: "Kontakt nicht gefunden" } });
    renderActions();
    await submitPromise();

    await waitFor(() => expect(notifyMocks.error).toHaveBeenCalledWith("Zusage konnte nicht gespeichert werden.",
      expect.objectContaining({ description: expect.stringContaining("keine Aufgabe") })));
    expect(mockSupabaseClient.rpcCalls.some(entry => entry.fn === "create_briefing_follow_up_task")).toBe(false);
    expect(notifyMocks.success).not.toHaveBeenCalled();
  });

  it("bleibt ohne Kontakt bei der Aufgabe", async () => {
    mockSupabaseClient.setTableResult("appointment_contacts", { data: [], error: null });
    renderActions();
    await submitPromise();

    await waitFor(() => expect(mockSupabaseClient.rpcCalls.some(call => call.fn === "create_briefing_follow_up_task")).toBe(true));
    expect(mockSupabaseClient.rpcCalls.some(entry => entry.fn === "save_appointment_debrief_memory")).toBe(false);
  });
});
