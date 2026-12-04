import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GlobalSearchCommand } from "./GlobalSearchCommand";
import { CommandSearchTrigger } from "@/components/navigation/appNavigation/SidebarControls";
import { mockSupabaseClient } from "@/test/mockSupabaseClient";

const state = vi.hoisted(() => ({
  user: { id: "user-a" },
  tenant: { id: "tenant-a" },
  allowQuestion: false,
  allowLetters: true,
  openRequest: vi.fn(),
  markVisit: vi.fn(),
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: state.tenant }) }));
vi.mock("@/hooks/useResolvedUserRole", () => ({ useResolvedUserRole: () => ({ role: "mitarbeiter", hasAdminAccess: false }) }));
vi.mock("@/hooks/useActionPermission", () => ({ useActionPermission: () => ({ allowed: state.allowQuestion }) }));
vi.mock("@/hooks/useTenantFeatureFlag", () => ({ useTenantModuleGate: () => (key: string) => key !== "module.letters" || state.allowLetters }));
vi.mock("@/features/appointment-requests/events", () => ({ openAppointmentRequestCreate: state.openRequest }));
vi.mock("@/hooks/useNavigationNotifications", () => ({ useNavigationNotifications: () => ({ markNavigationAsVisited: state.markVisit }) }));
vi.mock("@/lib/routePrefetch", () => ({ prefetchRoute: vi.fn() }));

function CurrentRoute() {
  const { pathname, search } = useLocation();
  return <output aria-label="Route">{pathname + search}</output>;
}

