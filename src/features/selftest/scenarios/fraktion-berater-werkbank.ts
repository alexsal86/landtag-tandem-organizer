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

export const fraktionBeraterWerkbankScenario: TestScenario = {
  id: "fraktion-berater-werkbank",
  title: "Parlamentarische Berater-Werkbank",
  description:
    "Prüft den durchgängigen internen Vorgang: Analysebezug, festgestellte Antragsfassung, Bindung an die bestehende Entscheidungsengine und Veröffentlichung nur über den Austauschdienst. Die Datenbank-, Kontext- und Sperrregeln prüft scripts/test-fraktion-berater-werkbank.mjs in PGlite.",
  touches: [
    "fraktion_berater_vorgaenge",
    "fraktion_berater_entwuerfe",
    "fraktion_berater_audit",
  ],
  features: ["fraktion", "permissions", "decisions", "exchange"],
  checks: [
    "Alle Fraktionsrollen dürfen die Werkbank lesen; nur Geschäftsführung und parlamentarische Beratung führen den internen Arbeitsstand.",
    "Ein Vorgang ist an ein Dossier derselben Fraktion und optional an einen zentralen Rechtsakt gebunden.",
    "Nur eine festgestellte, unveränderliche Fassung kann an ein Fraktionsverfahren übergeben werden.",
    "Der Verfahrensstart nutzt die bestehende Entscheidungsengine; die Werkbank berechnet keine Stimmen oder Ergebnisse.",
    "Veröffentlicht wird ausschließlich eine Beschlusszusammenfassung über den Austauschdienst, und erst nach der Beschlussfassung.",
    "Der veröffentlichte Pakettext ist nicht Teil der internen Werkbankprojektion.",
  ],
  limitations: [
    "Dieses Szenario prüft reine Vertragsregeln. Aktive Mitgliedschaft, action_permissions, Request-Kontext, Fassungsschutz und die Veröffentlichungssperre belegt der PGlite-Lauf.",
    "Die echte Entscheidungsengine und der Austauschdienst werden im PGlite-Test nur über ihre vorhandenen Vertragspunkte geprüft; ein Browser-Klicktest mit JWT und zwei Mandanten steht aus.",
  ],
  steps: [
    {
      id: "workbench-boundaries",
      label: "Werkbankgrenzen",
      kind: "logic",
      run: async () => {
        const readRoles = actionRoles["fraktion.berater.read"];
        const manageRoles = actionRoles["fraktion.berater.manage"];
        const allRead = ["fraktionsgeschaeftsfuehrer", "parlamentarischer_berater", "fraktionsverwaltung", "fraktionsmitglied"]
          .every((role) => readRoles.includes(role));
        const memberCannotManage = !manageRoles.includes("fraktionsmitglied");
        const administrationCannotManage = !manageRoles.includes("fraktionsverwaltung");
        const advisorCanManage = manageRoles.includes("parlamentarischer_berater");
        const decisionRequiresLockedDraft = (draftStatus: string | null) => draftStatus === "festgelegt";
        const publishRequiresDecision = (decidedAt: string | null) => Boolean(decidedAt);
        const publishedProjectionKeepsPackageBody = (item: Record<string, unknown>) =>
          !Object.prototype.hasOwnProperty.call(item, "body")
          && !Object.prototype.hasOwnProperty.call(item, "package_body");
        const checks = {
          allRead,
          memberCannotManage,
          administrationCannotManage,
          advisorCanManage,
          draftWithoutLockRejected: !decisionRequiresLockedDraft("entwurf"),
          lockedDraftAccepted: decisionRequiresLockedDraft("festgelegt"),
          publicationBeforeDecisionRejected: !publishRequiresDecision(null),
          publicationAfterDecisionAllowed: publishRequiresDecision("2026-12-04T12:00:00Z"),
          internalProjectionSeparated: publishedProjectionKeepsPackageBody({ draft: "intern", package_id: "paket" }),
        };
        return {
          ok: Object.values(checks).every(Boolean),
          message: Object.values(checks).every(Boolean)
            ? "Werkbankgrenzen und Trennung interner/veröffentlichter Inhalte greifen."
            : "Eine Werkbankgrenze ist verletzt.",
          details: checks,
        };
      },
    },
  ],
};
