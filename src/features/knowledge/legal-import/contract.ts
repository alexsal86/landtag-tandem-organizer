import { z } from "zod";

/**
 * Versionierter, quellunabhängiger Importvertrag für strukturierte
 * Gesetzesfassungen. Das Format beschreibt nur Daten; es ruft keine Quelle ab
 * und enthält keine amtlichen Texte.
 */
export const LEGAL_ACT_IMPORT_FORMAT = "legal-act-import" as const;
export const LEGAL_ACT_IMPORT_SCHEMA_VERSION = "1.0.0" as const;
export const LEGAL_ACT_IMPORT_SCHEMA_ID = "legal-act-import/v1" as const;

export const LEGAL_ACT_IMPORT_JURISDICTIONS = [
  "bund",
  "land",
  "kommune",
  "eu",
  "international",
  "sonstige",
] as const;
export const LEGAL_ACT_IMPORT_VERSION_KINDS = [
  "official_promulgation",
  "consolidated",
  "parliamentary_draft",
  "amendment",
] as const;
export const LEGAL_ACT_IMPORT_VERSION_STATUSES = ["draft", "future", "in_force", "repealed", "unknown"] as const;
export const LEGAL_ACT_IMPORT_COMPLETENESS = ["complete", "partial", "unknown"] as const;
export const LEGAL_ACT_IMPORT_VERIFICATION = ["unverified", "verified", "disputed", "rejected"] as const;
export const LEGAL_ACT_IMPORT_PROVISION_TYPES = [
  "part",
  "chapter",
  "section",
  "subsection",
  "title",
  "article",
  "paragraph",
  "sentence",
  "heading",
  "annex",
  "preamble",
  "other",
] as const;
export const LEGAL_ACT_IMPORT_CHANGE_TYPES = [
  "original",
  "text_change",
  "renumbered",
  "inserted",
  "repealed",
  "moved",
  "split",
  "merged",
  "corrected",
  "other",
] as const;
export const LEGAL_ACT_IMPORT_TEXT_FORMATS = ["plain", "markdown", "html", "xml"] as const;
export const LEGAL_ACT_IMPORT_CHANGE_KINDS = ["legal_change", "technical_correction"] as const;

export type LegalActImportChangeKind = (typeof LEGAL_ACT_IMPORT_CHANGE_KINDS)[number];

const SOURCE_KEY = /^[a-z0-9][a-z0-9._/-]{1,99}$/;
const CANONICAL_ACT_KEY = /^[a-z0-9][a-z0-9._/-]{2,200}$/;
const CANONICAL_PROVISION_KEY = /^[a-z0-9][a-z0-9._/-]{1,220}$/;
const EXTERNAL_ID_SCHEME = /^[a-z][a-z0-9._-]*$/;
const SHA256 = /^[0-9a-f]{64}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HTTP_URL = /^https?:\/\/[^\s]+$/;

const hasControlCharacters = (value: string): boolean =>
  Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || code === 127;
  });

const isRealIsoDate = (value: string): boolean => {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};

const isHttpUrl = (value: string): boolean => HTTP_URL.test(value) && !hasControlCharacters(value);

const cleanText = (minimum: number, maximum: number) =>
  z
    .string()
    .min(minimum)
    .max(maximum)
    .refine((value) => !hasControlCharacters(value), "Steuerzeichen sind nicht erlaubt.");

const optionalCleanText = (maximum: number) =>
  z
    .string()
    .max(maximum)
    .refine((value) => !hasControlCharacters(value), "Steuerzeichen sind nicht erlaubt.")
    .nullable()
    .optional();

const isoDate = z
  .string()
  .regex(ISO_DATE, "Datum muss im Format YYYY-MM-DD vorliegen.")
  .refine(isRealIsoDate, "Datum ist ungültig.");

const httpUrl = z
  .string()
  .max(2048)
  .refine(isHttpUrl, "URL muss mit http:// oder https:// beginnen und darf keine Steuerzeichen enthalten.")
  .nullable()
  .optional();

const externalIdentifierSchema = z
  .object({
    scheme: z.string().min(1).max(40).regex(EXTERNAL_ID_SCHEME),
    value: cleanText(1, 300),
    url: httpUrl,
  })
  .strict();

export type LegalActImportExternalIdentifier = z.infer<typeof externalIdentifierSchema>;

const paragraphSchema = z
  .object({
    label: cleanText(1, 200),
    text: z.string().max(2_000_000),
    heading: optionalCleanText(500),
  })
  .strict();

export type LegalActImportParagraph = z.infer<typeof paragraphSchema>;

