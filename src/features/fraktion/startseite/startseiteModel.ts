import type { FraktionRole } from "../../../../supabase/functions/_shared/tenant-roles";
import type { BeraterVorgang } from "../beraterApi";
import type { Arbeitskreis, ArbeitskreisFrist, ArbeitskreisUebersicht, ArbeitskreisWiedervorlage } from "../api";

/**
 * Operative Startseite der Fraktion. Sie liest ausschließlich die vorhandenen
 * Quellen (Beschlussregister/Meine Arbeit, Berater-Werkbank, Arbeitskreise) und
 * erzeugt keine eigene Kennzahlen- oder Dashboard-Engine. Interne
 * Büroaktivitäten werden bewusst nicht ausgewertet.
 */
/** Ausschnitt des Beschlussregisters, den die Startseite auswertet. */
export type RegisterEintrag = {
  id: string;
  title: string;
  status: string;
  procedure_kind?: "beschluss" | "mitzeichnung" | "fachliche_freigabe";
  response_deadline: string | null;
  isParticipant: boolean;
  hasResponded: boolean;
  priority?: number;
  task: { title: string } | null;
  decided_at?: string | null;
  followUpPending?: number;
  followUpFailed?: number;
};

export type StartseitenRolle = "geschaeftsfuehrung" | "beratung" | "verwaltung" | "mitglied";

export type StartseitenBereichId =
  | "gesetzesvorhaben"
  | "mitzeichnungen"
  | "fristen"
  | "arbeitskreise"
  | "beschluesse"
  | "folgeaufgaben"
  | "wiedervorlagen";

export type StartseitenZiel = "entscheidungen" | "aufgaben" | "arbeitskreise" | "gesetzgebung";

export type StartseitenBereich = {
  id: StartseitenBereichId;
  titel: string;
  beschreibung: string;
  /** "eigene" grenzt zusätzlich auf die handelnde Person ein. */
  umfang: "alle" | "eigene";
  ziel: StartseitenZiel;
};

export function startseitenRolle(role: FraktionRole | null): StartseitenRolle {
  switch (role) {
    case "fraktionsgeschaeftsfuehrer":
      return "geschaeftsfuehrung";
    case "parlamentarischer_berater":
      return "beratung";
    case "fraktionsverwaltung":
      return "verwaltung";
    default:
      return "mitglied";
  }
}

export const STARTSEITEN_ROLLEN_LABEL: Record<StartseitenRolle, string> = {
  geschaeftsfuehrung: "Geschäftsführung",
  beratung: "Parlamentarische Beratung",
  verwaltung: "Fraktionsverwaltung",
  mitglied: "Fraktionsmitglied",
};

const BEREICHE: Record<StartseitenBereichId, Omit<StartseitenBereich, "umfang">> = {
  gesetzesvorhaben: {
    id: "gesetzesvorhaben",
    titel: "Laufende Gesetzesvorhaben",
    beschreibung: "Vorgänge der Berater-Werkbank, die noch nicht veröffentlicht sind.",
    ziel: "gesetzgebung",
  },
  mitzeichnungen: {
    id: "mitzeichnungen",
    titel: "Offene Mitzeichnungen",
    beschreibung: "Mitzeichnungsverfahren, an denen Sie beteiligt sind und noch nicht geantwortet haben.",
    ziel: "entscheidungen",
  },
  fristen: {
    id: "fristen",
    titel: "Parlamentarische Fristen",
    beschreibung: "Offene Stellungnahme-, Ausschuss-, Kabinetts- und Parlamentsfristen der Arbeitskreise.",
    ziel: "arbeitskreise",
  },
  arbeitskreise: {
    id: "arbeitskreise",
    titel: "Arbeitskreiszuständigkeiten",
    beschreibung: "Ihre Federführungen, Mitwirkungen und Berichtspflichten.",
    ziel: "arbeitskreise",
  },
  beschluesse: {
    id: "beschluesse",
    titel: "Beschlüsse",
    beschreibung: "Offene Beschlussverfahren aus dem Beschlussregister.",
    ziel: "entscheidungen",
  },
  folgeaufgaben: {
    id: "folgeaufgaben",
    titel: "Folgeaufgaben",
    beschreibung: "Aufgaben, die aus entschiedenen Beschlüssen entstanden sind.",
    ziel: "aufgaben",
  },
  wiedervorlagen: {
    id: "wiedervorlagen",
    titel: "Persönliche Wiedervorlagen",
    beschreibung: "Ihre eigenen Wiedervorlagen aus den Arbeitskreisen.",
    ziel: "arbeitskreise",
  },
};

