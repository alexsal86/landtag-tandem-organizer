import type { TestScenario } from "../types";

const ARTEN = [
  "normkommentar",
  "bewertung",
  "position",
  "empfehlung",
  "argumentation",
  "veroeffentlichung",
] as const;

type Art = (typeof ARTEN)[number];

/** Nur diese Arten werden an Büros freigegeben. */
function freigabefaehig(art: Art): boolean {
  return art === "argumentation" || art === "veroeffentlichung";
}

/** Freigabe braucht eine fachliche Freigabe genau dieser Fassung. */
function freigabeErlaubt(
  art: Art,
  fassung: number,
  geprueft: Array<{ version: number; ergebnis: string }>,
): boolean {
  return freigabefaehig(art)
    && geprueft.some((pruefung) => pruefung.version === fassung && pruefung.ergebnis === "freigegeben");
}

/** Ein Normkommentar braucht Rechtsvorschrift und Norm. */
function normKommentarVollstaendig(actId: string | null, provisionId: string | null): boolean {
  return Boolean(actId && provisionId);
}

/** Autor und prüfende Person sind getrennt. */
function pruefungErlaubt(authorId: string, reviewerId: string): boolean {
  return Boolean(authorId) && authorId !== reviewerId;
}

/** Nur eine aktive Freigabe erlaubt die Übernahme. */
function uebernahmeErlaubt(
  freigabe: { widerrufen: boolean; version: number },
  neuesteFassung: number,
): boolean {
  return !freigabe.widerrufen && freigabe.version === neuesteFassung;
}

/** Die Herkunft bleibt an Fraktion, Vermerk, Fassung und Autor gebunden. */
function herkunftVollstaendig(herkunft: Record<string, unknown>): boolean {
  return ["fraktion_name", "fachvermerk_titel", "version", "autor_id", "freigabe_id", "quellen"]
    .every((key) => key in herkunft);
}

export const fraktionFachvermerkeScenario: TestScenario = {
  id: "fraktion-fachvermerke",
  title: "Strukturierte Fachvermerke der Fraktion",
  description:
    "Prüft die sechs Arten, die Fassungs- und Prüfungsbindung, die Trennung von Autor und prüfender Person, die ausdrückliche Empfängerfreigabe und die Herkunftssicherung bei der Übernahme in Brief, Rede und redaktionellen Inhalt. Die Datenbank-, Sichtbarkeits- und Sperrregeln prüft scripts/test-fraktion-fachvermerke.mjs in PGlite.",
  touches: [
    "fraktion_fachvermerke",
    "fraktion_fachvermerk_versionen",
    "fraktion_fachvermerk_quellen",
    "fraktion_fachvermerk_pruefungen",
    "fraktion_fachvermerk_freigaben",
    "fraktion_fachvermerk_uebernahmen",
  ],
  features: ["fraktion", "permissions"],
  checks: [
    "Ein Fachvermerk hat genau eine der sechs Arten; ein Normkommentar braucht Rechtsvorschrift und Norm.",
    "Jede Änderung erzeugt eine unveränderliche Fassung; eine neue Fassung setzt die Freigabe zurück.",
    "Wer eine Fassung erstellt hat, kann sie nicht selbst fachlich freigeben.",
    "Nur Argumentationsbausteine und freigegebene Veröffentlichungen werden an verknüpfte Büros freigegeben; der Widerruf ist endgültig.",
    "Eine Übernahme ist nur aus einer aktiven Freigabe der neuesten Fassung möglich und speichert Fraktion, Vermerk, Fassung, Autor und Quellen als Herkunft.",
    "Fachvermerke führen keinen zweiten Wissensbestand: Quellen verweisen auf Normen, Dossiers, Wissen, Entscheidungen und Aufgaben.",
  ],
  limitations: [
    "Dieses Szenario prüft reine Vertragsregeln. Aktive Mitgliedschaft, action_permissions, Fassungsbindung, Freigabewiderruf, Herkunftssnapshot und gesperrte Tabellen belegt der PGlite-Lauf.",
  ],
  steps: [
    {
      id: "art-und-pruefung",
      label: "Arten, Fassungsbindung und Prüfungstrennung",
      kind: "logic",
      run: async () => {
        const checks = {
          sixKinds: ARTEN.length === 6,
          normCommentNeedsProvision: !normKommentarVollstaendig("act-1", null)
            && !normKommentarVollstaendig(null, "norm-1")
            && normKommentarVollstaendig("act-1", "norm-1"),
          onlyTwoReleasable: ARTEN.filter(freigabefaehig).join(",") === "argumentation,veroeffentlichung",
          reviewOfOtherVersionDoesNotRelease:
            !freigabeErlaubt("argumentation", 2, [{ version: 1, ergebnis: "freigegeben" }]),
          releaseAfterReview: freigabeErlaubt("argumentation", 2, [
            { version: 1, ergebnis: "freigegeben" },
            { version: 2, ergebnis: "freigegeben" },
          ]),
          unchangedKindNotReleasable:
            !freigabeErlaubt("position", 1, [{ version: 1, ergebnis: "freigegeben" }]),
          selfReviewRejected: !pruefungErlaubt("person-a", "person-a"),
          otherReviewAllowed: pruefungErlaubt("person-a", "person-b"),
        };
        return {
          ok: Object.values(checks).every(Boolean),
          message: Object.values(checks).every(Boolean)
            ? "Arten, Fassungsbindung und Prüfungstrennung greifen."
            : "Eine Regel zu Arten, Fassungen oder Prüfung ist verletzt.",
          details: checks,
        };
      },
    },
    {
      id: "freigabe-und-herkunft",
      label: "Empfängerfreigabe und Herkunft",
      kind: "logic",
      run: async () => {
        const checks = {
          activeReleaseAllowsAdoption:
            uebernahmeErlaubt({ widerrufen: false, version: 1 }, 1),
          revokedReleaseBlocksAdoption:
            !uebernahmeErlaubt({ widerrufen: true, version: 1 }, 1),
          olderReleaseBlocksAdoption:
            !uebernahmeErlaubt({ widerrufen: false, version: 1 }, 2),
          provenanceComplete: herkunftVollstaendig({
            fraktion_name: "Fraktion",
            fachvermerk_titel: "Baustein",
            version: 1,
            autor_id: "person-a",
            freigabe_id: "release-1",
            quellen: [],
          }),
          provenanceNeedsVersion: !herkunftVollstaendig({
            fraktion_name: "Fraktion",
            fachvermerk_titel: "Baustein",
            autor_id: "person-a",
            freigabe_id: "release-1",
            quellen: [],
          }),
        };
        return {
          ok: Object.values(checks).every(Boolean),
          message: Object.values(checks).every(Boolean)
            ? "Freigabe und Herkunftssicherung greifen."
            : "Eine Freigabe- oder Herkunftsregel ist verletzt.",
          details: checks,
        };
      },
    },
  ],
};
