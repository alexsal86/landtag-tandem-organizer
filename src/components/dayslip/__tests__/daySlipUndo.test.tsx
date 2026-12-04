import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { useDaySlipStore } from "../hooks/useDaySlipStore";
import { useDaySlipDayClose } from "../hooks/useDaySlipDayClose";
import { useDaySlipLineContextMenu } from "../hooks/useDaySlipLineContextMenu";
import { toDayKey, toParagraphHtml, type DaySlipDayData } from "../dayslipTypes";
import { shiftDayKey } from "../daySlipNavigation";
import type { DaySlipCloseOverview } from "../daySlipCloseOverview";
import type { createBackend } from "./backend";

vi.mock("@/integrations/supabase/client", async () => {
  const { createBackend } = await import("./backend");
  return { supabase: createBackend() };
});
vi.mock("@/lib/notify", () => ({
  notify: { success: vi.fn(), info: vi.fn(), error: vi.fn(), undoable: vi.fn() },
}));

const db = supabase as unknown as ReturnType<typeof createBackend>;
const today = () => toDayKey(new Date());
const undoable = vi.mocked(notify.undoable);

function queryWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function openStore() {
  const hook = renderHook(() => useDaySlipStore("user-a", "tenant"), { wrapper: queryWrapper() });
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook;
}

const emptyOverview: DaySlipCloseOverview = {
  deadlines: [],
  promises: [],
  tasks: [],
  unassigned: [],
  followUps: [],
  assigned: [],
  archived: [],
  openToday: 0,
  earlierFollowUps: [],
  earlierOpen: [],
  requiresAcknowledgement: false,
};

beforeEach(() => {
  db.reset();
  localStorage.clear();
  vi.clearAllMocks();
  Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
});

describe("Rückgängig auf dem Tageszettel", () => {
  it("nimmt ein Häkchen über die Meldung zurück", async () => {
    const data: DaySlipDayData = {
      html: toParagraphHtml({ id: "line-1", text: "Rückruf" }),
      plainText: "Rückruf",
      struckLineIds: [],
    };
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data }]);
    const { result } = await openStore();

    act(() => result.current.toggleStrike("line-1"));
    expect(result.current.todayData.struckLineIds).toContain("line-1");
    expect(undoable).toHaveBeenCalledWith("Zeile abgehakt", expect.objectContaining({ duration: 6000 }));

    const options = undoable.mock.calls.at(-1)?.[1];
    await act(async () => { await options?.onUndo?.(); });
    expect(result.current.todayData.struckLineIds).not.toContain("line-1");
  });

  it("stellt eine gelöschte Zeile über die Meldung wieder her", async () => {
    const removed = { lineId: "line-1", text: "Rückruf", html: "<p>Rückruf</p>", index: 0, struck: false };
    const restoreLine = vi.fn();
    const { result } = renderHook(() => useDaySlipLineContextMenu({
      struckLineIds: [],
      deleteLine: () => removed,
      restoreLine,
      createFromLine: async () => true,
      toggleStrike: vi.fn(),
      toggleResolveLine: vi.fn(),
      startTask: vi.fn(),
    }), { wrapper: MemoryRouter });

    act(() => result.current.open({ x: 10, y: 20, lineId: "line-1", text: "Rückruf" }));
    act(() => result.current.remove());

    expect(undoable).toHaveBeenCalledWith("Zeile gelöscht", expect.objectContaining({ description: "Rückruf" }));
    const options = undoable.mock.calls.at(-1)?.[1];
    act(() => options?.onUndo?.());
    expect(restoreLine).toHaveBeenCalledWith(removed);
  });

  it("nimmt eine unveränderte Übernahme über die Meldung zurück", async () => {
    const before = shiftDayKey(today(), -1);
    db.tables.set("day_slips", [{
      user_id: "user-a", tenant_id: "tenant", day_key: before,
      data: { html: toParagraphHtml({ id: "old", text: "Alter Punkt" }), plainText: "Alter Punkt" },
    }]);
    const { result } = await openStore();

    act(() => result.current.carryOver());
    expect(result.current.todayData.html).toContain("Alter Punkt");
    expect(undoable).toHaveBeenCalledWith("Zeilen übernommen", expect.objectContaining({ duration: 8000 }));

    const options = undoable.mock.calls.at(-1)?.[1];
    await act(async () => { await options?.onUndo?.(); });
    expect(result.current.todayData.html).not.toContain("Alter Punkt");
    expect(result.current.store[before]?.carriedTo?.old).toBeUndefined();
  });

  it("nimmt eine unveränderte Verschiebung über die Meldung zurück", async () => {
    const target = shiftDayKey(today(), 1);
    db.tables.set("day_slips", [{
      user_id: "user-a", tenant_id: "tenant", day_key: today(),
      data: { html: toParagraphHtml({ id: "move", text: "Bericht" }), plainText: "Bericht" },
    }]);
    const { result } = await openStore();

    act(() => { expect(result.current.moveLineToDay("move", "Bericht", target)).toBe(true); });
    expect(result.current.store[target].html).toContain("Bericht");
    expect(undoable).toHaveBeenCalledWith("Zeile verschoben", expect.anything());

    const options = undoable.mock.calls.at(-1)?.[1];
    await act(async () => { await options?.onUndo?.(); });
    expect(result.current.store[target].html).not.toContain("Bericht");
    expect(result.current.todayData.html).toContain("Bericht");
    expect(result.current.todayData.carriedTo).toBeUndefined();
  });

  it("nimmt unveränderte automatische Vorlagen zurück und behält die Tagesentscheidung", async () => {
    db.tables.set("user_preferences", [{
      user_id: "user-a", tenant_id: "tenant", key: "dayslip_settings_v3",
      value: { recurringItems: [{ id: "r", text: "Postfach leeren", weekday: "all" }] },
    }]);
    const { result } = await openStore();

    await waitFor(() => expect(result.current.todayData.html).toContain("Postfach leeren"));
    const options = undoable.mock.calls.find(call => call[0] === "Automatisch übernommen")?.[1];
    expect(options).toBeDefined();

    await act(async () => { await options?.onUndo?.(); });
    expect(result.current.todayData.html).not.toContain("Postfach leeren");
    // Die Entscheidung für heute bleibt: Der Effekt fügt die Vorlage nicht erneut ein.
    expect(result.current.todayData.recurringInjected).toBe(true);
  });

  it("öffnet einen abgeschlossenen Tag über die Meldung wieder", async () => {
    const onReopen = vi.fn();
    const onClose = vi.fn();
    const { result } = renderHook(() => useDaySlipDayClose({
      ready: true,
      isProcessing: false,
      resolveMode: false,
      setResolveMode: vi.fn(),
      unresolvedCount: 0,
      openLines: [],
      todayKey: today(),
      todayData: { html: "", plainText: "", struckLineIds: [] },
      overview: emptyOverview,
      toggleResolveLine: vi.fn(),
      moveLineToDay: vi.fn(() => true),
      attachToAppointment: vi.fn(() => true),
      completeDay: async () => true,
      createFromLine: async () => true,
      userId: "user-a",
      users: [],
      onClose,
      onReopen,
    }));

    await act(async () => { await result.current.requestCompleteDay(); });

    expect(onClose).toHaveBeenCalled();
    expect(undoable).toHaveBeenCalledWith("Tag abgeschlossen", expect.objectContaining({ duration: 8000 }));
    const options = undoable.mock.calls.at(-1)?.[1];
    await act(async () => { await options?.onUndo?.(); });
    expect(onReopen).toHaveBeenCalled();
  });
});
