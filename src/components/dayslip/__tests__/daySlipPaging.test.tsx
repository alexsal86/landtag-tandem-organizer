import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { supabase } from "@/integrations/supabase/client";
import { useDaySlipPersistence } from "../hooks/useDaySlipPersistence";
import { toDayKey, toParagraphHtml } from "../dayslipTypes";
import { DAY_SLIP_ARCHIVE_PAGE_SIZE, DAY_SLIP_LOAD_WINDOW_DAYS, oldestCompletedDayKey } from "../daySlipWindow";
import type { createBackend } from "./backend";

vi.mock("@/integrations/supabase/client", async () => {
  const { createBackend } = await import("./backend");
  return { supabase: createBackend() };
});
const db = supabase as unknown as ReturnType<typeof createBackend>;

const dayKeyBefore = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toDayKey(date);
};

const day = (text: string) => ({
  schemaVersion: 2,
  html: toParagraphHtml({ id: `line-${text}`, text }),
  plainText: text,
  struckLineIds: [],
  recurringInjected: true,
  dayTemplateInjected: true,
  weekPlanInjected: true,
  completedAt: new Date(`${dayKeyBefore(1)}T18:00:00`).toISOString(),
});

/** Mehrjähriger Bestand: ein abgeschlossener Tag pro Tag. */
const seedYears = (days: number) => {
  const rows = Array.from({ length: days }, (_, index) => {
    const offset = index + 1;
    return {
      user_id: "user-a",
      tenant_id: "tenant",
      day_key: dayKeyBefore(offset),
      data: day(`Tag ${offset}`),
      revision: 1,
    };
  });
  db.tables.set("day_slips", rows);
};

beforeEach(() => {
  db.reset();
  localStorage.clear();
  Object.defineProperty(crypto, "subtle", { configurable: true, value: webcrypto.subtle });
});

describe("mehrjähriger Tageszettel", () => {
  it("lädt beim Öffnen nur das Arbeitsfenster statt des ganzen Bestands", async () => {
    seedYears(400);
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));

    await waitFor(() => expect(result.current.ready).toBe(true));

    const keys = Object.keys(result.current.storeRef.current);
    expect(keys).toHaveLength(DAY_SLIP_LOAD_WINDOW_DAYS);
    expect(keys).toContain(dayKeyBefore(1));
    expect(keys).toContain(dayKeyBefore(DAY_SLIP_LOAD_WINDOW_DAYS));
    // Ein Tag aus dem Vorjahr bleibt ungeladen, bis das Archiv ihn anfordert.
    expect(keys).not.toContain(dayKeyBefore(200));
  });

  it("hält die lokale Kopie auf dem Arbeitsfenster, solange nichts ungespeichert ist", async () => {
    seedYears(120);
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(result.current.ready).toBe(true));

    const cached = JSON.parse(localStorage.getItem(`day-slip-v2:user-a:tenant`)!) as { store: Record<string, unknown> };
    expect(Object.keys(cached.store)).toHaveLength(DAY_SLIP_LOAD_WINDOW_DAYS);
  });

  it("lädt das Archiv in Seiten und behält geladene Seiten im Zustand", async () => {
    seedYears(200);
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(result.current.ready).toBe(true));
    const initial = Object.keys(result.current.storeRef.current).length;
    expect(oldestCompletedDayKey(result.current.storeRef.current)).toBe(dayKeyBefore(DAY_SLIP_LOAD_WINDOW_DAYS));
    expect(Object.keys(result.current.storeRef.current).sort()[0]).toBe(dayKeyBefore(DAY_SLIP_LOAD_WINDOW_DAYS));

    await act(async () => {
      expect(await result.current.loadArchivePage()).toBe(DAY_SLIP_ARCHIVE_PAGE_SIZE);
    });
    expect(result.current.saveError).toBeNull();
    expect(Object.keys(result.current.storeRef.current)).toHaveLength(initial + DAY_SLIP_ARCHIVE_PAGE_SIZE);
    expect(result.current.archiveHasMore).toBe(true);
    // Die nächste Seite schließt genau an die älteste geladene Zeile an.
    expect(result.current.storeRef.current[dayKeyBefore(DAY_SLIP_LOAD_WINDOW_DAYS + DAY_SLIP_ARCHIVE_PAGE_SIZE)]).toBeTruthy();

    await act(async () => {
      expect(await result.current.loadArchivePage()).toBe(DAY_SLIP_ARCHIVE_PAGE_SIZE);
    });
    expect(Object.keys(result.current.storeRef.current)).toHaveLength(initial + 2 * DAY_SLIP_ARCHIVE_PAGE_SIZE);
    expect(result.current.storeRef.current[dayKeyBefore(DAY_SLIP_LOAD_WINDOW_DAYS + 2 * DAY_SLIP_ARCHIVE_PAGE_SIZE)]).toBeTruthy();
  });

  it("springt direkt zu einem alten Datum, ohne Seiten davor zu laden", async () => {
    seedYears(200);
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(result.current.ready).toBe(true));
    const target = dayKeyBefore(180);
    const before = Object.keys(result.current.storeRef.current).length;

    await act(async () => {
      expect(await result.current.loadArchiveDay(target)).toBe(true);
    });

    expect(Object.keys(result.current.storeRef.current)).toHaveLength(before + 1);
    expect(result.current.storeRef.current[target]?.completedAt).toBeTruthy();
  });

  it("meldet fehlende Tage, statt einen leeren Zettel zu öffnen", async () => {
    seedYears(10);
    const { result } = renderHook(() => useDaySlipPersistence("user-a", "tenant"));
    await waitFor(() => expect(result.current.ready).toBe(true));

    await act(async () => {
      expect(await result.current.loadArchiveDay(dayKeyBefore(500))).toBe(false);
    });
    expect(result.current.storeRef.current[dayKeyBefore(500)]).toBeUndefined();
  });
});
