import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotesArchive } from "../NotesArchive";

const mocks = vi.hoisted(() => ({
  restoreTrashed: vi.fn(),
  changeDeleteDeadline: vi.fn(),
  fetchTrashedNote: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  actionError: vi.fn(),
}));

// Der Papierkorb enthält eine Notiz; das Archiv bleibt leer, damit nur der
// Wiederherstellen-Knopf des Papierkorbs erreichbar ist.
vi.mock("@/features/quick-notes/useNoteArchive", () => {
  const trashed = {
    id: "note", user_id: "user", tenant_id: "tenant", revision: 4,
    title: "Titel", content: "<p>Text</p>", color: null, is_pinned: false,
    created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z",
    archived_at: null, deleted_at: "2026-12-02T10:00:00Z", permanent_delete_at: "2026-12-20T10:00:00Z",
  };
  const bucket = (items: unknown[]) => ({
    enabled: true, items, pending: false, initialLoading: false, isError: false,
    hasMore: false, loadingMore: false, loadMore: vi.fn(),
  });
  return {
    useNoteArchive: (bucketName: "archive" | "trash") => bucket(bucketName === "trash" ? [trashed] : []),
  };
});
// Der Papierkorb-Stand wird gezielt für eine Notiz geprüft, nicht über die
// gerade gefilterte Liste.
vi.mock("@/features/quick-notes/archive", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/quick-notes/archive")>()),
  fetchTrashedNote: mocks.fetchTrashedNote,
}));
vi.mock("@/features/quick-notes/repository", () => ({ getNotesRepository: () => ({}) }));
vi.mock("@/features/quick-notes/gateway", () => ({
  createQuickNoteGateway: () => ({
    restoreTrashed: mocks.restoreTrashed,
    changeDeleteDeadline: mocks.changeDeleteDeadline,
  }),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "user" } }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: { id: "tenant" } }) }));
vi.mock("@/lib/notify", () => ({
  notify: { error: mocks.error, success: mocks.success, actionError: mocks.actionError, info: vi.fn() },
}));
// Der Kalender ist nicht Gegenstand dieses Tests: Ein Klick liefert ein festes Datum.
vi.mock("@/components/ui/calendar", () => ({
  Calendar: ({ onSelect }: { onSelect: (date: Date) => void }) => (
    <button type="button" onClick={() => onSelect(new Date("2026-12-22T00:00:00Z"))}>Testdatum</button>
  ),
}));

function renderArchive() {
  const onRestore = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <NotesArchive onRestore={onRestore} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText("Papierkorb"));
  return { onRestore };
}

beforeEach(() => {
  mocks.restoreTrashed.mockReset().mockResolvedValue(false);
  mocks.changeDeleteDeadline.mockReset().mockResolvedValue(false);
  mocks.fetchTrashedNote.mockReset().mockResolvedValue(false);
  mocks.error.mockReset();
  mocks.success.mockReset();
  mocks.actionError.mockReset();
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe("leere Antwort im Papierkorb", () => {
  it("meldet keinen Berechtigungsfehler, wenn ein anderer Tab die Notiz bereits wiederhergestellt hat", async () => {
    const { onRestore } = renderArchive();

    fireEvent.click(screen.getByTitle("Wiederherstellen"));

    await waitFor(() => expect(mocks.fetchTrashedNote).toHaveBeenCalledOnce());
    expect(mocks.fetchTrashedNote).toHaveBeenCalledWith({ userId: "user", tenantId: "tenant" }, "note");
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
    expect(onRestore).toHaveBeenCalledOnce();
  });

  it("meldet den Berechtigungsfehler, wenn die Notiz nach dem Neuladen noch im Papierkorb steht", async () => {
    mocks.fetchTrashedNote.mockResolvedValue(true);
    renderArchive();

    fireEvent.click(screen.getByTitle("Wiederherstellen"));

    await waitFor(() => expect(mocks.error)
      .toHaveBeenCalledWith("Keine Berechtigung zum Wiederherstellen dieser Notiz"));
  });

  it("meldet keinen Berechtigungsfehler für die Löschfrist, wenn die Notiz inzwischen verschwunden ist", async () => {
    renderArchive();

    fireEvent.click(screen.getByTitle("Löschdatum ändern"));
    fireEvent.click(await screen.findByText("Testdatum"));

    await waitFor(() => expect(mocks.fetchTrashedNote).toHaveBeenCalledOnce());
    expect(mocks.changeDeleteDeadline).toHaveBeenCalledOnce();
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("meldet den Berechtigungsfehler auch bei aktivem Filter „Läuft bald ab“", async () => {
    // Die gefilterte Liste blendet die Notiz aus; der gezielte Papierkorb-Stand
    // zeigt sie weiterhin – der Filter darf die Meldung nicht unterdrücken.
    mocks.fetchTrashedNote.mockResolvedValue(true);
    renderArchive();

    fireEvent.keyDown(screen.getByRole("combobox", { name: "Papierkorb filtern" }), { key: "ArrowDown" });
    fireEvent.keyDown(await screen.findByRole("option", { name: "Läuft bald ab" }), { key: "Enter" });
    fireEvent.click(screen.getByTitle("Wiederherstellen"));

    await waitFor(() => expect(mocks.error)
      .toHaveBeenCalledWith("Keine Berechtigung zum Wiederherstellen dieser Notiz"));
    expect(mocks.fetchTrashedNote).toHaveBeenCalledWith({ userId: "user", tenantId: "tenant" }, "note");
  });

  it("meldet den Berechtigungsfehler für die Löschfrist, wenn die Notiz noch im Papierkorb steht", async () => {
    mocks.fetchTrashedNote.mockResolvedValue(true);
    renderArchive();

    fireEvent.click(screen.getByTitle("Löschdatum ändern"));
    fireEvent.click(await screen.findByText("Testdatum"));

    await waitFor(() => expect(mocks.error)
      .toHaveBeenCalledWith("Keine Berechtigung zum Ändern dieser Löschfrist"));
  });
});