function setup(seededQuery?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
  if (seededQuery) {
    client.setQueryData(["global-search-documents", seededQuery, state.tenant.id, state.user.id,
      { dateFrom: "", dateTo: "", category: "", status: "", scope: "all" }],
    [{ id: "doc-1", title: "Rede für die Bürgersprechstunde", description: seededQuery }]);
  }
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/mywork"]}>
        <CommandSearchTrigger compact={false} />
        <GlobalSearchCommand />
        <CurrentRoute />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("GlobalSearchCommand", () => {
  beforeEach(() => {
    state.allowQuestion = false;
    state.allowLetters = true;
    state.openRequest.mockClear();
    state.markVisit.mockClear();
    Element.prototype.scrollIntoView = vi.fn();

    const rpc = mockSupabaseClient.supabase.rpc as unknown as ReturnType<typeof vi.fn>;
    rpc.mockImplementation((fn: string, params?: { p_cursor?: string | null }) => {
      if (fn !== "legal_fulltext_search") {
        return Promise.resolve({ data: null, error: null });
      }
      const page = params?.p_cursor
        ? {
            items: [
              {
                act_id: "act-1",
                act_title: "Schulgesetz",
                act_short_title: "SchG",
                act_abbreviation: "SchG",
                jurisdiction: "land",
                version_id: "version-1",
                version_label: "Lesefassung 2026",
                valid_from: "2026-01-01",
                valid_to: null,
                provision_id: "prov-2",
                canonical_key: "paragraph-2",
                provision_type: "paragraph",
                label: "§ 2",
                heading: "Schulaufsicht",
                snippet: "Die [[[Schulaufsicht]]] prüft.",
              },
            ],
            total_count: 2,
            next_cursor: null,
          }
        : {
            items: [
              {
                act_id: "act-1",
                act_title: "Schulgesetz",
                act_short_title: "SchG",
                act_abbreviation: "SchG",
                jurisdiction: "land",
                version_id: "version-1",
                version_label: "Lesefassung 2026",
                valid_from: "2026-01-01",
                valid_to: null,
                provision_id: "prov-1",
                canonical_key: "paragraph-1",
                provision_type: "paragraph",
                label: "§ 1",
                heading: "Schulpflicht",
                snippet: "Die [[[Schulpflicht]]] beginnt.",
              },
            ],
            total_count: 2,
            next_cursor: "cursor-2",
          };
      return {
        abortSignal: () => Promise.resolve({ data: [page], error: null }),
      };
    });
  });

  it("opens with Ctrl+K and Cmd+K, focuses the query and returns focus on Escape", async () => {
    setup();
    const trigger = screen.getByRole("button", { name: "Suchen oder Befehl …" });
    trigger.focus();
    fireEvent.keyDown(trigger, { ctrlKey: true, key: "k" });
    expect(await screen.findByRole("dialog", { name: "Globale Suche" })).toBeVisible();
    const search = screen.getByRole("combobox", { name: "Suchen oder Befehl" });
    expect(search).toHaveFocus();
    fireEvent.keyDown(search, { key: "Escape" });
    await waitFor(() => expect(trigger).toHaveFocus());
    fireEvent.keyDown(trigger, { metaKey: true, key: "k" });
    expect(await screen.findByRole("dialog", { name: "Globale Suche" })).toBeVisible();
  });

  it("filters commands by German terms and opens a result with the keyboard", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Suchen oder Befehl …" }));
    const input = await screen.findByRole("combobox", { name: "Suchen oder Befehl" });
    fireEvent.change(input, { target: { value: "term" } });
    const dialog = screen.getByRole("dialog", { name: "Globale Suche" });
    const navigation = within(dialog).getByRole("group", { name: "Navigation" });
    expect(within(navigation).getByRole("option", { name: "Kalender öffnen" })).toBeVisible();
    expect(within(dialog).getByRole("option", { name: "Terminanfrage vormerken" })).toBeVisible();
    expect(within(dialog).queryByRole("option", { name: "Fallakten öffnen" })).not.toBeInTheDocument();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    await waitFor(() => expect(screen.getByRole("option", { name: "Planungen öffnen" })).toHaveAttribute("aria-selected", "true"));
    fireEvent.change(input, { target: { value: "akte öffnen" } });
    await waitFor(() => expect(screen.getByRole("option", { name: "Fallakten öffnen" })).toHaveAttribute("aria-selected", "true"));
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByLabelText("Route")).toHaveTextContent("/casefiles"));
    expect(state.markVisit).toHaveBeenCalledWith("casefiles");
  });

  it("keeps content matches whose search term appears outside the title", async () => {
    setup("redeentwurf");
    fireEvent.click(screen.getByRole("button", { name: "Suchen oder Befehl …" }));
    const input = await screen.findByRole("combobox", { name: "Suchen oder Befehl" });
    fireEvent.change(input, { target: { value: "redeentwurf" } });
    const results = await screen.findByRole("group", { name: "Inhalte" });
    const hit = within(results).getByRole("option", { name: "Rede für die Bürgersprechstunde" });
    fireEvent.click(hit);
    await waitFor(() => expect(screen.getByLabelText("Route")).toHaveTextContent("/documents?document=doc-1"));
  });

  it("loads further law-text hits in the global search via the opaque cursor", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Suchen oder Befehl …" }));
    const input = await screen.findByRole("combobox", { name: "Suchen oder Befehl" });
    fireEvent.change(input, { target: { value: "Schul" } });

    const dialog = screen.getByRole("dialog", { name: "Globale Suche" });
    const group = await within(dialog).findByRole(
      "group",
      { name: "Gesetzeswortlaut" },
      { timeout: 3000 },
    );
    expect(
      await within(group).findByRole("option", { name: /§ 1 – Schulpflicht/ }),
    ).toBeVisible();

    const more = within(group).getByRole("option", {
      name: /Weitere Treffer laden/,
    });
    fireEvent.click(more);

    expect(
      await within(dialog).findByRole("option", { name: /§ 2 – Schulaufsicht/ }),
    ).toBeVisible();
    expect(
      (mockSupabaseClient.supabase.rpc as unknown as ReturnType<typeof vi.fn>).mock.calls,
    ).toContainEqual([
      "legal_fulltext_search",
      { p_query: "Schul", p_limit: 5, p_cursor: "cursor-2" },
    ]);
  });

  it("switches law-text results without stale hits and hides the loader on the last page", async () => {
    const rpc = mockSupabaseClient.supabase.rpc as unknown as ReturnType<typeof vi.fn>;
    const successful = rpc.getMockImplementation();
    const lawHit = (provisionId: string, label: string, heading: string, actTitle: string) => ({
      act_id: actTitle === "Bauordnung" ? "act-2" : "act-1",
      act_title: actTitle,
      act_short_title: actTitle,
      act_abbreviation: actTitle,
      jurisdiction: "land",
      version_id: "version-1",
      version_label: "Lesefassung 2026",
      valid_from: "2026-01-01",
      valid_to: null,
      provision_id: provisionId,
      canonical_key: `paragraph-${label}`,
      provision_type: "paragraph",
      label,
      heading,
      snippet: `Die [[[${heading}]]] gilt.`,
    });
    rpc.mockImplementation((fn: string, params?: { p_query?: string; p_cursor?: string | null }) => {
      if (fn !== "legal_fulltext_search") {
        return successful?.(fn, params) ?? Promise.resolve({ data: null, error: null });
      }
      const page = params?.p_query === "Bau"
        ? {
            items: [lawHit("prov-bau", "§ 1", "Baugenehmigung", "Bauordnung")],
            total_count: 1,
            next_cursor: null,
          }
        : params?.p_cursor === "schul-2"
          ? {
              items: [lawHit("prov-2", "§ 2", "Schulaufsicht", "Schulgesetz")],
              total_count: 2,
              next_cursor: null,
            }
          : {
              items: [lawHit("prov-1", "§ 1", "Schulpflicht", "Schulgesetz")],
              total_count: 2,
              next_cursor: "schul-2",
            };
      return {
        abortSignal: () => Promise.resolve({ data: [page], error: null }),
      };
    });

    setup();
    fireEvent.click(screen.getByRole("button", { name: "Suchen oder Befehl …" }));
    const input = await screen.findByRole("combobox", { name: "Suchen oder Befehl" });
    fireEvent.change(input, { target: { value: "Schul" } });

    const dialog = screen.getByRole("dialog", { name: "Globale Suche" });
    expect(
      await within(dialog).findByRole(
        "option",
        { name: /§ 1 – Schulpflicht/ },
        { timeout: 3000 },
      ),
    ).toBeVisible();
    fireEvent.click(
      within(dialog).getByRole("option", { name: /Weitere Treffer laden/ }),
    );
    expect(
      await within(dialog).findByRole("option", { name: /§ 2 – Schulaufsicht/ }),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole("option", { name: /Weitere Treffer laden/ }),
    ).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: "Bau" } });
    expect(
      await within(dialog).findByRole(
        "option",
        { name: /§ 1 – Baugenehmigung/ },
        { timeout: 3000 },
      ),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole("option", { name: /Schulpflicht|Schulaufsicht/ }),
    ).not.toBeInTheDocument();
  });

  it("retries a failed law-text query through the shared search retry", async () => {
    const rpc = mockSupabaseClient.supabase.rpc as unknown as ReturnType<typeof vi.fn>;
    const successful = rpc.getMockImplementation();
    let failLawQuery = true;
    rpc.mockImplementation((fn: string, params?: unknown) => {
      if (fn === "legal_fulltext_search" && failLawQuery) {
        return {
          abortSignal: () =>
            Promise.resolve({ data: null, error: { message: "Suche nicht erreichbar" } }),
        };
      }
      return successful?.(fn, params) ?? Promise.resolve({ data: null, error: null });
    });

    setup();
    fireEvent.click(screen.getByRole("button", { name: "Suchen oder Befehl …" }));
    const input = await screen.findByRole("combobox", { name: "Suchen oder Befehl" });
    fireEvent.change(input, { target: { value: "Schul" } });

    expect(
      await screen.findByText("Die Suche konnte nicht vollständig ausgeführt werden.", undefined, {
        timeout: 3000,
      }),
    ).toBeVisible();
    failLawQuery = false;
    fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));

    const dialog = screen.getByRole("dialog", { name: "Globale Suche" });
    expect(
      await within(dialog).findByRole(
        "group",
        { name: "Gesetzeswortlaut" },
        { timeout: 3000 },
      ),
    ).toBeVisible();
    expect(
      rpc.mock.calls.filter(([name]) => name === "legal_fulltext_search"),
    ).toHaveLength(2);
  });

  it("runs the existing global creation handler and only shows permitted knowledge and management commands", async () => {
    state.allowQuestion = true;
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Suchen oder Befehl …" }));
    const input = await screen.findByRole("combobox", { name: "Suchen oder Befehl" });
    expect(screen.queryByRole("option", { name: "Team öffnen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Administration öffnen" })).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: "brief" } });
    expect(screen.getByRole("option", { name: "Briefverwaltung öffnen" })).toBeVisible();
    fireEvent.change(input, { target: { value: "neu" } });
    expect(screen.getByRole("option", { name: "Neue Aufgabe" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Wissensfrage stellen" })).toBeVisible();
    fireEvent.click(screen.getByRole("option", { name: "Terminanfrage vormerken" }));
    await waitFor(() => expect(state.openRequest).toHaveBeenCalledOnce());
  });
});
