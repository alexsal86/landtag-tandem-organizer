import type { LegalActImportDocument } from "../../contract";
import { validateLegalActImport } from "../../contract";
import type {
  ExtractContext,
  ExtractedBlock,
  ExtractedDocument,
  ExtractedMetadata,
  FormatAdapter,
  FormatDetection,
  JsonTransform,
  RawArtifact,
} from "../types";
import { detectMetadata } from "../structure/metadata";
import { normalizeWhitespace } from "../structure/normalize";

/**
 * JSON-Adapter. Das bestehende Format `legal-act-import/v1` wird unverändert
 * übernommen und validiert. Fremde JSON-Formate benötigen eine ausdrückliche
 * Transformationsregel; ohne Regel wird nichts geraten.
 */

export const isLegalActImportPayload = (value: unknown): value is LegalActImportDocument => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return record.format === "legal-act-import" && record.schema_version === "1.0.0";
};

const atPath = (value: unknown, path: string): unknown => {
  if (!path) return value;
  return path.split(".").reduce<unknown>((current, key) => {
    if (current && typeof current === "object" && !Array.isArray(current)) {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, value);
};

const textAt = (value: unknown, path: string | undefined): string | undefined => {
  if (!path) return undefined;
  const found = atPath(value, path);
  return typeof found === "string" && found.trim() ? normalizeWhitespace(found) : undefined;
};

type JsonNode = Record<string, unknown>;

const blocksFromJsonNode = (node: JsonNode, fields: NonNullable<JsonTransform["provisionFields"]>, depth: number): ExtractedBlock[] => {
  const label = textAt(node, fields.label ?? "label");
  const heading = textAt(node, fields.heading ?? "heading");
  const text = textAt(node, fields.text ?? "text") ?? "";
  const type = textAt(node, fields.type ?? "type");
  const kind: ExtractedBlock["kind"] =
    type === "paragraph" || (label && /^§/i.test(label))
      ? "paragraph"
      : type === "article" || (label && /^(Art\.|Artikel)/i.test(label))
        ? "article"
        : type === "part"
          ? "part"
          : type === "chapter"
            ? "chapter"
            : type === "section"
              ? "section"
              : type === "annex"
                ? "annex"
                : label
                  ? "text"
                  : "text";
  const blocks: ExtractedBlock[] = [{ kind, label, heading, text, level: depth }];
  const children = fields.children ? atPath(node, fields.children) : undefined;
  if (Array.isArray(children)) {
    for (const child of children) {
      if (child && typeof child === "object" && !Array.isArray(child)) {
        blocks.push(...blocksFromJsonNode(child as JsonNode, fields, depth + 1));
      }
    }
  }
  return blocks;
};

export const applyJsonTransform = (
  payload: unknown,
  transform: JsonTransform,
  artifact: RawArtifact,
): ExtractedDocument => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Die JSON-Transformationsregel erwartet ein JSON-Objekt.");
  }
  const record = payload as JsonNode;
  const provisions = atPath(record, transform.provisions);
  if (!Array.isArray(provisions)) {
    throw new Error(`Unter „${transform.provisions}“ wurde keine Liste von Normen gefunden.`);
  }
  const fields = transform.provisionFields ?? {};
  const blocks = provisions.flatMap((node) =>
    node && typeof node === "object" && !Array.isArray(node)
      ? blocksFromJsonNode(node as JsonNode, fields, 1)
      : [],
  );
  const metadata: ExtractedMetadata = {
    title: textAt(record, transform.title),
    shortTitle: textAt(record, transform.shortTitle),
    abbreviation: textAt(record, transform.abbreviation),
    officialReference: textAt(record, transform.officialReference),
    validFrom: textAt(record, transform.validFrom),
    validTo: textAt(record, transform.validTo),
    versionLabel: textAt(record, transform.versionLabel),
    sourceUrl: artifact.finalUrl ?? artifact.sourceUrl ?? undefined,
    retrievedAt: artifact.retrievedAt,
  };
  const jurisdiction = textAt(record, transform.jurisdiction);
  if (jurisdiction && ["bund", "land", "kommune", "eu", "international", "sonstige"].includes(jurisdiction)) {
    metadata.jurisdiction = jurisdiction as ExtractedMetadata["jurisdiction"];
  }
  const promulgated = textAt(record, transform.promulgatedOn);
  if (promulgated && /^\d{4}-\d{2}-\d{2}$/.test(promulgated)) metadata.promulgatedOn = promulgated;
  const detected = detectMetadata(blocks, metadata);
  detected.hints.push({
    code: "json_transform_applied",
    severity: "info",
    message: "Fremdes JSON-Format wurde über eine ausdrückliche Transformationsregel übernommen.",
  });
  return {
    format: "json",
    extraction: "json-transform",
    metadata: detected.metadata,
    blocks,
    hints: detected.hints,
    reviewRequired: true,
  };
};

