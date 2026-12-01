// Vorschläge für den gemeinsamen Editor „Für den Abgeordneten“.
// Reine Regeln: nur eindeutige Quellen, keine Überschreibung, keine Schreibvorgänge.
import { contributionOptions, parseTravelMinutes, type DeputyFocusData } from "./dashboardFocus";
import { travelEstimateSource, type TravelEstimate } from "./travelEstimate";

export type FocusSuggestionTarget =
  | "dashboard_contact_id"
  | "dashboard_contribution"
  | "dashboard_contribution_minutes"
  | "travel_minutes";

export interface FocusSuggestion {
  target: FocusSuggestionTarget;
  value: string | number;
  title: string;
  display: string;
  /** Nachvollziehbare Herkunft: welche Quelle welchen Wert nennt. */
  source: string;
  /** Schätzwert (keine Route, kein Briefing): vor dem Speichern prüfen. */
  estimated?: boolean;
}

export interface FocusSuggestionPreparation {
  contact_id?: unknown;
  conversation_partners?: unknown;
  program?: unknown;
  travel_time?: unknown;
}

export interface FocusSuggestionInput {
  linkedContacts?: ReadonlyArray<{ id: string; name?: string | null }>;
  preparation?: FocusSuggestionPreparation | null;
  current?: DeputyFocusData;
  /** Fahrtzeit-Schätzung aus Ausgangsort und bekanntem Ort, nur ohne bessere Quelle. */
  travelEstimate?: TravelEstimate | null;
}

const str = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter((entry): entry is Record<string, unknown> => !!entry && typeof entry === "object") : [];

/**
 * Kopfhinweis für den eingeklappten Editor: nennt nur die Anzahl offener
 * Vorschläge, damit sie nicht übersehen werden. Übernommen wird weiterhin
 * ausschließlich durch ausdrückliche Auswahl im aufgeklappten Editor.
 */
export function focusSuggestionHint(count: number, collapsed: boolean): string | null {
  if (!collapsed || !Number.isFinite(count) || count < 1) return null;
  return count === 1 ? "1 Vorschlag verfügbar" : `${count} Vorschläge verfügbar`;
}

/** Ein ausgefülltes Feld ist eine manuelle Angabe und bleibt unangetastet. */
export function isFocusTargetFilled(current: DeputyFocusData | null | undefined, target: FocusSuggestionTarget): boolean {
  const value = current?.[target];
  if (typeof value === "string") return value.trim().length > 0;
  return value != null;
}

function contactSuggestion({ linkedContacts = [], preparation, current }: FocusSuggestionInput): FocusSuggestion | null {
  if (isFocusTargetFilled(current, "dashboard_contact_id")) return null;
  const partners = records(preparation?.conversation_partners);
  const names = new Map<string, string>();
  for (const contact of linkedContacts) if (contact.id) names.set(contact.id, str(contact.name));
  for (const partner of partners) {
    const id = str(partner.contact_id);
    if (id && !names.get(id)) names.set(id, str(partner.name));
  }
  const nameOf = (id: string) => names.get(id) || "";
  const linkedIds = [...new Set(linkedContacts.map(contact => contact.id).filter(Boolean))];
  const partnerIds = [...new Set(partners.map(partner => str(partner.contact_id)).filter(Boolean))];
  const briefingId = str(preparation?.contact_id);

  // Dieselbe Reihenfolge wie in der Fokus-Auflösung: Briefing-Kontakt, dann
  // eindeutiger Gesprächspartner, dann eindeutig verknüpfter Kontakt.
  if (briefingId) {
    return {
      target: "dashboard_contact_id", value: briefingId, title: "Ansprechperson",
      display: nameOf(briefingId) || "hinterlegter Kontakt",
      source: "Briefing: hinterlegte Ansprechperson",
    };
  }
  if (partnerIds.length === 1) {
    return {
      target: "dashboard_contact_id", value: partnerIds[0], title: "Ansprechperson",
      display: nameOf(partnerIds[0]) || "Gesprächspartner",
      source: `Briefing: Gesprächspartner${nameOf(partnerIds[0]) ? ` ${nameOf(partnerIds[0])}` : ""}`,
    };
  }
  if (partnerIds.length > 1) return null;
  if (linkedIds.length === 1) {
    return {
      target: "dashboard_contact_id", value: linkedIds[0], title: "Ansprechperson",
      display: nameOf(linkedIds[0]) || "verknüpfter Kontakt",
      source: `Termin: verknüpfter Kontakt${nameOf(linkedIds[0]) ? ` ${nameOf(linkedIds[0])}` : ""}`,
    };
  }
  return null;
}

