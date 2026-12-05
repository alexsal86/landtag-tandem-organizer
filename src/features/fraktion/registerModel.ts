/**
 * Client-Vertrag des parlamentarischen Beschlussregisters.
 *
 * Das Register kopiert keine Engine: Es liest die serverseitige Projektion der
 * bestehenden Entscheidungsengine, Fassungen, Beratungsvorgänge, Runden,
 * Arbeitskreisverknüpfungen, Veröffentlichungen und Folgeaufgaben. Suche,
 * Filter und Pagination liegen in der Datenbank; dieser Vertrag enthält nur
 * Anzeigeableitungen, die auch der Selbsttest prüft.
 */

export type RegisterBereich = "alle" | "laufend" | "abgeschlossen";

export type RegisterVerfahrensart = "beschluss" | "mitzeichnung" | "fachliche_freigabe";

export type RegisterPhase = "voting" | "questions" | "decided" | "implementation" | "archived";

export type RegisterUmsetzungsStatus = "offen" | "laufend" | "erledigt" | "verworfen";

export interface RegisterFassung {
  kind: RegisterVerfahrensart;
  draft: string;
  hash: string;
  created_at: string;
}

export interface RegisterRunde {
  id: string;
  runde: number;
  verfahrensart: RegisterVerfahrensart;
  entscheidung: "offen" | "angenommen" | "abgelehnt" | "unentschieden";
  decided_at: string | null;
  entwurf_version: number;
  entwurf_hash: string;
}

export interface RegisterZustaendigkeit {
  user_id: string;
  name: string | null;
  rolle: "federfuehrung" | "mitwirkung" | "bericht";
  arbeitskreis: string;
  bezug: string;
}

export interface RegisterVeroeffentlichung {
  id: string;
  version: number;
  status: "published" | "revoked";
  recipient_tenant_id: string;
  recipient_tenant_name: string;
  published_at: string;
  revoked_at: string | null;
  title: string;
  decision_outcome: string | null;
  decision_date: string | null;
}

export interface RegisterFolgeaufgabe {
  kind: string;
  entity_id: string | null;
  created_at: string;
}

export interface RegisterFolgeaufgaben {
  offen: number;
  fehlgeschlagen: number;
  erledigt: number;
  arten: RegisterFolgeaufgabe[];
}

export interface RegisterSchritt {
  id: string;
  bezeichnung: string;
  status: RegisterUmsetzungsStatus;
  faellig_am: string | null;
  verantwortlich_user_id: string | null;
  verantwortlich_name: string | null;
  notiz: string | null;
  erledigt_am: string | null;
}

export interface RegisterUmsetzung {
  begonnen: boolean;
  abgeschlossen_am: string | null;
  schritte: RegisterSchritt[];
  offen: number;
  erledigt: number;
}

export interface RegisterEintrag {
  id: string;
  title: string;
  beschreibung: string;
  status: string;
  phase: RegisterPhase;
  priority: number;
  response_deadline: string | null;
  created_at: string;
  decided_at: string | null;
  implementation_started_at: string | null;
  archived_at: string | null;
  visible_to_all: boolean;
  decision_result: Record<string, unknown> | null;
  ergebnis: string | null;
  created_by: string;
  created_by_name: string | null;
  verfahrensart: RegisterVerfahrensart | null;
  fassung: RegisterFassung | null;
  is_participant: boolean;
  has_responded: boolean;
  task: { title: string } | null;
  follow_up_pending: number;
  follow_up_failed: number;
  runden: RegisterRunde[];
  zustaendigkeiten: RegisterZustaendigkeit[];
  arbeitskreise: Array<{ id: string; name: string }>;
  veroeffentlichungen: RegisterVeroeffentlichung[];
  veroeffentlicht: boolean;
  folgeaufgaben: RegisterFolgeaufgaben;
  umsetzung: RegisterUmsetzung;
}

export interface RegisterCounts {
  gesamt: number;
  laufend: number;
  abgeschlossen: number;
}

export interface RegisterPage {
  items: RegisterEintrag[];
  has_more: boolean;
  next_cursor: string | null;
  counts: RegisterCounts;
}

export interface StartOverview {
  kennzahlen: {
    laufend: number;
    gesamt: number;
    mitzeichnungen: number;
    beschluesse: number;
    folgeaufgaben: number;
    veroeffentlichte: number;
    verantwortlichkeiten: number;
  };
  laufende: RegisterEintrag[];
  abgeschlossene: Array<{
    id: string;
    title: string;
    decided_at: string | null;
    archived_at: string | null;
    ergebnis: string | null;
  }>;
}

