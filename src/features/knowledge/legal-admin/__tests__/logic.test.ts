import { describe, expect, it } from "vitest";
import {
  ADMIN_IMPORT_MAX_BYTES,
  buildProvisionTree,
  buildSourceViews,
  confirmationHints,
  identitySnapshotFromRpc,
  isSyntheticLegalSource,
  isUuid,
  safeHttpUrl,
  validateImportFile,
} from "../logic";
import type { AdminProvision, AdminSourceRow } from "../types";

const provision = (id: string, parent: string | null): AdminProvision => ({
  id,
  act_id: "act",
  act_version_id: "version",
  provision_id: id,
  parent_provision_id: parent,
  label: id,
  heading: null,
  text_content: "Text",
  text_format: "plain",
  sort_order: 1,
  status: "in_force",
  change_type: "original",
  completeness: "complete",
  valid_from: "2026-01-01",
  valid_to: null,
  source_key: "synthetic/legal-corpus/v1",
  source_url: null,
  source_document_id: null,
  source_retrieved_at: null,
  verification_status: "unverified",
  content_hash: "a".repeat(64),
  paragraphs: null,
  canonical_key: `key/${id}`,
  provision_type: "paragraph",
});

describe("legal-admin logic", () => {
  it("akzeptiert JSON und XML und weist andere Typen sowie Übergrößen ab", () => {
    expect(validateImportFile({ name: "gesetz.json", size: 100 })).toEqual({ ok: true, extension: "json" });
    expect(validateImportFile({ name: "gesetz.XML", size: 100 })).toEqual({ ok: true, extension: "xml" });
    expect(validateImportFile({ name: "gesetz.exe", size: 100 }).ok).toBe(false);
    expect(validateImportFile({ name: "gesetz.json", size: 0 }).ok).toBe(false);
    expect(validateImportFile({ name: "gesetz.json", size: ADMIN_IMPORT_MAX_BYTES + 1 }).ok).toBe(false);
  });

  it("erkennt synthetische Quellen dauerhaft an Quelle oder Nutzungsgrundlage", () => {
    expect(isSyntheticLegalSource({ sourceKey: "synthetic/legal-corpus/v1" })).toBe(true);
    expect(isSyntheticLegalSource({ usageBasis: "synthetic-test-data" })).toBe(true);
    expect(isSyntheticLegalSource({ sourceKey: "gii", usageBasis: "official-public" })).toBe(false);
  });

  it("liefert alle Bestätigungscodes, auch ohne eigenen Hinweis", () => {
    const hints = confirmationHints({
      confirmationCodes: ["identity_uncertain", "explicit_confirmation"],
      hints: [
        {
          code: "identity_uncertain",
          severity: "warning",
          message: "Identität prüfen.",
          requiresConfirmation: true,
        },
        {
          code: "explicit_confirmation",
          severity: "info",
          message: "Ausdrücklich bestätigen.",
        },
      ],
    });
    expect(hints.map((hint) => hint.code)).toEqual(["identity_uncertain", "explicit_confirmation"]);
    expect(hints[0].message).toBe("Identität prüfen.");
    expect(hints[1].message).toBe("Ausdrücklich bestätigen.");
  });

  it("baut die Normhierarchie auch bei nachgelieferten Elternknoten", () => {
    const tree = buildProvisionTree([provision("child", "parent"), provision("parent", null), provision("root", null)]);
    expect(tree.map((node) => node.provision.id)).toEqual(["parent", "root"]);
    expect(tree[0].children.map((node) => node.provision.id)).toEqual(["child"]);
  });

  it("validiert Identitäts-Snapshots aus der RPC", () => {
    const snapshot = identitySnapshotFromRpc({
      canonicalKey: "land/test/2026",
      title: "Testgesetz",
      jurisdiction: "land",
      versions: [
        {
          versionKind: "consolidated",
          versionLabel: "Fassung 2026",
          validFrom: "2026-01-01",
          contentHash: "a".repeat(64),
          sourceKey: "synthetic/legal-corpus/v1",
          isPublished: false,
        },
      ],
      externalIdentifiers: [{ scheme: "eli", value: "/eli/test" }],
    });
    expect(snapshot?.canonicalKey).toBe("land/test/2026");
    expect(snapshot?.versions).toHaveLength(1);
    expect(identitySnapshotFromRpc({ title: "ohne Schlüssel" })).toBeNull();
  });

  it("ergänzt das typisierte Quellenregister und kennzeichnet synthetische Daten", () => {
    const row: AdminSourceRow = {
      source_key: "gii",
      label: "Gesetze im Internet",
      publisher: "Bund",
      status: "active",
      usage_class: "allowed",
      usage_basis: "official-public",
      terms_url: "https://www.gesetze-im-internet.de/",
      attribution: "Amtliche Texte",
      formats: ["xml"],
      history_scope: "current",
      identifier_schemes: ["eli"],
      adapter_key: "gii/xml:v1",
      adapter_version: "1.0.0",
      reason: null,
      last_reviewed_at: "2026-11-01",
    };
    const views = buildSourceViews([row]);
    expect(views.find((view) => view.source_key === "gii")?.label).toBe("Gesetze im Internet");
    expect(views.some((view) => view.synthetic && view.source_key === "synthetic/legal-corpus/v1")).toBe(true);
  });

  it("lässt nur HTTP(S)-Quellenlinks zu und erkennt UUIDs", () => {
    expect(safeHttpUrl("https://example.test/gesetz")).toBe("https://example.test/gesetz");
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("kein-link")).toBeNull();
    expect(isUuid("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isUuid("../../etc/passwd")).toBe(false);
  });
});
