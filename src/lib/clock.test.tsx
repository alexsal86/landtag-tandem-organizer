import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSharedNow, useSharedNow } from "./clock";

describe("shared dashboard clock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 5, 10, 0, 0));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives all subscribers the same tick instead of parallel timers", () => {
    const a = renderHook(() => useSharedNow());
    const b = renderHook(() => useSharedNow());
    expect(a.result.current).toBe(b.result.current);

    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    // Ein einziger globaler Timer treibt beide Hooks – identische Date-Instanz.
    expect(a.result.current).toBe(b.result.current);
    expect(a.result.current.getTime()).toBe(new Date(2026, 11, 5, 10, 0, 30).getTime());
  });

  it("stops the interval once no widget subscribes anymore", () => {
    const clearIntervalSpy = vi.spyOn(globalThis, "clearInterval");
    const view = renderHook(() => useSharedNow());
    view.unmount();
    expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
    clearIntervalSpy.mockRestore();
  });

  it("getSharedNow returns a fresh date when no timer is running", () => {
    vi.setSystemTime(new Date(2026, 11, 5, 12, 30, 0));
    expect(getSharedNow().getTime()).toBe(new Date(2026, 11, 5, 12, 30, 0).getTime());
  });

  it("does not create more than one interval for many widgets", () => {
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const hooks = Array.from({ length: 5 }, () => renderHook(() => useSharedNow()));
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);
    for (const hook of hooks) hook.unmount();
    setIntervalSpy.mockRestore();
  });

  it("keeps ticking while at least one subscriber remains", () => {
    const first = renderHook(() => useSharedNow());
    const second = renderHook(() => useSharedNow());
    first.unmount();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(second.result.current.getTime()).toBe(new Date(2026, 11, 5, 10, 0, 30).getTime());
    second.unmount();
  });
});
