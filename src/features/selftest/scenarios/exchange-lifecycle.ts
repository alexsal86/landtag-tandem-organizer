import {
  exchangeDirectionAllowed, exchangeMetadataKeysValid, exchangePackageValid,
  exchangeTextValid, exchangeTypesFor,
} from "@/features/exchange/contract";
import type { TestScenario } from "../types";

export const exchangeLifecycleScenario: TestScenario = {
  id: "exchange-lifecycle",
  title: "Kontrollierter Fraktion-Büro-Austausch",
  description:
    "Prüft Richtung, Paketarten, Feldgrenzen und die Metadaten-Sperrliste des Austauschdienstes. Die Datenbank-, RLS-, Realtime- und Outbox-Regeln prüft scripts/test-fraktion-exchange.mjs in PGlite.",
  touches: [],
  features: ["exchange"],
  checks: [
    "Nur Fraktion→Büro und Büro→Fraktion sind zulässig; Büro→Büro wird abgewiesen.",
    "Fraktionsmitteilungen und Beschlusszusammenfassungen gehen nur von der Fraktion aus; Bürorückmeldungen nur vom Büro.",
    "Titel und Text sind begrenzt und dürfen keine Steuerzeichen außer Zeilenumbruch und Tabulator enthalten.",
    "Metadaten akzeptieren nur die kurze Fachliste, keine Kontaktdaten, Anhänge oder internen Büroobjekte.",
  ],
  limitations: [
    "Dieses Szenario prüft reine Vertragsregeln. Veröffentlichung, Fassungen, Widerruf, Audit, RLS und Outbox belegt nur der PGlite-Lauf.",
  ],
  steps: [
    {
      id: "direction-and-types", label: "Richtung und Paketarten", kind: "logic",
      run: async () => {
        const checks = {
          factionToOffice: exchangeDirectionAllowed("fraktion", "buero"),
          officeToFaction: exchangeDirectionAllowed("buero", "fraktion"),
          noOfficeToOffice: !exchangeDirectionAllowed("buero", "buero"),
          noFactionToFaction: !exchangeDirectionAllowed("fraktion", "fraktion"),
          factionTypes: exchangeTypesFor("fraktion").join(",") === "mitteilung,beschlusszusammenfassung",
          officeTypes: exchangeTypesFor("buero").join(",") === "rueckmeldung",
        };
        return {
          ok: Object.values(checks).every(Boolean),
          message: Object.values(checks).every(Boolean)
            ? "Richtung und Paketarten entsprechen der Freigabe."
            : "Richtung oder Paketart ist falsch.",
          details: checks,
        };
      },
    },
    {
      id: "fields", label: "Titel, Text und Metadaten", kind: "logic",
      run: async () => {
        const valid = exchangePackageValid({
          source: "fraktion", recipient: "buero", packageType: "mitteilung",
          title: "Haushaltslinie", body: "Freigegebene Mitteilung.", metadata: { decision_id: "d-1" },
        });
        const checks = {
          validPackage: valid,
          emptyTitle: !exchangeTextValid("   ", 200),
          longTitle: !exchangeTextValid("x".repeat(201), 200),
          longBody: !exchangeTextValid("x".repeat(20_001), 20_000),
          newlineAllowed: exchangeTextValid("Zeile 1\nZeile 2", 200),
          controlRejected: !exchangeTextValid("Titel\u0007", 200),
          contactRejected: !exchangeMetadataKeysValid({ contact_email: "privat@example.org" }),
          attachmentRejected: !exchangeMetadataKeysValid({ file_path: "anlage.pdf" }),
          allowedMetadata: exchangeMetadataKeysValid({ decision_id: "d-1", deadline: "2026-12-10" }),
          nestedMetadataRejected: !exchangeMetadataKeysValid({ decision_id: { contact: "x" } }),
        };
        return {
          ok: Object.values(checks).every(Boolean),
          message: Object.values(checks).every(Boolean)
            ? "Feldgrenzen und die Sperrliste greifen."
            : "Feldgrenze oder Sperrliste greift nicht.",
          details: checks,
        };
      },
    },
  ],
};
