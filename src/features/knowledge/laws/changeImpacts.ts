import type {
  LawChangeImpactPage,
  LawChangeKnowledgeImpact,
  LawChangeNoteImpact,
} from "./types";

/** Deutsche Bezeichnung der Änderungsart einer betroffenen Norm. */
export const LAW_CHANGE_LABELS: Record<string, string> = {
  changed: "geänderter Wortlaut",
  inserted: "neu eingefügt",
  removed: "aufgehoben",
  status: "Status geändert",
};

export function lawChangeLabel(change: unknown): string {
  const key = typeof change === "string" ? change.trim() : "";
  return LAW_CHANGE_LABELS[key] ?? "Änderung unklar";
}

/**
 * Ein Wissensbezug ohne Fassung oder auf eine frühere Fassung derselben Norm
 * ist ein offener Prüfhinweis; ein Bezug auf die ausgewählte Fassung gilt als
 * bereits aktuell und wird von der Datenbank gar nicht erst geliefert.
 */
export function lawChangeKnowledgeHint(impact: LawChangeKnowledgeImpact): string {
  if (impact.version_scope === "previous") {
    return impact.linked_version_label
      ? `Frühere Fassung: ${impact.linked_version_label}`
      : "Bezug auf eine frühere Fassung";
  }
  if (impact.version_scope === "other") {
    return impact.linked_version_label
      ? `Andere Fassung: ${impact.linked_version_label}`
      : "Bezug auf eine andere Fassung";
  }
  return "Bezug ohne Fassungsbindung";
}

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const optionalText = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.trunc(value)
    : 0;

const versionScope = (value: unknown): "norm" | "previous" | "other" =>
  value === "previous" || value === "other" ? value : "norm";

const questionStatus = (value: unknown): string => {
  const allowed = ["open", "unverified", "verified", "needs_review"];
  return typeof value === "string" && allowed.includes(value)
    ? value
    : "unverified";
};

function knowledgeImpact(value: unknown): LawChangeKnowledgeImpact | null {
  const row = asRecord(value);
  if (!row) return null;
  const linkId = text(row.link_id);
  const questionId = text(row.question_id);
  const provisionId = text(row.provision_id);
  if (!linkId || !questionId || !provisionId) return null;
  return {
    link_id: linkId,
    question_id: questionId,
    question_title: text(row.question_title),
    question_status: questionStatus(row.question_status),
    provision_id: provisionId,
    canonical_key: optionalText(row.canonical_key),
    provision_label: text(row.provision_label) || "Norm ohne Bezeichnung",
    change: lawChangeLabel(row.change),
    linked_version_id: optionalText(row.linked_version_id),
    linked_version_label: optionalText(row.linked_version_label),
    version_scope: versionScope(row.version_scope),
  };
}

function noteImpact(value: unknown): LawChangeNoteImpact | null {
  const row = asRecord(value);
  if (!row) return null;
  const noteId = text(row.note_id);
  const provisionId = text(row.provision_id);
  if (!noteId || !provisionId) return null;
  return {
    note_id: noteId,
    faction_id: text(row.faction_id),
    faction_name: optionalText(row.faction_name),
    provision_id: provisionId,
    canonical_key: optionalText(row.canonical_key),
    provision_label: text(row.provision_label) || "Norm ohne Bezeichnung",
    change: lawChangeLabel(row.change),
    revision: count(row.revision),
    updated_at: text(row.updated_at),
    author_name: optionalText(row.author_name),
    body_excerpt: text(row.body_excerpt),
    body_length: count(row.body_length),
  };
}

/**
 * Grenze für das RPC-Ergebnis. Fehlende Felder werden nicht geraten: Ohne
 * Fassungskennung oder ohne betroffene Norm gibt es keine Auswertung, weil
 * sonst Änderungen an einer fremden oder unveröffentlichten Fassung als
 * Prüfhinweis erschienen.
 */
export function parseLawChangeImpacts(value: unknown): LawChangeImpactPage | null {
  const row = asRecord(value);
  if (!row) return null;
  const selectedVersionId = text(row.selected_version_id);
  if (!selectedVersionId) return null;

  const knowledge = asArray(row.knowledge_impacts)
    .map(knowledgeImpact)
    .filter((entry): entry is LawChangeKnowledgeImpact => entry !== null);
  const notes = asArray(row.faction_note_impacts)
    .map(noteImpact)
    .filter((entry): entry is LawChangeNoteImpact => entry !== null);

  return {
    selected_version_id: selectedVersionId,
    selected_version_label: text(row.selected_version_label),
    selected_valid_from: optionalText(row.selected_valid_from),
    previous_version_id: optionalText(row.previous_version_id),
    previous_version_label: optionalText(row.previous_version_label),
    comparison_available: row.comparison_available === true,
    affected_norm_count: count(row.affected_norm_count),
    knowledge_impact_count: knowledge.length,
    knowledge_link_count: knowledge.length,
    knowledge_impacts: knowledge,
    faction_note_impact_count: notes.length,
    faction_note_impacts: notes,
  };
}

/**
 * Ein Hinweis ist ein Prüfauftrag, keine Änderung: Die Zusammenfassung nennt
 * betroffene Normen, Wissenseinträge und Fachvermerke getrennt und bleibt
 * ohne Vergleich ausdrücklich leer.
 */
export function lawChangeImpactSummary(page: LawChangeImpactPage): string {
  if (!page.comparison_available) return "Kein Fassungsvergleich möglich";
  if (page.affected_norm_count === 0) {
    return "Keine inhaltlich betroffene Norm in dieser Fassung";
  }
  const parts = [
    `${page.affected_norm_count} ${page.affected_norm_count === 1 ? "betroffene Norm" : "betroffene Normen"}`,
  ];
  if (page.knowledge_impacts.length > 0) {
    parts.push(
      `${page.knowledge_impacts.length} ${page.knowledge_impacts.length === 1 ? "Wissensbezug" : "Wissensbezüge"}`,
    );
  }
  if (page.faction_note_impacts.length > 0) {
    parts.push(
      `${page.faction_note_impacts.length} ${page.faction_note_impacts.length === 1 ? "Fachvermerk" : "Fachvermerke"}`,
    );
  }
  return parts.join(" · ");
}

/** Es gibt etwas zu prüfen, wenn mindestens ein Bezug offen ist. */
export function lawChangeImpactNeedsReview(page: LawChangeImpactPage): boolean {
  return (
    page.comparison_available &&
    (page.knowledge_impacts.length > 0 || page.faction_note_impacts.length > 0)
  );
}
