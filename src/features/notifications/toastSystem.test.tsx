import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { notify, resetActionErrorDeduplication } from "@/lib/notify";
import { DEFAULT_TOAST_PRIVACY_SETTINGS, setToastPrivacySettings } from "./toastPrivacy";

import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_META,
  resolveNotificationCategory,
} from "./notificationCategories";
import { notificationToastLinks, resolveToastActionKind } from "./toastActions";
import { planNotificationToast } from "./notificationToast";
import {
  addNotificationToGroup,
  MAX_VISIBLE_TOASTS,
  rememberToastGroup,
  summarizeToastGroup,
  TOAST_GROUP_WINDOW_MS,
  toastGroupKey,
  type ToastGroup,
} from "./toastGrouping";
import { TOAST_MAX_AGE_MS } from "./toastDisplayClaim";
import { resolveNotificationDelivery, type ToastDeliveryPreferences } from "./toastDelivery";
import {
  resolveToastDuration,
  PERSISTENT_TOAST_DURATION,
  TOAST_BASE_DURATION_MS,
  TOAST_DURATION_LIMITS,
} from "./toastDuration";
import { resolveToastLayout, toastBreakpointForWidth } from "./toastLayout";
import { TOAST_PRIORITIES, resolveCategorySound } from "./toastPreferences";
import { severityForNotificationPriority, TOAST_SEVERITIES } from "./toastSeverity";
import { toastAnnouncementPrefix, toastLiveRegionFor } from "./toastA11y";
import { shouldRedactToast } from "./toastPrivacy";
import { normalizeToastProgress } from "./ToastProgress";
import { holdSuccessToasts, releaseSuccessToasts, resetSuccessToastHold } from "./toastQuietContext";
import { TOAST_MOTION } from "./toastMotion";
import { clearToastContext, setToastContextIdentity } from "./toastSession";
import type { Notification } from "@/hooks/useNotifications";

const preferences = (over: Partial<ToastDeliveryPreferences> = {}): ToastDeliveryPreferences => ({
  toastScope: "all",
  focusMode: false,
  quietHoursEnabled: false,
  quietHoursStart: "22:00",
  quietHoursEnd: "06:00",
  ...over,
});

const notification = (over: Partial<Notification> = {}): Notification => ({
  id: "notification-1",
  title: "Neue Meldung",
  message: "Bitte prüfen",
  data: { task_id: "task-1" },
  is_read: false,
  priority: "medium",
  created_at: "2026-12-01T10:00:00.000Z",
  notification_types: { name: "task_assigned", label: "Aufgabe zugewiesen", category: "tasks" },
  ...over,
});

const day = new Date("2026-12-01T12:00:00");

describe("Fachbereiche und Prioritäten", () => {
  it("ordnet jeden der 16 Fachbereiche über die gespeicherte Kategorie zu", () => {
    for (const category of NOTIFICATION_CATEGORIES) {
      expect(resolveNotificationCategory("unbekannt", category)).toBe(category);
      expect(NOTIFICATION_CATEGORY_META[category].toastLabel.length).toBeGreaterThan(0);
    }
  });

  it("leitet Fachbereiche aus Typnamen ab und fällt neutral auf System zurück", () => {
    expect(resolveNotificationCategory("task_decision_request")).toBe("decisions");
    expect(resolveNotificationCategory("task_assigned")).toBe("tasks");
    expect(resolveNotificationCategory("appointment_reminder")).toBe("calendar");
    expect(resolveNotificationCategory("message_received")).toBe("messages");
    expect(resolveNotificationCategory("letter_created")).toBe("documents");
    expect(resolveNotificationCategory("case_item_comment")).toBe("cases");
    expect(resolveNotificationCategory("poll_closed")).toBe("polls");
    expect(resolveNotificationCategory("knowledge_qa_due")).toBe("knowledge");
    expect(resolveNotificationCategory("employee_meeting")).toBe("employee");
    expect(resolveNotificationCategory("team_announcement")).toBe("team");
    expect(resolveNotificationCategory("budget_exceeded")).toBe("system");
    expect(resolveNotificationCategory("voellig_unbekannt")).toBe("system");
    expect(resolveNotificationCategory(null)).toBe("system");
  });

  it("behandelt jede Priorität und jede Bedeutungsebene", () => {
    for (const priority of TOAST_PRIORITIES) {
      expect(severityForNotificationPriority(priority)).toBe(priority === "urgent" ? "urgent" : "info");
    }
    for (const severity of TOAST_SEVERITIES) {
      expect(toastLiveRegionFor(severity)).toBe(severity === "error" || severity === "urgent" ? "assertive" : "polite");
      expect(toastAnnouncementPrefix(severity)).toContain(":");
    }
  });
});

