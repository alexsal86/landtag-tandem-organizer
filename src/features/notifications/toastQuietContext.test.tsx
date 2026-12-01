import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { areSuccessToastsHeld, holdSuccessToasts, releaseSuccessToasts, resetSuccessToastHold } from "./toastQuietContext";
import { useUnsavedChangesToastHold } from "./useUnsavedChangesToastHold";

afterEach(() => resetSuccessToastHold());

describe("ruhiger Toast-Kontext bei ungespeicherten Änderungen", () => {
  it("hält Erfolge nur so lange, wie der Editor ungespeicherte Änderungen meldet", () => {
    const { rerender, unmount } = renderHook(
      ({ dirty }: { dirty: boolean }) => useUnsavedChangesToastHold(dirty),
      { initialProps: { dirty: true } },
    );

    expect(areSuccessToastsHeld()).toBe(true);

    rerender({ dirty: false });
    expect(areSuccessToastsHeld()).toBe(false);

    rerender({ dirty: true });
    expect(areSuccessToastsHeld()).toBe(true);

    unmount();
    expect(areSuccessToastsHeld()).toBe(false);
  });

  it("bleibt ruhig, solange ein zweiter Editor noch Änderungen hält", () => {
    holdSuccessToasts("editor-a");
    holdSuccessToasts("editor-b");

    releaseSuccessToasts("editor-a");
    expect(areSuccessToastsHeld()).toBe(true);

    releaseSuccessToasts("editor-b");
    expect(areSuccessToastsHeld()).toBe(false);
  });
});
