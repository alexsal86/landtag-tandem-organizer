import type { TestScenario } from "../types";

const actionRoles: Record<string, string[]> = {
  "fraktion.berater.read": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsverwaltung",
    "fraktionsmitglied",
  ],
  "fraktion.berater.manage": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
  ],
};

type Verfahrensart = "fachliche_freigabe" | "mitzeichnung" | "beschluss";
type Entscheidung = "offen" | "angenommen" | "abgelehnt" | "unentschieden";

const ebeneFor = (art: Verfahrensart) => (art === "fachliche_freigabe" ? "administrativ" : "politisch");
const startRequiresFixedLatestDraft = (draftStatus: string | null) => draftStatus === "festgelegt";
const politicalDecisionRequiresApproval = (art: Verfahrensart, approvedForDraft: boolean) =>
  art !== "beschluss" || approvedForDraft;
const roundBindsDraft = (
  round: { entwurf_id: string; entwurf_hash: string },
  draft: { id: string; content_hash: string },
) => round.entwurf_id === draft.id && round.entwurf_hash === draft.content_hash;
const workLocked = (state: { openRound: boolean; published: boolean; politicalAccepted: boolean }) =>
  state.openRound || state.published || state.politicalAccepted;
const revisionAllowed = (outcome: Entscheidung | null) =>
  outcome === "abgelehnt" || outcome === "unentschieden";
const publicationRequiresPolitical = (ebene: "administrativ" | "politisch") => ebene === "politisch";
const publicationUsesStoredOutcome = (stored: string, clientSupplied: string) => stored === clientSupplied;
const publicationNeedsConfirmedText = (body: string, confirmed: boolean) =>
  confirmed && body.trim().length > 0;
const normalizedRecipients = (ids: string[], self: string) =>
  [...new Set(ids)].filter((id) => id !== self);

// Abgeordnete nehmen über die Zuordnung ihres Büros an Fraktionsverfahren teil
// (Migration 20261204010200). Die Ableitung ist die einzige Quelle der Rolle.
const decisionActions: Record<string, readonly string[]> = {
  "fraktion.decisions.read": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsverwaltung",
    "fraktionsmitglied",
    "abgeordneter",
  ],
  "fraktion.decisions.vote": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsverwaltung",
    "fraktionsmitglied",
    "abgeordneter",
  ],
  "fraktion.workspace.read": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsverwaltung",
    "fraktionsmitglied",
  ],
  "fraktion.berater.read": [
    "fraktionsgeschaeftsfuehrer",
    "parlamentarischer_berater",
    "fraktionsverwaltung",
    "fraktionsmitglied",
  ],
};
const linkActive = (link: {
  fraktionActive: boolean;
  bueroActive: boolean;
  started: boolean;
  ended: boolean;
}) => link.fraktionActive && link.bueroActive && link.started && !link.ended;
const derivedMembership = (
  link: { fraktionActive: boolean; bueroActive: boolean; started: boolean; ended: boolean },
  officeRole: string | null,
) => (linkActive(link) && officeRole === "abgeordneter" ? "abgeordneter" : null);
const voteRequiresMembership = (role: string | null) =>
  role === "fraktionsmitglied" || role === "abgeordneter";
const manualAssignmentRefused = (role: string) => role === "abgeordneter";