describe("Zustellung über alle Fachbereiche und Prioritäten", () => {
  it("zeigt normale Meldungen in jedem Fachbereich und jeder Priorität", () => {
    for (const category of NOTIFICATION_CATEGORIES) {
      for (const priority of TOAST_PRIORITIES) {
        expect(resolveNotificationDelivery({ priority, category, preferences: preferences(), now: day }).show).toBe(true);
      }
    }
  });

  it("hält Dringendes von jeder Unterdrückungsregel ausgenommen", () => {
    for (const category of NOTIFICATION_CATEGORIES) {
      const situations: ToastDeliveryPreferences[] = [
        preferences({ focusMode: true }),
        preferences({ quietHoursEnabled: true }),
        preferences({ toastScope: "important" }),
        preferences({ disabledToastCategories: [category] }),
        preferences({ disabledToastPriorities: ["urgent"] }),
      ];
      for (const situation of situations) {
        expect(resolveNotificationDelivery({ priority: "urgent", category, preferences: situation, now: day }).show).toBe(true);
      }
      expect(resolveNotificationDelivery({
        priority: "urgent", category, preferences: preferences(), now: day, appVisible: false, inboxVisible: true,
      }).show).toBe(true);
    }
  });

  it("unterdrückt je Situation mit dem passenden Grund", () => {
    const cases: Array<[ToastDeliveryPreferences, string]> = [
      [preferences({ disabledToastCategories: ["tasks"] }), "category-muted"],
      [preferences({ disabledToastPriorities: ["medium"] }), "priority-muted"],
      [preferences({ toastScope: "important" }), "scope-important"],
      [preferences({ focusMode: true }), "focus-mode"],
    ];
    for (const [situation, reason] of cases) {
      const decision = resolveNotificationDelivery({ priority: "medium", category: "tasks", preferences: situation, now: day });
      expect(decision).toEqual({ show: false, reason });
    }
    expect(resolveNotificationDelivery({
      priority: "medium",
      category: "tasks",
      preferences: preferences({ quietHoursEnabled: true }),
      now: new Date("2026-12-01T23:30:00"),
    })).toEqual({ show: false, reason: "quiet-hours" });
    expect(resolveNotificationDelivery({
      priority: "medium", category: "tasks", preferences: preferences(), now: day, appVisible: false,
    })).toEqual({ show: false, reason: "app-hidden" });
    expect(resolveNotificationDelivery({
      priority: "medium", category: "tasks", preferences: preferences(), now: day, inboxVisible: true,
    })).toEqual({ show: false, reason: "inbox-open" });
  });

  it("unterdrückt nur den bereits offenen Zielbereich und nie Wichtiges", () => {
    const workspace = { currentPath: "/tasks?highlight=task-1", targetPath: "/tasks?highlight=task-1", entityId: "task-1" };
    expect(resolveNotificationDelivery({
      priority: "medium", category: "tasks", preferences: preferences(), now: day, workspace,
    })).toEqual({ show: false, reason: "workspace-open" });
    expect(resolveNotificationDelivery({
      priority: "high", category: "tasks", preferences: preferences(), now: day, workspace,
    }).show).toBe(true);
  });

  it("respektiert Ruhezeiten über Mitternacht", () => {
    const night = new Date("2026-12-01T23:30:00");
    expect(resolveNotificationDelivery({
      priority: "medium", category: "tasks", preferences: preferences({ quietHoursEnabled: true }), now: night,
    }).reason).toBe("quiet-hours");
    const morning = new Date("2026-12-01T09:00:00");
    expect(resolveNotificationDelivery({
      priority: "medium", category: "tasks", preferences: preferences({ quietHoursEnabled: true }), now: morning,
    }).show).toBe(true);
  });
});

describe("Dauer, Ton und Handlungen", () => {
  it("bleibt für jede Bedeutungsebene innerhalb der Grenzen und wächst mit Text und Handlung", () => {
    for (const severity of TOAST_SEVERITIES) {
      const short = resolveToastDuration({ severity, message: "Kurz" });
      const long = resolveToastDuration({ severity, message: "Sehr langer Text ".repeat(20), hasAction: true });
      expect(short).toBeGreaterThanOrEqual(TOAST_DURATION_LIMITS.min);
      expect(long).toBeGreaterThan(short);
      expect(long).toBeLessThanOrEqual(TOAST_DURATION_LIMITS.max);
    }
    expect(resolveToastDuration({ severity: "info", message: "x", persistent: true })).toBe(PERSISTENT_TOAST_DURATION);
    expect(resolveToastDuration({ severity: "info", priority: "high", preferences: { duration: 5000, persist: false, persistentFromPriority: "high" } })).toBe(PERSISTENT_TOAST_DURATION);
    expect(TOAST_BASE_DURATION_MS.urgent).toBeGreaterThan(TOAST_BASE_DURATION_MS.success);
  });

  it("wählt den Kategorierton vor dem Standardton", () => {
    expect(resolveCategorySound({ categorySounds: { tasks: "chime" }, soundName: "ping" }, "tasks")).toBe("chime");
    expect(resolveCategorySound({ categorySounds: { tasks: "chime" }, soundName: "ping" }, "messages")).toBe("ping");
    expect(resolveCategorySound({ soundName: "ping" }, null)).toBe("ping");
  });

  it("wählt Abstimmen, Antworten oder Öffnen je Meldungstyp", () => {
    expect(resolveToastActionKind("task_decision_request")).toBe("vote");
    expect(resolveToastActionKind("poll_closed")).toBe("vote");
    expect(resolveToastActionKind("message_received")).toBe("reply");
    expect(resolveToastActionKind("task_decision_comment_received")).toBe("reply");
    expect(resolveToastActionKind("task_created", "/tasks?respond=1")).toBe("reply");
    expect(resolveToastActionKind("task_created")).toBe("open");
    expect(resolveToastActionKind(null)).toBe("open");
  });

  it("führt primär in den Vorgang und zweitens in die Zentrale", () => {
    const task = notification();
    const links = notificationToastLinks(task);
    expect(links.inboxPath).toBe("/notifications?notification=notification-1");
    expect(links.action.label).toBe("Öffnen");
    expect(links.cancel?.label).toBe("In der Zentrale");

    const decision = notification({
      id: "notification-2",
      data: { decision_id: "decision-1" },
      notification_types: { name: "task_decision_request", label: "Entscheidung", category: "decisions" },
    });
    expect(notificationToastLinks(decision).action.label).toBe("Abstimmen");

    const withoutTarget = notification({
      id: "notification-3",
      data: null,
      notification_types: { name: "unbekannt", label: "Unbekannt", category: "system" },
    });
    const fallback = notificationToastLinks(withoutTarget);
    expect(fallback.action.label).toBe("Öffnen");
    expect(fallback.cancel?.label).toBe("In der Zentrale");
  });
});

