import { describe, expect, it } from "vitest";
import {
  decideHyphenation,
  findHyphenationIssues,
  hyphenPrefix,
  isAmbiguousCompoundPrefix,
} from "../structure/hyphenation";
import { joinContinuation, normalizeStructure } from "../structure/normalize";
import { reconstructPdfBlocks } from "../formats/pdf";
import type { ExtractedBlock, PdfPageInput } from "../types";

const options = {
  actKey: "de-test/synthetisches-schulgesetz/2026-01-01",
  jurisdiction: "land" as const,
  defaultStatus: "in_force" as const,
  maxProvisions: 5000,
  maxDepth: 20,
};

const block = (text: string, kind: ExtractedBlock["kind"] = "text"): ExtractedBlock => ({ kind, text });

const pageOf = (
  pageNumber: number,
  lines: Array<{ text: string; x: number; y: number }>,
): PdfPageInput => ({ pageNumber, width: 600, height: 800, lines });

describe("hyphenation decision", () => {
  it("führt eine Silbentrennung ohne Leerzeichen zusammen", () => {
    const decision = decideHyphenation("Die Verfassungsän-", "derung bleibt.");
    expect(decision.kind).toBe("hyphenation");
    expect(decision.text).toBe("Die Verfassungsänderung bleibt.");
    expect(decision.ambiguous).toBe(false);
    expect(joinContinuation("Die Verfassungsän-", "derung bleibt.")).toBe("Die Verfassungsänderung bleibt.");
  });

  it("behält einen echten Bindestrich vor einem großen Wort und kennzeichnet ihn", () => {
    const decision = decideHyphenation("Geltung für Baden-", "Württemberg.");
    expect(decision.kind).toBe("compound_hyphen");
    expect(decision.text).toBe("Geltung für Baden-Württemberg.");
    expect(decision.ambiguous).toBe(true);
    expect(decision.issue).toBe("hyphenation_uppercase_continuation");
  });

  it("verklebt ein kurzes Präfix nicht stillschweigend", () => {
    for (const [previous, next] of [
      ["Schriftverkehr per E-", "Mail."],
      ["Fahrt mit der U-", "Bahn."],
    ] as const) {
      const decision = decideHyphenation(previous, next);
      expect(decision.kind).toBe("compound_hyphen");
      expect(decision.ambiguous).toBe(true);
      expect(decision.issue).toBe("hyphenation_short_prefix");
      expect(decision.text).toBe(`${previous}${next}`);
    }
  });

  it("verklebt ein belegtes Präfix nicht stillschweigend", () => {
    const decision = decideHyphenation("Die Anti-", "diskriminierung gilt.");
    expect(decision.kind).toBe("compound_hyphen");
    expect(decision.ambiguous).toBe(true);
    expect(decision.issue).toBe("hyphenation_known_prefix");
    expect(isAmbiguousCompoundPrefix("Anti")).toBe("hyphenation_known_prefix");
    expect(isAmbiguousCompoundPrefix("Ver")).toBeNull();
  });

  it("verbindet einen gewöhnlichen Umbruch mit einem Leerzeichen", () => {
    const decision = decideHyphenation("Der Satz endet hier", "und läuft weiter.");
    expect(decision.kind).toBe("line_break");
    expect(decision.text).toBe("Der Satz endet hier und läuft weiter.");
    expect(decision.ambiguous).toBe(false);
  });

  it("liefert das Wortstück vor dem Bindestrich", () => {
    expect(hyphenPrefix("Geltung für Baden-")).toBe("Baden");
    expect(hyphenPrefix("ohne Bindestrich")).toBeNull();
    expect(hyphenPrefix("E-")).toBe("E");
  });
});

describe("hyphenation issue scan", () => {
  it("erkennt Bindestrich mit Leerzeichen", () => {
    const issues = findHyphenationIssues("Geltung für Baden- Württemberg.");
    expect(issues.some((issue) => issue.code === "hyphenation_space")).toBe(true);
  });

  it("erkennt fehlenden Bindestrich zwischen klein und groß", () => {
    const issues = findHyphenationIssues("Die Regelung gilt in BadenWürttemberg.");
    expect(issues.some((issue) => issue.code === "hyphenation_missing")).toBe(true);
  });

  it("erkennt ein getrenntes Wort vor einem typischen Wortende", () => {
    const issues = findHyphenationIssues("Die Verfassungsän derung bleibt.");
    expect(issues.some((issue) => issue.code === "hyphenation_split_word")).toBe(true);
  });

  it("erkennt einen offenen Bindestrich am Ende", () => {
    const issues = findHyphenationIssues("Die Fortsetzung folgt auf der nächs-");
    expect(issues.some((issue) => issue.code === "hyphenation_dangling")).toBe(true);
  });

  it("meldet keinen Fehler in einem korrekten Wortlaut", () => {
    expect(findHyphenationIssues("Die Verfassungsänderung gilt für Baden-Württemberg.")).toEqual([]);
  });
});

