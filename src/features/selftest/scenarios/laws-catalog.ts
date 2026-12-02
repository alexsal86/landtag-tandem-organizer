import { supabase } from "@/integrations/supabase/client";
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
    "Prüft den mandantenbezogenen Gesetzeskatalog über die echten RPCs: Anlage mit serverseitiger Identität, bereinigte Felder und URL-Prüfung, Duplikatsperre je Büro, Revisionskonflikte, Archivierung und Wiederherstellung samt Kollisionsschutz. Dazu kommen die Lesetrennung nach Mandant und die gesperrten direkten Schreibpfade.",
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
  ],
  limitations: [
    "Der Server-Selbsttest läuft in einer Untertransaktion und rollt alle Prüfdaten zurück; es bleiben keine Katalogeinträge zurück.",
    "Mandantenübergreifender Zugriff und RLS werden im Szenario lesend geprüft; der vollständige Zwei-Mandanten-Schreibtest liegt im separaten PGlite-Datenbanktest.",
    "Gleichzeitige Schreibvorgänge und ein echter Browserpfad werden nicht geprüft, weil in diesem Auftrag keine UI existiert.",
    "Der Schritt prüft die Datenbanklogik; ein nicht dokumentierter Selbsttestlauf bleibt als 'nicht ausgeführt' ausgewiesen.",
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
        const own = await supabase.from("laws").select("id,tenant_id").eq("tenant_id", ctx.tenantId);
        const foreign = await supabase.from("laws").select("id,tenant_id").eq("tenant_id", crypto.randomUUID());
        const ownScoped = !own.error && (own.data ?? []).every(row => row.tenant_id === ctx.tenantId);
        const foreignEmpty = !foreign.error && (foreign.data ?? []).length === 0;
        return {
          ok: ownScoped && foreignEmpty,
          message: ownScoped && foreignEmpty
            ? "Der Katalog liefert nur Einträge des eigenen Büros; ein fremder Mandant bleibt leer."
            : "Die Lesetrennung des Katalogs entspricht nicht der Mandantenprüfung.",
          details: {
            ownReadable: !own.error,
            ownScoped,
            foreignEmpty,
            ownError: own.error?.code ?? null,
            foreignError: foreign.error?.code ?? null,
          },
        };
      },
    },
  ],
};