export const jsonAdapter: FormatAdapter = {
  format: "json",
  label: "JSON (legal-act-import/v1 und Transformationsregeln)",
  detect(artifact: RawArtifact): FormatDetection | null {
    if (artifact.mediaType.includes("json") || /\.json$/i.test(artifact.fileName ?? "")) {
      return { format: "json", confidence: 0.95, reason: "JSON-Dokument" };
    }
    return null;
  },
  async extract(artifact: RawArtifact, context: ExtractContext): Promise<ExtractedDocument> {
    if (artifact.bytes.byteLength > context.limits.maxBytes) {
      throw new Error("Das JSON-Dokument überschreitet die zulässige Größe.");
    }
    let payload: unknown;
    try {
      payload = JSON.parse(new TextDecoder("utf-8", { fatal: false }).decode(artifact.bytes));
    } catch {
      throw new Error("Das JSON-Dokument ist ungültig und wurde nicht verarbeitet.");
    }
    if (isLegalActImportPayload(payload)) {
      const validation = validateLegalActImport(payload);
      if (!validation.valid) {
        throw new Error(
          `Das Dokument entspricht nicht legal-act-import/v1: ${validation.issues
            .slice(0, 3)
            .map((issue) => `${issue.path}: ${issue.message}`)
            .join("; ")}`,
        );
      }
      const document = validation.document;
      const blocks: ExtractedBlock[] = [];
      const walk = (provisions: LegalActImportDocument["provisions"], depth: number): void => {
        for (const provision of provisions) {
          blocks.push({
            kind: provision.provision_type === "paragraph" ? "paragraph" : provision.provision_type === "article" ? "article" : "text",
            label: provision.label,
            heading: provision.heading ?? undefined,
            text: provision.text,
            level: depth,
          });
          walk(provision.children, depth + 1);
        }
      };
      walk(document.provisions, 1);
      return {
        format: "json",
        extraction: "json",
        metadata: {
          title: document.act.title,
          shortTitle: document.act.short_title,
          abbreviation: document.act.official_abbreviation ?? undefined,
          jurisdiction: document.act.jurisdiction as ExtractedMetadata["jurisdiction"],
          officialReference: document.version.official_reference ?? document.act.official_reference ?? undefined,
          validFrom: document.version.valid_from,
          validTo: document.version.valid_to ?? undefined,
          versionLabel: document.version.version_label,
          promulgatedOn: document.version.promulgated_on ?? undefined,
          documentKind:
            document.version.version_kind === "official_promulgation"
              ? "promulgation"
              : document.version.version_kind === "parliamentary_draft"
                ? "draft"
                : document.version.version_kind === "amendment"
                  ? "amendment"
                  : "consolidated",
          sourceUrl: document.source.source_url ?? undefined,
          retrievedAt: document.source.retrieved_at,
          sourceDocumentId: document.version.source_document_id ?? undefined,
        },
        blocks,
        hints: [
          {
            code: "json_import_passthrough",
            severity: "info",
            message: "Das Dokument entspricht bereits legal-act-import/v1 und wurde unverändert validiert.",
          },
        ],
        reviewRequired: false,
      };
    }
    if (!context.jsonTransform) {
      throw new Error(
        "Dieses JSON-Format wird nicht unterstützt. Für fremde JSON-Strukturen ist eine ausdrückliche Transformationsregel erforderlich.",
      );
    }
    return applyJsonTransform(payload, context.jsonTransform, artifact);
  },
};