/**
 * Reihenfolge und Umfang je Rolle. Die Geschäftsführung sieht zuerst Fristen
 * und Beschlüsse, die Beratung zuerst Vorhaben und Mitzeichnungen, die
 * Verwaltung zuerst Fristen, das Mitglied zuerst seine eigenen Verfahren.
 */
export function startseitenBereiche(rolle: StartseitenRolle): StartseitenBereich[] {
  const plan: Record<StartseitenRolle, Array<[StartseitenBereichId, "alle" | "eigene"]>> = {
    geschaeftsfuehrung: [
      ["fristen", "alle"],
      ["beschluesse", "alle"],
      ["mitzeichnungen", "eigene"],
      ["gesetzesvorhaben", "alle"],
      ["folgeaufgaben", "alle"],
      ["arbeitskreise", "eigene"],
      ["wiedervorlagen", "eigene"],
    ],
    beratung: [
      ["gesetzesvorhaben", "alle"],
      ["mitzeichnungen", "eigene"],
      ["fristen", "alle"],
      ["beschluesse", "alle"],
      ["folgeaufgaben", "alle"],
      ["arbeitskreise", "eigene"],
      ["wiedervorlagen", "eigene"],
    ],
    verwaltung: [
      ["fristen", "alle"],
      ["beschluesse", "alle"],
      ["folgeaufgaben", "alle"],
      ["arbeitskreise", "eigene"],
      ["wiedervorlagen", "eigene"],
    ],
    mitglied: [
      ["mitzeichnungen", "eigene"],
      ["beschluesse", "alle"],
      ["wiedervorlagen", "eigene"],
      ["fristen", "eigene"],
      ["arbeitskreise", "eigene"],
      ["folgeaufgaben", "eigene"],
    ],
  };
  return plan[rolle].map(([id, umfang]) => ({ ...BEREICHE[id], umfang }));
}

export function isOffenesVerfahren(decision: RegisterEintrag): boolean {
  return decision.status === "open" || decision.status === "active";
}

/** Nur eigene, noch unbeantwortete Mitzeichnungen gelten als offen. */
export function offeneMitzeichnungen(
  decisions: RegisterEintrag[],
  userId: string | undefined,
  heute: string,
): RegisterEintrag[] {
  if (!userId) return [];
  return decisions
    .filter((decision) => decision.procedure_kind === "mitzeichnung"
      && isOffenesVerfahren(decision)
      && decision.isParticipant
      && !decision.hasResponded
      && (!decision.response_deadline || decision.response_deadline.slice(0, 10) >= heute))
    .sort((a, b) => (a.response_deadline ?? "9999").localeCompare(b.response_deadline ?? "9999"));
}

export function offeneBeschluesse(decisions: RegisterEintrag[]): RegisterEintrag[] {
  return decisions
    .filter((decision) => decision.procedure_kind === "beschluss" && isOffenesVerfahren(decision))
    .sort((a, b) => Number(b.isParticipant && !b.hasResponded)
      - Number(a.isParticipant && !a.hasResponded)
      || (b.priority ?? 0) - (a.priority ?? 0));
}

export type Folgeaufgabe = {
  decisionId: string;
  titel: string;
  herkunft: string;
  entschiedenAm: string | null;
  offeneFolgeschritte: number;
  fehlgeschlagen: boolean;
};

/** Folgeaufgaben entstehen aus dem Beschlussregister, nicht aus einer zweiten Liste. */
export function folgeaufgaben(decisions: RegisterEintrag[]): Folgeaufgabe[] {
  return decisions
    .filter((decision) => decision.task != null
      && (decision.status === "decided" || decision.status === "archived"
        || Boolean(decision.followUpPending) || Boolean(decision.followUpFailed)))
    .map((decision) => ({
      decisionId: decision.id,
      titel: decision.task?.title?.trim() || decision.title,
      herkunft: decision.title,
      entschiedenAm: decision.decided_at ?? null,
      offeneFolgeschritte: decision.followUpPending ?? 0,
      fehlgeschlagen: Boolean(decision.followUpFailed),
    }));
}