describe("Gruppierung", () => {
  // Fester Bezugspunkt: Gruppierung rechnet mit Zeitfenster und Frische, deshalb
  // bekommt jeder Aufruf denselben „jetzt“-Wert wie die Fixture.
  const at = Date.parse("2026-12-01T10:00:00.000Z");
  const fresh = (over: Partial<Notification> = {}): Notification =>
    notification({ created_at: new Date(at + 1_000).toISOString(), ...over });
  const start = (entity: Notification, now = at): ToastGroup => {
    const group = addNotificationToGroup(undefined, entity, now);
    if (!group) throw new Error("Meldung sollte eine Gruppe beginnen");
    return group;
  };

  it("bündelt Meldungen desselben Vorgangs und ignoriert doppelte IDs", () => {
    const first = fresh({ id: "a" });
    const second = fresh({ id: "b", title: "Zweite Meldung", message: "Noch etwas" });

    const group = start(first);
    const merged = addNotificationToGroup(group, second, at);
    expect(merged?.count).toBe(2);
    expect(merged?.latest.id).toBe("b");
    expect(merged?.seen.has("a")).toBe(true);
    expect(merged && summarizeToastGroup(merged).title).toBe("2 neue Meldungen");
    expect(addNotificationToGroup(merged ?? group, first, at)).toBe(merged);
  });

  it("fasst nur innerhalb des Zeitfensters zusammen und beginnt danach neu", () => {
    const group = start(fresh({ id: "w1" }));
    const withinWindow = addNotificationToGroup(group, fresh({ id: "w2" }), at + 30_000);
    expect(withinWindow?.count).toBe(2);

    const laterAt = at + TOAST_GROUP_WINDOW_MS + 30_000;
    const late = fresh({
      id: "w3",
      created_at: new Date(at + TOAST_GROUP_WINDOW_MS + 20_000).toISOString(),
    });
    const restarted = withinWindow ? addNotificationToGroup(withinWindow, late, laterAt) : null;
    expect(restarted?.count).toBe(1);
    expect(restarted?.latest.id).toBe("w3");
    expect(restarted?.seen.has("w1")).toBe(false);
    expect(restarted?.windowStartedAt).toBe(laterAt);
  });

  it("lässt gelesene und zu alte Meldungen nicht in Gruppen einfließen", () => {
    const group = start(fresh({ id: "r1" }));
    expect(addNotificationToGroup(group, fresh({ id: "r2", is_read: true }), at)).toBeNull();
    expect(addNotificationToGroup(group, fresh({
      id: "r3",
      created_at: new Date(at - TOAST_MAX_AGE_MS - 60_000).toISOString(),
    }), at)).toBeNull();
    expect(addNotificationToGroup(undefined, fresh({ id: "r4", is_read: true }), at)).toBeNull();
    expect(group.count).toBe(1);
  });

  it("bewertet die Dringlichkeit jeder neuen Gruppe unabhängig", () => {
    const urgent = start(fresh({ id: "u1", priority: "urgent" }));
    expect(urgent.urgent).toBe(true);

    const laterAt = at + TOAST_GROUP_WINDOW_MS + 10_000;
    const later = fresh({
      id: "u2",
      created_at: new Date(at + TOAST_GROUP_WINDOW_MS + 5_000).toISOString(),
    });
    const nextWindow = addNotificationToGroup(urgent, later, laterAt);
    expect(nextWindow?.count).toBe(1);
    expect(nextWindow?.urgent).toBe(false);
    expect(nextWindow && planNotificationToast(nextWindow).urgent).toBe(false);
  });

  it("entfernt abgelaufene Gruppen aus dem Speicher", () => {
    const groups = new Map<string, ToastGroup>();
    const old = start(fresh({ id: "old" }));
    rememberToastGroup(groups, old, at);

    const laterAt = at + TOAST_GROUP_WINDOW_MS + 5_000;
    const next = start(fresh({
      id: "new",
      data: { task_id: "task-9" },
      created_at: new Date(at + TOAST_GROUP_WINDOW_MS + 4_000).toISOString(),
    }), laterAt);
    rememberToastGroup(groups, next, laterAt);

    expect(groups.has(old.key)).toBe(false);
    expect(groups.has(next.key)).toBe(true);
  });

  it("trennt verschiedene Vorgänge, Fachbereiche und Meldungen ohne Objekt", () => {
    const task = toastGroupKey(notification());
    expect(toastGroupKey(notification({ data: { task_id: "task-2" } }))).not.toBe(task);
    expect(toastGroupKey(notification({
      data: { task_id: "task-1" },
      notification_types: { name: "task_assigned", label: "Aufgabe", category: "calendar" },
    }))).not.toBe(task);
    expect(toastGroupKey(notification({ id: "x", data: null }))).toBe("toast-single:x");
  });

  it("begrenzt den Gruppenspeicher und die sichtbaren Hinweise", () => {
    const groups = new Map<string, ToastGroup>();
    for (let index = 0; index < 60; index += 1) {
      rememberToastGroup(groups, start(fresh({ id: `id-${index}`, data: null })), at);
    }
    expect(groups.size).toBe(50);
    expect(MAX_VISIBLE_TOASTS).toBe(3);
  });

  it("plant je Gruppe genau einen Toast mit stabiler ID", () => {
    const group = start(fresh());
    const plan = planNotificationToast(group);
    expect(plan.id).toBe(group.key);
    expect(plan.category).toBe("tasks");
    expect(plan.inboxPath).toContain("notification-1");
  });
});

