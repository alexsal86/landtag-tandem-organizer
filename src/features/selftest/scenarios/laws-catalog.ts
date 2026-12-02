import { supabase } from "@/integrations/supabase/client";
import {
  lawDraftPayload,
  lawJurisdictionLabel,
  validateLawDraft,
} from "@/features/knowledge/laws/logic";
import type { TestScenario } from "../types";

/**
 * Gesetzeskatalog: Die Schreibabläufe laufen im Server-Selbsttest, weil direkte
 * Tabellenschreibzugriffe für authenticated gesperrt sind und die Prüfdaten am
 * Ende zurückgerollt werden müssen.
 */
export const lawsCatalogScenario: TestScenario = {
  id: "laws-catalog",
  title: "Gesetzeskatalog",
  description:
    "Prüft den mandantenbezogenen Gesetzeskatalog über die echten RPCs: Anlage mit serverseitiger Identität, bereinigte Felder und URL-Prüfung, Duplikatsperre je Büro, Revisionskonflikte, Archivierung und Wiederherstellung samt Kollisionsschutz. Dazu kommen die Geltungsbereiche und Eingabeprüfung des Gesetzesdialogs, die begrenzte Katalogliste, die Lesetrennung nach Mandant und die gesperrten direkten Schreibpfade.",
  touches: ["laws"],
  features: ["knowledge", "legislation", "permissions"],
  checks: [
    "laws_create übernimmt Titel, Kurzbezeichnung, Zuständigkeit, URL und Beschreibung bereinigt und setzt created_by/updated_by aus der Sitzung",
    "Eine aktive Kurzbezeichnung ist je Mandant eindeutig; Groß-/Kleinschreibung und Leerzeichen werden normalisiert (23505)",
    "Unsichere oder zu lange URLs, leere Titel und ungültige Zuständigkeiten werden abgewiesen (22023)",
    "laws_update, laws_archive und laws_restore prüfen die erwartete Revision und liefern bei Abweichung PT409",
    "Archivierte Einträge sind nicht änderbar und geben ihre Kurzbezeichnung für neue aktive Einträge frei",
    "Die Wiederherstellung wird bei belegter Kurzbezeichnung abgewiesen (23505); nach Freigabe gelingt sie",
    "Direkte INSERT-, UPDATE- und DELETE-Rechte auf laws sind für authenticated entzogen",
    "Die begrenzte Katalogliste liefert nur eigene Einträge, respektiert das Limit und weist fremde Mandanten ab",
    "Der Gesetzesdialog bietet Baden-Württemberg, Bund, Europäische Union und Sonstige und weist leere Pflichtfelder sowie unsichere URLs vor dem RPC ab",
  ],
  limitations: [
    "Der Server-Selbsttest läuft in einer Untertransaktion und rollt alle Prüfdaten zurück; es bleiben keine Katalogeinträge zurück.",
    "Mandantenübergreifender Zugriff und RLS werden im Szenario lesend geprüft; der vollständige Zwei-Mandanten-Schreibtest liegt im separaten PGlite-Datenbanktest.",
    "Gleichzeitige Schreibvorgänge und ein echter Browserpfad werden nicht geprüft; die Dialogregeln laufen als Logic-Schritt.",
    "Die Schritte prüfen Datenbanklogik und reine Dialogregeln; ein nicht dokumentierter Selbsttestlauf bleibt als 'nicht ausgeführt' ausgewiesen.",
  ],
  writes: [
    {
      table: "laws",
      columns: [
        "tenant_id", "title", "short_title", "jurisdiction", "official_url",
        "description", "created_by", "updated_by", "created_at", "updated_at",
        "archived_at", "archived_by", "revision",
      ],
    },
  ],
  steps: [
    {
      id: "editor-rules",
      label: "Gesetzesdialog: Geltungsbereiche und Eingabeprüfung",
      kind: "logic",
      run: async () => {
        const draft = {
          title: "  Bauordnung  ",
          shortTitle: "  BauO  ",
          jurisdiction: "bund",
          officialUrl: "  https://example.test/bauo  ",
          description: "  Regelt Bauvorhaben.  ",
        };
        const errors = validateLawDraft(draft);
        const missing = validateLawDraft({
          ...draft,
          title: "   ",
          shortTitle: " ",
        });
        const unsafe = validateLawDraft({
          ...draft,
          officialUrl: "javascript:alert(1)",
        });
        const payload = lawDraftPayload(draft);
        const checks = [
          Object.keys(errors).length === 0,
          missing.title !== undefined,
          missing.shortTitle !== undefined,
          unsafe.officialUrl !== undefined,
          lawJurisdictionLabel("land") === "Baden-Württemberg",
          lawJurisdictionLabel("bund") === "Bund",
          lawJurisdictionLabel("eu") === "Europäische Union",
          lawJurisdictionLabel("sonstige") === "Sonstige",
          payload.p_title === "Bauordnung",
          payload.p_short_title === "BauO",
          payload.p_official_url === "https://example.test/bauo",
          payload.p_description === "Regelt Bauvorhaben.",
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Dialogregeln bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "catalog-lifecycle",
      label: "Katalog anlegen, ändern, archivieren und wiederherstellen",
      kind: "db",
      critical: true,
      run: async ctx => {
        // Gebunden aufrufen: supabase.rpc ist eine Methode und greift auf this.rest zu.
        const callSelftest = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await callSelftest("laws_selftest", { p_tenant: ctx.tenantId });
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
            ? result.skipped ?? "Anlage, Duplikat, URL-Prüfung, Revision, Archivierung und Wiederherstellung sind geprüft; die Daten wurden zurückgerollt."
            : result?.message ?? "Der Server-Selbsttest liefert kein Ergebnis.",
          details: result?.checks,
        };
      },
    },
    {
      id: "tenant-read-scope",
      label: "Lesen bleibt auf das eigene Büro begrenzt",
      kind: "db",
      run: async ctx => {
        // Direkte Tabellenabfragen filtert der Client-Guard auf das aktive Büro;
        // ein fremder Mandantenfilter endete deshalb schon im Browser
        // (TENANT_SCOPE_CONFLICT) und der Server wurde nie gefragt. Die
        // Serverentscheidung zeigt nur der Lesepfad `laws_list`: eigene p_tenant
        // liefert Zeilen, eine fremde wird mit 42501 abgewiesen.
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const own = await supabase.from("laws").select("id,tenant_id").eq("tenant_id", ctx.tenantId);
        const ownList = await call("laws_list", {
          p_tenant: ctx.tenantId, p_query: "", p_archived: "all", p_limit: 5, p_offset: 0,
        });
        const foreignList = await call("laws_list", {
          p_tenant: crypto.randomUUID(), p_query: "", p_archived: "all", p_limit: 5, p_offset: 0,
        });
        const ownRows = (own.data ?? []).filter(row => row.tenant_id === ctx.tenantId);
        const ownItems = (ownList.data as Array<{ items?: unknown }> | null)?.[0]?.items;
        const ownScoped = !own.error && ownRows.length === (own.data ?? []).length;
        const ownListed = !ownList.error && Array.isArray(ownItems);
        const foreignDenied = foreignList.error?.code === "42501";
        const ok = ownScoped && ownListed && foreignDenied;
        return {
          ok,
          message: ok
            ? "Der Katalog liefert nur Einträge des eigenen Büros; ein fremder Mandant wird vom Server abgewiesen."
            : "Die Lesetrennung des Katalogs entspricht nicht der Mandantenprüfung.",
          details: {
            ownReadable: !own.error,
            ownScoped,
            ownListed,
            foreignDenied,
            ownError: own.error?.code ?? null,
            foreignError: foreignList.error?.code ?? null,
            // Die tatsächlichen Codes bleiben am Prüfpunkt sichtbar, damit ein
            // Restfehler ohne neuen Lauf benannt werden kann.
            errors: { own: own.error?.code ?? ownList.error?.code, foreign: foreignList.error?.code },
          },
        };
      },
    },
    {
      id: "bounded-list-read",
      label: "Begrenzte Katalogliste und Suche prüfen",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const own = await call("laws_list", {
          p_tenant: ctx.tenantId,
          p_query: "",
          p_archived: "all",
          p_limit: 5,
          p_offset: 0,
        });
        const row = Array.isArray(own.data) && own.data[0] && typeof own.data[0] === "object"
          ? own.data[0] as { items?: Array<{ tenant_id?: string }>; total_count?: number }
          : null;
        const items = Array.isArray(row?.items) ? row.items : [];
        const bounded = items.length <= 5;
        const ownScoped = items.every(item => item.tenant_id === ctx.tenantId);
        const search = await call("laws_list", {
          p_tenant: ctx.tenantId,
          p_query: "__selftest_kein_treffer__",
          p_archived: "all",
          p_limit: 5,
          p_offset: 0,
        });
        const searchRow = Array.isArray(search.data) && search.data[0] && typeof search.data[0] === "object"
          ? search.data[0] as { total_count?: number }
          : null;
        const searchEmpty = Number(searchRow?.total_count ?? -1) === 0;
        const foreign = await call("laws_list", {
          p_tenant: crypto.randomUUID(),
          p_query: "",
          p_archived: "all",
          p_limit: 5,
          p_offset: 0,
        });
        const foreignDenied = foreign.error?.code === "42501";
        return {
          ok: !own.error && bounded && ownScoped && searchEmpty && foreignDenied,
          message: !own.error && bounded && ownScoped && searchEmpty && foreignDenied
            ? "Die begrenzte Katalogliste liefert nur eigene Einträge, respektiert das Limit und weist fremde Mandanten ab."
            : "Die begrenzte Katalogliste entspricht nicht der Mandanten- oder Suchprüfung.",
          details: {
            ownError: own.error?.code ?? null,
            totalCount: row?.total_count ?? null,
            pageSize: items.length,
            bounded,
            ownScoped,
            searchEmpty,
            foreignDenied,
          },
        };
      },
    },
  ],
};
