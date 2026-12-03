/**
 * Quellen- und Netzwerkregeln für den universellen Rechtsimport.
 *
 * Die Datei ist die einzige Quelle für SSRF-, robots- und Größengrenzen. Die
 * Edge Function `legal-source-fetch` nutzt sie serverseitig; die Oberfläche
 * importiert dieselben Regeln über
 * `src/features/knowledge/legal-import/adapters/security/urlPolicy.ts`, damit
 * eine URL schon vor dem Abruf verständlich abgewiesen werden kann.
 */

export const LEGAL_FETCH_LIMITS = {
  maxBytes: 25 * 1024 * 1024,
  maxRedirects: 3,
  timeoutMs: 20_000,
  robotsBytes: 64 * 1024,
  maxProvisions: 5_000,
  maxDepth: 20,
} as const;

export class LegalSourcePolicyError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "LegalSourcePolicyError";
    this.code = code;
  }
}

type IpAddress = { version: 4 | 6; value: number[] };

const parseIpv4 = (value: string): IpAddress | null => {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return null;
  return { version: 4, value: octets };
};

/** Parst IPv6 inklusive eingebetteter IPv4-Schreibweise in 16 Bytes. */
const parseIpv6 = (value: string): IpAddress | null => {
  const zoneIndex = value.indexOf("%");
  const raw = (zoneIndex >= 0 ? value.slice(0, zoneIndex) : value).replace(/^\[|\]$/g, "").toLowerCase();
  if (!raw.includes(":")) return null;
  const halves = raw.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const expandIpv4 = (segments: string[]): string[] | null => {
    const last = segments[segments.length - 1];
    if (!last || !last.includes(".")) return segments;
    const ipv4 = parseIpv4(last);
    if (!ipv4) return null;
    const [a, b, c, d] = ipv4.value;
    return [...segments.slice(0, -1), ((a << 8) | b).toString(16), ((c << 8) | d).toString(16)];
  };
  const expandedHead = expandIpv4(head);
  const expandedTail = expandIpv4(tail);
  if (!expandedHead || !expandedTail) return null;
  const missing = 8 - expandedHead.length - expandedTail.length;
  if (missing < 0) return null;
  const segments = [...expandedHead, ...Array.from({ length: missing }, () => "0"), ...expandedTail];
  if (segments.length !== 8) return null;
  const bytes: number[] = [];
  for (const segment of segments) {
    if (!/^[0-9a-f]{1,4}$/.test(segment)) return null;
    const word = Number.parseInt(segment, 16);
    bytes.push((word >> 8) & 0xff, word & 0xff);
  }
  return { version: 6, value: bytes };
};

export const parseIpAddress = (value: string): IpAddress | null => parseIpv4(value) ?? parseIpv6(value);

/**
 * Private, lokale, link-lokale, CGNAT-, Multicast- und Dokumentationsbereiche
 * sind nicht erreichbar. Die Prüfung arbeitet auf geparsten Bytes, nicht auf
 * Zeichenketten, damit alternative Schreibweisen nicht durchrutschen.
 */
export const isPublicIpAddress = (value: string): boolean => {
  const parsed = parseIpAddress(value);
  if (!parsed) return false;
  if (parsed.version === 4) {
    const [a, b, c] = parsed.value;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  const bytes = parsed.value;
  const embeddedIpv4 = (offset: number): string =>
    `${bytes[offset]}.${bytes[offset + 1]}.${bytes[offset + 2]}.${bytes[offset + 3]}`;
  const isZeroPrefix = (length: number): boolean => bytes.slice(0, length).every((byte) => byte === 0);
  // ::/128 und ::1/128
  if (isZeroPrefix(15) && (bytes[15] === 0 || bytes[15] === 1)) return false;
  // IPv4-mapped (::ffff:0:0/96) und IPv4-compatible: eingebettete Adresse prüfen.
  if (isZeroPrefix(10) && bytes[10] === 0xff && bytes[11] === 0xff) return isPublicIpAddress(embeddedIpv4(12));
  // ::ffff:0:0:0/96 (IPv4-translated) und NAT64 64:ff9b::/96
  if (isZeroPrefix(12)) return isPublicIpAddress(embeddedIpv4(12));
  if (bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b && bytes.slice(4, 12).every((byte) => byte === 0)) {
    return isPublicIpAddress(embeddedIpv4(12));
  }
  // Unique local fc00::/7, link local fe80::/10, multicast ff00::/8,
  // Dokumentation 2001:db8::/32, 6to4/teredo sind keine öffentlichen Ziele.
  if ((bytes[0] & 0xfe) === 0xfc) return false;
  if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80) return false;
  if (bytes[0] === 0xff) return false;
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x0d && bytes[3] === 0xb8) return false;
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return false;
  return true;
};

const BLOCKED_HOST = /(^localhost$|\.(localhost|local|internal|invalid|test|example|onion)$)/i;