const programItems = (preparation?: FocusSuggestionPreparation | null) => records(preparation?.program)
  .map(entry => ({
    entry,
    label: str(entry.item) || str(entry.title),
    time: str(entry.time),
    text: [str(entry.item) || str(entry.title), str(entry.notes)].filter(Boolean).join(" — "),
  }))
  .filter(item => item.text);

const itemSource = (item: { label: string; time: string }) =>
  `Programm: „${(item.label || "Programmpunkt").slice(0, 80)}“${item.time ? ` um ${item.time}` : ""}`;

/**
 * Vorschläge aus verknüpften Kontakten, eindeutigen Programmpunkten und
 * vorhandenen Logistikdaten. Ein Feld mit Inhalt wird nie vorgeschlagen;
 * übernommen wird ausschließlich durch ausdrückliche Auswahl im Editor.
 */
export function focusSuggestions(input: FocusSuggestionInput): FocusSuggestion[] {
  const { preparation, current } = input;
  const suggestions: FocusSuggestion[] = [];
  const contact = contactSuggestion(input);
  if (contact) suggestions.push(contact);
  const items = programItems(preparation);

  if (!isFocusTargetFilled(current, "dashboard_contribution")) {
    const found = new Map<string, string>();
    for (const item of items) {
      const text = item.text.toLowerCase();
      for (const option of contributionOptions) {
        if (text.includes(option.toLowerCase()) && !found.has(option)) found.set(option, itemSource(item));
      }
    }
    if (found.size === 1) {
      const [value, source] = [...found][0];
      suggestions.push({ target: "dashboard_contribution", value, title: "Beitrag", display: value, source });
    }
  }

  if (!isFocusTargetFilled(current, "dashboard_contribution_minutes")) {
    const found = new Map<number, string>();
    for (const item of items) {
      const minutes = parseTravelMinutes(item.text);
      if (minutes && !found.has(minutes)) found.set(minutes, itemSource(item));
    }
    if (found.size === 1) {
      const [value, source] = [...found][0];
      suggestions.push({
        target: "dashboard_contribution_minutes", value, title: "Redezeit",
        display: `${value} Min.`, source,
      });
    }
  }

  if (!isFocusTargetFilled(current, "travel_minutes")) {
    const raw = str(preparation?.travel_time);
    const minutes = parseTravelMinutes(raw);
    if (minutes) {
      suggestions.push({
        target: "travel_minutes", value: minutes, title: "Fahrtzeit",
        display: `${minutes} Min.`, source: `Briefing: Fahrtzeit „${raw}“`,
      });
    }
  }

  // Nur wenn weder Termin noch Briefing eine Fahrtzeit nennen: Schätzung für
  // den bekannten Ort, mit Ausgangsort und Entfernung als Begründung.
  if (!isFocusTargetFilled(current, "travel_minutes") && input.travelEstimate
    && !suggestions.some(suggestion => suggestion.target === "travel_minutes")) {
    const estimate = input.travelEstimate;
    suggestions.push({
      target: "travel_minutes", value: estimate.minutes, title: "Fahrtzeit",
      display: `${estimate.minutes} Min. (Schätzung)`,
      source: travelEstimateSource(estimate), estimated: true,
    });
  }

  return suggestions;
}
