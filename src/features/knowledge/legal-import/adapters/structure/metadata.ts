import type {
  ExtractedBlock,
  ExtractedMetadata,
  ImportHint,
  LegalActType,
  LegalImportJurisdiction,
} from "../types";
import { normalizeWhitespace, normalizedTextKey } from "./normalize";

/**
 * Erkennt Titel, Abkürzung, Rechtsordnung, Fundstelle, Verkündungs- und
 * Gültigkeitsdaten aus dem extrahierten Text. Nichts wird erfunden: fehlt ein
 * Datum, bleibt das Feld leer und wird als Prüfhinweis ausgegeben. Das
 * Abrufdatum wird nie als Rechtsstand übernommen.
 */

const GERMAN_MONTHS: Record<string, string> = {
  januar: "01",
  februar: "02",
  märz: "03",
  april: "04",
  mai: "05",
  juni: "06",
  juli: "07",
  august: "08",
  september: "09",
  oktober: "10",
  november: "11",
  dezember: "12",
};

const MONTH_PATTERN = Object.keys(GERMAN_MONTHS).join("|");

const isoDate = (year: string, month: string, day: string): string | null => {
  const value = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : null;
};

export const parseGermanDate = (value: string): string | null => {
  const german = value.match(new RegExp(`(\\d{1,2})\\.\\s*(${MONTH_PATTERN})\\s*(\\d{4})`, "i"));
  if (german) {
    const month = GERMAN_MONTHS[german[2].toLowerCase()];
    return month ? isoDate(german[3], month, german[1]) : null;
  }
  const numeric = value.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
  if (numeric) return isoDate(numeric[3], numeric[2], numeric[1]);
  const iso = value.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return isoDate(iso[1], iso[2], iso[3]);
  return null;
};

const STATE_BY_NAME: Array<[RegExp, string]> = [
  [/(baden[- ]württemberg|\bBW\b)/i, "bw"],
  [/(bayern|\bBY\b)/i, "by"],
  [/(berlin)/i, "be"],
  [/(brandenburg)/i, "bb"],
  [/(bremen)/i, "hb"],
  [/(hamburg)/i, "hh"],
  [/(hessen)/i, "he"],
  [/(mecklenburg[- ]vorpommern)/i, "mv"],
  [/(niedersachsen)/i, "ni"],
  [/(nordrhein[- ]westfalen)/i, "nw"],
  [/(rheinland[- ]pfalz)/i, "rp"],
  [/(saarland)/i, "sl"],
  [/(sachsen[- ]anhalt)/i, "st"],
  [/(sachsen)/i, "sn"],
  [/(schleswig[- ]holstein)/i, "sh"],
  [/(thüringen)/i, "th"],
];

export const detectJurisdiction = (input: {
  url?: string | null;
  text?: string | null;
  hint?: string | null;
}): LegalImportJurisdiction | null => {
  const haystack = `${input.hint ?? ""} ${input.url ?? ""} ${input.text ?? ""}`;
  if (!haystack.trim()) return null;
  if (/(eur-lex|eur-lex\.europa\.eu|\bEU\b|verordnung \(eu\)|richtlinie \d{4}\/\d+)/i.test(haystack)) return "eu";
  if (/(gesetze-im-internet|recht\.bund|bundesgesetzblatt|bgbl)/i.test(haystack)) return "bund";
  if (/(landesrecht|landtag|landesgesetzblatt|gbl\.|gesetzblatt für)/i.test(haystack)) {
    return "land";
  }
  if (/(satzung|gemeinde|stadt|kommune|ortsrecht|markt)/i.test(haystack) && !/landesrecht/i.test(haystack)) {
    return "kommune";
  }
  if (/(international|völkerrecht|staatsvertrag|abkommen|un-charta|vertrag von)/i.test(haystack)) {
    return "international";
  }
  return null;
};

const ACT_TYPE_PATTERNS: Array<[RegExp, LegalActType]> = [
  [/\b(richtlinie)\b/i, "richtlinie_eu"],
  [/\b(verordnung)\b.*\b(eu|eg|euratom)\b/i, "verordnung_eu"],
  [/\b(rechtsverordnung|verordnung)\b/i, "rechtsverordnung"],
  [/\b(satzung|ortsrecht)\b/i, "satzung"],
  [/\b(verwaltungsvorschrift|erlass|rundschreiben|richtlinie der)\b/i, "verwaltungsvorschrift"],
  [/\b(staatsvertrag)\b/i, "staatsvertrag"],
  [/\b(verwaltungsabkommen|abkommen)\b/i, "verwaltungsabkommen"],
  [/\b(gesetz|gesetzbuch|schulgesetz)\b/i, "gesetz"],
];

