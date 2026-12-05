import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { xmlAdapter } from "../formats/xml";
import { htmlAdapter } from "../formats/html";
import { textAdapter, markdownAdapter } from "../formats/text";
import { jsonAdapter } from "../formats/json";
import { docxAdapter } from "../formats/docx";
import { expandArchive, isSafeArchivePath } from "../formats/zip";
import { reconstructPdfBlocks, stripRepeatedMargins } from "../formats/pdf";
import { detectFormat } from "../formats/detect";
import { legalActImportFixture } from "../../fixtures";
import type { PdfPageInput } from "../types";
import { artifactOf, contextFor } from "./helpers";

const giiXml = `<?xml version="1.0" encoding="UTF-8"?>
<dokumente>
  <norm>
    <metadaten><jurabk>TestG</jurabk><titel>Synthetisches Testgesetz</titel><standangabe>Stand: 1. Januar 2026</standangabe></metadaten>
  </norm>
  <norm>
    <metadaten><enbez>§ 1</enbez><titel>Zweck</titel></metadaten>
    <textdaten><text><Content><P>(1) Dieses Gesetz dient dem Test.</P></Content></text></textdaten>
  </norm>
</dokumente>`;

const akomaXml = `<?xml version="1.0" encoding="UTF-8"?>
<akomaNtoso xmlns="http://docs.oasis-open.org/legaldocml/ns/akn/3.0">
  <act>
    <meta><identification><FRBRWork><FRBRalias name="eli" value="/eli/eu/test/2026"/></FRBRWork></identification></meta>
    <body>
      <part eId="part-1">
        <num>Teil 1</num><heading>Allgemeines</heading>
        <article eId="art-1">
          <num>Art. 1</num><heading>Gegenstand</heading>
          <paragraph><num>(1)</num><content><p>Synthetischer Wortlaut.</p></content></paragraph>
        </article>
      </part>
    </body>
  </act>
</akomaNtoso>`;

describe("XML adapter", () => {
  it("verarbeitet Gesetze im Internet und markiert die Standangabe als prüfpflichtig", async () => {
    const result = await xmlAdapter.extract(artifactOf(giiXml, { fileName: "testg.xml" }), contextFor());
    expect(result.metadata.title).toBe("Synthetisches Testgesetz");
    expect(result.metadata.abbreviation).toBe("TestG");
    expect(result.metadata.validFrom).toBe("2026-01-01");
    expect(result.blocks.some((entry) => entry.label === "§ 1" && entry.heading === "Zweck")).toBe(true);
    expect(result.hints.some((hint) => hint.code === "legal_as_of_from_standangabe" && hint.requiresConfirmation)).toBe(true);
    expect(result.reviewRequired).toBe(true);
  });

  it("verarbeitet Akoma Ntoso mit Artikel und Absatz", async () => {
    const result = await xmlAdapter.extract(artifactOf(akomaXml, { fileName: "akn.xml" }), contextFor());
    expect(result.extraction).toBe("akoma-ntoso");
    expect(result.metadata.extraIdentifiers?.[0]).toMatchObject({ scheme: "eli", value: "/eli/eu/test/2026" });
    expect(result.blocks.some((entry) => entry.kind === "article" && entry.label === "Art. 1")).toBe(true);
    expect(result.blocks.some((entry) => entry.text.includes("(1) Synthetischer Wortlaut."))).toBe(true);
  });

  it("weist DTDs, externe Entitäten und unbekannte XML-Formate ab", async () => {
    const withDtd = `<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><dokumente>&xxe;</dokumente>`;
    await expect(xmlAdapter.extract(artifactOf(withDtd, { fileName: "b.xml" }), contextFor())).rejects.toThrow(/DTD/);
    const unknown = `<?xml version="1.0"?><foo><bar>Text</bar></foo>`;
    await expect(xmlAdapter.extract(artifactOf(unknown, { fileName: "u.xml" }), contextFor())).rejects.toThrow(/nicht unterstützt/);
    const broken = `<dokumente><norm>`;
    await expect(xmlAdapter.extract(artifactOf(broken, { fileName: "c.xml" }), contextFor())).rejects.toThrow(/wohlgeformt/);
  });
});

