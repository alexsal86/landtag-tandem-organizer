import type { Tables } from "@/integrations/supabase/types";
import { FRAKTION_ROLES, isOfficeRole, officeRoleFlags, tenantUserRoles, tenantUserRole } from "../../../../supabase/functions/_shared/tenant-roles";
import { supabase } from "@/integrations/supabase/client";
import { canDecide } from "@/features/appointment-requests/logic";
import { scopeTenantUrl } from "@/integrations/supabase/tenantScopeFetch";
import { resolveTenantMembership, canForceCalendarResync } from "../../../../supabase/functions/_shared/tenant-policy";
import { classifyMatrixLogout, matrixLogoutAllUrl, planMatrixRevocationQueueOutcome, revokeLegacyExposedMatrixAccess, revokeMatrixAccessForUser, shouldDeleteMatrixCredential, type MatrixCredentialRow } from "../../../../supabase/functions/_shared/matrixRevocation";
import { matrixCredentialNeedsReauth, matrixCredentialUsable } from "@/features/privacy/matrixCredentialTrust";
import { canConfirmLegacyRevocation, failedLegacyRevocationOutcomes, legacyRevocationNeedsAttention, legacyRevocationRequest, legacyRevocationResultText, parseLegacyRevocationReport } from "@/features/privacy/legacyMatrixRevocation";
import { GLOBAL_SIGN_OUT_TOKEN_NOTE, runGlobalSignOut } from "@/features/privacy/globalSignOut";
import { mayClearSessionTable, sessionRevocationOutcome, sessionRevocationRequest } from "../../../../supabase/functions/_shared/sessionRevocation";
import { SELFTEST_PREFIX } from "../runner";
import { describeError, expectFields } from "../verify";
import type { TestScenario } from "../types";

