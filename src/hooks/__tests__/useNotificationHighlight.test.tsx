import { act, render } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNotificationHighlight, type NotificationHighlightResult } from "@/hooks/useNotificationHighlight";

let api: NotificationHighlightResult;
let navigate: (to: string) => void;

function Probe({ waitForRender }: { waitForRender?: boolean }) {
  api = useNotificationHighlight(5000, { waitForRender });
  navigate = useNavigate();
  const location = useLocation();
  return <span data-testid="search">{location.search}</span>;
}

const renderAt = (search: string, waitForRender?: boolean) =>
  render(
    <MemoryRouter initialEntries={[`/notes${search}`]}>
      <Probe waitForRender={waitForRender} />
    </MemoryRouter>,
  );

const search = (container: HTMLElement) => container.querySelector('[data-testid="search"]')?.textContent ?? "";

beforeEach(() => {
  vi.useFakeTimers();
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useNotificationHighlight", () => {
  it("startet den Timeout erst, wenn das Ziel gerendert wurde", () => {
    const { container } = renderAt("?highlight=n1", true);

    expect(api.isHighlighted("n1")).toBe(true);
    act(() => { vi.advanceTimersByTime(6000); });
    // Noch nicht gerendert: weder Hervorhebung noch Parameter verschwinden.
    expect(api.isHighlighted("n1")).toBe(true);
    expect(search(container)).toContain("highlight=n1");

    const element = document.createElement("div");
    act(() => { api.highlightRef("n1")(element); });
    act(() => { vi.advanceTimersByTime(5000); });

    expect(api.isHighlighted("n1")).toBe(false);
    expect(search(container)).not.toContain("highlight");
    expect(element.scrollIntoView).toHaveBeenCalled();
  });

  it("behält ohne waitForRender das bisherige Verhalten", () => {
    const { container } = renderAt("?highlight=n1");

    act(() => { vi.advanceTimersByTime(5000); });

    expect(api.isHighlighted("n1")).toBe(false);
    expect(search(container)).not.toContain("highlight");
  });

  it("entfernt Hervorhebung und Parameter sofort, wenn das Ziel nicht sichtbar ist", () => {
    const { container } = renderAt("?highlight=n1", true);

    act(() => { api.clearHighlight(); });

    expect(api.isHighlighted("n1")).toBe(false);
    expect(search(container)).not.toContain("highlight");
  });

  it("übernimmt ein neues Ziel und wartet erneut auf dessen Rendern", () => {
    const { container } = renderAt("?highlight=n1", true);
    act(() => { api.highlightRef("n1")(document.createElement("div")); });

    act(() => { navigate("/notes?highlight=n2"); });

    expect(api.isHighlighted("n2")).toBe(true);
    act(() => { vi.advanceTimersByTime(6000); });
    // Das neue Ziel ist noch nicht gerendert: kein Timeout.
    expect(api.isHighlighted("n2")).toBe(true);
    expect(search(container)).toContain("highlight=n2");

    act(() => { api.highlightRef("n2")(document.createElement("div")); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(api.isHighlighted("n2")).toBe(false);
  });
});
