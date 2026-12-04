import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { roleLabel } from "@/features/permissions/catalog";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useAuth } from "@/hooks/useAuth";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { FRAKTION_ROLES, isFraktionRole } from "../../../supabase/functions/_shared/tenant-roles";

export function FraktionWorkspace() {
  const { currentTenant, tenants, switchTenant } = useTenant();
  const { user, signOut } = useAuth();
  const { fraktionRole } = useResolvedUserRole();
  const workspace = useActionPermission("fraktion.workspace.read");
  const read = useActionPermission("fraktion.members.read");
  const manage = useActionPermission("fraktion.members.manage");
  const tenantId = currentTenant?.id;
  const [saving, setSaving] = useState(false);
  const [updateError, setUpdateError] = useState(false);
  const roster = useQuery({
    queryKey: ["fraktion-memberships", tenantId, user?.id],
    enabled: Boolean(tenantId && workspace.allowed && read.allowed),
    queryFn: async () => {
      const { data, error } = await supabase.from("user_tenant_memberships")
        .select("user_id, role, is_active")
        .eq("tenant_id", tenantId!).order("role").order("user_id");
      if (error) throw error;
      return data;
    },
  });

  async function updateMember(userId: string, role: string, active: boolean) {
    if (!tenantId || !manage.allowed || !isFraktionRole(role) || saving) return;
    setSaving(true);
    setUpdateError(false);
    try {
      const { error } = await supabase.rpc("set_fraktion_membership", {
        _tenant_id: tenantId, _user_id: userId, _role: role, _active: active,
      });
      if (error) throw error;
      await roster.refetch();
    } catch {
      setUpdateError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{currentTenant?.name}</h1>
        <div className="flex flex-wrap gap-2">
          {tenants.filter(tenant => tenant.id !== tenantId && tenant.is_active).map(tenant => (
            <Button key={tenant.id} variant="outline" onClick={() => switchTenant(tenant.id)}>{tenant.name}</Button>
          ))}
          <Button variant="outline" onClick={() => void signOut()}>Abmelden</Button>
        </div>
      </header>
      {workspace.isLoading ? <p role="status">Arbeitsbereich wird geladen …</p> :
        workspace.allowed ? (
          <section aria-label="Fraktionsarbeitsbereich" className="space-y-3">
            <p>{roleLabel(fraktionRole)}</p>
            {read.allowed && (
              <>
                <h2 className="text-lg font-medium">Mitgliedschaften</h2>
                {updateError && <p role="alert">Die Mitgliedschaft konnte nicht gespeichert werden.</p>}
                {roster.isError && <p role="alert">Mitgliedschaften konnten nicht geladen werden.</p>}
                {roster.isLoading && <p role="status">Mitgliedschaften werden geladen …</p>}
                <ul className="space-y-2">
                  {roster.data?.map(member => {
                    const editable = manage.allowed && member.user_id !== user?.id
                      && member.role !== "fraktionsgeschaeftsfuehrer";
                    return (
                      <li key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded border p-3">
                        <span className="break-all font-mono text-sm">{member.user_id}</span>
                        {editable ? (
                          <Select value={member.role} disabled={saving}
                            onValueChange={role => void updateMember(member.user_id, role, member.is_active)}>
                            <SelectTrigger aria-label="Rolle der Mitgliedschaft" className="w-56"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {FRAKTION_ROLES.filter(role => role.value !== "fraktionsgeschaeftsfuehrer").map(role => (
                                <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : <span>{roleLabel(member.role)}</span>}
                        {editable ? (
                          <Button variant="outline" disabled={saving}
                            onClick={() => void updateMember(member.user_id, member.role, !member.is_active)}>
                            {member.is_active ? "Deaktivieren" : "Aktivieren"}
                          </Button>
                        ) : <span>{member.is_active ? "Aktiv" : "Inaktiv"}</span>}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        ) : <p role="status">Für diesen Arbeitsbereich fehlt die Freigabe.</p>}
      <PlatformAdministrationLink userId={user?.id} />
    </main>
  );
}

function PlatformAdministrationLink({ userId }: { userId?: string }) {
  const platform = useQuery({
    queryKey: ["fraktion-platform-access", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_superadmin", { _user_id: userId! });
      if (error) throw error;
      return data === true;
    },
  });
  return platform.data ? <Link className="underline" to="/administration">Plattformverwaltung</Link> : null;
}
