// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const { invoke, from } = vi.hoisted(() => ({
  invoke: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: Parameters<typeof from>) => from(...args),
    functions: { invoke },
  },
}));

vi.mock("@/hooks/useTenant", () => ({
  useTenant: () => ({ currentTenant: { id: "tenant-1" } }),
}));

import { useTravelEstimate } from "./useTravelEstimate";

const rows: Record<string, unknown> = {
  sender_information: {
    wahlkreis_street: "Wahlkreisstraße 1",
    wahlkreis_house_number: null,
    wahlkreis_postal_code: "76133",
    wahlkreis_city: "Karlsruhe",
    landtag_street: null,
    landtag_house_number: null,
    landtag_postal_code: null,
    landtag_city: null,
    return_address_line: null,
  },
  appointment_locations: {
    name: "Landtag Stuttgart",
    address: "Konrad-Adenauer-Straße 3, 70173 Stuttgart",
  },
};

from.mockImplementation((table: string) => {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    limit: () => builder,
    maybeSingle: async () => ({ data: rows[table] ?? null, error: null }),
  };
  return builder;
});

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

describe("useTravelEstimate mit hinterlegter Büro-Achse", () => {
  it("liefert die verifizierten 65 Min. sofort, ohne Geokodierung", async () => {
    const { result } = renderHook(() => useTravelEstimate("Landtag Stuttgart"), { wrapper });

    await waitFor(() => expect(result.current.estimate).not.toBeNull());

    expect(result.current.estimate).toMatchObject({
      minutes: 65,
      verified: true,
      transitMinutes: 51,
      transitLine: "IRE 1",
    });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("bleibt nicht dauerhaft im Ladezustand, wenn die Geokodierung übersprungen wird", async () => {
    const { result } = renderHook(() => useTravelEstimate("Landtag Stuttgart"), { wrapper });

    await waitFor(() => expect(result.current.estimate).not.toBeNull());

    // Der Fehler war: deaktivierte Geokodierungs-Abfragen melden isPending und
    // hielten `loading` dauerhaft true, obwohl die Achse längst fertig ist.
    await waitFor(() => expect(result.current.loading).toBe(false));
  });
});
