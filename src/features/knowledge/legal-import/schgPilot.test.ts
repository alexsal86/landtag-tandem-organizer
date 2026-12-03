import { describe, expect, it } from "vitest";
import currentJson from "../../../../data/legal-import/schg-bw/pilot-current.json";
import previousJson from "../../../../data/legal-import/schg-bw/pilot-previous.json";
import { compareLawTextDocuments } from "../laws/compare";
import { buildLawTextTree, defaultLawTextProvision } from "../laws/reader";
import type {
  LegalAct,
  LegalActVersion,
  LegalActVersionDocument,
  LegalProvisionVersion,
} from "../laws/types";
import { validateLegalActImport, type LegalActImportDocument } from "./contract";

const documents = {
  current: validateLegalActImport(currentJson),
  previous: validateLegalActImport(previousJson),
};

type FlatProvision = {
  node: LegalActImportDocument["provisions"][number];
  parentKey: string | null;
};

const flatten = (
  nodes: readonly LegalActImportDocument["provisions"][number][],
  parentKey: string | null = null,
): FlatProvision[] =>
  nodes.flatMap((node) => [
    { node, parentKey },
    ...flatten(node.children, node.canonical_key),
  ]);

const toVersionDocument = (
  document: LegalActImportDocument,
  variant: "current" | "previous",
): LegalActVersionDocument => {
  const actId = "pilot-act";
  const versionId = `pilot-${variant}-version`;
  return {
    act: {
      id: actId,
      title: document.act.title,
      short_title: document.act.short_title,
      official_abbreviation: document.act.official_abbreviation,
      jurisdiction: document.act.jurisdiction,
      official_reference: document.act.official_reference,
      source_url: document.act.source_url,
      description: document.act.description,
    } as LegalAct,
    version: {
      id: versionId,
      act_id: actId,
      version_kind: document.version.version_kind,
      version_label: document.version.version_label,
      status: document.version.status,
      completeness: document.version.completeness,
      valid_from: document.version.valid_from,
      valid_to: document.version.valid_to,
      promulgated_on: document.version.promulgated_on ?? null,
      official_reference: document.version.official_reference ?? null,
      source_url: document.version.source_url ?? null,
      verification_status: document.version.verification_status,
      is_published: true,
    } as LegalActVersion,
    is_complete: true,
    completeness_notice: null,
    provisions: flatten(document.provisions).map(({ node, parentKey }, sortOrder) => ({
      id: `${versionId}:${node.canonical_key}`,
      act_id: actId,
      act_version_id: versionId,
      provision_id: node.canonical_key,
      parent_provision_id: parentKey,
      label: node.label,
      heading: node.heading ?? "",
      text_content: node.text,
      text_format: node.text_format,
      paragraphs: node.paragraphs,
      sort_order: sortOrder,
      status: node.status ?? document.version.status,
      change_type: node.change_type ?? "original",
      completeness: node.completeness ?? document.version.completeness,
      valid_from: node.valid_from ?? document.version.valid_from,
      valid_to: node.valid_to ?? document.version.valid_to,
      canonical_key: node.canonical_key,
      provision_type: node.provision_type,
    }) as LegalProvisionVersion),
  };
};

describe("synthetischer SchG-Pilot", () => {
  it("validiert beide Fassungen und kennzeichnet sie als synthetisch", () => {
    expect(documents.previous.valid).toBe(true);
    expect(documents.current.valid).toBe(true);
    if (!documents.previous.valid || !documents.current.valid) return;

    const previous = documents.previous.document;
    const current = documents.current.document;
    expect(previous.source.usage_basis).toBe("synthetic-test-data");
    expect(current.source.usage_basis).toBe("synthetic-test-data");
    expect(previous.source.provenance.real_law).toBe(false);
    expect(current.source.provenance.real_law).toBe(false);
    expect(previous.version.provenance.historical_claim).toBe(false);
    expect(current.version.provenance.historical_claim).toBe(false);
    expect(previous.act.canonical_key).toBe(current.act.canonical_key);
    expect(previous.version.valid_to).toBe(current.version.valid_from);
    expect(previous.version.completeness).toBe("complete");
    expect(current.version.completeness).toBe("complete");
    expect(flatten(previous.provisions).filter(({ node }) => node.provision_type === "paragraph")).toHaveLength(5);
    expect(flatten(current.provisions).filter(({ node }) => node.provision_type === "paragraph")).toHaveLength(6);
  });

  it("baut das hierarchische Reader-Inhaltsverzeichnis", () => {
    const current = documents.current.valid ? documents.current.document : null;
    expect(current).not.toBeNull();
    if (!current) return;

    const tree = buildLawTextTree(toVersionDocument(current, "current").provisions);
    expect(tree.map((node) => node.provision.label)).toEqual(["Teil 1", "Teil 2"]);
    expect(tree[0].children.map((node) => node.provision.label)).toEqual([
      "Abschnitt 1",
      "Abschnitt 2",
    ]);
    expect(tree[0].children[0].children.map((node) => node.provision.label)).toEqual([
      "§ 1",
      "§ 2",
    ]);
    expect(tree[0].children[1].children.map((node) => node.provision.label)).toEqual([
      "§ 3",
      "§ 4",
    ]);
    expect(tree[1].children.map((node) => node.provision.label)).toEqual(["§ 5", "§ 6"]);
    expect(defaultLawTextProvision(tree)?.heading).toBe("Synthetischer Bildungsauftrag");
  });

  it("erkennt die Textänderung an § 4 und die Einfügung von § 6", () => {
    expect(documents.previous.valid).toBe(true);
    expect(documents.current.valid).toBe(true);
    if (!documents.previous.valid || !documents.current.valid) return;

    const comparison = compareLawTextDocuments(
      toVersionDocument(documents.previous.document, "previous"),
      toVersionDocument(documents.current.document, "current"),
    );
    expect(comparison.comparable).toBe(true);
    expect(comparison.summary.changed).toBe(1);
    expect(comparison.summary.inserted).toBe(1);
    expect(comparison.changedEntries.find((entry) => entry.nextLabel === "§ 4")?.kind).toBe("changed");
    expect(comparison.changedEntries.find((entry) => entry.nextLabel === "§ 6")?.kind).toBe("inserted");
  });
});