describe("HTML adapter", () => {
  const html = `<!doctype html><html><head><title>Synthetisches Testgesetz</title></head><body>
    <nav>Navigation</nav>
    <main>
      <h1>Synthetisches Testgesetz</h1>
      <p>Inkrafttreten am 1. Januar 2026. Konsolidierte Fassung.</p>
      <h2>Teil 1 Allgemeine Vorschriften</h2>
      <p>§ 1 Zweck</p><p>(1) Zwecktext.</p>
      <p>Anlage 1 Muster</p><p>Mustertext.</p>
    </main>
    <script>alert("angriff")</script>
  </body></html>`;

  it("liest nur Text, entfernt Navigation und Skripte und erkennt Gliederungen", async () => {
    const result = await htmlAdapter.extract(artifactOf(html, { fileName: "seite.html", mediaType: "text/html" }), contextFor());
    const all = result.blocks.map((entry) => entry.text).join("\n");
    expect(all).not.toContain("Navigation");
    expect(all).not.toContain("angriff");
    expect(result.blocks.some((entry) => entry.text === "§ 1 Zweck")).toBe(true);
    expect(result.metadata.validFrom).toBe("2026-01-01");
    expect(result.reviewRequired).toBe(true);
  });
});

describe("text and markdown adapters", () => {
  it("übernimmt TXT-Zeilen unverändert und erkennt Titel und Datum", async () => {
    const text = "Synthetisches Testgesetz\nInkrafttreten am 1. Januar 2026.\n§ 1 Zweck\n(1) Wortlaut.";
    const result = await textAdapter.extract(artifactOf(text, { fileName: "gesetz.txt", mediaType: "text/plain" }), contextFor());
    expect(result.metadata.title).toBe("Synthetisches Testgesetz");
    expect(result.metadata.validFrom).toBe("2026-01-01");
    expect(result.blocks.map((entry) => entry.text)).toContain("§ 1 Zweck");
  });

  it("wertet Markdown-Überschriften als Struktur", async () => {
    const md = "# Synthetisches Testgesetz\n\n**Inkrafttreten** am 1. Januar 2026.\n\n## § 1 Zweck\n\n(1) Wortlaut.";
    const result = await markdownAdapter.extract(artifactOf(md, { fileName: "gesetz.md", mediaType: "text/markdown" }), contextFor());
    expect(result.format).toBe("markdown");
    expect(result.blocks[0]).toMatchObject({ kind: "title", text: "Synthetisches Testgesetz" });
    expect(result.blocks.some((entry) => entry.kind === "heading" && entry.text === "§ 1 Zweck")).toBe(true);
  });
});

describe("JSON adapter", () => {
  it("übernimmt legal-act-import/v1 unverändert und validiert es", async () => {
    const artifact = artifactOf(JSON.stringify(legalActImportFixture), { fileName: "import.json", mediaType: "application/json" });
    const result = await jsonAdapter.extract(artifact, contextFor());
    expect(result.extraction).toBe("json");
    expect(result.metadata.title).toBe("Synthetisches Schulgesetz");
    expect(result.hints.some((hint) => hint.code === "json_import_passthrough")).toBe(true);
  });

  it("weist fremdes JSON ohne Transformationsregel ab", async () => {
    const artifact = artifactOf(JSON.stringify({ gesetz: "Test", artikel: [] }), { fileName: "fremd.json" });
    await expect(jsonAdapter.extract(artifact, contextFor())).rejects.toThrow(/Transformationsregel/);
  });

  it("übernimmt fremdes JSON nur mit ausdrücklicher Transformationsregel", async () => {
    const payload = {
      dokument: { titel: "Synthetisches Testgesetz", inkrafttreten: "2026-01-01" },
      artikel: [
        { nummer: "§ 1", ueberschrift: "Zweck", inhalt: "(1) Wortlaut.", unterartikel: [] },
      ],
    };
    const artifact = artifactOf(JSON.stringify(payload), { fileName: "fremd.json" });
    const result = await jsonAdapter.extract(artifact, {
      ...contextFor(),
      jsonTransform: {
        title: "dokument.titel",
        validFrom: "dokument.inkrafttreten",
        provisions: "artikel",
        provisionFields: { label: "nummer", heading: "ueberschrift", text: "inhalt", children: "unterartikel" },
      },
    });
    expect(result.extraction).toBe("json-transform");
    expect(result.blocks[0]).toMatchObject({ label: "§ 1", heading: "Zweck", text: "(1) Wortlaut." });
  });
});

