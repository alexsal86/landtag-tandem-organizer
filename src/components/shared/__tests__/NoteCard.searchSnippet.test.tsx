import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { NoteCard } from "../NoteCard";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { QuickNote } from "@/features/quick-notes/types";

// Die Farbpalette hängt am Auth-Kontext und ist für die Fundstelle nicht relevant.
vi.mock("@/components/my-work/useNoteColorPalette", () => ({
  useNoteColorPalette: () => ({ palette: [], save: vi.fn() }),
}));

const note: QuickNote = {
  id: "note", user_id: "user", tenant_id: "tenant", revision: 3,
  title: "Haushalt", content: "<p>Der Haushaltsplan 2027</p>", color: null, is_pinned: false,
  created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z",
};

const noop = vi.fn();

function renderCard(overrides: Partial<Parameters<typeof NoteCard>[0]> = {}) {
  return render(
    <MemoryRouter>
      <TooltipProvider>
      <NoteCard
      note={note}
      userId="user"
      isExpanded={false}
      isDetailsExpanded={false}
      colorModeUpdating={null}
      onToggleExpand={noop}
      onToggleDetailsExpand={noop}
      onTogglePin={noop}
      onDelete={noop}
      onArchive={noop}
      onSetPriority={noop}
      onSetColor={noop}
      onSetColorMode={noop}
      onSetFollowUp={noop}
      onOpenDatePicker={noop}
      onCreateTask={noop}
      onRemoveTask={noop}
      onCreateDecision={noop}
      onRemoveDecision={noop}
      onCreateCaseItem={noop}
      onRemoveCaseItem={noop}
      onOpenMeetingSelector={noop}
      onRemoveFromMeeting={noop}
      onOpenEdit={noop}
      onOpenVersionHistory={noop}
      onSplitNote={noop}
      onShare={noop}
      {...overrides}
      />
      </TooltipProvider>
    </MemoryRouter>,
  );
}

describe("Suchausschnitt auf der Notizkarte", () => {
  it("zeigt die markierte Fundstelle statt der rohen Marker", () => {
    renderCard({ searchSnippet: "Der [[[Haushaltsplan]]] 2027" });

    const snippet = document.querySelector("[data-note-search-snippet]");
    expect(snippet).not.toBeNull();
    expect(snippet?.querySelector("mark")?.textContent).toBe("Haushaltsplan");
    expect(snippet?.textContent).not.toContain("[[[");
    expect(snippet?.textContent).not.toContain("]]]");
  });

  it("zeigt außerhalb der Suche keinen Ausschnitt", () => {
    renderCard();

    expect(document.querySelector("[data-note-search-snippet]")).toBeNull();
  });
});
