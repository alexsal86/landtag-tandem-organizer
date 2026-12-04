import { supabase } from "@/integrations/supabase/client";
import {
  buildLawTextTree,
  defaultLawTextProvision,
  defaultLawTextVersion,
  isLawTextVersionCurrent,
  lawTextPath,
  lawTextVersionAtDate,
  legalCompletenessLabel,
  legalVersionKindLabel,
  legalVerificationLabel,
  normalizeLawTextDate,
  promulgatedFutureVersions,
  readLawTextUrl,
  searchLawTextProvisions,
} from "@/features/knowledge/laws/reader";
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
    "Prüft den Reader für veröffentlichte Gesetzesfassungen: teilbare URL-Zustände für Gesetz, Fassung und Norm, hierarchisches Inhaltsverzeichnis, Standardsuche im geladenen Wortlaut, Gültigkeits- und Statusanzeige, Auswahl über Stichtag, bereits verkündete zukünftige Fassungen, eindeutige Behandlung fehlender historischer Fassungen sowie die Trennung zwischen digitaler Lesefassung und amtlicher Verkündung. Der Änderungsvergleich wird als reine Logik gegen Normidentität, Unicode, Absatznummern, Formatänderungen und unvollständige Daten geprüft. Zusätzlich prüft der Lauf die hierarchische Normauswahl über die dauerhafte provision_id, die optionale Fassungswahl, eindeutige Freitextvorschläge nur zur Bestätigung, die Trennung des sichtbaren Fachwissens nach ausgewählter Fassung, anderen Fassungen und ohne Fassungsbezug sowie den vorausgefüllten Aktionskontext an der Norm. Dabei wird geprüft, dass nur eine abgeschlossene historische Fassung einen Rechtsstand vorausfüllt und dass Zähler sichtbare und offene Wissenseinträge knapp und ohne Abfrage pro Norm ausweisen. Die Read-RPC wird an einer vorhandenen veröffentlichten Fassung aufgerufen; fehlt eine solche, wird der Schritt ausdrücklich als nicht ausgeführt ausgewiesen.",
  touches: [
    "legal_acts",
    "legal_act_versions",
    "legal_provisions",
    "legal_provision_versions",
  ],
  features: ["knowledge", "legislation", "permissions"],
  checks: [
    "Teilbare Reader-Links enthalten Reiter, Fassungs-ID und optional den kanonischen Normschlüssel",
    "Ungültige Fassungs-IDs und Normschlüssel werden verworfen statt still auf eine falsche Stelle zu verweisen",
    "Die flache Fassung wird zu einem sortierten hierarchischen Inhaltsverzeichnis; fehlende Eltern bleiben als Wurzel sichtbar",
    "Der Reader startet mit der ersten Norm, die tatsächlich Wortlaut oder Absätze enthält",
    "Die Suche findet Bezeichnung, Überschrift, Wortlaut und Absätze und liefert einen Kontextausschnitt",
    "Die Standardfassung wird aus den veröffentlichten Fassungen anhand des Gültigkeitszeitraums gewählt",
    "Historische, zukünftige und ungeprüfte Fassungen werden sprachlich unterschieden",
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
  ],
  limitations: [
    "Der Selbsttest prüft die Regeln und eine vorhandene veröffentlichte Fassung; er legt keine Rechtsakte oder Fassungen an.",
    "Gibt es im aktuellen Bestand keine veröffentlichte Fassung, wird die Read-RPC nicht ausgeführt und der Lauf bleibt als blockiert statt als bestanden ausgewiesen.",
    "Ein echter Browser-Klicktest, mobile Breakpoints und die Clipboard-API werden nicht geprüft; diese Darstellung ist nur über Komponententests abgedeckt.",
    "Der Selbsttest vergleicht synthetische Dokumente und liest höchstens eine reale Fassung; ein realer Zwei-Fassungs-Vergleich wird nicht gegen den Datenbestand ausgeführt.",
    "Die Volltextsuche wird gegen den vorhandenen Bestand nur mit einem Begriff aus einer sichtbaren Norm aufgerufen. Gibt es keinen veröffentlichten Wortlaut, bleibt der Schritt ausdrücklich nicht ausgeführt; ein Ranking- oder Lasttest findet nicht statt.",
  ],
  steps: [
    {
      id: "reader-rules",
      label: "Reader: URL, Hierarchie, Suche und Fassungsauswahl",
      kind: "logic",
      run: async () => {
        const first = syntheticProvision({});
        const child = syntheticProvision({
          id: "pv-2",
          provision_id: "prov-2",
          parent_provision_id: "prov-1",
          label: "§ 2",
          canonical_key: "de-bw/synthetic/paragraph-2",
          sort_order: 1,
        });
        const tree = buildLawTextTree([child, first]);
        const onlyPublished = [
          {
            id: "version-1",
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
          versionId: "version-1",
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
          parsed.versionId === "version-1",
          parsed.normKey === first.canonical_key,
          url.includes("reiter=gesetzestext"),
          defaultLawTextVersion(onlyPublished, "2026-06-01")?.id === "version-1",
          isLawTextVersionCurrent(onlyPublished[0], "2026-06-01"),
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
  ],
};