const minimalDocx = async (): Promise<Uint8Array> => {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  const paragraph = (text: string, style?: string): string =>
    `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t>${text}</w:t></w:r></w:p>`;
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraph("Synthetisches DOCX-Gesetz", "Heading1")}${paragraph("Inkrafttreten am 1. Januar 2026.")}${paragraph("§ 1 Zweck")}${paragraph("(1) DOCX-Wortlaut.")}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "uint8array" });
};

describe("DOCX adapter", () => {
  it("liest Überschriften und nummerierte Absätze", async () => {
    const bytes = await minimalDocx();
    const result = await docxAdapter.extract(artifactOf(bytes, { fileName: "gesetz.docx" }), contextFor());
    expect(result.format).toBe("docx");
    expect(result.metadata.title).toContain("Synthetisches DOCX-Gesetz");
    expect(result.blocks.some((entry) => entry.text === "§ 1 Zweck")).toBe(true);
    expect(result.blocks.some((entry) => entry.text.includes("DOCX-Wortlaut"))).toBe(true);
  });

  it("weist DOCM und VBA-Projekte ab", async () => {
    const bytes = await minimalDocx();
    await expect(docxAdapter.extract(artifactOf(bytes, { fileName: "makro.docm" }), contextFor())).rejects.toThrow(/Makros/);
  });
});

describe("ZIP adapter", () => {
  it("übernimmt nur unterstützte Dokumente und blockiert Path Traversal", async () => {
    const zip = new JSZip();
    zip.file("gesetz.txt", "Synthetisches Testgesetz\nInkrafttreten am 1. Januar 2026.\n§ 1 Zweck");
    zip.file("../ausbruch.txt", "böse");
    zip.file("nested.zip", "PK");
    zip.file("programm.exe", "MZ");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const expansion = await expandArchive(artifactOf(bytes, { fileName: "sammlung.zip" }), contextFor());
    expect(expansion.entries.map((entry) => entry.name)).toContain("gesetz.txt");
    expect(expansion.entries.every((entry) => isSafeArchivePath(entry.name))).toBe(true);
    expect(expansion.skipped.some((entry) => entry.name.endsWith(".exe"))).toBe(true);
    expect(expansion.skipped.some((entry) => entry.reason.includes("verschachtelt"))).toBe(true);
    expect(isSafeArchivePath("../ausbruch.txt")).toBe(false);
    expect(isSafeArchivePath("/etc/passwd")).toBe(false);
    expect(isSafeArchivePath("ordner/gesetz.txt")).toBe(true);
  });

  it("weist umbenannte Archive anhand der Signatur ab und erkennt Formate am Inhalt", async () => {
    const nested = new JSZip();
    nested.file("gesetz.txt", "Synthetisches Testgesetz\nInkrafttreten am 1. Januar 2026.\n§ 1 Zweck");
    const nestedBytes = await nested.generateAsync({ type: "uint8array" });
    const zip = new JSZip();
    zip.file("tarntext.txt", nestedBytes);
    zip.file("gesetz.txt", "<?xml version=\"1.0\"?><dokumente/>");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const expansion = await expandArchive(artifactOf(bytes, { fileName: "sammlung.zip" }), contextFor());
    expect(expansion.entries.map((entry) => entry.name)).toEqual(["gesetz.txt"]);
    expect(expansion.entries[0].format).toBe("xml");
    expect(expansion.entries[0].artifact.mediaType).toBe("application/xml");
    expect(
      expansion.skipped.some(
        (entry) => entry.name === "tarntext.txt" && entry.reason.includes("verschachtelt"),
      ),
    ).toBe(true);
  });

  it("erzwingt Dokument- und Gesamtlimits", async () => {
    const zip = new JSZip();
    zip.file("a.txt", "Synthetisches Testgesetz");
    zip.file("b.txt", "Synthetisches Zweitgesetz");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const artifact = artifactOf(bytes, { fileName: "sammlung.zip" });
    const single = contextFor();
    await expect(
      expandArchive(artifact, {
        ...single,
        limits: { ...single.limits, maxDocuments: 1 },
      }),
    ).rejects.toThrow(/mehr als 1 Dokumente/);
    await expect(
      expandArchive(artifact, {
        ...single,
        limits: { ...single.limits, maxArchiveTotalBytes: 4 },
      }),
    ).rejects.toThrow(/Gesamtgröße/);
    await expect(
      expandArchive(artifact, single, { depth: 1 }),
    ).rejects.toThrow(/Verschachtelte Archive/);
  });
});

