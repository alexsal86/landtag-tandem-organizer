import { approvalOptions, type EditorialApprovalState } from "@/features/redaktion/approval";

/**
 * Einzige Statusquelle der Redaktion: Board, Kalender, Karte und Editor lesen
 * Bezeichnung, Farbe und Reihenfolge hier. Jeder Status kennt außerdem das
 * Datenbankpaar aus `workflow_status` und `approval_state`, damit die
 * Oberfläche nicht mehr zwei getrennte Statusachsen schreiben muss.
 */
export type PlannerWorkflowStatus =
  | "ideas"
  | "in_progress"
  | "in_review"
  | "approved"
  | "scheduled"
  | "published";

/** Werte der Spalte `social_content_items.workflow_status`. */
export type PlannerDbWorkflowStatus = "idea" | "draft" | "approval" | "scheduled" | "published";

export interface PlannerStatusDefinition {
  id: PlannerWorkflowStatus;
  /** Spaltenkopf, Filter und Auswahl im Editor. */
  title: string;
  /** Kurzform auf Karte und Kalender. */
  label: string;
  color: string;
  workflow: PlannerDbWorkflowStatus;
  /**
   * Freigabezustand, den dieser Status mitschreibt. `undefined` heißt: Eine
   * bestehende Freigabe bleibt erhalten (Planen und Veröffentlichen entscheiden
   * nicht über die Freigabe).
   */
  approval?: EditorialApprovalState;
}

export const PLANNER_STATUS_DEFINITIONS: readonly PlannerStatusDefinition[] = [
  { id: "ideas", title: "Ideen", label: "Idee", color: "hsl(var(--muted-foreground))", workflow: "idea", approval: "draft" },
  { id: "in_progress", title: "In Arbeit", label: "In Arbeit", color: "hsl(var(--primary))", workflow: "draft", approval: "draft" },
  { id: "in_review", title: "In Freigabe", label: "In Freigabe", color: "hsl(35 90% 50%)", workflow: "approval", approval: "pending_approval" },
  { id: "approved", title: "Freigegeben", label: "Freigegeben", color: "hsl(142 70% 45%)", workflow: "approval", approval: "approved" },
  { id: "scheduled", title: "Geplant", label: "Geplant", color: "hsl(262 80% 55%)", workflow: "scheduled" },
  { id: "published", title: "Veröffentlicht", label: "Veröffentlicht", color: "hsl(142 70% 35%)", workflow: "published" },
];

const FALLBACK_STATUS = PLANNER_STATUS_DEFINITIONS[0];

const statusById = new Map<PlannerWorkflowStatus, PlannerStatusDefinition>(
  PLANNER_STATUS_DEFINITIONS.map((definition): [PlannerWorkflowStatus, PlannerStatusDefinition] => [definition.id, definition]),
);

const workflowToUi: Record<PlannerDbWorkflowStatus, PlannerWorkflowStatus> = {
  idea: "ideas",
  draft: "in_progress",
  approval: "in_review",
  scheduled: "scheduled",
  published: "published",
};

export function getPlannerStatus(id: PlannerWorkflowStatus | string | null | undefined): PlannerStatusDefinition {
  return (id ? statusById.get(id as PlannerWorkflowStatus) : undefined) ?? FALLBACK_STATUS;
}

export const plannerStatusTitle = (id: PlannerWorkflowStatus | string | null | undefined): string => getPlannerStatus(id).title;
export const plannerStatusLabel = (id: PlannerWorkflowStatus | string | null | undefined): string => getPlannerStatus(id).label;
export const plannerStatusColor = (id: PlannerWorkflowStatus | string | null | undefined): string => getPlannerStatus(id).color;

/**
 * Leitet den einen Anzeigestatus aus dem gespeicherten Paar ab. Nur eine
 * tatsächlich erteilte Freigabe hebt den Beitrag auf "Freigegeben"; alles
 * andere bleibt beim Workflow-Status. Unbekannte Werte fallen auf "Ideen".
 */
export function derivePlannerStatus(
  dbWorkflowStatus: string | null | undefined,
  dbApprovalState: string | null | undefined,
): PlannerWorkflowStatus {
  if (dbWorkflowStatus === "approval" && dbApprovalState === "approved") return "approved";
  return workflowToUi[dbWorkflowStatus as PlannerDbWorkflowStatus] ?? "ideas";
}

/** Übersetzt den gewählten Status in das Datenbankpaar, das geschrieben wird. */
export function toDbPlannerStatus(id: PlannerWorkflowStatus): {
  workflow_status: PlannerDbWorkflowStatus;
  approval_state?: EditorialApprovalState;
} {
  const definition = getPlannerStatus(id);
  return { workflow_status: definition.workflow, approval_state: definition.approval };
}

/**
 * Statusauswahl für den Editor: dieselbe Reihenfolge und dieselben Labels wie
 * im Board. Was über die Freigabe entscheidet, richtet sich nach den
 * Freigaberegeln (nur Leitung darf freigeben; ein bestehender Zustand bleibt sichtbar).
 */
export function plannerStatusOptions({
  hasAdminAccess,
  currentApprovalState,
}: {
  hasAdminAccess: boolean;
  currentApprovalState: string | null | undefined;
}): Array<PlannerStatusDefinition & { disabled: boolean }> {
  const allowed = new Set(approvalOptions(hasAdminAccess, currentApprovalState));
  return PLANNER_STATUS_DEFINITIONS.map((definition) => ({
    ...definition,
    disabled: definition.approval ? !allowed.has(definition.approval) : false,
  }));
}

/** Entspricht den Löschregeln für Entwürfe im Redaktionsplan. */
export function canDeleteSocialDraft(
  item: {
    workflow_status: PlannerWorkflowStatus;
    approval_state: string;
    published_at: string | null;
    created_by: string;
    responsible_user_id: string | null;
  },
  profileId: string | null | undefined,
  isTenantAdmin: boolean,
): boolean {
  return (item.workflow_status === "ideas" || item.workflow_status === "in_progress")
    && (item.approval_state === "draft" || item.approval_state === "rejected")
    && !item.published_at
    && (isTenantAdmin || (!!profileId && (item.created_by === profileId || item.responsible_user_id === profileId)));
}
