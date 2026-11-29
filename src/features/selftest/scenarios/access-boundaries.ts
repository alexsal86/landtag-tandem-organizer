import { supabase } from "@/integrations/supabase/client";
import { canDecide } from "@/features/appointment-requests/logic";
import { scopeTenantUrl } from "@/integrations/supabase/tenantScopeFetch";
import { resolveTenantMembership, canForceCalendarResync } from "../../../../supabase/functions/_shared/tenant-policy";
import { SELFTEST_PREFIX } from "../runner";
import { describeError, expectFields } from "../verify";
import type { TestScenario } from "../types";

export const accessBoundariesScenario: TestScenario = {
  id: "access-boundaries", title: "Zugriffsschutz (Bürogrenzen und Entscheiderrolle)",
  description: "Prüft Schreibsperren mit der aktuellen Anmeldung und die Entscheidung einer Terminanfrage gemäß der tatsächlichen Rolle.",
  features: ["appointment-requests", "permissions"], touches: ["appointment_requests"],
  checks: ["Fachdatenabfragen werden zentral auf das aktive Büro begrenzt", "Schreibversuch mit fremder Büro-ID scheitert am Client-Schutz oder an RLS", "Unberechtigte Rolle darf nicht entscheiden", "Berechtigte Rolle darf ablehnen", "Matrix-Zugangstoken ist nur für die eigene user_id lesbar"],
  limitations: ["Getestet wird die aktuelle Rolle. Für die vollständige Rollenmatrix mit beiden Testkonten ausführen.", "Lesetrennung zweier existierender Büros erfordert eine separate Testumgebung mit zwei Konten."],
  steps: [
    {
      id: "edge-tenant-role-boundary", label: "Erhöhte Rechte gelten nur im ausgewählten Büro", kind: "logic",
      run: async () => {
        const offices = [{ tenant_id: "office-a", role: "abgeordneter" }, { tenant_id: "office-b", role: "mitarbeiter" }];
        const checks = {
          ambiguousBlocked: resolveTenantMembership(offices) === null,
          foreignBlocked: resolveTenantMembership(offices, "office-c") === null,
          roleIsolated: !canForceCalendarResync(resolveTenantMembership(offices, "office-b")?.role ?? null),
          ownAdminAllowed: canForceCalendarResync(resolveTenantMembership(offices, "office-a")?.role ?? null),
        };
        return { ok: Object.values(checks).every(Boolean), message: "Büroauswahl und Rollenprüfung bleiben isoliert.", details: checks };
      },
    },
    {
      id: "active-tenant-query-guard", label: "Fachdatenabfragen bleiben im aktiven Büro", kind: "logic",
      run: async () => {
        const scope = { userId: "selftest-user", tenantId: "tenant-a" };
        const missing = new URL("https://example.supabase.co/rest/v1/tasks?select=id");
        scopeTenantUrl(missing, "tasks", scope);
        const intersected = new URL("https://example.supabase.co/rest/v1/tasks?tenant_id=in.(tenant-a,tenant-b)");
        scopeTenantUrl(intersected, "tasks", scope);
        const fallback = new URL("https://example.supabase.co/rest/v1/app_settings?or=(tenant_id.eq.tenant-a,tenant_id.is.null)");
        scopeTenantUrl(fallback, "app_settings", scope);
        let foreignBlocked = false;
        try {
          scopeTenantUrl(new URL("https://example.supabase.co/rest/v1/tasks?tenant_id=eq.tenant-b"), "tasks", scope);
        } catch {
          foreignBlocked = true;
        }
        const checks = {
          missing: missing.searchParams.get("tenant_id") === "eq.tenant-a",
          intersected: intersected.searchParams.get("tenant_id") === "eq.tenant-a",
          fallback: fallback.searchParams.get("tenant_id") === null,
          foreignBlocked,
        };
        return { ok: Object.values(checks).every(Boolean), message: "Zentrale Mandantenfilter ergänzen, begrenzen und sperren wie vorgesehen.", details: checks };
      },
    },
    {
      id: "own-matrix-token-only", label: "Matrix-Zugangstoken: nur eigene Zeile lesbar, keine Spalte in profiles", kind: "workflow",
      run: async (ctx) => {
        const credentials = await supabase.from("matrix_credentials").select("user_id").limit(500);
        if (credentials.error) return { ok: false, message: describeError(credentials.error) };
        const foreign = (credentials.data ?? []).filter(row => row.user_id !== ctx.userId).length;
        if (foreign > 0) {
          return { ok: false, message: "Fremde Matrix-Zugangsdaten sind lesbar.", details: { foreign } };
        }
        // Der Token war früher eine Spalte in profiles; ein select('*') zeigt, ob
        // sie zurückkommt – unabhängig von der generierten Typdatei.
        const profiles = await supabase.from("profiles").select("*").limit(20);
        if (profiles.error) return { ok: false, message: describeError(profiles.error) };
        const rows = profiles.data ?? [];
        if (rows.length === 0) return { ok: false, message: "Kein eigenes Profil gefunden – Spalte nicht prüfbar." };
        const leaked = rows.filter(row => Object.prototype.hasOwnProperty.call(row, "matrix_access_token")).length;
        const ok = leaked === 0;
        return {
          ok,
          message: ok
            ? `Nur eigene Matrix-Zugangsdaten lesbar (${credentials.data?.length ?? 0} Zeilen); profiles führt kein Token mehr.`
            : "profiles liefert weiterhin ein Matrix-Token.",
          details: { ownCredentialRows: credentials.data?.length ?? 0, profilesChecked: rows.length, leaked },
        };
      },
    },
    {
      id: "admin-sort-guard", label: "Konfigurationssortierung: Rollenprüfung und Tabellen-Whitelist", kind: "workflow",
      run: async ctx => {
        const [platform, office] = await Promise.all([
          supabase.rpc("is_superadmin", { _user_id: ctx.userId }),
          supabase.rpc("is_tenant_admin", { _user_id: ctx.userId, _tenant_id: ctx.tenantId }),
        ]);
        if (platform.error || office.error) return { ok: false, message: describeError(platform.error ?? office.error) };
        const globalSort = await supabase.rpc("reorder_admin_items", { _tenant_id: ctx.tenantId, _table: "task_statuses", _ids: [] });
        if (platform.data ? Boolean(globalSort.error) : globalSort.error?.code !== "42501") return { ok: false, message: "Globale Stammdaten erfordern Plattformrechte.", details: globalSort.error };
        const result = await supabase.rpc("reorder_admin_items", { _tenant_id: ctx.tenantId, _table: "__selftest_forbidden__", _ids: [] });
        const expectedCode = platform.data || office.data ? "22023" : "42501";
        return { ok: result.error?.code === expectedCode, message: result.error?.code === expectedCode ? "Unzulässige Sortierung vor Schreibzugriff abgewiesen." : "Sortiersperre fehlt.", details: result.error };
      },
    },
    {
      id: "calendar-schedule", label: "Kalenderplan: Minuten, Sommerzeit und Wiederholungsstunde", kind: "workflow",
      run: async () => {
        const cases = [
          ["2026-11-09T05:00:00Z", "2026-11-08 06:30:00"],
          ["2026-11-09T05:30:00Z", "2026-11-09 06:30:00"],
          ["2026-07-09T04:30:00Z", "2026-07-09 06:30:00"],
          ["2026-10-25T01:35:00Z", "2026-10-24 06:30:00"],
        ];
        for (const [now, expected] of cases) {
          const result = await supabase.rpc("calendar_sync_slot", { _now: now, _time: "06:30", _interval: 24, _timezone: "Europe/Berlin" });
          if (result.error || result.data?.replace("T", " ").slice(0, 19) !== expected) return { ok: false, message: "Kalenderplan weicht ab.", details: { now, expected, actual: result.data, error: result.error } };
        }
        return { ok: true, message: "Minuten und Zeitzonen des Kalenderplans korrekt." };
      },
    },
    {
      id: "office-default-template", label: "Meeting-Standardvorlage ist pro Büro eindeutig", kind: "workflow",
      run: async ctx => {
        const result = await supabase.from("meeting_templates").select("id").eq("tenant_id", ctx.tenantId).eq("is_default", true);
        if (result.error) return { ok: false, message: describeError(result.error) };
        return { ok: (result.data?.length ?? 0) <= 1, message: `${result.data?.length ?? 0} Standardvorlagen im aktuellen Büro.` };
      },
    },
    {
      id: "admin-role-guard", label: "Globale Rollenänderung: Plattformrecht und gültige Rolle erforderlich", kind: "workflow",
      run: async (ctx) => {
        const platform = await supabase.rpc("is_superadmin", { _user_id: ctx.userId });
        if (platform.error) return { ok: false, message: describeError(platform.error) };
        // An invalid role is rejected before any write, including for platform admins.
        const result = await supabase.rpc("replace_user_role", {
          _tenant_id: ctx.tenantId, _user_id: ctx.userId, _role: "__selftest_invalid__",
        });
        const expectedCode = platform.data ? "22023" : "42501";
        return { ok: result.error?.code === expectedCode,
          message: result.error?.code === expectedCode ? "Ungültige oder unberechtigte Rollenänderung verweigert." : "Erwartete Rollensperre fehlt.",
          details: { expectedCode, actualCode: result.error?.code } };
      },
    },
    {
      id: "foreign-tenant", label: "Schreiben mit nicht zugehöriger Büro-ID wird verweigert", kind: "workflow",
      run: async (ctx) => {
        const tenantId = crypto.randomUUID();
        const result = await supabase.from("appointment_requests").insert({ tenant_id: tenantId,
          title: `${SELFTEST_PREFIX} Bürogrenze (${ctx.runId})`, requested_date: "2099-01-15" }).select("id").single();
        if (result.data) ctx.trackRecord({ table: "appointment_requests", id: result.data.id });
        const blocked = result.error?.code === "42501" || result.error?.code === "TENANT_SCOPE_CONFLICT";
        return { ok: blocked, message: blocked ? "Client-Schutz oder RLS verweigert den Schreibversuch." : "Erwartete Mandantensperre fehlt.", details: { expectedCodes: ["TENANT_SCOPE_CONFLICT", "42501"], actualCode: result.error?.code } };
      },
    },
    {
      id: "create-request", label: "Eigene Testanfrage für Rollenprüfung anlegen",
      run: async (ctx) => {
        const result = await supabase.from("appointment_requests").insert({ tenant_id: ctx.tenantId,
          title: `${SELFTEST_PREFIX} Rollenprüfung (${ctx.runId})`, requested_date: "2099-01-15" }).select("id").single();
        if (result.error || !result.data) return { ok: false, message: describeError(result.error) };
        ctx.trackRecord({ table: "appointment_requests", id: result.data.id });
        ctx.data.requestId = result.data.id;
        return expectFields("appointment_requests", result.data.id, { status: "open" });
      },
    },
    {
      id: "role-decision", label: "Entscheidungsfunktion respektiert die aktuelle Rolle", kind: "workflow",
      run: async (ctx) => {
        const id = ctx.data.requestId as string;
        const result = await supabase.rpc("decide_appointment_request", { _request_id: id, _decision: "declined" });
        if (canDecide(ctx.role)) {
          if (result.error) return { ok: false, message: describeError(result.error) };
          return expectFields("appointment_requests", id, { status: "declined", decided_by: ctx.userId, appointment_id: null }, "Berechtigte Entscheidung");
        }
        if (!result.error || !/Nur Abgeordnete oder Büroleitung/.test(result.error.message)) return { ok: false, message: "Die erwartete Rollensperre fehlt.", details: result.error };
        return expectFields("appointment_requests", id, { status: "open", decided_by: null, appointment_id: null }, "Nach verweigerter Entscheidung");
      },
    },
  ],
};
