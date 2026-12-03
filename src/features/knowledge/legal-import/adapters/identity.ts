import type { LegalActImportDocument } from "../contract";
import type { ActIdentityAssessment, ExistingActSnapshot, LegalImportPreparation } from "./types";

/**
 * Identitätsprüfung vor dem Import. Nur belegte Identifikatoren (kanonischer
 * Schlüssel, ELI/URN, Quellendokument, amtliche Fundstelle) dürfen eine
 * Übereinstimmung begründen. Gleiche Titel, Abkürzungen oder
 * Paragraphennummern allein reichen nie für eine gemeinsame Identität.
 */

const normalize = (value: string | null | undefined): string =>
  (value ?? "")
    .toLowerCase()
    .replace(/[„“”"'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const titleSimilarity = (left: string, right: string): number => {
  const a = new Set(normalize(left).split(" ").filter((word) => word.length > 2));
  const b = new Set(normalize(right).split(" ").filter((word) => word.length > 2));
  if (a.size === 0 || b.size === 0) return 0;
  const intersection = [...a].filter((word) => b.has(word)).length;
  return intersection / Math.max(a.size, b.size);
};

const identifierKey = (identifier: { scheme: string; value: string }): string =>
  `${identifier.scheme.toLowerCase()}::${identifier.value.trim().toLowerCase()}`;

const isStableScheme = (scheme: string): boolean =>
  ["eli", "urn", "celex", "source-doc", "gii-doknr", "jlr", "gbl-nummer", "bgbl-fundstelle"].includes(
    scheme.toLowerCase(),
  );

export const matchExistingAct = (
  document: LegalActImportDocument,
  existing: readonly ExistingActSnapshot[],
): ActIdentityAssessment => {
  const exact = existing.find((act) => act.canonicalKey === document.act.canonical_key);
  if (exact) {
    const identical = exact.versions.find(
      (version) =>
        version.contentHash === document.version.content_hash &&
        version.validFrom === document.version.valid_from,
    );
    if (identical) {
      if (identical.sourceKey === document.version.source_key) {
        return {
          kind: "identical",
          confidence: 1,
          matchedCanonicalKey: exact.canonicalKey,
          reasons: ["Kanonischer Schlüssel, Fassungszeitraum und Inhaltsprüfsumme stimmen überein."],
          requiresConfirmation: false,
        };
      }
      return {
        kind: "same_version_other_source",
        confidence: 0.95,
        matchedCanonicalKey: exact.canonicalKey,
        reasons: ["Derselbe Rechtsakt und Datenstand stammt aus einer anderen Quelle."],
        requiresConfirmation: true,
      };
    }
    const sameSlot = exact.versions.find(
      (version) =>
        version.versionKind === document.version.version_kind &&
        version.validFrom === document.version.valid_from,
    );
    return {
      kind: sameSlot ? "uncertain" : "new_version",
      confidence: sameSlot ? 0.6 : 0.9,
      matchedCanonicalKey: exact.canonicalKey,
      reasons: sameSlot
        ? ["Für denselben Fassungszeitraum existiert bereits ein abweichender Datenstand."]
        : ["Der Rechtsakt ist bekannt; dieser Fassungszeitraum ist neu."],
      requiresConfirmation: Boolean(sameSlot),
    };
  }

  const identifiers = document.act.external_identifiers.filter((identifier) => isStableScheme(identifier.scheme));
  for (const candidate of existing) {
    const candidateKeys = new Set(candidate.externalIdentifiers.map(identifierKey));
    const shared = identifiers.find((identifier) => candidateKeys.has(identifierKey(identifier)));
    if (shared) {
      return {
        kind: "potential_duplicate",
        confidence: 0.85,
        matchedCanonicalKey: candidate.canonicalKey,
        reasons: [`Gemeinsamer stabiler Identifikator (${shared.scheme}: ${shared.value}).`],
        requiresConfirmation: true,
      };
    }
  }

  const reference = normalize(document.act.official_reference ?? document.version.official_reference);
  if (reference) {
    const byReference = existing.find((candidate) => normalize(candidate.officialReference) === reference);
    if (byReference) {
      return {
        kind: "potential_duplicate",
        confidence: 0.75,
        matchedCanonicalKey: byReference.canonicalKey,
        reasons: [`Gleiche amtliche Fundstelle (${document.act.official_reference ?? document.version.official_reference}).`],
        requiresConfirmation: true,
      };
    }
  }

  let best: { candidate: ExistingActSnapshot; score: number } | null = null;
  for (const candidate of existing) {
    if (candidate.jurisdiction !== document.act.jurisdiction) continue;
    const titleScore = titleSimilarity(candidate.title, document.act.title);
    const abbreviationMatch =
      Boolean(candidate.officialAbbreviation) &&
      normalize(candidate.officialAbbreviation) === normalize(document.act.official_abbreviation);
    const score = Math.max(titleScore, abbreviationMatch ? 0.6 : 0);
    if (score >= 0.6 && (!best || score > best.score)) best = { candidate, score };
  }
  if (best) {
    return {
      kind: "potential_duplicate",
      confidence: best.score,
      matchedCanonicalKey: best.candidate.canonicalKey,
      reasons: [
        "Titel oder Abkürzung ähneln einem vorhandenen Rechtsakt. Das begründet allein keine gemeinsame Identität; die Zuordnung ist zu bestätigen.",
      ],
      requiresConfirmation: true,
    };
  }

  if (document.version.version_kind === "amendment") {
    return {
      kind: "amendment",
      confidence: 0.9,
      matchedCanonicalKey: null,
      reasons: ["Änderungsgesetz ohne belegte Zuordnung zum geänderten Stammgesetz."],
      requiresConfirmation: true,
    };
  }

  return {
    kind: "new",
    confidence: 0.9,
    matchedCanonicalKey: null,
    reasons: ["Kein vorhandener Rechtsakt mit belegtem Identifikator, Fundstelle oder kanonischem Schlüssel gefunden."],
    requiresConfirmation: false,
  };
};

export const identityBlocksAutomaticApply = (assessment: ActIdentityAssessment): boolean =>
  assessment.kind === "potential_duplicate" ||
  assessment.kind === "uncertain" ||
  assessment.kind === "same_version_other_source" ||
  assessment.kind === "amendment";

/** Wird von der Oberfläche angezeigt, wenn kein Vorab-Bestand geladen wurde. */
export const needsExistingSnapshot = (preparation: LegalImportPreparation): boolean =>
  preparation.identity === null && preparation.status === "ready";
