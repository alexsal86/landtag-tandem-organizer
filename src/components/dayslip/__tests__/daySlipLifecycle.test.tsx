import { StrictMode, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { supabase } from "@/integrations/supabase/client";
import { useDaySlipPersistence, daySlipCacheKey } from "../hooks/useDaySlipPersistence";
import { useDaySlipStore } from "../hooks/useDaySlipStore";
import { createDaySlipOfflineStore } from "../offline/offlineStore";
import { fakeIndexedDb } from "../offline/__tests__/fakeIndexedDb";
import { shiftDayKey } from "../daySlipNavigation";
import { extractLinesFromHtml, toDayKey, toParagraphHtml, STORAGE_KEY, type DaySlipDayData } from "../dayslipTypes";
import type { createBackend } from "./backend";

vi.mock("@/integrations/supabase/client", async () => {
  const { createBackend } = await import("./backend");
  return { supabase: createBackend() };
});
const db = supabase as unknown as ReturnType<typeof createBackend>;
const today = () => toDayKey(new Date());
const day = (text = "Call back") => ({ html: toParagraphHtml({ id: "line-1", text }), plainText: text, recurringInjected: true });

beforeEach(() => {
  db.reset();
  localStorage.clear();
  Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
});

// Der Store nutzt den Query-Client für die Aufgaben-Aktualisierung; der echte Hook
// läuft deshalb im echten Provider statt gegen einen Ersatz.
function queryWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function openStore() {
  const hook = renderHook(() => useDaySlipStore("user-a", "tenant"), { wrapper: queryWrapper() });
  await waitFor(() => expect(hook.result.current.ready).toBe(true));
  return hook;
}

describe("Tageszettel persistence", () => {
  it("does not overwrite loaded remote preferences with defaults, including StrictMode", async () => {
    db.tables.set("user_preferences", [{ user_id: "user-a", tenant_id: "tenant", key: "dayslip_recurring", value: [{ id: "r", text: "Remote routine", weekday: "all" }] }]);
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"), { wrapper: StrictMode });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.settings.recurringItems[0].text).toBe("Remote routine");
    expect(db.writes.filter(write => write.table === "user_preferences")).toEqual([]);
  });
  it("retains failed writes across reload and lets dirty local work win over stale DB content", async () => {
    const first = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(first.result.current.ready).toBe(true));
    db.failures.set("day_slips:upsert", { message: "offline" });
    act(() => first.result.current.setStore({ [today()]: day("new local content") }));
    await act(async () => { expect(await first.result.current.flush()).toBe(false); });
    expect(first.result.current.saveStatus).toBe("error");
    expect(JSON.parse(localStorage.getItem(daySlipCacheKey("user-a", "tenant"))!).dirtyDays).toEqual([today()]);
    first.unmount();
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day("old remote content") }]);
    const second = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(second.result.current.ready).toBe(true));
    expect(second.result.current.store[today()].plainText).toBe("new local content");
    db.failures.clear();
    await act(async () => { expect(await second.result.current.retrySave()).toBe(true); });
    expect(second.result.current.saveStatus).toBe("saved");
    expect(JSON.parse(localStorage.getItem(daySlipCacheKey("user-a", "tenant"))!).dirtyDays).toEqual([]);
  });
  it("persists the real base revision and starting state so an offline restart merges instead of overwriting a newer server revision", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day("start"), revision: 4 }]);
    const first = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(first.result.current.ready).toBe(true));
    db.failures.set("day_slips:upsert", { message: "offline" });
    act(() => first.result.current.setStore({
      [today()]: {
        ...first.result.current.store[today()],
        html: toParagraphHtml({ id: "line-1", text: "start" }) + toParagraphHtml({ id: "this-tab", text: "im Büro" }),
        plainText: "start\nim Büro",
      },
    }));
    await act(async () => { expect(await first.result.current.flush()).toBe(false); });

    // Die tatsächliche Grundlage und der Ausgangsstand überleben den Neustart; nur den
    // lokalen Inhalt zu merken, macht aus der fremden Revision später eine falsche Basis.
    const cache = JSON.parse(localStorage.getItem(daySlipCacheKey("user-a", "tenant"))!) as {
      revisions?: Record<string, number>;
      queue?: Array<{ key: string; baseRevision?: number | null; baseData?: DaySlipDayData | null }>;
    };
    expect(cache.revisions?.[today()]).toBe(4);
    expect(cache.queue?.[0]).toMatchObject({ key: today(), baseRevision: 4 });
    expect(cache.queue?.[0]?.baseData?.plainText).toBe("start");
    first.unmount();
    // Den Aufräumversuch des Unmounts noch im Offline-Zustand scheitern lassen, damit er
    // nicht mit dem gleichzeitig aktualisierten Serverstand konkurriert.
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

    // Ein anderes Gerät schreibt denselben Tag weiter, während dieser Tab offline war.
    db.tables.set("day_slips", [{
      user_id: "user-a", tenant_id: "tenant", day_key: today(), revision: 5,
      data: {
        ...day("start"),
        html: toParagraphHtml({ id: "line-1", text: "start" }) + toParagraphHtml({ id: "other-device", text: "von unterwegs" }),
        plainText: "start\nvon unterwegs",
      },
    }]);
    db.failures.clear();
    const second = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(second.result.current.ready).toBe(true));
    await waitFor(() => expect(second.result.current.saveStatus).toBe("saved"), { timeout: 3000 });

    const row = db.tables.get("day_slips")![0];
    expect(row.revision).toBe(6);
    const texts = extractLinesFromHtml((row.data as DaySlipDayData).html).map(line => line.text);
    expect(texts).toEqual(expect.arrayContaining(["start", "im Büro", "von unterwegs"]));
    // Die unveränderte Offline-Zeile wird nicht als veraltete Zweitfassung gespeichert.
    expect(texts.filter(text => text === "start")).toHaveLength(1);
  });
  it("uses the persisted starting state so a local deletion survives a conflicting server edit after restart", async () => {
    db.tables.set("day_slips", [{
      user_id: "user-a", tenant_id: "tenant", day_key: today(), revision: 2,
      data: {
        ...day("A"),
        html: toParagraphHtml({ id: "line-1", text: "A" }) + toParagraphHtml({ id: "line-2", text: "B" }),
        plainText: "A\nB",
      },
    }]);
    const first = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(first.result.current.ready).toBe(true));
    db.failures.set("day_slips:upsert", { message: "offline" });
    // Lokal wird die zweite Zeile gelöscht; der Ausgangsstand enthält sie noch.
    act(() => first.result.current.setStore({
      [today()]: {
        ...first.result.current.store[today()],
        html: toParagraphHtml({ id: "line-1", text: "A" }),
        plainText: "A",
      },
    }));
    await act(async () => { expect(await first.result.current.flush()).toBe(false); });
    const cache = JSON.parse(localStorage.getItem(daySlipCacheKey("user-a", "tenant"))!) as {
      queue?: Array<{ baseData?: DaySlipDayData | null }>;
    };
    expect(cache.queue?.[0]?.baseData?.plainText).toBe("A\nB");
    first.unmount();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

    // Das andere Gerät ändert nur die erste Zeile; die gelöschte zweite bleibt unverändert.
    db.tables.set("day_slips", [{
      user_id: "user-a", tenant_id: "tenant", day_key: today(), revision: 3,
      data: {
        ...day("A remote"),
        html: toParagraphHtml({ id: "line-1", text: "A remote" }) + toParagraphHtml({ id: "line-2", text: "B" }),
        plainText: "A remote\nB",
      },
    }]);
    db.failures.clear();
    const second = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(second.result.current.ready).toBe(true));
    await waitFor(() => expect(second.result.current.saveStatus).toBe("saved"), { timeout: 3000 });

    const row = db.tables.get("day_slips")![0];
    expect(row.revision).toBe(4);
    const texts = extractLinesFromHtml((row.data as DaySlipDayData).html).map(line => line.text);
    // Die Löschung bleibt bestehen; die fremde Bearbeitung der anderen Zeile kommt an.
    expect(texts).toEqual(["A remote"]);
  });
  it("saves edits made while a previous save is still in flight", async () => {
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(result.current.ready).toBe(true));
    let release!: () => void;
    db.pauseNextWrite(new Promise<void>(resolve => { release = resolve; }));
    act(() => result.current.setStore({ [today()]: day("first") }));
    let saving!: Promise<boolean>;
    act(() => { saving = result.current.flush(); });
    act(() => result.current.setStore({ [today()]: { ...day("second"), dayMood: 5 } }));
    await act(async () => { release(); expect(await saving).toBe(true); });
    const row = db.tables.get("day_slips")![0];
    expect(row.data).toMatchObject({ plainText: "second", dayMood: 5 });
    expect(result.current.saveStatus).toBe("saved");
  });
  it("merges a concurrent edit from another device instead of overwriting it", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day("remote start"), revision: 4 }]);
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(result.current.ready).toBe(true));
    // Ein zweites Gerät schreibt denselben Tag, während dieser Tab offen ist.
    db.tables.set("day_slips", [{
      user_id: "user-a", tenant_id: "tenant", day_key: today(), revision: 5,
      data: {
        ...day("remote start"),
        html: toParagraphHtml({ id: "line-1", text: "remote start" }) + toParagraphHtml({ id: "other-device", text: "von unterwegs" }),
        plainText: "remote start\nvon unterwegs",
      },
    }]);
    act(() => result.current.setStore({
      [today()]: {
        ...result.current.store[today()],
        html: toParagraphHtml({ id: "line-1", text: "remote start" }) + toParagraphHtml({ id: "this-tab", text: "im Büro" }),
        plainText: "remote start\nim Büro",
      },
    }));
    await act(async () => { expect(await result.current.flush()).toBe(true); });
    const row = db.tables.get("day_slips")![0];
    const ids = extractLinesFromHtml((row.data as DaySlipDayData).html).map(line => line.id);
    expect(ids).toEqual(expect.arrayContaining(["line-1", "other-device", "this-tab"]));
    expect(row.revision).toBe(6);
    // Der eigene Tab sieht den fremden Stand ebenfalls, statt ihn beim nächsten Tastendruck zu verlieren.
    const localTexts = extractLinesFromHtml(result.current.store[today()].html).map(line => line.text);
    expect(localTexts).toEqual(expect.arrayContaining(["von unterwegs", "im Büro"]));
  });
  it("keeps local and foreign lines when three merge attempts still conflict, and saves after the other device stops", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day("start"), revision: 1 }]);
    const { result } = await openStore();
    // Ein anderes Gerät schreibt vor jedem einzelnen Schreibversuch erneut.
    const gates: Array<() => void> = [];
    const gate = () => new Promise<void>(release => gates.push(release));
    // Lässt alle verketteten Zusagen des laufenden Versuchs bis zum nächsten Tor laufen.
    const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
    act(() => result.current.setStore({
      [today()]: {
        ...result.current.store[today()],
        html: day("start").html + toParagraphHtml({ id: "this-tab", text: "im Büro" }),
        plainText: "start\nim Büro",
      },
    }));
    db.pauseNextWrite(gate());
    let saving!: Promise<boolean>;
    act(() => { saving = result.current.flush(); });
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await settle();
      expect(gates.length).toBe(attempt + 1);
      const row = db.tables.get("day_slips")![0];
      const data = row.data as DaySlipDayData;
      row.revision = Number(row.revision) + 1;
      row.data = { ...data, html: data.html + toParagraphHtml({ id: `other-device-${attempt}`, text: `von unterwegs ${attempt}` }) };
      if (attempt < 2) db.pauseNextWrite(gate());
      gates[attempt]();
    }
    await act(async () => { expect(await saving).toBe(false); });
    // Kein stiller Verlust: Der Zettel bleibt sichtbar als Fehler und die Zeilen bleiben lokal.
    expect(result.current.saveStatus).toBe("error");
    const localTexts = extractLinesFromHtml(result.current.store[today()].html).map(line => line.text);
    expect(localTexts).toEqual(expect.arrayContaining(["im Büro"]));
    expect(JSON.parse(localStorage.getItem(daySlipCacheKey("user-a", "tenant"))!).dirtyDays).toEqual([today()]);
    // Nach dem Ende der fremden Schreibvorgänge überträgt ein erneuter Versuch alle Zeilen.
    await act(async () => { expect(await result.current.retrySave()).toBe(true); });
    expect(result.current.saveStatus).toBe("saved");
    const stored = extractLinesFromHtml((db.tables.get("day_slips")![0].data as DaySlipDayData).html).map(line => line.text);
    expect(stored).toEqual(expect.arrayContaining(["start", "im Büro", "von unterwegs 0", "von unterwegs 1", "von unterwegs 2"]));
  });
  it("two open tabs keep each other's lines", async () => {
    const first = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    const second = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(first.result.current.ready && second.result.current.ready).toBe(true));
    act(() => first.result.current.setStore({ [today()]: { html: toParagraphHtml({ id: "tab-a", text: "Tab A" }), plainText: "Tab A" } }));
    await act(async () => { expect(await first.result.current.flush()).toBe(true); });
    act(() => second.result.current.setStore({ [today()]: { html: toParagraphHtml({ id: "tab-b", text: "Tab B" }), plainText: "Tab B" } }));
    await act(async () => { expect(await second.result.current.flush()).toBe(true); });
    const row = db.tables.get("day_slips")![0];
    const texts = extractLinesFromHtml((row.data as DaySlipDayData).html).map(line => line.text);
    expect(texts).toEqual(expect.arrayContaining(["Tab A", "Tab B"]));
    expect(row.revision).toBe(2);
  });
  it("trennt Mandanten: derselbe Tag in zwei Büros sind zwei Zeilen", async () => {
    const firstOffice = renderHook(() => useDaySlipPersistence("user-a", "tenant-a"));
    await waitFor(() => expect(firstOffice.result.current.ready).toBe(true));
    act(() => firstOffice.result.current.setStore({ [today()]: day("Büro A") }));
    await act(async () => { expect(await firstOffice.result.current.flush()).toBe(true); });
    firstOffice.unmount();

    const secondOffice = renderHook(() => useDaySlipPersistence("user-a", "tenant-b"));
    await waitFor(() => expect(secondOffice.result.current.ready).toBe(true));
    // Der Zettel des ersten Büros taucht im zweiten nicht auf.
    expect(secondOffice.result.current.store[today()]).toBeUndefined();
    act(() => secondOffice.result.current.setStore({ [today()]: day("Büro B") }));
    await act(async () => { expect(await secondOffice.result.current.flush()).toBe(true); });

    const rows = db.tables.get("day_slips")!;
    expect(rows).toHaveLength(2);
    expect(rows.map(row => [row.tenant_id, (row.data as DaySlipDayData).plainText])).toEqual([
      ["tenant-a", "Büro A"],
      ["tenant-b", "Büro B"],
    ]);
  });
  it("speichert Einstellungen je Mandant und lädt nur die des eigenen Büros", async () => {
    const firstOffice = renderHook(() => useDaySlipPersistence("user-a", "tenant-a"));
    await waitFor(() => expect(firstOffice.result.current.ready).toBe(true));
    act(() => firstOffice.result.current.setSettings(prev => ({ ...prev, recurringItems: [{ id: "r", text: "Plenartag", weekday: "all" }] })));
    await act(async () => { expect(await firstOffice.result.current.flush()).toBe(true); });
    const saved = db.tables.get("user_preferences")!.find(row => row.key === "dayslip_settings_v3");
    expect(saved).toMatchObject({ user_id: "user-a", tenant_id: "tenant-a" });
    firstOffice.unmount();

    const secondOffice = renderHook(() => useDaySlipPersistence("user-a", "tenant-b"));
    await waitFor(() => expect(secondOffice.result.current.ready).toBe(true));
    // Die Einstellungen des ersten Büros gelten im zweiten nicht.
    expect(secondOffice.result.current.settings.recurringItems).toEqual([]);
    expect(db.tables.get("user_preferences")!.some(row => row.tenant_id === "tenant-b")).toBe(false);
    secondOffice.unmount();

    // Beim Zurückwechseln findet das Büro seine eigene Einstellung wieder.
    const back = renderHook(() => useDaySlipPersistence("user-a", "tenant-a"));
    await waitFor(() => expect(back.result.current.ready).toBe(true));
    expect(back.result.current.settings.recurringItems[0]?.text).toBe("Plenartag");
  });
  it("trennt Konten im selben Büro: kein Zustand des vorherigen Kontos", async () => {
    const first = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(first.result.current.ready).toBe(true));
    act(() => first.result.current.setStore({ [today()]: day("Konto A") }));
    await act(async () => { expect(await first.result.current.flush()).toBe(true); });
    first.unmount();

    const second = renderHook(() => useDaySlipPersistence("user-b", "tenant"));
    await waitFor(() => expect(second.result.current.ready).toBe(true));
    expect(second.result.current.store).toEqual({});
    // Der neue Kontostand beginnt leer; die Kopie des vorherigen Kontos wird nie gelesen.
    const cache = JSON.parse(localStorage.getItem(daySlipCacheKey("user-b", "tenant")) ?? "{}") as { store?: Record<string, unknown>; dirtyDays?: string[] };
    expect(cache.store ?? {}).toEqual({});
    expect(cache.dirtyDays ?? []).toEqual([]);
  });
  it("nimmt beim Mandantenwechsel keine wartenden Tage in das neue Büro mit", async () => {
    const hook = renderHook(({ tenant }) => useDaySlipPersistence("user-a", tenant), { initialProps: { tenant: "tenant-a" } });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    db.failures.set("day_slips:upsert", { message: "offline" });
    act(() => hook.result.current.setStore({ [today()]: day("nur Büro A") }));
    await act(async () => { expect(await hook.result.current.flush()).toBe(false); });
    expect(JSON.parse(localStorage.getItem(daySlipCacheKey("user-a", "tenant-a"))!).dirtyDays).toEqual([today()]);

    db.failures.clear();
    hook.rerender({ tenant: "tenant-b" });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    expect(hook.result.current.store).toEqual({});
    // Der wartende Tag wird beim Wechsel unter dem alten Mandanten nachgeholt, nie unter dem neuen.
    await waitFor(() => expect(db.tables.get("day_slips") ?? []).toHaveLength(1));
    const rows = db.tables.get("day_slips")!;
    expect(rows.some(row => row.tenant_id === "tenant-b")).toBe(false);
    expect(rows[0]).toMatchObject({ tenant_id: "tenant-a" });
    expect((rows[0].data as DaySlipDayData).plainText).toBe("nur Büro A");
    const cacheB = localStorage.getItem(daySlipCacheKey("user-a", "tenant-b"));
    expect(cacheB ? (JSON.parse(cacheB) as { store: Record<string, unknown> }).store[today()] : undefined).toBeUndefined();
  });
  it("meldet einen unterbrochenen Lauf als nicht übertragen und behält den Rest im Cache", async () => {
    const hook = renderHook(({ tenant }) => useDaySlipPersistence("user-a", tenant), { initialProps: { tenant: "tenant-a" } });
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    const firstDay = "2026-11-02";
    const secondDay = "2026-11-03";
    let release!: () => void;
    db.pauseNextWrite(new Promise<void>(resolve => { release = resolve; }));
    act(() => hook.result.current.setStore({
      [firstDay]: { html: toParagraphHtml({ id: "a", text: "Tag A" }), plainText: "Tag A" },
      [secondDay]: { html: toParagraphHtml({ id: "b", text: "Tag B" }), plainText: "Tag B" },
    }));
    let saving!: Promise<boolean>;
    act(() => { saving = hook.result.current.flush(); });

    // Während des Schreibens wechselt der Mandant: der zweite Tag gehört nicht mehr hierher.
    hook.rerender({ tenant: "tenant-b" });
    await act(async () => { release(); expect(await saving).toBe(false); });

    // Kein stiller Erfolg: der nicht bestätigte Tag bleibt als offen im Cache des alten Büros.
    const cache = JSON.parse(localStorage.getItem(daySlipCacheKey("user-a", "tenant-a"))!);
    expect([...cache.dirtyDays].sort()).toEqual([firstDay, secondDay].sort());
    expect(db.tables.get("day_slips")?.every(row => row.tenant_id === "tenant-a")).toBe(true);
  });
  it("isolates accounts and never automatically imports unowned legacy storage", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ [today()]: day("legacy secret") }));
    const first = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(first.result.current.ready).toBe(true));
    act(() => first.result.current.setStore({ [today()]: day("account A secret") }));
    await act(async () => { await first.result.current.flush(); });
    first.unmount();
    db.signedInAs = "user-b";
    const second = renderHook(() => useDaySlipPersistence("user-b", "tenant"));
    await waitFor(() => expect(second.result.current.ready).toBe(true));
    expect(second.result.current.store).toEqual({});
    expect(db.writes.some(write => write.rows.some(row => row.user_id === "user-b"))).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toContain("legacy secret");
  });
  it("startet offline trotz Ladefehler aus dem lokalen Stand und holt den Abgleich nach", async () => {
    db.failures.set("day_slips:select", { message: "load failed" });
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));

    // Offline-first: Der fehlende Serverabgleich hält den Zettel nicht mehr auf.
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.saveError).toContain("load failed");
    expect(result.current.saveStatus).not.toBe("loading");

    db.failures.clear();
    await act(async () => { await result.current.retrySave(); });
    expect(result.current.saveError).toBeNull();
  });
  it("writes settings and base revisions to IndexedDB even when localStorage is full", async () => {
    const { factory } = fakeIndexedDb();
    vi.stubGlobal("indexedDB", factory);
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day("remote"), revision: 4 }]);
    db.failures.set("day_slips:upsert", { message: "offline" });
    const cacheWrite = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    try {
      const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
      await waitFor(() => expect(result.current.ready).toBe(true));
      act(() => result.current.setStore({ [today()]: day("dauerhaft trotz Quota") }));
      act(() => result.current.setSettings(prev => ({
        ...prev,
        recurringItems: [{ id: "r", text: "Trotz Quota", weekday: "all" }],
      })));
      await act(async () => { expect(await result.current.flush()).toBe(false); });

      const offline = await createDaySlipOfflineStore(daySlipCacheKey("user-a", "tenant"), {
        indexedDB: factory as never,
        storage: null,
      });
      await waitFor(async () => {
        const snapshot = await offline.read();
        expect(snapshot?.store[today()]?.plainText).toBe("dauerhaft trotz Quota");
        expect(snapshot?.settings.recurringItems[0]?.text).toBe("Trotz Quota");
        expect(snapshot?.revisions?.[today()]).toBe(4);
        expect(snapshot?.queue?.[0]).toMatchObject({ key: today(), baseRevision: 4 });
      });
      // Der Serverfehler bleibt sichtbar; die fehlende localStorage-Kopie allein
      // verhindert weder Speicherversuch noch dauerhafte IndexedDB-Ablage.
      expect(result.current.saveStatus).toBe("error");
    } finally {
      cacheWrite.mockRestore();
      vi.unstubAllGlobals();
    }
  });
  it("can still save to the server when the browser cache is full", async () => {
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(result.current.ready).toBe(true));
    const cacheWrite = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    try {
      act(() => result.current.setStore({ [today()]: day("must reach server") }));
      await act(async () => { expect(await result.current.flush()).toBe(true); });
      expect(db.tables.get("day_slips")![0].data).toMatchObject({ plainText: "must reach server" });
      expect(result.current.saveStatus).toBe("saved");
    } finally { cacheWrite.mockRestore(); }
  });
});

