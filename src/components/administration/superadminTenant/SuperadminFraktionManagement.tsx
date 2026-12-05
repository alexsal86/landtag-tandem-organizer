import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { notify } from "@/lib/notify";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Landmark, Link2, Plus, Unlink, UserMinus } from "lucide-react";
import { FRAKTION_DISPLAY_ROLES, FRAKTION_ROLES, isFraktionRole } from "../../../../supabase/functions/_shared/tenant-roles";
import type { TenantWithStats, UserWithTenants } from "./constants";

interface Props {
  tenants: TenantWithStats[];
  allUsers: UserWithTenants[];
  onChanged: () => void;
  onCreateFraktion: () => void;
  onCreateUser: (tenantId: string) => void;
}

interface BueroLink { id: string; buero_tenant_id: string; valid_from: string }

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Aktion fehlgeschlagen");

export function SuperadminFraktionManagement({ tenants, allUsers, onChanged, onCreateFraktion, onCreateUser }: Props) {
  const fraktion = tenants.find((t) => t.tenant_type === "fraktion") ?? null;
  const bueros = tenants.filter((t) => t.tenant_type === "buero");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [links, setLinks] = useState<BueroLink[]>([]);
  const [newBuero, setNewBuero] = useState("");
  const [newUser, setNewUser] = useState("");
  const [newRole, setNewRole] = useState<string>("parlamentarischer_berater");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(fraktion?.name ?? "");
    setDescription(fraktion?.description ?? "");
  }, [fraktion?.id, fraktion?.name, fraktion?.description]);

  const loadLinks = useCallback(async () => {
    if (!fraktion) return;
    const { data, error } = await supabase
      .from("fraktion_buero_links")
      .select("id, buero_tenant_id, valid_from")
      .eq("fraktion_tenant_id", fraktion.id)
      .is("valid_until", null);
    if (error) notify.error("Büro-Zuordnungen konnten nicht geladen werden", { description: error.message });
    setLinks(data ?? []);
  }, [fraktion]);

  useEffect(() => { void loadLinks(); }, [loadLinks]);

  const members = useMemo(() => {
    if (!fraktion) return [];
    return allUsers.flatMap((u) => u.tenants.filter((t) => t.id === fraktion.id).map((t) => ({ user: u, role: t.role })));
  }, [allUsers, fraktion]);

  const run = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    try { await action(); notify.success(success); onChanged(); await loadLinks(); }
    catch (error) { notify.error("Fehler", { description: errorText(error) }); }
    finally { setBusy(false); }
  };

  if (!fraktion) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <Landmark className="h-8 w-8 text-muted-foreground" />
          <p className="text-muted-foreground">In dieser Instanz ist noch keine Fraktion angelegt.</p>
          <Button onClick={onCreateFraktion}><Plus className="mr-2 h-4 w-4" />Fraktion anlegen</Button>
        </CardContent>
      </Card>
    );
  }

  const linkedIds = new Set(links.map((l) => l.buero_tenant_id));
  const memberIds = new Set(members.map((m) => m.user.id));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Landmark className="h-5 w-5" />Stammdaten</CardTitle>
          <CardDescription>Name, Beschreibung und Status der Fraktion.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1"><Label htmlFor="fr-name">Name</Label><Input id="fr-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="fr-desc">Beschreibung</Label><Textarea id="fr-desc" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Switch id="fr-active" checked={fraktion.is_active} disabled={busy}
                onCheckedChange={(v) => run(async () => {
                  const { error } = await supabase.from("tenants").update({ is_active: v }).eq("id", fraktion.id);
                  if (error) throw error;
                }, v ? "Fraktion aktiviert" : "Fraktion deaktiviert")} />
              <Label htmlFor="fr-active">Aktiv</Label>
            </div>
            <Button disabled={busy || !name.trim()} onClick={() => run(async () => {
              const { error } = await supabase.from("tenants").update({ name: name.trim(), description: description.trim() || null }).eq("id", fraktion.id);
              if (error) throw error;
            }, "Stammdaten gespeichert")}>Speichern</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Link2 className="h-5 w-5" />Zugeordnete Abgeordnetenbüros</CardTitle>
          <CardDescription>Beim Trennen bleibt die Historie erhalten.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {links.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Büros zugeordnet.</p>}
          {links.map((l) => (
            <div key={l.id} className="flex items-center justify-between rounded-md border p-2">
              <span>{tenants.find((t) => t.id === l.buero_tenant_id)?.name ?? l.buero_tenant_id}</span>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(async () => {
                const { error } = await supabase.from("fraktion_buero_links").update({ valid_until: new Date().toISOString().slice(0, 10) }).eq("id", l.id);
                if (error) throw error;
              }, "Zuordnung beendet")}><Unlink className="mr-1 h-4 w-4" />Trennen</Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Select value={newBuero} onValueChange={setNewBuero}>
              <SelectTrigger aria-label="Büro auswählen"><SelectValue placeholder="Büro auswählen" /></SelectTrigger>
              <SelectContent>{bueros.filter((b) => !linkedIds.has(b.id)).map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
            </Select>
            <Button disabled={busy || !newBuero} onClick={() => run(async () => {
              const { error } = await supabase.from("fraktion_buero_links").insert({ fraktion_tenant_id: fraktion.id, buero_tenant_id: newBuero });
              if (error) throw error;
              setNewBuero("");
            }, "Büro zugeordnet")}>Zuordnen</Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fraktions-Personal & Rollen</CardTitle>
          <CardDescription>Neue Konten erhalten direkt eine Rolle in dieser Fraktion. Bestehende Konten können unten zugeordnet werden. Abgeordnete entstehen ausschließlich aus der Zuordnung ihres Büros und enden mit ihr; sie werden nie von Hand vergeben.</CardDescription>
          <Button className="w-fit" disabled={!fraktion.is_active} onClick={() => onCreateUser(fraktion.id)}><Plus className="mr-2 h-4 w-4" />Fraktionsbenutzer erstellen</Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {FRAKTION_DISPLAY_ROLES.map((r) => {
            const list = members.filter((m) => m.role === r.value);
            return (
              <div key={r.value} className="space-y-1">
                <div className="section-label">{r.label} ({list.length})</div>
                {list.map(({ user }) => (
                  <div key={user.id} className="flex items-center justify-between rounded-md border p-2">
                    <span>{user.display_name} <span className="text-caption text-muted-foreground">{user.email}</span></span>
                    <div className="flex items-center gap-2">
                      {r.value === "abgeordneter" ? (
                        <Badge variant="outline">aus Büro-Zuordnung</Badge>
                      ) : (
                        <>
                      <Select value={r.value} disabled={busy} onValueChange={(role) => run(async () => {
                        if (!isFraktionRole(role)) throw new Error("Ungültige Fraktionsrolle.");
                        const { error } = await supabase.rpc("set_fraktion_membership", { _tenant_id: fraktion.id, _user_id: user.id, _role: role });
                        if (error) throw error;
                      }, "Rolle geändert")}>
                        <SelectTrigger className="h-8 w-56" aria-label={`Rolle von ${user.display_name}`}><SelectValue /></SelectTrigger>
                        <SelectContent>{FRAKTION_ROLES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button variant="ghost" size="sm" aria-label={`${user.display_name} entfernen`} disabled={busy} onClick={() => run(async () => {
                        const { error } = await supabase.rpc("set_fraktion_membership", { _tenant_id: fraktion.id, _user_id: user.id, _role: r.value, _active: false });
                        if (error) throw error;
                      }, "Aus Fraktion entfernt")}><UserMinus className="h-4 w-4" /></Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          {members.length === 0 && <Badge variant="outline">Noch kein Fraktionspersonal</Badge>}
          <div className="flex flex-wrap gap-2 border-t pt-3">
            <Select value={newUser} onValueChange={setNewUser}>
              <SelectTrigger className="w-64" aria-label="Benutzer auswählen"><SelectValue placeholder="Benutzer auswählen" /></SelectTrigger>
              <SelectContent>{allUsers.filter((u) => !memberIds.has(u.id)).map((u) => <SelectItem key={u.id} value={u.id}>{u.display_name} ({u.email})</SelectItem>)}</SelectContent>
            </Select>
            <Select value={newRole} onValueChange={setNewRole}>
              <SelectTrigger className="w-56" aria-label="Rolle auswählen"><SelectValue /></SelectTrigger>
              <SelectContent>{FRAKTION_ROLES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
            </Select>
            <Button disabled={busy || !newUser} onClick={() => run(async () => {
              const { error } = await supabase.rpc("set_fraktion_membership", { _tenant_id: fraktion.id, _user_id: newUser, _role: newRole });
              if (error) throw error;
              setNewUser("");
            }, "Zur Fraktion hinzugefügt")}><Plus className="mr-1 h-4 w-4" />Hinzufügen</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
