import { Input } from "@/components/ui/input";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Badge } from "@/components/ui/badge";
import {
  Shield,
  BookOpen,
  Users2,
  CalendarDays,
  Database,
  FileStack,
  Building2,
  Workflow,
  ChevronRight,
  Settings,
  UserCheck,
  History,
  Archive,
  Activity,
  Palette,
  MessageSquare,
  CalendarCheck,
  FileCheck,
  CalendarClock,
  RefreshCcw,
  Tag,
  CheckSquare,
  ListTodo,
  Gavel,
  File,
  Briefcase,
  Mail,
  Layout,
  Newspaper,
  Landmark,
  MapPin,
  CreditCard,
  Rss,
  CircleCheck,
  ShieldAlert,
  Bell,
  Globe,
  PanelTop,
  Network,
  ClipboardCheck,
  Globe2,
  Sparkles,
  BarChart3,
  ShieldCheck,
} from "lucide-react";

export interface AdminMenuItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  children?: AdminSubItem[];
  superAdminOnly?: boolean;
}

export interface AdminSubItem {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  superAdminOnly?: boolean;
}

interface AdminSidebarProps {
  activeSection: string;
  activeSubSection: string;
  onNavigate: (section: string, subSection?: string) => void;
  isSuperAdmin: boolean;
  annualTasksBadge?: number;
  className?: string;
}

