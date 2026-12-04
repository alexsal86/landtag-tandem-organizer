import {
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  loadTenants: vi.fn(),
  loadUsers: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: "platform" } }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: mocks.invoke },
    from: () => ({
      select: () => ({
        eq: () => ({ is: async () => ({ data: [], error: null }) }),
      }),
    }),
  },
}));
vi.mock("./superadminTenant/useSuperadminTenantData", () => ({
  useSuperadminTenantData: () => ({
    isPlatformAdmin: true,
    roleCheckLoading: false,
    loading: false,
    usersLoading: false,
    tenants: [
      {
        id: "office",
        name: "Büro Test",
        tenant_type: "buero",
        is_active: true,
        created_at: "2026-12-04",
      },
      {
        id: "faction",
        name: "Fraktion Test",
        tenant_type: "fraktion",
        is_active: true,
        created_at: "2026-12-04",
      },
      {
        id: "inactive",
        name: "Inaktives Büro",
        tenant_type: "buero",
        is_active: false,
        created_at: "2026-12-04",
      },
    ],
    allUsers: [],
    setTenants: vi.fn(),
    setAllUsers: vi.fn(),
    loadTenants: mocks.loadTenants,
    loadAllUsers: mocks.loadUsers,
  }),
}));
vi.mock("./tenant-wizard/TenantProvisioningWizard", () => ({
  TenantProvisioningWizard: () => null,
}));
vi.mock("./tenant-wizard/TenantHealthBadges", () => ({
  TenantHealthBadges: () => null,
}));
vi.mock("./tenant-wizard/CloneDataDrawer", () => ({
  CloneDataDrawer: () => null,
}));
vi.mock("./LegacyMatrixRevocationCard", () => ({
  LegacyMatrixRevocationCard: () => null,
}));
vi.mock("@/lib/notify", () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}));
// Keep the form and shared role rules real; make Radix selection deterministic.
vi.mock("@/components/ui/select", () => ({
  Select: ({
    children,
    value,
    onValueChange,
  }: {
    children: ReactNode;
    value: string;
    onValueChange: (value: string) => void;
  }) => (
    <select
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
    >
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ children, value }: { children: ReactNode; value: string }) => (
    <option value={value}>{children}</option>
  ),
}));
import { SuperadminTenantManagement } from "./SuperadminTenantManagement";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.invoke.mockResolvedValue({
    data: { success: true, user: { password: "test-password" } },
    error: null,
  });
});

it("wechselt typgerecht zwischen Büro- und Fraktionsrollen und sendet den Fraktionsmandanten", async () => {
  render(<SuperadminTenantManagement />);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Neuer Benutzer" }), {
    button: 0,
    ctrlKey: false,
  });
  const panel = screen.getByRole("tabpanel", { name: "Neuer Benutzer" });
  const [tenant, role] = within(panel).getAllByRole("combobox");
  expect(
    within(tenant).queryByRole("option", { name: "Inaktives Büro" }),
  ).not.toBeInTheDocument();
  fireEvent.change(tenant, { target: { value: "office" } });
  expect(role).toHaveValue("mitarbeiter");
  expect(within(role).getAllByRole("option")).toHaveLength(4);
  fireEvent.change(role, { target: { value: "abgeordneter" } });
  fireEvent.change(tenant, { target: { value: "faction" } });
  expect(role).toHaveValue("fraktionsverwaltung");
  expect(
    within(role).queryByRole("option", { name: "Abgeordneter" }),
  ).not.toBeInTheDocument();
  expect(
    within(role).getByRole("option", { name: "Parlamentarischer Berater" }),
  ).toBeInTheDocument();
  fireEvent.change(role, { target: { value: "fraktionsgeschaeftsfuehrer" } });
  fireEvent.change(tenant, { target: { value: "office" } });
  expect(role).toHaveValue("mitarbeiter");
  fireEvent.change(tenant, { target: { value: "faction" } });
  fireEvent.change(screen.getByPlaceholderText("benutzer@beispiel.de"), {
    target: { value: "fraktion@example.org" },
  });
  fireEvent.change(screen.getByPlaceholderText("Max Mustermann"), {
    target: { value: "Fraktion Test" },
  });
  fireEvent.click(
    within(panel).getByRole("button", { name: "Benutzer erstellen" }),
  );
  await waitFor(() =>
    expect(mocks.invoke).toHaveBeenCalledWith("manage-tenant-user", {
      body: {
        action: "createUser",
        email: "fraktion@example.org",
        displayName: "Fraktion Test",
        role: "fraktionsverwaltung",
        tenantId: "faction",
      },
    }),
  );
  expect(await screen.findByText("test-password")).toBeInTheDocument();
});

it("öffnet die direkte Anlage im Fraktionsbereich mit vorbelegtem Mandanten", async () => {
  render(<SuperadminTenantManagement />);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Fraktion" }), {
    button: 0,
    ctrlKey: false,
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Fraktionsbenutzer erstellen" }),
  );
  const panel = screen.getByRole("tabpanel", { name: "Neuer Benutzer" });
  const [tenant, role] = within(panel).getAllByRole("combobox");
  expect(tenant).toHaveValue("faction");
  expect(role).toHaveValue("fraktionsverwaltung");
});
