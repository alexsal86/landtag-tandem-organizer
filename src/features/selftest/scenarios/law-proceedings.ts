import { supabase } from "@/integrations/supabase/client";
import {
  LAW_PROCEEDING_RELATIONS,
  chunkLawProceedingTargets,
  clampLawProceedingPageSize,
  hasLawProceedingFilters,
  lawProceedingActionLink,
  lawProceedingTargetKey,
  lawProceedingAssignmentError,
  lawProceedingCreatePayload,
  lawProceedingLegislatureLabel,
  lawProceedingRelationLabel,
  normalizeLawProceedingTargets,
  lawProceedingUpdatePayload,
  normalizeLawDetailTab,
  normalizeLawProceedingRelationType,
  readLawProceedingFilters,
  validateLawProceedingDraft,
} from "@/features/knowledge/laws/proceedings";
import { MAX_LAW_PROCEEDINGS } from "@/features/knowledge/laws/proceedings";
import {
  clampLawChronologyPageSize,
  groupLawChronology,
  hasLawChronologyFilters,
  lawChronologyEventLabel,
  lawChronologyKindLabel,
  lawChronologyQuestionPath,
  normalizeLawChronologyDate,
  normalizeLawChronologyKind,
  readLawChronologyFilters,
} from "@/features/knowledge/laws/chronology";
import type { LawChronologyItem } from "@/features/knowledge/laws/chronology";
import type { TestScenario } from "../types";

/**
 * Die generierten Datenbanktypen werden erst nach der Migration neu erzeugt.
 * Bis dahin liest dieses Szenario die bereits umbenannten Spalten über einen
 * schmalen, explizit typisierten Tabellenzugriff.
 */
type LooseTable = {
  select: (columns: string) => LooseTable;
  eq: (column: string, value: string) => LooseTable;
  limit: (count: number) => Promise<{ data: Array<Record<string, unknown>> | null; error: { code?: string; message?: string } | null }>;
  insert: (row: Record<string, unknown>) => Promise<{ error: { code?: string; message?: string } | null }>;
};
const dbTable = (name: string) =>
  supabase.from(name as never) as unknown as LooseTable;


/**
 * Zuordnung parlamentarischer PARLIS-Vorgänge zu Gesetzen. Die Schreibabläufe
 * laufen im Server-Selbsttest, weil direkte Tabellenschreibzugriffe für
 * authenticated gesperrt sind und die Prüfdaten zurückgerollt werden müssen.
 */
