import { describe, expect, it } from "vitest";
import {
  bwLandesrechtSource,
  eurLexSource,
  findSourceAdapter,
  giiSource,
  parseGiiToc,
  sourceRegistry,
} from "../sources/registry";

describe("Quellenregister", () => {
  it("enthält alle vorbereiteten Quellen und täuscht keine Unterstützung vor", () => {
    const keys = sourceRegistry.map((source) => source.sourceKey);
    expect(keys).toEqual([
      "gii",
      "bw-landesrecht",
      "bw-gesetzblatt",
      "recht-bund",
      "eur-lex",
      "kommunal",
      "web/generic",
      "manual/upload",
    ]);
    expect(giiSource.status).toBe("active");
    expect(bwLandesrechtSource.status).toBe("blocked");
    expect(eurLexSource.status).toBe("prepared");
    for (const source of sourceRegistry) {
      expect(source.usageBasis.length).toBeGreaterThan(0);
      expect(source.attribution.length).toBeGreaterThan(0);
    }
  });

  it("ordnet URLs der passenden Quelle zu", () => {
    expect(findSourceAdapter({ url: "https://www.gesetze-im-internet.de/bgb/xml.zip" }).descriptor.sourceKey).toBe("gii");
    expect(
      findSourceAdapter({ url: "https://www.landesrecht-bw.de/bsbw/document/jlr-SchulGBW1983V60P41" }).descriptor.sourceKey,
    ).toBe("bw-landesrecht");
    expect(findSourceAdapter({ url: "https://example.org/irgendein-gesetz" }).descriptor.sourceKey).toBe("web/generic");
    expect(findSourceAdapter({}).descriptor.sourceKey).toBe("manual/upload");
  });

  it("blockiert gesperrte und nur vorbereitete Quellen vor jedem Abruf", () => {
    expect(() => findSourceAdapter({ sourceKey: "bw-landesrecht" }).assertUsable("remote")).toThrow(/gesperrt/);
    expect(() => findSourceAdapter({ sourceKey: "eur-lex" }).assertUsable("remote")).toThrow(/vorbereitet/);
    expect(() => findSourceAdapter({ sourceKey: "bw-gesetzblatt" }).assertUsable("remote")).toThrow(/manuell/);
    expect(() => findSourceAdapter({ sourceKey: "bw-gesetzblatt" }).assertUsable("manual")).not.toThrow();
    expect(() => findSourceAdapter({ sourceKey: "gii" }).assertUsable("remote")).not.toThrow();
  });

  it("löst das GII-Inhaltsverzeichnis auf, ohne etwas zu importieren", () => {
    const toc = `<?xml version="1.0" encoding="UTF-8"?><gii-toc>
      <item><jurabk>TestG</jurabk><titel>Synthetisches Testgesetz</titel><link>testg/xml.zip</link></item>
      <item><jurabk>AndG</jurabk><titel>Anderes Gesetz</titel><link>andg/xml.zip</link></item>
    </gii-toc>`;
    const entries = parseGiiToc(toc);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      url: "https://www.gesetze-im-internet.de/testg/xml.zip",
      title: "Synthetisches Testgesetz",
      sourceDocumentId: "TestG",
      format: "zip",
    });
  });
});
