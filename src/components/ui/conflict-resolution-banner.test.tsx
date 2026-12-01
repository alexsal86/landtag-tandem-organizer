import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ConflictResolutionBanner } from "./conflict-resolution-banner";

describe("ConflictResolutionBanner", () => {
  it("bietet Serverstand, Kopie und die Ausführung der Aktionen", async () => {
    const onLoadServer = vi.fn();
    const onSaveCopy = vi.fn();

    render(
      <ConflictResolutionBanner
        description="Der Text wurde parallel geändert."
        onLoadServer={onLoadServer}
        onSaveCopy={onSaveCopy}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Der Text wurde parallel geändert.");
    expect(screen.getByRole("button", { name: /Meine Fassung als Kopie sichern/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Serverstand laden/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Meine Fassung als Kopie sichern/ }));
    await waitFor(() => expect(onSaveCopy).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("status")).toHaveTextContent("Kopie gesichert");

    fireEvent.click(screen.getByRole("button", { name: /Serverstand laden/ }));
    await waitFor(() => expect(onLoadServer).toHaveBeenCalledTimes(1));
  });

  it("öffnet einen zurückgegebenen Vergleich ohne automatische Übernahme", async () => {
    const onCompare = vi.fn().mockResolvedValue({
      local: "Lokaler Text",
      server: "Servertext",
      localLabel: "Meine Fassung",
      serverLabel: "Serverstand",
    });

    render(
      <ConflictResolutionBanner
        description="Bitte prüfen."
        onLoadServer={() => undefined}
        onSaveCopy={() => undefined}
        onCompare={onCompare}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Vergleich anzeigen/ }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Konfliktvergleich")).toBeInTheDocument();
    expect(screen.getByText("Lokaler Text")).toBeInTheDocument();
    expect(screen.getByText("Servertext")).toBeInTheDocument();
    expect(screen.getByText(/nichts automatisch übernommen/)).toBeInTheDocument();
  });
});
