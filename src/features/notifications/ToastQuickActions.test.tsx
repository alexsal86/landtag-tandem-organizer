import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ToastQuickActions, type ToastQuickAction } from "./ToastQuickActions";

const action = (over: Partial<ToastQuickAction> = {}): ToastQuickAction => ({
  id: "a1",
  label: "Erledigt",
  successMessage: "Aufgabe erledigt",
  run: vi.fn().mockResolvedValue(undefined),
  ...over,
});

describe("ToastQuickActions", () => {
  it("führt die Aktion aus und bestätigt im selben Toast", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const onSettled = vi.fn();
    render(<ToastQuickActions actions={[action({ run })]} onSettled={onSettled} />);

    fireEvent.click(screen.getByRole("button", { name: /Erledigt/ }));

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Aufgabe erledigt"));
    expect(run).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("bleibt bei einem Fehler im Toast und erlaubt den nächsten Versuch", async () => {
    const run = vi.fn().mockRejectedValue(new Error("42501"));
    render(<ToastQuickActions actions={[action({ run })]} />);

    fireEvent.click(screen.getByRole("button", { name: /Erledigt/ }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Nicht ausgeführt"));
    expect(screen.getByRole("button", { name: /Erledigt/ })).toBeEnabled();
  });

  it("sperrt während der Ausführung alle Schaltflächen", async () => {
    let resolve: () => void = () => undefined;
    const run = vi.fn().mockImplementation(() => new Promise<void>((done) => { resolve = done; }));
    render(
      <ToastQuickActions
        actions={[action({ run }), action({ id: "a2", label: "Gesehen", run: vi.fn() })]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Erledigt/ }));

    await waitFor(() => expect(screen.getByRole("button", { name: /Gesehen/ })).toBeDisabled());
    resolve();
    await waitFor(() => expect(screen.getByRole("status")).toBeInTheDocument());
  });

  it("rendert ohne Aktionen nichts", () => {
    const { container } = render(<ToastQuickActions actions={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