export const lawProceedingsScenario: TestScenario = {
  id: "law-proceedings",
  title: "Vorgangszuordnungen zu Gesetzen",
  description:
    "Prüft die mandantenbezogene Zuordnung parlamentarischer PARLIS-Vorgänge zu zentralen Rechtsakten über die echten RPCs: fachliche Beziehungstypen, getrimmte Angaben, Duplikatsperre je Rechtsakt/Vorgang/Einordnung, Revisionskonflikte, Änderung und Entfernen samt append-only-Verlauf, zusammengesetzte Fremdschlüssel sowie unveränderte PARLIS-Originaldaten. Dazu kommen Reiter- und Filterregeln der Akte, die filterbare Vorgangsliste mit PARLIS-Kopfdaten, die gebündelten Gesetzesbezüge an der PARLIS-Liste, die chronologische Akte aus öffentlichen Vorgängen und internem Wissen sowie die Lesetrennung nach Mandant. Rechtsakte werden ausschließlich zentral bereitgestellt; Büros legen keine eigenen Gesetze mehr an.",
  touches: [
    "law_proceedings",
    "law_proceeding_events",
    "legal_acts",
    "parlis_proceedings",
    "knowledge_questions",
    "knowledge_law_links",
    "knowledge_question_events",
  ],
  features: ["knowledge", "parlis.proceedings", "permissions"],
  checks: [
    "Die fachlichen Beziehungstypen Gesetzentwurf, Änderungsantrag, Parlamentarische Anfrage, Antrag, Stellungnahme, Umsetzung und Evaluation sowie Sonstiger Bezug sind vollständig und eindeutig",
    "Unbekannte Beziehungstypen und ungetrimmte PARLIS-IDs werden abgewiesen; die Vorgangs-ID wird nie normalisiert",
    "law_proceeding_link_create prüft knowledge.write, die Existenz des zentralen Rechtsakts und die Existenz des Vorgangs in der angegebenen Wahlperiode",
    "Ein Vorgang wird je Rechtsakt und Beziehungstyp nur einmal zugeordnet; unterschiedliche Einordnungen bleiben möglich",
    "Normbezug und Notiz werden getrimmt und serverseitig in der Länge begrenzt",
    "law_proceeding_link_update und law_proceeding_link_remove prüfen die erwartete Revision und liefern bei Abweichung PT409",
    "Anlegen, Ändern und Entfernen schreiben einen append-only-Verlauf mit Akteur, Revision und Snapshot",
    "Zusammengesetzte Fremdschlüssel halten Mandant und Rechtsakt sowie Wahlperiode und Vorgang konsistent",
    "Ein archivierter zentraler Rechtsakt behält alle Vorgangszuordnungen; neue Zuordnungen sind gesperrt",
    "PARLIS-Originaldaten werden weder kopiert noch verändert und bleiben für authenticated schreibgeschützt",
    "Direkte INSERT-, UPDATE- und DELETE-Rechte auf law_proceedings und law_proceeding_events sind für authenticated entzogen",
    "law_proceeding_list liefert nur Einträge des eigenen Büros, filtert nach Wahlperiode und Beziehungstyp und begrenzt die Seitengröße auf 1 bis 50",
    "Die Liste liefert unveränderte PARLIS-Kopfdaten, nur Landtag-Dokument-URLs und die Gesamtzahlen für Pagination und Filter",
    "Reiter und Filter der Gesetzesakte werden aus der URL gelesen; ungültige Werte werden verworfen und die Vorgänge erst beim Öffnen des Reiters geladen",
    "Die Zuordnung erfolgt ausschließlich durch eine ausdrückliche Auswahl im Dialog; es gibt keine automatische Zuordnung oder Übernahme von Regierungsantworten",
    "law_proceeding_targets liefert die Bezüge aller sichtbaren Vorgänge eines Blocks in einem Aufruf, nur für den eigenen Mandanten, mit höchstens 200 Zielen",
    "Die PARLIS-Liste zeigt vorhandene Rechtsaktbezüge kompakt, verlinkt in die gefilterte Akte und bietet Bearbeiten und Entfernen direkt am Bezug an; die Zuordnungsaktion ordnet einen oder mehrere zentrale Rechtsakte mit gemeinsamer Einordnung zu",
    "Der Reiter Chronik führt öffentliche PARLIS-Vorgänge, interne Wissenseinträge und ausgewählte Wissensereignisse aus den bestehenden Daten zusammen, ohne eine eigene Timeline-Tabelle anzulegen",
    "Chronikeinträge werden absteigend nach Ereignis- bzw. Dokumentationsdatum sortiert und nach Jahren gruppiert; Wahlperioden erscheinen nur aus expliziten PARLIS-Angaben und werden für internes Wissen nicht erfunden",
    "Unbeantwortete Wissensfragen zählen in der Chronik mit dem Tag ihrer Frage, erscheinen damit in Zeitraumfiltern und werden in den Kennzahlen als offen geführt; ein Wissensstand wird ohne Antwort nicht erfunden",
    "Archivierte Fragen erscheinen wie in Listen und Kennzahlen nicht als offenes Wissen in der Chronik",
    "Ereignis-, Wissensstand-, Rechtsstand- und Erfassungsdatum bleiben getrennt; ein später erfasster historischer Sachverhalt wird nicht nach seinem Erfassungsdatum einsortiert",
    "Die Chronik filtert serverseitig nach Informationsart, Zeitraum und Paragraphenbezug, begrenzt die Seitengröße auf 1 bis 50 und prüft die Leseberechtigung des Mandanten",
    "Öffentliche Dokumente und internes Wissen sind in der Oberfläche über Badge, Farbe und Quellenlink eindeutig unterscheidbar; Originaldokumente und Wissenseinträge sind direkt verlinkt",
  ],
  limitations: [
    "Der Server-Selbsttest läuft in einer Untertransaktion und rollt alle Prüfdaten zurück; es bleiben keine Zuordnungen zurück.",
    "Mandantenübergreifende Schreibversuche, RLS, die zusammengesetzten Fremdschlüssel und die PARLIS-Schreibsperre werden im separaten PGlite-Datenbanktest geprüft.",
    "Gleichzeitige Schreibvorgänge und ein echter Browserpfad werden nicht geprüft; der Reiterwechsel und die mobile Darstellung werden nur über die reinen Regeln und Komponententests abgesichert.",
    "Ohne importierte PARLIS-Vorgänge oder ohne aktives Gesetz überspringt der Server-Selbsttest die Zuordnungsprüfung ausdrücklich.",
    "Die Bedeutung eines Beziehungstyps ist eine fachliche Einordnung, keine Aussage über den amtlichen Verfahrensstatus des Vorgangs.",
  ],
  writes: [
    {
      table: "law_proceedings",
      columns: [
        "tenant_id", "legal_act_id", "legislature", "vorgangs_id", "relation_type",
        "provision_reference", "note", "created_by", "updated_by",
        "created_at", "updated_at", "revision",
      ],
    },
    {
      table: "law_proceeding_events",
      columns: [
        "tenant_id", "link_id", "legal_act_id", "legislature", "vorgangs_id",
        "relation_type", "event_type", "revision", "actor_id", "snapshot",
        "created_at",
      ],
    },
  ],
  steps: [
    {
      id: "relation-rules",
      label: "Beziehungstypen, Eingabeprüfung und RPC-Nutzlast",
      kind: "logic",
      run: async () => {
        const values = LAW_PROCEEDING_RELATIONS.map(relation => relation.value);
        const draft = {
          lawId: " law-1 ",
          legislature: "18",
          vorgangsId: "V-246382",
          relationType: " gesetzentwurf ",
          provisionReference: "  Art. 1  ",
          note: "  Erster Bezug  ",
        };
        const payload = lawProceedingCreatePayload(draft);
        const update = lawProceedingUpdatePayload(draft);
        const errors = validateLawProceedingDraft({
          ...draft,
          lawId: " ",
          legislature: "0",
          vorgangsId: " V-1 ",
          relationType: "erfunden",
        });
        const checks = [
          values.length === 7 && new Set(values).size === 7,
          LAW_PROCEEDING_RELATIONS.every(relation => relation.label.length > 0),
          lawProceedingRelationLabel("umsetzung_evaluation") === "Umsetzung und Evaluation",
          lawProceedingRelationLabel("erfunden") === "Unbekannte Einordnung",
          normalizeLawProceedingRelationType("  antrag ") === "antrag",
          normalizeLawProceedingRelationType("erfunden") === null,
          payload?.p_law === "law-1",
          payload?.p_legislature === 18,
          payload?.p_vorgangs_id === "V-246382",
          payload?.p_relation_type === "gesetzentwurf",
          payload?.p_provision_reference === "Art. 1",
          payload?.p_note === "Erster Bezug",
          update?.p_relation_type === "gesetzentwurf",
          update?.p_provision_reference === "Art. 1",
          errors.lawId !== undefined,
          errors.legislature !== undefined,
          errors.vorgangsId !== undefined,
          errors.relationType !== undefined,
          validateLawProceedingDraft(draft).note === undefined,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für Vorgangszuordnungen bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "law-detail-tabs",
      label: "Reiter, URL-Filter und Zuordnungsrückmeldung",
      kind: "logic",
      run: async () => {
        const filters = readLawProceedingFilters(
          new URLSearchParams(
            "reiter=vorgaenge&wahlperiode=18&beziehung=antrag",
          ),
        );
        const invalid = readLawProceedingFilters(
          new URLSearchParams("wahlperiode=0&beziehung=erfunden"),
        );
        const checks = [
          normalizeLawDetailTab(null) === "fachwissen",
          normalizeLawDetailTab("fachwissen") === "fachwissen",
          normalizeLawDetailTab("vorgaenge") === "vorgaenge",
          normalizeLawDetailTab("unbekannt") === "fachwissen",
          filters.legislature === 18 && filters.relationType === "antrag",
          invalid.legislature === null && invalid.relationType === null,
          hasLawProceedingFilters(filters),
          !hasLawProceedingFilters({ legislature: null, relationType: null }),
          lawProceedingLegislatureLabel(18) === "18. Wahlperiode",
          clampLawProceedingPageSize(999) === 50,
          clampLawProceedingPageSize(0) === 1,
          lawProceedingAssignmentError(
            "Dieser Vorgang ist dem Gesetz bereits mit diesem Beziehungstyp zugeordnet.",
          ).includes("bereits"),
          lawProceedingAssignmentError("Unbekannter Fehler").length > 0,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für Reiter, Filter und Rückmeldungen bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "parlis-law-assign",
      label: "Gebündelte Gesetzesbezüge, Pflege und Zuordnung aus PARLIS",
      kind: "logic",
      run: async () => {
        const targets = [
          { legislature: 18, vorgangs_id: "V-1" },
          { legislature: 18, vorgangs_id: "V-1" },
          { legislature: 17, vorgangs_id: "V-2" },
        ];
        const chunks = chunkLawProceedingTargets(
          Array.from({ length: 205 }, (_, index) => ({
            legislature: 18,
            vorgangs_id: `V-${index + 1}`,
          })),
        );
        const normalized = normalizeLawProceedingTargets(targets);
        const action = lawProceedingActionLink(
          {
            id: "link-1",
            legal_act_id: "law-1",
            legislature: 18,
            vorgangs_id: "V-1",
            relation_type: "gesetzentwurf",
            provision_reference: "Art. 1",
            note: "Intern",
            revision: 4,
            legal_act: {
              id: "law-1",
              title: "Schulgesetz",
              short_title: "SchulG",
              archived_at: null,
            },
          },
          { titel: "Gesetzentwurf Schulgesetz", drucksache: "18/1" },
        );
        const checks = [
          normalized.length === 2,
          normalized[0].vorgangs_id === "V-1",
          chunks.length === 3 && chunks[0].length === 100 && chunks[2].length === 5,
          lawProceedingTargetKey(18, "V-1") === "18:V-1",
          action.id === "link-1" && action.revision === 4,
          action.proceeding.titel === "Gesetzentwurf Schulgesetz",
          action.proceeding.drucksache === "18/1",
          action.legal_act?.short_title === "SchulG",
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für gebündelte Gesetzesbezüge bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "chronology-rules",
      label: "Chronik: Gruppierung, Datumsarten und Filterregeln",
      kind: "logic",
      run: async () => {
        const base: LawChronologyItem = {
          kind: "knowledge",
          id: "knowledge-1",
          event_at: "2025-01-10T09:00:00Z",
          event_date: "2025-01-10",
          knowledge_as_of: "2025-02-01T09:00:00Z",
          legal_as_of: "2024-10-01",
          recorded_at: "2026-08-01T09:00:00Z",
          legislature: null,
          relation_type: null,
          provision_reference: "§ 7",
          note: null,
          title: "Alter Sachverhalt",
          drucksache: null,
          vorgangs_id: null,
          vorgangstyp: null,
          source_url: null,
          question_id: "question-1",
          event_type: null,
          answer_short: "Drei Monate.",
          law: { id: "law-1", title: "Bauordnung", short_title: "BauO" },
        };
        const proceeding: LawChronologyItem = {
          ...base,
          kind: "proceeding",
          id: "link-1",
          event_at: "2026-05-02T00:00:00Z",
          event_date: "2026-05-02",
          knowledge_as_of: null,
          legal_as_of: null,
          recorded_at: "2026-05-03T09:00:00Z",
          legislature: 18,
          relation_type: "gesetzentwurf",
          provision_reference: "Art. 1",
          title: "Gesetzentwurf Bauordnung",
          drucksache: "Drucksache 18/1",
          vorgangs_id: "V-1",
          vorgangstyp: "Gesetzentwurf",
          source_url: "https://www.landtag-bw.de/files/18_1.pdf",
          question_id: null,
        };
        const event: LawChronologyItem = {
          ...base,
          kind: "event",
          id: "event-1",
          event_at: "2026-06-11T09:00:00Z",
          event_date: "2026-06-11",
          event_type: "verified",
          recorded_at: "2026-06-11T09:00:00Z",
        };
        const groups = groupLawChronology([event, proceeding, base]);
        const filters = readLawChronologyFilters(
          new URLSearchParams(
            "reiter=chronik&chronik_art=knowledge&chronik_von=2025-01-01&chronik_bis=2026-12-31&chronik_norm=%C2%A7%207",
          ),
        );
        const invalid = readLawChronologyFilters(
          new URLSearchParams(
            "chronik_art=erfunden&chronik_von=2026-06-01&chronik_bis=2026-05-01&chronik_norm=%01",
          ),
        );
        const checks = [
          normalizeLawDetailTab("chronik") === "chronik",
          normalizeLawChronologyKind("knowledge") === "knowledge",
          normalizeLawChronologyKind("erfunden") === "all",
          normalizeLawChronologyDate("2026-02-28") === "2026-02-28",
          normalizeLawChronologyDate("2026-02-29") === null,
          filters.kind === "knowledge" && filters.provision === "§ 7",
          filters.from === "2025-01-01" && filters.to === "2026-12-31",
          invalid.kind === "all" && invalid.from === "" && invalid.to === "" && invalid.provision === "",
          hasLawChronologyFilters(filters),
          !hasLawChronologyFilters({ kind: "all", from: "", to: "", provision: "" }),
          groups.map(group => group.year).join(",") === "2026,2025",
          groups[0].legislatures.length === 1 && groups[0].legislatures[0] === 18,
          groups[1].legislatures.length === 0,
          groups[1].items[0].event_date === "2025-01-10",
          groups[1].items[0].recorded_at?.startsWith("2026-08-01") === true,
          groups[1].items[0].knowledge_as_of?.startsWith("2025-02-01") === true,
          groups[1].items[0].legal_as_of === "2024-10-01",
          lawChronologyKindLabel("proceeding") === "Öffentlicher Vorgang",
          lawChronologyEventLabel("verified").includes("geprüft"),
          lawChronologyQuestionPath("question-1") === "/wissen?frage=question-1",
          clampLawChronologyPageSize(999) === 50,
          clampLawChronologyPageSize(0) === 1,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für die Gesetzeschronik bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "chronology-read",
      label: "Chronik lesen, filtern und Mandantengrenze prüfen",
      kind: "db",
      run: async ctx => {
        const { data: links, error: linkError } = await dbTable("law_proceedings")
          .select("legal_act_id")
          .eq("tenant_id", ctx.tenantId)
          .limit(1);
        if (linkError) {
          return {
            ok: false,
            message: linkError.message ?? linkError.code ?? "Chronik nicht prüfbar",
          };
        }
        const firstLink = (links ?? [])[0] as { legal_act_id?: string } | undefined;
        const lawId = firstLink?.legal_act_id;
        if (!lawId) {
          return {
            ok: true,
            skipped: "Keine Vorgangszuordnung vorhanden; die Chronik wird ohne Prüfdaten übersprungen.",
            message: "Keine Vorgangszuordnung vorhanden; die Chronik wird ohne Prüfdaten übersprungen.",
          };
        }
        const call = (args: {
          p_tenant: string;
          p_law: string;
          p_kind?: string;
          p_from?: string;
          p_to?: string;
          p_provision?: string;
          p_limit?: number;
        }) =>
          supabase.rpc("law_chronology", args) as unknown as Promise<{
            data: unknown;
            error: { code?: string; message?: string } | null;
          }>;
        const response = await call({
          p_tenant: ctx.tenantId,
          p_law: lawId,
          p_kind: "all",
          p_limit: 2,
        });
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Chronik nicht lesbar",
          };
        }
        const row = Array.isArray(response.data)
          ? response.data[0] as { items?: unknown; total_count?: unknown } | undefined
          : undefined;
        const items = Array.isArray(row?.items)
          ? row.items as Array<Record<string, unknown>>
          : [];
        const total = Number(row?.total_count ?? 0);
        const knowledgeOnly = await call({
          p_tenant: ctx.tenantId,
          p_law: lawId,
          p_kind: "knowledge",
          p_limit: 50,
        });
        const knowledgeRow = Array.isArray(knowledgeOnly.data)
          ? knowledgeOnly.data[0] as { items?: unknown } | undefined
          : undefined;
        const knowledgeItems = Array.isArray(knowledgeRow?.items)
          ? knowledgeRow.items as Array<Record<string, unknown>>
          : [];
        const invalidKind = await call({
          p_tenant: ctx.tenantId,
          p_law: lawId,
          p_kind: "erfunden",
          p_limit: 20,
        });
        const foreign = await call({
          p_tenant: crypto.randomUUID(),
          p_law: lawId,
          p_kind: "all",
          p_limit: 20,
        });
        const checks = [
          items.length <= 2,
          total >= items.length,
          items.every(item => item.kind === "proceeding" || item.kind === "knowledge" || item.kind === "event"),
          items.every(item => item.legal_act_id === lawId),
          items
            .filter(item => item.kind !== "proceeding")
            .every(item => item.legislature === null),
          !knowledgeOnly.error,
          knowledgeItems.every(item => item.kind === "knowledge"),
          invalidKind.error?.code === "22023",
          foreign.error?.code === "42501",
        ];
        return {
          ok: checks.every(Boolean),
          message: checks.every(Boolean)
            ? "Die Chronik liefert begrenzte Seiten, filtert nach Informationsart und trennt Mandanten; internes Wissen trägt keine erfundene Wahlperiode."
            : "Die Chronik entspricht nicht der begrenzten, filterbaren und mandantengetrennten Lese-API.",
          details: {
            checks,
            itemCount: items.length,
            totalCount: total,
            knowledgeCount: knowledgeItems.length,
            invalidKindError: invalidKind.error?.code ?? null,
            foreignError: foreign.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "proceedings-lifecycle",
      label: "Zuordnen, ändern, entfernen, archivieren und Verlauf prüfen",
      kind: "db",
      critical: true,
      run: async ctx => {
        const callSelftest = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await callSelftest("law_proceedings_selftest", {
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
            ? result.skipped ?? "Anlegen, Duplikate, Beziehungstypen, Revision, Entfernen, Verlauf und Archivierung sind geprüft; die Daten wurden zurückgerollt."
            : result?.message ?? "Der Server-Selbsttest liefert kein Ergebnis.",
          details: {
            checks: result?.checks,
            unverified: result?.unverified,
          },
        };
      },
    },
    {
      id: "tenant-read-scope",
      label: "Lesen bleibt auf das eigene Büro begrenzt; direkte Schreibpfade sind gesperrt",
      kind: "db",
      run: async ctx => {
        const own = await dbTable("law_proceedings")
          .select("id,tenant_id,legislature,vorgangs_id,relation_type")
          .eq("tenant_id", ctx.tenantId)
          .limit(MAX_LAW_PROCEEDINGS);
        const foreign = await dbTable("law_proceedings")
          .select("id,tenant_id")
          .eq("tenant_id", crypto.randomUUID())
          .limit(MAX_LAW_PROCEEDINGS);
        const ownEvents = await dbTable("law_proceeding_events")
          .select("id,tenant_id")
          .eq("tenant_id", ctx.tenantId)
          .limit(MAX_LAW_PROCEEDINGS);
        const direct = await dbTable("law_proceedings").insert({
          tenant_id: ctx.tenantId,
          legal_act_id: crypto.randomUUID(),
          legislature: 18,
          vorgangs_id: "V-SELFTEST",
          relation_type: "antrag",
          created_by: ctx.userId,
          updated_by: ctx.userId,
        });
        const ownScoped = !own.error
          && (own.data ?? []).every(row => row.tenant_id === ctx.tenantId)
          && (own.data ?? []).length <= MAX_LAW_PROCEEDINGS;
        const foreignEmpty = !foreign.error && (foreign.data ?? []).length === 0;
        const eventsScoped = !ownEvents.error
          && (ownEvents.data ?? []).every(row => row.tenant_id === ctx.tenantId);
        const writeDenied = direct.error?.code === "42501";
        return {
          ok: ownScoped && foreignEmpty && eventsScoped && writeDenied,
          message: ownScoped && foreignEmpty && eventsScoped && writeDenied
            ? "Vorgangszuordnungen und Verlauf liefern nur Einträge des eigenen Büros; ein fremder Mandant bleibt leer und direkte Inserts sind gesperrt."
            : "Lesetrennung oder Schreibsperre der Vorgangszuordnungen entspricht nicht der Mandantenprüfung.",
          details: {
            ownReadable: !own.error,
            ownScoped,
            foreignEmpty,
            eventsScoped,
            writeDenied,
            ownError: own.error?.code ?? null,
            foreignError: foreign.error?.code ?? null,
            eventsError: ownEvents.error?.code ?? null,
            writeError: direct.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "proceeding-targets",
      label: "Gebündelte Gesetzesbezüge für PARLIS-Vorgänge lesen",
      kind: "db",
      run: async ctx => {
        const { data: ownLinks, error: linkError } = await dbTable("law_proceedings")
          .select("id,legal_act_id,legislature,vorgangs_id,provision_reference,note")
          .eq("tenant_id", ctx.tenantId)
          .limit(1);
        if (linkError) {
          return {
            ok: false,
            message: linkError.message ?? linkError.code ?? "Gesetzesbezüge nicht prüfbar",
          };
        }
        const link = (ownLinks ?? [])[0] as
          | {
              id: string;
              legal_act_id: string;
              legislature: number;
              vorgangs_id: string;
              provision_reference: string | null;
              note: string | null;
            }
          | undefined;
        if (!link) {
          return {
            ok: true,
            message: "Noch keine Vorgangszuordnung im Büro; die gebündelten Bezüge werden ausdrücklich übersprungen.",
          };
        }
        const callTargets = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const page = await callTargets("law_proceeding_targets", {
          p_tenant: ctx.tenantId,
          p_targets: [
            { legislature: link.legislature, vorgangs_id: link.vorgangs_id },
          ],
        });
        if (page.error) {
          return {
            ok: false,
            message: page.error.message ?? page.error.code ?? "Gesetzesbezüge nicht lesbar",
          };
        }
        const items = (Array.isArray(page.data) ? page.data : []) as Array<{
          id?: string;
          legal_act_id?: string;
          legislature?: number;
          vorgangs_id?: string;
          provision_reference?: string | null;
          note?: string | null;
          legal_act?: { id?: string; short_title?: string; archived_at?: unknown };
        }>;
        const own = items.find(item => item.id === link.id);
        const containsOwn = Boolean(
          own &&
            own.legal_act_id === link.legal_act_id &&
            own.legal_act?.id === link.legal_act_id &&
            own.legislature === link.legislature &&
            own.provision_reference === link.provision_reference &&
            own.note === link.note,
        );
        const foreign = await callTargets("law_proceeding_targets", {
          p_tenant: ctx.tenantId,
          p_targets: [
            {
              legislature: link.legislature,
              vorgangs_id: `SELFTEST-${crypto.randomUUID()}`,
            },
          ],
        });
        const foreignEmpty = !foreign.error && Array.isArray(foreign.data) && foreign.data.length === 0;
        const invalid = await callTargets("law_proceeding_targets", {
          p_tenant: ctx.tenantId,
          p_targets: { legislature: link.legislature },
        });
        const invalidRejected = invalid.error?.code === "22023";
        const ok = containsOwn && foreignEmpty && invalidRejected;
        return {
          ok,
          message: ok
            ? "Die gebündelten Bezüge liefern den eigenen Gesetzesbezug in einem Aufruf, unbekannte Vorgänge leer und ungültige Ziele mit 22023."
            : "Die gebündelten Gesetzesbezüge entsprechen nicht der Mandanten-, Ziel- oder Validierungsprüfung.",
          details: { containsOwn, foreignEmpty, invalidRejected, count: items.length },
        };
      },
    },
    {
      id: "proceeding-read",
      label: "Filterbare Vorgangsliste über law_proceeding_list lesen",
      kind: "db",
      run: async ctx => {
        const { data: ownLinks, error: linkError } = await dbTable("law_proceedings")
          .select("legal_act_id,legislature,relation_type")
          .eq("tenant_id", ctx.tenantId)
          .limit(1);
        if (linkError) {
          return {
            ok: false,
            message: linkError.message ?? linkError.code ?? "Vorgangsliste nicht prüfbar",
          };
        }
        const link = (ownLinks ?? [])[0] as
          | { legal_act_id: string; legislature: number; relation_type: string }
          | undefined;
        if (!link) {
          return {
            ok: true,
            message: "Noch keine Vorgangszuordnung im Büro; die Vorgangsliste wird ausdrücklich übersprungen.",
          };
        }
        const callList = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const page = await callList("law_proceeding_list", {
          p_tenant: ctx.tenantId,
          p_law: link.legal_act_id,
          p_legislature: link.legislature,
          p_relation_type: link.relation_type,
          p_limit: 1,
        });
        if (page.error) {
          return {
            ok: false,
            message: page.error.message ?? page.error.code ?? "Vorgangsliste nicht lesbar",
          };
        }
        const row = (Array.isArray(page.data) ? page.data[0] : null) as {
          items?: unknown;
          total_count?: unknown;
        } | null;
        const items = Array.isArray(row?.items)
          ? row.items as Array<{
              legal_act_id?: string;
              legislature?: number;
              relation_type?: string;
              proceeding?: { titel?: unknown; drucksache?: unknown; vorgangstyp?: unknown; url?: unknown };
            }>
          : [];
        const item = items[0];
        const bounded = items.length === 1;
        const filtered = items.every(entry =>
          entry.legal_act_id === link.legal_act_id
          && entry.legislature === link.legislature
          && entry.relation_type === link.relation_type,
        );
        const total = Number(row?.total_count ?? 0) >= 1;
        const parlis = typeof item?.proceeding?.titel === "string"
          && typeof item.proceeding.drucksache === "string"
          && typeof item.proceeding.vorgangstyp === "string";
        const url = item?.proceeding?.url;
        const safeUrl = url === null
          || (typeof url === "string" && url.startsWith("https://www.landtag-bw.de/"));
        const foreign = await callList("law_proceeding_list", {
          p_tenant: ctx.tenantId,
          p_law: crypto.randomUUID(),
        });
        const foreignDenied = foreign.error?.code === "42501";
        const ok = bounded && filtered && total && parlis && safeUrl && foreignDenied;
        return {
          ok,
          message: ok
            ? "Die Vorgangsliste filtert nach Wahlperiode und Beziehungstyp, bleibt begrenzt, liefert unveränderte PARLIS-Kopfdaten mit sicheren Dokument-URLs und weist fremde Gesetze ab."
            : "Die Vorgangsliste entspricht nicht der Filter-, Begrenzungs-, PARLIS- oder Zugriffsprüfung.",
          details: {
            pageSize: items.length,
            bounded,
            filtered,
            total,
            parlis,
            safeUrl,
            foreignDenied,
            foreignError: foreign.error?.code ?? null,
          },
        };
      },
    },
  ],
};
