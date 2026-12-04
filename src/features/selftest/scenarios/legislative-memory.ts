import { supabase } from "@/integrations/supabase/client";
import { knowledgeQuestionPath } from "@/features/knowledge/logic";
import {
  lawDetailPath,
  lawKnowledgeAssignPayload,
  validateKnowledgeLawLinkDraft,
} from "@/features/knowledge/laws/logic";
import type { TestScenario } from "../types";

type LooseInsertTable = {
  insert: (row: Record<string, unknown>) => Promise<{ error: { code?: string; message?: string } | null }>;
};
const dbTable = (name: string) =>
  supabase.from(name as never) as unknown as LooseInsertTable;

/**
 * Der vollständige Gesetzesgedächtnis-Ablauf läuft im Server-Selbsttest, weil
 * direkte Tabellenschreibzugriffe für authenticated gesperrt sind und alle
 * Prüfdaten in einer Untertransaktion zurückgerollt werden müssen.
 */
export const legislativeMemoryScenario: TestScenario = {
  id: "legislative-memory",
  title: "Gesetzesgedächtnis: vollständiger Lebenszyklus",
  description:
    "Prüft den durchgängigen Gesetzesgedächtnis-Ablauf über die echten RPCs am zentralen Rechtsbestand: einen veröffentlichten Rechtsakt verwenden, bestehendes Wissen mit Norm und Rechtsstand zuordnen, die Zuordnung in der Akte und Chronik nachvollziehen, eine Frage direkt aus der Akte anlegen, dasselbe Wissen einem zweiten zentralen Rechtsakt zuordnen, die Antwort im Wissensmodul bearbeiten und die Zuordnung entfernen. Enthalten sind Revisionskonflikte, Duplikate, offene Fragen und gesperrte direkte Schreibpfade; lokale Gesetzesakten gibt es nicht mehr.",
  touches: [
    "legal_acts",
    "legal_act_versions",
    "legal_provisions",
    "legal_provision_versions",
    "knowledge_law_links",
    "knowledge_questions",
    "knowledge_question_events",
  ],
  features: ["knowledge", "legislation", "permissions"],
  checks: [
    "Ein veröffentlichter zentraler Rechtsakt wird über law_catalog_list gefunden; ein lokales Gesetz wird nicht angelegt",
    "Bestehendes Wissen – beantwortet oder offen – wird mit Paragraph und Rechtsstand atomar am zentralen Rechtsakt zugeordnet",
    "Die Akte und die Chronik zeigen den Wissenseintrag samt Normverweis und konsistenten Zählern",
    "Eine Wissensfrage wird direkt aus der Akte atomar und offen mit Bezug auf den zentralen Rechtsakt angelegt",
    "Dasselbe Wissen wird einem zweiten zentralen Rechtsakt zugeordnet und in beiden Akten angezeigt",
    "Die Antwort wird im ursprünglichen Wissensmodul bearbeitet; Revision und Verlauf bleiben erhalten",
    "Die Akte liest die aktualisierte Kurzantwort und Frage-Revision",
    "Eine Zuordnung wird entfernt; die andere bleibt erhalten und der frühere Stand bleibt im Verlauf",
    "Doppelte Zuordnungen und unbekannte Rechtsakte werden abgewiesen; offene Fragen erhalten Bezüge ohne Antwortrevision",
    "Fremde Mandanten und direkte Tabellenschreibzugriffe werden abgewiesen; der lokale Gesetzes-Schreibpfad fehlt",
  ],
  limitations: [
    "Der Server-Selbsttest läuft in einer Untertransaktion und rollt alle Prüfdaten zurück; es bleiben keine Gesetze, Fragen oder Zuordnungen zurück.",
    "Mandantenübergreifende Schreibversuche, fehlende Schreibrechte und die Sichtbarkeit geschützter Wissenseinträge werden mit zwei Konten im separaten PGlite-Datenbanktest scripts/test-knowledge-law-links.mjs geprüft.",
    "Echte gleichzeitige Schreibvorgänge werden nicht ausgeführt; Revisionskonflikte werden über veraltete Revisionen geprüft.",
    "Browser-Navigation, Deep-Link-Klicktest, mobile Darstellung und Dark Mode werden nicht automatisiert geprüft. Die Route und die CSS-Regeln werden statisch geprüft; ein angemeldeter Browser ist in dieser Umgebung nicht verfügbar.",
    "Die Wissenshistorie wird über Revisions- und Ereigniszeilen geprüft; eine vollständige UI-Darstellung des Verlaufs ist nicht Teil dieses Schritts.",
  ],
  writes: [
    {
      table: "knowledge_law_links",
      columns: [
        "tenant_id", "legal_act_id", "question_id", "provision_reference",
        "legal_as_of", "created_by", "created_at",
      ],
    },
    {
      table: "knowledge_questions",
      columns: [
        "tenant_id", "title", "description", "assigned_to", "created_by",
        "updated_by", "revision", "metadata_revision", "metadata_event",
        "metadata_note", "updated_at", "answer_content", "answer_short",
        "answered_at", "answer_revision",
      ],
    },
    {
      table: "knowledge_question_events",
      columns: ["tenant_id", "question_id", "revision", "event_type", "actor_id", "snapshot"],
    },
  ],
  steps: [
    {
      id: "navigation-and-deep-links",
      label: "Gesetzesakte und Wissensfrage bleiben direkt verlinkbar",
      kind: "logic",
      run: async () => {
        const payload = lawKnowledgeAssignPayload(
          " law-1 ",
          [" question-2 ", "question-1", "question-2"],
          "  § 23 Abs. 2  ",
          "2026-01-01",
        );
        const validation = validateKnowledgeLawLinkDraft({
          lawId: "law-1",
          provisionReference: "§ 23 Abs. 2",
          legalAsOf: "2026-02-30",
        });
        const checks = [
          lawDetailPath("law-1") === "/wissen/gesetze/law-1",
          knowledgeQuestionPath("question-1") === "/wissen?frage=question-1",
          payload.p_law === "law-1",
          payload.p_question_ids.length === 2,
          payload.p_question_ids[0] === "question-2",
          payload.p_provision_reference === "§ 23 Abs. 2",
          payload.p_legal_as_of === "2026-01-01",
          validation.legalAsOf !== undefined,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Deep-Link- und Eingaberegeln bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "complete-lifecycle",
      label: "Zentraler Rechtsakt, Wissen, Antwort, Zuordnung und Verlauf durchlaufen",
      kind: "db",
      critical: true,
      run: async ctx => {
        const callSelftest = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await callSelftest("legislative_memory_selftest", {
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
            ? result.skipped ?? "Der vollständige Gesetzesgedächtnis-Ablauf ist geprüft; alle Prüfdaten wurden zurückgerollt."
            : result?.message ?? "Der Server-Selbsttest liefert kein Ergebnis.",
          details: {
            checks: result?.checks,
            unverified: result?.unverified,
          },
        };
      },
    },
    {
      id: "access-boundaries",
      label: "Fremde Mandanten und direkte Schreibpfade werden abgewiesen",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const foreignLaws = await call("law_catalog_list", {
          p_tenant: crypto.randomUUID(),
          p_query: "",
          p_pinned: false,
          p_limit: 5,
          p_offset: 0,
        });
        const foreignKnowledge = await call("law_knowledge_list", {
          p_tenant: ctx.tenantId,
          p_law: crypto.randomUUID(),
          p_limit: 5,
          p_offset: 0,
        });
        const directLaw = await dbTable("legal_acts").insert({
          jurisdiction: "land",
          canonical_key: `selftest.direkt.${ctx.runId.slice(0, 8)}`,
          title: "Direkter Selbsttest",
          short_title: `DIR-${ctx.runId.slice(0, 8)}`,
          created_by: ctx.userId,
          updated_by: ctx.userId,
        });
        const directLink = await supabase.from("knowledge_law_links").insert({
          tenant_id: ctx.tenantId,
          legal_act_id: crypto.randomUUID(),
          question_id: crypto.randomUUID(),
          created_by: ctx.userId,
        });
        const checks = {
          foreignLawsDenied: foreignLaws.error?.code === "42501",
          foreignKnowledgeDenied: foreignKnowledge.error?.code === "42501",
          directLawDenied: directLaw.error?.code === "42501",
          directLinkDenied: directLink.error?.code === "42501",
        };
        const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        return {
          ok: failed.length === 0,
          message: failed.length === 0
            ? "Fremde Mandanten und Gesetze liefern keine Daten; direkte Inserts in Katalog und Zuordnungen sind gesperrt."
            : `Fehlgeschlagen: ${failed.join(", ")}`,
          details: {
            ...checks,
            // Die tatsächlichen Codes der fremden Mandantenabfragen und direkten
            // Schreibpfade bleiben am Prüfpunkt lesbar.
            errors: {
              foreignLaws: foreignLaws.error?.code,
              foreignKnowledge: foreignKnowledge.error?.code,
              directLaw: directLaw.error?.code,
              directLink: directLink.error?.code,
            },
          },
        };
      },
    },
  ],
};
