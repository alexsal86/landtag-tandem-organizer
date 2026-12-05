import { supabase } from "@/integrations/supabase/client";
import {
  isKnowledgeCalendarDate,
  knowledgeLawLinkActions,
  knowledgeLawLinkPayload,
  knowledgeLawLinkRemoveArgs,
  knowledgeLawLinkRemoveLabel,
  lawDetailPath,
  lawKnowledgeAssignPayload,
  lawProvisionLabel,
  normalizeLawKnowledgeStatus,
  normalizeLawProvisionMode,
  normalizeLawQuestionIds,
  validateKnowledgeLawLinkDraft,
} from "@/features/knowledge/laws/logic";
import {
  lawChangeImpactSummary,
  lawChangeKnowledgeHint,
  lawChangeLabel,
  parseLawChangeImpacts,
} from "@/features/knowledge/laws/changeImpacts";
import type { TestScenario } from "../types";

/**
 * Gesetzeszuordnungen: Die Schreibabläufe laufen im Server-Selbsttest, weil
 * direkte Tabellenschreibzugriffe für authenticated gesperrt sind und die
 * Prüfdaten am Ende zurückgerollt werden müssen.
 */
export const lawsLinksScenario: TestScenario = {
  id: "laws-links",
  title: "Gesetzeszuordnungen",
  description:
    "Prüft die mandantenbezogene Zuordnung von Wissenseinträgen zu Gesetzen und Normen über die echten RPCs: Anlage mit serverseitiger Identität, getrimmte Normangabe, Duplikatsperre auch bei NULL-Werten, Revisionskonflikte, Änderung und Entfernen samt Verlauf – auch an unbeantworteten aktiven Fragen. Dazu kommen die Übernahme und Deduplizierung beim Zusammenführen, die nachvollziehbare Ablösung der Quellzuordnungen, das Wiederherstellen ohne Wissensverlust, das atomare Zuordnungslimit, die Eingabeprüfung des Gesetzesbezug-Dialogs, die begrenzte Wissensliste je Gesetz, die Lesetrennung nach Mandant und die gesperrten direkten Schreibpfade. Für zentrale veröffentlichte Rechtsakte gelten dieselben Wissenslisten, Normzähler und Chronikzugänge ohne lokale Aktenkopie; die Datenbankprüfung deckt diesen Scope mit einem synthetischen Rechtsakt ab. Ein bestehender Bezug bleibt auch dann über seine stabile Link-ID entfernbar, wenn der eingebettete Rechtsakt in der Datenantwort fehlt; Bearbeiten braucht weiterhin den Rechtsakt.",
  touches: [
    "knowledge_law_links",
    "knowledge_questions",
    "knowledge_question_events",
    "knowledge_question_topics",
    "legal_acts",
    "legal_act_versions",
    "legal_provisions",
    "legal_provision_versions",
    "topics",
  ],
  features: ["knowledge", "legislation", "permissions"],
  checks: [
    "knowledge_law_link_create prüft knowledge.write, die erwartete Frage-Revision und die Mandantenzugehörigkeit von Frage und Gesetz",
    "Die Normangabe wird getrimmt; identische Zuordnungen werden auch bei NULL-Werten abgewiesen (23505)",
    "Dieselbe Frage kann mehreren Gesetzen und mehreren Normen eines Gesetzes zugeordnet werden",
    "knowledge_law_link_update und knowledge_law_link_remove prüfen die erwartete Revision und liefern bei Abweichung PT409",
    "Anlegen, Ändern und Entfernen erhöhen die Frage-Revision und erzeugen law_link_created, law_link_updated bzw. law_link_removed",
    "Der Ereignis-Snapshot enthält die Gesetzeszuordnungen; die Antwortrevision und der Prüfstatus bleiben unverändert",
    "Die Verknüpfung erzeugt keine zusätzlichen Leserechte auf fremde Wissenseinträge",
    "Direkte INSERT-, UPDATE- und DELETE-Rechte auf knowledge_law_links sind für authenticated entzogen",
    "law_knowledge_list liefert begrenzte Wissenseinträge mit Normverweisen sowie plausible Gesamt- und Offen-Zähler",
    "Die Gesetzesdetailansicht filtert serverseitig nach Allgemeinem Bezug, einzelner Norm und Wissensstatus; die Kennzahlen unterscheiden fachlich geprüfte Antworten von einem hinterlegten Rechtsstand",
    "Der Gesetzesbezug-Dialog verlangt ein Gesetz, prüft die Normangabe und übernimmt den Rechtsstand nur als bewusst eingegebenes Kalenderdatum",
    "Die Gesetzesdetailansicht legt eine neue Wissensfrage und ihren Gesetzesbezug atomar an; Zuständigkeit und knowledge.write werden serverseitig geprüft",
    "Ein Gesetzesfilter in der Wissensliste liefert jeden Eintrag nur einmal, auch bei mehreren Normen desselben Gesetzes, und hält Kennzahlen und Pagination konsistent",
    "Bestehendes aktives Wissen – auch unbeantwortet – wird atomar zugeordnet; identische Norm-/Rechtsstand-Kombinationen und nicht sichtbare Einträge werden übersprungen",
    "Unbeantwortete aktive Fragen erhalten, ändern und entfernen Gesetzesbezüge über dieselben revisionsgeprüften RPCs; answer_revision und Prüfstatus bleiben unverändert",
    "Ein Gesetzesbezug bleibt auch ohne eingebetteten Rechtsakt über seine stabile Link-ID entfernbar; Bearbeiten braucht weiterhin den Rechtsakt",
    "Beim Zusammenführen werden fehlende Gesetzesbezüge auf die Zielfrage kopiert und identische Kombinationen dedupliziert; die Quellzeilen bleiben mit superseded_at und Zielverweis nachvollziehbar",
    "Beim Wiederherstellen werden die Zuordnungen der Quelle reaktiviert; nur unveränderte, vom Zusammenführen erzeugte Kopien auf einer aktiven Zielfrage entfallen, bearbeitete Kopien bleiben erhalten",
    "Archivierung erhält alle Zuordnungen und sperrt nur neue Änderungen; das Wiederherstellen bringt sie unverändert zurück",
    "Mehr als 100 aktive Zuordnungen je Wissenseintrag werden in der Datenbank abgewiesen; ein Zusammenführen über dem Limit bricht vollständig ab",
    "Die Wissensliste filtert nach einem Gesetz, kombiniert Themen, Status und Zuständigkeit, durchsucht Gesetzestitel, Abkürzungen und Paragraphen und gewichtet Treffer im Wissensinhalt höher als reine Gesetzestreffer",
    "Ein Wissensbezug zeigt ausschließlich auf legal_act_id des zentralen Rechtsakts; ein lokaler Gesetzes-Scope existiert nicht mehr",
    "Die zentralen Wissensaktionen prüfen Norm, Fassung und Veröffentlichung gegen denselben zentralen Rechtsakt",
    "Zentrale Wissensliste, Normzähler und Chronik liefern die Wissensbezüge direkt am Rechtsakt, ohne lokale Aktenkopie",
    "Es gibt keinen lokalen Gesetzes-Schreibpfad mehr; Büros legen nur noch Wissensbezüge an",
  ],
  limitations: [
    "Der Server-Selbsttest läuft in einer Untertransaktion und rollt alle Prüfdaten zurück; es bleiben keine Zuordnungen zurück.",
    "Mandantenübergreifende Schreibversuche, RLS und die zusammengesetzten Fremdschlüssel werden im separaten PGlite-Datenbanktest geprüft.",
    "Gleichzeitige Schreibvorgänge und ein echter Browserpfad werden nicht geprüft; die Dialogregeln laufen als Logic-Schritt.",
    "Das Zuordnungslimit von 100 Bezügen je Wissenseintrag wird im Server-Selbsttest nicht ausgeschöpft; der atomare Abbruch wird im separaten PGlite-Datenbanktest geprüft.",
    "Die Aggregatprüfung mit einer nur für die Büroleitung sichtbaren Privatfrage liegt im separaten PGlite-Datenbanktest.",
    "Die Gesetzesdetailansicht ist eine eigene Route; ein vollständiger Browser-Klicktest wird nicht ausgeführt. Der Selftest prüft die reinen Filter- und URL-Regeln sowie die Datenzugriffe.",
    "Die Wissensliste mit Gesetzesfilter wird zusätzlich im separaten PGlite-Datenbanktest gegen RLS, private Fragen, unscharfe Suche und doppelte Bezüge geprüft.",
    "Die Sammelzuordnung verarbeitet höchstens 50 ausgewählte Einträge pro Aufruf; die Oberfläche begrenzt die Auswahl entsprechend.",
    "Die zentrale Wissensliste, Normzähler und Chronik werden im PGlite-Datenbanktest mit einem synthetischen veröffentlichten Rechtsakt geprüft; der Server-Selbsttest legt keine globalen Rechtsdaten an.",
    "Der Zustand „fehlender eingebetteter Rechtsakt“ entsteht nicht über den Fremdschlüssel der Datenbank (ON DELETE RESTRICT); der Selbsttest prüft deshalb die Aktions- und Löschregeln ohne eingebetteten Rechtsakt, nicht einen künstlich herbeigeführten Datenbankzustand.",
  ],
  writes: [
    {
      table: "knowledge_law_links",
      columns: [
        "tenant_id", "legal_act_id", "question_id", "provision_reference",
        "legal_as_of", "created_by", "created_at", "superseded_at",
        "superseded_by_link_id", "transferred_from_link_id",
      ],
    },
    {
      table: "knowledge_questions",
      columns: [
        "tenant_id", "title", "description", "assigned_to", "created_by",
        "updated_by", "revision", "metadata_revision", "metadata_event",
        "metadata_note", "updated_at", "answer_revision", "review_status",
        "archived_at", "archive_reason", "archived_by", "merged_into",
        "answer_text", "answer_short", "answered_by", "answered_at",
      ],
    },
    {
      table: "topics",
      columns: ["tenant_id", "label"],
    },
    {
      table: "knowledge_question_topics",
      columns: ["tenant_id", "question_id", "topic_id"],
    },
    {
      table: "knowledge_question_events",
      columns: ["tenant_id", "question_id", "revision", "event_type", "actor_id", "snapshot"],
    },
  ],
  steps: [
    {
      id: "editor-rules",
      label: "Gesetzesbezug-Dialog: Gesetz, Norm und bewusster Rechtsstand",
      kind: "logic",
      run: async () => {
        const draft = {
          lawId: " law-1 ",
          provisionReference: "  § 23 Abs. 2  ",
          legalAsOf: "",
        };
        const payload = knowledgeLawLinkPayload(draft);
        const missing = validateKnowledgeLawLinkDraft({ ...draft, lawId: " " });
        const invalidDate = validateKnowledgeLawLinkDraft({
          ...draft,
          legalAsOf: "2026-02-30",
        });
        const checks = [
          payload.p_law === "law-1",
          payload.p_provision_reference === "§ 23 Abs. 2",
          payload.p_legal_as_of === undefined,
          missing.lawId !== undefined,
          invalidDate.legalAsOf !== undefined,
          isKnowledgeCalendarDate("2026-01-01"),
          !isKnowledgeCalendarDate("2026-02-30"),
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Dialogregeln bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "law-link-action-rules",
      label:
        "Gesetzesbezug-Aktionen: Entfernen über die stabile Link-ID ohne eingebetteten Rechtsakt, eindeutiger Aria-Name",
      kind: "logic",
      run: async () => {
        const active = knowledgeLawLinkActions({
          canWrite: true,
          legalActAvailable: true,
        });
        const archived = knowledgeLawLinkActions({
          canWrite: true,
          isArchived: true,
          legalActAvailable: true,
        });
        const missingAct = knowledgeLawLinkActions({
          canWrite: true,
          legalActAvailable: false,
        });
        const archivedWithoutAct = knowledgeLawLinkActions({
          canWrite: true,
          isArchived: true,
          legalActAvailable: false,
        });
        const superseded = knowledgeLawLinkActions({
          canWrite: true,
          isSuperseded: true,
          legalActAvailable: true,
        });
        const merged = knowledgeLawLinkActions({
          canWrite: true,
          isMerged: true,
          legalActAvailable: true,
        });
        const readOnly = knowledgeLawLinkActions({
          canWrite: false,
          legalActAvailable: true,
        });
        const args = knowledgeLawLinkRemoveArgs(" link-1 ", 7);
        const actLabel = knowledgeLawLinkRemoveLabel({
          legalActTitle: "Schulgesetz",
          provisionLabel: "§ 23 Abs. 2",
          linkId: "link-1",
        });
        const firstWithoutAct = knowledgeLawLinkRemoveLabel({
          legalActTitle: null,
          provisionLabel: "§ 23 Abs. 2",
          linkId: "link-1",
        });
        const secondWithoutAct = knowledgeLawLinkRemoveLabel({
          legalActTitle: null,
          provisionLabel: "§ 23 Abs. 2",
          linkId: "link-2",
        });
        const checks = [
          active.canCreate && active.canEdit && active.canRemove,
          !archived.canCreate && !archived.canEdit && archived.canRemove,
          missingAct.canEdit === false &&
            missingAct.canCreate === true &&
            missingAct.canRemove === true,
          archivedWithoutAct.canRemove &&
            !archivedWithoutAct.canCreate &&
            !archivedWithoutAct.canEdit,
          superseded.canRemove === false && superseded.canEdit === true,
          !merged.canCreate && !merged.canEdit && !merged.canRemove,
          !readOnly.canRemove,
          args.p_link === "link-1" && args.p_expected_revision === 7,
          actLabel === "Gesetzesbezug Schulgesetz entfernen",
          firstWithoutAct ===
            "Gesetzesbezug § 23 Abs. 2 (Link link-1) entfernen",
          secondWithoutAct ===
            "Gesetzesbezug § 23 Abs. 2 (Link link-2) entfernen",
          firstWithoutAct !== secondWithoutAct,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln zu den Gesetzesbezug-Aktionen bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "law-detail-rules",
      label: "Gesetzesdetail: URL, Normfilter und Statusfilter",
      kind: "logic",
      run: async () => {
        const checks = [
          lawDetailPath("law-1") === "/wissen/gesetze/law-1",
          normalizeLawProvisionMode("none") === "none",
          normalizeLawProvisionMode("exact") === "exact",
          normalizeLawProvisionMode("unknown") === "all",
          normalizeLawKnowledgeStatus("verified") === "verified",
          normalizeLawKnowledgeStatus("deleted") === "",
          lawProvisionLabel(null) ===
            "Allgemeiner Gesetzesbezug ohne Paragraph",
          lawProvisionLabel("§ 23 Abs. 2") === "§ 23 Abs. 2",
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Detailregeln bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "law-detail-actions",
      label: "Gesetzesdetail: Frage atomar anlegen und bestehendes Wissen sammeln",
      kind: "logic",
      run: async () => {
        const payload = lawKnowledgeAssignPayload(
          " law-1 ",
          [" question-2 ", "question-1", "question-2"],
          "  § 23 Abs. 2  ",
          "2026-01-01",
        );
        const checks = [
          payload.p_law === "law-1",
          payload.p_question_ids.length === 2,
          payload.p_question_ids[0] === "question-2",
          payload.p_provision_reference === "§ 23 Abs. 2",
          payload.p_legal_as_of === "2026-01-01",
          normalizeLawQuestionIds(["a", " a ", "", "b"]).join(",") === "a,b",
          normalizeLawQuestionIds(["x"]).length === 1,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für Gesetzesdetail-Aktionen bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "law-detail-action-lifecycle",
      label: "Atomare Frage mit Gesetz und Sammelzuordnung prüfen",
      kind: "db",
      critical: true,
      run: async ctx => {
        const callSelftest = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await callSelftest("knowledge_law_detail_actions_selftest", {
          p_tenant: ctx.tenantId,
        });
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Server-Selbsttest nicht ausführbar",
          };
        }
        const result = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as {
              ok?: boolean;
              skipped?: string;
              message?: string;
              checks?: Record<string, boolean>;
            }
          : null;
        return {
          ok: result?.ok === true,
          skipped: result?.skipped,
          message: result?.ok === true
            ? result.skipped ?? "Frage und Gesetzesbezug entstehen atomar; bestehende Zuordnungen werden gesammelt angelegt und Duplikate übersprungen."
            : result?.message ?? "Der Server-Selbsttest liefert kein Ergebnis.",
          details: result?.checks,
        };
      },
    },
    {
      id: "law-filter",
      label: "Wissensliste nach Gesetz filtern, durchsuchen und zählen",
      kind: "db",
      critical: true,
      run: async ctx => {
        const callSelftest = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await callSelftest("knowledge_qa_law_filter_selftest", {
          p_tenant: ctx.tenantId,
        });
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Server-Selbsttest nicht ausführbar",
          };
        }
        const result = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as {
              ok?: boolean;
              skipped?: string;
              message?: string;
              checks?: Record<string, boolean>;
            }
          : null;
        return {
          ok: result?.ok === true,
          skipped: result?.skipped,
          message: result?.ok === true
            ? result.skipped ?? "Gesetzesfilter, kombinierte Filter, Kennzahlen, Suche und Rangfolge sind geprüft; die Daten wurden zurückgerollt."
            : result?.message ?? "Der Server-Selbsttest liefert kein Ergebnis.",
          details: result?.checks,
        };
      },
    },
    {
      id: "link-lifecycle",
      label: "Zuordnungen anlegen, ändern, entfernen und Verlauf prüfen",
      kind: "db",
      critical: true,
      run: async ctx => {
        // Gebunden aufrufen: supabase.rpc ist eine Methode und greift auf this.rest zu.
        const callSelftest = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await callSelftest("knowledge_law_links_selftest", { p_tenant: ctx.tenantId });
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Server-Selbsttest nicht ausführbar",
          };
        }
        const result = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as {
              ok?: boolean;
              skipped?: string;
              message?: string;
              mode?: string;
              checks?: Record<string, boolean>;
              unverified?: string[];
            }
          : null;
        return {
          ok: result?.ok === true,
          skipped: result?.skipped,
          message: result?.ok === true
            ? result.skipped ?? "Anlegen, Duplikate, Normänderung, Revision, Entfernen und Verlauf sind geprüft; die Daten wurden zurückgerollt."
            : result?.message ?? "Der Server-Selbsttest liefert kein Ergebnis.",
          details: result?.checks,
        };
      },
    },
    {
      id: "link-merge-restore",
      label: "Offene Fragen, Zusammenführen, Wiederherstellen und Limit prüfen",
      kind: "db",
      critical: true,
      run: async ctx => {
        const callSelftest = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await callSelftest("knowledge_law_links_lifecycle_selftest", {
          p_tenant: ctx.tenantId,
        });
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Server-Selbsttest nicht ausführbar",
          };
        }
        const result = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as {
              ok?: boolean;
              skipped?: string;
              message?: string;
              mode?: string;
              checks?: Record<string, boolean>;
              unverified?: string[];
            }
          : null;
        return {
          ok: result?.ok === true,
          skipped: result?.skipped,
          message: result?.ok === true
            ? result.skipped ?? "Offene Fragen tragen Bezüge; Zusammenführen übernimmt und dedupliziert, der Verlauf bleibt nachvollziehbar, Wiederherstellen verliert kein Wissen und Archivierung erhält die Bezüge; alle Prüfdaten wurden zurückgerollt."
            : result?.message ?? "Der Server-Selbsttest liefert kein Ergebnis.",
          details: {
            checks: result?.checks,
            unverified: result?.unverified,
          },
        };
      },
    },
    {
      id: "law-knowledge-read",
      label: "Begrenzte Wissensliste und Aggregatzahlen je zentralem Rechtsakt prüfen",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const catalog = await call("law_catalog_list", {
          p_tenant: ctx.tenantId,
          p_query: "",
          p_pinned: false,
          p_limit: 1,
        });
        if (catalog.error) {
          return {
            ok: false,
            message: catalog.error.message ?? catalog.error.code ?? "Zentraler Gesetzeskatalog nicht lesbar",
          };
        }
        const catalogRow = Array.isArray(catalog.data) && catalog.data[0] && typeof catalog.data[0] === "object"
          ? catalog.data[0] as { items?: Array<{ id?: string }> }
          : null;
        const law = catalogRow?.items?.[0];
        if (!law?.id) {
          return { ok: true, message: "Kein zentraler Rechtsakt verfügbar; die Zuordnungsliste ist leer." };
        }
        const response = await call("law_knowledge_list", {
          p_tenant: ctx.tenantId,
          p_law: law.id,
          p_limit: 5,
          p_provision_mode: "all",
          p_status: "",
        });
        const filtered = await call("law_knowledge_list", {
          p_tenant: ctx.tenantId,
          p_law: law.id,
          p_limit: 5,
          p_provision_mode: "none",
          p_status: "open",
        });
        const row = Array.isArray(response.data) && response.data[0] && typeof response.data[0] === "object"
          ? response.data[0] as {
              items?: Array<{ links?: Array<{ legal_act_id?: string }> }>;
              total_count?: number;
              open_count?: number;
              visible_count?: number;
              verified_count?: number;
              needs_review_count?: number;
            }
          : null;
        const items = Array.isArray(row?.items) ? row.items : [];
        const bounded = items.length <= 5;
        const scoped = items.every(item =>
          (item.links ?? []).every(link => link.legal_act_id === law.id),
        );
        const counts = Number.isFinite(Number(row?.total_count))
          && Number.isFinite(Number(row?.open_count))
          && Number.isFinite(Number(row?.visible_count))
          && Number.isFinite(Number(row?.verified_count))
          && Number.isFinite(Number(row?.needs_review_count))
          && !filtered.error;
        const foreign = await call("law_knowledge_list", {
          p_tenant: ctx.tenantId,
          p_law: crypto.randomUUID(),
          p_limit: 5,
        });
        const foreignDenied = foreign.error?.code === "42501";
        return {
          ok: !response.error && bounded && scoped && counts && foreignDenied,
          message: !response.error && bounded && scoped && counts && foreignDenied
            ? "Die Wissensliste ist begrenzt, enthält nur Verweise auf das gewählte Gesetz, liefert plausible Zähler und akzeptiert die Detailfilter; fremde Gesetze werden abgewiesen."
            : "Die Wissensliste je Gesetz entspricht nicht der Begrenzungs-, Filter- oder Mandantenprüfung.",
          details: {
            readError: response.error?.code ?? null,
            pageSize: items.length,
            bounded,
            scoped,
            totalCount: row?.total_count ?? null,
            openCount: row?.open_count ?? null,
            foreignDenied,
          },
        };
      },
    },
    {
      id: "tenant-read-scope",
      label: "Lesen bleibt auf das eigene Büro begrenzt; direkte Schreibpfade sind gesperrt",
      kind: "db",
      run: async ctx => {
        // Direkte Tabellenabfragen filtert der Client-Guard auf das aktive Büro;
        // ein fremder Mandantenfilter scheiterte deshalb schon im Browser
        // (TENANT_SCOPE_CONFLICT). Die Serverentscheidung zeigt der Lesepfad
        // `law_knowledge_list`: Er prüft die Mitgliedschaft selbst und weist
        // fremde Mandanten mit 42501 ab.
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const own = await supabase
          .from("knowledge_law_links")
          .select("id,tenant_id")
          .eq("tenant_id", ctx.tenantId);
        const foreign = await call("law_knowledge_list", {
          p_tenant: crypto.randomUUID(), p_law: crypto.randomUUID(), p_limit: 5,
        });
        const direct = await supabase.from("knowledge_law_links").insert({
          tenant_id: ctx.tenantId,
          legal_act_id: crypto.randomUUID(),
          question_id: crypto.randomUUID(),
          created_by: ctx.userId,
        });
        const ownScoped = !own.error && (own.data ?? []).every(row => row.tenant_id === ctx.tenantId);
        const foreignDenied = foreign.error?.code === "42501";
        const writeDenied = direct.error?.code === "42501";
        return {
          ok: ownScoped && foreignDenied && writeDenied,
          message: ownScoped && foreignDenied && writeDenied
            ? "Zuordnungen liefern nur Einträge des eigenen Büros; ein fremder Mandant wird abgewiesen und direkte Inserts sind gesperrt."
            : "Lesetrennung oder Schreibsperre der Zuordnungen entspricht nicht der Mandantenprüfung.",
          details: {
            ownReadable: !own.error,
            ownScoped,
            foreignDenied,
            errors: { foreign: foreign.error?.code, direct: direct.error?.code },
            writeDenied,
            ownError: own.error?.code ?? null,
            foreignError: foreign.error?.code ?? null,
            writeError: direct.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "change-impact-rules",
      label: "Normänderung: Prüfhinweise nur aus bestätigten Norm- und Fassungs-IDs",
      kind: "logic",
      run: async () => {
        const response = {
          selected_version_id: "version-2",
          selected_version_label: "Fassung 2027",
          selected_valid_from: "2027-01-01",
          previous_version_id: "version-1",
          previous_version_label: "Fassung 2020",
          comparison_available: true,
          affected_norm_count: 1,
          knowledge_impact_count: 1,
          knowledge_link_count: 1,
          knowledge_impacts: [
            {
              link_id: "link-1",
              question_id: "question-1",
              question_title: "Frage zum Schulrecht",
              question_status: "verified",
              provision_id: "provision-1",
              canonical_key: "de-bw/schg/paragraph-1",
              provision_label: "§ 1",
              change: "changed",
              linked_version_id: null,
              linked_version_label: null,
              version_scope: "norm",
            },
          ],
          faction_note_impact_count: 0,
          faction_note_impacts: [],
        };
        const parsed = parseLawChangeImpacts(response);
        const malformed = parseLawChangeImpacts({
          ...response,
          knowledge_impacts: [...response.knowledge_impacts, { question_title: "ohne IDs" }],
        });
        const comparisonless = parseLawChangeImpacts({
          ...response,
          comparison_available: false,
          affected_norm_count: 0,
          knowledge_impacts: [],
        });
        const checks = [
          parsed !== null,
          parsed?.affected_norm_count === 1,
          parsed?.knowledge_impacts.length === 1,
          malformed?.knowledge_impacts.length === 1,
          lawChangeLabel("changed") === "geänderter Wortlaut",
          lawChangeLabel("inserted") === "neu eingefügt",
          lawChangeLabel("removed") === "aufgehoben",
          lawChangeKnowledgeHint(parsed!.knowledge_impacts[0]) === "Bezug ohne Fassungsbindung",
          lawChangeImpactSummary(parsed!).includes("1 betroffene Norm"),
          lawChangeImpactSummary(comparisonless!).includes("Kein Fassungsvergleich"),
          parseLawChangeImpacts({ ...response, selected_version_id: "" }) === null,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln zu Normänderungs-Auswirkungen bestanden.`,
          details: checks,
        };
      },
    },
  ],
};
