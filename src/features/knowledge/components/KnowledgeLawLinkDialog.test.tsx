import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock("../laws/hooks", () => ({
  useKnowledgeLawMutations: () => ({
    mutateAsync: mocks.mutateAsync,
    isPending: false,
  }),
  useLegalAct: () => ({
    data: null,
    isPending: false,
    isError: false,
  }),
  useLaws: () => ({
    items: [],
    totalCount: 0,
    isPending: false,
    isError: false,
    isFetching: false,
    debouncing: false,
    refetch: vi.fn(),
  }),
}));

import { KnowledgeLawLinkDialog } from "./KnowledgeLawLinkDialog";

const question = {
  id: "question-1",
  tenant_id: "tenant-1",
  revision: 3,
  title: "Frage",
  archived_at: null,
  merged_into: null,
} as unknown as Parameters<typeof KnowledgeLawLinkDialog>[0]["question"];

const renderDialog = () =>
  render(
    <KnowledgeLawLinkDialog
      question={question}
      onClose={vi.fn()}
      onSaved={vi.fn()}
    />,
  );

describe("KnowledgeLawLinkDialog Suchfeld", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("speichert bei Enter in der Gesetzessuche nicht", () => {
    renderDialog();
    const search = screen.getByLabelText("Gesetz suchen");

    fireEvent.change(search, { target: { value: "Schul" } });
    const event = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    fireEvent(search, event);

    expect(event.defaultPrevented).toBe(true);
    expect(mocks.mutateAsync).not.toHaveBeenCalled();
  });
});