export type LegalActImportProvision = {
  canonical_key: string;
  provision_type: (typeof LEGAL_ACT_IMPORT_PROVISION_TYPES)[number];
  label: string;
  heading?: string | null;
  text: string;
  text_format: (typeof LEGAL_ACT_IMPORT_TEXT_FORMATS)[number];
  paragraphs: LegalActImportParagraph[];
  status?: (typeof LEGAL_ACT_IMPORT_VERSION_STATUSES)[number];
  change_type?: (typeof LEGAL_ACT_IMPORT_CHANGE_TYPES)[number];
  completeness?: (typeof LEGAL_ACT_IMPORT_COMPLETENESS)[number];
  valid_from?: string;
  valid_to?: string | null;
  source_key?: string;
  source_url?: string | null;
  source_document_id?: string | null;
  source_retrieved_at?: string | null;
  verification_status?: (typeof LEGAL_ACT_IMPORT_VERIFICATION)[number];
  content_hash: string;
  provenance: Record<string, unknown>;
  external_identifiers: LegalActImportExternalIdentifier[];
  children: LegalActImportProvision[];
};

const provisionSchema: z.ZodType<LegalActImportProvision> = z.lazy(() =>
  z
    .object({
      canonical_key: z.string().regex(CANONICAL_PROVISION_KEY),
      provision_type: z.enum(LEGAL_ACT_IMPORT_PROVISION_TYPES),
      label: cleanText(1, 200),
      heading: optionalCleanText(500),
      text: z.string().max(2_000_000).default(""),
      text_format: z.enum(LEGAL_ACT_IMPORT_TEXT_FORMATS).default("plain"),
      paragraphs: z.array(paragraphSchema).max(500).default([]),
      status: z.enum(LEGAL_ACT_IMPORT_VERSION_STATUSES).optional(),
      change_type: z.enum(LEGAL_ACT_IMPORT_CHANGE_TYPES).optional(),
      completeness: z.enum(LEGAL_ACT_IMPORT_COMPLETENESS).optional(),
      valid_from: isoDate.optional(),
      valid_to: isoDate.nullable().optional(),
      source_key: z.string().regex(SOURCE_KEY).optional(),
      source_url: httpUrl,
      source_document_id: z.string().max(300).nullable().optional(),
      source_retrieved_at: z.string().datetime({ offset: true }).nullable().optional(),
      verification_status: z.enum(LEGAL_ACT_IMPORT_VERIFICATION).optional(),
      content_hash: z.string().regex(SHA256),
      provenance: z.record(z.string(), z.unknown()).default({}),
      external_identifiers: z.array(externalIdentifierSchema).max(50).default([]),
      children: z.array(provisionSchema).default([]),
    })
    .strict(),
);

const actSchema = z
  .object({
    canonical_key: z.string().regex(CANONICAL_ACT_KEY),
    jurisdiction: z.enum(LEGAL_ACT_IMPORT_JURISDICTIONS),
    title: cleanText(1, 500),
    short_title: cleanText(1, 160),
    official_abbreviation: optionalCleanText(120),
    gliederungsnummer: optionalCleanText(80),
    official_reference: optionalCleanText(300),
    source_url: httpUrl,
    description: z.string().max(4000).default(""),
    external_identifiers: z.array(externalIdentifierSchema).max(50).default([]),
  })
  .strict();

const versionSchema = z
  .object({
    version_kind: z.enum(LEGAL_ACT_IMPORT_VERSION_KINDS),
    version_label: cleanText(1, 200),
    status: z.enum(LEGAL_ACT_IMPORT_VERSION_STATUSES),
    completeness: z.enum(LEGAL_ACT_IMPORT_COMPLETENESS),
    valid_from: isoDate,
    valid_to: isoDate.nullable(),
    promulgated_on: isoDate.nullable().optional(),
    official_reference: optionalCleanText(300),
    source_key: z.string().regex(SOURCE_KEY),
    source_url: httpUrl,
    source_document_id: z.string().max(300).nullable().optional(),
    source_retrieved_at: z.string().datetime({ offset: true }).nullable().optional(),
    verification_status: z.enum(LEGAL_ACT_IMPORT_VERIFICATION),
    content_hash: z.string().regex(SHA256),
    provenance: z.record(z.string(), z.unknown()).default({}),
    notes: optionalCleanText(4000),
  })
  .strict();