export const fraktionBeraterWerkbankScenario: TestScenario = {
  id: "fraktion-berater-werkbank",
  title: "Parlamentarische Berater-Werkbank",
  description:
    "Prüft das parlamentarische Vorgangsmanagement: mehrere Runden innerhalb eines Vorgangs, Bindung jeder Entscheidung an ihre festgestellte Fassung, administrative Freigaben gegenüber politischen Beschlüssen, Überarbeitung nach Ablehnung sowie die Veröffentlichung des festgestellten Ergebnisses an mehrere Empfänger über den Austauschdienst. Die Datenbank-, Kontext- und Sperrregeln prüft scripts/test-fraktion-berater-werkbank.mjs in PGlite.",
  touches: [
    "fraktion_berater_vorgaenge",
    "fraktion_berater_entwuerfe",
    "fraktion_berater_runden",
    "fraktion_berater_veroeffentlichungen",
    "fraktion_berater_audit",
  ],
  features: ["fraktion", "permissions", "decisions", "exchange"],
  checks: [
    "Alle Fraktionsrollen dürfen die Werkbank lesen; nur Geschäftsführung und parlamentarische Beratung führen den internen Arbeitsstand und die Runden.",
    "Ein Vorgang ist an ein Dossier derselben Fraktion und optional an einen zentralen Rechtsakt gebunden.",
    "Nur eine festgestellte, unveränderliche Fassung eröffnet eine Runde; jede Runde bleibt dauerhaft an Fassung, Version und Inhalt gebunden.",
    "Mehrere Runden sind nacheinander möglich; eine laufende Runde sperrt den Arbeitsstand, eine abgelehnte Runde eröffnet die Überarbeitung.",
    "Fachliche Freigaben sind administrativ; Mitzeichnung und Beschluss sind politisch. Ein politischer Beschluss setzt eine angenommene fachliche Freigabe derselben Fassung voraus.",
    "Die bestehende Entscheidungsengine bleibt allein maßgeblich; die Werkbank übernimmt deren festgestelltes Ergebnis in die Runde.",
    "Veröffentlicht wird nur das festgestellte Ergebnis der letzten politischen Runde, an ausdrücklich ausgewählte Empfänger, mit ausdrücklich bestätigtem Text.",
    "Interne Entwürfe werden nie automatisch zum Veröffentlichungstext; die Werkbankprojektion enthält keinen Pakettext.",
  ],
  limitations: [
    "Dieses Szenario prüft reine Vertragsregeln. Aktive Mitgliedschaft, action_permissions, Request-Kontext, Fassungsschutz, Rundenbindung und die Veröffentlichungssperren belegt der PGlite-Lauf.",
    "Die echte Entscheidungsengine und der Austauschdienst werden im PGlite-Test nur über ihre vorhandenen Vertragspunkte geprüft; ein Browser-Klicktest mit JWT und zwei Mandanten steht aus.",
  ],
  steps: [
    {
      id: "workbench-boundaries",
      label: "Werkbank- und Rundengrenzen",
      kind: "logic",
      run: async () => {
        const readRoles = actionRoles["fraktion.berater.read"];
        const manageRoles = actionRoles["fraktion.berater.manage"];
        const draftV3 = { id: "draft-3", content_hash: "hash-c" };
        const roundTwo = { entwurf_id: "draft-3", entwurf_hash: "hash-c" };
        const otherRound = { entwurf_id: "draft-2", entwurf_hash: "hash-b" };
        const successfulRecipients = normalizedRecipients(["office-a", "office-b", "office-a"], "faction");

        const checks = {
          allRead: ["fraktionsgeschaeftsfuehrer", "parlamentarischer_berater", "fraktionsverwaltung", "fraktionsmitglied"]
            .every((role) => readRoles.includes(role)),
          memberCannotManage: !manageRoles.includes("fraktionsmitglied"),
          administrationCannotManage: !manageRoles.includes("fraktionsverwaltung"),
          advisorCanManage: manageRoles.includes("parlamentarischer_berater"),
          draftWithoutLockRejected: !startRequiresFixedLatestDraft("entwurf"),
          fixedDraftAccepted: startRequiresFixedLatestDraft("festgelegt"),
          politicalDecisionWithoutApprovalRejected: !politicalDecisionRequiresApproval("beschluss", false),
          politicalDecisionWithApprovalAccepted: politicalDecisionRequiresApproval("beschluss", true),
          cosignNeedsNoPriorApproval: politicalDecisionRequiresApproval("mitzeichnung", false),
          administrativeReleaseIsNotPolitical: ebeneFor("fachliche_freigabe") === "administrativ"
            && ebeneFor("mitzeichnung") === "politisch"
            && ebeneFor("beschluss") === "politisch",
          roundBindsItsOwnDraft: roundBindsDraft(roundTwo, draftV3) && !roundBindsDraft(otherRound, draftV3),
          openRoundLocksWork: workLocked({ openRound: true, published: false, politicalAccepted: false }),
          rejectedRoundAllowsRevision: revisionAllowed("abgelehnt") && revisionAllowed("unentschieden"),
          acceptedRoundClosesWithoutPublication: workLocked({ openRound: false, published: false, politicalAccepted: true }),
          publicationRequiresPoliticalRound: publicationRequiresPolitical("politisch")
            && !publicationRequiresPolitical("administrativ"),
          publicationOutcomeComesFromEngine: publicationUsesStoredOutcome("Angenommen · 10 Ja · 2 Nein", "Angenommen · 10 Ja · 2 Nein")
            && !publicationUsesStoredOutcome("Angenommen", "Abgelehnt"),
          publicationNeedsConfirmedText: publicationNeedsConfirmedText("Freigegebener Text", true)
            && !publicationNeedsConfirmedText("", true)
            && !publicationNeedsConfirmedText("Freigegebener Text", false),
          recipientsAreExplicitAndUnique: successfulRecipients.length === 2,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Rundenbindung, administrative/politische Trennung, Überarbeitung und Mehrfachempfänger greifen."
            : "Eine Vorgangsmanagement-Regel ist verletzt.",
          details: checks,
        };
      },
    },
    {
      id: "deputy-participation",
      label: "Abgeordnete aus der Büro-Zuordnung",
      kind: "logic",
      run: async () => {
        const active = { fraktionActive: true, bueroActive: true, started: true, ended: false };
        const ended = { ...active, ended: true };
        const inactiveOffice = { ...active, bueroActive: false };
        const checks = {
          deputyMayRead: decisionActions["fraktion.decisions.read"].includes("abgeordneter"),
          deputyMayVote: decisionActions["fraktion.decisions.vote"].includes("abgeordneter"),
          deputyCannotOpenWorkspace: !decisionActions["fraktion.workspace.read"].includes("abgeordneter"),
          deputyCannotOpenWorkbench: !decisionActions["fraktion.berater.read"].includes("abgeordneter"),
          membershipFollowsActiveLink: derivedMembership(active, "abgeordneter") === "abgeordneter",
          membershipEndsWithLink: derivedMembership(ended, "abgeordneter") === null,
          membershipEndsWithOffice: derivedMembership(inactiveOffice, "abgeordneter") === null,
          officeRoleRequired: derivedMembership(active, "bueroleitung") === null,
          voteOpenToMemberAndDeputy: voteRequiresMembership("fraktionsmitglied")
            && voteRequiresMembership("abgeordneter") && !voteRequiresMembership("fraktionsverwaltung"),
          manualAssignmentRefused: manualAssignmentRefused("abgeordneter")
            && !manualAssignmentRefused("fraktionsmitglied"),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Abgeordnete lesen und stimmen ab, solange ihr Büro der Fraktion zugeordnet ist; die Mitgliedschaft endet mit der Zuordnung."
            : "Eine Regel der abgeleiteten Abgeordneten-Teilnahme ist verletzt.",
          details: checks,
        };
      },
    },
  ],
};
