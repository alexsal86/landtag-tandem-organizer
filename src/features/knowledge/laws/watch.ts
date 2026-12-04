/**
 * Beobachtungsliste des Rechtsbestands.
 *
 * Beobachtet werden ausschließlich einzelne zentrale Rechtsakte und kuratierte
 * Themen des eigenen Büros. Die Lizenz zum Beobachten ist absichtlich eng:
 * keine Suchbegriffe, keine Schlagwortabos und keine Auswertung über Personen.
 * Diese Datei enthält die reine Abbildung der Serverantwort. Sie übernimmt nur
 * die freigegebenen Felder, damit weder ein Suchbegriff noch eine
 * Personenkennung aus einer veränderten Antwort in die Oberfläche gelangt.
 */

export interface LegalWatchAct {
  legal_act_id: string;
  title: string;
  short_title: string | null;
  official_abbreviation: string | null;
  jurisdiction: string;
  archived_at: string | null;
  published_version_id: string | null;
  published_version_label: string | null;
  published_valid_from: string | null;
  watched_at: string;
}

export interface LegalWatchTopic {
  topic_id: string;
  label: string;
  act_count: number;
  watched_at: string;
}

export interface LegalWatchlist {
  acts: LegalWatchAct[];
  topics: LegalWatchTopic[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function rows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

/**
 * Liest die Antwort von `legal_watchlist_list`. Unbekannte Felder werden
 * verworfen; eine Zeile ohne Zielkennung wird nicht angezeigt. So bleiben
 * Suchbegriffe und Personenangaben selbst dann unsichtbar, wenn eine Antwort
 * sie unerwartet enthielte.
 */
export function parseLegalWatchlist(value: unknown): LegalWatchlist {
  const payload = isRecord(value) ? value : {};

  const acts: LegalWatchAct[] = [];
  for (const row of rows(payload.acts)) {
    const legalActId = text(row.legal_act_id);
    const title = text(row.title);
    if (!legalActId || !title) continue;
    acts.push({
      legal_act_id: legalActId,
      title,
      short_title: text(row.short_title),
      official_abbreviation: text(row.official_abbreviation),
      jurisdiction: text(row.jurisdiction) ?? "",
      archived_at: text(row.archived_at),
      published_version_id: text(row.published_version_id),
      published_version_label: text(row.published_version_label),
      published_valid_from: text(row.published_valid_from),
      watched_at: text(row.watched_at) ?? "",
    });
  }

  const topics: LegalWatchTopic[] = [];
  for (const row of rows(payload.topics)) {
    const topicId = text(row.topic_id);
    const label = text(row.label);
    if (!topicId || !label) continue;
    const count = Number(row.act_count);
    topics.push({
      topic_id: topicId,
      label,
      act_count: Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0,
      watched_at: text(row.watched_at) ?? "",
    });
  }

  return { acts, topics };
}

/** Beschriftung des Schalters, abhängig vom aktuellen Zustand. */
export function legalWatchToggleLabel(watching: boolean): string {
  return watching ? "Beobachtung beenden" : "Beobachten";
}