/**
 * Prüft eine HTTP(S)-URL ohne DNS-Auflösung. Zugangsdaten, Sonderports,
 * Steuerzeichen und lokale Namen werden abgewiesen; der Fragmentteil wird
 * entfernt, weil er nie an den Server geht.
 */
export const legalDocumentUrl = (raw: string): URL => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new LegalSourcePolicyError("invalid_url", "Die Adresse ist keine gültige URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new LegalSourcePolicyError("unsupported_scheme", "Nur HTTP- und HTTPS-Adressen sind erlaubt.");
  }
  if (url.username || url.password) {
    throw new LegalSourcePolicyError("credentials_not_allowed", "Adressen mit Zugangsdaten werden nicht abgerufen.");
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new LegalSourcePolicyError("port_not_allowed", "Nur die Standardports 80 und 443 sind erlaubt.");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (!hostname || BLOCKED_HOST.test(hostname)) {
    throw new LegalSourcePolicyError("host_not_allowed", "Lokale oder reservierte Hostnamen werden nicht abgerufen.");
  }
  if ((/^[\d.]+$/.test(hostname) || hostname.includes(":")) && !isPublicIpAddress(hostname)) {
    throw new LegalSourcePolicyError(
      "private_address",
      "Private, lokale oder reservierte Netzwerkadressen werden nicht abgerufen.",
    );
  }
  if (/[\u0000-\u001f\u007f]/.test(raw)) {
    throw new LegalSourcePolicyError("control_characters", "Die Adresse enthält unzulässige Steuerzeichen.");
  }
  url.hash = "";
  return url;
};

/**
 * Prüft eine aufgelöste Adresse. Der Aufrufer muss diesen Schritt für jede
 * Weiterleitung erneut ausführen, sonst kann ein öffentlicher Host auf ein
 * internes Ziel umleiten.
 */
export const assertPublicAddresses = (addresses: readonly string[]): void => {
  if (addresses.length === 0) {
    throw new LegalSourcePolicyError("dns_empty", "Der Hostname ist nicht auflösbar.");
  }
  for (const address of addresses) {
    if (!isPublicIpAddress(address)) {
      throw new LegalSourcePolicyError(
        "private_address",
        "Private, lokale oder reservierte Netzwerkadressen werden nicht abgerufen.",
      );
    }
  }
};

export type RobotsRule = { allow: boolean; path: string };

export const parseRobots = (text: string, userAgent = "LandtagsOSLegalImport"): RobotsRule[] => {
  const groups: Array<{ agents: string[]; rules: RobotsRule[] }> = [];
  let current: { agents: string[]; rules: RobotsRule[] } | null = null;
  let expectingAgents = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "user-agent") {
      if (!expectingAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
        expectingAgents = true;
      }
      current?.agents.push(value.toLowerCase());
      continue;
    }
    if (field === "allow" || field === "disallow") {
      expectingAgents = false;
      if (!current || !value) continue;
      current.rules.push({ allow: field === "allow", path: value });
    }
  }
  const normalizedAgent = userAgent.toLowerCase();
  const matching = groups.filter((group) =>
    group.agents.some((agent) => agent === "*" || normalizedAgent.includes(agent)),
  );
  return matching.flatMap((group) => group.rules);
};

/** Längste passende Regel gewinnt; bei Gleichstand gewinnt Allow. */
export const robotsAllowsPath = (rules: readonly RobotsRule[], path: string): boolean => {
  const target = path || "/";
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    const pattern = rule.path;
    const matches = pattern.endsWith("$")
      ? target === pattern.slice(0, -1)
      : target.startsWith(pattern);
    if (!matches) continue;
    if (
      !best ||
      pattern.length > best.path.length ||
      (pattern.length === best.path.length && rule.allow && !best.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
};

export const assertResponseSize = (contentLength: string | null, maxBytes = LEGAL_FETCH_LIMITS.maxBytes): void => {
  if (!contentLength) return;
  const size = Number(contentLength);
  if (!Number.isFinite(size) || size < 0) {
    throw new LegalSourcePolicyError("invalid_length", "Die Inhaltslänge der Antwort ist ungültig.");
  }
  if (size > maxBytes) {
    throw new LegalSourcePolicyError("too_large", "Die Quelle überschreitet die zulässige Dateigröße.");
  }
};

/** Nur lesbare Dokumenttypen; alles andere wird nicht als Rechtsquelle geladen. */
export const isAllowedLegalMediaType = (mediaType: string | null): boolean => {
  if (!mediaType) return true;
  const normalized = mediaType.split(";")[0].trim().toLowerCase();
  if (!normalized || normalized === "application/octet-stream") return true;
  return (
    normalized.startsWith("text/") ||
    normalized === "application/xml" ||
    normalized === "application/json" ||
    normalized === "application/pdf" ||
    normalized === "application/zip" ||
    normalized === "application/x-zip-compressed" ||
    normalized === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  );
};