describe("Tageszettel lifecycle", () => {
  it("saves mood and completion, blocks duplicate clicks, and reopens explicitly", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day() }]);
    const { result } = await openStore();
    act(() => { result.current.toggleResolveLine("line-1", "Call back", "task", undefined, { assignedTo: "colleague", dueDate: "2026-11-10" }); result.current.setMood(4); });
    await act(async () => {
      const first = result.current.completeDay();
      expect(await result.current.completeDay()).toBe(false);
      expect(await first).toBe(true);
    });
    expect(db.tables.get("tasks")).toHaveLength(1);
    expect(db.tables.get("tasks")![0]).toMatchObject({ assigned_to: "colleague", due_date: new Date("2026-11-10T12:00:00").toISOString() });
    expect(db.tables.get("day_slips")![0].data).toMatchObject({ dayMood: 4, completedAt: expect.any(String) });
    await act(async () => { await result.current.reopenDay(); });
    expect(result.current.todayData.completedAt).toBeUndefined();
    await act(async () => { expect(await result.current.completeDay()).toBe(true); });
    expect(db.tables.get("tasks")).toHaveLength(1);
  });
  it("keeps unfinished past days out of the archive after loading and autosaving", async () => {
    const openDay = shiftDayKey(today(), -3);
    const completedDay = shiftDayKey(today(), -2);
    db.tables.set("day_slips", [
      { user_id: "user-a", tenant_id: "tenant", day_key: openDay, data: day("Unfinished past work") },
      { user_id: "user-a", tenant_id: "tenant", day_key: completedDay, data: { ...day("Explicitly completed"), completedAt: `${completedDay}T18:00:00Z` } },
    ]);
    const { result } = await openStore();
    expect(result.current.archiveDays).toEqual([completedDay]);
    expect(result.current.carryEntries.some((entry) => entry.text === "Unfinished past work")).toBe(true);
    await act(async () => { expect(await result.current.flush()).toBe(true); });
    expect(result.current.archiveDays).toEqual([completedDay]);
    expect(result.current.store[openDay].completedAt).toBeUndefined();
  });

  it("keeps a failed export open and retries without duplicating a committed but unacknowledged creation", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day() }]);
    const { result } = await openStore();
    act(() => result.current.toggleResolveLine("line-1", "Call back", "task"));
    db.lostResponses.add("tasks");
    await act(async () => { expect(await result.current.completeDay()).toBe(false); });
    expect(result.current.todayData.completedAt).toBeUndefined();
    expect(result.current.resolvedItems[0].error).toBe("response lost");
    expect(db.tables.get("tasks")).toHaveLength(1);
    await act(async () => { expect(await result.current.completeDay()).toBe(true); });
    expect(db.tables.get("tasks")).toHaveLength(1);
    expect(result.current.resolvedItems[0]).toMatchObject({ persisted: true, error: undefined });
  });
  it("uses an existing linked task instead of creating another", async () => {
    // Die verknüpfte Aufgabe existiert serverseitig; ein fehlender Datensatz würde die
    // Verknüpfung zu Recht lösen und beim Abschluss eine neue Aufgabe anlegen.
    db.tables.set("tasks", [{ id: "existing-task", title: "Call back", tenant_id: "tenant", user_id: "user-a", assigned_to: "user-a", status: "todo" }]);
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: { ...day(), sources: { "line-1": { type: "task", id: "existing-task" } } } }]);
    const { result } = await openStore();
    act(() => result.current.toggleResolveLine("line-1", "Call back", "task"));
    await act(async () => { expect(await result.current.completeDay()).toBe(true); });
    expect(db.writes.filter(write => write.table === "tasks")).toEqual([]);
    expect(result.current.resolvedItems[0]).toMatchObject({ persisted: true, entityId: "existing-task" });
  });
  it("retains successful exports when another destination fails and retries only the failed item", async () => {
    const data = { ...day(), html: day().html + toParagraphHtml({ id: "line-2", text: "Keep a note" }) };
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data }]);
    const { result } = await openStore();
    act(() => { result.current.toggleResolveLine("line-1", "Call back", "task"); result.current.toggleResolveLine("line-2", "Keep a note", "note"); });
    db.failures.set("quick_notes:insert", { message: "note creation failed" });
    await act(async () => { expect(await result.current.completeDay()).toBe(false); });
    expect(result.current.resolvedItems.find(item => item.lineId === "line-1")?.persisted).toBe(true);
    expect(result.current.resolvedItems.find(item => item.lineId === "line-2")?.error).toBe("note creation failed");
    db.failures.clear();
    await act(async () => { expect(await result.current.completeDay()).toBe(true); });
    expect(db.tables.get("tasks")).toHaveLength(1);
    expect(db.tables.get("quick_notes")).toHaveLength(1);
    expect(result.current.resolvedItems.every(item => item.persisted)).toBe(true);
  });
  it("persists metadata for old days when carrying open items forward", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: "2026-01-01", data: day() }]);
    const { result } = await openStore();
    act(() => result.current.carryOver());
    await act(async () => { await result.current.flush(); });
    const old = db.tables.get("day_slips")!.find(row => row.day_key === "2026-01-01")!;
    expect(old.data).toMatchObject({ carriedTo: { "line-1": today() } });
    expect(result.current.carryEntries).toHaveLength(0);
  });
  it("übernimmt aus der Vortagsansicht nur die offenen Punkte dieses Tages", async () => {
    const older = shiftDayKey(today(), -2);
    const newer = shiftDayKey(today(), -1);
    db.tables.set("day_slips", [
      { user_id: "user-a", tenant_id: "tenant", day_key: older, data: day("Ältere offene Arbeit") },
      { user_id: "user-a", tenant_id: "tenant", day_key: newer, data: day("Neuere offene Arbeit") },
    ]);
    const { result } = await openStore();
    expect(result.current.carryEntries).toHaveLength(2);
    act(() => { expect(result.current.carryOverDay(newer)).toBe(true); });
    const carried = extractLinesFromHtml(result.current.todayData.html).map(line => line.text);
    expect(carried).toContain("Neuere offene Arbeit");
    expect(carried).not.toContain("Ältere offene Arbeit");
    // Der übernommene Vortag verlässt die Liste, der andere bleibt offen.
    expect(result.current.carryEntries.map(entry => entry.text)).toEqual(["Ältere offene Arbeit"]);
  });
  it("uses the inserted deadline line ID and keeps repeated completion events checked", async () => {
    // Die Frist muss heute liegen; ohne Fälligkeit liefert die Abfrage sie zu Recht nicht.
    db.tables.set("tasks", [{ id: "deadline-task", title: "Due today", tenant_id: "tenant", user_id: "user-a", status: "open", due_date: `${today()}T14:00:00Z` }]);
    const { result } = await openStore();
    await waitFor(() => expect(Object.values(result.current.todayData.sources ?? {})).toContainEqual({ type: "task", id: "deadline-task", reminderDay: today(), reminderText: "📋 Due today" }));
    const lineId = Object.entries(result.current.todayData.sources ?? {}).find(([, source]) => source.id === "deadline-task")![0];
    expect(result.current.allLineEntries.some(line => line.id === lineId)).toBe(true);
    act(() => db.emit("tasks", { id: "deadline-task", status: "completed" }));
    expect(result.current.struckLineIds).toContain(lineId);
    act(() => db.emit("tasks", { id: "deadline-task", status: "completed" }));
    expect(result.current.struckLineIds).toContain(lineId);
    expect(result.current.struckLineIds.filter(id => id === lineId)).toHaveLength(1);
  });
  it("erinnert nur an Fristen des eigenen Mandanten", async () => {
    db.tables.set("quick_notes", [
      { id: "own-note", user_id: "user-a", tenant_id: "tenant", title: "Eigene Frist", follow_up_date: today() },
      { id: "foreign-note", user_id: "user-a", tenant_id: "tenant-b", title: "Fremde Frist", follow_up_date: today() },
    ]);
    const { result } = await openStore();
    await waitFor(() => expect(result.current.allLineEntries.some(line => line.text.includes("Eigene Frist"))).toBe(true));
    const sources = Object.values(result.current.todayData.sources ?? {});
    expect(sources.some(source => source.id === "own-note")).toBe(true);
    // Die Frist des anderen Büros darf nicht als Erinnerung auf diesem Zettel landen.
    expect(sources.some(source => source.id === "foreign-note")).toBe(false);
    expect(result.current.allLineEntries.some(line => line.text.includes("Fremde Frist"))).toBe(false);
  });
  it("übernimmt Erledigt-Ereignisse nur aus dem eigenen Mandanten", async () => {
    db.tables.set("quick_notes", [{ id: "n1", user_id: "user-a", tenant_id: "tenant", title: "Notiz", is_archived: false }]);
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: { ...day("Notiz"), sources: { "line-1": { type: "note", id: "n1" } } } }]);
    const { result } = await openStore();
    await act(async () => { await result.current.reconcileLinks(); });
    expect(result.current.todayData.sources?.["line-1"]).toMatchObject({ id: "n1" });

    // Das Ereignis des anderen Büros darf die Zeile nicht abhaken.
    act(() => db.emit("quick_notes", { id: "n1", tenant_id: "tenant-b", is_archived: true }));
    expect(result.current.struckLineIds).not.toContain("line-1");
    // Das eigene Ereignis schon.
    act(() => db.emit("quick_notes", { id: "n1", tenant_id: "tenant", is_archived: true }));
    expect(result.current.struckLineIds).toContain("line-1");
  });
  it("veröffentlicht Versuchszähler und letzten Fehler sofort nach Fehlschlag und Erfolg", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day("Start") }]);
    const { result } = await openStore();
    act(() => { result.current.appendLinesToToday(["Neue Zeile"]); });

    db.failures.set("day_slips:upsert", { message: "offline" });
    await act(async () => { expect(await result.current.flush()).toBe(false); });
    // Ohne eine weitere Bearbeitung steht der Fehlschlag schon in der Anzeige.
    expect(result.current.pending).toEqual([
      expect.objectContaining({ key: today(), attempts: 1, lastError: "offline" }),
    ]);

    db.failures.clear();
    await act(async () => { expect(await result.current.retrySave()).toBe(true); });
    // Und der Erfolg leert die Anzeige sofort.
    expect(result.current.pending).toEqual([]);
    expect(result.current.saveStatus).toBe("saved");
  });
  it("merkt „Ja, bleibt“ dauerhaft am Tag und nimmt die Antwort mit Rückgängig zurück", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day() }]);
    const first = await openStore();
    act(() => { first.result.current.acknowledgeAgePrompt(); });
    expect(first.result.current.todayData.agePromptAnsweredAt).toEqual(expect.any(String));
    await act(async () => { expect(await first.result.current.flush()).toBe(true); });
    expect(db.tables.get("day_slips")![0].data).toMatchObject({ agePromptAnsweredAt: expect.any(String) });

    // Nach dem Neuladen fragt „Noch aktuell?“ nicht erneut.
    first.unmount();
    const second = await openStore();
    expect(second.result.current.todayData.agePromptAnsweredAt).toEqual(expect.any(String));

    // Rückgängig nimmt die Antwort dauerhaft zurück; erst dann fragt der Tag wieder.
    act(() => { second.result.current.clearAgePromptAnswer(); });
    await act(async () => { expect(await second.result.current.flush()).toBe(true); });
    expect(db.tables.get("day_slips")![0].data.agePromptAnsweredAt).toBeUndefined();
    second.unmount();
    const third = await openStore();
    expect(third.result.current.todayData.agePromptAnsweredAt).toBeUndefined();
  });
  it("hält den Tag auch dann abgeschlossen, wenn der Server ihn noch nicht bestätigt hat", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: { ...day(), struckLineIds: ["line-1"] } }]);
    const { result } = await openStore();
    act(() => result.current.setMood(3));
    db.failures.set("day_slips:upsert", { message: "cannot save" });
    // Offline-first: Der Abschluss ist eine lokale Entscheidung. Er bleibt bestehen
    // und steht als wartende Fassung in der Warteschlange.
    await act(async () => { expect(await result.current.completeDay()).toBe(true); });
    expect(result.current.todayData.completedAt).toEqual(expect.any(String));
    expect(result.current.saveStatus).toBe("error");
    expect(result.current.pending.some(entry => entry.key === today())).toBe(true);
    db.failures.clear();
    await act(async () => { expect(await result.current.retrySave()).toBe(true); });
    expect(result.current.todayData.completedAt).toEqual(expect.any(String));
    expect(result.current.saveStatus).toBe("saved");
  });
  it("nimmt das Häkchen zurück, wenn der Export in die Datenbank fehlschlägt", async () => {
    db.tables.set("day_slips", [{ user_id: "user-a", tenant_id: "tenant", day_key: today(), data: day("Rückruf") }]);
    const { result } = await openStore();
    db.failures.set("quick_notes:insert", { message: "offline" });
    await act(async () => { expect(await result.current.createFromLine("line-1", "Rückruf", "note")).toBe(false); });

    // Es ist keine Notiz entstanden: Der Eintrag bleibt offen, der Text steht weiter da,
    // und der Fehler hängt sichtbar an der Zeile – kein erledigter Zustand ohne DB-Beleg.
    expect(result.current.struckLineIds).not.toContain("line-1");
    expect(result.current.todayData.resolved?.find(item => item.lineId === "line-1")?.error).toBeTruthy();
    expect(result.current.todayData.plainText).toContain("Rückruf");
    expect(result.current.todayData.html).toContain('data-done="false"');
  });
  it("nimmt das Häkchen zurück, wenn der nächste Schritt nicht gelöst werden konnte", async () => {
    db.tables.set("case_items", [{ id: "c1", tenant_id: "tenant", status: "antwort_ausstehend", next_action_label: "Nachfassen" }]);
    db.tables.set("day_slips", [{
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: today(),
      data: { ...day("📁 Vorgang"), sources: { "line-1": { type: "case", id: "c1", nextActionLabel: "Nachfassen" } } },
    }]);
    const { result } = await openStore();
    db.failures.set("case_items:update", { message: "offline" });

    act(() => result.current.toggleStrike("line-1"));
    // Erst sichtbar abgehakt, dann nimmt die fehlgeschlagene Schreiboperation das Häkchen zurück.
    await waitFor(() => expect(result.current.struckLineIds).not.toContain("line-1"));
    expect(result.current.todayData.html).toContain("📁 Vorgang");
  });
  it("startet offline aus dem dauerhaften lokalen Stand", async () => {
    localStorage.setItem(daySlipCacheKey("user-a", "tenant"), JSON.stringify({
      store: { [today()]: day("Offline-Stand") },
      settings: {},
      dirtyDays: [],
      settingsDirty: false,
    }));
    db.failures.set("day_slips:select", { message: "offline" });
    db.failures.set("user_preferences:select", { message: "offline" });

    const { result } = renderHook(() => useDaySlipStore("user-a", "tenant"), { wrapper: queryWrapper() });

    // Ohne Serverantwort wird der Zettel trotzdem benutzbar, statt ewig zu laden.
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.todayData.plainText).toContain("Offline-Stand");
    expect(result.current.saveStatus).not.toBe("loading");
  });
  it("behält eine fehlgeschlagene Fassung dauerhaft in der Warteschlange und arbeitet sie später ab", async () => {
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(result.current.ready).toBe(true));
    db.failures.set("day_slips:upsert", { message: "offline" });
    act(() => result.current.setStore({ [today()]: day("Wartend") }));
    await act(async () => { expect(await result.current.flush()).toBe(false); });

    const offline = await createDaySlipOfflineStore(daySlipCacheKey("user-a", "tenant"));
    // Der Stand und die offene Fassung überleben den Neustart (hier: die Ablage selbst).
    await waitFor(async () => {
      const snapshot = await offline.read();
      expect(snapshot?.queue).toEqual([expect.objectContaining({ key: today(), attempts: 1, lastError: "offline" })]);
      expect(snapshot?.store[today()].plainText).toContain("Wartend");
    });

    db.failures.clear();
    await act(async () => { expect(await result.current.retrySave()).toBe(true); });
    await waitFor(async () => expect((await offline.read())?.queue).toEqual([]));
  });
  it("wartet mit der Vorlage auf die Kalendertermine und nimmt dann den Ausschuss", async () => {
    const hook = renderHook(
      ({ types }: { types?: string[] }) => useDaySlipStore("user-a", "tenant", { calendarAppointmentTypes: types }),
      { wrapper: queryWrapper(), initialProps: { types: undefined as string[] | undefined } },
    );
    await waitFor(() => expect(hook.result.current.ready).toBe(true));
    // Solange der Kalender lädt, wird noch keine Vorlage eingefügt, sonst wäre die
    // Wochentag-Vorlage schon da, bevor der Ausschuss-Termin sie verdrängen kann.
    await waitFor(() => expect(hook.result.current.todayData.dayTemplateInjected).toBeUndefined());
    expect(hook.result.current.todayData.html).toBe("");
    hook.rerender({ types: ["meeting", "Ausschuss"] });
    await waitFor(() => expect(hook.result.current.todayData.dayTemplateInjected).toBe(true));
    expect(extractLinesFromHtml(hook.result.current.todayData.html).length).toBeGreaterThan(0);
  });
});
