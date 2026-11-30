import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MyWorkTask } from "@/hooks/useMyWorkTasksData";
import type { useDashboardDeadlines } from "@/hooks/useDashboardDeadlines";
import { TodayPrioritiesCard } from "./TodayPrioritiesCard";

const sources = vi.hoisted(() => ({
  tasks: [] as MyWorkTask[],
  tasksError: false,
  refetch: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "me" } }) }));
vi.mock("@/hooks/useTenant", () => ({ useTenant: () => ({ currentTenant: { id: "office" } }) }));
vi.mock("@/hooks/useResolvedUserRole", () => ({ useResolvedUserRole: () => ({ isEmployee: true }) }));
vi.mock("@/hooks/useMyWorkTasksData", () => ({
  useMyWorkTasksData: () => ({ assignedTasks: sources.tasks, createdTasks: [], subtasks: {}, taskSnoozes: {},
    error: sources.tasksError, refetch: sources.refetch }),
}));
vi.mock("./useTodayPriorityDecisions", () => ({ useTodayPriorityDecisions: () => ({ items: [], refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityPlanningSteps", () => ({ useTodayPriorityPlanningSteps: () => ({ steps: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityCases", () => ({ useTodayPriorityCases: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityEditorial", () => ({ useTodayPriorityEditorial: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityPublications", () => ({ useTodayPriorityPublications: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityClarifications", () => ({ useTodayPriorityClarifications: () => ({ tasks: [], cases: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityAppointmentChanges", () => ({ useTodayPriorityAppointmentChanges: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityJourFixePreparation", () => ({ useTodayPriorityJourFixePreparation: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityLeaveActions", () => ({ useTodayPriorityLeaveActions: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityTimeIssues", () => ({ useTodayPriorityTimeIssues: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("./useTodayPriorityQuestionMentions", () => ({ useTodayPriorityQuestionMentions: () => ({ items: [], isLoading: false, error: null, refetch: vi.fn() }) }));
vi.mock("@/hooks/useCurrentProfileId", () => ({ useCurrentProfileId: () => "profil" }));
vi.mock("@/hooks/useTenantFeatureFlag", () => ({ useTenantFeatureFlag: () => ({ enabled: false, isLoading: false }) }));
vi.mock("@/features/appointment-requests/useAppointmentRequests", () => ({
  useOpenAppointmentRequests: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useNextJourFixeDate: () => ({ data: null, isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock("@/features/appointments/briefing/PendingBriefingNotice", () => ({ usePendingBriefings: () => ({ refetch: vi.fn() }) }));
vi.mock("@/features/appointments/briefing/useOfficeDebriefInbox", () => ({ useOfficeDebriefInbox: () => ({ query: { refetch: vi.fn() } }) }));
vi.mock("@/features/appointments/briefing/CompactBriefingEditor", () => ({ CompactBriefingEditor: () => null }));
vi.mock("@/features/appointments/briefing/OfficeDebriefInboxCard", () => ({ OfficeDebriefActionDialog: () => null }));
vi.mock("@/components/dashboard/DeadlineReviewDialog", () => ({ DeadlineReviewDialog: () => null }));

const deadlines: ReturnType<typeof useDashboardDeadlines> = {
  items: [], recommendationItems: [], grouped: { today: [], overdue: [], thisWeek: [], later: [] },
  isError: false, isLoading: false, failedSources: [], refetch: vi.fn(),
};
const makeTask = (id: string, due: string | null): MyWorkTask => ({
  id, title: `Aufgabe ${id}`, description: null, due_date: due, assigned_to: "me",
  tenant_id: "office", status: "todo", priority: "medium", user_id: "author", created_at: "2026-10-01",
});

function renderCard() {
  return render(<MemoryRouter><TodayPrioritiesCard deadlines={deadlines} /></MemoryRouter>);
}

describe("TodayPrioritiesCard", () => {
  beforeEach(() => {
    sources.tasks = [];
    sources.tasksError = false;
    sources.refetch.mockClear();
    window.sessionStorage.clear();
  });

  it("shows urgent overflow and opens the complete, grouped list", () => {
    sources.tasks = [...Array.from({ length: 9 }, (_, index) => makeTask(String(index), "2026-01-01")), makeTask("optional", null)];
    renderCard();
    const today = within(screen.getByRole("region", { name: "Heute relevant" }));
    expect(today.getAllByRole("listitem")).toHaveLength(7);
    expect(screen.getByText("10 Punkte")).toBeInTheDocument();
    expect(within(today.getAllByRole("listitem")[0]).getByText("1")).toBeVisible();
    expect(within(today.getAllByRole("listitem")[0]).getByText("Aufgabe", { exact: true })).toBeVisible();
    expect(screen.getByText("2 weitere heute relevante Punkte")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Wenn noch Zeit ist" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Alle anzeigen" }));
    expect(today.getAllByRole("listitem")).toHaveLength(9);
    const optional = within(screen.getByRole("region", { name: "Wenn noch Zeit ist" }));
    expect(optional.getByRole("list")).toHaveAttribute("start", "10");
    expect(optional.getByText("10")).toBeVisible();
    expect(screen.getByRole("link", { name: "Aufgabe öffnen: Aufgabe optional" })).toHaveAttribute("href", "/tasks?task=optional");
  });

  it("only reports a complete empty state after all sources succeed", () => {
    sources.tasksError = true;
    const first = renderCard();
    expect(screen.getByText(/Unvollständige Übersicht/)).toBeInTheDocument();
    expect(screen.queryByText("Aktuell keine offenen Handlungspunkte.")).not.toBeInTheDocument();
    first.unmount();
    sources.tasksError = false;
    renderCard();
    expect(screen.getByText("Aktuell keine offenen Handlungspunkte.")).toBeInTheDocument();
  });

  it("re-evaluates after a handover or completion without remounting the card", () => {
    const work = makeTask("personal", null);
    sources.tasks = [work];
    const view = renderCard();
    expect(screen.getByRole("link", { name: "Aufgabe öffnen: Aufgabe personal" })).toBeInTheDocument();
    sources.tasks = [{ ...work, ball_assignee_id: "other" }];
    view.rerender(<MemoryRouter><TodayPrioritiesCard deadlines={deadlines} /></MemoryRouter>);
    expect(screen.getByText("Aktuell keine offenen Handlungspunkte.")).toBeInTheDocument();
    sources.tasks = [{ ...work, status: "completed" }];
    view.rerender(<MemoryRouter><TodayPrioritiesCard deadlines={deadlines} /></MemoryRouter>);
    expect(screen.getByText("Aktuell keine offenen Handlungspunkte.")).toBeInTheDocument();
  });

  it("zeigt nach der Rückkehr verschwundene Empfehlungen durchgestrichen und neutral", () => {
    sources.tasks = [makeTask("erledigt", null)];
    const view = renderCard();
    expect(screen.getByRole("link", { name: "Aufgabe öffnen: Aufgabe erledigt" })).toBeInTheDocument();
    fireEvent(window, new Event("focus"));
    sources.tasks = [];
    view.rerender(<MemoryRouter><TodayPrioritiesCard deadlines={deadlines} /></MemoryRouter>);
    const done = within(screen.getByRole("region", { name: "Nicht mehr offen" }));
    expect(done.getByText("Aufgabe erledigt")).toHaveClass("line-through");
    expect(done.getByText("Nicht mehr offen · 1")).toBeInTheDocument();
    expect(done.getByText(/erledigt, übergeben oder nicht mehr zuständig/)).toBeInTheDocument();
    // Die Empfehlung selbst ist nicht mehr aktiv.
    expect(screen.queryByRole("link", { name: "Aufgabe öffnen: Aufgabe erledigt" })).not.toBeInTheDocument();
  });

  it("wertet eine Übergabe an eine andere Person nicht als erledigt", () => {
    const work = makeTask("uebergabe", null);
    sources.tasks = [work];
    const view = renderCard();
    sources.tasks = [{ ...work, ball_assignee_id: "other" }];
    view.rerender(<MemoryRouter><TodayPrioritiesCard deadlines={deadlines} /></MemoryRouter>);
    expect(screen.queryByRole("region", { name: "Nicht mehr offen" })).not.toBeInTheDocument();
  });

  it("aktualisiert beim Zurückkehren ins Fenster", () => {
    renderCard();
    fireEvent(window, new Event("focus"));
    expect(sources.refetch).toHaveBeenCalled();
  });

  it("keeps successful recommendations visible and lets the user retry", () => {
    sources.tasksError = true;
    sources.tasks = [makeTask("available", null)];
    renderCard();
    expect(screen.getByRole("link", { name: "Aufgabe öffnen: Aufgabe available" })).toBeInTheDocument();
    expect(screen.queryByText("Aktuell keine zeitkritischen Handlungspunkte.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /erneut/i }));
    expect(sources.refetch).toHaveBeenCalledOnce();
  });
});
