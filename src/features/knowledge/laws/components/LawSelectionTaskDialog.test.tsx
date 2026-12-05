import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  insertSingle: vi.fn(),
  notifyTaskShared: vi.fn(),
  onClose: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      insert: () => ({
        select: () => ({ single: mocks.insertSingle }),
      }),
    }),
  },
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "user-1" } }),
}));

vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({ currentTenant: { id: "tenant-1" } }),
}));

vi.mock("@/hooks/useTenantProfiles", () => ({
  useTenantProfiles: () => ({
    data: [{ user_id: "user-2", display_name: "Bob Beispiel" }],
    isLoading: false,
    error: null,
  }),
}));

vi.mock("@/lib/notify", () => ({
  notify: {
    success: mocks.success,
    warning: mocks.warning,
    error: mocks.error,
  },
}));

vi.mock("@/utils/shareNotifications", () => ({
  notifyTaskShared: mocks.notifyTaskShared,
}));

import { LawSelectionTaskDialog } from "./LawSelectionTaskDialog";

const renderDialog = ({
  linkTask,
}: {
  linkTask?: (taskId: string) => Promise<unknown>;
} = {}) =>
  render(
    <LawSelectionTaskDialog
      text="Auszug aus dem Wortlaut"
      provisionReference="§ 1"
      lawTitle="Testgesetz"
      lawUrl="https://example.test/gesetz"
      linkTask={linkTask}
      onClose={mocks.onClose}
    />,
  );

const assignToBob = () => {
  fireEvent.change(screen.getByLabelText("Zuständig"), {
    target: { value: "user-2" },
  });
};

const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Aufgabe erstellen" }));

const retryLink = () =>
  fireEvent.click(
    screen.getByRole("button", { name: "Normbezug erneut versuchen" }),
  );

describe("LawSelectionTaskDialog meldet getrennte Erfolgspfade", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.insertSingle.mockResolvedValue({
      data: { id: "task-1", title: "Auszug aus dem Wortlaut" },
      error: null,
    });
  });

  it("bestätigt die Aufgabe, wenn die Benachrichtigung zugestellt wurde", async () => {
    mocks.notifyTaskShared.mockResolvedValue(true);
    renderDialog();
    assignToBob();
    submit();

    await waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith("Aufgabe erstellt"),
    );
    expect(mocks.warning).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.onClose).toHaveBeenCalledTimes(1);
  });

  it("meldet die fehlgeschlagene Benachrichtigung trotz erstellter Aufgabe", async () => {
    mocks.notifyTaskShared.mockResolvedValue(false);
    renderDialog();
    assignToBob();
    submit();

    await waitFor(() => expect(mocks.warning).toHaveBeenCalled());
    expect(mocks.warning.mock.calls[0][0]).toMatch(/Aufgabe erstellt/);
    expect(mocks.warning.mock.calls[0][0]).toMatch(/Benachrichtigung/);
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.onClose).toHaveBeenCalledTimes(1);
  });

  it("behandelt eine geworfene Benachrichtigung nicht als Fehler der Aufgabe", async () => {
    mocks.notifyTaskShared.mockRejectedValue(new Error("Netzfehler"));
    renderDialog();
    assignToBob();
    submit();

    await waitFor(() => expect(mocks.warning).toHaveBeenCalled());
    expect(mocks.warning.mock.calls[0][0]).toMatch(/Benachrichtigung/);
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.insertSingle).toHaveBeenCalledTimes(1);
  });

  it("verknüpft nach einem Normfehler nur den Bezug und legt keine zweite Aufgabe an", async () => {
    const linkTask = vi
      .fn<(taskId: string) => Promise<unknown>>()
      .mockRejectedValueOnce(new Error("Normbezug fehlgeschlagen"))
      .mockResolvedValueOnce({ id: "link-1" });
    renderDialog({ linkTask });
    submit();

    await waitFor(() => expect(mocks.warning).toHaveBeenCalled());
    expect(mocks.warning.mock.calls[0][0]).toBe(
      "Aufgabe erstellt – Normverknüpfung fehlgeschlagen",
    );
    expect(mocks.warning.mock.calls[0][1]).toMatchObject({
      description: expect.stringContaining("keine zweite Aufgabe"),
    });
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.insertSingle).toHaveBeenCalledTimes(1);
    expect(linkTask).toHaveBeenCalledTimes(1);
    expect(linkTask).toHaveBeenCalledWith("task-1");
    expect(mocks.onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Titel")).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Erneut versuchen speichert nur den Normbezug",
    );

    retryLink();

    await waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith("Aufgabe erstellt"),
    );
    expect(mocks.insertSingle).toHaveBeenCalledTimes(1);
    expect(linkTask).toHaveBeenCalledTimes(2);
    expect(mocks.warning).toHaveBeenCalledTimes(1);
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.onClose).toHaveBeenCalledTimes(1);
  });

  it("meldet einen fehlgeschlagenen Insert als Fehler und erstellt erst nach einem erneuten Versuch genau eine Aufgabe", async () => {
    mocks.insertSingle.mockResolvedValueOnce({
      data: null,
      error: { message: "Datenbank nicht erreichbar" },
    });
    const linkTask = vi.fn().mockResolvedValue({ id: "link-1" });
    renderDialog({ linkTask });
    submit();

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith("Aufgabe konnte nicht erstellt werden."));
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.warning).not.toHaveBeenCalled();
    expect(linkTask).not.toHaveBeenCalled();
    expect(mocks.onClose).not.toHaveBeenCalled();

    mocks.insertSingle.mockResolvedValue({
      data: { id: "task-1", title: "Auszug aus dem Wortlaut" },
      error: null,
    });
    submit();

    await waitFor(() =>
      expect(mocks.success).toHaveBeenCalledWith("Aufgabe erstellt"),
    );
    expect(mocks.insertSingle).toHaveBeenCalledTimes(2);
    expect(linkTask).toHaveBeenCalledTimes(1);
    expect(mocks.onClose).toHaveBeenCalledTimes(1);
  });
});
