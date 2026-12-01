import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InlineActionFeedback, useInlineActionFeedback } from "./inline-action-feedback";

afterEach(() => {
  vi.useRealTimers();
});

describe("InlineActionFeedback", () => {
  it("meldet die Bestätigung höflich als Status", () => {
    render(<InlineActionFeedback message="Kopiert" />);

    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Kopiert");
    expect(status).toHaveAttribute("aria-live", "polite");
  });

  it("blendet die Bestätigung nach kurzer Zeit wieder aus", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useInlineActionFeedback(1000));

    act(() => result.current.show("Angepinnt"));
    expect(result.current.message).toBe("Angepinnt");

    act(() => vi.advanceTimersByTime(1000));
    expect(result.current.message).toBeNull();
  });
});