describe("PDF layout", () => {
  const pages: PdfPageInput[] = [1, 2, 3].map((pageNumber) => ({
    pageNumber,
    width: 600,
    height: 800,
    lines: [
      { text: "Amtsblatt für Testland", x: 210, y: 20 },
      { text: "Seite " + pageNumber, x: 500, y: 780 },
      ...(pageNumber === 1
        ? [
            { text: "§ 1 Linke Spalte", x: 40, y: 120 },
            { text: "Der linke Text wird gelesen.", x: 40, y: 140 },
            { text: "(1) Rechte Spalte", x: 320, y: 120 },
            { text: "Der rechte Text folgt danach.", x: 320, y: 140 },
          ]
        : [{ text: `Seiteninhalt ${pageNumber}`, x: 40, y: 140 }]),
    ],
  }));

  it("entfernt wiederkehrende Kopf- und Fußzeilen", () => {
    const stripped = stripRepeatedMargins(
      pages.map((page) => ({ pageNumber: page.pageNumber, width: page.width, height: page.height, lines: page.lines })),
    );
    expect(stripped.removed).toContain("Amtsblatt für Testland");
    expect(stripped.pages.flatMap((page) => page.lines.map((line) => line.text))).not.toContain("Seite 1");
  });

  it("liest zweispaltige Seiten spaltenweise und behält Seitenzahlen", () => {
    const result = reconstructPdfBlocks(pages);
    const texts = result.blocks.map((entry) => entry.text);
    expect(texts).not.toContain("Amtsblatt für Testland");
    expect(texts.indexOf("§ 1 Linke Spalte")).toBeLessThan(texts.indexOf("(1) Rechte Spalte"));
    expect(result.blocks.find((entry) => entry.text === "(1) Rechte Spalte")?.page).toBe(1);
    expect(result.hints.some((hint) => hint.code === "pdf_columns_detected")).toBe(true);
  });
});

