import { describe, expect, it } from "vitest";
import {
  LAW_FULLTEXT_MAX_QUERY,
  lawFullTextActLabel,
  lawFullTextHitPath,
  lawFullTextHitTitle,
  lawFullTextQuestionTitle,
  lawFullTextSnippetPlainText,
  normalizeLawFullTextQuery,
  parseLawFullTextSearchResponse,
  splitLawFullTextSnippet,
} from "./fullTextSearch";

const hit = {
  act_id: "act-1",
  act_title: "Schulgesetz für Baden-Württemberg",
  act_short_title: "SchG",
  act_abbreviation: "SchG",
  jurisdiction: "land",
  version_id: "version-1",
  version_label: "Lesefassung 2026",
  valid_from: "2026-01-01",
  valid_to: null,
  provision_id: "provision-1",
  canonical_key: "de-bw/schg/paragraph-1",
  provision_type: "paragraph",
  label: "§ 1",
  heading: "Schulpflicht",
  snippet: "Die [[[Schulpflicht]]] beginnt mit dem sechsten Lebensjahr.",
};

describe("law fulltext response", () => {
  it("liest die RPC-Zeile und wandelt sie in Treffer um", () => {
    const result = parseLawFullTextSearchResponse({
      items: [hit],
      total_count: 7,
      next_cursor: "cursor-1",
    });
    expect(result.totalCount).toBe(7);
    expect(result.nextCursor).toBe("cursor-1");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      actId: "act-1",
      versionId: "version-1",
      canonicalKey: "de-bw/schg/paragraph-1",
      heading: "Schulpflicht",
      validTo: null,
    });
  });

  it("akzeptiert die PostgREST-Arrayform", () => {
    const result = parseLawFullTextSearchResponse([
      { items: [hit], total_count: 1, next_cursor: null },
    ]);
    expect(result.items).toHaveLength(1);
    expect(result.totalCount).toBe(1);
    expect(result.nextCursor).toBeNull();
  });

  it("behandelt einen fehlenden oder leeren Cursor als letzte Seite", () => {
    expect(
      parseLawFullTextSearchResponse({ items: [hit], total_count: 1 }).nextCursor,
    ).toBeNull();
    expect(
      parseLawFullTextSearchResponse({
        items: [hit],
        total_count: 1,
        next_cursor: "   ",
      }).nextCursor,
    ).toBeNull();
  });

  it("verwirft unbekannte Formen und unvollständige Treffer", () => {
    expect(parseLawFullTextSearchResponse(null).items).toEqual([]);
    expect(parseLawFullTextSearchResponse({ items: "nein" }).items).toEqual([]);
    const broken = { ...hit, version_id: undefined };
    expect(
      parseLawFullTextSearchResponse({ items: [broken], total_count: 1 }).items,
    ).toEqual([]);
  });

  it("korrigiert eine zu kleine Gesamtzahl auf die Trefferzahl", () => {
    const result = parseLawFullTextSearchResponse({
      items: [hit, { ...hit, provision_id: "provision-2" }],
      total_count: 1,
    });
    expect(result.totalCount).toBe(2);
  });
});

describe("law fulltext snippet", () => {
  it("trennt hervorgehobene und normale Abschnitte", () => {
    expect(splitLawFullTextSnippet(hit.snippet)).toEqual([
      { text: "Die ", highlighted: false },
      { text: "Schulpflicht", highlighted: true },
      { text: " beginnt mit dem sechsten Lebensjahr.", highlighted: false },
    ]);
  });

  it("entfernt unpaarige Marker", () => {
    expect(splitLawFullTextSnippet("Anfang [[[offen")).toEqual([
      { text: "Anfang offen", highlighted: false },
    ]);
    expect(splitLawFullTextSnippet("Ende ]]] hier")).toEqual([
      { text: "Ende  hier", highlighted: false },
    ]);
  });

  it("liefert Klartext ohne Marker für die Befehlspalette", () => {
    expect(lawFullTextSnippetPlainText(hit.snippet)).toBe(
      "Die Schulpflicht beginnt mit dem sechsten Lebensjahr.",
    );
  });
});

describe("law fulltext query and links", () => {
  it("normalisiert Leerraum, Steuerzeichen und Länge", () => {
    expect(normalizeLawFullTextQuery("  Schul   pflicht \n ")).toBe(
      "Schul pflicht",
    );
    expect(normalizeLawFullTextQuery("a".repeat(300))).toHaveLength(
      LAW_FULLTEXT_MAX_QUERY,
    );
    expect(normalizeLawFullTextQuery("Schule\u0007")).toBe("Schule");
  });

  it("leitet den Frage-Titel erst ab der Mindestlänge ab", () => {
    expect(lawFullTextQuestionTitle("  Schul   pflicht  ")).toBe(
      "Schul pflicht",
    );
    expect(lawFullTextQuestionTitle(" S ")).toBe("");
    expect(lawFullTextQuestionTitle("a".repeat(300))).toHaveLength(
      LAW_FULLTEXT_MAX_QUERY,
    );
  });

  it("baut den Direktsprung mit Fassung und Normschlüssel", () => {
    const path = lawFullTextHitPath({
      actId: "act-1",
      versionId: "version-1",
      canonicalKey: "de-bw/schg/paragraph-1",
    });
    expect(path).toContain("/wissen/gesetze/act-1?");
    expect(path).toContain("reiter=gesetzestext");
    expect(path).toContain("fassung=version-1");
    expect(path).toContain("norm=de-bw%2Fschg%2Fparagraph-1");

    const withSearch = lawFullTextHitPath(
      {
        actId: "act-1",
        versionId: "version-1",
        canonicalKey: "de-bw/schg/paragraph-1",
      },
      "  Schulgesetz & Co ",
    );
    expect(
      new URL(withSearch, "https://example.test").searchParams.get("suche"),
    ).toBe("Schulgesetz & Co");
    expect(
      lawFullTextHitPath(
        {
          actId: "act-1",
          versionId: "version-1",
          canonicalKey: "de-bw/schg/paragraph-1",
        },
        "   ",
      ),
    ).not.toContain("suche=");
  });

  it("formatiert Titel und Gesetzesbezeichnung", () => {
    expect(lawFullTextHitTitle({ label: "§ 1", heading: "Schulpflicht" })).toBe(
      "§ 1 – Schulpflicht",
    );
    expect(lawFullTextHitTitle({ label: "§ 2", heading: null })).toBe("§ 2");
    expect(
      lawFullTextActLabel({
        actTitle: "Schulgesetz für Baden-Württemberg",
        actShortTitle: "SchG",
      }),
    ).toBe("Schulgesetz für Baden-Württemberg (SchG)");
  });
});