export const detectActType = (text: string, jurisdiction: LegalImportJurisdiction | null): LegalActType => {
  for (const [pattern, type] of ACT_TYPE_PATTERNS) {
    if (pattern.test(text)) {
      if (type === "rechtsverordnung" && jurisdiction === "eu") return "verordnung_eu";
      if (type === "verwaltungsvorschrift" && jurisdiction === "eu") return "richtlinie_eu";
      return type;
    }
  }
  return "sonstiges";
};

export const detectLanguage = (text: string, jurisdiction: LegalImportJurisdiction | null): string => {
  if (jurisdiction === "eu" || jurisdiction === "international") {
    if (/\b(article|regulation|directive|whereas|having regard)\b/i.test(text)) return "en";
    if (/\b(article|règlement|directive|considérant)\b/i.test(text)) return "fr";
  }
  return "de";
};

export const actTypeScheme = "act-type";
export const languageScheme = "language";

/** Erkennt einen Titel aus der ersten Überschrift oder dem Dokumentkopf. */
export const detectTitle = (blocks: readonly ExtractedBlock[]): { title: string | null; shortTitle: string | null } => {
  const first = blocks.slice(0, 12);
  let title: string | null = null;
  for (const block of first) {
    if (block.kind === "title" && block.text.trim()) {
      title = normalizeWhitespace(block.text).slice(0, 500);
      break;
    }
  }
  if (!title) {
    const heading = first.find((block) => (block.kind === "heading" || block.kind === "text") && block.text.trim().length > 5);
    if (heading && heading.text.length <= 500) title = normalizeWhitespace(heading.text);
  }
  const short = first.find((block) => block.kind === "heading" && block.text.trim().length <= 160);
  return { title, shortTitle: short ? normalizeWhitespace(short.text) : null };
};

const ABBREVIATION = /^(?:Kurzbezeichnung|Abkürzung)\s*:\s*(.+)$/i;
const OFFICIAL_REFERENCE =
  /(?:Fundstelle|Verkündet|Verkündung|Veröffentlicht|Published)\s*:?\s*([^\n]{3,300})/i;
const PROMULGATED = /(?:Verkündet|Ausgefertigt|Beschlossen|Gesetz vom|Verordnung vom|Richtlinie vom)\s*(?:am)?\s*([^\n;]{4,80})/i;
const VALID_FROM =
  /(?:Inkrafttreten|In Kraft getreten|In Kraft seit|Gültig ab|Gilt ab|Anwendbar ab|Effective|Entry into force)\s*(?:am)?\s*:?\s*([^\n;]{4,80})/i;
const VALID_TO =
  /(?:Außerkrafttreten|Außer Kraft seit|Nicht mehr in Kraft|Gültig bis|Gilt bis|Tritt außer Kraft|Repealed|Expires)\s*(?:am)?\s*:?\s*([^\n;]{4,80})/i;
const VERSION_LABEL =
  /(?:Fassung|Lesefassung)\s+(?:vom|v\.)\s*([^\n;]{4,60})/i;
const GLIEDERUNGSNUMMER = /(?:Gliederungsnummer|Gliederungs-Nr\.|Schlüsselnummer)\s*:?\s*([0-9A-Za-z./-]{1,80})/i;
const ELI = /\b(eli\/[a-z0-9/._:-]{4,300})/i;
const URN = /\b(urn:nbn:[a-z0-9:._-]{4,200})/i;

const collectText = (blocks: readonly ExtractedBlock[], limit = 40): string =>
  blocks
    .slice(0, limit)
    .map((block) => [block.label, block.heading, block.text].filter(Boolean).join(" "))
    .join("\n");