const sourceSchema = z
  .object({
    source_key: z.string().regex(SOURCE_KEY),
    publisher: cleanText(1, 200),
    source_url: httpUrl,
    retrieved_at: z.string().datetime({ offset: true }),
    usage_basis: optionalCleanText(200),
    provenance: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();

type LegalActImportNode = {
  provision: LegalActImportProvision;
  path: string;
  depth: number;
};

const walkProvisions = (provisions: LegalActImportProvision[], parentPath = "provisions", depth = 1): LegalActImportNode[] => {
  const nodes: LegalActImportNode[] = [];
  provisions.forEach((provision, index) => {
    const path = `${parentPath}[${index}]`;
    nodes.push({ provision, path, depth });
    nodes.push(...walkProvisions(provision.children, `${path}.children`, depth + 1));
  });
  return nodes;
};

const documentSchema = z
  .object({
    format: z.literal(LEGAL_ACT_IMPORT_FORMAT),
    schema_version: z.literal(LEGAL_ACT_IMPORT_SCHEMA_VERSION),
    source: sourceSchema,
    act: actSchema,
    version: versionSchema,
    provisions: z.array(provisionSchema),
  })
  .strict()
  .superRefine((document, ctx) => {
    const nodes = walkProvisions(document.provisions);
    const seen = new Set<string>();

    if (document.version.valid_to && document.version.valid_to <= document.version.valid_from) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Das Außerkrafttretensdatum muss nach dem Inkrafttretensdatum liegen.",
        path: ["version", "valid_to"],
      });
    }

    if (document.version.completeness === "complete" && document.provisions.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Eine vollständige Fassung benötigt mindestens eine Norm.",
        path: ["provisions"],
      });
    }

    if (document.version.status === "repealed" && !document.version.valid_to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Eine aufgehobene Fassung benötigt ein Außerkrafttretensdatum.",
        path: ["version", "valid_to"],
      });
    }

    if (document.version.version_kind === "parliamentary_draft" && document.version.status !== "draft") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Ein parlamentarischer Entwurf muss den Status draft tragen.",
        path: ["version", "status"],
      });
    }

    if (document.version.version_kind === "amendment" && document.version.completeness === "complete") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Ein Änderungsgesetz ist keine vollständige konsolidierte Fassung; die Konsolidierung bleibt ausstehend.",
        path: ["version", "completeness"],
      });
    }

    if (
      document.version.version_kind === "official_promulgation" &&
      (!document.version.official_reference || !document.version.promulgated_on)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Eine amtliche Verkündung benötigt Fundstelle und Verkündungsdatum.",
        path: ["version", "official_reference"],
      });
    }

    if (nodes.length > 5000) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Der Import darf höchstens 5000 Normen enthalten.",
        path: ["provisions"],
      });
    }

    for (const node of nodes) {
      if (node.depth > 20) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Die Normhierarchie darf höchstens 20 Ebenen tief sein.",
          path: [node.path],
        });
        break;
      }

      if (seen.has(node.provision.canonical_key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Doppelter kanonischer Normschlüssel: ${node.provision.canonical_key}`,
          path: [node.path, "canonical_key"],
        });
      }
      seen.add(node.provision.canonical_key);

      const validFrom = node.provision.valid_from ?? document.version.valid_from;
      const effectiveStatus = node.provision.status ?? document.version.status;
      const effectiveValidTo = node.provision.valid_to !== undefined
        ? node.provision.valid_to
        : document.version.valid_to;
      if (effectiveValidTo && effectiveValidTo <= validFrom) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Das Außerkrafttretensdatum der Norm muss nach dem Inkrafttretensdatum liegen.",
          path: [node.path, "valid_to"],
        });
      }

      if (effectiveStatus === "repealed" && !effectiveValidTo) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Eine aufgehobene Norm benötigt ein Außerkrafttretensdatum.",
          path: [node.path, "valid_to"],
        });
      }

      if (node.provision.change_type === "repealed" && effectiveStatus !== "repealed") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Eine Aufhebung muss den Status repealed tragen.",
          path: [node.path, "status"],
        });
      }
    }
  });

export type LegalActImportDocument = z.infer<typeof documentSchema>;
export type LegalActImportVersion = z.infer<typeof versionSchema>;
export type LegalActImportSource = z.infer<typeof sourceSchema>;

export type LegalImportIssue = {
  code: "schema" | "structure" | "interval" | "completeness";
  path: string;
  message: string;
};

export type LegalImportValidationResult =
  | { valid: true; document: LegalActImportDocument; issues: [] }
  | { valid: false; document?: undefined; issues: LegalImportIssue[] };

const issueCode = (message: string): LegalImportIssue["code"] => {
  if (message.includes("Außerkrafttretensdatum") || message.includes("Inkrafttretensdatum")) return "interval";
  if (message.includes("vollständige") || message.includes("Vollständig")) return "completeness";
  if (message.includes("Doppelter") || message.includes("Hierarchie") || message.includes("Normen")) return "structure";
  return "schema";
};

/**
 * Prüft ein unbekanntes JSON-Dokument gegen den versionierten Vertrag. Der
 * Validator liefert alle gefundenen Fehler mit einem stabilen Pfad zurück und
 * wirft bei ungültigen Eingaben nicht.
 */
export const validateLegalActImport = (payload: unknown): LegalImportValidationResult => {
  const parsed = documentSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      valid: false,
      issues: parsed.error.issues.map((issue) => ({
        code: issueCode(issue.message),
        path: issue.code === "unrecognized_keys"
          ? issue.keys.join(".")
          : issue.path.join(".") || "(root)",
        message: issue.message,
      })),
    };
  }
  return { valid: true, document: parsed.data, issues: [] };
};

/** Wie validateLegalActImport, wirft aber bei ungültigen Dokumenten. */
export const parseLegalActImport = (payload: unknown): LegalActImportDocument => {
  const result = validateLegalActImport(payload);
  if (!result.valid) {
    const first = result.issues[0];
    throw new Error(`Ungültiges Importdokument${first ? ` (${first.path}): ${first.message}` : "."}`);
  }
  return result.document;
};

export const legalActImportJsonSchemaUrl = new URL("./legal-act-import.v1.schema.json", import.meta.url);