describe("Bildschirmgrößen", () => {
  it("liefert für Telefon, Tablet und Desktop passende Maße", () => {
    for (const width of [320, 375, 414, 639, 640, 768, 1023, 1024, 1280, 1440, 1920]) {
      for (const height of [568, 667, 844, 900, 1080]) {
        const layout = resolveToastLayout({
          viewportWidth: width,
          viewportHeight: height,
          preferredPosition: "top-right",
          size: "normal",
        });
        expect(layout.width).toBeLessThanOrEqual(width - 24);
        expect(layout.width).toBeGreaterThan(0);
        expect(layout.visibleToasts).toBe(width < 640 ? 2 : 3);
        expect(layout.position).toBe(width < 640 ? "bottom-center" : "top-right");
        expect(layout.offset).toBeGreaterThan(0);
      }
    }
  });

  it("hält Tastatur, sichere Randzone und Felder frei", () => {
    const base = resolveToastLayout({ viewportWidth: 390, viewportHeight: 844, preferredPosition: "bottom-right", size: "normal" });
    const keyboard = resolveToastLayout({
      viewportWidth: 390, viewportHeight: 844, preferredPosition: "bottom-right", size: "normal", keyboardInset: 300,
    });
    expect(keyboard.offset).toBeGreaterThan(base.offset);
    expect(keyboard.offset - base.offset).toBe(300);

    const safe = resolveToastLayout({
      viewportWidth: 390, viewportHeight: 844, preferredPosition: "bottom-right", size: "normal", safeAreaBottom: 34,
    });
    expect(safe.offset - base.offset).toBe(34);

    const field = resolveToastLayout({
      viewportWidth: 390, viewportHeight: 844, preferredPosition: "bottom-right", size: "normal", activeFieldTop: 700,
    });
    expect(field.offset).toBeGreaterThan(base.offset);
    expect(field.offset - base.offset).toBeLessThanOrEqual(844 * 0.45);

    expect(toastBreakpointForWidth(639)).toBe("phone");
    expect(toastBreakpointForWidth(640)).toBe("tablet");
    expect(toastBreakpointForWidth(1024)).toBe("desktop");
  });
});

describe("Privatsphäre und Bewegung", () => {
  it("schützt vertrauliche Inhalte in exponierten Kontexten", () => {
    const focused = { windowFocused: true, fullscreen: false };
    expect(shouldRedactToast({ sensitive: true, settings: { mode: "auto", presentationMode: false }, context: focused })).toBe(false);
    expect(shouldRedactToast({ sensitive: true, settings: { mode: "auto", presentationMode: false }, context: { windowFocused: false, fullscreen: false } })).toBe(true);
    expect(shouldRedactToast({ sensitive: false, settings: { mode: "auto", presentationMode: false }, context: { windowFocused: true, fullscreen: true } })).toBe(true);
    expect(shouldRedactToast({ sensitive: true, settings: { mode: "always", presentationMode: false }, context: focused })).toBe(true);
    expect(shouldRedactToast({ sensitive: false, settings: { mode: "off", presentationMode: false }, context: { windowFocused: false, fullscreen: false } })).toBe(false);
    expect(shouldRedactToast({ sensitive: false, settings: { mode: "off", presentationMode: true }, context: focused })).toBe(true);
  });

  it("bleibt bei kurzen, dezenten Bewegungen", () => {
    expect(TOAST_MOTION.enterMs).toBeLessThanOrEqual(200);
    expect(TOAST_MOTION.exitMs).toBeLessThan(TOAST_MOTION.enterMs);
    expect(TOAST_MOTION.enterDistancePx).toBeLessThanOrEqual(8);
    expect(TOAST_MOTION.stackScaleStep).toBeLessThanOrEqual(0.03);
  });
});

// ── Gerenderte Toasts: echte Sonner-Ausgabe mit gemockten Anzeigeeinstellungen ──

const displayState = vi.hoisted(() => ({
  value: {
    position: "bottom-right" as const,
    size: "normal" as const,
    duration: 60000,
    persist: false,
    soundEnabled: false,
    soundName: "ping",
    soundVolume: 0.5,
    categorySounds: {},
    toastScope: "all" as const,
    focusMode: false,
    quietHoursEnabled: false,
    quietHoursStart: "22:00",
    quietHoursEnd: "06:00",
    disabledToastCategories: [],
    disabledToastPriorities: [],
    persistentFromPriority: "off" as const,
    privacyMode: "auto" as const,
    presentationMode: false,
  },
}));

vi.mock("@/hooks/useNotificationDisplayPreferences", () => ({
  useNotificationDisplayPreferences: () => ({
    preferences: displayState.value,
    setPreferences: () => undefined,
    resetPreferences: () => undefined,
  }),
}));

vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));

const renderToaster = (children?: ReactNode) => render(<>{children}<Toaster /></>);