describe("PDF word wrapping", () => {
  const pageOf = (
    pageNumber: number,
    lines: Array<{ text: string; x: number; y: number }>,
  ): PdfPageInput => ({ pageNumber, width: 600, height: 800, lines });
  const textsOf = (pages: readonly PdfPageInput[]): string[] =>
    reconstructPdfBlocks(pages).blocks.map((block) => block.text);

  it("führt eine Worttrennung innerhalb einer Seite zu einem Wort zusammen", () => {
    const texts = textsOf([
      pageOf(1, [
        { text: "§ 3 Grundrecht", x: 40, y: 120 },
        { text: "Die Verfassungsän-", x: 40, y: 140 },
        { text: "derung bleibt vorbehalten.", x: 40, y: 156 },
      ]),
    ]);
    expect(texts).toEqual([
      "§ 3 Grundrecht",
      "Die Verfassungsänderung bleibt vorbehalten.",
    ]);
    expect(texts.some((text) => text.includes("Verfassungsän derung"))).toBe(false);
    expect(texts.some((text) => text.includes("Verfassungsän-"))).toBe(false);
  });

  it("führt eine Worttrennung über einen Seitenumbruch zusammen", () => {
    const result = reconstructPdfBlocks([
      pageOf(1, [
        { text: "§ 3 Grundrecht", x: 40, y: 120 },
        { text: "Die Verfassungsän-", x: 40, y: 600 },
      ]),
      pageOf(2, [{ text: "derung bleibt vorbehalten.", x: 40, y: 120 }]),
    ]);
    const texts = result.blocks.map((block) => block.text);
    expect(texts).toEqual([
      "§ 3 Grundrecht",
      "Die Verfassungsänderung bleibt vorbehalten.",
    ]);
    const merged = result.blocks.find((block) =>
      block.text.startsWith("Die Verfassungsän"),
    );
    // Der Herkunftsnachweis bleibt bei der Seite, auf der das Wort beginnt.
    expect(merged?.page).toBe(1);
    expect(texts.some((text) => text.includes("Verfassungsän derung"))).toBe(false);
  });

  it("führt einen gewöhnlichen Zeilenumbruch mit einem Leerzeichen zusammen", () => {
    const texts = textsOf([
      pageOf(1, [
        { text: "§ 4 Absatz", x: 40, y: 120 },
        { text: "Der Text wird hier", x: 40, y: 140 },
        { text: "fortgesetzt und endet.", x: 40, y: 156 },
      ]),
    ]);
    expect(texts).toEqual([
      "§ 4 Absatz",
      "Der Text wird hier fortgesetzt und endet.",
    ]);
  });

  it("führt einen laufenden Satz über die Seitengrenze zusammen", () => {
    const texts = textsOf([
      pageOf(1, [
        { text: "§ 5 Laufender Satz", x: 40, y: 120 },
        { text: "Der Satz läuft über", x: 40, y: 600 },
      ]),
      pageOf(2, [{ text: "die Seite und endet.", x: 40, y: 120 }]),
    ]);
    expect(texts).toEqual([
      "§ 5 Laufender Satz",
      "Der Satz läuft über die Seite und endet.",
    ]);
  });

  it("behandelt den Seitenumbruch wie einen Zeilenumbruch", () => {
    const first = { text: "§ 6 Verweis auf § 12 Abs.", x: 40, y: 120 };
    const second = { text: "gemäß Satz 2 gilt entsprechend.", x: 40, y: 140 };
    const withinPage = textsOf([pageOf(1, [first, second])]);
    const acrossPages = textsOf([
      pageOf(1, [first]),
      pageOf(2, [{ ...second, y: 120 }]),
    ]);
    expect(acrossPages).toEqual(withinPage);
    expect(acrossPages).toEqual([
      "§ 6 Verweis auf § 12 Abs. gemäß Satz 2 gilt entsprechend.",
    ]);
  });

  it("führt eine Worttrennung trotz wiederkehrender Ränder zusammen", () => {
    const result = reconstructPdfBlocks([
      pageOf(1, [
        { text: "Amtsblatt für Testland", x: 40, y: 40 },
        { text: "§ 9 Erster Abschnitt", x: 40, y: 120 },
        { text: "Der erste Satz endet hier.", x: 40, y: 600 },
        { text: "Seite 1", x: 300, y: 780 },
      ]),
      pageOf(2, [
        { text: "Amtsblatt für Testland", x: 40, y: 40 },
        { text: "§ 10 Zweiter Abschnitt", x: 40, y: 120 },
        { text: "Die Verfassungsän-", x: 40, y: 600 },
        { text: "Seite 2", x: 300, y: 780 },
      ]),
      pageOf(3, [
        { text: "Amtsblatt für Testland", x: 40, y: 40 },
        { text: "derung gilt weiter.", x: 40, y: 120 },
        { text: "Seite 3", x: 300, y: 780 },
      ]),
    ]);
    const texts = result.blocks.map((block) => block.text);
    expect(texts).toContain("Die Verfassungsänderung gilt weiter.");
    expect(texts.some((text) => text.includes("Amtsblatt"))).toBe(false);
    expect(texts.some((text) => /^Seite \d/.test(text))).toBe(false);
    expect(result.hints.some((hint) => hint.code === "pdf_repeated_margins_removed")).toBe(true);
  });

  it("verbindet keine Spalten einer zweispaltigen Seite", () => {
    const texts = textsOf([
      pageOf(1, [
        { text: "§ 11 Zweispaltig", x: 40, y: 120 },
        { text: "Der linke Text wird gelesen.", x: 40, y: 140 },
        { text: "Die Verfassungsän-", x: 40, y: 600 },
        { text: "Der rechte Text folgt.", x: 320, y: 120 },
        { text: "Der rechte Absatz endet.", x: 320, y: 140 },
      ]),
    ]);
    expect(texts).toEqual([
      "§ 11 Zweispaltig",
      "Der linke Text wird gelesen.",
      "Die Verfassungsän-",
      "Der rechte Text folgt.",
      "Der rechte Absatz endet.",
    ]);
  });

  it("verbindet keine Worttrennung über eine Kopfzeile hinweg", () => {
    const texts = textsOf([
      pageOf(1, [
        { text: "Amtsblatt für Testland", x: 40, y: 40 },
        { text: "§ 12 Geltungsbereich", x: 40, y: 120 },
        { text: "Geltung für Baden-", x: 40, y: 600 },
      ]),
      pageOf(2, [
        { text: "Amtsblatt für Testland", x: 40, y: 40 },
        { text: "Württemberg.", x: 40, y: 120 },
      ]),
    ]);
    expect(texts).toEqual([
      "Amtsblatt für Testland",
      "§ 12 Geltungsbereich",
      "Geltung für Baden-",
      "Amtsblatt für Testland",
      "Württemberg.",
    ]);
  });

  it("zerlegt einen echten Bindestrich vor einem großen Wort nicht", () => {
    const texts = textsOf([
      pageOf(1, [
        { text: "§ 7 Geltungsbereich", x: 40, y: 120 },
        { text: "Geltung für Baden-", x: 40, y: 140 },
        { text: "Württemberg.", x: 40, y: 156 },
      ]),
    ]);
    expect(texts).toEqual([
      "§ 7 Geltungsbereich",
      "Geltung für Baden-",
      "Württemberg.",
    ]);
    expect(texts.some((text) => text.includes("BadenWürttemberg"))).toBe(false);
  });

  it("entfernt eine Seitennummer im Fuß ohne wiederkehrende Kopfzeile", () => {
    const result = reconstructPdfBlocks([
      pageOf(1, [
        { text: "§ 8 Verweis", x: 40, y: 120 },
        { text: "Die Verfassungsän-", x: 40, y: 600 },
        { text: "Seite 1", x: 40, y: 780 },
      ]),
      pageOf(2, [
        { text: "derung gilt weiter.", x: 40, y: 120 },
        { text: "Seite 2", x: 40, y: 780 },
      ]),
    ]);
    expect(result.blocks.map((block) => block.text)).toEqual([
      "§ 8 Verweis",
      "Die Verfassungsänderung gilt weiter.",
    ]);
  });
});