export const detectMetadata = (
  blocks: readonly ExtractedBlock[],
  base: Partial<ExtractedMetadata> = {},
): { metadata: ExtractedMetadata; hints: ImportHint[] } => {
  const head = collectText(blocks);
  const hints: ImportHint[] = [];
  const metadata: ExtractedMetadata = { ...base };

  const title = detectTitle(blocks);
  metadata.title = metadata.title ?? title.title ?? undefined;
  metadata.shortTitle = metadata.shortTitle ?? title.shortTitle ?? undefined;

  const abbreviation = head.match(ABBREVIATION)?.[1]?.trim();
  if (abbreviation && abbreviation.length <= 120) metadata.abbreviation = metadata.abbreviation ?? abbreviation.slice(0, 120);

  const reference = head.match(OFFICIAL_REFERENCE)?.[1]?.replace(/\s+/g, " ").trim();
  if (reference) metadata.officialReference = metadata.officialReference ?? reference.slice(0, 300);

  const promulgated = head.match(PROMULGATED)?.[1];
  if (promulgated && !metadata.promulgatedOn) {
    const date = parseGermanDate(promulgated);
    if (date) metadata.promulgatedOn = date;
  }
  const validFrom = head.match(VALID_FROM)?.[1];
  if (validFrom && !metadata.validFrom) {
    const date = parseGermanDate(validFrom);
    if (date) metadata.validFrom = date;
  }
  const validTo = head.match(VALID_TO)?.[1];
  if (validTo && !metadata.validTo) {
    const date = parseGermanDate(validTo);
    if (date) metadata.validTo = date;
  }
  const versionLabel = head.match(VERSION_LABEL)?.[1]?.replace(/\s+/g, " ").trim();
  if (versionLabel && !metadata.versionLabel) {
    metadata.versionLabel = `Fassung vom ${versionLabel}`.slice(0, 200);
  }
  const gliederung = head.match(GLIEDERUNGSNUMMER)?.[1];
  if (gliederung) metadata.gliederungsnummer = metadata.gliederungsnummer ?? gliederung.slice(0, 80);

  const eli = head.match(ELI)?.[1];
  const urn = head.match(URN)?.[1];
  if (eli || urn) {
    metadata.extraIdentifiers = [
      ...(metadata.extraIdentifiers ?? []),
      ...(eli ? [{ scheme: "eli", value: eli }] : []),
      ...(urn ? [{ scheme: "urn", value: urn }] : []),
    ];
  }

  const jurisdiction = metadata.jurisdiction ?? detectJurisdiction({ text: head, url: metadata.sourceUrl });
  if (jurisdiction) metadata.jurisdiction = jurisdiction;

  const combined = `${metadata.title ?? ""}\n${head}`;
  metadata.actType = metadata.actType ?? detectActType(combined, metadata.jurisdiction ?? null);
  metadata.language = metadata.language ?? detectLanguage(combined, metadata.jurisdiction ?? null);
  metadata.documentKind = metadata.documentKind ?? detectDocumentKind(combined);
  metadata.retrievedAt = metadata.retrievedAt ?? new Date().toISOString();

  if (!metadata.title) {
    hints.push({
      code: "title_missing",
      severity: "error",
      message: "Es wurde kein Gesetzestitel erkannt. Der Titel muss manuell ergänzt werden.",
    });
  }
  if (!metadata.validFrom) {
    hints.push({
      code: "valid_from_missing",
      severity: "error",
      message: "Das Inkrafttreten ist nicht belegt. Es wird nicht aus dem Abrufdatum abgeleitet.",
    });
  }
  if (!metadata.officialReference && metadata.documentKind === "promulgation") {
    hints.push({
      code: "official_reference_missing",
      severity: "warning",
      message: "Für eine amtliche Verkündung fehlt die Fundstelle.",
    });
  }
  return { metadata, hints };
};

export const detectDocumentKind = (
  text: string,
): "consolidated" | "promulgation" | "amendment" | "draft" | "unknown" => {
  if (/(gesetzentwurf|drucksache|beschlussempfehlung|entwurf eines|bill|proposal for a)/i.test(text)) return "draft";
  if (/(änderungsgesetz|gesetz zur änderung|zur änderung des|amending|amendement)/i.test(text)) return "amendment";
  if (/(gesamtausgabe|konsolidierte fassung|lesefassung|consolidated version|in der fassung vom)/i.test(text)) {
    return "consolidated";
  }
  if (/(gesetzblatt|verkündet|verkündung|promulgated|published in the official journal)/i.test(text)) return "promulgation";
  return "unknown";
};

/** Schlägt eine dauerhafte Identität vor; der Aufrufer kann sie überschreiben. */
export const proposeCanonicalKey = (metadata: ExtractedMetadata): string | null => {
  const title = metadata.abbreviation || metadata.shortTitle || metadata.title;
  if (!title) return null;
  const jurisdiction = metadata.jurisdiction ?? "sonstige";
  const prefix =
    jurisdiction === "bund"
      ? "de"
      : jurisdiction === "eu"
        ? "eu"
        : jurisdiction === "international"
          ? "int"
          : jurisdiction === "kommune"
            ? "de-kommune"
            : "de-land";
  const stateMatch = STATE_BY_NAME.find(([pattern]) => pattern.test(title))?.[1];
  const base = `${prefix}${stateMatch ? `-${stateMatch}` : ""}/${slugForKey(title)}`;
  const date = metadata.promulgatedOn ?? metadata.validFrom;
  return (date ? `${base}/${date}` : base).slice(0, 200);
};

export const slugForKey = (value: string): string =>
  normalizedTextKey(value)
    .replace(/[äöüß]/g, (character) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" })[character] ?? character)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100) || "rechtsvorschrift";