/** Laufend heißt: noch nicht veröffentlicht und nicht abgebrochen. */
export function laufendeGesetzesvorhaben(vorgaenge: BeraterVorgang[]): BeraterVorgang[] {
  return vorgaenge
    .filter((vorgang) => vorgang.status !== "veroeffentlicht")
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export type FristEintrag = ArbeitskreisFrist & { arbeitskreis: string };

export function parlamentarischeFristen(
  arbeitskreise: Arbeitskreis[],
  umfang: "alle" | "eigene",
  userId: string | undefined,
): FristEintrag[] {
  return arbeitskreise
    .flatMap((kreis) => kreis.fristen.map((frist) => ({ ...frist, arbeitskreis: kreis.name })))
    .filter((frist) => !frist.erledigt_am)
    .filter((frist) => umfang === "alle" || (Boolean(userId) && frist.verantwortlich_user_id === userId))
    .sort((a, b) => a.faellig_am.localeCompare(b.faellig_am));
}

export type ZustaendigkeitsEintrag = {
  arbeitskreis: string;
  rolle: string;
  thema: string | null;
  bezug: string | null;
};

export function arbeitskreisZustaendigkeiten(
  arbeitskreise: Arbeitskreis[],
  userId: string | undefined,
): ZustaendigkeitsEintrag[] {
  if (!userId) return [];
  return arbeitskreise.flatMap((kreis) => kreis.zustaendigkeiten
    .filter((eintrag) => eintrag.user_id === userId)
    .map((eintrag) => ({
      arbeitskreis: kreis.name,
      rolle: eintrag.rolle,
      thema: kreis.themen.find((thema) => thema.id === eintrag.thema_id)?.bezeichnung ?? null,
      bezug: kreis.verknuepfungen.find((ziel) => ziel.id === eintrag.verknuepfung_id)?.bezeichnung ?? null,
    })));
}

export function persoenlicheWiedervorlagen(
  uebersicht: ArbeitskreisUebersicht | undefined,
): ArbeitskreisWiedervorlage[] {
  return (uebersicht?.meine_wiedervorlagen ?? [])
    .filter((eintrag) => !eintrag.erledigt_am)
    .sort((a, b) => a.faellig_am.localeCompare(b.faellig_am));
}

export function startseitenKennzahlen(input: {
  role: StartseitenRolle;
  userId: string | undefined;
  heute: string;
  decisions: RegisterEintrag[];
  vorgaenge: BeraterVorgang[];
  uebersicht: ArbeitskreisUebersicht | undefined;
  /** Vollständige serverseitige Zählungen; fehlen sie, gelten die geladenen Zeilen. */
  entscheidungen?: { mitzeichnungen: number; beschluesse: number; folgeaufgaben: number };
}) {
  const arbeitskreise = input.uebersicht?.arbeitskreise ?? [];
  return {
    mitzeichnungen: input.entscheidungen?.mitzeichnungen
      ?? offeneMitzeichnungen(input.decisions, input.userId, input.heute).length,
    beschluesse: input.entscheidungen?.beschluesse
      ?? offeneBeschluesse(input.decisions).length,
    gesetzesvorhaben: laufendeGesetzesvorhaben(input.vorgaenge).length,
    fristen: parlamentarischeFristen(
      arbeitskreise,
      input.role === "mitglied" ? "eigene" : "alle",
      input.userId,
    ).length,
    folgeaufgaben: input.entscheidungen?.folgeaufgaben
      ?? folgeaufgaben(input.decisions).length,
    zustaendigkeiten: arbeitskreisZustaendigkeiten(arbeitskreise, input.userId).length,
    wiedervorlagen: persoenlicheWiedervorlagen(input.uebersicht).length,
  };
}

export function istUeberfaellig(faelligAm: string, heute: string): boolean {
  return faelligAm.slice(0, 10) < heute;
}
