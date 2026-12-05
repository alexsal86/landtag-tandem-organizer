/**
 * Offengelegte Obergrenzen der Gesetzeslisten.
 *
 * Jede Liste begrenzt ihre Seitengröße, einige zusätzlich die Gesamtzahl einer
 * Anzeige. Diese Grenzen sind hier an genau einer Stelle benannt, damit
 * Oberfläche, Tests, Selbsttests und Dokumentation nie auseinanderlaufen oder
 * still abschneiden. Die vier veränderlichen Listen-RPCs setzen dieselbe
 * Seitengrenze serverseitig durch und melden sie als `limit_cap`; die
 * Oberfläche zeigt die tatsächlich wirksame Grenze an.
 */

/** Harte Seitengrenze der vier veränderlichen Listen-RPCs. */
export const LAW_LIST_PAGE_CAP = 50;

/** Höchstzahl angezeigter Fassungen je Gesetz im Textleser. */
export const LAW_TEXT_VERSION_CAP = 100;

/** Höchstzahl angezeigter Gesetzesbezüge je Wissenseintrag. */
export const LAW_QUESTION_LINK_CAP = 100;

/** Höchstzahl der Wissenseinträge, die auf einmal zugeordnet werden. */
export const LAW_KNOWLEDGE_ASSIGN_CAP = 50;

/** Höchstzahl der Änderungen in der Vorgangshistorie eines Gesetzes. */
export const LAW_PROCEEDING_HISTORY_CAP = 100;

/** Höchstzahl der Vorgänge je Frage an den Gesetzesbezug-RPC. */
export const LAW_PROCEEDING_TARGET_CAP = 200;

/** Blockgröße, in der PARLIS-Vorgänge an den Gesetzesbezug-RPC gehen. */
export const LAW_PROCEEDING_TARGET_CHUNK_SIZE = 100;

export type LawListLimitKey =
  | "catalog.page"
  | "knowledge.page"
  | "chronology.page"
  | "proceedings.page"
  | "text.versions"
  | "question.links"
  | "knowledge.assign"
  | "proceeding.history"
  | "proceeding.targets";

export interface LawListLimit {
  value: number;
  label: string;
  /** `page` gilt je Abruf, `total` für die gesamte Anzeige. */
  scope: "page" | "total";
}

export const LAW_LIST_LIMITS: Record<LawListLimitKey, LawListLimit> = {
  "catalog.page": {
    value: LAW_LIST_PAGE_CAP,
    label: "Gesetzeskatalog",
    scope: "page",
  },
  "knowledge.page": {
    value: LAW_LIST_PAGE_CAP,
    label: "Wissen zum Gesetz",
    scope: "page",
  },
  "chronology.page": {
    value: LAW_LIST_PAGE_CAP,
    label: "Gesetzeschronik",
    scope: "page",
  },
  "proceedings.page": {
    value: LAW_LIST_PAGE_CAP,
    label: "Vorgänge zum Gesetz",
    scope: "page",
  },
  "text.versions": {
    value: LAW_TEXT_VERSION_CAP,
    label: "Angezeigte Fassungen je Gesetz",
    scope: "total",
  },
  "question.links": {
    value: LAW_QUESTION_LINK_CAP,
    label: "Gesetzesbezüge je Wissenseintrag",
    scope: "total",
  },
  "knowledge.assign": {
    value: LAW_KNOWLEDGE_ASSIGN_CAP,
    label: "Wissenseinträge je Zuordnung",
    scope: "total",
  },
  "proceeding.history": {
    value: LAW_PROCEEDING_HISTORY_CAP,
    label: "Änderungen der Vorgangshistorie",
    scope: "total",
  },
  "proceeding.targets": {
    value: LAW_PROCEEDING_TARGET_CAP,
    label: "Vorgänge je Gesetzesbezug-Abfrage",
    scope: "total",
  },
};

export function lawListLimit(key: LawListLimitKey): LawListLimit {
  return LAW_LIST_LIMITS[key];
}

/**
 * Formuliert die Grenze für die Oberfläche. `applied` ist die vom Server
 * gemeldete Grenze; sie ersetzt den lokalen Wert, damit eine strengere oder
 * gelockerte Serverprüfung nie unsichtbar bleibt.
 */
export function lawListLimitHint(
  key: LawListLimitKey,
  applied?: number | null,
): string {
  const limit = LAW_LIST_LIMITS[key];
  const value =
    typeof applied === "number" && Number.isFinite(applied) && applied > 0
      ? Math.trunc(applied)
      : limit.value;
  return limit.scope === "page"
    ? `${limit.label}: höchstens ${value} Einträge je Seite.`
    : `${limit.label}: höchstens ${value}.`;
}
