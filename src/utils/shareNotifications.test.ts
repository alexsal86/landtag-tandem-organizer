import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: mocks.rpc },
}));

import { notifyTaskShared } from "./shareNotifications";

const params = {
  recipientUserId: "user-2",
  senderName: "Alice",
  itemTitle: "Aufgabe",
  itemId: "task-1",
  tenantId: "tenant-1",
};

describe("notifyTaskShared meldet das Zustell-Ergebnis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("meldet true, wenn die Benachrichtigung geschrieben wurde", async () => {
    mocks.rpc.mockResolvedValue({ error: null });
    await expect(notifyTaskShared(params)).resolves.toBe(true);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "create_tenant_notification",
      expect.objectContaining({ tenant_id_param: "tenant-1" }),
    );
  });

  it("meldet false, wenn die Benachrichtigung fehlschlägt", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "kaputt" } });
    await expect(notifyTaskShared(params)).resolves.toBe(false);
  });

  it("meldet false ohne Mandanten, statt still zu gelingen", async () => {
    await expect(
      notifyTaskShared({ ...params, tenantId: null }),
    ).resolves.toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