export const accessBoundariesScenario: TestScenario = {
  id: "access-boundaries", title: "Zugriffsschutz (Bürogrenzen und Entscheiderrolle)",
  description: "Prüft Schreibsperren mit der aktuellen Anmeldung und die Entscheidung einer Terminanfrage gemäß der tatsächlichen Rolle.",
  features: ["appointment-requests", "permissions", "admin.tenant-topology", "admin.fraktion-roles", "mywork.dashboard"], touches: ["appointment_requests", "fraktion_buero_links"],
  checks: ["Fraktionsaktionen sind im Büro und bei unbekannter Regel gesperrt", "Fraktionsmandanten bleibt die Aufgabenfreigabe verwehrt; im Büro gilt die jeweilige Berechtigungsregel", "Fraktionszuordnungen sind typgerecht, zeitlich eindeutig und der Plattformverwaltung vorbehalten", "Fachdatenabfragen werden zentral auf das aktive Büro begrenzt", "Schreibversuch mit fremder Büro-ID scheitert am Client-Schutz oder an RLS", "Unberechtigte Rolle darf nicht entscheiden", "Berechtigte Rolle darf ablehnen", "Matrix-Zugangstoken ist nur für die eigene user_id lesbar", "Gelesene Matrix-Zugangsdaten liegen nur in Büros mit aktiver Mitgliedschaft", "Ausscheiden meldet den Matrix-Zugang am Homeserver ab, entfernt erst danach die Zeile und wiederholt fehlgeschlagene Sperrungen", "Von allen Geräten abmelden widerruft über das JWT und meldet Erfolg erst nach Bestätigung",         "Altbestand der Matrix-Tokens wird nicht mehr verwendet und kontrolliert widerrufen",         "Die Verwaltung zählt den Altbestand zuerst im Trockenlauf, widerruft erst nach Bestätigung und meldet widerrufene, fehlgeschlagene und verbliebene Zeilen", "Von allen abmelden widerruft serverseitig und beendet danach sofort die lokale Sitzung"],
  limitations: ["Getestet wird die aktuelle Rolle. Für die vollständige Rollenmatrix mit beiden Testkonten ausführen.", "Lesetrennung zweier existierender Büros erfordert eine separate Testumgebung mit zwei Konten."],
  steps: [
    {
      id: "tenant-user-role-type", label: "Benutzeranlage trennt Büro- und Fraktionsrollen", kind: "logic",
      run: async () => {
        const valid = FRAKTION_ROLES.every(({ value }) => tenantUserRole("fraktion",value) === value && tenantUserRole("buero",value) === null)
          && tenantUserRoles("buero").every(({ value }) => tenantUserRole("fraktion",value) === null)
          && tenantUserRoles("fraktion").length === 4
          && tenantUserRole("fraktion",null) === null && tenantUserRole("fraktion","none") === null
          && tenantUserRole("unknown","mitarbeiter") === null
          && tenantUserRole("buero",null) === "mitarbeiter";
        return {ok: valid, message: "Der Zielmandant bestimmt die zulässigen Rollen; Fraktionskonten erhalten keinen Büro-Fallback."};
      },
    },
    {
      id: "fraktion-decisions-release",
      label: "Fraktionsverfahren bleiben bis zur gesonderten Abnahme gesperrt",
      kind: "workflow",
      run: async (ctx) => {
        const { data, error } = await supabase.rpc("fraktion_decision_capabilities", { p_tenant_id: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        if (!data || typeof data !== "object" || Array.isArray(data)) {
          return { ok: false, message: "Die serverseitige Freischaltsperre lieferte keinen gültigen Status." };
        }
        const keys = ["read", "manage", "vote", "cosign", "approve", "finalize"];
        return {
          ok: keys.every(key => data[key] === false),
          message: "Freischaltstatus aller sechs Fraktionsaktionen geprüft. Der Sicherheitsnachweis bleibt separat erforderlich.",
        };
      },
    },

    {
      id: "fraktion-role-separation", label: "Fraktionsrollen geben keine Büroflags und keine Rechte in fremden Mandanten", kind: "workflow",
      run: async (ctx) => {
        const [own, unknown, unknownOffice, officeGate, taskCreate] = await Promise.all([
          supabase.rpc("get_current_tenant_role", { _tenant_id: ctx.tenantId }),
          supabase.rpc("is_tenant_action_allowed", {
            _user_id: ctx.userId, _tenant_id: ctx.tenantId, _action: "fraktion.undefined",
          }),
          supabase.rpc("is_tenant_action_allowed", {
            _user_id: ctx.userId, _tenant_id: ctx.tenantId, _action: "buero.undefined",
          }),
          supabase.rpc("is_tenant_action_allowed", {
            _user_id: ctx.userId, _tenant_id: ctx.tenantId, _action: "fraktion.members.manage",
          }),
          supabase.rpc("is_tenant_action_allowed", {
            _user_id: ctx.userId, _tenant_id: ctx.tenantId, _action: "tasks.create",
          }),
        ]);
        if (own.error || unknown.error || unknownOffice.error || officeGate.error || taskCreate.error) {
          return { ok: false, message: describeError(own.error ?? unknown.error ?? unknownOffice.error ?? officeGate.error ?? taskCreate.error) };
        }
        const officeRole = isOfficeRole(own.data);
        const checks = {
          officeRole,
          unknownDenied: unknown.data === false,
          unknownOfficeDenied: unknownOffice.data === false,
          factionActionDeniedInOffice: officeGate.data === false,
          taskCreateDeniedForFaction: officeRole || taskCreate.data === false,
          noOfficeFallback: FRAKTION_ROLES.every(({ value }) => !isOfficeRole(value))
            && Object.values(officeRoleFlags(null)).every(value => value === false),
        };
        return { ok: Object.values(checks).every(Boolean), message: "Fraktionsrollen und Büroflags bleiben getrennt.", details: checks };
      },
    },
    {
      id: "mywork-new-counts-boundary", label: "Neu-Zähler bleiben beim eigenen Konto im gewählten Büro", kind: "workflow",
      run: async (ctx) => {
        const [own, foreign] = await Promise.all([
          supabase.rpc("get_my_work_new_counts", {
            p_user_id: ctx.userId, p_tenant_id: ctx.tenantId, p_contexts: [],
          }),
          supabase.rpc("get_my_work_new_counts", {
            p_user_id: crypto.randomUUID(), p_tenant_id: ctx.tenantId, p_contexts: [],
          }),
        ]);
        if (own.error) return { ok: false, message: describeError(own.error) };
        return foreign.error?.code === "42501"
          ? { ok: true, message: "Eigenes Konto zugelassen, fremde Konto-ID serverseitig abgewiesen." }
          : { ok: false, message: "Der Server hat die fremde Konto-ID nicht mit 42501 abgewiesen." };
      },
    },
    {
      id: "office-profile-projection", label: "Die Büro-Personenliste liefert die freigegebenen Profilfelder", kind: "workflow",
      run: async (ctx) => {
        const [own, outsider] = await Promise.all([
          supabase.rpc("list_office_profiles", { p_tenant_id: ctx.tenantId, p_user_ids: [ctx.userId] }),
          supabase.rpc("list_office_profiles", { p_tenant_id: ctx.tenantId, p_user_ids: [crypto.randomUUID()] }),
        ]);
        if (own.error || outsider.error) return { ok: false, message: describeError(own.error ?? outsider.error) };
        const fields = ["user_id", "display_name", "avatar_url", "badge_color"];
        const projected = own.data?.[0];
        const ok = own.data?.length === 1 && projected?.user_id === ctx.userId
          && Object.keys(projected).every(key => fields.includes(key))
          && outsider.data?.length === 0;
        return { ok, message: ok ? "Eigenes aktives Mitglied mit freigegebenen Profilfeldern gefunden." : "Die Büro-Personenliste verletzt ihren Projektionsvertrag." };
      },
    },
    {
      id: "fraktion-tenant-topology", label: "Fraktionszuordnungen sind gültig und bleiben in der Plattformverwaltung", kind: "workflow",
      run: async (ctx) => {
        const [platform, tenants, links, activeLinks] = await Promise.all([
          supabase.rpc("is_superadmin", { _user_id: ctx.userId }),
          supabase.from("tenants").select("id, tenant_type, is_active, is_template"),
          supabase.from("fraktion_buero_links").select("id, fraktion_tenant_id, buero_tenant_id"),
          supabase.from("fraktion_buero_aktive_links").select("id, fraktion_tenant_id, buero_tenant_id"),
        ]);
        for (const result of [platform, tenants, links, activeLinks]) {
          if (result.error) return { ok: false, message: describeError(result.error) };
        }
        const visibleTenants = (tenants.data ?? []) as Array<Pick<Tables<"tenants">,
          "id" | "tenant_type" | "is_active" | "is_template">>;
        const byId = new Map(visibleTenants.map(tenant => [tenant.id, tenant]));
        const stored = links.data ?? [];
        const active = activeLinks.data ?? [];
        const storedIds = new Set(stored.map(link => link.id));
        const checks = {
          validTypes: visibleTenants.every(tenant => tenant.tenant_type === "buero" || tenant.tenant_type === "fraktion"),
          singleFraktion: visibleTenants.filter(tenant => tenant.tenant_type === "fraktion").length <= 1,
          platformOnly: platform.data === true || (stored.length === 0 && active.length === 0),
          validEndpoints: stored.every(link => byId.get(link.fraktion_tenant_id)?.tenant_type === "fraktion"
            && byId.get(link.buero_tenant_id)?.tenant_type === "buero"),
          activeEndpoints: active.every(link => {
            const fraktion = byId.get(link.fraktion_tenant_id ?? "");
            const office = byId.get(link.buero_tenant_id ?? "");
            return link.id !== null && storedIds.has(link.id) && fraktion?.is_active === true
              && office?.is_active === true && !office.is_template;
          }),
          oneActiveLinkPerOffice: new Set(active.map(link => link.buero_tenant_id)).size === active.length,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok ? "Sichtbare Mandantentypen und Zuordnungen sind konsistent."
            : "Mandantentypen oder sichtbare Zuordnungen verletzen die Plattformgrenze.",
          details: checks,
        };
      },
    },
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
        // Eine erst nachträglich erfasste Tabelle muss ohne eigenen Filter genauso
        // begrenzt werden; sonst fällt sie still aus dem zentralen Schutz.
        const added = new URL("https://example.supabase.co/rest/v1/appointment_focus_templates?select=id");
        scopeTenantUrl(added, "appointment_focus_templates", scope);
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
          addedTableScoped: added.searchParams.get("tenant_id") === "eq.tenant-a",
          foreignBlocked,
        };
        return { ok: Object.values(checks).every(Boolean), message: "Zentrale Mandantenfilter ergänzen, begrenzen und sperren wie vorgesehen.", details: checks };
      },
    },
    {
      id: "own-matrix-token-only", label: "Matrix-Zugangstoken: nur eigene Zeile lesbar, keine Spalte in profiles", kind: "workflow",
      run: async (ctx) => {
        const credentials = await supabase.from("matrix_credentials").select("user_id, tenant_id").limit(500);
        if (credentials.error) return { ok: false, message: describeError(credentials.error) };
        const credentialRows = credentials.data ?? [];
        const foreign = credentialRows.filter(row => row.user_id !== ctx.userId).length;
        if (foreign > 0) {
          return { ok: false, message: "Fremde Matrix-Zugangsdaten sind lesbar.", details: { foreign } };
        }
        // Lesen setzt eine aktive Mitgliedschaft im Arbeitsbereich der Zeile
        // voraus: Wer ausgeschieden ist, darf den alten Zugang nicht mehr sehen.
        const activeTenants = await supabase.rpc("get_user_tenant_ids", { _user_id: ctx.userId });
        if (activeTenants.error) return { ok: false, message: describeError(activeTenants.error) };
        const active = new Set((activeTenants.data ?? []) as string[]);
        const leftTenants = credentialRows
          .filter(row => !active.has(row.tenant_id as string))
          .map(row => row.tenant_id as string);
        if (leftTenants.length > 0) {
          return { ok: false, message: "Matrix-Zugangsdaten ohne aktive Mitgliedschaft sind lesbar.", details: { leftTenants } };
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
            ? `Nur eigene Matrix-Zugangsdaten lesbar (${credentialRows.length} Zeilen, alle in aktiven Büros); profiles führt kein Token mehr.`
            : "profiles liefert weiterhin ein Matrix-Token.",
          details: { ownCredentialRows: credentialRows.length, activeTenants: active.size, profilesChecked: rows.length, leaked },
        };
      },
    },
    {
      id: "matrix-offboarding-revocation", label: "Ausscheiden sperrt Matrix-Zugänge am Homeserver", kind: "logic",
      run: async () => {
        const url = {
          plain: matrixLogoutAllUrl("https://matrix.org") === "https://matrix.org/_matrix/client/v3/logout/all",
          trailingSlash: matrixLogoutAllUrl("https://matrix.example.org/") === "https://matrix.example.org/_matrix/client/v3/logout/all",
          pathPrefix: matrixLogoutAllUrl("https://example.org/matrix/") === "https://example.org/matrix/_matrix/client/v3/logout/all",
          emptyFallsBack: matrixLogoutAllUrl("") === "https://matrix.org/_matrix/client/v3/logout/all",
          unusableRejected: matrixLogoutAllUrl("ftp://example.org") === null && matrixLogoutAllUrl("keine url") === null,
        };
        const classification = {
          revoked: classifyMatrixLogout({ status: 200 }) === "revoked",
          alreadyInvalid: classifyMatrixLogout({ status: 401, errcode: "M_UNKNOWN_TOKEN" }) === "already_invalid",
          forbidden: classifyMatrixLogout({ status: 403, errcode: "M_FORBIDDEN" }) === "failed",
          serverError: classifyMatrixLogout({ status: 502 }) === "failed",
        };
        const deletion = {
          revoked: shouldDeleteMatrixCredential("revoked"),
          alreadyInvalid: shouldDeleteMatrixCredential("already_invalid"),
          failedKeepsRow: !shouldDeleteMatrixCredential("failed"),
        };
        const rows: MatrixCredentialRow[] = [
          { user_id: "u-selbsttest", tenant_id: "t-buero", matrix_user_id: "@a:b", access_token: "tok-buero", homeserver_url: "https://matrix.org" },
          { user_id: "u-selbsttest", tenant_id: "t-zweit", matrix_user_id: "@a:b", access_token: "tok-zweit", homeserver_url: "https://matrix.org" },
        ];
        const removed: string[] = [];
        const calls: string[] = [];
        const scoped = await revokeMatrixAccessForUser({
          userId: "u-selbsttest", tenantId: "t-buero",
          store: {
            list: async ({ tenantId }) => rows.filter(row => !tenantId || row.tenant_id === tenantId),
            remove: async ({ tenantId }) => { removed.push(tenantId); },
          },
          fetchImpl: (async (input: string | URL | Request, init?: RequestInit) => {
            calls.push(`${String(input)} ${init?.method ?? "GET"} ${new Headers(init?.headers).get("Authorization")}`);
            return new Response("{}", { status: 200 });
          }) as typeof fetch,
        });
        const removedFailed: string[] = [];
        const failedRun = await revokeMatrixAccessForUser({
          userId: "u-selbsttest", tenantId: "t-buero",
          store: {
            list: async () => rows.filter(row => row.tenant_id === "t-buero"),
            remove: async ({ tenantId }) => { removedFailed.push(tenantId); },
          },
          fetchImpl: (async () => { throw new Error("Homeserver nicht erreichbar"); }) as unknown as typeof fetch,
        });
        // Der Scheduler-Lauf schließt die Sperranforderung erst, wenn nichts
        // mehr liegt; ein nicht erreichbarer Homeserver bleibt offen für einen
        // neuen Versuch (statt nur protokolliert zu werden).
        const queue = {
          cleanResolves: planMatrixRevocationQueueOutcome({ report: scoped }).resolve,
          failureStaysOpen: !planMatrixRevocationQueueOutcome({ report: failedRun }).resolve,
          failureNamesReason: (planMatrixRevocationQueueOutcome({ report: failedRun }).error ?? "").includes("Homeserver nicht erreichbar"),
          errorStaysOpen: !planMatrixRevocationQueueOutcome({ error: "Datenbank nicht erreichbar" }).resolve,
        };
        const checks = {
          ...url,
          ...classification,
          ...deletion,
          onlyLeftTenant: scoped.revoked === 1 && scoped.failed === 0 && removed.join(",") === "t-buero",
          tokenFromRow: calls.length === 1 && calls[0].includes("Bearer tok-buero"),
          failedKeepsCredential: failedRun.failed === 1 && failedRun.keptRows === 1 && removedFailed.length === 0,
          ...queue,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Ausscheiden meldet nur den Matrix-Zugang des Arbeitsbereichs am Homeserver ab, entfernt nur gesperrte Zeilen, lässt fehlgeschlagene für einen neuen Versuch liegen und schließt die Sperranforderung erst, wenn nichts mehr offen ist."
            : `Matrix-Sperrung beim Ausscheiden weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, scoped, failedRun, queue },
        };
      },
    },
    {
      id: "legacy-matrix-token-revocation", label: "Altbestand der Matrix-Tokens: nicht verwenden, kontrolliert widerrufen", kind: "logic",
      run: async () => {
        const trust = {
          legacyRejected: !matrixCredentialUsable({ access_token: "tok-alt", legacy_exposed: true }),
          legacyNeedsReauth: matrixCredentialNeedsReauth({ access_token: "tok-alt", legacy_exposed: true }),
          freshUsable: matrixCredentialUsable({ access_token: "tok-neu", legacy_exposed: false }),
        };
        const legacyRows: MatrixCredentialRow[] = [
          { user_id: "u1", tenant_id: "t-a", matrix_user_id: "@a:b", access_token: "tok-alt-a", homeserver_url: "https://matrix.org", legacy_exposed: true },
          { user_id: "u2", tenant_id: "t-b", matrix_user_id: null, access_token: "tok-alt-b", homeserver_url: "https://matrix.org", legacy_exposed: true },
        ];
        let calls = 0;
        const dry = await revokeLegacyExposedMatrixAccess({
          store: { listExposed: async () => legacyRows, remove: async () => { throw new Error("darf nicht löschen"); } },
          fetchImpl: (async () => { calls += 1; return new Response("{}", { status: 200 }); }) as typeof fetch,
        });
        const removed: string[] = [];
        const applied = await revokeLegacyExposedMatrixAccess({
          dryRun: false,
          store: { listExposed: async () => legacyRows, remove: async ({ tenantId }) => { removed.push(tenantId); } },
          fetchImpl: (async () => new Response("{}", { status: 200 })) as typeof fetch,
        });
        const kept = await revokeLegacyExposedMatrixAccess({
          dryRun: false,
          store: { listExposed: async () => legacyRows.slice(0, 1), remove: async () => { throw new Error("darf nicht löschen"); } },
          fetchImpl: (async () => { throw new Error("Homeserver nicht erreichbar"); }) as unknown as typeof fetch,
        });
        const checks = {
          ...trust,
          dryRunOnlyCounts: dry.dryRun && dry.candidates === 2 && calls === 0 && dry.revoked === 0,
          appliedRevokesAndDeletes: !applied.dryRun && applied.revoked === 2 && applied.keptRows === 0 && removed.join(",") === "t-a,t-b",
          failureKeepsRow: kept.failed === 1 && kept.keptRows === 1,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Belastete Alt-Tokens werden nicht mehr verwendet, im Trockenlauf nur gezählt und erst im Lauf nach der Homeserver-Abmeldung entfernt; fehlgeschlagene bleiben für einen neuen Versuch liegen."
            : `Altbestand-Sperrung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, dry, applied, kept },
        };
      },
    },
    {
      id: "legacy-matrix-revocation-flow", label: "Altbestand in der Verwaltung: erst Trockenlauf, dann bestätigter Widerruf mit Ergebnis", kind: "logic",
      run: async () => {
        const dry = parseLegacyRevocationReport({
          candidates: 3, dryRun: true, revoked: 0, alreadyInvalid: 0, failed: 0, keptRows: 3, outcomes: [],
        });
        const empty = parseLegacyRevocationReport({
          candidates: 0, dryRun: true, revoked: 0, alreadyInvalid: 0, failed: 0, keptRows: 0, outcomes: [],
        });
        const applied = parseLegacyRevocationReport({
          candidates: 3, dryRun: false, revoked: 2, alreadyInvalid: 0, failed: 1, keptRows: 1,
          outcomes: [
            { tenantId: "t-a", status: "revoked" },
            { tenantId: "t-b", status: "failed", error: "HTTP 502" },
            { tenantId: "t-c", status: "revoked" },
          ],
        });
        const checks = {
          dryRunCountsOnly: dry !== null && dry.candidates === 3 && dry.dryRun
            && dry.revoked === 0 && dry.keptRows === 3,
          confirmOnlyAfterDryRun: canConfirmLegacyRevocation(dry),
          noConfirmWithoutCandidates: !canConfirmLegacyRevocation(empty),
          noSecondConfirmOnResult: !canConfirmLegacyRevocation(applied),
          requestKeepsDryRunExplicit: legacyRevocationRequest(true).dryRun
            && !legacyRevocationRequest(false).dryRun
            && legacyRevocationRequest(false).action === "revokeLegacyMatrixCredentials",
          resultNamesRevokedFailedKept: applied !== null
            && legacyRevocationResultText(applied) === "2 widerrufen, 1 fehlgeschlagen, 1 Zeile verblieben",
          resultNeedsAttention: applied !== null && legacyRevocationNeedsAttention(applied),
          failureNamesArea: applied !== null
            && failedLegacyRevocationOutcomes(applied)[0]?.error === "HTTP 502",
          malformedRejected: parseLegacyRevocationReport({ dryRun: true }) === null
            && parseLegacyRevocationReport({ candidates: -1, dryRun: true, revoked: 0, alreadyInvalid: 0, failed: 0, keptRows: 0 }) === null,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Die Verwaltung zählt den Matrix-Altbestand zuerst im Trockenlauf, bietet den echten Widerruf nur mit Kandidaten und Bestätigung an und meldet widerrufene, fehlgeschlagene und verbliebene Zeilen samt fehlgeschlagenen Arbeitsbereichen."
            : `Altbestand-Widerruf in der Verwaltung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, dry, empty, applied },
        };
      },
    },
    {
      id: "global-signout-contract", label: "Von allen Geräten abmelden: JWT-Widerruf, Erfolg erst nach Bestätigung", kind: "logic",
      run: async () => {
        const accepted = sessionRevocationRequest("Bearer jwt-123");
        const failed = sessionRevocationOutcome({ message: "invalid JWT: unable to parse" });
        const checks = {
          // Die Benutzer-ID ist kein JWT – genau daran scheiterte der alte Aufruf.
          userIdRejected: !sessionRevocationRequest("8a1c6f6e-5b2d-4f1e-9a3c-7d4b2e1f0c3a").ok,
          missingHeaderRejected: !sessionRevocationRequest(null).ok && !sessionRevocationRequest("Bearer ").ok,
          tokenPassedThrough: accepted.ok && accepted.token === "jwt-123",
          errorIsFailure: failed.ok === false && failed.status === 502,
          successOnlyWithoutError: sessionRevocationOutcome(null).ok,
          sessionTableOnlyAfterRevocation: !mayClearSessionTable(failed) && mayClearSessionTable({ ok: true }),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Der globale Widerruf nutzt das JWT des Aufrufers, weist eine Benutzer-ID ab, meldet Fehler als 502 und räumt die Sitzungstabelle erst nach bestätigtem Widerruf."
            : `Widerruf-Vertrag weicht ab: ${failedChecks.join(", ")}.`,
          details: checks,
        };
      },
    },
    {
      id: "global-signout-local-completion", label: "Von allen abmelden: Widerruf zuerst, dann die eigene Sitzung beenden", kind: "logic",
      run: async () => {
        const order: string[] = [];
        const applied = await runGlobalSignOut({
          revokeSessions: async () => { order.push("revoke"); },
          localSignOut: async () => { order.push("local"); },
          releaseWriteLock: () => { order.push("unlock"); },
        });
        const failedOrder: string[] = [];
        let failure: unknown = null;
        try {
          await runGlobalSignOut({
            revokeSessions: async () => { failedOrder.push("revoke"); throw new Error("Auth-Server nicht erreichbar"); },
            localSignOut: async () => { failedOrder.push("local"); },
            releaseWriteLock: () => { failedOrder.push("unlock"); },
          });
        } catch (error) {
          failure = error;
        }
        const checks = {
          revokeBeforeLocal: order.join(",") === "revoke,local",
          bothStepsReported: applied.revoked && applied.signedOut,
          failureSkipsLocalSignOut: failedOrder.join(",") === "revoke,unlock",
          failureKeepsSessionAndReports: failure instanceof Error
            && failure.message === "Auth-Server nicht erreichbar",
          tokenWindowNamed: GLOBAL_SIGN_OUT_TOKEN_NOTE.includes("bis zu ihrem Ablauf gültig")
            && GLOBAL_SIGN_OUT_TOKEN_NOTE.includes("Erneuerung ist gesperrt"),
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Von allen abmelden widerruft zuerst serverseitig und beendet danach sofort die lokale Sitzung; scheitert der Widerruf, bleibt die Sitzung bestehen und die vorbereitete Schreibsperre wird freigegeben."
            : `Lokaler Abschluss der globalen Abmeldung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, order, failedOrder, failure },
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
