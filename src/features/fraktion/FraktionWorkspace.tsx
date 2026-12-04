import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  BookOpen,
  Gavel,
  LayoutDashboard,
  ListTodo,
  NotebookPen,
  Scale,
  UserCog,
  UsersRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DecisionOverview } from "@/components/task-decisions/DecisionOverview";
import { MyWorkTasksTab } from "@/components/my-work/MyWorkTasksTab";
import { KnowledgeWorkspace } from "@/features/knowledge";
import { LawCatalog } from "@/features/knowledge/laws/components/LawCatalog";
import { roleLabel } from "@/features/permissions/catalog";
import { useActionPermission } from "@/hooks/useActionPermission";
import { useAuth } from "@/hooks/useAuth";
import { useResolvedUserRole } from "@/hooks/useResolvedUserRole";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { FRAKTION_ROLES, isFraktionRole } from "../../../supabase/functions/_shared/tenant-roles";
import { ArbeitskreisWorkspace } from "./ArbeitskreisWorkspace";
import { BeraterWerkbank } from "./BeraterWerkbank";

type WorkspaceTab = "uebersicht" | "berater" | "arbeitskreise" | "entscheidungen" | "aufgaben" | "gesetzgebung" | "wissen" | "mitgliedschaften";

function AccessNotice({ children }: { children: string }) {
  return <p role="status" className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">{children}</p>;
}

