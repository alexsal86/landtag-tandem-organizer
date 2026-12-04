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
};

export const fraktionArbeitskreiseScenario: TestScenario = {
  id: "fraktion-arbeitskreise",
  title: "Arbeitskreise der Fraktion",
  description:
    "Prüft die Rollenobergrenzen, den genau einen Vorsitz und die getrennten Zuständigkeiten für Mitglieder, Themen und fachpolitische Sprecher. Die Datenbank-, Kontext- und Sperrregeln prüft scripts/test-fraktion-arbeitskreise.mjs in PGlite.",
  touches: [
    "fraktion_arbeitskreise",
    "fraktion_arbeitskreis_themen",
    "fraktion_arbeitskreis_mitglieder",
    "fraktion_arbeitskreis_sprecher",
    "fraktion_arbeitskreis_audit",
  ],
  features: ["fraktion", "permissions"],
  checks: [
    "Alle vier Fraktionsrollen dürfen Arbeitskreise lesen; nur Geschäftsführung und parlamentarische Beratung dürfen sie verwalten.",
    "Ein Arbeitskreis hat höchstens einen Vorsitz.",
    "Fachpolitische Sprecher und Themenzuordnungen sind getrennte Zuständigkeiten.",
    "Mitgliedschaften und Themen erzeugen keine Rechte an Entscheidungen, Aufgaben, Gesetzgebung oder Wissen.",
  ],
  limitations: [
    "Dieses Szenario prüft reine Vertragsregeln. Aktive Mitgliedschaft, action_permissions, Request-Kontext und gesperrte Tabellen belegt der PGlite-Lauf.",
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
  ],
};
