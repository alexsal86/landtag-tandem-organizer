import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ContactFavoriteStar } from "./ContactFavoriteStar";

describe("ContactFavoriteStar", () => {
  it("bestätigt einen erfolgreichen Favoritenwechsel direkt am Stern", async () => {
    const onToggle = vi.fn().mockResolvedValue(true);
    render(
      <ContactFavoriteStar
        contact={{ id: "contact-1", is_favorite: false }}
        onToggle={onToggle}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Als Favorit markieren" }));

    expect(onToggle).toHaveBeenCalledWith("contact-1", true);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Als Favorit markiert"),
    );
  });

  it("zeigt keine Bestätigung, wenn das Speichern fehlschlägt", async () => {
    const onToggle = vi.fn().mockResolvedValue(false);
    render(
      <ContactFavoriteStar
        contact={{ id: "contact-1", is_favorite: true }}
        onToggle={onToggle}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Favorit entfernen" }));

    await waitFor(() => expect(onToggle).toHaveBeenCalledWith("contact-1", false));
    expect(screen.getByRole("status")).toHaveTextContent("");
  });
});
