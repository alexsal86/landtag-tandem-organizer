import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  insertSingle: vi.fn(),
  notifyTaskShared: vi.fn(),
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

const renderDialog = () =>
  render(
    <LawSelectionTaskDialog
      text="Auszug aus dem Wortlaut"
      provisionReference="§ 1"
      lawTitle="Testgesetz"
      lawUrl="https://example.test/gesetz"
      onClose={vi.fn()}
    />,
  );

const assignToBob = () => {
  fireEvent.change(screen.getByLabelText("Zuständig"), {
    target: { value: "user-2" },
  });
};

const submit = () => {
  fireEvent.click(screen.getByRole("button", { name: "Aufgabe erstellen" }));
};

describe("LawSelectionTaskDialog meldet die Benachrichtigung", () => {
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
  });
});
