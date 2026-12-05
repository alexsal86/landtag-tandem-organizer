import { supabase } from "@/integrations/supabase/client";
import type { TestScenario } from "../types";
import { applyLegalImport, prepareLegalImport } from "@/features/knowledge/legal-import/adapters/flow";
import { legalActImportFixture } from "@/features/knowledge/legal-import/fixtures";
import { analyzeImportPreview } from "@/features/knowledge/legal-import/preview";
import { expandArchive } from "@/features/knowledge/legal-import/adapters/formats/zip";
import { manualSource } from "@/features/knowledge/legal-import/adapters/sources/registry";
import {
  confirmationHints,
  isSyntheticLegalSource,
  validateImportFile,
} from "@/features/knowledge/legal-admin/logic";

type RpcCall = (
  fn: string,
  args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;

/**
 * Zentraler Rechtsbestand: Der Server-Selbsttest prüft die Schreib- und
 * Veröffentlichungsregeln in einer zurückgerollten Untertransaktion. Das
 * Szenario selbst liest nur; es legt keine globalen Rechtsakte an.
 */
export const legalCorpusScenario: TestScenario = {
  id: "legal-corpus",
  title: "Zentraler Rechtsbestand",
  description:
    "Prüft das mandantenunabhängige Modell für öffentliche Rechtsvorschriften: dauerhafte Rechtsakt- und Normidentitäten, historische, gegenwärtige und zukünftige Fassungen, halboffene Gültigkeitsintervalle, getrennte Verkündungs- und Importdaten, amtliche Fundstellen, Herkunft, Prüfsummen, Hierarchie, Umnummerierung, Aufhebung, Vollständigkeitshinweise und den Schutz veröffentlichter Fassungen. Dazu kommen nachträgliche Stammdaten- und Normtextkorrekturen mit Revisionsschutz, unveröffentlichte Korrekturfassungen veröffentlichter Fassungen, die globale Lesbarkeit, die gesperrten direkten Schreibpfade und das Superadmin-Schreibgate.",
  touches: [
    "legal_acts",
    "legal_act_versions",
    "legal_provisions",
    "legal_provision_versions",
    "legal_import_runs",
    "legal_import_findings",
    "legal_import_conflicts",
    "legal_import_conflict_events",
    "legal_norm_daily_views",
    "legal_sources",
    "legal_source_documents",
    "legal_hyphenation_reports",
  ],
  features: ["knowledge", "legislation", "permissions"],
  checks: [
    "Der Server-Selbsttest legt Rechtsakt, Fassungen, Normidentitäten und Normfassungen mit Sitzungsidentität an und rollt sie zurück",
    "Verkündungsdatum, Inkrafttreten, Außerkrafttreten und Importdatum sind getrennte Felder; die Gültigkeit ist [valid_from, valid_to)",
    "Historische, gegenwärtige und zukünftige Fassungen tragen getrennte Statuswerte; Entwürfe sind als draft gesperrt",
    "Die hierarchische Zuordnung über parent_provision_id wird gespeichert und von der Read-RPC mitgeliefert",
    "Unvollständige Fassungen werden mit is_complete=false und einem Hinweis ausgegeben",
    "Umnummerierung behält dieselbe dauerhafte Normidentität und erzeugt eine neue historische Normfassung",
    "Aufhebung verlangt Status repealed, change_type repealed und ein Außerkrafttretensdatum",
    "Veröffentlichte Fassungen und ihre Normfassungen sind unveränderlich und nicht löschbar",
    "Direkte INSERT-, UPDATE- und DELETE-Rechte auf allen vier Tabellen sind für authenticated entzogen",
    "Reguläre Mandantennutzer werden am Schreiben über die RPC gehindert; Superadmins bestehen das Schreibgate",
    "Die vier Tabellen sind für angemeldete Personen global lesbar und enthalten keine tenant_id",
    "Der Importselbsttest prüft Dry Run ohne Schreibzugriff, transaktionale Übernahme und Idempotenz",
    "Stammdaten, unveröffentlichte Fassungen und Normtexte lassen sich mit Revisionsschutz berichtigen; eine Änderung setzt die Prüfung zurück",
    "Veröffentlichte Fassungen bleiben unveränderlich; eine Korrekturfassung wird als neuer, unveröffentlichter Entwurf kopiert und kann dort bearbeitet werden",
    "Veröffentlichte Fassungen lassen sich depublizieren und anschließend wieder bearbeiten oder erneut veröffentlichen",
    "Akten lassen sich auch mit veröffentlichten Fassungen archivieren und wiederherstellen; Fassungen, Normen, Fragen, Anmerkungen, Mandantenverknüpfungen und append-only-Verknüpfungsprotokolle bleiben dabei erhalten",
    "Endgültiges Löschen ist ein separater Purge und nur für archivierte oder nie veröffentlichte Akten zulässig; die Archivierung löst ihn nicht aus",
    "Ein identischer Quellstand lässt sich nach dem Purge erneut importieren; der frühere Importlauf bleibt als ersetzt erhalten und blockiert den neuen Import nicht",
    "Der Adapter-Selbsttest prüft Textimport, Sperrung nicht freigegebener Quellen und die Bestätigungspflicht ohne Netzzugriff",
    "Ein abweichender Text im selben Gültigkeitszeitraum wird als Konflikt abgewiesen und nicht überschrieben",
    "Technische Korrekturen ändern nur unveröffentlichte Importfassungen; veröffentlichte Fassungen bleiben gesperrt",
    "Importläufe und Findungen werden protokolliert; direkte Schreibzugriffe auf das Protokoll sind gesperrt",
    "Die Verwaltungs-RPCs liefern Kennzahlen und Akten nur an Superadmins; reguläre Nutzer erhalten 42501",
    "Der Import-Assistent akzeptiert nur JSON/XML bis zur Größengrenze, verlangt alle Bestätigungscodes und kennzeichnet synthetische Daten",
    "Die Importvorschau weist Normstruktur, Fassungsdaten und Abweichungen getrennt aus; fehlende Normen oder Intervalle blockieren die Übernahme",
    "Importkonflikte werden aus dem Bestand abgeleitet, bleiben nach einer Entscheidung geschlossen und sind nur über den begründeten Prüfworkflow änderbar",
    "Das Qualitätsdashboard und die Konflikte-RPCs liefern nur Superadmins Daten; reguläre Nutzer erhalten 42501",
    "Die Nutzungsstatistik ergänzt Suchanfragen, erfolglose Suchen und anonyme Normaufrufe, ohne Konten, Büros oder einzelne Suchverläufe auszugeben",
    "Normaufrufe werden je 30-Sekunden-Fenster dedupliziert und bei 500 Aufrufen pro Tag begrenzt; eine abgelehnte Zählung lässt das Lesen unverändert",
    "Der Bestandsscan findet Bindestrich mit Leerzeichen, fehlenden Bindestrich, getrenntes Wortende und offenen Bindestrich als Prüfliste, ohne zu korrigieren",
    "Eine Trennfehler-Korrektur ändert nur den Wortlaut einer Normfassung, behält Normidentität und Fassungsbezug und setzt die Prüfung zurück",
    "Veröffentlichte Fassungen bleiben beim Trennfehler-Scan unverändert; die Korrektur entsteht als neue, unveröffentlichte Korrekturfassung",
    "Der Korrekturverlauf ist append-only und nur über die Superadmin-RPC lesbar; reguläre Nutzer erhalten 42501",
  ],
  limitations: [
    "Der Server-Selbsttest läuft in einer Untertransaktion und rollt alle Prüfdaten zurück; es bleiben keine globalen Rechtsdaten zurück.",
    "Das Szenario liest nur den aktuellen Bestand und legt keine Rechtsakte an, damit ein Selbsttestlauf den öffentlichen Datenbestand nicht verändert.",
    "Der Adapter-Selbsttest nutzt ausschließlich synthetischen Text und einen lokalen Test-RPC; er ruft keine externe Quelle ab und schreibt nichts.",
    "Der Importselbsttest läuft nur für Superadmins; für normale Büromitglieder wird er im Rollback-Selbsttest als nicht ausgeführt ausgewiesen.",
    "Gleichzeitige Schreibvorgänge werden nicht geprüft; Revisionskonflikte werden über eine veraltete Revision simuliert, nicht durch zwei parallele Sitzungen.",
    "Die Bearbeitungs- und Löschoberfläche wird statisch und über die RPC-Verträge geprüft; ein Browser-Klicktest ist in dieser Umgebung nicht verfügbar.",
    "Der Selbsttest prüft Archivierung, Wiederherstellung, Depublikation, den separaten Purge und den erneuten Import nach einem Purge in einer zurückgerollten Untertransaktion; ein Browser-Klicktest ist in dieser Umgebung nicht verfügbar.",
    "Der Normaufruf-Schutz wird serverseitig in einer zurückgerollten Untertransaktion geprüft; ein Browser-Klicktest der Zählung ist in dieser Umgebung nicht verfügbar.",
  ],
  writes: [
    {
      table: "legal_acts",
      columns: [
        "jurisdiction", "canonical_key", "title", "short_title",
        "official_abbreviation", "gliederungsnummer", "official_reference",
        "source_url", "description", "external_identifiers", "created_by", "updated_by", "revision",
      ],
    },
    {
      table: "legal_act_versions",
      columns: [
        "act_id", "version_kind", "version_label", "status", "completeness",
        "valid_from", "valid_to", "promulgated_on", "official_reference",
        "source_key", "source_url", "source_document_id", "source_retrieved_at",
        "verification_status", "verified_at", "verified_by", "content_hash",
        "provenance", "is_published", "published_at", "published_by",
        "imported_at", "imported_by", "notes", "change_kind", "correction_reason",
        "import_run_id", "revision",
      ],
    },
    {
      table: "legal_provisions",
      columns: ["act_id", "canonical_key", "provision_type", "created_by"],
    },
    {
      table: "legal_provision_versions",
      columns: [
        "act_id", "act_version_id", "provision_id", "parent_provision_id",
        "label", "heading", "text_content", "text_format", "sort_order",
        "status", "change_type", "completeness", "valid_from", "valid_to",
        "source_key", "source_url", "source_document_id", "source_retrieved_at",
        "verification_status", "verified_at", "verified_by", "content_hash",
        "provenance", "paragraphs", "import_run_id", "imported_at", "imported_by", "revision",
      ],
    },
    {
      table: "legal_import_runs",
      columns: [
        "schema_version", "source_key", "source_url", "payload_hash",
        "idempotency_key", "mode", "change_kind", "status", "act_id",
        "act_version_id", "act_canonical_key", "version_label", "summary",
        "preview", "error_message", "created_by", "created_at", "applied_at",
      ],
    },
    {
      table: "legal_import_findings",
      columns: ["run_id", "severity", "code", "path", "message", "details", "created_at"],
    },
  ],
  steps: [
    {
      id: "server-selftest",
      label: "Identitäten, Intervalle, Hierarchie und Veröffentlichungsschutz",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_corpus_selftest");
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Server-Selbsttest nicht ausführbar",
          };
        }
        const result = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as {
              ok?: boolean;
              message?: string;
              mode?: string;
              checks?: Record<string, boolean>;
              unverified?: string[];
            }
          : null;
        const checks = result?.checks ?? {};
        const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
        const ok = result?.ok === true
          && result.mode === "rollback"
          && failed.length === 0
          && Object.keys(checks).length > 0;
        return {
          ok,
          message: ok
            ? "Rechtsakt-, Norm- und Fassungsidentitäten, Intervalle, Hierarchie, Umnummerierung, Aufhebung, Vollständigkeit und Veröffentlichungsschutz sind geprüft; die Daten wurden zurückgerollt."
            : result?.message ?? `Server-Selbsttest nicht bestanden: ${failed.join(", ") || "kein Ergebnis"}`,
          details: {
            mode: result?.mode ?? null,
            failed,
            unverified: result?.unverified ?? [],
            checks,
          },
        };
      },
    },
    {
      id: "norm-view-rate-limit",
      label: "Deduplizierung und Tagesobergrenze der Normaufrufe",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_corpus_norm_view_selftest");
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Normaufruf-Selbsttest nicht ausführbar",
          };
        }
        const result = response.data && typeof response.data === "object" && !Array.isArray(response.data)
          ? response.data as {
              ok?: boolean;
              message?: string;
              mode?: string;
              checks?: Record<string, boolean>;
              unverified?: string[];
            }
          : null;
        const checks = result?.checks ?? {};
        const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
        const ok = result?.ok === true
          && result.mode === "rollback"
          && failed.length === 0
          && Object.keys(checks).length > 0;
        return {
          ok,
          message: ok
            ? "Normaufrufe werden je 30-Sekunden-Fenster dedupliziert und bei 500 Aufrufen pro Tag begrenzt; es werden keine personenbezogenen Spalten gespeichert."
            : result?.message ?? `Normaufruf-Selbsttest nicht bestanden: ${failed.join(", ") || "kein Ergebnis"}`,
          details: {
            mode: result?.mode ?? null,
            failed,
            unverified: result?.unverified ?? [],
            checks,
          },
        };
      },
    },
    {
      id: "edit-selftest",
      label: "Stammdaten, Normtexte und Korrekturfassungen",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_corpus_edit_selftest");
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Bearbeitungs-Selbsttest nicht ausführbar",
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
        const checks = result?.checks ?? {};
        const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
        const ok = result?.ok === true && failed.length === 0;
        return {
          ok,
          skipped: result?.skipped,
          message: ok
            ? result?.skipped ?? "Stammdaten- und Normtextkorrekturen, Revisionsschutz sowie die unveröffentlichte Korrekturfassung sind geprüft; die Daten wurden zurückgerollt."
            : result?.message ?? `Bearbeitungs-Selbsttest nicht bestanden: ${failed.join(", ") || "kein Ergebnis"}`,
          details: {
            mode: result?.mode ?? null,
            failed,
            unverified: result?.unverified ?? [],
            checks,
          },
        };
      },
    },
    {
      id: "archive-selftest",
      label: "Archivieren und Wiederherstellen von Rechtsvorschriften",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_corpus_archive_selftest");
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Archiv-Selbsttest nicht ausführbar",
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
        const checks = result?.checks ?? {};
        const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
        const ok = result?.ok === true && failed.length === 0;
        return {
          ok,
          skipped: result?.skipped,
          message: ok
            ? result?.skipped ?? "Archivierung und Wiederherstellung auch veröffentlichter Akten sind geprüft; Fassungen und Normen bleiben erhalten, die Daten wurden zurückgerollt."
            : result?.message ?? `Archiv-Selbsttest nicht bestanden: ${failed.join(", ") || "kein Ergebnis"}`,
          details: {
            mode: result?.mode ?? null,
            failed,
            unverified: result?.unverified ?? [],
            checks,
          },
        };
      },
    },
    {
      id: "purge-selftest",
      label: "Endgültiges Löschen nur für archivierte oder nie veröffentlichte Akten",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_corpus_purge_selftest");
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Purge-Selbsttest nicht ausführbar",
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
        const checks = result?.checks ?? {};
        const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
        const ok = result?.ok === true && failed.length === 0;
        return {
          ok,
          skipped: result?.skipped,
          message: ok
            ? result?.skipped ?? "Der separate Purge entfernt archivierte und nie veröffentlichte Akten, schützt veröffentlichte nicht archivierte Akten und beachtet die Revision; die Daten wurden zurückgerollt."
            : result?.message ?? `Purge-Selbsttest nicht bestanden: ${failed.join(", ") || "kein Ergebnis"}`,
          details: {
            mode: result?.mode ?? null,
            failed,
            unverified: result?.unverified ?? [],
            checks,
          },
        };
      },
    },
    {
      id: "soft-delete-selftest",
      label: "Soft Delete blendet aus und behält Büro-Daten",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_corpus_soft_delete_selftest");
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Soft-Delete-Selbsttest nicht ausführbar",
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
        const checks = result?.checks ?? {};
        const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
        const ok = result?.ok === true && failed.length === 0;
        return {
          ok,
          skipped: result?.skipped,
          message: ok
            ? result?.skipped ?? "Der Soft Delete blendet die Akte aus, behält ihre Zähler und Büro-Daten, sperrt die Archiv-Wiederherstellung und lässt sich aufheben; die Daten wurden zurückgerollt."
            : result?.message ?? `Soft-Delete-Selbsttest nicht bestanden: ${failed.join(", ") || "kein Ergebnis"}`,
          details: {
            mode: result?.mode ?? null,
            failed,
            unverified: result?.unverified ?? [],
            checks,
          },
        };
      },
    },
    {
      id: "import-after-purge-selftest",
      label: "Erneuter Import nach endgültigem Löschen",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_corpus_import_after_purge_selftest");
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Re-Import-Selbsttest nicht ausführbar",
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
        const checks = result?.checks ?? {};
        const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
        const ok = result?.ok === true && failed.length === 0;
        return {
          ok,
          skipped: result?.skipped,
          message: ok
            ? result?.skipped ?? "Ein identischer Quellstand wurde nach dem Purge erneut importiert; der frühere Lauf ist als ersetzt markiert, und die Daten wurden zurückgerollt."
            : result?.message ?? `Re-Import-Selbsttest nicht bestanden: ${failed.join(", ") || "kein Ergebnis"}`,
          details: {
            mode: result?.mode ?? null,
            failed,
            unverified: result?.unverified ?? [],
            checks,
          },
        };
      },
    },
    {
      id: "hyphenation-selftest",
      label: "Worttrennung: Scan, Korrektur ohne Identitätsverlust und Korrekturfassung",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_corpus_hyphenation_selftest");
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Worttrennungs-Selbsttest nicht ausführbar",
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
        const checks = result?.checks ?? {};
        const failed = Object.entries(checks).filter(([, value]) => value !== true).map(([key]) => key);
        const ok = result?.ok === true && failed.length === 0;
        return {
          ok,
          skipped: result?.skipped,
          message: ok
            ? result?.skipped ?? "Trennfehler-Scan, Korrektur in place, idempotente Wiederholung, Korrekturfassung veröffentlichter Fassungen, Identitätserhalt, PrüfungsrückSetzung und das append-only-Protokoll sind geprüft; die Daten wurden zurückgerollt."
            : result?.message ?? `Worttrennungs-Selbsttest nicht bestanden: ${failed.join(", ") || "kein Ergebnis"}`,
          details: {
            mode: result?.mode ?? null,
            failed,
            unverified: result?.unverified ?? [],
            checks,
          },
        };
      },
    },
    {
      id: "global-read",
      label: "Globaler Bestand ist für angemeldete Personen lesbar",
      kind: "db",
      run: async () => {
        const reads = await Promise.all([
          supabase.from("legal_acts").select("id").limit(1),
          supabase.from("legal_act_versions").select("id,act_id,validity").limit(1),
          supabase.from("legal_provisions").select("id,act_id").limit(1),
          supabase.from("legal_provision_versions").select("id,act_id,act_version_id,provision_id,validity").limit(1),
        ]);
        const errors = reads.map(response => response.error?.code ?? null);
        const ok = errors.every(error => error === null);
        return {
          ok,
          message: ok
            ? "Alle vier Tabellen sind für angemeldete Personen lesbar; der Bestand ist global und nicht an einen Mandanten gebunden."
            : `Mindestens eine Tabelle ist nicht lesbar: ${errors.filter(Boolean).join(", ")}`,
          details: { errors },
        };
      },
    },
    {
      id: "universal-import",
      label: "Adapter, Quellensperren und Bestätigungspflicht ohne Netzzugriff",
      kind: "logic",
      run: async () => {
        const calls: Array<{ dryRun: boolean }> = [];
        const rpc = async (_fn: string, args: Record<string, unknown>) => {
          calls.push({ dryRun: args.p_dry_run === true });
          return {
            data: {
              status: "create",
              applied: false,
              dry_run: true,
              idempotent: false,
              payload_hash: args.p_payload_hash,
              conflicts: [],
            },
            error: null,
          };
        };
        const dependencies = {
          rpc: rpc as never,
          fetch: async () => {
            throw new Error("Der Selbsttest darf keine externe Quelle abrufen.");
          },
          now: () => new Date().toISOString(),
        };
        const synthetic = [
          "Synthetisches Schulgesetz",
          "SynthSchG",
          "In der Fassung der synthetischen Gesamtausgabe.",
          "Inkrafttreten am 1. Januar 2026.",
          "§ 1 Anwendungsbereich",
          "(1) Dieses Gesetz gilt ausschließlich für Tests.",
        ].join("\n");

        const prepared = await prepareLegalImport({ kind: "text", text: synthetic }, dependencies);
        const preparation = prepared.preparations[0];
        const draftCreated = preparation.document !== null
          && preparation.document.provisions.length === 1
          && preparation.metadata.validFrom === "2026-01-01";
        const previewApplied = (preparation.preview as { applied?: boolean } | null)?.applied;
        const dryRunOnly = calls.length === 1 && calls.every(call => call.dryRun) && previewApplied === false;

        let blockedReason: string | null;
        try {
          const blocked = await prepareLegalImport(
            { kind: "url", url: "https://www.landesrecht-bw.de/bsbw/document/jlr-Synthetisch" },
            dependencies,
          );
          blockedReason = blocked.preparations[0].blockedReason ?? "";
        } catch (error) {
          blockedReason = error instanceof Error ? error.message : String(error);
        }
        const sourceBlocked = /gesperrt/i.test(blockedReason ?? "") && calls.length === 1;

        let confirmationRequired = false;
        if (preparation.preparedHash) {
          try {
            await applyLegalImport(
              preparation,
              { confirm: true, preparedHash: preparation.preparedHash, acknowledgedHints: [] },
              { rpc: rpc as never },
            );
          } catch {
            confirmationRequired = calls.length === 1;
          }
        }

        const ok = draftCreated && dryRunOnly && sourceBlocked && confirmationRequired;
        return {
          ok,
          message: ok
            ? "Textimport erzeugt einen geprüften Entwurf ohne Schreibzugriff, gesperrte Quellen werden vor dem Abruf abgewiesen und die Übernahme verlangt eine Bestätigung."
            : "Adapter-Selbsttest nicht bestanden.",
          details: { draftCreated, dryRunOnly, sourceBlocked, confirmationRequired, blockedReason, calls },
        };
      },
    },
    {
      id: "archive-limits",
      label: "Archive: Signatur statt Endung, eine Ebene, Dokument- und Größenlimit",
      kind: "logic",
      run: async () => {
        const { default: JSZip } = await import("jszip");
        const now = new Date().toISOString();
        const limits = {
          maxBytes: 1024 * 1024,
          maxProvisions: 5000,
          maxDepth: 20,
          maxArchiveEntries: 10,
          maxArchiveEntryBytes: 1024 * 1024,
          maxArchiveTotalBytes: 1024 * 1024,
          maxDocuments: 1,
          maxArchiveDepth: 0,
          maxImportBytes: 1024 * 1024,
        };
        const archiveOf = async (nested: boolean): Promise<Uint8Array> => {
          const zip = new JSZip();
          zip.file("gesetz.txt", "Synthetisches Testgesetz");
          if (nested) {
            const inner = new JSZip();
            inner.file("gesetz.txt", "Synthetisches Testgesetz");
            zip.file("archiv.txt", await inner.generateAsync({ type: "uint8array" }));
          } else {
            zip.file("zweit.txt", "Synthetisches Zweitgesetz");
          }
          return zip.generateAsync({ type: "uint8array" });
        };
        const artifactOf = (bytes: Uint8Array) => ({
          bytes,
          mediaType: "application/zip",
          fileName: "sammlung.zip",
          sourceUrl: null,
          finalUrl: null,
          retrievedAt: now,
          http: { status: null, etag: null, lastModified: null, contentLength: bytes.byteLength },
          sha256: "a".repeat(64),
        });
        const context = { source: manualSource, now, limits };
        const expansion = await expandArchive(artifactOf(await archiveOf(true)), context);
        const nestedSkipped = expansion.skipped.some(
          (entry) => entry.name === "archiv.txt" && entry.reason.includes("verschachtelt"),
        );
        const singleDocument = expansion.entries.length === 1 && expansion.entries[0]?.format === "text";
        let limitEnforced = false;
        try {
          await expandArchive(artifactOf(await archiveOf(false)), context);
        } catch (error) {
          limitEnforced = error instanceof Error && /mehr als 1 Dokumente/.test(error.message);
        }
        const ok = nestedSkipped && singleDocument && limitEnforced;
        return {
          ok,
          message: ok
            ? "Ein umbenanntes Archiv wird an seiner Signatur abgewiesen; die oberste Archivebene bleibt die einzige, und das Dokumentlimit greift vor der Aufnahme weiterer Dateien."
            : "Archivgrenzen-Selbsttest nicht bestanden.",
          details: { nestedSkipped, singleDocument, limitEnforced },
        };
      },
    },
    {
      id: "admin-access",
      label: "Verwaltungszugriff: Dateiprüfung und Bestätigungspflicht",
      kind: "logic",
      run: async () => {
        const jsonOk = validateImportFile({ name: "fassung.json", size: 1024 }).ok;
        const xmlOk = validateImportFile({ name: "fassung.xml", size: 1024 }).ok;
        const executableRejected = !validateImportFile({ name: "fassung.exe", size: 1024 }).ok;
        const synthetic = isSyntheticLegalSource({ sourceKey: "synthetic/legal-corpus/v1" });
        const confirmations = confirmationHints({
          confirmationCodes: ["identity_uncertain"],
          hints: [{
            code: "identity_uncertain",
            severity: "warning",
            message: "Identität prüfen.",
            requiresConfirmation: true,
          }],
        }).length === 1;
        const ok = jsonOk && xmlOk && executableRejected && synthetic && confirmations;
        return {
          ok,
          message: ok
            ? "Dateitypen, synthetische Kennzeichnung und Bestätigungspflicht sind geprüft."
            : "Verwaltungs-Selbsttest nicht bestanden.",
          details: { jsonOk, xmlOk, executableRejected, synthetic, confirmations },
        };
      },
    },
    {
      id: "admin-access-rpc",
      label: "Verwaltungs-RPC liefert Kennzahlen nur an Superadmins",
      kind: "db",
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const overview = await call("legal_corpus_admin_overview");
        const denied = overview.error?.code === "42501";
        const readable = overview.error === null
          && overview.data !== null
          && typeof overview.data === "object"
          && typeof (overview.data as { acts?: unknown }).acts === "number";
        const ok = denied || readable;
        return {
          ok,
          message: ok
            ? denied
              ? "Die Verwaltungs-RPC verweigert regulären Nutzern den Zugriff."
              : "Die Verwaltungs-RPC liefert Superadmins aggregierte Kennzahlen."
            : "Verwaltungs-RPC lieferte ein unerwartetes Ergebnis.",
          details: { denied, readable, error: overview.error?.code ?? null },
        };
      },
    },
    {
      id: "admin-cursor-lists",
      label: "Verwaltungslisten blättern per Cursor und nennen ihre Seitengrenze",
      kind: "db",
      critical: true,
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const [acts, imports, conflicts] = await Promise.all([
          call("legal_corpus_admin_acts", { p_limit: 1 }),
          call("legal_corpus_admin_imports", { p_limit: 1 }),
          call("legal_import_conflicts_list", { p_limit: 1 }),
        ]);
        const responses = [acts, imports, conflicts];
        if (responses.every((response) => response.error?.code === "42501")) {
          return {
            ok: true,
            skipped: "Nur Superadmins können die Seitengrenzen der Verwaltungslisten prüfen.",
            message: "Nur Superadmins können die Seitengrenzen der Verwaltungslisten prüfen.",
          };
        }
        const errors = responses
          .map((response) => response.error?.code)
          .filter((code): code is string => Boolean(code));
        const capOf = (response: { data: unknown }) =>
          response.data && typeof response.data === "object"
            ? Number((response.data as { limit_cap?: unknown }).limit_cap)
            : 0;
        const caps =
          capOf(acts) === 50 && capOf(imports) === 50 && capOf(conflicts) === 100;
        const invalid = await call("legal_corpus_admin_acts", {
          p_limit: 1,
          p_cursor: { title: 1 } as unknown as Record<string, unknown>,
        });
        const invalidRejected = invalid.error?.code === "22023";
        const ok = errors.length === 0 && caps && invalidRejected;
        return {
          ok,
          message: ok
            ? "Rechtsakte, Importe und Prüffälle melden 50/50/100 als harte Seitengrenze; ein typfremder Cursor wird abgelehnt."
            : errors.length > 0
              ? `Verwaltungsliste nicht lesbar: ${errors.join(", ")}`
              : "Seitengrenze oder Cursor-Ablehnung der Verwaltungslisten ist nicht erfüllt.",
          details: {
            caps: {
              acts: capOf(acts),
              imports: capOf(imports),
              conflicts: capOf(conflicts),
            },
            invalidCursorRejected: invalidRejected,
            errors,
          },
        };
      },
    },
    {
      id: "import-preview-analysis",
      label: "Importvorschau weist Struktur, Fassungsdaten und Abweichungen aus",
      kind: "logic",
      run: async () => {
        // Eine Vorschau mit Übernahmeabsicht stammt aus einem geparsten Entwurf.
        // Die synthetische Importfixture liefert genau die Fassungsdaten, die der
        // Assistent vor der Übernahme prüfen muss.
        const analysis = analyzeImportPreview({
          document: legalActImportFixture,
          outline: [
            { label: "§ 1", heading: "Zweck", type: "paragraph", depth: 1, page: null },
            { label: "§ 3", heading: "Geltung", type: "paragraph", depth: 1, page: null },
          ],
          annotations: [{ kind: "toc", text: "Inhalt", page: 1 }],
          identity: null,
          status: "ready",
          today: "2026-03-01",
        });
        const gap = analysis.structure.findings.some((finding) => finding.code === "numbering_gap");
        const unreadable = analysis.deviations.some((finding) => finding.code === "identity_unchecked");
        const counts = analysis.structure.provisions === 3 && analysis.structure.paragraphs === 2;
        const notBlocking = analysis.blocking === false;
        const ok = gap && unreadable && counts && notBlocking;
        return {
          ok,
          message: ok
            ? "Die Vorschau kennzeichnet die Nummernlücke und die fehlende Dublettenprüfung, ohne eine Übernahme zu blockieren."
            : "Die Importvorschau hat Struktur oder Abweichungen nicht wie erwartet ausgewiesen.",
          details: { gap, unreadable, counts, notBlocking },
        };
      },
    },
    {
      id: "quality-workflow",
      label: "Qualitätsdashboard, Konfliktworkflow und anonyme Nutzungszähler",
      kind: "db",
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const quality = await call("legal_corpus_quality_dashboard", { p_days: 365 });
        const conflicts = await call("legal_import_conflicts_list", {
          p_status: "open",
          p_limit: 10,
        });
        const denied =
          quality.error?.code === "42501" && conflicts.error?.code === "42501";
        const qualityShape =
          quality.error === null
          && typeof quality.data === "object"
          && quality.data !== null
          && typeof (quality.data as { counts?: unknown }).counts === "object";
        const conflictShape =
          conflicts.error === null
          && typeof conflicts.data === "object"
          && conflicts.data !== null
          && Array.isArray((conflicts.data as { items?: unknown }).items);
        const ok = denied || (qualityShape && conflictShape);
        return {
          ok,
          message: ok
            ? denied
              ? "Qualitätsdashboard und Konfliktliste verweigern regulären Nutzern den Zugriff."
              : "Qualitätsdashboard und Konfliktliste liefern die erwarteten Kennzahlen und Prüffälle."
            : "Qualitäts- oder Konfliktabfrage lieferte ein unerwartetes Ergebnis.",
          details: {
            denied,
            qualityShape,
            conflictShape,
            qualityError: quality.error?.code ?? null,
            conflictError: conflicts.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "read-contract",
      label: "Read-RPC liefert für unbekannte Fassungen kein erfundenes Ergebnis",
      kind: "db",
      run: async () => {
        const call = (supabase.rpc as unknown as RpcCall).bind(supabase);
        const response = await call("legal_act_version_read", { p_version: crypto.randomUUID() });
        const noError = response.error === null;
        const noData = response.data === null;
        return {
          ok: noError && noData,
          message: noError && noData
            ? "Die Read-RPC bleibt für eine unbekannte Fassung leer und liefert keine scheinbare Gesetzesfassung."
            : "Die Read-RPC liefert für eine unbekannte Fassung ein unerwartetes Ergebnis.",
          details: {
            error: response.error?.code ?? null,
            hasData: response.data !== null,
          },
        };
      },
    },
  ],
};