beforeEach(() => {
  // jsdom-Fenster hat keinen Fokus; im Browser ist ein sichtbares Fenster fokussiert.
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
const visibleToasts = () => document.querySelectorAll('[data-sonner-toast][data-visible="true"]');

afterEach(async () => {
  vi.restoreAllMocks();
  resetSuccessToastHold();
  resetActionErrorDeduplication();
  await act(async () => {
    clearToastContext({ userId: null, tenantId: null });
    toast.dismiss();
    setToastPrivacySettings(DEFAULT_TOAST_PRIVACY_SETTINGS);
  });
  displayState.value = {
    ...displayState.value,
    position: "bottom-right",
    size: "normal",
    presentationMode: false,
  };
});

describe("Gerenderte Toasts", () => {
  it("zeigt Titel, Fachbereich, Handlungen und Schließen-Beschriftung", async () => {
    renderToaster();
    await act(async () => {
      notify.info("Aufgabe zugewiesen", {
        id: "render-1",
        category: "tasks",
        description: "Bitte prüfen",
        duration: 60000,
        action: { label: "Öffnen", onClick: () => undefined },
        cancel: { label: "In der Zentrale", onClick: () => undefined },
      });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(1));
    expect(screen.getByText("Aufgabe")).toBeInTheDocument();
    expect(screen.getByText("Aufgabe zugewiesen")).toBeInTheDocument();
    expect(screen.getByText("Bitte prüfen")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Öffnen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "In der Zentrale" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Benachrichtigung schließen" })).toBeInTheDocument();
    // Akzent und Symbol kommen aus der Meldung selbst, nicht aus Typ-Klassen
    // des Toasters; so gibt es genau eine Quelle für die Bedeutungsebene.
    expect(document.querySelector("[data-sonner-toast]")?.classList.contains("toast-severity-info")).toBe(true);
  });

  it("behält den Vertraulichkeitsschutz bei nachträglichen Aktualisierungen", async () => {
    renderToaster();
    await act(async () => {
      setToastPrivacySettings({ mode: "always", presentationMode: false });
      notify.info("Vertraulicher Vorgang", {
        id: "privacy-sticky",
        description: "Name der Person",
        category: "employee",
        sensitive: true,
        duration: 60000,
      });
    });
    await waitFor(() => expect(screen.getByText("Vertrauliche Meldung")).toBeInTheDocument());

    // Ein Update derselben Kennung ohne erneutes sensitive-Merkmal darf weder
    // Titel noch Auszug sichtbar machen.
    await act(async () => {
      notify.info("Nachtrag zum Vorgang", {
        id: "privacy-sticky",
        description: "Weiterer Name",
        category: "employee",
        duration: 60000,
      });
    });

    expect(screen.queryByText("Nachtrag zum Vorgang")).toBeNull();
    expect(screen.queryByText("Weiterer Name")).toBeNull();
    expect(screen.getByText("Vertrauliche Meldung")).toBeInTheDocument();
  });

  it("kündigt Fehler sofort an und ist per Tastatur erreichbar", async () => {
    renderToaster();
    await act(async () => {
      notify.error("Speichern fehlgeschlagen", {
        id: "a11y-error",
        category: "tasks",
        description: "Bitte erneut versuchen",
        duration: 60000,
        action: { label: "Erneut versuchen", onClick: () => undefined },
      });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(1));
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Fehler:");
    expect(alert.textContent).toContain("Speichern fehlgeschlagen");
    expect(screen.getByRole("region", { name: /Benachrichtigungen/ })).toBeInTheDocument();

    const toaster = document.querySelector("[data-sonner-toaster]");
    expect(toaster?.getAttribute("tabindex")).toBe("-1");
    expect(document.querySelector("[data-sonner-toast]")?.getAttribute("tabindex")).toBe("0");

    await act(async () => {
      fireEvent.keyDown(document.body, { key: "t", code: "KeyT", altKey: true });
    });
    await waitFor(() => expect(document.activeElement).toBe(toaster));
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Benachrichtigung schließen" })).toBeInTheDocument();
  });

  it("unterbricht bei normalen Meldungen nicht mit einer Sofortansage", async () => {
    renderToaster();
    await act(async () => {
      notify.info("Routinevorgang", { id: "a11y-info", category: "tasks", duration: 60000 });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(1));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("zeigt jeden der 16 Fachbereiche mit eigenem Label und dringende Meldungen mit eigenem Akzent", async () => {
    renderToaster();
    await act(async () => {
      for (const category of NOTIFICATION_CATEGORIES) {
        notify.info(`Meldung ${category}`, { id: `category-${category}`, category, duration: 60000 });
      }
      notify.urgent("Dringende Entscheidung", { id: "urgent-toast", category: "decisions", duration: 60000 });
    });
    await waitFor(() => expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(NOTIFICATION_CATEGORIES.length + 1));
    for (const category of NOTIFICATION_CATEGORIES) {
      expect(screen.getAllByText(NOTIFICATION_CATEGORY_META[category].toastLabel, { exact: true }).length).toBeGreaterThan(0);
    }
    expect(document.querySelector('[data-sonner-toast].toast-severity-urgent')).not.toBeNull();
  });

  it("aktualisiert bei gleicher ID statt einen zweiten Toast zu stapeln", async () => {
    renderToaster();
    await act(async () => {
      notify.info("Erste Fassung", { id: "render-same", category: "tasks", duration: 60000 });
      notify.info("Zweite Fassung", { id: "render-same", category: "tasks", duration: 60000 });
    });
    await waitFor(() => expect(screen.getByText("Zweite Fassung")).toBeInTheDocument());
    expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(1);
  });

  it("entfernt beim Arbeitskontextwechsel sichtbare Hinweise und alte Abschlüsse", async () => {
    renderToaster();
    let progress: ReturnType<typeof notify.progress> | null = null;
    await act(async () => {
      setToastContextIdentity({ userId: "user-a", tenantId: "tenant-1" });
      notify.info("Alte Meldung", { id: "context-old", category: "tasks", duration: 60000 });
      progress = notify.progress("Export läuft", { category: "documents" });
    });
    await waitFor(() => expect(visibleToasts().length).toBeGreaterThan(0));

    await act(async () => {
      clearToastContext({ userId: null, tenantId: null });
    });
    await waitFor(() => expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(0));

    // Der Abschluss des alten Fortschritts darf im neuen Kontext nicht erscheinen.
    await act(async () => {
      progress?.success("Export fertig");
    });
    expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(0);
  });

  it("verschluckt beim Wechsel keine gültigen Hinweise des neuen Kontexts", async () => {
    renderToaster();
    await act(async () => {
      setToastContextIdentity({ userId: "user-a", tenantId: "tenant-1" });
      notify.info("Altes Konto", { id: "context-a", category: "tasks", duration: 60000 });
    });
    await waitFor(() => expect(screen.queryByText("Altes Konto")).not.toBeNull());

    await act(async () => {
      // Der Provider setzt die neue Identität vor dem Aufräum-Effekt; ein
      // Hinweis aus diesem Fenster gehört bereits zum neuen Kontext.
      setToastContextIdentity({ userId: "user-b", tenantId: "tenant-1" });
      notify.info("Neues Konto", { id: "context-b", category: "tasks", duration: 60000 });
      clearToastContext({ userId: "user-b", tenantId: "tenant-1" });
    });
    await waitFor(() => expect(screen.queryByText("Altes Konto")).toBeNull());
    expect(screen.getByText("Neues Konto")).toBeInTheDocument();

    // Auch unmittelbar nach dem Wechsel erscheint ein neuer Hinweis.
    await act(async () => {
      notify.info("Nach dem Wechsel", { id: "context-c", category: "tasks", duration: 60000 });
    });
    expect(await screen.findByText("Nach dem Wechsel")).toBeInTheDocument();
  });

  it("begrenzt sichtbare Hinweise auf dem Desktop und passt sich dem Telefon an", async () => {
    renderToaster();
    await act(async () => {
      for (let index = 0; index < 5; index += 1) {
        notify.info(`Meldung ${index}`, { id: `limit-${index}`, category: "tasks", duration: 60000 });
      }
    });
    await waitFor(() => expect(visibleToasts().length).toBe(3));

    const originalWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    await act(async () => {
      window.dispatchEvent(new Event("resize"));
    });
    await waitFor(() => expect(visibleToasts().length).toBe(2));
    Object.defineProperty(window, "innerWidth", { configurable: true, value: originalWidth });
  });

  it("zeigt vertrauliche Inhalte im Präsentationsmodus nur neutral", async () => {
    displayState.value = { ...displayState.value, presentationMode: true };
    renderToaster();
    await act(async () => {
      notify.info("Fall Müller", {
        id: "render-secret",
        category: "cases",
        description: "Vertraulicher Auszug",
        duration: 60000,
        action: { label: "Öffnen", onClick: () => undefined },
        cancel: { label: "In der Zentrale", onClick: () => undefined },
        quickActions: [{
          id: "quick-1",
          label: "Erledigt",
          successMessage: "Erledigt",
          run: async () => undefined,
        }],
        sensitive: true,
      });
    });
    await waitFor(() => expect(screen.getByText("Vertrauliche Meldung")).toBeInTheDocument());
    expect(screen.queryByText("Fall Müller")).not.toBeInTheDocument();
    expect(screen.queryByText("Vertraulicher Auszug")).not.toBeInTheDocument();
    // Auch Kategorie, Zweitaktion und Sofort-Aktionen verraten nichts.
    expect(document.querySelector(".toast-category-cases")).toBeNull();
    expect(screen.queryByRole("button", { name: "Öffnen" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "In der Zentrale" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Erledigt" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Schnellaktionen" })).not.toBeInTheDocument();
  });

  it("entfernt sichtbare vertrauliche Toasts beim Aktivieren des Präsentationsmodus", async () => {
    const { rerender } = renderToaster();
    await act(async () => {
      notify.info("Fall Müller", {
        id: "dismiss-secret",
        duration: 60000,
        sensitive: true,
      });
    });
    await waitFor(() => expect(visibleToasts().length).toBe(1));

    displayState.value = { ...displayState.value, presentationMode: true };
    await act(async () => {
      rerender(<><Toaster /></>);
    });

    await waitFor(() => expect(visibleToasts().length).toBe(0));
  });

  it("begrenzt Fortschrittswerte auf 0 bis 100 und rundet sie", () => {
    expect(normalizeToastProgress(-20)).toBe(0);
    expect(normalizeToastProgress(42.6)).toBe(43);
    expect(normalizeToastProgress(120)).toBe(100);
    expect(normalizeToastProgress(Number.NaN)).toBeUndefined();
    expect(normalizeToastProgress(undefined)).toBeUndefined();
  });

  it("aktualisiert eine laufende Fortschrittsmeldung an Ort und Stelle", async () => {
    renderToaster();
    let task!: ReturnType<typeof notify.progress>;

    await act(async () => {
      task = notify.progress("Brief wird erstellt", {
        id: "progress-1",
        category: "documents",
        description: "Briefdaten werden geladen",
        progress: 10,
        duration: 60000,
      });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(1));
    expect(screen.getByText("Brief wird erstellt")).toBeInTheDocument();
    expect(screen.getByText("Briefdaten werden geladen")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "10");

    await act(async () => {
      task.update({ description: "PDF wird erzeugt", progress: 55 });
    });

    await waitFor(() => expect(screen.getByText("PDF wird erzeugt")).toBeInTheDocument());
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "55");
    expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(1);

    await act(async () => {
      task.success("PDF erstellt");
    });

    await waitFor(() => expect(screen.getByText("PDF erstellt")).toBeInTheDocument());
    expect(screen.queryByText("PDF wird erzeugt")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(1);
    expect(document.querySelector('[data-sonner-toast].toast-severity-success')).not.toBeNull();
  });

  it("verwirft Zwischenstand und Abschluss nach einem Mandantenwechsel", async () => {
    renderToaster();
    let oldTask!: ReturnType<typeof notify.progress>;

    await act(async () => {
      setToastContextIdentity({ userId: "user-a", tenantId: "tenant-1" });
      oldTask = notify.progress("Export läuft", { id: "progress-context", progress: 20 });
    });
    await waitFor(() => expect(screen.getByText("Export läuft")).toBeInTheDocument());

    await act(async () => {
      // Der Provider setzt den neuen Kontext vor dem Aufräum-Effekt.
      setToastContextIdentity({ userId: "user-a", tenantId: "tenant-2" });
      clearToastContext({ userId: "user-a", tenantId: "tenant-2" });
    });

    await act(async () => {
      oldTask.update({ description: "PDF wird erzeugt", progress: 80 });
      oldTask.success("Export abgeschlossen");
    });

    expect(screen.queryByText("PDF wird erzeugt")).not.toBeInTheDocument();
    expect(screen.queryByText("Export abgeschlossen")).not.toBeInTheDocument();
    await waitFor(() => expect(visibleToasts().length).toBe(0));

    // Ein neuer Vorgang darf dieselbe Kennung verwenden; das verspätete
    // Aufräumen des alten Vorgangs schließt ihn nicht.
    let newTask!: ReturnType<typeof notify.progress>;
    await act(async () => {
      newTask = notify.progress("Neuer Export läuft", { id: "progress-context", progress: 10 });
    });
    await waitFor(() => expect(screen.getByText("Neuer Export läuft")).toBeInTheDocument());

    await act(async () => {
      oldTask.dismiss();
    });
    expect(screen.getByText("Neuer Export läuft")).toBeInTheDocument();

    await act(async () => {
      newTask.success("Neuer Export abgeschlossen");
    });
    await waitFor(() => expect(screen.getByText("Neuer Export abgeschlossen")).toBeInTheDocument());
  });

  it("wandelt eine laufende Meldung in eine Fehlermeldung um", async () => {
    renderToaster();
    let task!: ReturnType<typeof notify.progress>;

    await act(async () => {
      task = notify.progress("Export läuft", { id: "progress-error", category: "documents", progress: 25 });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(1));

    await act(async () => {
      task.error("Export fehlgeschlagen", { description: "Keine Verbindung zum Speicher." });
    });

    await waitFor(() => expect(screen.getByText("Export fehlgeschlagen")).toBeInTheDocument());
    expect(screen.getByText("Keine Verbindung zum Speicher.")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(1);
    expect(document.querySelector('[data-sonner-toast].toast-severity-error')).not.toBeNull();
  });

  it("hält normale Erfolge zurück, solange ein Editor ungespeicherte Änderungen hat", async () => {
    renderToaster();

    await act(async () => {
      holdSuccessToasts("editor-test");
      notify.success("Gespeichert", { duration: 60000 });
    });
    expect(visibleToasts().length).toBe(0);

    await act(async () => {
      releaseSuccessToasts("editor-test");
      notify.success("Gespeichert", { id: "after-editor-release", duration: 60000 });
    });

    await waitFor(() => expect(screen.getByText("Gespeichert")).toBeInTheDocument());
    expect(visibleToasts().length).toBe(1);
  });

  it("lässt Fehler, Konflikte und Dringendes trotz ungespeicherter Änderungen sichtbar", async () => {
    renderToaster();

    await act(async () => {
      holdSuccessToasts("editor-test");
      notify.error("Speichern fehlgeschlagen", { id: "quiet-error", duration: 60000 });
      notify.warning("Konflikt erkannt", { id: "quiet-conflict", duration: 60000 });
      notify.urgent("Dringende Freigabe", { id: "quiet-urgent", duration: 60000 });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(3));
    expect(screen.getByText("Speichern fehlgeschlagen")).toBeInTheDocument();
    expect(screen.getByText("Konflikt erkannt")).toBeInTheDocument();
    expect(screen.getByText("Dringende Freigabe")).toBeInTheDocument();
  });

  it("zeigt den Abschluss eines ausdrücklich gestarteten Fortschritts weiterhin", async () => {
    renderToaster();
    let task!: ReturnType<typeof notify.progress>;

    await act(async () => {
      holdSuccessToasts("editor-test");
      task = notify.progress("Import läuft", { id: "quiet-progress", progress: 20 });
    });
    await waitFor(() => expect(screen.getByText("Import läuft")).toBeInTheDocument());

    await act(async () => {
      task.success("Import abgeschlossen", { description: "Die Daten wurden übernommen." });
    });

    await waitFor(() => expect(screen.getByText("Import abgeschlossen")).toBeInTheDocument());
    expect(screen.getByText("Die Daten wurden übernommen.")).toBeInTheDocument();
    expect(visibleToasts().length).toBe(1);
  });

  it("erklärt eine fehlgeschlagene Aktion mit Wirkung, nächstem Schritt und Retry", async () => {
    renderToaster();
    const retry = vi.fn();

    await act(async () => {
      notify.actionError("Speichern", {
        id: "action-error",
        category: "tasks",
        error: new Error('duplicate key value violates unique constraint "tasks_title_key"'),
        impact: "Die Änderung wurde nicht gespeichert.",
        nextStep: "Prüfen Sie die Angaben und versuchen Sie es erneut.",
        retry,
      });
    });

    await waitFor(() => expect(screen.getByText("Speichern fehlgeschlagen")).toBeInTheDocument());
    expect(screen.getByText("Die Änderung wurde nicht gespeichert. Prüfen Sie die Angaben und versuchen Sie es erneut.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeInTheDocument();
    expect(screen.queryByText(/duplicate key/i)).not.toBeInTheDocument();
  });

  it("bietet bei abgelaufener Sitzung einen Weg zur erneuten Anmeldung", async () => {
    renderToaster();
    const onReauthenticate = vi.fn();

    await act(async () => {
      notify.actionError("Speichern", {
        id: "action-error-session",
        error: new Error("JWT expired"),
        onReauthenticate,
      });
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Neu anmelden" })).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Neu anmelden" }));
    });
    expect(onReauthenticate).toHaveBeenCalledTimes(1);
  });

  it("bietet bei Konflikten den fachlichen Konfliktvergleich an", async () => {
    renderToaster();
    const onCompareConflict = vi.fn();

    await act(async () => {
      notify.actionError("Zuweisung speichern", {
        id: "action-error-conflict",
        error: { code: "23505", message: "duplicate key" },
        onCompareConflict,
      });
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Konfliktvergleich" })).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Konfliktvergleich" }));
    });
    expect(onCompareConflict).toHaveBeenCalledTimes(1);
  });

  it("bietet bei veraltetem Stand das Neuladen der Ansicht an", async () => {
    renderToaster();
    const onReload = vi.fn();

    await act(async () => {
      notify.actionError("Eintrag öffnen", {
        id: "action-error-not-found",
        error: { code: "PGRST116", message: "0 rows" },
        onReload,
      });
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Ansicht neu laden" })).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ansicht neu laden" }));
    });
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it("kombiniert Wiederholen mit der passenden Recovery-Aktion", async () => {
    renderToaster();
    const retry = vi.fn();
    const onReload = vi.fn();

    await act(async () => {
      notify.actionError("Synchronisieren", {
        id: "action-error-retry-recovery",
        error: new Error("Failed to fetch"),
        retry,
        onReload,
      });
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Ansicht neu laden" })).toBeInTheDocument();
  });

  it("fasst wiederkehrende gleiche Fehler zu einer Meldung zusammen", async () => {
    renderToaster();

    await act(async () => {
      notify.actionError("Synchronisieren", {
        error: new Error("Failed to fetch"),
        dedupeKey: "same-sync-error",
        dedupeWindowMs: 8000,
      });
      notify.actionError("Synchronisieren", {
        error: new Error("Failed to fetch"),
        dedupeKey: "same-sync-error",
        dedupeWindowMs: 8000,
      });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(1));
    expect(screen.getAllByText("Synchronisieren fehlgeschlagen")).toHaveLength(1);
  });

  it("zeigt einen wiederkehrenden Fehler nach dem Schließen erneut an", async () => {
    renderToaster();
    let firstId: string | number = "";

    await act(async () => {
      firstId = notify.actionError("Synchronisieren", {
        error: new Error("Failed to fetch"),
        dedupeKey: "same-sync-error-after-close",
        dedupeWindowMs: 8000,
        duration: 60000,
      });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(1));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Benachrichtigung schließen" }));
    });
    await waitFor(() => expect(visibleToasts().length).toBe(0));

    let secondId: string | number = "";
    await act(async () => {
      secondId = notify.actionError("Synchronisieren", {
        error: new Error("Failed to fetch"),
        dedupeKey: "same-sync-error-after-close",
        dedupeWindowMs: 8000,
        duration: 60000,
      });
    });

    await waitFor(() => expect(visibleToasts().length).toBe(1));
    expect(screen.getAllByText("Synchronisieren fehlgeschlagen")).toHaveLength(1);
    expect(secondId).toBe(firstId);
  });

  it("ersetzt technische Fehlertexte auch bei bestehenden notify.error-Aufrufen", async () => {
    renderToaster();

    await act(async () => {
      notify.error("Fehler", {
        id: "legacy-technical-error",
        description: 'new row violates row-level security policy for table "tasks"',
      });
    });

    await waitFor(() => expect(screen.getByText("Aktion fehlgeschlagen")).toBeInTheDocument());
    expect(screen.getByText(/nicht abgeschlossen/)).toBeInTheDocument();
    expect(screen.queryByText(/row-level security/i)).not.toBeInTheDocument();
  });

  it("bietet eine direkte Rückgängig-Handlung und ersetzt die Meldung danach", async () => {
    renderToaster();
    const onUndo = vi.fn().mockResolvedValue(undefined);

    await act(async () => {
      notify.undoable("Tag gelöscht", {
        id: "undo-1",
        category: "system",
        description: "Der Tag wurde entfernt.",
        onUndo,
        undoneMessage: "Löschung rückgängig gemacht",
      });
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Rückgängig" })).toBeInTheDocument());
    expect(screen.getByText("Der Tag wurde entfernt.")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Rückgängig" }));
    });

    await waitFor(() => expect(onUndo).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("Löschung rückgängig gemacht")).toBeInTheDocument());
    expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(1);
    expect(screen.queryByRole("button", { name: "Rückgängig" })).not.toBeInTheDocument();
  });

  it("bietet nach einem fehlgeschlagenen Rückgängigmachen einen erneuten Versuch an", async () => {
    renderToaster();
    const onUndo = vi.fn().mockRejectedValue(new Error("Datenbank nicht erreichbar"));

    await act(async () => {
      notify.undoable("Zuweisung geändert", { id: "undo-error", onUndo });
    });

    await waitFor(() => expect(screen.getByRole("button", { name: "Rückgängig" })).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Rückgängig" }));
    });

    await waitFor(() => expect(screen.getByText("Rückgängig machen fehlgeschlagen")).toBeInTheDocument());
    expect(screen.getByText("Datenbank nicht erreichbar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeInTheDocument();
    expect(document.querySelectorAll("[data-sonner-toast]").length).toBe(1);
  });

  it("übernimmt Position und Größe aus den Einstellungen", async () => {
    displayState.value = { ...displayState.value, position: "top-center", size: "large" };
    renderToaster();
    await act(async () => {
      notify.info("Große Meldung", { id: "render-large", category: "tasks", duration: 60000 });
    });
    await waitFor(() => expect(document.querySelector('[data-sonner-toast].toast-large')).not.toBeNull());
    expect(document.querySelector('[data-sonner-toaster][data-y-position="top"]')).not.toBeNull();
  });
});