describe("format detection", () => {
  it("erkennt PDF, ZIP, DOCX, XML, HTML, JSON und Text an Signatur und Endung", () => {
    expect(detectFormat(artifactOf("%PDF-1.7", { fileName: "x.pdf" }))[0]?.format).toBe("pdf");
    expect(detectFormat(artifactOf(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), { fileName: "x.zip" }))[0]?.format).toBe("zip");
    expect(detectFormat(artifactOf(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), { fileName: "x.docx" }))[0]?.format).toBe("docx");
    expect(detectFormat(artifactOf("<?xml version=\"1.0\"?><dokumente/>"))[0]?.format).toBe("xml");
    expect(detectFormat(artifactOf("<!doctype html><html></html>"))[0]?.format).toBe("html");
    expect(detectFormat(artifactOf('{"a":1}', { mediaType: "application/json" }))[0]?.format).toBe("json");
  });

  it("liefert für nicht unterstützte Binärformate keine falsche Zusage", () => {
    expect(detectFormat(artifactOf(new Uint8Array([0x7f, 0x45, 0x4c, 0x46]), { fileName: "x.bin" }))).toEqual([]);
  });
});

describe("OCR handling", () => {
  it("kennzeichnet OCR-Ergebnisse als besonders prüfungsbedürftig", async () => {
    const ocr = vi.fn(async () => "");
    const result = await import("../formats/pdf").then(({ pdfAdapter }) =>
      pdfAdapter.extract(artifactOf("%PDF-1.7", { fileName: "scan.pdf", mediaType: "application/pdf" }), {
        ...contextFor(),
        pdfText: async () => [
          { pageNumber: 1, width: 600, height: 800, lines: [] },
          { pageNumber: 2, width: 600, height: 800, lines: [] },
        ],
        ocr,
      }),
    );
    expect(result.extraction).toBe("pdf-ocr");
    expect(result.reviewRequired).toBe(true);
    expect(result.hints.some((hint) => hint.code === "pdf_ocr_review_required" && hint.requiresConfirmation)).toBe(true);
  });
});
