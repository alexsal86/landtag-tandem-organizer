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

  it("holt mehrere verpasste Änderungen in einem Lauf nach", async () => {
    const sources = {
      "line-task": { type: "task", id: "t1" },
      "line-note": { type: "note", id: "n1" },
      "line-case": { type: "case", id: "c1", reminderDay: today(), reminderText: "📁 Vorgang" },
      "line-decision": { type: "decision", id: "d1" },
    } as const;
    const html = [
      toParagraphHtml({ id: "line-task", text: "📋 Anrufen", source: sources["line-task"] }),
      toParagraphHtml({ id: "line-note", text: "📝 Notiz", source: sources["line-note"] }),
      toParagraphHtml({ id: "line-case", text: "📁 Vorgang", source: sources["line-case"] }),
      toParagraphHtml({ id: "line-decision", text: "⚖️ Entscheidung", source: sources["line-decision"] }),
    ].join("");
    db.tables.set("tasks", [{ id: "t1", tenant_id: "tenant", status: "open" }]);
    db.tables.set("quick_notes", [{ id: "n1", tenant_id: "tenant", user_id: "user-a", is_archived: false }]);
    db.tables.set("case_items", [{ id: "c1", tenant_id: "tenant", status: "offen", due_at: `${today()}T12:00:00` }]);
    db.tables.set("task_decisions", [{ id: "d1", tenant_id: "tenant", status: "open" }]);
    db.tables.set("day_slips", [{
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: today(),
      data: { html, plainText: "📋 Anrufen\n📝 Notiz\n📁 Vorgang\n⚖️ Entscheidung", sources, recurringInjected: true },
      revision: 1,
    }]);

    const hook = await openStore();

    // Alle vier Objekte ändern sich, während der Tab im Hintergrund war: kein Ereignis kommt an.
    const tomorrow = new Date(`${today()}T12:00:00`); tomorrow.setDate(tomorrow.getDate() + 1);
    db.tables.set("tasks", [{ id: "t1", tenant_id: "tenant", status: "completed" }]);
    db.tables.set("quick_notes", [{ id: "n1", tenant_id: "tenant", user_id: "user-a", deleted_at: "2026-12-01T10:00:00Z" }]);
    db.tables.set("case_items", [{ id: "c1", tenant_id: "tenant", status: "offen", due_at: `${toDayKey(tomorrow)}T12:00:00` }]);
    db.tables.set("task_decisions", [{ id: "d1", tenant_id: "tenant", status: "open", archived_at: "2026-12-01T10:00:00Z" }]);

    await act(async () => { await hook.result.current.reconcileLinks(); });

    const data = hook.result.current.todayData;
    // Erledigung: Aufgabe und Entscheidung sind abgehakt.
    expect(hook.result.current.struckLineIds).toEqual(expect.arrayContaining(["line-task", "line-decision"]));
    // Löschung: Verknüpfung gelöst, Text bleibt stehen (ohne Typ-Emoji).
    expect(data.sources?.["line-note"]).toBeUndefined();
    expect(data.plainText).toContain("Notiz");
    // Friständerung: nur die eigene Erinnerungszeile verschwindet.
    expect(data.sources?.["line-case"]).toBeUndefined();
    expect(data.plainText).not.toContain("Vorgang");

    // Wiedereröffnung: nur die automatisch gesetzten Häkchen gehen zurück.
    db.tables.set("tasks", [{ id: "t1", tenant_id: "tenant", status: "open" }]);
    db.tables.set("task_decisions", [{ id: "d1", tenant_id: "tenant", status: "open", archived_at: null }]);
    await act(async () => { await hook.result.current.reconcileLinks(); });
    expect(hook.result.current.struckLineIds).not.toContain("line-task");
    expect(hook.result.current.struckLineIds).not.toContain("line-decision");
  });

  it("löst die Verknüpfung auch bei einer harten Löschung ohne Status-Update", async () => {
    const html = toParagraphHtml({ id: "line-1", text: "📋 Anrufen", source: { type: "task", id: "t1" } });
    db.tables.set("tasks", [{ id: "t1", tenant_id: "tenant", status: "open", title: "Anrufen" }]);
    db.tables.set("day_slips", [{
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: today(),
      data: { html, plainText: "📋 Anrufen", sources: { "line-1": { type: "task", id: "t1" } }, recurringInjected: true },
      revision: 1,
    }]);

    const hook = await openStore();
    expect(hook.result.current.todayData.sources?.["line-1"]).toBeDefined();

    db.tables.set("tasks", []);
    // DELETE-Ereignisse tragen oft nur den Schlüssel; der Abgleich prüft den Bestand selbst.
    act(() => { expect(db.emit("tasks", { id: "t1" }, "DELETE")).toBeGreaterThan(0); });

    await waitFor(() => expect(hook.result.current.todayData.sources?.["line-1"]).toBeUndefined());
    expect(hook.result.current.todayData.plainText).toContain("Anrufen");
  });

  it("löst bei einem Lesefehler keine Verknüpfung", async () => {
    const html = toParagraphHtml({ id: "line-1", text: "📋 Anrufen", source: { type: "task", id: "t1" } });
    db.tables.set("tasks", [{ id: "t1", tenant_id: "tenant", status: "open", title: "Anrufen" }]);
    db.tables.set("day_slips", [{
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: today(),
      data: { html, plainText: "📋 Anrufen", sources: { "line-1": { type: "task", id: "t1" } }, recurringInjected: true },
      revision: 1,
    }]);

    const hook = await openStore();
    db.failures.set("tasks:select", { message: "offline" });

    await act(async () => { await hook.result.current.reconcileLinks(); });

    // Ein Netzfehler ist kein Löschbeweis: Verknüpfung und Häkchen bleiben unangetastet.
    expect(hook.result.current.todayData.sources?.["line-1"]).toBeDefined();
    expect(hook.result.current.struckLineIds).not.toContain("line-1");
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
