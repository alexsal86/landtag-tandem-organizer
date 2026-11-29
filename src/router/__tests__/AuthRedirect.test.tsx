import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Auth from "@/pages/Auth";

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  signInWithPassword: vi.fn(),
  mfa: {
    getAuthenticatorAssuranceLevel: vi.fn(),
    listFactors: vi.fn(),
    challengeAndVerify: vi.fn(),
  },
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));
vi.mock("@/hooks/useLoginCustomization", () => ({
  useLoginCustomization: () => ({ customization: {}, isLoading: false }),
}));
vi.mock("@/hooks/useFavicon", () => ({ useFavicon: vi.fn() }));
vi.mock("@/hooks/useAuditLog", () => ({ logAuditEvent: vi.fn(), AuditActions: {} }));

const deepLink = "/notes?filter=offen#notiz";
const verifiedFactor = { id: "factor", status: "verified" };

function CurrentLocation() {
  const { pathname, search, hash } = useLocation();
  return <div>{pathname + search + hash}</div>;
}

async function renderLogin(destination?: string) {
  render(
    <MemoryRouter initialEntries={[destination ? `/auth?redirect=${encodeURIComponent(destination)}` : "/auth"]}>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route path="*" element={<CurrentLocation />} />
      </Routes>
    </MemoryRouter>,
  );
  await waitFor(() => expect(auth.getSession).toHaveBeenCalled());
}

function submitPassword() {
  fireEvent.change(screen.getByLabelText("E-Mail"), { target: { value: "test@example.com" } });
  fireEvent.change(screen.getByLabelText("Passwort"), { target: { value: "password" } });
  fireEvent.click(screen.getByRole("button", { name: "Anmelden" }));
}

describe("Rückkehr nach der Web-Anmeldung", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    auth.signInWithPassword.mockResolvedValue({ error: null });
    auth.mfa.listFactors.mockResolvedValue({ data: { all: [] }, error: null });
    auth.mfa.challengeAndVerify.mockResolvedValue({ error: null });
  });

  it("öffnet nach dem Passwort den vollständigen Deep Link und bietet keine Selbstregistrierung an", async () => {
    await renderLogin(deepLink);
    expect(screen.queryByText("Registrieren")).toBeNull();
    submitPassword();
    expect(await screen.findByText(deepLink)).toBeDefined();
  });

  it("öffnet den Deep Link erst nach erfolgreicher Zwei-Faktor-Bestätigung", async () => {
    auth.mfa.listFactors.mockResolvedValue({ data: { all: [verifiedFactor] }, error: null });
    auth.mfa.challengeAndVerify.mockResolvedValueOnce({ error: new Error("Falscher Code") });
    await renderLogin(deepLink);
    submitPassword();

    const code = await screen.findByLabelText("6-stelliger Code");
    fireEvent.change(code, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verifizieren" }));
    expect(await screen.findByText(/Ungültiger 2FA-Code/)).toBeDefined();
    expect(screen.queryByText(deepLink)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Verifizieren" }));
    expect(await screen.findByText(deepLink)).toBeDefined();
  });

  it("nimmt die Zwei-Faktor-Abfrage nach Neuladen der Login-Seite wieder auf", async () => {
    auth.getSession.mockResolvedValue({ data: { session: {} }, error: null });
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal1", nextLevel: "aal2" }, error: null,
    });
    auth.mfa.listFactors.mockResolvedValue({ data: { all: [verifiedFactor] }, error: null });

    await renderLogin(deepLink);
    const code = await screen.findByLabelText("6-stelliger Code");
    expect(screen.queryByText(deepLink)).toBeNull();
    fireEvent.change(code, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verifizieren" }));
    expect(await screen.findByText(deepLink)).toBeDefined();
  });

  it.each([undefined, "//example.com", "/auth?redirect=/notes"])(
    "öffnet bei fehlendem oder ungültigem Ziel die Startseite (%s)",
    async (target) => {
      await renderLogin(target);
      submitPassword();
      expect(await screen.findByText("/", { exact: true })).toBeDefined();
    },
  );

  it("öffnet bei bereits vollständiger Sitzung direkt den Deep Link", async () => {
    auth.getSession.mockResolvedValue({ data: { session: {} }, error: null });
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2", nextLevel: "aal2" }, error: null,
    });

    await renderLogin(deepLink);
    expect(await screen.findByText(deepLink)).toBeDefined();
  });
});
