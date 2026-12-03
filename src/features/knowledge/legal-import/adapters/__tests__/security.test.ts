import { describe, expect, it } from "vitest";
import {
  LegalSourcePolicyError,
  assertPublicAddresses,
  isPublicIpAddress,
  legalDocumentUrl,
  parseRobots,
  robotsAllowsPath,
} from "../security/urlPolicy";

describe("SSRF-Schutz", () => {
  it("erkennt öffentliche und private Adressen anhand der Bytes", () => {
    expect(isPublicIpAddress("8.8.8.8")).toBe(true);
    expect(isPublicIpAddress("127.0.0.1")).toBe(false);
    expect(isPublicIpAddress("10.10.10.10")).toBe(false);
    expect(isPublicIpAddress("172.16.0.1")).toBe(false);
    expect(isPublicIpAddress("192.168.1.1")).toBe(false);
    expect(isPublicIpAddress("169.254.169.254")).toBe(false);
    expect(isPublicIpAddress("100.64.0.1")).toBe(false);
    expect(isPublicIpAddress("::1")).toBe(false);
    expect(isPublicIpAddress("fe80::1")).toBe(false);
    expect(isPublicIpAddress("fc00::1")).toBe(false);
    expect(isPublicIpAddress("::ffff:10.0.0.1")).toBe(false);
    expect(isPublicIpAddress("2001:4860:4860::8888")).toBe(true);
  });

  it("weist leere oder gemischte DNS-Antworten ab", () => {
    expect(() => assertPublicAddresses([])).toThrow(LegalSourcePolicyError);
    expect(() => assertPublicAddresses(["93.184.216.34", "127.0.0.1"])).toThrow(/Private/);
    expect(() => assertPublicAddresses(["93.184.216.34"])).not.toThrow();
  });

  it("erlaubt nur öffentliche HTTP(S)-URLs ohne Zugangsdaten und Sonderports", () => {
    expect(legalDocumentUrl("https://www.gesetze-im-internet.de/testg/xml.zip").href).toBe(
      "https://www.gesetze-im-internet.de/testg/xml.zip",
    );
    expect(legalDocumentUrl("https://example.org/a#abschnitt").hash).toBe("");
    for (const url of [
      "ftp://example.org/a",
      "http://localhost/a",
      "https://127.0.0.1/a",
      "http://example.org:8080/a",
      "https://user:pass@example.org/a",
      "https://example.org/a\u0000b",
      "not-a-url",
    ]) {
      expect(() => legalDocumentUrl(url)).toThrow(LegalSourcePolicyError);
    }
  });
});

describe("robots.txt", () => {
  it("wertet Gruppen, längste Regel und Allow-Vorrang aus", () => {
    const rules = parseRobots(
      `User-agent: *\nDisallow: /private\nAllow: /private/offen\nUser-agent: LandtagsOSLegalImport\nDisallow: /gesperrt\n`,
      "LandtagsOSLegalImport",
    );
    expect(robotsAllowsPath(rules, "/gesperrt/a")).toBe(false);
    expect(robotsAllowsPath(rules, "/private/a")).toBe(false);
    expect(robotsAllowsPath(rules, "/private/offen/a")).toBe(true);
    expect(robotsAllowsPath(rules, "/public/a")).toBe(true);
  });

  it("erlaubt alles, wenn keine Regel passt", () => {
    expect(robotsAllowsPath([], "/frei")).toBe(true);
    expect(robotsAllowsPath(parseRobots("User-agent: other\nDisallow: /x", "LandtagsOSLegalImport"), "/x")).toBe(true);
  });
});