describe("hyphenation review hints", () => {
  it("kennzeichnet bereits importierte Trennfehler mit Normpfad und Bestätigungspflicht", () => {
    const result = normalizeStructure(
      [
        block("§ 1 Geltungsbereich"),
        block("Die Verfassungsän derung bleibt vorbehalten."),
        block("Geltung für Baden- Württemberg."),
        block("Die Regel gilt in BadenWürttemberg."),
        block("Fortsetzung auf der nächs-"),
      ],
      options,
    );
    const hints = result.hints.filter((hint) => hint.code === "hyphenation_review_required");
    expect(hints.length).toBeGreaterThanOrEqual(4);
    expect(hints.every((hint) => hint.requiresConfirmation === true)).toBe(true);
    expect(hints.every((hint) => typeof hint.path === "string" && hint.path.length > 0)).toBe(true);
    expect(hints.some((hint) => hint.message.includes("hyphenation_split_word"))).toBe(true);
    expect(hints.some((hint) => hint.message.includes("hyphenation_dangling"))).toBe(true);
    // Der Wortlaut bleibt unverändert; die Korrektur läuft über die Verwaltung.
    expect(result.provisions[0].text).toContain("Verfassungsän derung");
  });

  it("meldet für einen korrekten Wortlaut keinen Trennfehler", () => {
    const result = normalizeStructure(
      [block("§ 1 Geltungsbereich"), block("Die Verfassungsänderung gilt für Baden-Württemberg.")],
      options,
    );
    expect(result.hints.some((hint) => hint.code === "hyphenation_review_required")).toBe(false);
  });
});

describe("PDF boundary hyphenation", () => {
  it("verklebt ein kurzes Präfix am Zeilenende nicht", () => {
    const result = reconstructPdfBlocks([
      pageOf(1, [
        { text: "§ 2 Schriftverkehr", x: 40, y: 120 },
        { text: "Der Schriftverkehr per E-", x: 40, y: 140 },
        { text: "Mail bleibt zulässig.", x: 40, y: 156 },
      ]),
    ]);
    const texts = result.blocks.map((entry) => entry.text);
    // Der Bindestrich bleibt stehen; die Blöcke werden nicht still verklebt.
    expect(texts).toEqual([
      "§ 2 Schriftverkehr",
      "Der Schriftverkehr per E-",
      "Mail bleibt zulässig.",
    ]);
    expect(texts.some((text) => text.includes("EMail"))).toBe(false);
    expect(
      result.hints.some(
        (hint) => hint.code === "hyphenation_ambiguous_join" && hint.requiresConfirmation === true,
      ),
    ).toBe(true);
  });

  it("führt einen Bindestrich nicht über eine Spaltengrenze zusammen", () => {
    const result = reconstructPdfBlocks([
      pageOf(1, [
        { text: "§ 3 Geltungsbereich", x: 40, y: 120 },
        { text: "Der linke Text endet mit Verfassungsän-", x: 40, y: 600 },
        { text: "fortsetzung gilt weiter.", x: 320, y: 120 },
        { text: "der rechte Absatz endet.", x: 320, y: 140 },
      ]),
    ]);
    const texts = result.blocks.map((entry) => entry.text);
    expect(texts.some((text) => text.includes("Verfassungsänderung"))).toBe(false);
    expect(result.hints.some((hint) => hint.code === "hyphenation_boundary_hyphen")).toBe(true);
  });

  it("kennzeichnet einen offenen Bindestrich am Normende", () => {
    const result = reconstructPdfBlocks([
      pageOf(1, [
        { text: "§ 4 Fortsetzung", x: 40, y: 120 },
        { text: "Der Wortlaut endet mit der nächs-", x: 40, y: 140 },
      ]),
    ]);
    expect(result.hints.some((hint) => hint.code === "hyphenation_dangling")).toBe(true);
  });
});
