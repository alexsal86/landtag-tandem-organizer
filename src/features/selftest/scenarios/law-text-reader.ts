import { supabase } from "@/integrations/supabase/client";
import {
  buildLawTextTree,
  defaultLawTextProvision,
  defaultLawTextVersion,
  isLawTextVersionAvailable,
  isLawTextVersionCurrent,
  lawTextParagraphAnchor,
  lawTextPath,
  lawTextVersionAtDate,
  legalCompletenessLabel,
  legalVersionKindLabel,
  legalVerificationLabel,
  normalizeLawTextDate,
  promulgatedFutureVersions,
  readLawTextComparisonVersionId,
  readLawTextUrl,
  searchLawTextProvisions,
  withLawTextComparison,
} from "@/features/knowledge/laws/reader";
import {
  lawTextHighlightRanges,
  lawTextParagraphMatches,
  type LawTextHighlightLike,
} from "@/features/knowledge/laws/lawTextHighlights";
import {
  lawTextKeyboardShortcut,
  lawTextNavigationProvisions,
  lawTextProvisionPosition,
  neighborLawTextProvision,
} from "@/features/knowledge/laws/lawTextNavigation";
import {
  clampLawReadingFontSize,
  clampLawReadingLineHeight,
  lawReadingTextWidthCh,
  lawReadingTextWidthLabel,
  lawReadingTextWidthOptions,
  normalizeLawReadingSettings,
  normalizeLawReadingTextWidth,
} from "@/features/knowledge/laws/readingMode";
import {
  LAW_COMPLETENESS_VALUES,
  LAW_VERIFICATION_VALUES,
  lawCompletenessLabel as sharedCompletenessLabel,
  lawCompletenessOptions,
  lawVerificationLabel as sharedVerificationLabel,
  lawVerificationOptions,
  lawVersionCitationLabel,
  lawVersionKindLabel as sharedVersionKindLabel,
  lawVersionStatusLabel as sharedVersionStatusLabel,
} from "@/features/knowledge/lawLabels";
import {
  buildLawSelectionExcerpt,
  lawSelectionActionsAvailable,
  lawSelectionReference,
} from "@/features/knowledge/laws/selection";
import {
  compareLawTextDocuments,
  diffLawText,
} from "@/features/knowledge/laws/compare";
import {
  groupLawProvisionKnowledge,
  lawProvisionPickerOptionExists,
  lawProvisionPickerOptions,
  lawProvisionPickerSelectionLabel,
  lawProvisionPickerSuggestion,
  lawProvisionPickerVersion,
} from "@/features/knowledge/laws/provisionPicker";
import { knowledgeLawLinkLabel } from "@/features/knowledge/laws/logic";
import {
  legalNormQueryLabel,
  legalSearchHistoryKey,
  legalSearchSuggestionPath,
  parseLegalNormHits,
  parseLegalNormQuery,
  parseLegalSearchHistory,
  parseLegalSearchSuggestions,
  stepLegalSearchIndex,
} from "@/features/knowledge/laws/search";
import {
  lawFullTextActLabel,
  lawFullTextHitPath,
  lawFullTextHitTitle,
  lawFullTextQuestionTitle,
  lawFullTextSnippetPlainText,
  normalizeLawFullTextQuery,
  parseLawFullTextSearchResponse,
  splitLawFullTextSnippet,
} from "@/features/knowledge/laws/fullTextSearch";
import {
  lawProvisionActionContext,
  lawProvisionKnowledgeCountLabel,
} from "@/features/knowledge/laws/provisionActions";
import {
  appendLawNoteMention,
  lawAnnotationParagraphAnchor,
  lawNoteHistoryEventLabel,
  lawNoteMentionIds,
  lawNoteMentionToken,
  lawParagraphAnchorId,
  lawParagraphAnchorIds,
  lawParagraphLabel,
  lawParagraphLegacyAnchorId,
  lawQuoteCopyText,
  lawVersionBadgeLabel,
  plainLawNoteBody,
  sortLawProvisionTasks,
  validateLawHighlightInput,
} from "@/features/knowledge/laws/annotations";
import { lawTaskCreationOutcome } from "@/features/knowledge/laws/taskOutcome";
import type {
  LegalAct,
  LegalActVersion,
  LegalActVersionDocument,
  LegalActVersionSummary,
  LegalProvisionVersion,
} from "@/features/knowledge/laws/types";
import type { TestScenario } from "../types";

