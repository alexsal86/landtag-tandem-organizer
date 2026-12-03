import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { LegalCorpusAdmin } from "../LegalCorpusAdmin";
import { SourceCard } from "../components/SourcesTab";
import type { AdminSourceView } from "../types";

describe("LegalCorpusAdmin", () => {
  it("verweigert regulären Nutzern die gesamte Verwaltung bereits im Frontend", () => {
    render(
      <MemoryRouter>
        <LegalCorpusAdmin isSuperAdmin={false} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Kein Zugriff auf den Rechtsdatenbestand")).toBeInTheDocument();
    expect(screen.queryByText("Rechtsvorschriften")).not.toBeInTheDocument();
  });

  it("kennzeichnet synthetische Datenquellen und ihre Nutzungsgrundlage", () => {
    const source: AdminSourceView = {
      source_key: "synthetic/legal-corpus/v1",
      label: "Synthetische Testdaten",
      publisher: "Testsystem",
      status: "manual_only",
      usage_class: "manual_only",
      usage_basis: "synthetic-test-data",
      terms_url: null,
      attribution: "Kein amtlicher Gesetzestext.",
      formats: ["json"],
      history_scope: "none",
      identifier_schemes: ["sha256"],
      adapter_key: "manual/upload:v1",
      adapter_version: "1.0.0",
      reason: "Nur für Tests.",
      last_reviewed_at: null,
      synthetic: true,
      limitations: ["Nur für Tests."],
    };
    render(<SourceCard source={source} />);
    expect(screen.getAllByText("Synthetische Testdaten").length).toBeGreaterThan(0);
    expect(screen.getByText("Synthetisch")).toBeInTheDocument();
    expect(screen.getByText("synthetic-test-data")).toBeInTheDocument();
    expect(screen.getByText("Nur manuell")).toBeInTheDocument();
  });
});