export const adminMenuItems: AdminMenuItem[] = [
  {
    id: "security",
    label: "System & Sicherheit",
    icon: Shield,
    children: [
      { id: "general", label: "Allgemein", icon: Settings },

      { id: "auditlogs", label: "Audit-Logs", icon: History },
      { id: "permissions", label: "Berechtigungen", icon: Shield },
      { id: "permissions-explorer", label: "Rechte-Explorer", icon: ShieldCheck },
      { id: "security-cockpit", label: "Security-Cockpit", icon: ShieldAlert, superAdminOnly: true },
      { id: "gdpr", label: "DSGVO-Anfragen", icon: Shield },
      { id: "performance", label: "Performance", icon: Activity, superAdminOnly: true },
      { id: "selftest", label: "Selbsttest", icon: ClipboardCheck },
      { id: "testdata", label: "Testdaten", icon: Database },
    ],
  },
  {
    id: "users",
    label: "Benutzer & Kommunikation",
    icon: Users2,
    children: [
      { id: "status", label: "Status", icon: Activity },
      { id: "matrix-widget", label: "Matrix Chat-Widget & Feedback", icon: MessageSquare },
      { id: "planning-collaborators", label: "Standard-Mitarbeiter", icon: UserCheck },
      { id: "usercolors", label: "Benutzerfarben", icon: Palette, superAdminOnly: true },

      { id: "office-social-media", label: "Büro-Social-Media", icon: Globe2 },
      { id: "vacation-checklist", label: "Urlaubs-Checkliste", icon: ClipboardCheck },
      { id: "onboarding", label: "Büro-Onboarding", icon: Sparkles },
    ],
  },
  {
    id: "calendar",
    label: "Kalender & Termine",
    icon: CalendarDays,
    children: [
      { id: "config", label: "Kategorien & Status & Orte", icon: CalendarCheck },
      { id: "guests", label: "Standard-Gäste", icon: UserCheck },
      { id: "preparation", label: "Vorbereitung", icon: FileCheck },
      { id: "sync", label: "Synchronisation", icon: RefreshCcw },
      { id: "debug", label: "Debug", icon: CalendarClock },
    ],
  },
  {
    id: "content",
    label: "Inhalte & Daten",
    icon: Database,
    children: [
      { id: "topics", label: "Themen", icon: Tag },
      { id: "parlis-ministries", label: "Ministerien & Themen", icon: Landmark },
      { id: "tasks", label: "Aufgaben", icon: CheckSquare },
      { id: "todos", label: "ToDos", icon: ListTodo },
      { id: "decisions", label: "Entscheidungen", icon: Gavel },

      { id: "documents", label: "Dokumenttypen", icon: File },
      { id: "casefiles", label: "Fallakten-Typen", icon: Briefcase },
      { id: "data-quality", label: "Datenqualität", icon: ClipboardCheck },
      { id: "duplicates", label: "Duplikate", icon: Users2 },
      { id: "bulk-audit", label: "Sammelaktionen-Audit", icon: History },
      { id: "stakeholder-network-tags", label: "Stakeholder-Netzwerk", icon: Network },
    ],
  },
  {
    id: "templates",
    label: "Vorlagen",
    icon: FileStack,
    children: [
      { id: "letters", label: "Briefvorlagen und Briefanlässe", icon: Mail },
      { id: "press-templates", label: "Pressevorlagen und Presse-Anlässe", icon: Newspaper },
      { id: "meetings", label: "Meeting-Templates", icon: Users2 },
      { id: "plannings", label: "Planungs-Templates", icon: Layout },
      { id: "emails", label: "E-Mail-Vorlagen", icon: Newspaper },
      { id: "event-emails", label: "Veranstaltungs-Mails", icon: Mail },

    ],
  },
  {
    id: "automation",
    label: "Automatisierung",
    icon: Workflow,
    children: [
      { id: "rules", label: "Regeln & Workflows", icon: Workflow },
      { id: "hr", label: "HR-Rollenvorlagen", icon: Users2 },
            { id: "rss", label: "RSS-Monitoring", icon: Rss },
    ],
  },
  {
    id: "superadmin",
    label: "Super-Admin",
    icon: ShieldAlert,
    superAdminOnly: true,
    children: [
      { id: "election-history", label: "Wahldaten & Mandatshistorie", icon: Landmark },
      { id: "ministry-history", label: "Ministerien-Historie", icon: Landmark },
      { id: "tenants", label: "Tenants", icon: Building2 },
      { id: "feature-catalog", label: "Funktionskatalog", icon: BookOpen },
      { id: "notification-effect", label: "Wirkung der Meldungen", icon: BarChart3 },
      { id: "push-tests", label: "Push-System Tests", icon: Bell },
      { id: "roles", label: "Rechte & Rollen", icon: UserCheck },
      { id: "associations", label: "Kreisverbände", icon: Landmark },
      { id: "districts", label: "Betreuungswahlkreise", icon: MapPin },
      { id: "mapping", label: "Wahlkreis-Zuordnung", icon: Building2 },
      { id: "geo-import", label: "Geo-Datenimport", icon: Globe },
      { id: "map-layers", label: "Karten-Layer", icon: MapPin },
      { id: "login", label: "Login-Anpassung", icon: Settings },
      { id: "dashboard-hints", label: "Dashboard-Hinweise", icon: PanelTop },
      { id: "motivational-messages", label: "Dashboard-Begrüßungen", icon: PanelTop },
    ],
  },
  { id: "finance", label: "Kosten & Budget", icon: CreditCard, children: [
    { id: "expense", label: "Kostenmanagement", icon: CreditCard },
  ] },
  { id: "personal", label: "Persönliche Einstellungen", icon: Users2, children: [
    { id: "matrix", label: "Meine Matrix-Verbindung", icon: MessageSquare },
    { id: "archiving", label: "Meine Archivierungsregeln", icon: Archive },
    { id: "celebrations", label: "Meine Erfolgsanimation", icon: Sparkles },
  ] },


];

