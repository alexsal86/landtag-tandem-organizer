import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NoteDialogs } from "../NoteDialogs";
import type { QuickNote } from "@/features/quick-notes/types";

vi.mock("@/features/quick-notes/components/QuickNoteRichTextEditor", () => ({
  QuickNoteRichTextEditor: () => null,
}));
vi.mock("@/components/ui/SimpleRichTextEditor", () => ({ default: () => null }));
// Nur der Bearbeiten-Dialog ist Gegenstand dieses Tests; die übrigen Dialoge
// bräuchten Auth-/Tenant-Kontext und werden hier nicht geprüft.
vi.mock("@/components/shared/GlobalNoteShareDialog", () => ({ GlobalNoteShareDialog: () => null }));
vi.mock("@/components/shared/NoteShareDialog", () => ({ NoteShareDialog: () => null }));
vi.mock("@/components/shared/NoteDecisionCreator", () => ({ NoteDecisionCreator: () => null }));
vi.mock("@/components/widgets/MeetingNoteSelector", () => ({ MeetingNoteSelector: () => null }));

const note: QuickNote = {
  id: "note", user_id: "user", tenant_id: "tenant", revision: 4,
  title: "Titel", content: "<p>Original</p>", color: null, is_pinned: false,
  created_at: "", updated_at: "",
};

const noop = vi.fn();

function props(overrides: Partial<ComponentProps<typeof NoteDialogs>> = {}): ComponentProps<typeof NoteDialogs> {
  return {
    meetingSelectorOpen: false, setMeetingSelectorOpen: noop, noteForMeeting: null,
    addNoteToMeeting: noop, markForNextJourFixe: noop,
    datePickerOpen: false, setDatePickerOpen: noop, noteForDatePicker: null, handleSetFollowUp: noop,
    saveDraftAsCopy: noop,
    editDialogOpen: true, setEditDialogOpen: noop, editingNote: note,
    editTitle: "", setEditTitle: noop, editContent: "", setEditContent: noop,
    savingEdit: false, handleSaveEdit: noop,
    shareDialogOpen: false, setShareDialogOpen: noop, noteForShare: null, setNoteForShare: noop, loadNotes: noop,
    globalShareDialogOpen: false, setGlobalShareDialogOpen: noop,
    decisionCreatorOpen: false, setDecisionCreatorOpen: noop, noteForDecision: null, setNoteForDecision: noop,
    versionHistoryOpen: false, setVersionHistoryOpen: noop, versionHistoryNote: null, versions: [], restoreVersion: noop,
    confirmDeleteTaskNote: null, setConfirmDeleteTaskNote: noop, removeTaskFromNote: noop,
    confirmRemoveDecision: null, setConfirmRemoveDecision: noop, removeDecisionFromNote: noop,
    confirmRemoveCaseItem: null, setConfirmRemoveCaseItem: noop, removeCaseItemFromNote: noop,
    confirmDeleteLinkedNote: null, setConfirmDeleteLinkedNote: noop,
    deleteLinkedTask: false, setDeleteLinkedTask: noop, deleteLinkedDecision: false, setDeleteLinkedDecision: noop,
    deleteLinkedCaseItem: false, setDeleteLinkedCaseItem: noop, deleteLinkedMeeting: false, setDeleteLinkedMeeting: noop,
    handleDeleteNoteWithLinks: noop,
    ...overrides,
  };
}

describe("note edit dialog buttons", () => {
  it("allows saving an existing note whose title and content are both empty", () => {
    const handleSaveEdit = vi.fn();
    render(<NoteDialogs {...props({ handleSaveEdit })} />);

    const save = screen.getByRole("button", { name: "Speichern" });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(handleSaveEdit).toHaveBeenCalledOnce();
  });

  it("keeps 'Als neue Notiz sichern' blocked for a completely empty text", () => {
    render(<NoteDialogs {...props()} />);

    expect(screen.getByRole("button", { name: "Als neue Notiz sichern" })).toBeDisabled();
  });

  it("offers the copy as soon as text exists", () => {
    render(<NoteDialogs {...props({ editContent: "<p>Rest</p>" })} />);

    expect(screen.getByRole("button", { name: "Als neue Notiz sichern" })).toBeEnabled();
  });
});
