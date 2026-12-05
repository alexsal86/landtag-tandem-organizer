import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { LegalActVersionSummary } from "../types";

const state = vi.hoisted(() => ({
  versions: null as unknown,
}));

vi.mock("../hooks", () => ({
  useLegalActVersions: () => state.versions,
}));

import { LawTextVersionControls } from "./LawTextVersionControls";

const currentVersion = {
  id: "version-new",
  act_id: "act-1",
  version_kind: "consolidated",
  version_label: "Lesefassung 2026",
  status: "in_force",
  completeness: "complete",
  valid_from: "2026-01-01",
  valid_to: null,
  promulgated_on: "2025-12-15",
  official_reference: "GBl. 2025, S. 42",
  source_url: null,
  source_document_id: null,
  verification_status: "verified",
  verified_at: "2026-01-02T10:00:00Z",
  is_published: true,
  published_at: "2026-01-02T10:00:00Z",
  notes: null,
} as LegalActVersionSummary;

const oldVersion = {
  ...currentVersion,
  id: "version-old",
  version_label: "Lesefassung 2025",
  valid_from: "2025-01-01",
  valid_to: "2026-01-01",
} as LegalActVersionSummary;

beforeEach(() => {
  state.versions = {
    data: [currentVersion, oldVersion],
    isPending: false,
    isError: false,
  };
});

it("zeigt die aktuelle Fassung und schreibt einen Fassungswechsel in die URL", () => {
  const onParamsChange = vi.fn();
  render(
    <LawTextVersionControls
      legalActId="act-1"
      params={new URLSearchParams()}
      onParamsChange={onParamsChange}
    />,
  );

  expect(screen.getByLabelText("Ausgewählte Fassung")).toHaveValue(
    "version-new",
  );
  fireEvent.change(screen.getByLabelText("Ausgewählte Fassung"), {
    target: { value: "version-old" },
  });

  const params = onParamsChange.mock.calls[0][0] as URLSearchParams;
  expect(params.get("reiter")).toBe("gesetzestext");
  expect(params.get("fassung")).toBe("version-old");
  expect(params.has("norm")).toBe(false);
  expect(params.has("stichtag")).toBe(false);
});

it("beendet einen offenen Fassungsvergleich beim Fassungswechsel", () => {
  const onParamsChange = vi.fn();
  render(
    <LawTextVersionControls
      legalActId="act-1"
      params={new URLSearchParams(
        "reiter=gesetzestext&fassung=version-new&vergleich=version-old",
      )}
      onParamsChange={onParamsChange}
    />,
  );

  fireEvent.change(screen.getByLabelText("Ausgewählte Fassung"), {
    target: { value: "version-old" },
  });

  const params = onParamsChange.mock.calls[0][0] as URLSearchParams;
  expect(params.get("fassung")).toBe("version-old");
  expect(params.has("vergleich")).toBe(false);
});

it("erhält die Normidentität beim Fassungswechsel", () => {
  const onParamsChange = vi.fn();
  render(
    <LawTextVersionControls
      legalActId="act-1"
      params={new URLSearchParams(
        "reiter=gesetzestext&norm=schulg-1&stichtag=2025-06-01",
      )}
      onParamsChange={onParamsChange}
    />,
  );

  fireEvent.change(screen.getByLabelText("Ausgewählte Fassung"), {
    target: { value: "version-old" },
  });

  const params = onParamsChange.mock.calls[0][0] as URLSearchParams;
  expect(params.get("fassung")).toBe("version-old");
  expect(params.get("norm")).toBe("schulg-1");
});

it("erhält die Normidentität beim Wechsel über den Stichtag", () => {
  const onParamsChange = vi.fn();
  render(
    <LawTextVersionControls
      legalActId="act-1"
      params={new URLSearchParams("reiter=gesetzestext&norm=schulg-1")}
      onParamsChange={onParamsChange}
    />,
  );

  fireEvent.change(screen.getByLabelText("Rechtsstand am Stichtag"), {
    target: { value: "2025-06-01" },
  });

  const params = onParamsChange.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(params.get("stichtag")).toBe("2025-06-01");
  expect(params.get("norm")).toBe("schulg-1");
});

it("wählt eine historische Fassung über den Stichtag", () => {
  const onParamsChange = vi.fn();
  render(
    <LawTextVersionControls
      legalActId="act-1"
      params={new URLSearchParams()}
      onParamsChange={onParamsChange}
    />,
  );

  fireEvent.change(screen.getByLabelText("Rechtsstand am Stichtag"), {
    target: { value: "2025-06-01" },
  });

  const params = onParamsChange.mock.calls.at(-1)?.[0] as URLSearchParams;
  expect(params.get("stichtag")).toBe("2025-06-01");
  expect(params.get("fassung")).toBe("version-old");
});
