import { describe, expect, it } from "vitest";
import {
  legalNormHitLabel,
  legalNormHitPath,
  legalNormQueryLabel,
  legalSearchHistoryKey,
  legalSearchSuggestionPath,
  normalizeLegalSearchQuery,
  parseLegalNormHits,
  parseLegalNormQuery,
  parseLegalSearchHistory,
  parseLegalSearchSuggestions,
  stepLegalSearchIndex,
} from "./search";

describe("parseLegalNormQuery", () => {
  it("erkennt Paragraph mit Gesetzesangabe", () => {
    expect(parseLegalNormQuery("§ 90 SchG")).toEqual({
      kind: "paragraph",
      number: "90",
      absatz: null,
      actQuery: "SchG",
      label: "§ 90",
    });
  });

  it("erkennt Artikel mit Gesetzesangabe", () => {
    const parsed = parseLegalNormQuery("Art. 12 GG");
    expect(parsed?.kind).toBe("article");
    expect(parsed?.number).toBe("12");
    expect(parsed?.actQuery).toBe("GG");
    expect(parsed?.label).toBe("Art. 12");
  });

  it("erkennt Absatzangaben ohne Gesetz", () => {
    const parsed = parseLegalNormQuery("§ 7 Abs. 2");
    expect(parsed?.absatz).toBe("2");
    expect(parsed?.actQuery).toBe("");
    expect(legalNormQueryLabel(parsed!)).toBe("§ 7 Abs. 2");
  });

  it("behandelt ausgeschriebene Formen und Buchstabenzusätze", () => {
    const parsed = parseLegalNormQuery("Artikel 12a Absatz 3 GG");
    expect(parsed?.kind).toBe("article");
    expect(parsed?.number).toBe("12a");
    expect(parsed?.absatz).toBe("3");
    expect(parseLegalNormQuery("Par. 5")?.kind).toBe("paragraph");
    expect(parseLegalNormQuery("paragraph 4 Abs 1")?.number).toBe("4");
  });

  it("entfernt Klammern und Artikelwörter der Gesetzesangabe", () => {
    expect(parseLegalNormQuery("§ 5 des Schulgesetzes")?.actQuery).toBe(
      "Schulgesetzes",
    );
    expect(parseLegalNormQuery("§ 5 (SchG)")?.actQuery).toBe("SchG");
  });

  it("lässt freie Suchbegriffe unangetastet", () => {
    expect(parseLegalNormQuery("Schulgesetz")).toBeNull();
    expect(parseLegalNormQuery("Kita")).toBeNull();
    expect(parseLegalNormQuery("")).toBeNull();
  });

  it("begrenzt und bereinigt die Eingabe", () => {
    expect(normalizeLegalSearchQuery("  §  90\nSchG  ")).toBe("§ 90 SchG");
    expect(normalizeLegalSearchQuery("x".repeat(400))).toHaveLength(100);
  });
});

describe("parseLegalSearchSuggestions", () => {
  const norm = {
    kind: "norm",
    label: "§ 90",
    heading: "Schulpflicht",
    detail: "Schulgesetz · Lesefassung 2026",
    query: "§ 90 SchG",
    score: 1,
    act_id: "act-1",
    act_title: "Schulgesetz",
    act_short_title: "SchG",
    version_id: "version-1",
    version_label: "Lesefassung 2026",
    provision_id: "provision-1",
    canonical_key: "de-bw/schg/paragraph-90",
    absatz: "2",
    absatz_available: true,
  };

  it("liest vollständige Normvorschläge und baut den Readerpfad", () => {
    const [suggestion] = parseLegalSearchSuggestions({ items: [norm] });
    expect(suggestion.kind).toBe("norm");
    expect(suggestion.absatzAvailable).toBe(true);
    const path = legalSearchSuggestionPath(suggestion);
    expect(path).toContain("reiter=gesetzestext");
    expect(path).toContain("fassung=version-1");
    expect(path).toContain("norm=de-bw%2Fschg%2Fparagraph-90");
  });

  it("verwirft unbekannte Arten und Einträge ohne Bezeichnung", () => {
    expect(
      parseLegalSearchSuggestions({
        items: [
          { kind: "unknown", label: "x" },
          { kind: "act", detail: "ohne Label" },
        ],
      }),
    ).toHaveLength(0);
  });

  it("baut ohne Fassung keinen Direktsprung", () => {
    const [suggestion] = parseLegalSearchSuggestions({
      items: [{ ...norm, version_id: null }],
    });
    expect(legalSearchSuggestionPath(suggestion)).toBeNull();
  });
});

describe("parseLegalNormHits", () => {
  it("behält nur Treffer mit vollständigen Sprungdaten", () => {
    const hits = parseLegalNormHits([
      {
        kind: "norm",
        label: "§ 1",
        heading: "Anwendungsbereich",
        detail: "Schulgesetz · Lesefassung 2026",
        act_id: "act-1",
        act_title: "Schulgesetz",
        version_id: "version-1",
        provision_id: "provision-1",
        canonical_key: "de-bw/schg/paragraph-1",
        absatz: "2",
        absatz_available: false,
      },
      { kind: "norm", label: "Ohne Daten" },
    ]);
    expect(hits).toHaveLength(1);
    expect(legalNormHitLabel(hits[0])).toBe("§ 1 – Anwendungsbereich · Abs. 2");
    expect(legalNormHitPath(hits[0])).toContain("norm=de-bw%2Fschg%2Fparagraph-1");
  });
});

describe("Suchhistorie", () => {
  it("liest eigene Einträge und verwirft unvollständige Zeilen", () => {
    const entries = parseLegalSearchHistory({
      items: [
        {
          id: "h1",
          query: "§ 90 SchG",
          kind: "norm",
          result_count: 1,
          use_count: 3,
          last_used_at: "2026-12-04T10:00:00Z",
        },
        { id: "h2" },
        { query: "ohne ID" },
      ],
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      id: "h1",
      kind: "norm",
      useCount: 3,
    });
  });

  it("führt Schreibvarianten derselben Anfrage zusammen", () => {
    expect(legalSearchHistoryKey("Schüler")).toBe(
      legalSearchHistoryKey("  schueler  "),
    );
    expect(legalSearchHistoryKey("§ 90 SchG")).toBe("90 schg");
  });
});

describe("stepLegalSearchIndex", () => {
  it("läuft am Rand um und bleibt ohne Einträge aus", () => {
    expect(stepLegalSearchIndex(-1, 1, 3)).toBe(0);
    expect(stepLegalSearchIndex(-1, -1, 3)).toBe(2);
    expect(stepLegalSearchIndex(2, 1, 3)).toBe(0);
    expect(stepLegalSearchIndex(0, -1, 3)).toBe(2);
    expect(stepLegalSearchIndex(0, 1, 0)).toBe(-1);
  });
});
