import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase/client";
import { GlobalDaySlipPanel } from "../GlobalDaySlipPanel";
import { DAY_SLIP_APPEND_EVENT } from "@/lib/daySlipBridge";
import { notify } from "@/lib/notify";
import { toDayKey, toParagraphHtml } from "../dayslipTypes";
import { shiftDayKey } from "../daySlipNavigation";
import type { CalendarEvent } from "@/components/calendar/types";
import type { createBackend } from "./backend";

const calendar = vi.hoisted(() => ({ appointments: [] as CalendarEvent[] }));
// Nur die Anzeige-Termine ersetzen: Datumsbereich und Abruf bleiben die echten
// Exporte des Moduls, weil das Panel sie für die Vorlagenwahl nutzt.
vi.mock("@/components/calendar/hooks/useCalendarData", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/calendar/hooks/useCalendarData")>()),
  useCalendarData: () => ({ appointments: calendar.appointments, loading: false, isError: false }),
  fetchCalendarData: async () => [],
}));

const account = vi.hoisted(() => ({ userId: "user-a" }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: account.userId } }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: { id: "tenant" } }) }));
vi.mock("@/hooks/useTenantUsers", () => ({ useTenantUsers: () => ({ users: [{ id: "colleague", display_name: "Kollegin" }] }) }));
vi.mock("@/integrations/supabase/client", async () => {
  const { createBackend } = await import("./backend");
  return { supabase: createBackend() };
});
vi.mock("@/components/lexical/FloatingTextFormatToolbar", () => ({ default: () => null }));
const notifications = vi.hoisted(() => {
  const toast = vi.fn();
  return { toast: Object.assign(toast, { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn(), loading: vi.fn(), dismiss: vi.fn(), promise: vi.fn() }) };
});
vi.mock("sonner", () => ({ toast: notifications.toast }));
const db = supabase as unknown as ReturnType<typeof createBackend>;
const today = toDayKey(new Date());

beforeEach(() => {
  db.reset(); calendar.appointments = []; localStorage.clear(); account.userId = "user-a";
  window.history.replaceState(null, "", "/");
  localStorage.setItem("day-slip-panel-open", "true");
});
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const view = () => <QueryClientProvider client={queryClient}><BrowserRouter><GlobalDaySlipPanel /></BrowserRouter></QueryClientProvider>;

async function switchToFlatList() {
  fireEvent.click(await screen.findByRole("button", { name: "Flache Liste anzeigen" }));
}

function selectPanelOption(name: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: "Weitere Optionen" }), { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name }));
}

