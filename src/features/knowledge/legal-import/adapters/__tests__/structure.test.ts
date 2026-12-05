import { describe, expect, it } from "vitest";
import { detectStructuralLine, normalizeStructure, splitParagraphs } from "../structure/normalize";
import { detectMetadata } from "../structure/metadata";
import type { ExtractedBlock } from "../types";

const options = {
  actKey: "de-test/synthetisches-schulgesetz/2026-01-01",
  jurisdiction: "land" as const,
  defaultStatus: "in_force" as const,
  maxProvisions: 5000,
  maxDepth: 20,
};

const block = (text: string, kind: ExtractedBlock["kind"] = "text"): ExtractedBlock => ({ kind, text });

describe("structure normalization", () => {
  it("erhält Reihenfolge und mehrstufige Hierarchie über Teil, Kapitel und Paragraphen", () => {
    const result = normalizeStructure(
      [
        block("Synthetisches Schulgesetz", "title"),
        block("SynthSchG"),
        block("Teil 1 Allgemeine Vorschriften"),
        block("Kapitel 2 Geltung"),
        block("§ 1 Anwendungsbereich"),
        block("(1) Dieses Gesetz gilt."),
        block("(2) Es gilt nicht."),
        block("§ 2 Begriffe"),
        block("(1) Begriff A."),
        block("Anlage 1 Muster"),
        block("Mustertext."),
      ],
      options,
    );

    expect(result.provisions.map((provision) => provision.label)).toEqual(["Teil 1", "Anlage 1"]);
    const part = result.provisions[0];
    expect(part.provisionType).toBe("part");
    expect(part.heading).toBe("Allgemeine Vorschriften");
    expect(part.children).toHaveLength(1);
    const chapter = part.children[0];
    expect(chapter.provisionType).toBe("chapter");
    expect(chapter.label).toBe("Kapitel 2");
    expect(chapter.children.map((provision) => provision.label)).toEqual(["§ 1", "§ 2"]);

    const paragraph = chapter.children[0];
    expect(paragraph.heading).toBe("Anwendungsbereich");
    expect(paragraph.provisionType).toBe("paragraph");
    expect(paragraph.paragraphs.map((entry) => entry.label)).toEqual(["(1)", "(2)"]);
    expect(paragraph.text).toContain("Dieses Gesetz gilt.");
    expect(paragraph.text).not.toContain("Anwendungsbereich");
    expect(result.detectedShortTitle).toBe("SynthSchG");
  });

  it("behält einen echten Bindestrich im Wortlaut und klebt ihn nicht", () => {
    const result = normalizeStructure(
      [
        block("§ 1 Geltungsbereich"),
        block("Dieses Gesetz gilt für Baden-"),
        block("Württemberg."),
      ],
      options,
    );
    const provision = result.provisions[0];
    expect(provision.text).toContain("für Baden-Württemberg.");
    expect(provision.text).not.toContain("BadenWürttemberg");
    expect(provision.text).not.toContain("Baden- Württemberg");
  });

  it("führt eine Worttrennung ohne Leerzeichen im Wortlaut zusammen", () => {
    const result = normalizeStructure(
      [
        block("§ 2 Grundrecht"),
        block("Die Verfassungsän-"),
        block("derung bleibt vorbehalten."),
      ],
      options,
    );
    const provision = result.provisions[0];
    expect(provision.text).toContain("Die Verfassungsänderung bleibt vorbehalten.");
    expect(provision.text).not.toContain("Verfassungsän derung");
  });

  it("unterstützt Artikelgliederungen anderer Rechtsordnungen", () => {
    const result = normalizeStructure(
      [
        block("Verordnung (EU) 2026/1", "title"),
        block("Kapitel I Allgemeine Bestimmungen"),
        block("Artikel 1 Gegenstand"),
        block("(1) Diese Verordnung regelt einen synthetischen Sachverhalt."),
        block("Article 2 Definitions"),
        block("(1) For the purposes of this test, the term is synthetic."),
      ],
      { ...options, actKey: "eu/test-verordnung/2026", jurisdiction: "eu" },
    );

    const chapter = result.provisions[0];
    expect(chapter.provisionType).toBe("chapter");
    expect(chapter.children.map((entry) => entry.provisionType)).toEqual(["article", "article"]);
    expect(chapter.children[0].label).toBe("Artikel 1");
    expect(chapter.children[1].label).toBe("Article 2");
  });

  it("trennt Inhaltsverzeichnis, Begründung, Kommentar und redaktionelle Hinweise vom Wortlaut", () => {
    const result = normalizeStructure(
      [
        block("Inhaltsverzeichnis", "toc"),
        block("§ 1 Zweck ........ 3"),
        block("§ 1 Zweck"),
        block("(1) Wortlaut."),
        block("Amtliche Begründung: Diese Begründung ist kein Gesetzeswortlaut.", "official_reasoning"),
        block("Kommentar: Nichtamtliche Anmerkung.", "commentary"),
        block("[Redaktioneller Hinweis] Eingefügt am 1. Januar 2026.", "editorial_note"),
      ],
      options,
    );

    expect(result.provisions).toHaveLength(1);
    expect(result.provisions[0].text).toContain("Wortlaut");
    expect(result.provisions[0].text).not.toContain("Begründung");
    expect(result.provisions[0].text).not.toContain("Kommentar");
    expect(result.annotations.map((entry) => entry.kind)).toEqual([
      "toc",
      "toc",
      "official_reasoning",
      "commentary",
      "editorial_note",
    ]);
  });

  it("übernimmt Fußnoten getrennt vom Wortlaut und ohne eigene Norm", () => {
    const result = normalizeStructure(
      [block("§ 1 Zweck"), block("(1) Wortlaut."), block("1) Fußnote zum Wortlaut.", "footnote")],
      options,
    );
    expect(result.provisions).toHaveLength(1);
    expect(result.provisions[0].text).toContain("[Fußnote] 1) Fußnote zum Wortlaut.");
  });

  it("nummeriert doppelte Bezeichnungen und verlangt eine Prüfung", () => {
    const result = normalizeStructure([block("§ 1 Erste Fassung"), block("§ 1 Zweite Fassung")], options);
    expect(result.provisions.map((entry) => entry.canonicalKey)).toEqual([
      `${options.actKey}/paragraph-1`,
      `${options.actKey}/paragraph-1-2`,
    ]);
    expect(result.hints.some((hint) => hint.code === "label_conflict")).toBe(true);
  });

  it("teilt Absätze, lässt Nummern und Buchstaben aber im Wortlaut", () => {
    const result = normalizeStructure(
      [block("§ 1 Zweck"), block("(1) Absatz mit 1. Nummer und a) Buchstabe."), block("(2) Zweiter Absatz.")],
      options,
    );
    const paragraph = result.provisions[0];
    expect(paragraph.paragraphs).toHaveLength(2);
    expect(paragraph.paragraphs[0].text).toContain("1. Nummer");
    expect(paragraph.paragraphs[0].text).toContain("a) Buchstabe");
  });

  it("erfindet keine fehlenden Normen und kennzeichnet Text ohne Norm", () => {
    const result = normalizeStructure([block("Nur ein lose stehender Satz.")], options);
    expect(result.provisions).toHaveLength(1);
    expect(result.provisions[0].provisionType).toBe("preamble");
    expect(result.hints.some((hint) => hint.code === "text_before_first_norm")).toBe(true);
  });

  it("erkennt Gliederungszeilen unabhängig von der Quelle", () => {
    expect(detectStructuralLine("§ 12a Datenschutz")).toMatchObject({ kind: "paragraph", label: "§ 12a" });
    expect(detectStructuralLine("Art. 4 Grundrechte")).toMatchObject({ kind: "article", label: "Art. 4" });
    expect(detectStructuralLine("Zweiter Teil Schlussbestimmungen")).toMatchObject({ kind: "part" });
    expect(detectStructuralLine("Anlage 2 Muster")).toMatchObject({ kind: "annex" });
    expect(detectStructuralLine("Ein normaler Satz ohne Gliederung.")).toBeNull();
  });

  it("teilt nur echte Absatznummern", () => {
    expect(splitParagraphs("(1) Eins.\n(2) Zwei.\n3. Kein neuer Absatz.")).toEqual([
      { label: "(1)", text: "Eins." },
      { label: "(2)", text: "Zwei. 3. Kein neuer Absatz." },
    ]);
  });
});

describe("metadata detection", () => {
  it("erkennt Fassungsbezeichnung und alternative Gültigkeitsformulierungen", () => {
    const { metadata, hints } = detectMetadata([
      block("Schulgesetz (SchG)", "title"),
      block("Fassung vom 1. Januar 2026"),
      block("In Kraft seit dem 1. Februar 2026"),
      block("Außer Kraft seit dem 31. Dezember 2030"),
    ]);
    expect(metadata.versionLabel).toBe("Fassung vom 1. Januar 2026");
    expect(metadata.validFrom).toBe("2026-02-01");
    expect(metadata.validTo).toBe("2030-12-31");
    expect(hints.some((hint) => hint.code === "valid_from_missing")).toBe(false);
  });
});
