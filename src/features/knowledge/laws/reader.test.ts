import { describe, expect, it } from "vitest";
import type {
  LegalAct,
  LegalActVersion,
  LegalProvisionVersion,
} from "./types";
import {
  buildLawTextTree,
  defaultLawTextProvision,
  defaultLawTextVersion,
  findLawTextProvision,
  isLawTextVersionAvailable,
  isLawTextVersionCurrent,
  lawTextParagraphAnchor,
  lawTextPath,
  lawTextSnippet,
  lawTextVersionAtDate,
  legalCompletenessLabel,
  legalDateLabel,
  legalProvisionTypeLabel,
  legalVersionKindLabel,
  legalVersionPeriodLabel,
  legalVersionStatusLabel,
  legalVerificationLabel,
  normalizeLawTextDate,
  parseLegalActVersionDocument,
  promulgatedFutureVersions,
  readLawTextComparisonVersionId,
  readLawTextCutoffDate,
  parseLegalProvisionParagraphs,
  withLawTextComparison,
  readLawTextUrl,
  searchLawTextProvisions,
  withLawTextCutoffDate,
  withLawTextUrlParams,
} from "./reader";

const version = (
  overrides: Partial<LegalActVersion> = {},
): LegalActVersion =>
  ({
    id: "11111111-1111-4111-8111-111111111111",
    act_id: "22222222-2222-4222-8222-222222222222",
    version_kind: "consolidated",
    version_label: "Gesamtausgabe 2026",
    status: "in_force",
    completeness: "complete",
    valid_from: "2026-01-01",
    valid_to: null,
    promulgated_on: "2025-12-15",
    official_reference: "GBl. 2025, S. 42",
    source_url: "https://example.test/version",
    verification_status: "verified",
    is_published: true,
    paragraphs: [],
    ...overrides,
  }) as unknown as LegalActVersion;

const provision = (
  overrides: Partial<LegalProvisionVersion> = {},
): LegalProvisionVersion =>
  ({
    id: "33333333-3333-4333-8333-333333333333",
    act_id: "22222222-2222-4222-8222-222222222222",
    act_version_id: "11111111-1111-4111-8111-111111111111",
    provision_id: "44444444-4444-4444-8444-444444444444",
    parent_provision_id: null,
    label: "§ 1",
    heading: "Anwendungsbereich",
    text_content: "Diese Vorschrift gilt für das ganze Land.",
    text_format: "plain",
    sort_order: 0,
    status: "in_force",
    completeness: "complete",
    valid_from: "2026-01-01",
    valid_to: null,
    canonical_key: "de-bw/test/paragraph-1",
    provision_type: "paragraph",
    paragraphs: [
      { label: "(1)", text: "Erster Absatz mit Schulrecht." },
      { label: "(2)", text: "Zweiter Absatz." },
    ],
    ...overrides,
  }) as unknown as LegalProvisionVersion;

