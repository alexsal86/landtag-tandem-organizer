import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { supabase } from "@/integrations/supabase/client";
import { GlobalDaySlipPanel } from "../GlobalDaySlipPanel";
import { toDayKey, toParagraphHtml } from "../dayslipTypes";
import { shiftDayKey } from "../daySlipNavigation";
import type { createBackend } from "./backend";

const account = vi.hoisted(() => ({ userId: "user-a" }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: account.userId } }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: { id: "tenant" } }) }));
vi.mock("@/hooks/useTenantUsers", () => ({ useTenantUsers: () => ({ users: [{ id: "colleague", display_name: "Kollegin" }] }) }));
vi.mock("@/integrations/supabase/client", async () => {
  const { createBackend } = await import("./backend");
  return { supabase: createBackend() };
});
vi.mock("@/components/lexical/FloatingTextFormatToolbar", () => ({ default: () => null }));
vi.mock("sonner", () => {
  const toast = vi.fn();
  return { toast: Object.assign(toast, { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn(), loading: vi.fn(), dismiss: vi.fn(), promise: vi.fn() }) };
});

const db = supabase as unknown as ReturnType<typeof createBackend>;
const today = toDayKey(new Date());

beforeEach(() => {
  db.reset();
  localStorage.clear();
  account.userId = "user-a";
  window.history.replaceState(null, "", "/");
  localStorage.setItem("day-slip-panel-open", "true");
});

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const view = () => <QueryClientProvider client={queryClient}><BrowserRouter><GlobalDaySlipPanel /></BrowserRouter></QueryClientProvider>;

describe("Tageszettel-Suche im Panel", () => {
  it("findet einen alten Tag außerhalb des Arbeitsfensters und springt zur Zeile", async () => {
    const oldDay = shiftDayKey(today, -90);
    db.tables.set("day_slips", [{
      user_id: "user-a", tenant_id: "tenant", day_key: oldDay, revision: 4,
      data: {
        schemaVersion: 2,
        html: toParagraphHtml({ id: "old-line", text: "Ausschuss Beschluss" }),
        plainText: "Ausschuss Beschluss",
        struckLineIds: ["old-line"],
        completedAt: `${oldDay}T18:00:00`,
      },
    }]);
    render(view());
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Suche anzeigen" }));
    fireEvent.change(await screen.findByLabelText("Tageszettel durchsuchen"), { target: { value: "aussch" } });

    // Der Tag liegt außerhalb des 45-Tage-Fensters und kommt aus der Datenbanksuche.
    const jump = await screen.findByRole("button", { name: "Zur Zeile springen: Ausschuss Beschluss" });
    fireEvent.click(jump);

    await waitFor(() => {
      const editor = screen.getByRole("textbox");
      expect(editor).toHaveTextContent("Ausschuss Beschluss");
      expect(editor).toHaveAttribute("contenteditable", "false");
    });
    const line = document.querySelector('[data-line-id="old-line"]')!;
    expect(line).not.toBeNull();
    await waitFor(() => expect(line.className).toContain("ring-2"));
  });

  it("markiert nach dem Schließen der Suche die Ausgangszeile", async () => {
    db.tables.set("day_slips", [{
      user_id: "user-a", tenant_id: "tenant", day_key: today,
      data: { html: toParagraphHtml({ id: "search-return", text: "Ausschuss Beschluss" }), plainText: "Ausschuss Beschluss", recurringInjected: true },
    }]);
    render(view());
    await screen.findByRole("button", { name: "Ausschuss Beschluss" });
    fireEvent.click(screen.getByRole("button", { name: "Suche anzeigen" }));
    fireEvent.change(await screen.findByLabelText("Tageszettel durchsuchen"), { target: { value: "aussch" } });
    const hit = await screen.findByRole("button", { name: "Zur Zeile springen: Ausschuss Beschluss" });
    act(() => hit.focus());

    // Die Suche schließen, ohne den Treffer zu öffnen: Die Ausgangszeile wird markiert.
    fireEvent.click(screen.getByRole("button", { name: "Suche anzeigen" }));
    const returned = await screen.findByRole("button", { name: "Ausschuss Beschluss" });
    await waitFor(() => expect(returned.className).toContain("ring-2"));
  });

  it("filtert Treffer nach Zeitraum, Status und Entität", async () => {
    const newer = shiftDayKey(today, -2);
    const older = shiftDayKey(today, -4);
    db.tables.set("day_slips", [
      {
        user_id: "user-a", tenant_id: "tenant", day_key: newer,
        data: {
          html: toParagraphHtml({ id: "task", text: "Ausschuss Aufgabe", source: { type: "task", id: "task-1" } })
            + toParagraphHtml({ id: "open", text: "Ausschuss offen" }),
          plainText: "Ausschuss Aufgabe\nAusschuss offen",
          struckLineIds: ["task"],
          resolved: [{ lineId: "task", text: "Ausschuss Aufgabe", target: "task" }],
        },
      },
      {
        user_id: "user-a", tenant_id: "tenant", day_key: older,
        data: { html: toParagraphHtml({ id: "old", text: "Ausschuss alt" }), plainText: "Ausschuss alt" },
      },
    ]);
    render(view());
    await waitFor(() => expect(screen.getByRole("textbox")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Suche anzeigen" }));
    fireEvent.change(await screen.findByLabelText("Tageszettel durchsuchen"), { target: { value: "ausschuss" } });
    await screen.findByRole("button", { name: "Zur Zeile springen: Ausschuss Aufgabe" });

    // Status: nur die zugewiesene Zeile bleibt.
    fireEvent.change(screen.getByLabelText("Status filtern"), { target: { value: "assigned" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Zur Zeile springen: Ausschuss offen" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Zur Zeile springen: Ausschuss Aufgabe" })).toBeInTheDocument();

    // Entität: nur Zeilen mit dieser Verknüpfung.
    fireEvent.change(screen.getByLabelText("Status filtern"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Entität filtern"), { target: { value: "task" } });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Zur Zeile springen: Ausschuss alt" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Zur Zeile springen: Ausschuss Aufgabe" })).toBeInTheDocument();

    // Zeitraum: bis zum älteren Tag, sodass der neuere herausfällt.
    fireEvent.change(screen.getByLabelText("Entität filtern"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Suchzeitraum bis"), { target: { value: older } });
    await screen.findByRole("button", { name: "Zur Zeile springen: Ausschuss alt" });
    expect(screen.queryByRole("button", { name: "Zur Zeile springen: Ausschuss offen" })).not.toBeInTheDocument();
  });
});
