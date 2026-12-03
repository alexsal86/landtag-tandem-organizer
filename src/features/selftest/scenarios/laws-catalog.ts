import { supabase } from "@/integrations/supabase/client";
import {
  isLegalActLinkedToOtherLaw,
  lawDraftPayload,
  lawJurisdictionLabel,
  lawLinkedDraftPayload,
  legalActMatchLabel,
  legalActSuggestionQuery,
  normalizeLawCatalogScope,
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
    "Prüft den mandantenbezogenen Gesetzeskatalog über die echten RPCs: Anlage mit serverseitiger Identität, bereinigte Felder und URL-Prüfung, Duplikatsperre je Büro, Revisionskonflikte, Archivierung und Wiederherstellung samt Kollisionsschutz. Dazu kommen die optionale Verknüpfung mit dem öffentlichen Rechtsbestand, die durchsuchbare Auswahl nach Titel, Abkürzung und Rechtsgebiet, explizite statt automatische Trefferübernahme, die begrenzte Katalogliste, die Lesetrennung nach Mandant und die gesperrten direkten Schreibpfade. Zentrale veröffentlichte Vorschriften erscheinen automatisch ohne lokale Kopie; Anpinnen ist eine persönliche, mandantenbezogene Markierung.",
  touches: ["laws", "legal_acts", "law_legal_act_link_events", "law_catalog_pins"],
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
    "Veröffentlichte zentrale Vorschriften erscheinen im Bereich all, central und pinned automatisch, ohne eine laws-Kopie anzulegen; der Bereich tenant bleibt lokal",
    "Anpinnen ist persönlich und mandantenbezogen; angepinnte Treffer stehen oben und das Lösen entfernt die Markierung",
    "Ungültige Katalogbereiche werden serverseitig abgewiesen (22023)",
    "Der Gesetzesdialog bietet Baden-Württemberg, Bund, Europäische Union und Sonstige und weist leere Pflichtfelder sowie unsichere URLs vor dem RPC ab",
    "Die zentrale Auswahl durchsucht Titel, Kurzbezeichnung, amtliche Abkürzung und Rechtsgebiet; Treffer werden erst durch einen ausdrücklichen Klick übernommen",
    "Eine bereits anderweitig im Büro verknüpfte öffentliche Vorschrift wird als solche angezeigt und kann nicht erneut ausgewählt werden",
    "Die Zuordnung bleibt optional; Gesetze ohne veröffentlichte zentrale Fassung bleiben vollständig verwendbar",
    "Änderungen an der Zuordnung werden append-only protokolliert; Wissens- und PARLIS-Bezüge bleiben unberührt",
  ],
  limitations: [
    "Der Server-Selbsttest läuft in einer Untertransaktion und rollt alle Prüfdaten zurück; es bleiben keine Katalogeinträge zurück.",
    "Mandantenübergreifender Zugriff und RLS werden im Szenario lesend geprüft; der vollständige Zwei-Mandanten-Schreibtest liegt im separaten PGlite-Datenbanktest.",
    "Gleichzeitige Schreibvorgänge und ein echter Browserpfad werden nicht geprüft; die Dialogregeln laufen als Logic-Schritt.",
    "Die Schritte prüfen Datenbanklogik und reine Dialogregeln; ein nicht dokumentierter Selbsttestlauf bleibt als 'nicht ausgeführt' ausgewiesen.",
    "Die tatsächliche Zuordnung, Dublettensperre und das Audit-Protokoll werden mit zwei Mandanten und echten Fremdschlüsseln im separaten PGlite-Datenbanktest scripts/test-laws-catalog.mjs geprüft. Der Server-Selbsttest prüft die Such-RPC und die Dialogregeln; er legt keine öffentlichen Rechtsvorschriften an.",
  ],
  writes: [
    {
      table: "law_catalog_pins",
      columns: ["tenant_id", "user_id", "law_id", "legal_act_id", "created_at"],
    },
    {
      table: "laws",
      columns: [
        "tenant_id", "title", "short_title", "jurisdiction", "official_url",
        "description", "legal_act_id", "created_by", "updated_by", "created_at", "updated_at",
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
      id: "central-selection-rules",
      label: "Zentrale Auswahl und Dublettenschutz im Dialog",
      kind: "logic",
      run: async () => {
        const candidate = {
          id: "11111111-1111-4111-8111-111111111111",
          title: "Landesbauordnung",
          short_title: "LBO",
          official_abbreviation: "LBauO",
          jurisdiction: "land",
          official_reference: "GBl. 2026, S. 1",
          source_url: "https://example.test/lbauo",
          published_version_count: 1,
          linked_law_id: null,
          linked_law_title: null,
        };
        const payload = lawLinkedDraftPayload({
          title: "  Bauordnung  ",
          shortTitle: "  BauO  ",
          jurisdiction: "land",
          officialUrl: "",
          description: "",
          legalActId: ` ${candidate.id} `,
        });
        const checks = [
          legalActSuggestionQuery("Landesbauordnung", "LBO") === "Landesbauordnung",
          legalActMatchLabel(candidate, "LBauO") === "Amtliche Abkürzung stimmt überein",
          legalActMatchLabel(candidate, "Baden-Württemberg") === "Treffer im Rechtsgebiet",
          payload.p_legal_act === candidate.id,
          isLegalActLinkedToOtherLaw(candidate, "law-1") === false,
          isLegalActLinkedToOtherLaw(
            { ...candidate, linked_law_id: "law-2", linked_law_title: "Andere Akte" },
            "law-1",
          ) === true,
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln der zentralen Auswahl bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "central-search-read",
      label: "Öffentliche Auswahl ist über die RPC erreichbar",
      kind: "db",
      run: async ctx => {
        const call = (supabase.rpc as unknown as (
          fn: string,
          args?: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).bind(supabase);
        const response = await call("laws_legal_act_search", {
          p_tenant: ctx.tenantId,
          p_query: "__selftest_kein_treffer__",
          p_limit: 5,
        });
        const row = Array.isArray(response.data) && response.data[0]
          ? response.data[0] as { items?: unknown; total_count?: number }
          : null;
        const empty = Array.isArray(row?.items) ? row.items.length : -1;
        return {
          ok: !response.error && row !== null && empty === 0,
          message: !response.error
            ? `Die öffentliche Auswahl ist erreichbar; die synthetische Suche liefert ${empty} Treffer.`
            : response.error.message ?? response.error.code ?? "Die öffentliche Auswahl ist nicht erreichbar.",
          details: {
            error: response.error?.code ?? null,
            items: empty,
            totalCount: row?.total_count ?? null,
          },
        };
      },
    },
    {
      id: "catalog-scope-rules",
      label: "Katalogbereiche und Anpinnen: reine Regeln",
      kind: "logic",
      run: async () => {
        const checks = [
          normalizeLawCatalogScope("all") === "all",
          normalizeLawCatalogScope("pinned") === "pinned",
          normalizeLawCatalogScope("central") === "central",
          normalizeLawCatalogScope("tenant") === "tenant",
          normalizeLawCatalogScope(null) === "all",
          normalizeLawCatalogScope("unbekannt") === "all",
        ];
        return {
          ok: checks.every(Boolean),
          message: `${checks.filter(Boolean).length}/${checks.length} Regeln der Katalogbereiche bestanden.`,
          details: checks,
        };
      },
    },
    {
      id: "central-catalog-selftest",
      label: "Zentrale Sichtbarkeit und Anpinnen prüfen",
      kind: "db",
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
                mode?: string;
                checks?: Record<string, boolean>;
                unverified?: string[];
              })
            : null;
        return {
          ok: result?.ok === true,
          skipped: result?.skipped,
          message:
            result?.ok === true
              ? "Zentrale Vorschriften erscheinen ohne lokale Kopie, die Bereiche sind getrennt und die persönliche Markierung wurde zurückgerollt."
              : (result?.message ?? "Der zentrale Katalog-Selbsttest liefert kein Ergebnis."),
          details: {
            checks: result?.checks,
            unverified: result?.unverified,
          },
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