describe("law text reader rules", () => {

  it("reads and writes a direct comparison link", () => {
    const params = new URLSearchParams(
      "reiter=gesetzestext&fassung=11111111-1111-4111-8111-111111111111&vergleich=22222222-2222-4222-8222-222222222222&norm=de-bw%2Ftest%2Fparagraph-1",
    );
    expect(readLawTextComparisonVersionId(params)).toBe(
      "22222222-2222-4222-8222-222222222222",
    );
    expect(
      withLawTextComparison(params, "33333333-3333-4333-8333-333333333333").get(
        "vergleich",
      ),
    ).toBe("33333333-3333-4333-8333-333333333333");
    expect(withLawTextComparison(params, null).has("vergleich")).toBe(false);
    expect(
      lawTextPath(
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        {
          versionId: "11111111-1111-4111-8111-111111111111",
          normKey: "de-bw/test/paragraph-1",
        },
        { comparisonVersionId: "22222222-2222-4222-8222-222222222222" },
      ),
    ).toBe(
      "/wissen/gesetze/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?reiter=gesetzestext&fassung=11111111-1111-4111-8111-111111111111&norm=de-bw%2Ftest%2Fparagraph-1&vergleich=22222222-2222-4222-8222-222222222222",
    );
  });

  it("reads and writes shareable law, version and norm links", () => {
    const params = new URLSearchParams(
      "reiter=gesetzestext&fassung=11111111-1111-4111-8111-111111111111&norm=de-bw%2Ftest%2Fparagraph-1&wahlperiode=18",
    );
    expect(readLawTextUrl(params)).toEqual({
      versionId: "11111111-1111-4111-8111-111111111111",
      normKey: "de-bw/test/paragraph-1",
      searchQuery: "",
    });

    const next = withLawTextUrlParams(params, {
      versionId: null,
      normKey: "de-bw/test/paragraph-2",
    });
    expect(next.get("reiter")).toBe("gesetzestext");
    expect(next.has("fassung")).toBe(false);
    expect(next.get("norm")).toBe("de-bw/test/paragraph-2");
    expect(next.get("wahlperiode")).toBe("18");

    expect(
      lawTextPath("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", {
        versionId: "11111111-1111-4111-8111-111111111111",
        normKey: "de-bw/test/paragraph-1",
      }),
    ).toBe(
      "/wissen/gesetze/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa?reiter=gesetzestext&fassung=11111111-1111-4111-8111-111111111111&norm=de-bw%2Ftest%2Fparagraph-1",
    );
    expect(
      lawTextPath(
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        { versionId: null, normKey: "de-bw/test/paragraph-1" },
        { searchQuery: "  Schulgesetz   BW " },
      ),
    ).toContain("suche=Schulgesetz+BW");
    expect(
      lawTextPath(
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        { versionId: null, normKey: null },
        { searchQuery: "   " },
      ),
    ).not.toContain("suche=");
  });

  it("liest Suchbegriff und Absatz-Anker aus einer Fundstelle", () => {
    expect(
      readLawTextUrl(new URLSearchParams("suche=Schulgesetz%20BW")).searchQuery,
    ).toBe("Schulgesetz BW");
    expect(
      readLawTextUrl(new URLSearchParams("suche=%01%02")).searchQuery,
    ).toBe("");

    expect(lawTextParagraphAnchor("#law-abs-2")).toBe("law-abs-2");
    expect(lawTextParagraphAnchor("law-abs-2a")).toBe("law-abs-2a");
    expect(lawTextParagraphAnchor("#law-abs-2~2")).toBe("law-abs-2~2");
    expect(lawTextParagraphAnchor("#law-abs-~0000a7~0000202")).toBe(
      "law-abs-~0000a7~0000202",
    );
    expect(lawTextParagraphAnchor("#law-abs-C2A7202")).toBe("law-abs-C2A7202");
    expect(lawTextParagraphAnchor("#law-text-selected-norm")).toBeNull();
    expect(lawTextParagraphAnchor("#")).toBeNull();
    expect(lawTextParagraphAnchor("#law-abs-2<script>")).toBeNull();
  });

  it("discards invalid IDs, control characters and foreign parameter values", () => {
    expect(
      readLawTextUrl(
        new URLSearchParams("fassung=not-a-uuid&norm=UPPER%20CASE"),
      ),
    ).toEqual({ versionId: null, normKey: null, searchQuery: "" });
    expect(
      readLawTextUrl(
        new URLSearchParams("fassung=11111111-1111-4111-8111-111111111111&norm=%01"),
      ),
    ).toEqual({
      versionId: "11111111-1111-4111-8111-111111111111",
      normKey: null,
      searchQuery: "",
    });
  });

  it("reads a cutoff date and selects only the version valid on that day", () => {
    const oldVersion = version({
      id: "old-version",
      valid_from: "2025-01-01",
      valid_to: "2026-01-01",
    });
    const newVersion = version({
      id: "new-version",
      valid_from: "2026-01-01",
      valid_to: "2027-01-01",
    });

    expect(normalizeLawTextDate("2025-06-01")).toBe("2025-06-01");
    expect(normalizeLawTextDate("2025-02-30")).toBeNull();
    expect(normalizeLawTextDate("01.06.2025")).toBeNull();
    expect(
      readLawTextCutoffDate(new URLSearchParams("stichtag=2025-06-01")),
    ).toBe("2025-06-01");
    expect(
      readLawTextCutoffDate(new URLSearchParams("stichtag=2025-02-30")),
    ).toBeNull();
    expect(
      lawTextVersionAtDate([newVersion, oldVersion], "2025-06-01")?.id,
    ).toBe("old-version");
    expect(lawTextVersionAtDate([newVersion, oldVersion], "2024-01-01")).toBeNull();
    expect(lawTextVersionAtDate([newVersion, oldVersion], "2027-01-01")).toBeNull();

    const next = withLawTextCutoffDate(
      new URLSearchParams("reiter=gesetzestext"),
      "2025-06-01",
    );
    expect(next.get("stichtag")).toBe("2025-06-01");
    expect(withLawTextCutoffDate(next, null).has("stichtag")).toBe(false);
  });

  it("lists only already promulgated future versions", () => {
    const future = version({
      id: "future-version",
      status: "future",
      valid_from: "2027-01-01",
      promulgated_on: "2026-06-01",
    });
    const unpublishedFuture = version({
      id: "unpublished-future",
      status: "future",
      valid_from: "2027-02-01",
      promulgated_on: "2026-06-01",
      is_published: false,
    });
    const undatedFuture = version({
      id: "undated-future",
      status: "future",
      valid_from: "2027-03-01",
      promulgated_on: null,
    });

    expect(
      promulgatedFutureVersions(
        [future, unpublishedFuture, undatedFuture],
        "2026-12-02",
      ).map((entry) => entry.id),
    ).toEqual(["future-version"]);
  });

  it("builds a sorted hierarchy and keeps orphaned provisions visible", () => {
    const root = provision({
      provision_id: "root",
      canonical_key: "de-bw/test/teil-1",
      label: "Teil 1",
      provision_type: "part",
      text_content: "",
      paragraphs: [],
      sort_order: 0,
    });
    const childB = provision({
      provision_id: "child-b",
      parent_provision_id: "root",
      canonical_key: "de-bw/test/paragraph-2",
      label: "§ 2",
      sort_order: 2,
    });
    const childA = provision({
      provision_id: "child-a",
      parent_provision_id: "root",
      canonical_key: "de-bw/test/paragraph-1",
      label: "§ 1",
      sort_order: 1,
    });
    const orphan = provision({
      provision_id: "orphan",
      parent_provision_id: "missing",
      canonical_key: "de-bw/test/anlage",
      label: "Anlage",
      sort_order: 3,
    });
    const tree = buildLawTextTree([childB, root, orphan, childA]);

    expect(tree.map((node) => node.provision.label)).toEqual([
      "Teil 1",
      "Anlage",
    ]);
    expect(tree[0].children.map((node) => node.provision.label)).toEqual([
      "§ 1",
      "§ 2",
    ]);
    expect(findLawTextProvision([root, childA], "de-bw/test/paragraph-1")?.label).toBe(
      "§ 1",
    );
  });

  it("starts with the first provision that has text", () => {
    const root = provision({
      provision_id: "root",
      label: "Teil 1",
      text_content: "",
      paragraphs: [],
    });
    const child = provision({
      provision_id: "child",
      parent_provision_id: "root",
      label: "§ 1",
      text_content: "Wortlaut",
    });
    const tree = buildLawTextTree([root, child]);
    expect(defaultLawTextProvision(tree)?.label).toBe("§ 1");
  });

  it("searches labels, headings, wording and paragraphs with snippets", () => {
    const matches = searchLawTextProvisions([provision()], "Schulrecht");
    expect(matches).toHaveLength(1);
    expect(matches[0].field).toBe("Absatz");
    expect(matches[0].snippet).toContain("Schulrecht");

    expect(searchLawTextProvisions([provision()], "Anwendungsbereich")[0].field).toBe(
      "Überschrift",
    );
    expect(searchLawTextProvisions([provision()], "gilt für")[0].field).toBe(
      "Wortlaut",
    );
    expect(searchLawTextProvisions([provision()], "nicht vorhanden")).toEqual([]);
    expect(
      lawTextSnippet("Ein langer synthetischer Text mit Suchbegriff am Ende", "Suchbegriff", 18),
    ).toContain("Suchbegriff");
  });

  it("formats version metadata without treating a future or repealed version as current", () => {
    expect(legalDateLabel("2026-01-01")).toMatch(/2026/);
    expect(legalVersionPeriodLabel(version())).toContain("unbefristet");
    expect(
      legalVersionPeriodLabel(version({ valid_to: "2026-12-31" })),
    ).toContain("bis");
    expect(legalVersionKindLabel("official_promulgation")).toBe(
      "Amtliche Verkündung",
    );
    expect(legalVersionKindLabel("amendment")).toBe("Änderungsgesetz");
    expect(legalVersionStatusLabel("in_force")).toBe("In Kraft");
    expect(legalProvisionTypeLabel("part")).toBe("Teil");
    expect(legalProvisionTypeLabel("section")).toBe("Abschnitt");
    expect(legalProvisionTypeLabel("subsection")).toBe("Unterabschnitt");
    expect(legalProvisionTypeLabel("heading")).toBe("Überschrift");
    expect(legalProvisionTypeLabel("unbekannt")).toBe("Norm");
    expect(legalCompletenessLabel("partial")).toBe("Unvollständig");
    expect(legalCompletenessLabel("partial", true)).toBe("Vollständig");
    expect(legalCompletenessLabel("complete", false)).toBe("Unvollständig");
    expect(legalVerificationLabel("verified")).toBe("Fachlich verifiziert");
    expect(isLawTextVersionCurrent(version(), "2026-06-01")).toBe(true);
    expect(
      isLawTextVersionCurrent(version({ status: "future" }), "2026-06-01"),
    ).toBe(false);
    expect(
      isLawTextVersionCurrent(
        version({ valid_to: "2026-01-01" }),
        "2026-06-01",
      ),
    ).toBe(false);
    expect(
      defaultLawTextVersion(
        [version({ id: "older", valid_from: "2025-01-01", is_published: false }), version()],
        "2026-06-01",
      )?.id,
    ).toBe("11111111-1111-4111-8111-111111111111");
    expect(
      defaultLawTextVersion(
        [
          version({ id: "older", valid_from: "2025-01-01", status: "repealed" }),
          version({ id: "newer", valid_from: "2026-02-01", status: "repealed" }),
        ],
        "2026-06-01",
      )?.id,
    ).toBe("newer");
    expect(
      isLawTextVersionCurrent(version({ status: "unknown" }), "2026-06-01"),
    ).toBe(false);
    expect(
      isLawTextVersionAvailable(
        version({ status: "draft", is_published: true, valid_from: "2026-01-01" }),
        "2026-06-01",
      ),
    ).toBe(false);
    expect(
      isLawTextVersionAvailable(
        version({ status: "future", valid_from: "2026-07-01" }),
        "2026-06-01",
      ),
    ).toBe(false);
    expect(
      isLawTextVersionAvailable(
        version({ status: "in_force", valid_from: "2026-07-01" }),
        "2026-06-01",
      ),
    ).toBe(false);
    expect(
      isLawTextVersionAvailable(
        version({
          status: "repealed",
          valid_from: "2020-01-01",
          valid_to: "2025-12-31",
        }),
        "2026-06-01",
      ),
    ).toBe(true);
    expect(
      defaultLawTextVersion(
        [
          version({
            id: "draft",
            status: "draft",
            is_published: true,
            valid_from: "2026-02-01",
          }),
          version({
            id: "future",
            status: "future",
            valid_from: "2026-08-01",
          }),
          version({
            id: "repealed",
            status: "repealed",
            valid_from: "2020-01-01",
            valid_to: "2025-12-31",
          }),
        ],
        "2026-06-01",
      )?.id,
    ).toBe("repealed");
  });

  it("parses the RPC document and ignores malformed provision payloads", () => {
    const act = {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Synthetisches Schulgesetz",
    } as LegalAct;
    const parsed = parseLegalActVersionDocument({
      act,
      version: version({ is_published: true }),
      is_complete: true,
      completeness_notice: null,
      provisions: [
        {
          ...provision(),
          paragraphs: [{ label: "(1)", text: "Absatz" }, null, { text: 4 }],
        },
        { id: "broken" },
      ],
    });
    expect(parsed?.provisions).toHaveLength(1);
    expect(parsed?.provisions[0].canonical_key).toBe("de-bw/test/paragraph-1");
    expect(parseLegalProvisionParagraphs(parsed?.provisions[0].paragraphs ?? [])).toEqual([
      { label: "(1)", text: "Absatz", heading: null },
      { label: "", text: "", heading: null },
    ].filter((paragraph) => paragraph.label || paragraph.text));
    expect(parseLegalActVersionDocument(null)).toBeNull();
    expect(parseLegalActVersionDocument({ act: {}, version: {} })).toBeNull();
  });
});