describe("Tageszettel panel", () => {
  it("zeigt das aus Vortagen abgeleitete Alterszeichen schon beim Öffnen", async () => {
    const text = "✅ Alte Anfrage ohne Zähler";
    db.tables.set("day_slips", [-3, -2, -1, 0].map((offset, index) => ({
      user_id: "user-a", tenant_id: "tenant", day_key: shiftDayKey(today, offset),
      data: { html: toParagraphHtml({ id: `old-${index}`, text }), plainText: text },
    })));
    render(view());
    await switchToFlatList();

    // Drei Vortage genügen: Die Frage steht, bevor eine weitere Übernahme passiert.
    // Der Hinweis hängt am geladenen Tageszettel, deshalb warten wir auf ihn.
    expect(await screen.findByText(/abgeleitet aus Vortagen seit/)).toBeInTheDocument();
    // Eine verknüpfte Zeile trägt Quellpfeil und abgeleitetes Alterszeichen nebeneinander.
    fireEvent(window, new CustomEvent(DAY_SLIP_APPEND_EVENT, { detail: {
      text, source: { type: "task", id: "task-1" },
    } }));
    const line = await waitFor(() => {
      const found = screen.getByRole("textbox").querySelector<HTMLElement>('.day-slip-item[data-source-id="task-1"]');
      expect(found).not.toBeNull();
      return found!;
    });
    await waitFor(() => expect(line).toHaveAttribute("data-carry-age", "3"));
    // Ein Neu-Rendern entfernt die Marke; der Observer setzt sie wieder.
    line.removeAttribute("data-carry-age");
    await waitFor(() => expect(line).toHaveAttribute("data-carry-age", "3"));
  });

  it("filtert Zeilen mit Zählern und klappt die Gruppen einzeln ein", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: '<p data-line-id="hot">!! <strong>Rückruf</strong> <em>heute</em></p>' + toParagraphHtml({ id: "more", text: "Lesen" }),
      struckLineIds: ["more"],
      recurringInjected: true,
      dayTemplateInjected: true,
    } }]);
    render(view());

    expect(await screen.findByRole("button", { name: "Alle 2" })).toHaveAttribute("aria-pressed", "true");
    const formattedLine = screen.getByRole("button", { name: "!! Rückruf heute" });
    expect(formattedLine.querySelector("strong")).toHaveTextContent("Rückruf");
    expect(formattedLine.querySelector("em")).toHaveTextContent("heute");
    const urgentGroup = screen.getByText("1 offen").closest("details")!;
    expect(urgentGroup).toHaveAttribute("open");
    fireEvent.click(urgentGroup.querySelector("summary")!);
    expect(urgentGroup).not.toHaveAttribute("open");

    fireEvent.click(screen.getByRole("button", { name: "Offen 1" }));
    expect(screen.queryByRole("button", { name: "Lesen" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Alle 2" }));
    await switchToFlatList();
    expect(screen.getByRole("textbox")).toHaveTextContent("Lesen");
  });

  it("zeigt Termine nur bei Bedarf und übernimmt einen Chip als Zeile", async () => {
    const page = render(view());
    await screen.findByRole("textbox");
    expect(screen.queryByRole("region", { name: "Heutige Termine" })).not.toBeInTheDocument();

    calendar.appointments = ["Teamrunde", "Ausschuss", "Sitzung"].map((title, i) => ({ id: String(i), title, date: new Date(), is_all_day: true } as CalendarEvent));
    page.rerender(view());
    expect(screen.queryByRole("button", { name: "Ganztägig Sitzung" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+1 weiterer" }));
    expect(screen.getByRole("button", { name: "Ganztägig Sitzung" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Ganztägig Teamrunde" }));
    expect(await screen.findByRole("button", { name: "Teamrunde" })).toBeInTheDocument();
  });

  it("zeigt die Kürzel über ein sichtbares ? und verankert sie am ?-Button", async () => {
    render(view());
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());

    const helpButton = screen.getByRole("button", { name: "Kürzelhilfe" });
    fireEvent.click(helpButton);
    const help = await screen.findByRole("dialog", { name: "Befehle im Tageszettel" });
    // Die geöffnete Hilfe gehört zum ?-Button, nicht zum Menü-Trigger.
    expect(helpButton).toHaveAttribute("aria-controls", help.id);
    expect(helpButton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Weitere Optionen" })).toHaveAttribute("aria-expanded", "false");
    expect(help).toHaveTextContent("+ Aufgabe");
    expect(help).toHaveTextContent("~ Notiz");
    expect(help).toHaveTextContent("? Entscheidung");
    expect(help).toHaveTextContent("@Name");
    expect(help).toHaveTextContent(">3.3.");
    expect(help).toHaveTextContent("14:30");
    expect(help).toHaveTextContent("Im Panel");
    expect(help).toHaveTextContent("Kürzelhilfe öffnen");
  });

  it("öffnet die Kürzelhilfe mit ? außerhalb des Editors", async () => {
    render(view());
    const editor = await screen.findByRole("textbox");
    act(() => editor.focus());

    // Im Editor bleibt ? Text und öffnet keine Hilfe.
    fireEvent.keyDown(editor, { key: "?", shiftKey: true });
    expect(screen.queryByRole("dialog", { name: "Befehle im Tageszettel" })).not.toBeInTheDocument();

    const options = screen.getByRole("button", { name: "Weitere Optionen" });
    act(() => options.focus());
    fireEvent.keyDown(options, { key: "?", shiftKey: true });
    const help = await screen.findByRole("dialog", { name: "Befehle im Tageszettel" });
    expect(help).toHaveTextContent("Im Panel");
    expect(help).toHaveTextContent("Kürzelhilfe öffnen (außer im Editor)");
  });

  it("öffnet die Kürzelhilfe am ?-Button und schließt sie mit Escape", async () => {
    render(view());
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Kürzelhilfe" }));

    const help = await screen.findByRole("dialog", { name: "Befehle im Tageszettel" });
    expect(help).toHaveTextContent("Trennlinie");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.keyDown(help, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Befehle im Tageszettel" })).not.toBeInTheDocument();
  });
  it("loads DB content into the actual editor and resets the editor on account switch", async () => {
    db.tables.set("day_slips", [
      { user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "Account A content" }), plainText: "Account A content", recurringInjected: true } },
      { user_id: "user-b", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "b", text: "Account B content" }), plainText: "Account B content", recurringInjected: true } },
    ]);
    const page = render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Account A content"));
    account.userId = "user-b";
    page.rerender(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Account B content"));
    expect(screen.getByRole("textbox")).not.toHaveTextContent("Account A content");
  });
  it("shows the type chip on an appended case and links to the highlighted My Work case", async () => {
    db.tables.set("case_items", [{
      id: "case-1", tenant_id: "tenant", subject: "Anfrage zum Radweg", status: "neu", next_action_label: "Antwort nachhalten",
    }]);
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "Initial" }), plainText: "Initial", recurringInjected: true } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Initial"));
    fireEvent(window, new CustomEvent(DAY_SLIP_APPEND_EVENT, { detail: {
      text: "Vorgang: Bürgeranfrage | Schritt: Antwort nachhalten", source: { type: "case", id: "case-1", nextActionLabel: "Antwort nachhalten" },
    } }));
    // Kein Typ-Emoji mehr vor dem Titel; den Typ zeigt der Chip rechts.
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Vorgang: Bürgeranfrage | Schritt: Antwort nachhalten"));
    expect(screen.getByRole("textbox").textContent).not.toContain("💼");
    const line = screen.getByRole("textbox").querySelector('[data-source-type="case"]');
    expect(line).toHaveAttribute("data-source-id", "case-1");
    // Der Chip ist ein echter Button und öffnet die Vorschau direkt an sich.
    const chip = await screen.findByRole("button", { name: "Vorschau: Vorgang: Bürgeranfrage | Schritt: Antwort nachhalten" });
    expect(chip).toHaveTextContent("Vorgang");
    fireEvent.click(chip);
    expect(window.location.pathname).toBe("/");
    expect(screen.getByRole("dialog", { name: "Vorschau der Verknüpfung" })).toHaveTextContent("Vorgang:");
    expect(await screen.findByText("Vorgang: Anfrage zum Radweg")).toBeVisible();
    expect(screen.getByText("Antwort nachhalten")).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "Öffnen" }));
    expect(window.location.pathname).toBe("/mywork");
    const params = new URLSearchParams(window.location.search);
    expect(params.get("tab")).toBe("cases");
    expect(params.get("caseItemId")).toBe("case-1");
    expect(params.get("highlight")).toBe("case-1");
  });
  it("shows only explicitly completed days in the archive", async () => {
    const openDay = shiftDayKey(today, -3);
    const closedDay = shiftDayKey(today, -2);
    db.tables.set("day_slips", [
      { user_id: "user-a", tenant_id: "tenant", day_key: openDay, data: { html: toParagraphHtml({ id: "open", text: "Open draft" }), plainText: "Open draft" } },
      { user_id: "user-a", tenant_id: "tenant", day_key: closedDay, data: { html: toParagraphHtml({ id: "closed", text: "Explicit report" }), plainText: "Explicit report", completedAt: `${closedDay}T18:00:00Z` } },
    ]);
    render(view());
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    selectPanelOption("Archiv");
    await waitFor(() => expect(screen.getByText("Archiv (nur lesen)")).toBeInTheDocument());
    expect(screen.getByText("Explicit report")).toBeInTheDocument();
    expect(screen.queryByText("Open draft")).not.toBeInTheDocument();
    expect(screen.queryByText(/Nicht explizit abgeschlossen/)).not.toBeInTheDocument();
  });
  it("offers responsibility and due date when a collected line is assigned to a task", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "Prepare briefing" }), plainText: "Prepare briefing", recurringInjected: true } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Prepare briefing"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));
    fireEvent.click(screen.getByTitle("Als Aufgabe"));
    expect(screen.getByText("Zur Erstellung vorgemerkt")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Zuständig"), { target: { value: "colleague" } });
    fireEvent.change(screen.getByLabelText("Fällig am"), { target: { value: "2026-11-10" } });
    expect(screen.getByLabelText("Zuständig")).toHaveValue("colleague");
    expect(screen.getByLabelText("Fällig am")).toHaveValue("2026-11-10");
  });
  it("shows an explicit reopen action and blocks typing on a completed day", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "Finished" }), plainText: "Finished", completedAt: new Date().toISOString(), recurringInjected: true } }]);
    render(view());
    await waitFor(() => expect(screen.getByRole("button", { name: "Tag wieder öffnen" })).toBeInTheDocument());
    await switchToFlatList();
    expect(screen.getByRole("textbox")).toHaveAttribute("contenteditable", "false");
    fireEvent.click(screen.getByRole("button", { name: "Tag wieder öffnen" }));
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveAttribute("contenteditable", "true"));
  });
  it("opens an unfinished past day read-only and returns to today", async () => {
    const yesterday = shiftDayKey(today, -1);
    db.tables.set("day_slips", [
      { user_id: "user-a", tenant_id: "tenant", day_key: yesterday, data: { html: toParagraphHtml({ id: "y", text: "Forgotten point" }), plainText: "Forgotten point" } },
    ]);
    render(view());
    await waitFor(() => expect(screen.getByRole("button", { name: "Vorheriger Tageszettel" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Vorheriger Tageszettel" }));
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Forgotten point"));
    expect(screen.getByRole("textbox")).toHaveAttribute("contenteditable", "false");
    expect(screen.getByRole("status")).toHaveTextContent(/Nicht abgeschlossen/);
    fireEvent.click(screen.getByRole("button", { name: "Heute" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Heute" })).not.toBeInTheDocument());
  });

  it("restores a deleted line through the undo action", async () => {
    const undoSpy = vi.spyOn(notify, "undoable");
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "Disposable" }), plainText: "Disposable", recurringInjected: true } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Disposable"));
    fireEvent.contextMenu(screen.getByRole("textbox").querySelector('[data-line-id="a"]')!);
    fireEvent.click(screen.getByText("Löschen"));
    await waitFor(() => expect(screen.getByRole("textbox")).not.toHaveTextContent("Disposable"));
    // Das Panel meldet über notify.undoable; dessen Toast trägt die Rückgängig-Handlung.
    const undo = undoSpy.mock.calls.at(-1)!;
    expect(undo[0]).toBe("Zeile gelöscht");
    act(() => undo[1]?.onUndo?.());
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Disposable"));
    undoSpy.mockRestore();
  });

  it("marks the chosen triage target as pressed for assistive technology", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "Prepare briefing" }), plainText: "Prepare briefing", recurringInjected: true } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Prepare briefing"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));
    expect(screen.getByRole("button", { name: "Als Notiz" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Als Notiz" }));
    expect(screen.getByRole("button", { name: "Als Notiz" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Als Aufgabe" })).toHaveAttribute("aria-pressed", "false");
  });

  it("übernimmt getippte Kürzel beim Öffnen der Zuordnung", async () => {
    const due = shiftDayKey(today, 3);
    const line = `+ Prepare briefing @Kollegin >${due}`;
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: line }), plainText: line, recurringInjected: true } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Prepare briefing"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));
    expect(screen.getByRole("button", { name: "Als Aufgabe" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Zur Erstellung vorgemerkt")).toBeInTheDocument();
    expect(screen.getByLabelText("Zuständig")).toHaveValue("colleague");
    expect(screen.getByLabelText("Fällig am")).toHaveValue(due);
  });

  it("übernimmt das Entscheidungs-Kürzel und lässt es weiterhin umstellen", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "? Zustimmen?" }), plainText: "? Zustimmen?", recurringInjected: true } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Zustimmen?"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));
    expect(screen.getByRole("button", { name: "Als Entscheidung" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Als Notiz" }));
    expect(screen.getByRole("button", { name: "Als Notiz" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Als Entscheidung" })).toHaveAttribute("aria-pressed", "false");
  });

  it("toggles a line's done state into the stored content", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "Click me" }), plainText: "Click me", recurringInjected: true } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Click me"));
    const line = screen.getByRole("textbox").querySelector('p[data-line-id="a"]')!;
    fireEvent.click(line, { clientX: 0 });
    await waitFor(() => expect(line).toHaveAttribute("data-done", "true"));
    fireEvent.click(line, { clientX: 0 });
    await waitFor(() => expect(line).toHaveAttribute("data-done", "false"));
  });

  it("shows done and assigned lines in the archive and searches it", async () => {
    const newerDay = shiftDayKey(today, -2);
    const olderDay = shiftDayKey(today, -1);
    db.tables.set("day_slips", [
      { user_id: "user-a", tenant_id: "tenant", day_key: newerDay, data: {
        html: '<p data-line-id="done" data-done="true">Abgehakter Punkt</p><p data-line-id="task">Aufgabe Punkt</p><p data-line-id="open">Offener Punkt</p>',
        plainText: "Abgehakter Punkt", completedAt: `${newerDay}T18:00:00Z`,
        resolved: [{ lineId: "task", text: "Aufgabe Punkt", target: "task" }],
      } },
      { user_id: "user-a", tenant_id: "tenant", day_key: olderDay, data: { html: toParagraphHtml({ id: "old", text: "Alter Archivtag" }), plainText: "Alter Archivtag", completedAt: `${olderDay}T18:00:00Z` } },
    ]);
    render(view());
    await waitFor(() => expect(screen.getByRole("button", { name: "Weitere Optionen" })).toBeInTheDocument());
    selectPanelOption("Archiv");
    await waitFor(() => expect(screen.getByText("Abgehakter Punkt")).toBeInTheDocument());
    expect(screen.getByText("erledigt")).toBeInTheDocument();
    expect(screen.getByText("zugewiesen: Aufgabe")).toBeInTheDocument();
    expect(screen.getAllByText("offen")).toHaveLength(2);
    expect(screen.getByText(/1 erledigt · 1 zugewiesen · 1 offen/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Archiv durchsuchen"), { target: { value: "Alter" } });
    expect(screen.queryByText("Abgehakter Punkt")).not.toBeInTheDocument();
    expect(screen.getByText("Alter Archivtag")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Archiv durchsuchen"), { target: { value: "gibtesnicht" } });
    expect(screen.getByText(/Kein abgeschlossener Tag passt/)).toBeInTheDocument();
  });

  it("navigates archive days and opens the chosen date read-only", async () => {
    const newerDay = shiftDayKey(today, -2);
    const olderDay = shiftDayKey(today, -1);
    db.tables.set("day_slips", [
      { user_id: "user-a", tenant_id: "tenant", day_key: newerDay, data: { html: toParagraphHtml({ id: "new", text: "Neuer Tag" }), plainText: "Neuer Tag", completedAt: `${newerDay}T18:00:00Z` } },
      { user_id: "user-a", tenant_id: "tenant", day_key: olderDay, data: { html: toParagraphHtml({ id: "old", text: "Älterer Tag" }), plainText: "Älterer Tag", completedAt: `${olderDay}T18:00:00Z` } },
    ]);
    render(view());
    await waitFor(() => expect(screen.getByRole("button", { name: "Weitere Optionen" })).toBeInTheDocument());
    selectPanelOption("Archiv");
    await waitFor(() => expect(screen.getByText("Neuer Tag")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Nächster Archivtag" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Vorheriger Archivtag" }));
    expect(screen.getByRole("button", { name: "Nächster Archivtag" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Archivdatum"), { target: { value: olderDay } });
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Älterer Tag"));
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveAttribute("contenteditable", "false"));
  });

  it("löscht die kontoungebundene Altkopie erst nach bestätigter Speicherung", async () => {
    localStorage.setItem("day-slip-v2", JSON.stringify({ "2026-01-05": { html: toParagraphHtml({ id: "old", text: "Alter Zettel" }), plainText: "Alter Zettel" } }));
    localStorage.setItem("day-slip-recurring-v2", JSON.stringify(["Postfach leeren"]));
    render(view());
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    selectPanelOption("Einstellungen");

    fireEvent.click(await screen.findByRole("button", { name: "Kontoungebundene Altkopie prüfen" }));
    const confirm = await screen.findByRole("button", { name: /übernehmen und Altkopie löschen/ });

    // Fehlgeschlagene Speicherung darf die ungebundene Kopie nicht vernichten.
    db.failures.set("day_slips:upsert", { message: "offline" });
    fireEvent.click(confirm);
    await waitFor(() => expect(localStorage.getItem("day-slip-v2")).not.toBeNull());

    db.failures.clear();
    fireEvent.click(confirm);
    await waitFor(() => expect(localStorage.getItem("day-slip-v2")).toBeNull());
    expect(localStorage.getItem("day-slip-recurring-v2")).toBeNull();
  });
  it("bleibt offline mit dem lokalen Stand benutzbar und bietet den Abgleich erneut an", async () => {
    db.failures.set("day_slips:select", { message: "Network unavailable" });
    render(view());

    // Offline-first: Der Zettel ist bearbeitbar, der fehlende Abgleich bleibt sichtbar.
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    expect(screen.getByText("Network unavailable")).toBeInTheDocument();
    expect(screen.getByText("Serverabgleich ausstehend")).toBeInTheDocument();

    db.failures.clear();
    fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() => expect(screen.queryByText("Network unavailable")).not.toBeInTheDocument());

    // Nach erfolgreichem Abgleich ist die Einstellungsoberfläche wieder bedienbar.
    selectPanelOption("Einstellungen");
    expect(await screen.findByLabelText("Neuer wiederkehrender Punkt")).toBeEnabled();
  });
  it("lädt ältere Archivtage erst auf Anforderung nach", async () => {
    const older = shiftDayKey(today, -70);
    db.tables.set("day_slips", [{
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: older,
      revision: 1,
      data: {
        schemaVersion: 2,
        html: toParagraphHtml({ id: "old-line", text: "Alter Beschluss" }),
        plainText: "Alter Beschluss",
        struckLineIds: ["old-line"],
        completedAt: new Date(`${older}T18:00:00`).toISOString(),
      },
    }]);
    render(view());
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    selectPanelOption("Archiv");

    // Der Tag liegt außerhalb des Arbeitsfensters und ist deshalb noch nicht im Archiv.
    expect(await screen.findByRole("button", { name: "Ältere Tage laden" })).toBeInTheDocument();
    expect(screen.queryByText("Alter Beschluss")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ältere Tage laden" }));
    await waitFor(() => expect(screen.getByText("Alter Beschluss")).toBeInTheDocument());
  });
  it("gliedert den Tagesabschluss in Fristen, Zusagen, Aufgaben und Unzugeordnetes", async () => {
    db.tables.set("day_slips", [{
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: today,
      data: {
        html: [
          toParagraphHtml({ id: "d", text: "Frist im Vorgang" }),
          toParagraphHtml({ id: "p", text: "+ Rückruf @Kollegin" }),
          toParagraphHtml({ id: "t", text: "Aufgabe aus der Liste" }),
          toParagraphHtml({ id: "u", text: "Einfach gesammelt" }),
        ].join(""),
        plainText: "Frist im Vorgang\n+ Rückruf @Kollegin\nAufgabe aus der Liste\nEinfach gesammelt",
        resolved: [
          { lineId: "d", text: "Frist im Vorgang", target: "task", taskOptions: { assignedTo: "user-a", dueDate: today } },
          { lineId: "p", text: "Rückruf", target: "task", taskOptions: { assignedTo: "colleague" } },
          { lineId: "t", text: "Aufgabe aus der Liste", target: "task", taskOptions: { assignedTo: "user-a" } },
        ],
        struckLineIds: ["d", "p", "t"],
        recurringInjected: true,
        dayTemplateInjected: true,
      },
    }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Frist im Vorgang"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));
    expect(await screen.findByText(/Fristen heute/)).toBeInTheDocument();
    expect(screen.getByText(/Zusagen an andere/)).toBeInTheDocument();
    expect(screen.getByText(/Offene Aufgaben/)).toBeInTheDocument();
    expect(screen.getByText(/Unzugeordnete Einträge/)).toBeInTheDocument();
    expect(screen.getByText("Zusage an Kollegin")).toBeInTheDocument();
    expect(screen.getByText("1 Eintrag noch offen – was soll damit passieren?")).toBeInTheDocument();
  });
  it("schließt nicht still, solange offene Punkte aus Vortagen ungeprüft sind", async () => {
    const yesterday = shiftDayKey(today, -1);
    db.tables.set("day_slips", [
      { user_id: "user-a", tenant_id: "tenant", day_key: yesterday, data: { html: toParagraphHtml({ id: "old", text: "Alter offener Punkt" }), plainText: "Alter offener Punkt" } },
      { user_id: "user-a", tenant_id: "tenant", day_key: today, data: { html: toParagraphHtml({ id: "a", text: "Heute erledigt" }), plainText: "Heute erledigt", struckLineIds: ["a"], recurringInjected: true } },
    ]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Heute erledigt"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));

    // Der Abschluss bleibt offen, bis die Vortagspunkte übernommen oder bewusst bestätigt sind.
    expect(await screen.findByText("1 offener Punkt aus Vortagen")).toBeInTheDocument();
    expect(screen.getByText("Alter offener Punkt")).toBeInTheDocument();
    expect(notifications.toast.info).toHaveBeenCalled();
    expect(db.tables.get("day_slips")!.find(row => row.day_key === today)!.data.completedAt).toBeUndefined();

    fireEvent.click(screen.getByLabelText("Geprüft – ohne Übernahme abschließen"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));
    await waitFor(() => expect(db.tables.get("day_slips")!.find(row => row.day_key === today)!.data.completedAt).toEqual(expect.any(String)));
  });

  it("fokussiert beim ausdrücklichen Öffnen die erste Zeile und gibt den Fokus an den Auslöser zurück", async () => {
    localStorage.setItem("day-slip-panel-open", "false");
    // Ein leerer Tag: Der leere Editor ist sichtbar, nicht die gruppierte Liste.
    render(view());
    const trigger = await screen.findByRole("button", { name: "Tageszettel öffnen (Strg+Alt+J)" });

    fireEvent.click(trigger);
    const editor = await screen.findByRole("textbox");
    await waitFor(() => expect(editor).toHaveFocus());

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("textbox")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Tageszettel öffnen (Strg+Alt+J)" })).toHaveFocus());
  });

  it("fokussiert bei vorhandenen Zeilen die erste sichtbare Listenzeile", async () => {
    localStorage.setItem("day-slip-panel-open", "false");
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "first", text: "Erste Listenzeile" }),
      plainText: "Erste Listenzeile",
      recurringInjected: true,
    } }]);
    render(view());
    fireEvent.click(await screen.findByRole("button", { name: "Tageszettel öffnen (Strg+Alt+J)" }));

    // Die gruppierte Liste verdeckt den Editor; der Fokus gehört der sichtbaren Zeile.
    const firstLine = await screen.findByRole("button", { name: "Erste Listenzeile" });
    await waitFor(() => expect(firstLine).toHaveFocus());
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("behandelt das schwebende Panel als Dialog und schließt es mit Escape", async () => {
    render(view());
    const panel = await screen.findByRole("dialog", { name: "Tageszettel" });
    expect(panel).toHaveAttribute("aria-modal", "true");
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tageszettel" })).not.toBeInTheDocument());
  });

  it("fängt Tab im schwebenden Dialog und lässt Escape weiterhin schließen", async () => {
    render(view());
    const panel = await screen.findByRole("dialog", { name: "Tageszettel" });
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    const buttons = within(panel).getAllByRole("button");
    const first = buttons[0];
    const last = buttons[buttons.length - 1];

    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();

    // Die Fokusfalle ändert Escape nicht; der Zettel schließt weiterhin.
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Tageszettel" })).not.toBeInTheDocument());
  });

  it("öffnet das Zeilenmenü mit Shift+F10 und gibt den Fokus mit Escape zurück", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "menu-line", text: "Rückruf" }),
      plainText: "Rückruf",
      recurringInjected: true,
    } }]);
    render(view());
    // Die gruppierte Liste zeigt die Zeile; sie muss nicht erst flach geklappt werden.
    const line = await screen.findByRole("button", { name: "Rückruf" });
    act(() => line.focus());

    // Das vorhandene Menü öffnet an der fokussierten Zeile; die erste Aktion
    // bekommt den Fokus, ohne dass eine neue Aktion hinzukommt.
    fireEvent.keyDown(line, { key: "F10", shiftKey: true });
    const menu = await screen.findByRole("menu", { name: "Zeilenbefehle" });
    const first = within(menu).getAllByRole("menuitem")[0];
    await waitFor(() => expect(first).toHaveFocus());
    expect(first).toHaveTextContent("Als Aufgabe erstellen");

    fireEvent.keyDown(first, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu", { name: "Zeilenbefehle" })).not.toBeInTheDocument());
    await waitFor(() => expect(line).toHaveFocus());
  });

  it("fügt über das Zeilenmenü eine neue Zeile direkt darunter ein", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "a", text: "Erster Punkt" }) + toParagraphHtml({ id: "b", text: "Zweiter Punkt" }),
      plainText: "Erster Punkt\nZweiter Punkt",
      recurringInjected: true,
    } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Erster Punkt"));
    const first = screen.getByRole("textbox").querySelector<HTMLElement>('[data-line-id="a"]');
    fireEvent.contextMenu(first!);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Neue Zeile darunter" }));

    await waitFor(() => expect(screen.getByRole("textbox").querySelectorAll("p")).toHaveLength(3));
    const ids = Array.from(screen.getByRole("textbox").querySelectorAll<HTMLElement>("p")).map(node => node.dataset.lineId);
    expect(ids[0]).toBe("a");
    expect(ids[2]).toBe("b");
  });

  it("legt eine neue Zeile aus der gruppierten Liste an, ohne die Ansicht zu wechseln", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "stay-line", text: "Rückruf" }),
      plainText: "Rückruf",
      recurringInjected: true,
    } }]);
    render(view());
    fireEvent.click(await screen.findByRole("button", { name: "Neue Zeile schreiben" }));

    // Der Editor erscheint nur für die neue Zeile; die gruppierte Ansicht bleibt gewählt.
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Rückruf" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gruppierte Liste anzeigen" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Flache Liste anzeigen" })).not.toBeInTheDocument();
  });

  it("markiert nach dem Zurückkehren aus dem Editor die Ausgangszeile", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "return-line", text: "Rückruf" }),
      plainText: "Rückruf",
      recurringInjected: true,
    } }]);
    render(view());
    const listLine = await screen.findByRole("button", { name: "Rückruf" });
    fireEvent.click(listLine);
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Rückruf"));

    // Zurück in die gruppierte Liste: die Ausgangszeile wird kurz markiert.
    fireEvent.click(screen.getByRole("button", { name: "Gruppierte Liste anzeigen" }));
    const returned = await screen.findByRole("button", { name: "Rückruf" });
    await waitFor(() => expect(returned.className).toContain("ring-2"));
  });

  it("markiert nach dem Zurückkehren aus der Triage die Ausgangszeile", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "triage-return", text: "Rückruf" }),
      plainText: "Rückruf",
      recurringInjected: true,
    } }]);
    render(view());
    await screen.findByRole("button", { name: "Rückruf" });
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));
    const triageLine = await screen.findByLabelText("Eintrag: Rückruf");
    await waitFor(() => expect(triageLine).toHaveFocus());

    fireEvent.keyDown(triageLine, { key: "Escape" });
    await waitFor(() => expect(screen.queryByLabelText("Eintrag: Rückruf")).not.toBeInTheDocument());
    const returned = screen.getByRole("button", { name: "Rückruf" });
    await waitFor(() => expect(returned.className).toContain("ring-2"));
  });

  it("öffnet das Zeilenmenü mit Shift+F10 auch für die fokussierte Editorzeile", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "editor-line", text: "Rückruf" }),
      plainText: "Rückruf",
      recurringInjected: true,
    } }]);
    render(view());
    // Zuerst die gruppierte Liste abwarten, dann flach klappen: Nur dort ist
    // der Editor mit der Zeile sichtbar und die Auswahl kann gesetzt werden.
    await screen.findByRole("button", { name: "Rückruf" });
    await switchToFlatList();
    const editor = await screen.findByRole("textbox");
    await waitFor(() => expect(editor).toHaveTextContent("Rückruf"));
    const item = editor.querySelector<HTMLElement>('.day-slip-item[data-line-id="editor-line"]');
    expect(item).not.toBeNull();

    act(() => editor.focus());
    const range = document.createRange();
    range.selectNodeContents(item!);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    fireEvent.keyDown(editor, { key: "F10", shiftKey: true });

    const menu = await screen.findByRole("menu", { name: "Zeilenbefehle" });
    await waitFor(() => expect(within(menu).getAllByRole("menuitem")[0]).toHaveFocus());
    fireEvent.keyDown(within(menu).getAllByRole("menuitem")[0], { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu", { name: "Zeilenbefehle" })).not.toBeInTheDocument());
    await waitFor(() => expect(editor).toHaveFocus());
  });

  it("hält den Tastaturfokus nach einer Triage-Zuweisung beim nächsten Eintrag", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "first", text: "Erster Punkt" }) + toParagraphHtml({ id: "second", text: "Zweiter Punkt" }),
      plainText: "Erster Punkt\nZweiter Punkt",
      recurringInjected: true,
    } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Erster Punkt"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));

    const first = screen.getByLabelText("Eintrag: Erster Punkt");
    await waitFor(() => expect(first).toHaveFocus());
    fireEvent.keyDown(first, { key: "ArrowRight" });
    fireEvent.keyDown(first, { key: "Enter" });

    // Die zugewiesene Zeile verlässt die Tastaturliste; der nächste Eintrag
    // übernimmt den Fokus, und das gewählte Ziel bleibt ausgewählt.
    const second = screen.getByLabelText("Eintrag: Zweiter Punkt");
    await waitFor(() => expect(second).toHaveFocus());
    expect(screen.queryByLabelText("Eintrag: Erster Punkt")).not.toBeInTheDocument();
    fireEvent.keyDown(second, { key: "Enter" });
    await waitFor(() => expect(screen.queryByLabelText("Eintrag: Zweiter Punkt")).not.toBeInTheDocument());
    expect(screen.getAllByText("Zur Erstellung vorgemerkt")).toHaveLength(2);
  });

  it("lässt Escape auf einem Triage-Ziel-Button nur eine Ebene zurückgehen", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today, data: {
      html: toParagraphHtml({ id: "triage", text: "Bericht prüfen" }),
      plainText: "Bericht prüfen",
      recurringInjected: true,
    } }]);
    render(view());
    await switchToFlatList();
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveTextContent("Bericht prüfen"));
    fireEvent.click(screen.getByRole("button", { name: /Tag abschließen/ }));

    const row = screen.getByLabelText("Eintrag: Bericht prüfen");
    await waitFor(() => expect(row).toHaveFocus());
    fireEvent.keyDown(row, { key: "ArrowRight" });
    const target = screen.getByRole("button", { name: "Als Notiz" });
    act(() => target.focus());

    // Erste Ebene: Ziel löschen, Triage und Leiste bleiben offen.
    fireEvent.keyDown(target, { key: "Escape" });
    expect(screen.getByText(/noch keines/)).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Tageszettel" })).toBeInTheDocument();

    // Zweite Ebene: Triage schließen, die Tageszettel-Leiste bleibt offen.
    fireEvent.keyDown(target, { key: "Escape" });
    await waitFor(() => expect(screen.queryByLabelText("Eintrag: Bericht prüfen")).not.toBeInTheDocument());
    expect(screen.getByRole("dialog", { name: "Tageszettel" })).toBeInTheDocument();
  });

  it("lässt den Zettel offen, wenn Escape nur die Befehlshilfe schließt", async () => {
    render(view());
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Kürzelhilfe" }));
    const help = await screen.findByRole("dialog", { name: "Befehle im Tageszettel" });

    fireEvent.keyDown(help, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Befehle im Tageszettel" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });
});
