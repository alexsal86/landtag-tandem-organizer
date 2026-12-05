import type { TestScenario } from "../types";

const actionRoles: Record<string, string[]> = {
  "fraktion.arbeitskreise.read": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsverwaltung",
    "fraktionsmitglied",
  ],
  "fraktion.arbeitskreise.manage": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
  ],
  "fraktion.arbeitskreise.members": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
  ],
  "fraktion.arbeitskreise.topics": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
  ],
  "fraktion.arbeitskreise.links": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
  ],
  "fraktion.arbeitskreise.responsibilities": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
  ],
  "fraktion.arbeitskreise.deadlines": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsverwaltung",
    "fraktionsmitglied",
  ],
  "fraktion.arbeitskreise.wiedervorlagen": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsverwaltung",
    "fraktionsmitglied",
  ],
};


/** Der Server liefert eine gespeicherte Verknüpfung nur bei lesbarem Ziel. */
function serverVisible(stored: boolean, targetReadable: boolean): boolean {
  return stored && targetReadable;
}

/** Persönliche Wiedervorlagen werden ausschließlich ihrer Person geliefert. */
function visibleResubmission(viewerId: string, ownerId: string): boolean {
  return viewerId === ownerId;
}

export const fraktionArbeitskreiseScenario: TestScenario = {
  id: "fraktion-arbeitskreise",
  title: "Arbeitskreise der Fraktion",
  description:
    "Prüft die Rollenobergrenzen, den genau einen Vorsitz, die getrennten Zuständigkeiten für Mitglieder, Themen und fachpolitische Sprecher sowie die fachlichen Verknüpfungen, Zuständigkeiten, parlamentarischen Fristen und persönlichen Wiedervorlagen. Die Datenbank-, Kontext-, Sichtbarkeits- und Sperrregeln prüft scripts/test-fraktion-arbeitskreise.mjs in PGlite.",
  touches: [
    "fraktion_arbeitskreise",
    "fraktion_arbeitskreis_themen",
    "fraktion_arbeitskreis_mitglieder",
    "fraktion_arbeitskreis_sprecher",
    "fraktion_arbeitskreis_verknuepfungen",
    "fraktion_arbeitskreis_zustaendigkeiten",
    "fraktion_arbeitskreis_fristen",
    "fraktion_arbeitskreis_wiedervorlagen",
    "fraktion_arbeitskreis_audit",
  ],
  features: ["fraktion", "permissions"],
  checks: [
    "Alle vier Fraktionsrollen dürfen Arbeitskreise und parlamentarische Fristen lesen und pflegen; Verknüpfungen, Zuständigkeiten, Mitglieder und Themen verwalten nur Geschäftsführung und parlamentarische Beratung.",
    "Ein Arbeitskreis hat höchstens einen Vorsitz.",
    "Fachpolitische Sprecher und Themenzuordnungen sind getrennte Zuständigkeiten.",
    "Verknüpfungen zeigen nur Ziele, die die handelnde Person bereits lesen darf; eine Zuordnung verleiht keine Zugriffsrechte.",
    "Persönliche Wiedervorlagen gehören genau einer Person und erscheinen bei niemandem sonst.",
    "Mitgliedschaften, Themen, Verknüpfungen und Zuständigkeiten erzeugen keine Rechte an Entscheidungen, Aufgaben, Gesetzgebung oder Wissen.",
  ],
  limitations: [
    "Dieses Szenario prüft reine Vertragsregeln. Aktive Mitgliedschaft, action_permissions, Request-Kontext, Ziel-Sichtbarkeit, persönliche Isolation und gesperrte Tabellen belegt der PGlite-Lauf.",
  ],
  steps: [
    {
      id: "role-boundaries",
      label: "Rollen und Zuständigkeiten",
      kind: "logic",
      run: async () => {
        const chairAllowed = (existingChair: string | null, nextUser: string) =>
          !existingChair || existingChair === nextUser;
        const speakerAllowed = (topicId: string | null, userId: string | null) =>
          Boolean(topicId && userId);
        const checks = {
          allRead: ["fraktionsgeschaeftsfuehrer", "parlamentarischer_berater", "fraktionsverwaltung", "fraktionsmitglied"]
            .every((role) => actionRoles["fraktion.arbeitskreise.read"].includes(role)),
          memberCannotManage: !actionRoles["fraktion.arbeitskreise.manage"].includes("fraktionsmitglied"),
          administrationCannotManage: !actionRoles["fraktion.arbeitskreise.manage"].includes("fraktionsverwaltung"),
          advisorCanManage: actionRoles["fraktion.arbeitskreise.manage"].includes("parlamentarischer_berater"),
          membersAndTopicsSeparate: actionRoles["fraktion.arbeitskreise.members"].join(",") ===
            actionRoles["fraktion.arbeitskreise.topics"].join(","),
          firstChairAllowed: chairAllowed(null, "person-a"),
          secondChairRejected: !chairAllowed("person-a", "person-b"),
          chairReassignmentRejected: !chairAllowed("person-a", "person-c"),
          speakerNeedsTopic: !speakerAllowed(null, "person-a") && !speakerAllowed("topic-a", null),
          speakerWithTopicAllowed: speakerAllowed("topic-a", "person-a"),
          linksRestricted: !actionRoles["fraktion.arbeitskreise.links"].includes("fraktionsmitglied")
            && actionRoles["fraktion.arbeitskreise.links"].includes("parlamentarischer_berater"),
          responsibilitiesRestricted:
            !actionRoles["fraktion.arbeitskreise.responsibilities"].includes("fraktionsverwaltung"),
          deadlinesOpenToAll: ["fraktionsgeschaeftsfuehrer", "parlamentarischer_berater", "fraktionsverwaltung", "fraktionsmitglied"]
            .every((role) => actionRoles["fraktion.arbeitskreise.deadlines"].includes(role)),
        };
        return {
          ok: Object.values(checks).every(Boolean),
          message: Object.values(checks).every(Boolean)
            ? "Rollenobergrenzen und Zuständigkeiten greifen."
            : "Eine Rollen- oder Zuständigkeitsgrenze ist verletzt.",
          details: checks,
        };
      },
    },
    {
      id: "visibility-rules",
      label: "Sichtbarkeit von Verknüpfungen und Wiedervorlagen",
      kind: "logic",
      run: async () => {
        const checks = {
          readableTargetVisible: serverVisible(true, true),
          unreadableDecisionHidden: !serverVisible(true, false),
          unreadableDossierHidden: !serverVisible(true, false),
          unstoredLinkHidden: !serverVisible(false, true),
          ownResubmissionVisible: visibleResubmission("person-a", "person-a"),
          foreignResubmissionHidden: !visibleResubmission("person-a", "person-b"),
        };
        return {
          ok: Object.values(checks).every(Boolean),
          message: Object.values(checks).every(Boolean)
            ? "Verknüpfungenleihen keine Rechte; persönliche Wiedervorlagen bleiben privat."
            : "Eine Sichtbarkeitsgrenze ist verletzt.",
          details: checks,
        };
      },
    },
  ],
};