export function AdminSidebar({
  activeSection,
  activeSubSection,
  onNavigate,
  isSuperAdmin,
  annualTasksBadge,
  className,
}: AdminSidebarProps) {
  const [search, setSearch] = useState("");
  const [openSections, setOpenSections] = useState<string[]>([activeSection]);

  useEffect(() => {
    setOpenSections((prev) => (prev.includes(activeSection) ? prev : [...prev, activeSection]));
  }, [activeSection]);

  const toggleSection = (sectionId: string) => {
    setOpenSections((prev) =>
      prev.includes(sectionId)
        ? prev.filter((id) => id !== sectionId)
        : [...prev, sectionId]
    );
  };

  const handleClick = (item: AdminMenuItem, subItem?: AdminSubItem) => {
    if (subItem) {
      onNavigate(item.id, subItem.id);
    } else if (!item.children) {
      onNavigate(item.id);
    } else {
      toggleSection(item.id);
      if (!openSections.includes(item.id) && item.children.length > 0) {
        const firstVisible = item.children.find(
          (c) => !c.superAdminOnly || isSuperAdmin
        );
        if (firstVisible) {
          onNavigate(item.id, firstVisible.id);
        }
      }
    }
  };

  // Filter top-level items by superAdminOnly
  const needle = search.trim().toLocaleLowerCase("de");
  const visibleMenuItems = adminMenuItems
    .filter(item => !item.superAdminOnly || isSuperAdmin)
    .map(item => ({ ...item, children: item.children?.filter(child =>
      (!child.superAdminOnly || isSuperAdmin) && (!needle || `${item.label} ${child.label}`.toLocaleLowerCase("de").includes(needle)),
    ) }))
    .filter(item => !needle || (item.children?.length ?? 0) > 0);


  return (
    <div className={cn("flex h-full min-h-0 w-64 shrink-0 flex-col border-r bg-muted/30", className)}>
      <div className="p-4 border-b">
        <h2 className="font-semibold text-lg">Administration</h2>
        <p className="text-xs text-muted-foreground">Büro- und Plattformkonfiguration</p>
        <Input className="mt-3" aria-label="Administration durchsuchen" placeholder="Unterpunkt suchen…" value={search} onChange={event => setSearch(event.target.value)} />
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="p-2 space-y-1">
          {visibleMenuItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const isOpen = Boolean(needle) || openSections.includes(item.id);
            const hasChildren = item.children && item.children.length > 0;
            const visibleChildren = item.children?.filter(
              (c) => !c.superAdminOnly || isSuperAdmin
            );

            const showAnnualBadge = item.id === "automation" && annualTasksBadge && annualTasksBadge > 0;

            if (!hasChildren) {
              return (
                <Button
                  key={item.id}
                  variant="ghost"
                  className={cn(
                    "w-full justify-start gap-2 h-10",
                    isActive && "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground font-medium"
                  )}
                  onClick={() => handleClick(item)}
                >
                  <Icon className="h-4 w-4" />
                  <span className="flex-1 text-left">{item.label}</span>
                </Button>
              );
            }

            return (
              <Collapsible
                key={item.id}
                open={isOpen}
                onOpenChange={() => toggleSection(item.id)}
              >
                <CollapsibleTrigger asChild>
                  <Button
                    variant="ghost"
                    className={cn(
                      "w-full justify-start gap-2 h-10",
                      isActive && "bg-primary/15 text-foreground hover:bg-primary/20"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {showAnnualBadge && (
                      <Badge variant="destructive" className="h-5 px-1.5 text-xs mr-1">
                        {annualTasksBadge}
                      </Badge>
                    )}
                    <ChevronRight
                      className={cn(
                        "h-4 w-4 transition-transform",
                        isOpen && "rotate-90"
                      )}
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pl-4 space-y-0.5 mt-0.5">
                  {visibleChildren?.map((subItem) => {
                    const SubIcon = subItem.icon;
                    const isSubActive =
                      activeSection === item.id && activeSubSection === subItem.id;

                    const showSubBadge = item.id === "automation" && subItem.id === "annual" && annualTasksBadge && annualTasksBadge > 0;

                    return (
                      <Button
                        key={subItem.id}
                        variant="ghost"
                        size="sm"
                        className={cn(
                          "w-full justify-start gap-2 h-9 text-sm",
                          isSubActive && "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground font-medium"
                        )}
                        onClick={() => handleClick(item, subItem)}
                      >
                        {SubIcon && <SubIcon className="h-3.5 w-3.5" />}
                        <span className="flex-1">{subItem.label}</span>
                        {showSubBadge && (
                          <Badge variant="destructive" className="h-5 px-1.5 text-xs">
                            {annualTasksBadge}
                          </Badge>
                        )}
                      </Button>
                    );
                  })}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
