import { supabase } from "@/integrations/supabase/client";
import { lawDetailPath, lawJurisdictionLabel } from "@/features/knowledge/laws/logic";
import { parseLegalWatchlist } from "@/features/knowledge/laws/watch";
import { suggestCurrentMinistries } from "@/features/parlis/ministryAdminModel";
import type { TestScenario } from "../types";

/**
 * Der Gesetzeskatalog zeigt seit der Vereinheitlichung ausschließlich den vom
 * Super-Admin bereitgestellten Rechtsbestand. Büros legen keine eigenen
 * Gesetzestexte mehr an; sie lesen, pinnen und verknüpfen nur noch zentrale
 * Rechtsakte. Schreibabläufe laufen im Server-Selbsttest und werden
 * zurückgerollt.
 */
export const lawsCatalogScenario: TestScenario = {
  id: "laws-catalog",
  title: "Gesetzeskatalog: zentraler Rechtsbestand",
  description:
    "Prüft den vereinheitlichten Gesetzeskatalog über die echten RPCs: Es gibt nur noch den zentral bereitgestellten, veröffentlichten Rechtsbestand; ein Büro kann keinen eigenen Gesetzestext anlegen, muss aber auch nichts kopieren. Die Katalogliste liefert ausschließlich zentrale Akten mit mandantenbezogenen Wissens- und Offen-Zählern, Suche, Limit sowie persönlicher Anpinn- und Beobachtungsmarkierung, die sich auch filtern lässt. Der Server-Selbsttest deckt Anpinnen, Suche, Mandantentrennung und die Wissenszähler ab; ein eigener Schritt belegt, dass die frühere lokale Gesetzestabelle und ihre Anlage-RPCs nicht mehr existieren.",
  touches: [
    "legal_acts",
    "legal_act_topics",
    "legal_act_versions",
    "law_catalog_pins",
    "legal_watchlist",
    "notifications",
    "law_fraktion_notes",
    "law_provision_notes",
    "knowledge_law_links",
    "knowledge_questions",
    "knowledge_question_events",
  ],
  features: [
    "knowledge",
    "legislation",
    "permissions",
    "knowledge.law-topics",
    "knowledge.legal-watchlist",
  ],
  checks: [
    "Ministeriumsvorschläge berücksichtigen nur die laufende Wahlperiode, gespeicherte Ressortzuordnungen und passende Gesetzesthemen",
    "Die Katalogliste liefert ausschließlich veröffentlichte zentrale Rechtsakte mit catalog_kind central und dem aktiven Büro als tenant_id",
    "Die Katalog-RPC begrenzt eine optionale Titelsuche und liefert bei einem synthetischen Begriff keine Treffer; die Oberfläche führt Titel und Wortlaut nicht mehr als getrennte Suchfelder",
    "Wissens- und Offen-Zähler zählen nur aktive Wissensbezüge des eigenen Büros",
    "Anpinnen ist eine persönliche, mandantenbezogene Markierung; angepinnte Akten stehen oben und das Lösen entfernt die Markierung",
    "Beobachtete Akten tragen im Katalog eine persönliche Markierung und lassen sich über den Beobachtet-Filter auf die eigenen Beobachtungen einschränken",
    "Ein fremder Mandant wird von der Katalog-RPC mit 42501 abgewiesen",
    "Die frühere lokale Gesetzestabelle laws und die Anlage-/Änderungs-RPCs laws_create, laws_update, laws_archive und laws_restore existieren nicht mehr",
    "Die Detailroute bleibt direkt verlinkbar; der Geltungsbereich wird einheitlich beschriftet",
    "Der zentrale Katalog-Selbsttest und der Selbsttest der einheitlichen Gesetzesbasis laufen in einer Untertransaktion und rollen alle Prüfdaten zurück",
    "Die Wissensliste zum Gesetz sortiert nach der neuesten Frage bzw. Antwort; ein späteres updated_at verschiebt keinen Eintrag",
    "Norm-Notizen validieren Norm und Fassung serverseitig, sind nicht direkt beschreibbar und bleiben auf das eigene Büro beschränkt",
    "Der Fraktions-Fachvermerk validiert die dauerhafte Norm, ist nicht direkt beschreibbar und wird nur über die Fraktionsaktion für parlamentarische Berater gepflegt",
    "Die aggregierte Corpus-Nutzung liefert nur Zählwerte und Akten, keine Fragetexte, Notizinhalte oder Bürozuordnungen; Suchzahlen beziehen sich auf den angefragten Zeitraum",
    "Der Fraktions-Fachvermerk ist an die dauerhafte Norm gebunden, für verknüpfte Büros lesbar und nur für parlamentarische Berater über eine explizite Fraktionsaktion schreibbar",
    "Die Beobachtungsliste nimmt ausschließlich Akten und Themen an; eine Antwort mit Personen- oder Suchfeldern wird auf die freigegebenen Felder reduziert",
  ],
  limitations: [
    "Der Server-Selbsttest läuft in einer Untertransaktion und rollt alle Prüfdaten zurück; es bleiben keine Markierungen zurück.",
    "Mandantenübergreifender Zugriff wird lesend geprüft; der vollständige Zwei-Mandanten-Schreibtest liegt im separaten PGlite-Datenbanktest scripts/test-laws-catalog.mjs.",
    "Gleichzeitige Schreibvorgänge und ein echter Browserpfad werden nicht geprüft; die Sichtbarkeit der zentralen Liste wird über die RPC geprüft, nicht visuell begutachtet.",
    "Die Bereitstellung selbst erfolgt ausschließlich durch den Super-Admin und ist nicht Teil dieses Szenarios; geprüft wird die Sicht eines Büros auf den veröffentlichten Bestand.",
  ],
  writes: [
    {
      table: "law_catalog_pins",
      columns: ["tenant_id", "user_id", "legal_act_id", "created_at"],
    },
  ],
  steps: [
    {
      id: "law-topic-ministry",
      label: "Zuständigkeit aus Gesetzesthemen der laufenden Wahlperiode vorschlagen",
      kind: "logic",
      run: async () => {
        const { legislature, matches } = suggestCurrentMinistries(["bau", "wohnen"], {
          periods: [{ number: 18, starts_on: null, ends_on: null, is_current: true }],
          sources: [
            { legislature: 17, ressort: "Früheres Bauministerium", requests: 9, suggested_line: "bau" },
            { legislature: 18, ressort: "Ministerium A", requests: 1, suggested_line: "verkehr" },
            { legislature: 18, ressort: "Ministerium B", requests: 1, suggested_line: "bau" },
          ],
          suggestions: [{ legislature: 18, ressort: "Ministerium C", line_id: "wohnen" }],
          assignments: [
            { legislature: 18, ressort: "Ministerium A", line_id: "bau" },
            { legislature: 18, ressort: "Ministerium B", line_id: null },
          ],
          links: [
            { line_id: "bau", topic_id: "bau" },
            { line_id: "bau", topic_id: "wohnen" },
            { line_id: "wohnen", topic_id: "wohnen" },
          ],
        });
        return {
          ok: legislature === 18
            && matches.length === 2
            && matches[0]?.ressort === "Ministerium A"
            && matches[0].topicIds.length === 2
            && matches[1]?.ressort === "Ministerium C"
            && matches[1].topicIds.join() === "wohnen",
          message: "Vorschläge prüfen Wahlperiode, gespeicherte Zuordnungen und die passenden Themen je Ministerium.",
          details: matches,
        };
      },
    },
    {
      id: "detail-rules",
      label: "Detailroute und Geltungsbereich",
      kind: "logic",
      run: async () => {
        const checks = [
          lawDetailPath("11111111-1111-4111-8111-111111111111") ===
            "/wissen/gesetze/11111111-1111-4111-8111-111111111111",
          lawJurisdictionLabel("land") === "Baden-Württemberg",
          lawJurisdictionLabel("bund") === "Bund",
          lawJurisdictionLabel("eu") === "Europäische Union",
          lawJurisdictionLabel("sonstige") === "Sonstige",
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln für Route und Geltungsbereich bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "central-catalog-read",
      label: "Zentrale Katalogliste, optionale Titelsuche und Mandantengrenze lesen",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const page = await call("law_catalog_list", {
          p_tenant: ctx.tenantId,
          p_query: "",
          p_pinned: false,
          p_limit: 5,
        });
        if (page.error) {
          return {
            ok: false,
            message: page.error.message ?? page.error.code ?? "Der zentrale Katalog ist nicht lesbar.",
          };
        }
        const row = Array.isArray(page.data) && page.data[0] && typeof page.data[0] === "object"
          ? page.data[0] as {
              items?: Array<{
                tenant_id?: string;
                catalog_kind?: string;
                legal_act_id?: string | null;
                knowledge_count?: number;
                open_count?: number;
                watched?: unknown;
              }>;
              total_count?: number;
            }
          : null;
        const items = Array.isArray(row?.items) ? row.items : [];
        const bounded = items.length <= 5;
        const centralOnly = items.every(item => item.catalog_kind === "central");
        const scoped = items.every(item => item.tenant_id === ctx.tenantId);
        const hasLegalAct = items.every(item => typeof item.legal_act_id === "string");
        const counts = items.every(item =>
          Number.isFinite(Number(item.knowledge_count)) &&
          Number.isFinite(Number(item.open_count)),
        );
        const empty = await call("law_catalog_list", {
          p_tenant: ctx.tenantId,
          p_query: "__selftest_kein_treffer__",
          p_pinned: false,
          p_limit: 5,
        });
        const emptyRow = Array.isArray(empty.data) && empty.data[0] && typeof empty.data[0] === "object"
          ? empty.data[0] as { total_count?: number }
          : null;
        const searchEmpty = Number(emptyRow?.total_count ?? -1) === 0;
        const foreign = await call("law_catalog_list", {
          p_tenant: crypto.randomUUID(),
          p_query: "",
          p_pinned: false,
          p_limit: 5,
        });
        const foreignDenied = foreign.error?.code === "42501";
        const watchedFiltered = await call("law_catalog_list", {
          p_tenant: ctx.tenantId,
          p_query: "",
          p_pinned: false,
          p_watched: true,
          p_limit: 5,
        });
        const watchedRow = Array.isArray(watchedFiltered.data) &&
          watchedFiltered.data[0] &&
          typeof watchedFiltered.data[0] === "object"
          ? watchedFiltered.data[0] as {
              items?: Array<{ watched?: unknown }>;
              total_count?: number;
            }
          : null;
        const watchedItems = Array.isArray(watchedRow?.items) ? watchedRow.items : [];
        const watchedMarked = items.every(item => typeof item.watched === "boolean");
        const onlyWatched = watchedItems.every(item => item.watched === true);
        const watchedBounded = watchedItems.length <= 5;
        const watchedNarrowed =
          Number(watchedRow?.total_count ?? -1) <= Number(row?.total_count ?? -1);
        const ok =
          !empty.error &&
          !watchedFiltered.error &&
          bounded &&
          centralOnly &&
          scoped &&
          hasLegalAct &&
          counts &&
          searchEmpty &&
          foreignDenied &&
          watchedMarked &&
          onlyWatched &&
          watchedBounded &&
          watchedNarrowed;
        return {
          ok,
          message: ok
            ? "Die Katalogliste liefert nur zentrale Rechtsakte des eigenen Büros, respektiert das Limit, zählt Wissensbezüge, markiert eigene Beobachtungen, filtert auf sie und weist fremde Mandanten ab."
            : "Die zentrale Katalogliste entspricht nicht der Begrenzungs-, Zähl-, Such-, Beobachtungs- oder Mandantenprüfung.",
          details: {
            totalCount: row?.total_count ?? null,
            pageSize: items.length,
            bounded,
            centralOnly,
            scoped,
            hasLegalAct,
            counts,
            searchEmpty,
            foreignDenied,
            foreignError: foreign.error?.code ?? null,
            watchedMarked,
            onlyWatched,
            watchedBounded,
            watchedNarrowed,
            watchedCount: watchedRow?.total_count ?? null,
            watchedError: watchedFiltered.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "central-catalog-cursor",
      label: "Katalogseiten über Cursor blättern und Seitengrenze offenlegen",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const rowOf = (value: unknown) =>
          Array.isArray(value) && value[0] && typeof value[0] === "object"
            ? (value[0] as {
                items?: Array<{ id?: string }>;
                total_count?: number;
                next_cursor?: unknown;
                limit_cap?: unknown;
              })
            : null;
        const first = await call("law_catalog_list", {
          p_tenant: ctx.tenantId,
          p_query: "",
          p_pinned: false,
          p_limit: 2,
        });
        const row = rowOf(first.data);
        const firstIds = (row?.items ?? []).flatMap(item =>
          typeof item.id === "string" ? [item.id] : [],
        );
        const total = Number(row?.total_count ?? 0);
        const bounded = (row?.items?.length ?? 0) <= 2;
        const capTransparent = row?.limit_cap === 50;
        const hasMore = row?.next_cursor != null;
        let overlap = 0;
        let cursorStable: boolean;
        if (hasMore) {
          const next = await call("law_catalog_list", {
            p_tenant: ctx.tenantId,
            p_query: "",
            p_pinned: false,
            p_limit: 2,
            p_cursor: row?.next_cursor,
          });
          const nextIds = (rowOf(next.data)?.items ?? []).flatMap(item =>
            typeof item.id === "string" ? [item.id] : [],
          );
          overlap = nextIds.filter(id => firstIds.includes(id)).length;
          cursorStable = !next.error && overlap === 0;
        } else {
          // Ohne Folgeseite muss die erste Seite die ganze Liste enthalten.
          cursorStable = firstIds.length === total;
        }
        const invalid = await call("law_catalog_list", {
          p_tenant: ctx.tenantId,
          p_query: "",
          p_pinned: false,
          p_limit: 2,
          p_cursor: {},
        });
        const invalidRejected = invalid.error?.code === "22023";
        const ok =
          !first.error &&
          bounded &&
          capTransparent &&
          cursorStable &&
          invalidRejected;
        return {
          ok,
          message: ok
            ? "Die Katalogliste blättert über den Cursor ohne Überschneidung, meldet die Seitengrenze als limit_cap und weist einen ungültigen Cursor ab."
            : "Cursor, Seitengrenze oder Ablehnung eines ungültigen Cursors entsprechen nicht der Erwartung.",
          details: {
            totalCount: row?.total_count ?? null,
            pageSize: row?.items?.length ?? 0,
            bounded,
            capTransparent,
            limitCap: row?.limit_cap ?? null,
            hasMore,
            overlap,
            cursorStable,
            invalidRejected,
            invalidError: invalid.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "central-catalog-selftest",
      label: "Zentrale Sichtbarkeit und Anpinnen prüfen",
      kind: "db",
      critical: true,
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await call("law_catalog_central_selftest", {
          p_tenant: ctx.tenantId,
        });
        if (response.error) {
          return {
            ok: false,
            message:
              response.error.message ??
              response.error.code ??
              "Der zentrale Katalog-Selbsttest ist nicht ausführbar.",
          };
        }
        const result =
          response.data &&
          typeof response.data === "object" &&
          !Array.isArray(response.data)
            ? (response.data as {
                ok?: boolean;
                skipped?: string;
                message?: string;
                checks?: Record<string, boolean>;
                unverified?: string[];
              })
            : null;
        return {
          ok: result?.ok === true,
          skipped: result?.skipped,
          message:
            result?.ok === true
              ? "Zentrale Vorschriften erscheinen ohne lokale Kopie, die Suche und das Anpinnen sind geprüft; die Markierung wurde zurückgerollt."
              : (result?.message ?? "Der zentrale Katalog-Selbsttest liefert kein Ergebnis."),
          details: {
            checks: result?.checks,
            unverified: result?.unverified,
          },
        };
      },
    },
    {
      id: "legal-base-selftest",
      label: "Einheitliche Gesetzesbasis prüfen",
      kind: "db",
      critical: true,
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await call("legal_base_selftest", {
          p_tenant: ctx.tenantId,
        });
        if (response.error) {
          return {
            ok: false,
            message: response.error.message ?? response.error.code ?? "Der Selbsttest der Gesetzesbasis ist nicht ausführbar.",
          };
        }
        const result =
          response.data &&
          typeof response.data === "object" &&
          !Array.isArray(response.data)
            ? (response.data as {
                ok?: boolean;
                skipped?: string;
                message?: string;
                checks?: Record<string, boolean>;
                unverified?: string[];
              })
            : null;
        return {
          ok: result?.ok === true,
          skipped: result?.skipped,
          message:
            result?.ok === true
              ? "Nur der zentrale Rechtsbestand liefert Gesetzestexte, Wissen bleibt im Büro und der lokale Schreibpfad fehlt; alle Prüfdaten wurden zurückgerollt."
              : (result?.message ?? "Der Selbsttest der Gesetzesbasis liefert kein Ergebnis."),
          details: {
            checks: result?.checks,
            unverified: result?.unverified,
          },
        };
      },
    },
    {
      id: "knowledge-ordering-selftest",
      label: "Reihenfolge der Wissensliste prüfen",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await call("law_knowledge_ordering_selftest", {
          p_tenant: ctx.tenantId,
        });
        if (response.error) {
          return {
            ok: false,
            message:
              response.error.message ??
              response.error.code ??
              "Der Sortier-Selbsttest der Wissensliste ist nicht ausführbar.",
          };
        }
        const result =
          response.data && typeof response.data === "object" && !Array.isArray(response.data)
            ? (response.data as {
                ok?: boolean;
                skipped?: string;
                message?: string;
                checks?: Record<string, boolean>;
                unverified?: string[];
              })
            : null;
        return {
          ok: result?.ok === true,
          skipped: result?.skipped,
          message:
            result?.ok === true
              ? "Die Wissensliste führt die neueste Frage bzw. Antwort zuerst; ein späteres updated_at verschiebt keinen Eintrag. Alle Prüfdaten wurden zurückgerollt."
              : (result?.message ?? "Der Sortier-Selbsttest liefert kein Ergebnis."),
          details: {
            checks: result?.checks,
            unverified: result?.unverified,
          },
        };
      },
    },
    {
      id: "faction-note-contract",
      label: "Fraktions-Fachvermerk: Normbindung und Schreibschutz",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const missingNorm = await call("law_fraktion_note_get", {
          p_tenant: ctx.tenantId,
          p_act: crypto.randomUUID(),
          p_provision: crypto.randomUUID(),
        });
        const validatesIdentity = missingNorm.error?.code === "22023";
        const context = await call("law_fraktion_note_context", {
          p_tenant: ctx.tenantId,
        });
        const contextData = (context.data ?? null) as Record<string, unknown> | null;
        const lightweightContext =
          !context.error &&
          contextData !== null &&
          "faction_id" in contextData &&
          "can_write" in contextData &&
          !("note" in contextData) &&
          !("revision" in contextData);

        const direct = await supabase
          .from("law_fraktion_notes" as never)
          .insert({
            fraktion_tenant_id: ctx.tenantId,
            act_id: crypto.randomUUID(),
            provision_id: crypto.randomUUID(),
            body: "Direkter Selbsttest",
            created_by: ctx.userId,
            updated_by: ctx.userId,
          } as never);
        const directDenied = Boolean(direct.error) && direct.data === null;

        const ok = validatesIdentity && lightweightContext && directDenied;
        return {
          ok,
          message: ok
            ? "Der Fraktions-Fachvermerk prüft die dauerhafte Norm serverseitig, liefert einen leichten Sichtbarkeitskontext und sperrt direkte Tabellenschreibzugriffe."
            : "Der Vertrag für den Fraktions-Fachvermerk ist nicht erfüllt.",
          details: {
            validatesIdentity,
            lightweightContext,
            directDenied,
            getError: missingNorm.error?.code ?? null,
            contextError: context.error?.code ?? null,
            directError: direct.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "provision-notes-contract",
      label: "Private Norm-Notizen und aggregierte Nutzung",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const list = await call("law_provision_notes_list", {
          p_tenant: ctx.tenantId,
          p_act: crypto.randomUUID(),
          p_provision: crypto.randomUUID(),
          p_version: null,
        });
        const validatesIdentity = list.error?.code === "22023";

        const direct = await supabase
          .from("law_provision_notes" as never)
          .insert({
            tenant_id: ctx.tenantId,
            act_id: crypto.randomUUID(),
            provision_id: crypto.randomUUID(),
            body: "Direkter Selbsttest",
            created_by: ctx.userId,
            updated_by: ctx.userId,
          } as never);
        const directDenied = Boolean(direct.error) && direct.data === null;

        const usage = await call("legal_corpus_admin_usage", { p_days: 30 });
        const usageRow =
          usage.data && typeof usage.data === "object" && !Array.isArray(usage.data)
            ? (usage.data as {
                totals?: Record<string, unknown>;
                acts?: unknown[];
              })
            : null;
        const aggregateOnly =
          usage.error?.code === "42501" ||
          (Boolean(usageRow?.totals) &&
            Number.isFinite(Number(usageRow?.totals?.questions)) &&
            Number.isFinite(Number(usageRow?.totals?.notes)) &&
            Number.isFinite(Number(usageRow?.totals?.searches)) &&
            Number.isFinite(Number(usageRow?.totals?.failed_searches)) &&
            Number((usageRow as { window_days?: number } | null)?.window_days) === 30 &&
            !JSON.stringify(usageRow).includes("tenant_id") &&
            !JSON.stringify(usageRow).includes("question_title") &&
            !JSON.stringify(usageRow).includes("author_name"));

        const ok = validatesIdentity && directDenied && aggregateOnly;
        return {
          ok,
          message: ok
            ? "Norm-Notizen prüfen Norm und Fassung serverseitig, direkte Schreibzugriffe sind gesperrt und die Nutzungsauswertung liefert nur aggregierte Kennzahlen."
            : "Der Vertrag für Norm-Notizen oder die aggregierte Nutzung ist nicht erfüllt.",
          details: {
            validatesIdentity,
            directDenied,
            aggregateOnly,
            listError: list.error?.code ?? null,
            directError: direct.error?.code ?? null,
            usageError: usage.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "no-local-law-api",
      label: "Lokale Gesetzestabelle und Anlage-RPCs sind entfernt",
      kind: "db",
      run: async () => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const removedRpc = await call("laws_create", {
          p_tenant: crypto.randomUUID(),
          p_title: "Direkter Selbsttest",
          p_short_title: "DIR",
          p_jurisdiction: "land",
          p_description: "",
        });
        const removedList = await call("laws_list", {
          p_tenant: crypto.randomUUID(),
        });
        const table = await supabase.from("laws" as never).select("id").limit(1);
        const rpcGone = Boolean(removedRpc.error) && removedRpc.data === null;
        const listGone = Boolean(removedList.error) && removedList.data === null;
        const tableGone = Boolean(table.error);
        const ok = rpcGone && listGone && tableGone;
        return {
          ok,
          message: ok
            ? "Die lokale Gesetzestabelle und die früheren Katalog-RPCs sind nicht mehr erreichbar; Büros können keinen eigenen Gesetzestext mehr einbringen."
            : "Ein lokaler Gesetzes-Schreibpfad ist noch erreichbar; die Vereinheitlichung ist nicht vollständig.",
          details: {
            rpcGone,
            listGone,
            tableGone,
            createError: removedRpc.error?.code ?? null,
            listError: removedList.error?.code ?? null,
            tableError: table.error?.code ?? null,
          },
        };
      },
    },
    {
      id: "legal-watchlist-targets",
      label: "Beobachtungsliste bleibt auf Akten und Themen beschränkt",
      kind: "logic",
      run: async () => {
        // Die Serverantwort wird feldgenau gelesen. Selbst wenn sie Personen-,
        // Such- oder Follower-Felder enthielte, dürfen diese weder angezeigt
        // noch weitergegeben werden.
        const parsed = parseLegalWatchlist({
          acts: [
            {
              legal_act_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              title: "Beobachtetes Gesetz",
              short_title: "BeobG",
              jurisdiction: "land",
              published_version_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
              published_version_label: "Fassung 2026",
              published_valid_from: "2026-01-01",
              watched_at: "2026-01-02T00:00:00Z",
              user_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
              search_term: "Mietrecht",
              follower_count: 7,
            },
          ],
          topics: [
            {
              topic_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
              label: "Bildung",
              act_count: 2,
              watched_at: "2026-01-02T00:00:00Z",
              user_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            },
          ],
        });
        const serialized = JSON.stringify(parsed);
        const noPersons =
          !serialized.includes("user_id") &&
          !serialized.includes("cccccccc-cccc-4ccc-8ccc-cccccccccccc");
        const noSearch =
          !serialized.includes("Mietrecht") &&
          !serialized.includes("search_term") &&
          !serialized.includes("follower_count");
        const ok =
          parsed.acts.length === 1 &&
          parsed.topics.length === 1 &&
          noPersons &&
          noSearch;
        return {
          ok,
          message: ok
            ? "Die Beobachtungsliste liest nur Akten- und Themenfelder; Personen-, Such- und Follower-Angaben werden verworfen."
            : "Die Beobachtungsliste übernimmt Felder außerhalb von Akten und Themen.",
          details: { parsed, noPersons, noSearch },
        };
      },
    },
  ],
};
