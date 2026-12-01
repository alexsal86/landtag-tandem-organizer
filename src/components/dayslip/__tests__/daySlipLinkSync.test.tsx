import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { supabase } from "@/integrations/supabase/client";
import { useDaySlipStore } from "../hooks/useDaySlipStore";
import { toDayKey, toParagraphHtml } from "../dayslipTypes";
import { loadLinkedStates } from "../daySlipLinkStates";
import type { createBackend } from "./backend";

vi.mock("@/integrations/supabase/client", async () => {
  const { createBackend } = await import("./backend");
  return { supabase: createBackend() };
});
const db = supabase as unknown as ReturnType<typeof createBackend>;
const today = () => toDayKey(new Date());

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);

beforeEach(() => {
  db.reset();
  localStorage.clear();
  Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
});

async function openStore() {
  const hook = renderHook(() => useDaySlipStore("user-a", "tenant"), { wrapper });
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook;
}

describe("Serverstand verknüpfter Zeilen", () => {
  it("liest nur den eigenen Mandanten und meldet fehlende Zeilen als gelöscht", async () => {
    db.tables.set("tasks", [
      { id: "t1", tenant_id: "tenant", status: "completed", due_date: "2026-12-05" },
      { id: "t2", tenant_id: "anderes-buero", status: "open", due_date: "2026-12-05" },
    ]);
    db.tables.set("case_items", [{ id: "c1", tenant_id: "tenant", status: "erledigt", next_action_label: "Nachfassen" }]);

    const { states } = await loadLinkedStates({
      userId: "user-a",
      tenantId: "tenant",
      ids: { task: ["t1", "t2", "t9"], note: [], case: ["c1"], decision: [] },
    });

    expect(states.get("task:t1")).toMatchObject({ state: "done", dueDay: "2026-12-05" });
    expect(states.get("task:t2")?.state).toBe("deleted");
    expect(states.get("task:t9")?.state).toBe("deleted");
    expect(states.get("case:c1")).toMatchObject({ state: "done", nextActionLabel: "Nachfassen" });
  });
});

describe("Verpasste Realtime-Ereignisse", () => {
  it("gleicht Erledigung, Wiedereröffnung und Löschung beim Nachholen ab", async () => {
    const html = toParagraphHtml({ id: "line-1", text: "📋 Anrufen", source: { type: "task", id: "t1" } });
    db.tables.set("tasks", [{ id: "t1", tenant_id: "tenant", status: "completed", title: "Anrufen" }]);
    db.tables.set("day_slips", [{
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: today(),
      data: { html, plainText: "📋 Anrufen", sources: { "line-1": { type: "task", id: "t1" } }, recurringInjected: true },
      revision: 1,
    }]);

    const hook = await openStore();
    // Schon beim Laden abgeglichen, obwohl kein Realtime-Ereignis kam.
    await waitFor(() => expect(hook.result.current.struckLineIds).toContain("line-1"));

    // Wiedereröffnung ohne Ereignis: das automatische Häkchen verschwindet wieder.
    db.tables.set("tasks", [{ id: "t1", tenant_id: "tenant", status: "open", title: "Anrufen" }]);
    await act(async () => { await hook.result.current.reconcileLinks(); });
    expect(hook.result.current.struckLineIds).not.toContain("line-1");

    // Löschung ohne Ereignis: Verknüpfung gelöst, Zeilentext bleibt erhalten.
    db.tables.set("tasks", []);
    await act(async () => { await hook.result.current.reconcileLinks(); });
    expect(hook.result.current.todayData.sources?.["line-1"]).toBeUndefined();
    expect(hook.result.current.todayData.html).not.toContain("data-source-id");
    expect(hook.result.current.todayData.plainText).toContain("Anrufen");
  });

  it("nimmt einen von Hand abgehakten Eintrag bei Wiedereröffnung nicht zurück", async () => {
    const html = toParagraphHtml({ id: "line-1", text: "📋 Anrufen", source: { type: "task", id: "t1" } })
      .replace("<p ", '<p data-done="true" ');
    db.tables.set("tasks", [{ id: "t1", tenant_id: "tenant", status: "open", title: "Anrufen" }]);
    db.tables.set("day_slips", [{
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: today(),
      data: { html, plainText: "📋 Anrufen", struckLineIds: ["line-1"], sources: { "line-1": { type: "task", id: "t1" } }, recurringInjected: true },
      revision: 1,
    }]);

    const hook = await openStore();
    await act(async () => { await hook.result.current.reconcileLinks(); });

    expect(hook.result.current.struckLineIds).toContain("line-1");
  });
});