export function FraktionWorkspace() {
  const { currentTenant, tenants, switchTenant } = useTenant();
  const { user, signOut } = useAuth();
  const { fraktionRole } = useResolvedUserRole();
  const workspace = useActionPermission("fraktion.workspace.read");
  const membersRead = useActionPermission("fraktion.members.read");
  const membersManage = useActionPermission("fraktion.members.manage");
  const decisions = useActionPermission("fraktion.decisions.read");
  const tasks = useActionPermission("fraktion.tasks.read");
  const laws = useActionPermission("fraktion.law.read");
  const knowledge = useActionPermission("fraktion.knowledge.read");
  const exchange = useActionPermission("fraktion.exchange.read");
  const berater = useActionPermission("fraktion.berater.read");
  const [tab, setTab] = useState<WorkspaceTab>("uebersicht");
  const tenantId = currentTenant?.id;

  if (workspace.isLoading) {
    return <main className="p-6"><p role="status">Arbeitsbereich wird geladen …</p></main>;
  }
  if (!workspace.allowed) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p role="status">Für diesen Arbeitsbereich fehlt die Freigabe.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Parlamentarischer Arbeitsplatz</p>
          <h1 className="text-2xl font-semibold">{currentTenant?.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{roleLabel(fraktionRole)}</Badge>
            {exchange.allowed && (
              <Button asChild variant="outline" size="sm">
                <Link to="/exchange"><ArrowLeftRight className="mr-1 h-4 w-4" /> Austausch</Link>
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {tenants.filter((tenant) => tenant.id !== tenantId && tenant.is_active).map((tenant) => (
            <Button key={tenant.id} variant="outline" onClick={() => switchTenant(tenant.id)}>{tenant.name}</Button>
          ))}
          <Button variant="outline" onClick={() => void signOut()}>Abmelden</Button>
        </div>
      </header>

      <Tabs value={tab} onValueChange={(value) => setTab(value as WorkspaceTab)} className="space-y-4">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="uebersicht"><LayoutDashboard className="mr-1.5 h-4 w-4" /> Übersicht</TabsTrigger>
          {berater.allowed && (
            <TabsTrigger value="berater"><NotebookPen className="mr-1.5 h-4 w-4" /> Berater-Werkbank</TabsTrigger>
          )}
          <TabsTrigger value="arbeitskreise"><UsersRound className="mr-1.5 h-4 w-4" /> Arbeitskreise</TabsTrigger>
          {decisions.allowed && (
            <TabsTrigger value="entscheidungen"><Gavel className="mr-1.5 h-4 w-4" /> Entscheidungen</TabsTrigger>
          )}
          {tasks.allowed && (
            <TabsTrigger value="aufgaben"><ListTodo className="mr-1.5 h-4 w-4" /> Aufgaben</TabsTrigger>
          )}
          {laws.allowed && (
            <TabsTrigger value="gesetzgebung"><Scale className="mr-1.5 h-4 w-4" /> Gesetzgebung</TabsTrigger>
          )}
          {knowledge.allowed && (
            <TabsTrigger value="wissen"><BookOpen className="mr-1.5 h-4 w-4" /> Wissen</TabsTrigger>
          )}
          {membersRead.allowed && (
            <TabsTrigger value="mitgliedschaften"><UserCog className="mr-1.5 h-4 w-4" /> Mitgliedschaften</TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="uebersicht" className="mt-0">
          <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Fraktionsübersicht">
            <OverviewCard title="Berater-Werkbank" description="Durchgängiger Vorgang von Rechts- und Dossieranalyse über Antragsentwurf und Mitzeichnung bis zur Veröffentlichung.">
              {berater.allowed
                ? <Button size="sm" variant="outline" onClick={() => setTab("berater")}>Werkbank öffnen</Button>
                : <p className="text-sm text-muted-foreground">Keine Freigabe für die Berater-Werkbank.</p>}
            </OverviewCard>
            <OverviewCard title="Arbeitskreise" description="Gremien, Vorsitz, Sprecher und Themenzuordnungen.">
              <Button size="sm" variant="outline" onClick={() => setTab("arbeitskreise")}>Arbeitskreise öffnen</Button>
            </OverviewCard>
            <OverviewCard title="Entscheidungen" description="Persönliche Fraktionskontexte und die bestehende Entscheidungsengine.">
              {decisions.allowed
                ? <Button size="sm" variant="outline" onClick={() => setTab("entscheidungen")}>Entscheidungen öffnen</Button>
                : <p className="text-sm text-muted-foreground">Keine Freigabe für Entscheidungen.</p>}
            </OverviewCard>
            <OverviewCard title="Aufgaben" description="Eigene und zugewiesene Arbeit im Fraktionskontext.">
              {tasks.allowed
                ? <Button size="sm" variant="outline" onClick={() => setTab("aufgaben")}>Aufgaben öffnen</Button>
                : <p className="text-sm text-muted-foreground">Keine Freigabe für Aufgaben.</p>}
            </OverviewCard>
            <OverviewCard title="Gesetzgebung" description="Zentraler Rechtsbestand, Fassungen und Fraktions-Fachvermerke.">
              {laws.allowed
                ? <Button size="sm" variant="outline" onClick={() => setTab("gesetzgebung")}>Gesetzeskatalog öffnen</Button>
                : <p className="text-sm text-muted-foreground">Keine Freigabe für Gesetzgebung.</p>}
            </OverviewCard>
            <OverviewCard title="Wissen" description="Bestehende Wissensansicht für Fragen, Antworten und Quellen.">
              {knowledge.allowed
                ? <Button size="sm" variant="outline" onClick={() => setTab("wissen")}>Wissen öffnen</Button>
                : <p className="text-sm text-muted-foreground">Keine Freigabe für Wissen.</p>}
            </OverviewCard>
            <OverviewCard title="Mitgliedschaften" description="Fraktionsrollen einsehen und – soweit freigegeben – verwalten.">
              {membersRead.allowed
                ? <Button size="sm" variant="outline" onClick={() => setTab("mitgliedschaften")}>Mitgliedschaften öffnen</Button>
                : <p className="text-sm text-muted-foreground">Keine Einsicht in Mitgliedschaften.</p>}
            </OverviewCard>
          </section>
        </TabsContent>

        <TabsContent value="berater" className="mt-0">
          {berater.allowed
            ? <BeraterWerkbank />
            : <AccessNotice>Für die Berater-Werkbank fehlt die ausdrückliche Fraktionsfreigabe.</AccessNotice>}
        </TabsContent>

        <TabsContent value="arbeitskreise" className="mt-0">
          <ArbeitskreisWorkspace />
        </TabsContent>

        <TabsContent value="entscheidungen" className="mt-0">
          {decisions.allowed
            ? <DecisionOverview />
            : <AccessNotice>Für Entscheidungen fehlt die ausdrückliche Fraktionsfreigabe.</AccessNotice>}
        </TabsContent>

        <TabsContent value="aufgaben" className="mt-0">
          {tasks.allowed
            ? <MyWorkTasksTab />
            : <AccessNotice>Für Aufgaben fehlt die ausdrückliche Fraktionsfreigabe.</AccessNotice>}
        </TabsContent>

        <TabsContent value="gesetzgebung" className="mt-0">
          {laws.allowed
            ? <LawCatalog />
            : <AccessNotice>Für den Gesetzeskatalog fehlt die ausdrückliche Fraktionsfreigabe.</AccessNotice>}
        </TabsContent>

        <TabsContent value="wissen" className="mt-0">
          {knowledge.allowed
            ? <KnowledgeWorkspace />
            : <AccessNotice>Für die Wissensansicht fehlt die ausdrückliche Fraktionsfreigabe.</AccessNotice>}
        </TabsContent>

        {membersRead.allowed && (
          <TabsContent value="mitgliedschaften" className="mt-0">
            <MembershipPanel
              tenantId={tenantId}
              userId={user?.id}
              canManage={membersManage.allowed}
            />
          </TabsContent>
        )}
      </Tabs>

      <PlatformAdministrationLink userId={user?.id} />
    </main>
  );
}

function OverviewCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <article className="flex flex-col justify-between gap-4 rounded-lg border p-4">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <div>{children}</div>
    </article>
  );
}

function MembershipPanel({
  tenantId,
  userId,
  canManage,
}: {
  tenantId?: string;
  userId?: string;
  canManage: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [updateError, setUpdateError] = useState(false);
  const roster = useQuery({
    queryKey: ["fraktion-memberships", tenantId, userId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await supabase.from("user_tenant_memberships")
        .select("user_id, role, is_active")
        .eq("tenant_id", tenantId!).order("role").order("user_id");
      if (error) throw error;
      return data;
    },
  });

  async function updateMember(memberUserId: string, role: string, active: boolean) {
    if (!tenantId || !canManage || !isFraktionRole(role) || saving) return;
    setSaving(true);
    setUpdateError(false);
    try {
      const { error } = await supabase.rpc("set_fraktion_membership", {
        _tenant_id: tenantId, _user_id: memberUserId, _role: role, _active: active,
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
    <section aria-label="Fraktionsmitgliedschaften" className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Mitgliedschaften</h2>
        <p className="text-sm text-muted-foreground">
          Rollen gelten nur in dieser Fraktion. Eine Bürozuordnung oder ein Mandat verleiht sie nicht automatisch.
        </p>
      </div>
      {updateError && <p role="alert">Die Mitgliedschaft konnte nicht gespeichert werden.</p>}
      {roster.isError && <p role="alert">Mitgliedschaften konnten nicht geladen werden.</p>}
      {roster.isLoading && <p role="status">Mitgliedschaften werden geladen …</p>}
      <ul className="space-y-2">
        {roster.data?.map((member) => {
          const editable = canManage && member.user_id !== userId
            && member.role !== "fraktionsgeschaeftsfuehrer";
          return (
            <li key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded border p-3">
              <span className="break-all font-mono text-sm">{member.user_id}</span>
              {editable ? (
                <Select value={member.role} disabled={saving}
                  onValueChange={(role) => void updateMember(member.user_id, role, member.is_active)}>
                  <SelectTrigger aria-label="Rolle der Mitgliedschaft" className="w-56"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FRAKTION_ROLES.filter((role) => role.value !== "fraktionsgeschaeftsfuehrer").map((role) => (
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
    </section>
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
  return platform.data ? <Link className="text-sm underline" to="/administration">Plattformverwaltung</Link> : null;
}