export interface RegisterFilter {
  phase?: RegisterPhase;
  verfahrensart?: RegisterVerfahrensart;
  ergebnis?: string;
  zustaendig?: string;
  arbeitskreis?: string;
  veroeffentlicht?: boolean;
  umsetzung?: RegisterUmsetzungsStatus | "keine";
  folgeaufgabe?: "offen" | "fehlgeschlagen" | "keine";
  von?: string;
  bis?: string;
}

export const REGISTER_BEREICH_LABEL: Record<RegisterBereich, string> = {
  alle: "Alle Beschlüsse",
  laufend: "Laufende Beschlüsse",
  abgeschlossen: "Abgeschlossene Beschlüsse",
};

export const REGISTER_PHASE_LABEL: Record<RegisterPhase, string> = {
  voting: "Abstimmung",
  questions: "Rückfragen",
  decided: "Festgestellt",
  implementation: "Umsetzung",
  archived: "Abgeschlossen",
};

export const REGISTER_VERFAHRENSART_LABEL: Record<RegisterVerfahrensart, string> = {
  beschluss: "Beschluss",
  mitzeichnung: "Mitzeichnung",
  fachliche_freigabe: "Fachliche Freigabe",
};

export const REGISTER_UMSETZUNG_LABEL: Record<RegisterUmsetzungsStatus, string> = {
  offen: "Offen",
  laufend: "Laufend",
  erledigt: "Erledigt",
  verworfen: "Verworfen",
};

export function registerBereichOf(eintrag: Pick<RegisterEintrag, "phase" | "archived_at">): RegisterBereich {
  return eintrag.phase === "archived" || eintrag.archived_at ? "abgeschlossen" : "laufend";
}

export function registerFilterIstAktiv(filter: RegisterFilter): boolean {
  return Object.values(filter).some((value) => value !== undefined && value !== null && value !== "");
}

/** Anzahl der aktiven Filter, ohne den Bereich selbst. */
export function registerFilterAnzahl(filter: RegisterFilter): number {
  return Object.values(filter).filter(
    (value) => value !== undefined && value !== null && value !== "",
  ).length;
}

export interface UmsetzungsFortschritt {
  gesamt: number;
  erledigt: number;
  offen: number;
  prozent: number;
}

export function umsetzungsFortschritt(schritte: readonly RegisterSchritt[]): UmsetzungsFortschritt {
  const gesamt = schritte.length;
  const erledigt = schritte.filter((schritt) => schritt.status === "erledigt").length;
  const offen = schritte.filter(
    (schritt) => schritt.status === "offen" || schritt.status === "laufend",
  ).length;
  return {
    gesamt,
    erledigt,
    offen,
    prozent: gesamt === 0 ? 0 : Math.round((erledigt / gesamt) * 100),
  };
}

/** Hängt eine Folgeseite ohne doppelte IDs an die geladenen Einträge. */
export function registerSeiteAnhaengen(
  bisher: readonly RegisterEintrag[],
  seite: readonly RegisterEintrag[],
): RegisterEintrag[] {
  const seen = new Set(bisher.map((eintrag) => eintrag.id));
  return [...bisher, ...seite.filter((eintrag) => !seen.has(eintrag.id))];
}

export function registerErgebnisLabel(eintrag: Pick<RegisterEintrag, "ergebnis" | "phase">): string {
  if (eintrag.ergebnis) {
    switch (eintrag.ergebnis) {
      case "accepted": return "Angenommen";
      case "rejected": return "Abgelehnt";
      case "neutral": return "Neutral";
      default: return eintrag.ergebnis;
    }
  }
  return eintrag.phase === "decided" || eintrag.phase === "implementation" || eintrag.phase === "archived"
    ? "Festgestellt"
    : "Noch offen";
}

export function registerFolgeaufgabenLabel(
  folgeaufgaben: Pick<RegisterFolgeaufgaben, "offen" | "fehlgeschlagen">,
): string | null {
  if (folgeaufgaben.fehlgeschlagen > 0) {
    return `${folgeaufgaben.fehlgeschlagen} Folgeaufgabe${folgeaufgaben.fehlgeschlagen === 1 ? "" : "n"} fehlgeschlagen`;
  }
  if (folgeaufgaben.offen > 0) {
    return `${folgeaufgaben.offen} offene Folgeaufgabe${folgeaufgaben.offen === 1 ? "" : "n"}`;
  }
  return null;
}

export function registerVeroeffentlichungLabel(
  veroeffentlichungen: readonly RegisterVeroeffentlichung[],
): string | null {
  const offen = veroeffentlichungen.filter((paket) => paket.status === "published");
  if (offen.length === 0) return null;
  return `${offen.length} Veröffentlichung${offen.length === 1 ? "" : "en"}`;
}