type RpcCall = (
  fn: string,
  args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;

const syntheticProvision = (
  overrides: Partial<LegalProvisionVersion>,
): LegalProvisionVersion =>
  ({
    id: "pv-1",
    act_id: "act-1",
    act_version_id: "version-1",
    provision_id: "prov-1",
    parent_provision_id: null,
    label: "§ 1",
    heading: "Anwendungsbereich",
    text_content: "Synthetischer Wortlaut zum Schulrecht.",
    text_format: "plain",
    paragraphs: [{ label: "(1)", text: "Synthetischer Absatz." }],
    sort_order: 0,
    status: "in_force",
    change_type: "original",
    completeness: "complete",
    valid_from: "2026-01-01",
    valid_to: null,
    canonical_key: "de-bw/synthetic/paragraph-1",
    provision_type: "paragraph",
    ...overrides,
  }) as unknown as LegalProvisionVersion;

/**
 * Der Reader-Selbsttest prüft reine Auswahl-, Such- und URL-Regeln sowie die
 * reale Read-RPC an einer bereits veröffentlichten Fassung. Er legt keine
 * globalen Rechtsdaten an und verändert den Bestand nicht.
 */
export const lawTextReaderScenario: TestScenario = {
  id: "law-text-reader",
  title: "Digitaler Gesetzestext",
  description:
    "Prüft den Reader für veröffentlichte Gesetzesfassungen: teilbare URL-Zustände für Gesetz, Fassung und Norm, hierarchisches Inhaltsverzeichnis, Standardsuche im geladenen Wortlaut, Gültigkeits- und Statusanzeige, Auswahl über Stichtag, bereits verkündete zukünftige Fassungen, eindeutige Behandlung fehlender historischer Fassungen sowie die Trennung zwischen digitaler Lesefassung und amtlicher Verkündung. Der Änderungsvergleich wird als reine Logik gegen Normidentität, Unicode, Absatznummern, Formatänderungen und unvollständige Daten geprüft. Zusätzlich prüft der Lauf die hierarchische Normauswahl über die dauerhafte provision_id, die optionale Fassungswahl, eindeutige Freitextvorschläge nur zur Bestätigung, die Trennung des sichtbaren Fachwissens nach ausgewählter Fassung, anderen Fassungen und ohne Fassungsbezug sowie den vorausgefüllten Aktionskontext an der Norm. Dabei wird geprüft, dass nur eine abgeschlossene historische Fassung einen Rechtsstand vorausfüllt und dass Zähler sichtbare und offene Wissenseinträge knapp und ohne Abfrage pro Norm ausweisen. Die Read-RPC wird an einer vorhandenen veröffentlichten Fassung aufgerufen; fehlt eine solche, wird der Schritt ausdrücklich als nicht ausgeführt ausgewiesen. Absatz-Anker bleiben auch bei wiederholten Labels eindeutig, unsichere Zeichen werden verlustfrei kodiert, und alte Anker bleiben als Kompatibilitätsziel erhalten.",
  touches: [
    "legal_acts",
    "legal_act_versions",
    "legal_provisions",
    "legal_provision_versions",
    "legal_search_history",
    "legal_search_daily_stats",
    "legal_search_synonyms",
    "law_text_highlights",
    "law_private_notes",
    "law_provision_note_events",
    "law_provision_note_mentions",
    "law_task_links",
  ],
  features: ["knowledge", "legislation", "permissions"],
  checks: [
    "Teilbare Reader-Links enthalten Reiter, Fassungs-ID und optional den kanonischen Normschlüssel",
    "Ungültige Fassungs-IDs und Normschlüssel werden verworfen statt still auf eine falsche Stelle zu verweisen",
    "Absatz-Anker bleiben je geöffneter Norm eindeutig: gleiche Labels werden mit ~2, ~3 fortgeschrieben, unsichere Zeichen verlustfrei kodiert und alte Anker als Kompatibilitätsziel angeboten",
    "Die flache Fassung wird zu einem sortierten hierarchischen Inhaltsverzeichnis; fehlende Eltern bleiben als Wurzel sichtbar",
    "Der Reader startet mit der ersten Norm, die tatsächlich Wortlaut oder Absätze enthält",
    "Die Suche findet Bezeichnung, Überschrift, Wortlaut und Absätze und liefert einen Kontextausschnitt",
    "Die Standardfassung wird aus den veröffentlichten Fassungen anhand des Gültigkeitszeitraums gewählt",
    "Historische, zukünftige und ungeprüfte Fassungen werden sprachlich unterschieden",
    "Der ablenkungsfreie Lesemodus blendet die Seitenspalte aus und begrenzt Schriftgröße, Zeilenabstand und Textbreite auf lesbare Werte",
    "Die klebende Normnavigation wechselt nur zwischen Normen mit Wortlaut derselben Fassung und Fassungswechsel behalten den Normschlüssel in der URL",
    "Gespeicherte persönliche Markierungen erscheinen nur in ihrer Fassung und an der exakten Zeichenposition; mehrdeutige Altmarkierungen werden nicht geraten",
    "Fassungsart, Status, Vollständigkeit und Verifizierung nennen Reader, Verwaltung und Auswahllisten gleich; unbekannte Schlüssel bleiben ausdrücklich unbekannt",
    "Die Read-RPC liefert für eine veröffentlichte Fassung denselben Fassungs-, Norm- und Vollständigkeitsvertrag wie der Reader",
    "Der Reader bietet für Akten ohne zentrale Fassung weiterhin den vorhandenen amtlichen Link",
    "Der Reader kennzeichnet die digitale Lesefassung ausdrücklich als nicht rechtsverbindlich gegenüber der amtlichen Verkündung",
    "Eine Textmarkierung wird mit Paragraph und Absatz verknüpft und als Ausschnitt mit begrenztem Kontext vorher und nachher übernommen",
    "Die Aktionskarte erscheint nach der Markierung direkt neben der Auswahl und bietet Frage und Aufgabe getrennt nach ihren Berechtigungen an",
    "Die Aufgabenaktion hängt nur an tasks.create und bleibt damit unabhängig von knowledge.write verfügbar",
    "Ein Stichtag wählt ausschließlich eine veröffentlichte Fassung, deren Gültigkeitsintervall den Tag enthält; sonst bleibt der Reader leer statt eine Ersatzfassung zu zeigen",
    "Bereits verkündete zukünftige Fassungen werden mit Verkündungs- und Geltungsdatum ausgewiesen",
    "Der Vergleich ordnet Normen ausschließlich über die bestätigte provision_id zu und behandelt gleichlautende Nummern ohne Identitätsnachweis als entfernt und neu",
    "Inhaltliche Änderungen, Einfügungen, Aufhebungen, Umnummerierungen, reine Formatänderungen und unklare Datenlagen werden getrennt ausgewiesen",
    "Textunterschiede werden wortgenau mit Unicode-, Absatznummern- und Sonderzeichenbehandlung hervorgehoben",
    "Bei unvollständigen Fassungen wird das Fehlen einer Norm nicht als Einfügung oder Aufhebung dargestellt",
    "Die Vergleichslogik verändert die übergebenen Originalfassungen nicht",
    "Die Normauswahl verwendet den hierarchischen Normbaum und die dauerhafte provision_id, nie eine Nummer oder ein Label als Identität",
    "Sichtbares Fachwissen wird nach ausgewählter Fassung, anderen Fassungen und ohne Fassungsbezug getrennt, ohne Gruppen zu erfinden",
    "Ein Fassungsbezug wird nur aus einer ausdrücklich gewählten oder der ersten veröffentlichten Fassung angeboten",
    "Wissensaktionen übernehmen Gesetz, dauerhafte Norm und konkrete Fassung in den vorhandenen Dialogen",
    "Nur eine abgeschlossene historische Fassung füllt den Rechtsstand vor; laufende und zukünftige Fassungen bleiben offen",
    "Wissenszähler werden je Norm als sichtbare Einträge und offene Fragen formatiert und gebündelt geladen",
    "Die bestandsweite Volltextsuche liefert Treffer mit Gesetz, Fassung und Normschlüssel für den Direktsprung",
    "Server-Snippets werden an den Markern in normale und hervorgehobene Abschnitte geteilt; unpaarige Marker erscheinen nicht als Rohmarkup",
    "Eine ausdrückliche Normangabe wird lokal in Art, Nummer, Absatz und Gesetz zerlegt und als solche angezeigt",
    "Suchvorschläge und Normtreffer werden nur mit vollständigen Sprungdaten gelesen; unvollständige Einträge entfallen",
    "Ein eindeutiger Normtreffer springt mit der Eingabetaste direkt in die geltende Fassung",
    "Der persönliche Suchverlauf speichert, listet und entfernt eigene Anfragen und führt Schreibvarianten zusammen",
    "Die Tastaturnavigation bleibt im Bereich der vorhandenen Vorschläge und läuft am Rand um",
    "Das Auswahlmenü bietet Zitat kopieren, Markierung speichern, Notiz erstellen und Fundstelle teilen",
    "Markierungen und fassungsgebundene Notizen tragen ihre Fassung; frühere Fassungen werden ausdrücklich gekennzeichnet",
    "Eine Übernahme auf eine andere Fassung geschieht nur auf ausdrücklichen Klick und nur bei weiterhin vorhandenem Wortlaut",
    "Private Notizen sind vom Bürobestand getrennt und nur für die eigene Person abrufbar",
    "Erwähnungen in gemeinsamen Notizen werden als Token gespeichert, auf Namen reduziert angezeigt und nur an aktive Büromitglieder benachrichtigt",
    "Gemeinsame Notizen führen eine append-only Änderungshistorie mit Wortlaut, Person und Zeitpunkt",
    "Normbezogene Aufgaben werden am Gesetzestext nach den normalen Aufgabenrichtlinien gelistet",
    "Persönliche Markierungen sind je Büro, Person, Fassung, Norm, Wortlaut und Absatz eindeutig; derselbe Wortlaut in einem anderen Büro bleibt eine eigene Markierung, und Speichern sowie Übernehmen bleiben im angegebenen Büro",
    "Ein Teilfehler bei der Normverknüpfung oder Benachrichtigung wird als eigener Pfad gemeldet; erneutes Verknüpfen legt keine zweite Aufgabe an",
  ],
  limitations: [
    "Der Selbsttest prüft die Regeln und eine vorhandene veröffentlichte Fassung; er legt keine Rechtsakte oder Fassungen an.",
    "Gibt es im aktuellen Bestand keine veröffentlichte Fassung, wird die Read-RPC nicht ausgeführt und der Lauf bleibt als blockiert statt als bestanden ausgewiesen.",
    "Ein echter Browser-Klicktest, mobile Breakpoints und die Clipboard-API werden nicht geprüft; diese Darstellung ist nur über Komponententests abgedeckt.",
    "Der Selbsttest vergleicht synthetische Dokumente und liest höchstens eine reale Fassung; ein realer Zwei-Fassungs-Vergleich wird nicht gegen den Datenbestand ausgeführt.",
    "Die Volltextsuche wird gegen den vorhandenen Bestand nur mit einem Begriff aus einer sichtbaren Norm aufgerufen. Gibt es keinen veröffentlichten Wortlaut, bleibt der Schritt ausdrücklich nicht ausgeführt; ein Ranking- oder Lasttest findet nicht statt.",
    "Synonyme, Tippfehler-Toleranz und Vorschläge werden über die RPC und reine Regeln geprüft; ein echter Browser-Klicktest der Vorschlagsliste und ein Lasttest über einen großen Bestand stehen aus.",
    "Der Historien-Schritt legt genau eine eigene Verlaufszeile an und entfernt sie wieder; fremde Verläufe und die Verläufe anderer Personen werden nicht angefasst.",
    "Clipboard, Auswahlmenü-Gesten und die Darstellung des Verlaufs werden nicht im Browser geprüft; abgedeckt sind Regeln, Komponenten und die RPC-Verträge.",
    "Fassungsübergreifende Übernahme und Erwähnungszustellung brauchen zwei Fassungen bzw. zwei Konten; im Selbsttest wird nur der Vertrag, nicht die Zustellung geprüft.",
    "Identische Markierungen derselben Person in zwei Büros prüft der PGlite-Test `test:law-annotations:db`; der Selbsttest legt nur das aktive Büro an.",
  ],
  steps: [
    {
      id: "reader-rules",
      label: "Reader: URL, Hierarchie, Suche und Fassungsauswahl",
      kind: "logic",
      run: async () => {
        // readLawTextUrl übernimmt nur echte UUIDs; eine sprechende Fassungs-ID
        // wird stillschweigend verworfen und wäre hier kein gültiger Testfall.
        const versionId = "8d2f4b6a-1c3e-4a5b-9f60-7a1b2c3d4e5f";
        const first = syntheticProvision({});
        const child = syntheticProvision({
          id: "pv-2",
          provision_id: "prov-2",
          parent_provision_id: "prov-1",
          label: "§ 2",
          canonical_key: "de-bw/synthetic/paragraph-2",
          text_content: "Synthetischer Wortlaut zur Schulpflicht.",
          sort_order: 1,
        });
        const tree = buildLawTextTree([child, first]);
        const onlyPublished = [
          {
            id: versionId,
            act_id: "act-1",
            version_label: "Gesamtausgabe 2026",
            status: "in_force",
            completeness: "complete",
            valid_from: "2026-01-01",
            valid_to: null,
            is_published: true,
            verification_status: "verified",
            version_kind: "consolidated",
          },
        ] as LegalActVersionSummary[];
        const url = lawTextPath("law-1", {
          versionId,
          normKey: first.canonical_key,
        });
        const parsed = readLawTextUrl(
          new URLSearchParams(url.split("?")[1]),
        );
        const checks = [
          tree.length === 1 && tree[0].children.length === 1,
          defaultLawTextProvision(tree)?.canonical_key === first.canonical_key,
          searchLawTextProvisions([first, child], "Schulrecht").length === 1,
          searchLawTextProvisions([first, child], "kein-treffer").length === 0,
          parsed.versionId === versionId,
          parsed.normKey === first.canonical_key,
          url.includes("reiter=gesetzestext"),
          defaultLawTextVersion(onlyPublished, "2026-06-01")?.id === versionId,
          isLawTextVersionCurrent(onlyPublished[0], "2026-06-01"),
          !isLawTextVersionCurrent(
            { ...onlyPublished[0], status: "unknown" },
            "2026-06-01",
          ),
          isLawTextVersionAvailable(
            {
              ...onlyPublished[0],
              status: "repealed",
              valid_from: "2020-01-01",
            },
            "2026-06-01",
          ),
          !isLawTextVersionAvailable(
            { ...onlyPublished[0], status: "future", valid_from: "2027-01-01" },
            "2026-06-01",
          ),
          defaultLawTextVersion(
            [
              {
                ...onlyPublished[0],
                id: "draft",
                status: "draft",
                valid_from: "2026-02-01",
              },
              {
                ...onlyPublished[0],
                id: "repealed",
                status: "repealed",
                valid_from: "2020-01-01",
                valid_to: "2025-12-31",
              },
            ],
            "2026-06-01",
          )?.id === "repealed",
          legalVersionKindLabel("consolidated") === "Konsolidierte Lesefassung",
          legalCompletenessLabel("partial") === "Unvollständig",
          legalVerificationLabel("unverified") === "Ungeprüft",
          lawSelectionReference("§ 7", "(2)") === "§ 7 Abs. 2",
          lawSelectionReference("§ 7", "Abs. 2") === "§ 7 Abs. 2",
          lawSelectionActionsAvailable({
            canWrite: true,
            canCreateTask: false,
          }),
          lawSelectionActionsAvailable({
            canWrite: false,
            canCreateTask: true,
          }),
          !lawSelectionActionsAvailable({
            canWrite: false,
            canCreateTask: false,
          }),
          buildLawSelectionExcerpt({
            text: "Die Schule fördert",
            before: "vorheriger Text",
            after: "nachfolgender Text",
            provisionLabel: "§ 7",
            paragraphLabel: "(2)",
          })?.excerpt.includes(
            "…vorheriger Text [Die Schule fördert] nachfolgender Text…",
          ) === true,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Reader-Regeln bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "law-watch-notification-rules",
      label: "Beobachtungsmeldungen: betroffene Normen und Direktvergleich",
      kind: "logic",
      run: async () => {
        const path = lawTextPath(
          "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          {
            versionId: "11111111-1111-4111-8111-111111111111",
            normKey: "de-bw/test/paragraph-1",
          },
          { comparisonVersionId: "22222222-2222-4222-8222-222222222222" },
        );
        const params = new URLSearchParams(
          "reiter=gesetzestext&vergleich=22222222-2222-4222-8222-222222222222",
        );
        const checks = [
          path.includes("vergleich=22222222-2222-4222-8222-222222222222"),
          path.includes("norm=de-bw%2Ftest%2Fparagraph-1"),
          readLawTextComparisonVersionId(params) ===
            "22222222-2222-4222-8222-222222222222",
          withLawTextComparison(params, null).has("vergleich") === false,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für Beobachtungsmeldungen bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "paragraph-anchor-rules",
      label: "Kollisionsfreie Absatz-Anker und Deep-Link-Kompatibilität",
      kind: "logic",
      run: async () => {
        const anchors = lawParagraphAnchorIds(["(2)", "(2)", "(3)"]);
        const legacy = lawParagraphLegacyAnchorId("2/3");
        const checks = [
          anchors[0] === "law-abs-2",
          anchors[1] === "law-abs-2~2",
          anchors[2] === "law-abs-3",
          new Set(anchors).size === anchors.length,
          lawParagraphAnchorId("2/3") === "law-abs-2~00002f3",
          lawParagraphAnchorId("2/3") !== lawParagraphAnchorId("2F3"),
          legacy === "law-abs-22F3",
          lawTextParagraphAnchor("#law-abs-2~2") === "law-abs-2~2",
          lawTextParagraphAnchor(`#${legacy}`) === legacy,
          lawTextParagraphAnchor("#law-abs-2~bad space") === null,
          lawAnnotationParagraphAnchor("law-abs-2~2", "(2)") ===
            "law-abs-2~2",
          lawAnnotationParagraphAnchor(null, "(2)") === "law-abs-2",
          lawAnnotationParagraphAnchor("law-abs-2~bad space", "(3)") ===
            "law-abs-3",
        ];
        const failed = checks.filter((value) => !value).length;
        return {
          ok: failed === 0,
          message:
            failed === 0
              ? "Absatz-Anker sind eindeutig, unsichere Labels verlustfrei kodiert und alte Anker weiterhin lesbar."
              : `${failed} Regelprüfungen für Absatz-Anker sind fehlgeschlagen.`,
          details: { checks: checks.length, failed, anchors },
        };
      },
    },
    {
      id: "fulltext-rules",
      label: "Bestandsweite Volltextsuche: Snippet, Pfad und Grenzen",
      kind: "logic",
      run: async () => {
        const row = {
          items: [
            {
              act_id: "act-1",
              act_title: "Schulgesetz für Baden-Württemberg",
              act_short_title: "SchG",
              act_abbreviation: "SchG",
              jurisdiction: "land",
              version_id: "version-1",
              version_label: "Lesefassung 2026",
              valid_from: "2026-01-01",
              valid_to: null,
              provision_id: "provision-1",
              canonical_key: "de-bw/schg/paragraph-1",
              provision_type: "paragraph",
              label: "§ 1",
              heading: "Schulpflicht",
              snippet: "Die [[[Schulpflicht]]] beginnt mit dem sechsten Lebensjahr.",
            },
          ],
          total_count: 1,
        };
        const parsed = parseLawFullTextSearchResponse(row);
        const parts = splitLawFullTextSnippet(row.items[0].snippet);
        const path = lawFullTextHitPath({
          actId: "act-1",
          versionId: "version-1",
          canonicalKey: "de-bw/schg/paragraph-1",
        });
        const checks = [
          parsed.items.length === 1 && parsed.totalCount === 1,
          parsed.items[0].canonicalKey === "de-bw/schg/paragraph-1",
          parts.some(
            (part) => part.highlighted && part.text === "Schulpflicht",
          ),
          lawFullTextSnippetPlainText(row.items[0].snippet) ===
            "Die Schulpflicht beginnt mit dem sechsten Lebensjahr.",
          splitLawFullTextSnippet("offen [[[Rest").every(
            (part) => !part.highlighted && !part.text.includes("[[["),
          ),
          path.includes("reiter=gesetzestext") &&
            path.includes("fassung=version-1") &&
            path.includes("norm=de-bw%2Fschg%2Fparagraph-1"),
          lawFullTextHitTitle({ label: "§ 1", heading: "Schulpflicht" }) ===
            "§ 1 – Schulpflicht",
          lawFullTextActLabel({
            actTitle: "Schulgesetz für Baden-Württemberg",
            actShortTitle: "SchG",
          }) === "Schulgesetz für Baden-Württemberg (SchG)",
          normalizeLawFullTextQuery("  Schul   pflicht  ") === "Schul pflicht",
          lawFullTextQuestionTitle("  Schul   pflicht  ") === "Schul pflicht",
          lawFullTextQuestionTitle(" S ") === "",
          parseLawFullTextSearchResponse({ items: [{}] }).items.length === 0,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln der Volltextsuche bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "shared-law-label-rules",
      label: "Gemeinsame Fassungs-, Status-, Vollständigkeits- und Verifizierungslabels",
      kind: "logic",
      run: async () => {
        const options = lawVerificationOptions();
        const checks = [
          sharedVersionKindLabel("official_promulgation") === "Amtliche Verkündung",
          sharedVersionKindLabel("consolidated") === "Konsolidierte Lesefassung",
          sharedVersionKindLabel("parliamentary_draft") ===
            "Parlamentarischer Entwurf",
          sharedVersionKindLabel("amendment") === "Änderungsgesetz",
          sharedVersionKindLabel("unbekannt") === "Unbekannte Fassungsart",
          sharedVersionStatusLabel("in_force") === "In Kraft",
          sharedVersionStatusLabel("future") === "Noch nicht in Kraft",
          sharedVersionStatusLabel("repealed") === "Aufgehoben",
          sharedVersionStatusLabel("draft") === "Entwurf",
          sharedVersionStatusLabel(null) === "Status unbekannt",
          sharedCompletenessLabel("complete") === "Vollständig",
          sharedCompletenessLabel("partial") === "Unvollständig",
          sharedCompletenessLabel("partial", true) === "Vollständig",
          sharedCompletenessLabel("complete", false) === "Unvollständig",
          sharedCompletenessLabel("unknown") === "Vollständigkeit unbekannt",
          sharedCompletenessLabel(null) === "Vollständigkeit unbekannt",
          sharedVerificationLabel("verified") === "Fachlich verifiziert",
          sharedVerificationLabel("disputed") === "Umstritten",
          sharedVerificationLabel("rejected") === "Verworfen",
          sharedVerificationLabel("unverified") === "Ungeprüft",
          sharedVerificationLabel(null) === "Ungeprüft",
          lawCompletenessOptions().length === LAW_COMPLETENESS_VALUES.length,
          options.length === LAW_VERIFICATION_VALUES.length,
          options.every(
            (option) => option.label === sharedVerificationLabel(option.value),
          ),
          lawVersionCitationLabel({}) === "unbekannte Fassung",
          lawVersionCitationLabel({ version_label: " Lesefassung 2026 " }) ===
            "Lesefassung 2026",
          legalVerificationLabel("verified") === sharedVerificationLabel("verified"),
          legalVersionKindLabel("amendment") === sharedVersionKindLabel("amendment"),
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für gemeinsame Fassungslabels bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "reading-mode-rules",
      label: "Ablenkungsfreier Lesemodus: Grenzen, Textbreite und Normalisierung",
      kind: "logic",
      run: async () => {
        const defaults = normalizeLawReadingSettings(null);
        const checks = [
          defaults.fontSize === 17,
          defaults.lineHeight === 1.75,
          defaults.textWidth === "normal",
          clampLawReadingFontSize(2) === 14,
          clampLawReadingFontSize(99) === 24,
          clampLawReadingFontSize(Number.NaN) === 17,
          clampLawReadingLineHeight(0.5) === 1.4,
          clampLawReadingLineHeight(3) === 2.2,
          clampLawReadingLineHeight(Number.POSITIVE_INFINITY) === 1.75,
          normalizeLawReadingTextWidth("breit") === "normal",
          normalizeLawReadingTextWidth("wide") === "wide",
          lawReadingTextWidthCh("narrow") === 62,
          lawReadingTextWidthCh("normal") === 74,
          lawReadingTextWidthCh("wide") === 88,
          lawReadingTextWidthLabel("narrow") === "Schmal",
          lawReadingTextWidthLabel("normal") === "Normal",
          lawReadingTextWidthLabel("wide") === "Breit",
          lawReadingTextWidthOptions().length === 3,
          normalizeLawReadingSettings({
            fontSize: 21,
            lineHeight: 2.1,
            textWidth: "wide",
          }).fontSize === 21,
          normalizeLawReadingSettings({
            fontSize: "groß",
            textWidth: "breit",
          }).textWidth === "normal",
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für den Lesemodus bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "reading-navigation-rules",
      label: "Normnavigation, Tastaturkürzel und Erhalt der Normidentität",
      kind: "logic",
      run: async () => {
        const norm = (
          id: string,
          text: string,
          canonicalKey = `key-${id}`,
        ): LegalProvisionVersion =>
          ({
            id,
            canonical_key: canonicalKey,
            label: id,
            text_content: text,
            paragraphs: [],
          }) as unknown as LegalProvisionVersion;
        const first = norm("eins", "Erster Paragraf.");
        const heading = norm("gliederung", "");
        const second = norm("zwei", "Zweiter Paragraf.");
        const third = norm("drei", "Dritter Paragraf.");
        const all = [first, heading, second, third];
        const shortcuts = {
          altKey: false,
          ctrlKey: false,
          metaKey: false,
          shiftKey: false,
          target: null,
        };
        const checks = [
          lawTextNavigationProvisions(all).length === 3,
          neighborLawTextProvision(all, first.canonical_key, "previous") ===
            null,
          neighborLawTextProvision(all, first.canonical_key, "next") === second,
          neighborLawTextProvision(all, second.canonical_key, "previous") ===
            first,
          neighborLawTextProvision(all, third.canonical_key, "next") === null,
          neighborLawTextProvision(all, heading.canonical_key, "next") === null,
          lawTextProvisionPosition(all, second.canonical_key)?.index === 2,
          lawTextProvisionPosition(all, second.canonical_key)?.count === 3,
          lawTextKeyboardShortcut({
            ...shortcuts,
            key: "k",
          }) === "previous-norm",
          lawTextKeyboardShortcut({
            ...shortcuts,
            key: "j",
          }) === "next-norm",
          lawTextKeyboardShortcut({
            ...shortcuts,
            key: "L",
            altKey: true,
          }) === "toggle-reading",
          lawTextKeyboardShortcut({
            ...shortcuts,
            key: "j",
            ctrlKey: true,
          }) === null,
          lawTextKeyboardShortcut({
            ...shortcuts,
            key: "ArrowRight",
            altKey: true,
          }) === null,
          lawTextKeyboardShortcut(
            { ...shortcuts, key: "j" },
            { blocked: true },
          ) === null,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für Normnavigation und Tastatur bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "inline-highlight-rules",
      label: "Persönliche Markierungen im Normtext eindeutig anzeigen",
      kind: "logic",
      run: async () => {
        const highlight = (
          id: string,
          quote: string,
          overrides: Partial<LawTextHighlightLike> = {},
        ) =>
          ({
            id,
            quote,
            context_before: "",
            context_after: "",
            paragraph_label: null,
            version_id: "version-1",
            quote_start: null,
            quote_end: null,
            ...overrides,
          }) as LawTextHighlightLike;
        const repeated = "Schulrecht gilt. Schulrecht gilt.";
        const exact = lawTextHighlightRanges({
          text: repeated,
          versionId: "version-1",
          paragraphLabel: null,
          highlights: [
            highlight("zweite", "Schulrecht", {
              quote_start: 17,
              quote_end: 27,
            }),
            highlight("andere-fassung", "Schulrecht", {
              version_id: "version-2",
              quote_start: 0,
              quote_end: 10,
            }),
          ],
        });
        const ambiguous = lawTextHighlightRanges({
          text: repeated,
          versionId: "version-1",
          paragraphLabel: null,
          highlights: [highlight("unklar", "Schulrecht")],
        });
        const contextual = lawTextHighlightRanges({
          text: "Schulrecht gilt. Schulrecht wird.",
          versionId: "version-1",
          paragraphLabel: null,
          highlights: [
            highlight("kontext", "Schulrecht", {
              context_after: " wird.",
            }),
          ],
        });
        const checks = [
          exact.length === 1,
          exact[0]?.start === 17,
          exact[0]?.end === 27,
          exact[0]?.highlightIds[0] === "zweite",
          ambiguous.length === 0,
          contextual.length === 1,
          contextual[0]?.start === 17,
          lawTextParagraphMatches("(1)", "Abs. 1"),
          !lawTextParagraphMatches("(1)", "(2)"),
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für farbige Markierungen bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "comparison-rules",
      label: "Stichtag, Zukunftsfassungen und Änderungsvergleich",
      kind: "logic",
      run: async () => {
        const makeDocument = (
          versionId: string,
          versionLabel: string,
          validFrom: string,
          validTo: string | null,
          provisions: LegalProvisionVersion[],
          isComplete = true,
        ): LegalActVersionDocument => ({
          act: {
            id: "act-1",
            title: "Synthetisches Schulgesetz",
            official_abbreviation: "SynthSchG",
            short_title: "SynthSchG",
            jurisdiction: "land",
            official_reference: "GBl. 2026, S. 1",
            source_url: null,
          } as LegalAct,
          version: {
            id: versionId,
            act_id: "act-1",
            version_kind: "consolidated",
            version_label: versionLabel,
            status: validTo ? "repealed" : "in_force",
            completeness: isComplete ? "complete" : "partial",
            valid_from: validFrom,
            valid_to: validTo,
            promulgated_on: "2025-12-15",
            official_reference: "GBl. 2025, S. 42",
            source_url: null,
            verification_status: "verified",
            is_published: true,
          } as LegalActVersion,
          is_complete: isComplete,
          completeness_notice: isComplete
            ? null
            : "Unvollständige Fassung.",
          provisions,
        });

        const oldProvision = syntheticProvision({
          text_content: "Satz mit Änderung.",
        });
        const changedProvision = syntheticProvision({
          id: "pv-2",
          provision_id: "prov-1",
          text_content: "Satz mit neuer Änderung.",
        });
        const oldDocument = makeDocument(
          "version-old",
          "Lesefassung 2025",
          "2025-01-01",
          "2026-01-01",
          [oldProvision],
        );
        const changedDocument = makeDocument(
          "version-new",
          "Lesefassung 2026",
          "2026-01-01",
          null,
          [changedProvision],
        );
        const changed = compareLawTextDocuments(oldDocument, changedDocument);
        const renumbered = compareLawTextDocuments(
          oldDocument,
          makeDocument("version-new", "Lesefassung 2026", "2026-01-01", null, [
            syntheticProvision({
              id: "pv-2",
              provision_id: "prov-1",
              label: "§ 1a",
              text_content: "Satz mit Änderung.",
            }),
          ]),
        );
        const insertedDocument = makeDocument(
          "version-new",
          "Lesefassung 2026",
          "2026-01-01",
          null,
          [
            oldProvision,
            syntheticProvision({
              id: "pv-3",
              provision_id: "prov-3",
              label: "§ 3",
              canonical_key: "de-bw/synthetic/paragraph-3",
              text_content: "Neu eingefügte Norm.",
            }),
          ],
        );
        const inserted = compareLawTextDocuments(oldDocument, insertedDocument);
        const sameLabelOtherIdentity = compareLawTextDocuments(
          oldDocument,
          makeDocument("version-new", "Lesefassung 2026", "2026-01-01", null, [
            syntheticProvision({
              id: "pv-new",
              provision_id: "prov-new",
              label: "§ 1",
              text_content: "Satz mit Änderung.",
            }),
          ]),
        );
        const formatting = compareLawTextDocuments(
          oldDocument,
          makeDocument("version-new", "Lesefassung 2026", "2026-01-01", null, [
            syntheticProvision({
              text_content: "Satz mit\u00a0Änderung.",
            }),
          ]),
        );
        const incomplete = compareLawTextDocuments(
          makeDocument(
            "version-old",
            "Lesefassung 2025",
            "2025-01-01",
            "2026-01-01",
            [oldProvision],
            false,
          ),
          insertedDocument,
        );
        const wordDiff = diffLawText(
          "§ 1 Abs. 2 – Änderung",
          "§ 1 Abs. 2 – neue Änderung",
        );
        const futureVersion = {
          ...changedDocument.version,
          id: "version-future",
          version_label: "Lesefassung 2027",
          status: "future",
          valid_from: "2027-01-01",
          valid_to: null,
          promulgated_on: "2026-06-01",
        } as LegalActVersionSummary;
        const summaries = [
          changedDocument.version as LegalActVersionSummary,
          oldDocument.version as LegalActVersionSummary,
          futureVersion,
        ];
        const checks = [
          changed.changedEntries[0]?.kind === "changed",
          changed.changedEntries[0]?.contentChanged === true,
          renumbered.changedEntries[0]?.kind === "renumbered",
          inserted.summary.inserted === 1,
          sameLabelOtherIdentity.summary.renumbered === 0,
          sameLabelOtherIdentity.summary.inserted === 1 &&
            sameLabelOtherIdentity.summary.removed === 1,
          formatting.changedEntries[0]?.kind === "formatting",
          incomplete.changedEntries.some((entry) => entry.kind === "uncertain"),
          incomplete.summary.inserted === 0,
          wordDiff.next.some(
            (part) => part.type === "added" && part.text.includes("neue"),
          ),
          lawTextVersionAtDate(summaries, "2025-06-01")?.id ===
            "version-old",
          lawTextVersionAtDate(summaries, "2024-01-01") === null,
          promulgatedFutureVersions(summaries, "2026-12-02").some(
            (entry) => entry.id === "version-future",
          ),
          normalizeLawTextDate("2026-02-30") === null,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln zu Historie und Vergleich bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "provision-knowledge-rules",
      label: "Strukturierte Normauswahl und Wissensgruppen",
      kind: "logic",
      run: async () => {
        const first = syntheticProvision({});
        const child = syntheticProvision({
          id: "pv-2",
          provision_id: "prov-2",
          parent_provision_id: "prov-1",
          label: "§ 1a",
          canonical_key: "de-bw/synthetic/paragraph-1a",
          sort_order: 1,
        });
        const options = lawProvisionPickerOptions(buildLawTextTree([child, first]));
        const versions = [
          {
            id: "version-1",
            version_label: "Lesefassung 2026",
            valid_from: "2026-01-01",
            valid_to: null,
            is_published: true,
          },
        ] as LegalActVersionSummary[];
        const groups = groupLawProvisionKnowledge([
          { id: "a", relation: "no_version" as const },
          { id: "b", relation: "selected_version" as const },
          { id: "c", relation: "other_version" as const },
        ]);
        const currentContext = lawProvisionActionContext("law-1", first, {
          ...versions[0],
          status: "in_force" as const,
          valid_to: null,
        });
        const historicalContext = lawProvisionActionContext("law-1", first, {
          ...versions[0],
          status: "in_force" as const,
          valid_to: "2026-06-30",
        });
        const futureContext = lawProvisionActionContext("law-1", first, {
          ...versions[0],
          status: "future" as const,
          valid_to: null,
        });
        const checks = [
          options.map((option) => option.provisionId).join(",") ===
            "prov-1,prov-2",
          options[1]?.depth === 1,
          lawProvisionPickerOptionExists(options, "prov-2"),
          !lawProvisionPickerOptionExists(options, "prov-label-only"),
          lawProvisionPickerSuggestion(options, "§ 1")?.provisionId === "prov-1",
          lawProvisionPickerSuggestion(options, "nicht vorhanden") === null,
          lawProvisionPickerVersion(versions, "")?.id === "version-1",
          lawProvisionPickerSelectionLabel(options, "prov-1", "Lesefassung 2026") ===
            "§ 1 – Anwendungsbereich · Lesefassung 2026",
          groups.map((group) => group.relation).join(",") ===
            "selected_version,other_version,no_version",
          groups.every((group) => group.items.length === 1),
          knowledgeLawLinkLabel({
            provisionReference: "§ 1",
            legalProvisionId: "prov-1",
            provisionLabel: "§ 1 – Anwendungsbereich",
            versionLabel: "Lesefassung 2026",
          }) === "Lesefassung 2026",
          knowledgeLawLinkLabel({
            provisionReference: "§ 1",
            legalProvisionId: null,
          }) === "§ 1",
          currentContext.provisionId === "prov-1" &&
            currentContext.provisionVersionId === "pv-1" &&
            currentContext.provisionLabel === "§ 1 – Anwendungsbereich" &&
            currentContext.legalAsOf === "",
          historicalContext.legalAsOf === "2026-01-01",
          futureContext.legalAsOf === "",
          lawProvisionKnowledgeCountLabel({ visible_count: 2, open_count: 1 }) ===
            "2 Wissenseinträge, 1 offen",
          lawProvisionKnowledgeCountLabel({ visible_count: 1, open_count: 0 }) ===
            "1 Wissenseintrag",
          lawProvisionKnowledgeCountLabel({ visible_count: 0, open_count: 0 }) === "",
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln zu Normauswahl und Wissensanzeige bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "published-version-read",
      label: "Read-RPC einer veröffentlichten Fassung",
      kind: "db",
      run: async () => {
        const versionResponse = await supabase
          .from("legal_act_versions")
          .select("id")
          .eq("is_published", true)
          .order("valid_from", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (versionResponse.error) {
          return {
            ok: false,
            message:
              versionResponse.error.message ??
              "Veröffentlichte Fassungen sind nicht lesbar.",
          };
        }
        if (!versionResponse.data?.id) {
          return {
            ok: true,
            skipped:
              "Keine veröffentlichte Fassung im aktuellen Bestand; die Read-RPC wurde nicht aufgerufen.",
            message:
              "Der Reader ist ohne veröffentlichte Fassung nicht gegen echte Daten prüfbar.",
          };
        }
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_act_version_read", {
          p_version: versionResponse.data.id,
        });
        if (response.error) {
          return {
            ok: false,
            message:
              response.error.message ??
              response.error.code ??
              "Die Read-RPC ist nicht erreichbar.",
          };
        }
        const result =
          response.data && typeof response.data === "object" && !Array.isArray(response.data)
            ? (response.data as {
                act?: { id?: string };
                version?: { id?: string; act_id?: string; is_published?: boolean };
                is_complete?: boolean;
                provisions?: unknown[];
              })
            : null;
        const ok =
          result?.version?.id === versionResponse.data.id &&
          result?.version?.is_published === true &&
          typeof result?.act?.id === "string" &&
          result?.version?.act_id === result?.act?.id &&
          Array.isArray(result?.provisions) &&
          typeof result?.is_complete === "boolean";
        return {
          ok,
          message: ok
            ? "Die Read-RPC liefert eine veröffentlichte Fassung mit Act-, Norm- und Vollständigkeitsvertrag; der Reader kann dieselbe Struktur anzeigen."
            : "Die Read-RPC liefert nicht den erwarteten Fassungsvertrag.",
          details: {
            versionId: result?.version?.id ?? null,
            actId: result?.act?.id ?? null,
            provisionCount: result?.provisions?.length ?? null,
            isComplete: result?.is_complete ?? null,
          },
        };
      },
    },
    {
      id: "fulltext-search",
      label: "Volltextsuche gegen den veröffentlichten Bestand",
      kind: "db",
      run: async () => {
        const provisionResponse = await supabase
          .from("legal_provision_versions")
          .select("label,heading,text_content")
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (provisionResponse.error) {
          return {
            ok: false,
            message:
              provisionResponse.error.message ??
              "Der veröffentlichte Wortlaut ist nicht lesbar.",
          };
        }
        if (!provisionResponse.data) {
          return {
            ok: true,
            skipped:
              "Keine veröffentlichte Norm im aktuellen Bestand; die Volltextsuche wurde nicht aufgerufen.",
            message:
              "Ohne veröffentlichte Norm ist die bestandsweite Suche nicht gegen echte Daten prüfbar.",
          };
        }
        const source = provisionResponse.data;
        const term = `${source.heading ?? ""} ${source.text_content ?? ""}`
          .split(/\s+/)
          .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
          .find((word) => word.length >= 5);
        if (!term) {
          return {
            ok: true,
            skipped:
              "Der sichtbare Wortlaut enthält kein ausreichend langes Suchwort; die Volltextsuche wurde nicht aufgerufen.",
            message: "Kein geeigneter Suchbegriff im Bestand gefunden.",
          };
        }
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_fulltext_search", {
          p_query: term,
          p_limit: 1,
          p_cursor: null,
        });
        if (response.error) {
          return {
            ok: false,
            message:
              response.error.message ??
              response.error.code ??
              "Die Volltextsuche ist nicht erreichbar.",
          };
        }
        const result = parseLawFullTextSearchResponse(response.data);
        const hit = result.items[0];
        if (!hit) {
          return {
            ok: false,
            message: "Die Volltextsuche liefert nicht den erwarteten Treffervertrag.",
            details: { term, totalCount: result.totalCount },
          };
        }

        // Bei mehr als einem Treffer muss die zweite Seite über den Cursor
        // ohne Duplikat fortsetzen. Das prüft den echten RPC-Vertrag, nicht
        // nur die Darstellung der ersten Seite.
        let secondHit = null as typeof hit | null;
        let paginationChecked = false;
        if (result.totalCount > result.items.length) {
          paginationChecked = true;
          if (!result.nextCursor) {
            return {
              ok: false,
              message: "Die Volltextsuche meldet weitere Treffer, liefert aber keinen Cursor.",
              details: { term, totalCount: result.totalCount },
            };
          }
          const secondResponse = await call("legal_fulltext_search", {
            p_query: term,
            p_limit: 1,
            p_cursor: result.nextCursor,
          });
          if (secondResponse.error) {
            return {
              ok: false,
              message:
                secondResponse.error.message ??
                secondResponse.error.code ??
                "Die zweite Seite der Volltextsuche ist nicht erreichbar.",
            };
          }
          const secondResult = parseLawFullTextSearchResponse(secondResponse.data);
          secondHit = secondResult.items[0] ?? null;
          if (!secondHit || secondHit.provisionId === hit.provisionId) {
            return {
              ok: false,
              message: "Die Cursor-Folgeseite liefert keinen neuen Treffer.",
              details: {
                term,
                totalCount: result.totalCount,
                firstProvision: hit.provisionId,
                secondProvision: secondHit?.provisionId ?? null,
              },
            };
          }
        }
        const path = lawFullTextHitPath(hit);
        const secondPath = secondHit ? lawFullTextHitPath(secondHit) : "";
        const ok = Boolean(
          hit.actId &&
            hit.versionId &&
            hit.canonicalKey &&
            lawFullTextHitTitle(hit).length > 0 &&
            path.includes("reiter=gesetzestext") &&
            path.includes("fassung=") &&
            path.includes("norm=") &&
            (!secondHit ||
              (secondHit.actId &&
                secondHit.versionId &&
                secondHit.canonicalKey &&
                secondPath.includes("reiter=gesetzestext"))),
        );
        return {
          ok,
          message: ok
            ? paginationChecked
              ? "Die Volltextsuche liefert Treffer mit Direktsprung und setzt die zweite Seite über den Cursor ohne Duplikat fort."
              : "Die Volltextsuche liefert einen Treffer mit Gesetz, Fassung, Normschlüssel und Direktsprung."
            : "Die Volltextsuche liefert nicht den erwarteten Treffervertrag.",
          details: {
            term,
            totalCount: result.totalCount,
            paginationChecked,
            hit: {
              actId: hit.actId,
              versionId: hit.versionId,
              canonicalKey: hit.canonicalKey,
              label: hit.label,
            },
            secondHit: secondHit
              ? {
                  actId: secondHit.actId,
                  versionId: secondHit.versionId,
                  canonicalKey: secondHit.canonicalKey,
                  label: secondHit.label,
                }
              : null,
          },
        };
      },
    },
    {
      id: "search-assist-rules",
      label: "Normensuche, Vorschläge und Suchhistorie: Regeln",
      kind: "logic",
      run: async () => {
        const paragraph = parseLegalNormQuery("§ 90 SchG");
        const article = parseLegalNormQuery("Art. 12 GG");
        const absatz = parseLegalNormQuery("§ 7 Abs. 2");
        const spelled = parseLegalNormQuery("Artikel 12a Absatz 3 GG");
        const suggestions = parseLegalSearchSuggestions({
          items: [
            {
              kind: "norm",
              label: "§ 90",
              heading: "Schulpflicht",
              detail: "Schulgesetz · Lesefassung 2026",
              query: "§ 90 SchG",
              score: 1,
              act_id: "act-1",
              act_title: "Schulgesetz",
              version_id: "version-1",
              version_label: "Lesefassung 2026",
              provision_id: "provision-1",
              canonical_key: "de-bw/schg/paragraph-90",
              absatz: "2",
              absatz_available: true,
            },
            { kind: "unknown", label: "Nicht anzeigen" },
          ],
        });
        const history = parseLegalSearchHistory({
          items: [
            {
              id: "history-1",
              query: "§ 90 SchG",
              kind: "norm",
              result_count: 1,
              use_count: 2,
              last_used_at: "2026-12-04T10:00:00Z",
            },
            { id: "history-2" },
          ],
        });
        const hits = parseLegalNormHits([
          {
            kind: "norm",
            label: "§ 1",
            act_id: "act-1",
            version_id: "version-1",
            provision_id: "provision-1",
            canonical_key: "de-bw/schg/paragraph-1",
            absatz: "2",
            absatz_available: true,
          },
          { kind: "norm", label: "Ohne Sprungdaten" },
        ]);
        const checks = [
          paragraph?.kind === "paragraph" &&
            paragraph.number === "90" &&
            paragraph.actQuery === "SchG",
          article?.kind === "article" &&
            article.number === "12" &&
            article.actQuery === "GG",
          absatz?.absatz === "2" && absatz?.actQuery === "",
          absatz ? legalNormQueryLabel(absatz) === "§ 7 Abs. 2" : false,
          spelled?.number === "12a" && spelled?.absatz === "3",
          parseLegalNormQuery("par. 5")?.kind === "paragraph",
          parseLegalNormQuery("Schulgesetz") === null,
          suggestions.length === 1 && suggestions[0]?.kind === "norm",
          suggestions[0]?.absatzAvailable === true,
          Boolean(suggestions[0]) &&
            legalSearchSuggestionPath(suggestions[0]!)?.includes("norm=") === true,
          Boolean(suggestions[0]) &&
            legalSearchSuggestionPath({ ...suggestions[0]!, versionId: null }) === null,
          history.length === 1 && history[0]?.kind === "norm",
          hits.length === 1 && hits[0]?.canonicalKey === "de-bw/schg/paragraph-1",
          legalSearchHistoryKey("Schüler") === legalSearchHistoryKey("  schueler  "),
          stepLegalSearchIndex(-1, 1, 3) === 0,
          stepLegalSearchIndex(2, 1, 3) === 0,
          stepLegalSearchIndex(0, -1, 3) === 2,
          stepLegalSearchIndex(0, 1, 0) === -1,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln zu Normensuche, Vorschlägen und Verlauf bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "search-assist-db",
      label: "Suchvorschläge und persönliche Historie gegen den Bestand",
      kind: "db",
      run: async (ctx) => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const published = await supabase
          .from("legal_act_versions")
          .select("id")
          .eq("is_published", true)
          .limit(1)
          .maybeSingle();
        if (published.error) {
          return {
            ok: false,
            message:
              published.error.message ??
              "Veröffentlichte Fassungen sind nicht lesbar.",
          };
        }
        if (!published.data) {
          return {
            ok: true,
            skipped:
              "Kein veröffentlichter Bestand; Suchvorschläge und Historie wurden nicht aufgerufen.",
            message:
              "Ohne veröffentlichte Fassung ist die Suchhilfe nicht gegen echte Daten prüfbar.",
          };
        }

        const suggestionResponse = await call("legal_search_suggest", {
          p_query: "SchG",
          p_limit: 5,
        });
        if (suggestionResponse.error) {
          return {
            ok: false,
            message:
              suggestionResponse.error.message ??
              "Die Suchvorschläge sind nicht erreichbar.",
          };
        }
        const suggestions = parseLegalSearchSuggestions(suggestionResponse.data);

        const normResponse = await call("legal_norm_lookup", {
          p_query: "§ 1",
          p_limit: 3,
        });
        if (normResponse.error) {
          return {
            ok: false,
            message:
              normResponse.error.message ??
              "Die Normensuche ist nicht erreichbar.",
          };
        }
        const normHits = parseLegalNormHits(normResponse.data);

        const marker = "Selbsttest Suchhilfe";
        const recordResponse = await call("legal_search_history_record", {
          p_tenant: ctx.tenantId,
          p_query: marker,
          p_kind: "norm",
          p_result_count: normHits.length,
        });
        if (recordResponse.error) {
          return {
            ok: false,
            message:
              recordResponse.error.message ??
              "Die Suchhistorie konnte nicht geschrieben werden.",
          };
        }
        const historyId =
          recordResponse.data &&
          typeof recordResponse.data === "object" &&
          !Array.isArray(recordResponse.data) &&
          typeof (recordResponse.data as { id?: unknown }).id === "string"
            ? ((recordResponse.data as { id: string }).id)
            : null;

        const listResponse = await call("legal_search_history_list", {
          p_tenant: ctx.tenantId,
          p_limit: 20,
        });
        const entries = listResponse.error
          ? []
          : parseLegalSearchHistory(listResponse.data);
        const found = Boolean(
          historyId && entries.some((entry) => entry.id === historyId),
        );

        let deleted = false;
        if (historyId) {
          const deleteResponse = await call("legal_search_history_delete", {
            p_tenant: ctx.tenantId,
            p_history: historyId,
          });
          deleted =
            !deleteResponse.error &&
            Boolean(
              deleteResponse.data &&
                typeof deleteResponse.data === "object" &&
                !Array.isArray(deleteResponse.data) &&
                (deleteResponse.data as { deleted?: unknown }).deleted === true,
            );
        }

        const afterResponse = await call("legal_search_history_list", {
          p_tenant: ctx.tenantId,
          p_limit: 20,
        });
        const removed = Boolean(
          historyId &&
            !afterResponse.error &&
            !parseLegalSearchHistory(afterResponse.data).some(
              (entry) => entry.id === historyId,
            ),
        );
        const ok =
          Array.isArray(suggestions) &&
          normHits.every(
            (hit) => Boolean(hit.actId && hit.versionId && hit.canonicalKey),
          ) &&
          Boolean(historyId) &&
          found &&
          deleted &&
          removed;
        return {
          ok,
          message: ok
            ? "Suchvorschläge und Normtreffer liefern vollständige Sprungdaten; die eigene Verlaufszeile wurde gespeichert, gelistet und wieder entfernt."
            : "Suchvorschläge oder Suchhistorie liefern nicht den erwarteten Vertrag.",
          details: {
            suggestions: suggestions.length,
            normHits: normHits.length,
            historyRecorded: Boolean(historyId),
            historyListed: found,
            historyDeleted: deleted,
            historyRemoved: removed,
          },
        };
      },
    },

    {
      id: "annotation-rules",
      label: "Markierungen, Notizen, Erwähnungen und Aufgabenbezüge",
      kind: "logic",
      run: async () => {
        const mentionUser = "11111111-1111-4111-8111-111111111111";
        const token = lawNoteMentionToken("Anna Muster", mentionUser);
        const quoteText = lawQuoteCopyText({
          quote: "  Der   Satz  ",
          lawTitle: "Schulgesetz",
          provisionReference: "§ 1 Abs. 2",
          versionLabel: "2024",
          url: "https://example.test/gesetz?fassung=1",
        });
        const tasks = sortLawProvisionTasks([
          {
            link_id: "done",
            task_id: "t3",
            title: "Erledigt",
            status: "completed",
            priority: "medium",
            due_date: "2026-01-01",
            assigned_to: null,
            assignee_name: "",
            paragraph_label: null,
            is_done: true,
          },
          {
            link_id: "soon",
            task_id: "t1",
            title: "Bald",
            status: "todo",
            priority: "high",
            due_date: "2026-02-01",
            assigned_to: null,
            assignee_name: "",
            paragraph_label: null,
            is_done: false,
          },
          {
            link_id: "later",
            task_id: "t2",
            title: "Später",
            status: "todo",
            priority: "low",
            due_date: "2026-03-01",
            assigned_to: null,
            assignee_name: "",
            paragraph_label: null,
            is_done: false,
          },
        ]).map((task) => task.link_id);
        const checks = [
          validateLawHighlightInput({ quote: "Satz", paragraphLabel: "2" }) === null,
          validateLawHighlightInput({ quote: "  " }) !== null,
          validateLawHighlightInput({ quote: "😀".repeat(1000) }) === null,
          validateLawHighlightInput({ quote: "😀".repeat(1001) }) !== null,
          validateLawHighlightInput({
            quote: "Satz",
            contextBefore: "v".repeat(400),
            contextAfter: "n".repeat(400),
          }) === null,
          validateLawHighlightInput({ quote: "Satz", contextBefore: "v".repeat(401) }) !== null,
          validateLawHighlightInput({ quote: "Satz\u0085Text" }) !== null,
          lawParagraphLabel("(2)") === "Abs. 2",
          lawParagraphAnchorId("(2)") === "law-abs-2",
          lawVersionBadgeLabel({
            version_label: "2020",
            version_valid_from: "2020-01-01",
            is_other_version: true,
          }).includes("2020"),
          lawVersionBadgeLabel({
            version_label: "2020",
            version_valid_from: "2020-01-01",
            is_other_version: false,
          }) === "",
          quoteText.startsWith("„Der Satz“") && quoteText.includes("Fassung 2024"),
          lawNoteMentionIds(`Hinweis ${token}`).includes(mentionUser),
          plainLawNoteBody(`Hinweis ${token}`) === "Hinweis @Anna Muster",
          appendLawNoteMention("Text", { name: "Anna Muster", userId: mentionUser })
            === `Text ${token} `,
          appendLawNoteMention(`Text ${token}`, {
            name: "Anna Muster",
            userId: mentionUser,
          }) === `Text ${token}`,
          lawNoteHistoryEventLabel("created") === "Angelegt",
          lawNoteHistoryEventLabel("deleted") === "Gelöscht",
          tasks.join(",") === "soon,later,done",
        ];
        const failed = checks.filter((value) => !value).length;
        return {
          ok: failed === 0,
          message:
            failed === 0
              ? "Zitat-, Absatz-, Kontext- und Kontrollzeichengrenzen, Fassungslabels, Erwähnungstoken, Historienbezeichnungen und Aufgabensortierung entsprechen dem Vertrag."
              : `${failed} Regelprüfungen für Markierungen und Notizen sind fehlgeschlagen.`,
          details: { checks: checks.length, failed },
        };
      },
    },
    {
      id: "task-outcome-rules",
      label: "Getrennte Erfolgspfade für Aufgabe, Normbezug und Benachrichtigung",
      kind: "logic",
      run: async () => {
        const allOk = lawTaskCreationOutcome({ link: "ok", notification: "ok" });
        const linkFailed = lawTaskCreationOutcome({
          link: "failed",
          notification: "ok",
        });
        const notificationFailed = lawTaskCreationOutcome({
          link: "ok",
          notification: "failed",
        });
        const bothFailed = lawTaskCreationOutcome({
          link: "failed",
          notification: "failed",
        });
        const withoutLink = lawTaskCreationOutcome({
          link: "skipped",
          notification: "skipped",
        });
        const checks = [
          allOk.level === "success" &&
            allOk.title === "Aufgabe erstellt" &&
            !allOk.keepDialogOpen,
          linkFailed.level === "warning" &&
            linkFailed.keepDialogOpen &&
            linkFailed.title ===
              "Aufgabe erstellt – Normverknüpfung fehlgeschlagen" &&
            (linkFailed.description ?? "").includes("keine zweite Aufgabe"),
          notificationFailed.level === "warning" &&
            !notificationFailed.keepDialogOpen &&
            notificationFailed.title ===
              "Aufgabe erstellt – Benachrichtigung fehlgeschlagen",
          bothFailed.title ===
            "Aufgabe erstellt – Normverknüpfung und Benachrichtigung fehlgeschlagen",
          withoutLink.level === "success",
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln zu den getrennten Erfolgspfaden bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "annotations-db",
      label: "Gesetzesnotizen: Markierung und private Notiz an einer veröffentlichten Fassung",
      kind: "db",
      run: async (ctx) => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const versionResponse = await supabase
          .from("legal_act_versions")
          .select("id,act_id")
          .eq("is_published", true)
          .order("valid_from", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (versionResponse.error) {
          return {
            ok: false,
            message:
              versionResponse.error.message ??
              "Veröffentlichte Fassungen sind nicht lesbar.",
          };
        }
        if (!versionResponse.data?.id) {
          return {
            ok: true,
            skipped:
              "Keine veröffentlichte Fassung im Bestand; Markierung und private Notiz wurden nicht angelegt.",
            message: "Ohne veröffentlichte Fassung ist der Notizpfad nicht prüfbar.",
          };
        }
        const versionId = versionResponse.data.id;
        const actId = versionResponse.data.act_id;
        const read = await call("legal_act_version_read", { p_version: versionId });
        const doc = read.data as
          | {
              provisions?: Array<{
                provision_id?: string;
                text_content?: string | null;
                paragraphs?: Array<{ label?: string; text?: string }>;
              }>;
            }
          | null;
        const provision = (doc?.provisions ?? []).find(
          (entry) =>
            (entry.text_content ?? "").trim().length >= 12 ||
            (entry.paragraphs ?? []).some((p) => (p.text ?? "").trim().length >= 12),
        );
        if (read.error || !provision?.provision_id) {
          return {
            ok: false,
            message: "Eine passende Norm der veröffentlichten Fassung fehlt.",
          };
        }
        const paragraph = (provision.paragraphs ?? []).find(
          (p) => (p.text ?? "").trim().length >= 12,
        );
        const quote = ((paragraph?.text ?? provision.text_content) ?? "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 160);
        const paragraphLabel = paragraph?.label?.trim() || null;
        const tenant = ctx.tenantId;

        const anchor = "law-abs-selftest";
        const savedHighlight = await call("law_text_highlight_save", {
          p_tenant: tenant,
          p_act: actId,
          p_provision: provision.provision_id,
          p_version: versionId,
          p_quote: quote,
          p_paragraph: paragraphLabel ?? undefined,
          p_paragraph_anchor: anchor,
        });
        const highlightId =
          savedHighlight.data &&
          typeof savedHighlight.data === "object" &&
          !Array.isArray(savedHighlight.data) &&
          typeof (savedHighlight.data as { id?: unknown }).id === "string"
            ? (savedHighlight.data as { id: string }).id
            : null;
        const highlightList = await call("law_text_highlights_list", {
          p_tenant: tenant,
          p_act: actId,
          p_provision: provision.provision_id,
          p_version: versionId,
        });
        const listed = Boolean(
          highlightId &&
            JSON.stringify(highlightList.data ?? null).includes(highlightId),
        );
        const highlightAnchorListed = JSON.stringify(
          highlightList.data ?? null,
        ).includes(anchor);

        const savedNote = await call("law_private_note_save", {
          p_tenant: tenant,
          p_act: actId,
          p_provision: provision.provision_id,
          p_body: "Selbsttestnotiz zur Norm.",
          p_version: versionId,
          p_paragraph: paragraphLabel ?? undefined,
          p_paragraph_anchor: anchor,
          p_highlight: highlightId ?? undefined,
        });
        const noteId =
          savedNote.data &&
          typeof savedNote.data === "object" &&
          !Array.isArray(savedNote.data) &&
          typeof (savedNote.data as { id?: unknown }).id === "string"
            ? (savedNote.data as { id: string }).id
            : null;
        const noteList = await call("law_private_notes_list", {
          p_tenant: tenant,
          p_act: actId,
          p_provision: provision.provision_id,
          p_version: versionId,
        });
        const noteListed = Boolean(
          noteId && JSON.stringify(noteList.data ?? null).includes(noteId),
        );
        const noteAnchorListed = JSON.stringify(noteList.data ?? null).includes(
          anchor,
        );

        const savedOfficeNote = await call("law_provision_note_save", {
          p_tenant: tenant,
          p_act: actId,
          p_provision: provision.provision_id,
          p_version: versionId,
          p_body: "Selbsttest der gemeinsamen Büronotiz.",
          p_paragraph: paragraphLabel ?? undefined,
          p_paragraph_anchor: anchor,
        });
        const officeNoteId =
          savedOfficeNote.data &&
          typeof savedOfficeNote.data === "object" &&
          !Array.isArray(savedOfficeNote.data) &&
          typeof (savedOfficeNote.data as { id?: unknown }).id === "string"
            ? (savedOfficeNote.data as { id: string }).id
            : null;
        const officeNoteList = await call("law_provision_notes_list", {
          p_tenant: tenant,
          p_act: actId,
          p_provision: provision.provision_id,
          p_version: versionId,
        });
        const officeNoteListed = Boolean(
          officeNoteId &&
            JSON.stringify(officeNoteList.data ?? null).includes(officeNoteId),
        );
        const officeNoteAnchorListed = JSON.stringify(
          officeNoteList.data ?? null,
        ).includes(anchor);

        const deletedOfficeNote = officeNoteId
          ? await call("law_provision_note_delete", {
              p_tenant: tenant,
              p_note: officeNoteId,
            })
          : null;
        const deletedNote = noteId
          ? await call("law_private_note_delete", { p_tenant: tenant, p_note: noteId })
          : null;
        const deletedHighlight = highlightId
          ? await call("law_text_highlight_delete", {
              p_tenant: tenant,
              p_highlight: highlightId,
            })
          : null;

        const ok =
          Boolean(highlightId) &&
          listed &&
          !highlightList.error &&
          Boolean(noteId) &&
          noteListed &&
          highlightAnchorListed &&
          noteAnchorListed &&
          !noteList.error &&
          Boolean(officeNoteId) &&
          officeNoteListed &&
          officeNoteAnchorListed &&
          !officeNoteList.error &&
          deletedOfficeNote?.data === true &&
          deletedNote?.data === true &&
          deletedHighlight?.data === true;
        return {
          ok,
          message: ok
            ? "Markierung, private Notiz und gemeinsame Büronotiz wurden mit Absatz-Anker gespeichert, gelesen und wieder entfernt."
            : "Markierung oder Notiz liefert nicht den erwarteten Absatz-Anker-Vertrag.",
          details: {
            highlightSaved: Boolean(highlightId),
            highlightListed: listed,
            highlightAnchorListed,
            noteSaved: Boolean(noteId),
            noteListed,
            noteAnchorListed,
            officeNoteSaved: Boolean(officeNoteId),
            officeNoteListed,
            officeNoteAnchorListed,
            cleanedUp: Boolean(
              deletedOfficeNote?.data && deletedNote?.data && deletedHighlight?.data,
            ),
          },
        };
      },
    },
  ],
};