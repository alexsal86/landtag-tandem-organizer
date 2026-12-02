import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DaySlipPages } from "../DaySlipPages";

it("zählt die weiteren Zeilen und blättert um eine Ansicht weiter", () => {
  const height = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(100);
  let offset = 0;
  const bounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const rowTop = this.dataset.top;
    return rowTop ? new DOMRect(0, Number(rowTop) - offset, 200, 30) : new DOMRect(0, 0, 200, 100);
  });
  try {
    const { container } = render(<DaySlipPages>
      <p className="day-slip-item" data-top="20">Sichtbar</p>
      <p className="day-slip-item" data-top="90">Teilweise sichtbar</p>
      <p className="day-slip-item" data-top="125">Weiter unten</p>
    </DaySlipPages>);
    const viewport = container.querySelector<HTMLElement>(".overflow-y-auto")!;
    const scrollBy = vi.fn(() => {
      offset = 100;
      fireEvent.scroll(viewport);
    });
    viewport.scrollBy = scrollBy;
    fireEvent.click(screen.getByRole("button", { name: "2 weitere Zeilen" }));
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 100 }));
    expect(screen.queryByRole("button", { name: /weitere Zeile/ })).not.toBeInTheDocument();
  } finally {
    height.mockRestore();
    bounds.mockRestore();
  }
});
