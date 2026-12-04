import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  insert: vi.fn(),
  single: vi.fn(),
  notifyTaskShared: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
  DialogDescription: ({ children }: { children: ReactNode }) => <p>{children}</p>,
  DialogFooter: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({ currentTenant: { id: "tenant-1" } }),
}));

vi.mock("@/hooks/useTenantProfiles", () => ({
  useTenantProfiles: () => ({
    data: [
      { user_id: "user-1", display_name: "Ich" },
      { user_id: "user-2", display_name: "Kollegin" },
    ],
    isLoading: false,
    error: null,
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      insert: mocks.insert.mockReturnValue({
        select: () => ({ single: mocks.single }),
      }),
    }),
  },
}));

vi.mock("@/utils/shareNotifications", () => ({
  notifyTaskShared: mocks.notifyTaskShared,
}));

vi.mock("@/lib/notify", () => ({
  notify: { success: mocks.success, error: mocks.error },
}));

import { LawSelectionTaskDialog } from "./LawSelectionTaskDialog";

const lawUrl =
  "https://example.test/wissen/gesetze/law-1?norm=de-bw%2Ftest%2Fparagraph-1";

function renderDialog(overrides: { text?: string } = {}) {
  const onClose = vi.fn();
  render(
    <LawSelectionTaskDialog
      text={overrides.text ?? "Erster Absatz mit Schulrecht."}
      provisionReference="§ 1 Abs. 1"
      lawTitle="Schulgesetz Baden-Württemberg"
      lawShortTitle="SchulG BW"
      lawUrl={lawUrl}
      onClose={onClose}
    />,
  );
  return { onClose };
}

beforeEach(() => {
  mocks.insert.mockReset();
  mocks.single.mockReset().mockResolvedValue({
    data: { id: "task-1", title: "Erster Absatz mit Schulrecht." },
    error: null,
  });
  mocks.notifyTaskShared.mockReset().mockResolvedValue(undefined);
  mocks.success.mockReset();
  mocks.error.mockReset();
});

it("übernimmt Markierung, Norm und Gesetzeslink in die Aufgabe", async () => {
  const { onClose } = renderDialog();

  expect(screen.getByLabelText("Titel")).toHaveValue(
    "Erster Absatz mit Schulrecht.",
  );
  const description = screen.getByLabelText(
    "Beschreibung",
  ) as HTMLTextAreaElement;
  expect(description.value).toContain(
    "Schulgesetz Baden-Württemberg, § 1 Abs. 1",
  );
  expect(description.value).toContain(lawUrl);
  expect(screen.getByRole("option", { name: "Kollegin" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Aufgabe erstellen" }));

  await waitFor(() => expect(mocks.insert).toHaveBeenCalledTimes(1));
  expect(mocks.insert).toHaveBeenCalledWith(
    expect.objectContaining({
      user_id: "user-1",
      tenant_id: "tenant-1",
      title: "Erster Absatz mit Schulrecht.",
      assigned_to: null,
      due_date: null,
      status: "todo",
      priority: "medium",
      category: "personal",
    }),
  );
  expect(mocks.insert.mock.calls[0][0].description).toContain(
    "<br><br>Quelle: Schulgesetz Baden-Württemberg, § 1 Abs. 1",
  );
  expect(mocks.success).toHaveBeenCalledWith("Aufgabe erstellt");
  expect(mocks.notifyTaskShared).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
});

it("benachrichtigt die zugewiesene Person wie eine normal erstellte Aufgabe", async () => {
  mocks.single.mockResolvedValue({
    data: { id: "task-7", title: "Schulgesetz prüfen" },
    error: null,
  });
  renderDialog();

  fireEvent.change(screen.getByLabelText("Titel"), {
    target: { value: "Schulgesetz prüfen" },
  });
  fireEvent.change(screen.getByLabelText("Zuständig"), {
    target: { value: "user-2" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Aufgabe erstellen" }));

  await waitFor(() =>
    expect(mocks.notifyTaskShared).toHaveBeenCalledTimes(1),
  );
  expect(mocks.notifyTaskShared).toHaveBeenCalledWith({
    recipientUserId: "user-2",
    senderName: "Ich",
    itemTitle: "Schulgesetz prüfen",
    itemId: "task-7",
    tenantId: "tenant-1",
  });
});

it("benachrichtigt nicht, wenn die Aufgabe der erstellenden Person zugewiesen ist", async () => {
  renderDialog();

  fireEvent.change(screen.getByLabelText("Zuständig"), {
    target: { value: "user-1" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Aufgabe erstellen" }));

  await waitFor(() => expect(mocks.success).toHaveBeenCalled());
  expect(mocks.notifyTaskShared).not.toHaveBeenCalled();
});

it("verlangt einen Titel und meldet Speicherfehler", async () => {
  mocks.single.mockResolvedValue({
    data: null,
    error: new Error("RLS"),
  });
  renderDialog();

  fireEvent.change(screen.getByLabelText("Titel"), {
    target: { value: "   " },
  });
  expect(
    screen.getByRole("button", { name: "Aufgabe erstellen" }),
  ).toBeDisabled();

  fireEvent.change(screen.getByLabelText("Titel"), {
    target: { value: "Schulgesetz prüfen" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Aufgabe erstellen" }));

  await waitFor(() =>
    expect(mocks.error).toHaveBeenCalledWith(
      "Aufgabe konnte nicht erstellt werden.",
    ),
  );
  expect(mocks.success).not.toHaveBeenCalled();
});
