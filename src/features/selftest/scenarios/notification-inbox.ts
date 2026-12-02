import { supabase } from "@/integrations/supabase/client";
import { REQUIRED_NOTIFICATION_TYPES } from "../notificationTypeExpectations";
import type { TestScenario } from "../types";
import { SELFTEST_PREFIX } from "../runner";
import { describeError } from "../verify";
import {
  assessDeliveryHealth, normalizeDeliveryHealth, type DeliveryHealthRow,
} from "@/features/notifications/deliveryHealth";
import {
  NOTIFICATION_PAGE_SIZE, notificationPageCount, notificationPageRange, notificationSearchOr,
} from "@/features/notifications/historyQuery";
import {
  base64FromBytes, planPushDeviceRelease, pushSubscriptionRow, runPushDeviceRelease,
} from "@/features/notifications/pushDeviceBinding";
import {
  NOTIFICATION_CATEGORIES, NOTIFICATION_CATEGORY_META, resolveNotificationCategory,
} from "@/features/notifications/notificationCategories";
import {
  TOAST_SEVERITIES, TOAST_SEVERITY_META, severityForKind, severityForNotificationPriority,
  severityForVariant,
} from "@/features/notifications/toastSeverity";
import { resolveToastActionKind, TOAST_ACTION_LABELS } from "@/features/notifications/toastActions";
import {
  DEFAULT_TOAST_DURATION_PREFERENCES, PERSISTENT_TOAST_DURATION, TOAST_BASE_DURATION_MS,
  TOAST_DURATION_LIMITS, resolveToastDuration,
} from "@/features/notifications/toastDuration";
import {
  MAX_VISIBLE_TOASTS, addNotificationToGroup, summarizeToastGroup, toastGroupKey, TOAST_GROUP_WINDOW_MS,
} from "@/features/notifications/toastGrouping";
import { planNotificationToast } from "@/features/notifications/notificationToast";
import { notificationInboxTarget } from "@/features/notifications/toastActions";
import {
  isWithinQuietHours, resolveNotificationDelivery, type ToastDeliveryPreferences,
} from "@/features/notifications/toastDelivery";
import {
  isCategoryToastEnabled, isPriorityToastEnabled, resolveCategorySound, shouldPersistForPriority,
} from "@/features/notifications/toastPreferences";
import { resolveToastLayout } from "@/features/notifications/toastLayout";
import { toastAnnouncementPrefix, toastLiveRegionFor } from "@/features/notifications/toastA11y";
import { isCurrentToastWorkspace, shouldSuppressForOpenWorkspace } from "@/features/notifications/toastContext";
import {
  REDACTED_TOAST_MESSAGE, shouldRedactToast, type ToastPrivacyContext, type ToastPrivacySettings,
} from "@/features/notifications/toastPrivacy";
import { TOAST_MOTION, toastMotionCssVariables } from "@/features/notifications/toastMotion";
import {
  claimNotificationDisplay, shouldOfferToast, TOAST_CLAIM_TTL_MS,
} from "@/features/notifications/toastDisplayClaim";
import {
  belongsToCurrentToastContext, toastsToDismiss, type ToastContextSnapshot,
} from "@/features/notifications/toastSession";
import {
  forgetSensitiveToastId, isPresentationShieldShortcut, isSensitiveToastId, rememberSensitiveToastId,
} from "@/features/notifications/toastPrivacy";
import {
  burstSummaryMessage,
  createNotificationBurst,
  NOTIFICATION_BURST_WINDOW_MS,
  planBurstToast,
  type NotificationBurstDecision,
} from "@/features/notifications/notificationBurst";
import {
  countMissedNotifications,
  MISSED_NOTIFICATION_MIN_AGE_MS,
  missedNotificationsMessage,
} from "@/features/notifications/missedNotifications";
import {
  deliberateMuteReason, isDeliberateMuteReason, pushBelongsToContext, pushHandoverKey, suppressesPush,
  type PushHandoverPayload,
} from "@/features/notifications/pushHandover";
import { resolveActionOutcome } from "@/features/notifications/actionOutcome";
import {
  MAX_TOAST_QUICK_ACTIONS, planToastQuickActions,
} from "@/features/notifications/toastQuickActions";
import type { Notification } from "@/hooks/useNotifications";

const tag = (run: string, label: string) => `${SELFTEST_PREFIX} ${label} (${run})`;

export const notificationInboxScenario: TestScenario = {
  id: "notification-inbox",
  title: "Benachrichtigungs-Inbox (Erzeugen, Gelesen-Markieren, Zurücksetzen und Zugriffsgrenze)",
  description: "Erzeugt eine echte In-App-Benachrichtigung im eigenen Büro, markiert sie als gelesen, setzt sie wieder auf ungelesen zurück und prüft, dass fremde Benachrichtigungen weder lesbar noch über einen fremden Nutzerbezug änderbar sind.",
  touches: ["notifications", "notification_deliveries", "user_notification_privacy", "push_subscriptions", "mobile_push_tokens", "user_sessions"],
  features: ["notifications", "dashboard"],
  checks: [
    "Eine Benachrichtigung wird mit Mandant, Typ und Deep-Link-Daten angelegt und ist ungelesen",
    "Als-gelesen-Markieren setzt is_read und read_at und ist erneut lesbar",
    "Zurücksetzen setzt die Benachrichtigung wieder auf ungelesen und leert read_at",
    "Alle clientseitig erzeugten Meldungstypen sind im Büro aktiv vorhanden",
    "Fremde Benachrichtigungen liefern keine Zeilen, und ein Update mit fremdem Nutzerbezug ändert die eigene Zeile nicht",
    "Die mandantengebundene Meldung entsteht im eigenen Mandanten und wird für einen fremden Mandanten mit 42501 abgewiesen",
    "Die Zustell-Outbox legt je Kanal und Zielgerät eine Zeile an, setzt den Status erst nach bestätigtem Versand und wiederholt Fehler mit Backoff",
    "Ein Mobile-Ticket bleibt bis zum Receipt offen; ein Receipt-Fehler beendet die Zustellung und deaktiviert das Gerät",
    "Kritische Meldungen (Frist, Friständerung, Rückzug, Alarm) stoßen die Outbox sofort an, andere warten auf den Cron, und ein zweiter Anstoß sendet dieselbe Zustellung nicht erneut",
    "Die Kennzahlen-Sicht fasst je Mandant offene, in Zustellung befindliche und endgültig fehlgeschlagene Zustellungen zusammen und nennt das Alter der ältesten offenen Zustellung",
    "Eine unbestätigte kritische Meldung wird nach der Kulanzzeit zur roten Warnung; vorher bleibt sie ein Prüfhinweis, und die Schwellen prüft ein reiner Logikschritt",
    "Ein im fünften Versuch abgebrochener Zustellversuch bleibt nicht in Zustellung hängen: Nach Ablauf der Lease wird er endgültig fehlgeschlagen, während ein laufender Versuch und eine Zeile mit Restbudget unangetastet bleiben",
    "Vor jedem Versuch wird die Zustellberechtigung neu geprüft: Nach einem Büroaustritt, abgeschaltetem Push, abgemeldetem Gerät, Gelesen-Status oder einer zurückgezogenen Entscheidung wird nicht gesendet, in Ruhezeiten wird bis zu deren Ende gewartet",
    "Jeder Zustellversuch hat eine eigene Kennung: Eine verspätete Rückmeldung eines älteren Workers wird abgewiesen, nur der laufende Versuch verbucht, und jede Beendigung verbraucht die Kennung",
    "Ein dauerhaft nicht abrufbares Receipt wird nach sechs Stunden als ungeklärt (unknown) abgeschlossen und nicht weiter abgefragt; frische und bestätigte Receipts bleiben unberührt",
    "Auch der Receipt-Abruf hat eine eigene Kennung: Ein verspätetes Receipt-Ergebnis wird abgewiesen, abgeschlossene Receipts bleiben unverändert und ein abgelöster Abruf deaktiviert kein Gerät",
    "Push-Meldungen zeigen ohne eigene Wahl nur einen neutralen Hinweis; voller Text, neutraler Hinweis und textloser Hinweis sind je Person wählbar, und die Meldung in der App bleibt vollständig",
    "Ruhezeiten und die persönliche Push-Einstellung gelten in allen Fachbereichen gleich; nur die begründeten kritischen Meldungen (Frist, Friständerung, Rückzug, Alarm) werden nie zurückgestellt",
    "Der Ungelesen-Zähler stammt aus einer eigenen Zählabfrage und nicht aus der geladenen Seite; Blättern und Filtern der Historie übernimmt die Datenbank",
    "Jede Meldung erhält im Toast ihren Fachbereich (Symbol und Kurzlabel): Die gespeicherte Kategorie hat Vorrang, sonst entscheidet der Typname, zuletzt bleibt System",
    "Erfolg, Information, Warnung, Fehler und dringend sind an Akzentkante, Symbol und Farbton unterscheidbar; eine eingehende Glocken-Meldung ist Information, nur Priorität „urgent“ wird dringend",
    "Jede eingehende Meldung bietet im Toast die passende Handlung: abstimmen bei Entscheidungs- und Abstimmungsanfragen, antworten bei Nachrichten und Kommentaren, sonst den Vorgang öffnen",
    "Die Anzeigedauer folgt Bedeutung und Textmenge, wächst mit einer Handlung und der persönlichen Einstellung, bleibt aber begrenzt; kritische, fortbestehende Probleme stehen bis zum Schließen",
    "Meldungen zum selben Vorgang erscheinen als ein gemeinsamer Toast mit Anzahl und neuester Meldung, eine bereits gemeldete Meldung löst keinen zweiten Toast aus, und höchstens drei Toasts sind gleichzeitig sichtbar",
    "Jeder Meldungs-Toast führt zweitens in die Benachrichtigungszentrale auf genau seinen Eintrag, der dort hervorgehoben wird; weder Schließen noch automatisches Ausblenden setzen einen Lesestatus",
    "Unterbrechungsarm: Normale Meldungen bleiben in Ruhezeiten, im Fokusmodus, bei unsichtbarem Fenster und bei offener Zentrale still und erscheinen nur in der Zentrale; dringende Meldungen erscheinen immer",
  ],
  limitations: [
    "Die Zustellung je Fach-Trigger (Aufgaben, Termine, Nachrichten, Freigaben) prüft das Szenario nicht; es erzeugt seine Benachrichtigung direkt über die Inbox-Tabelle.",
    "Push-Versand, Glocke, Realtime-Aktualisierung und die Oberfläche der Benachrichtigungsseite werden nicht geprüft.",
    "Der Schritt braucht mindestens einen aktiven Benachrichtigungstyp im Büro; fehlt er, meldet das Szenario das als Befund statt still zu bestehen.",
    "Die mandantengebundene Meldung wird nur mit dem eigenen Mandanten und einem zufälligen Fremdmandanten geprüft; die Zustellung an einzelne Empfängerrollen deckt sie nicht ab.",
    "Der Outbox-Schritt prüft Statuswechsel, Backoff und Receipt-Verbuchung in der Datenbank; ein echter Push-Versand, Expo-Receipts und der Cron-Lauf werden nicht ausgeführt.",
    "Die erneute Zustellprüfung läuft gegen die echten Regeln des Büros, aber mit angelegten Testzeilen: Austritt, Ruhezeitverschiebung und Rückzug werden in der Transaktion erzeugt und zurückgerollt, nicht in der Oberfläche bedient.",
    "Die Versuchskennung belegt nur, dass eine verspätete Rückmeldung nichts mehr ändert; ob der Kanal denselben Push nach einem Absturz tatsächlich ein zweites Mal sendet, kann kein Test ausschließen – die Outbox liefert mindestens einmal.",
    "Ein erfolgreiches Receipt belegt die Übergabe an APNs/FCM, nicht die Anzeige auf dem Gerät; die Anzeige selbst kann kein Selbsttest prüfen.",
    "Die Receipt-Kennung belegt nur, dass ein verspäteter Abruf nichts mehr ändert; ein echter Receipt-Abruf gegen Expo läuft im Selbsttest nicht.",
    "Der Sofort-Anstoß wird über seine Entscheidung geprüft (kritischer Typ, offene Zustellung, kein zweiter Anspruch); der HTTP-Aufruf an den Worker entsteht im Selbsttest nicht, weil die Transaktion zurückgerollt wird.",
    "Der Vertraulichkeitsmodus wird an der Übergabe an die Kanäle geprüft (Titel und Text im Claim); wie ein Sperrbildschirm die gekürzte Meldung tatsächlich darstellt, prüft kein Test.",
    "Die Zustellrichtlinie wird an der Datenbank geprüft (Einstellen, Urteil vor dem Versuch, Nachholen); die Ruhezeiten-Oberfläche und ein echter Push über Nacht werden nicht ausgeführt.",
    "Der Schritt zur Historie prüft nur die reine Rechnung (Seitenbereich, Seitenzahl, Suchfilter); die Abfragen gegen Supabase, das Zählergebnis und die Oberfläche führt kein Selbsttest aus.",
    "Die Warnung der Zustelllage ist eine Anzeige im System-Puls; sie versendet selbst keine Meldung an einen Administrator.",
    "Die Kennzahlen-Sicht prüft nur den eigenen Mandanten; ein zweiter echter Mandant mit eigenen Zustellungen wird nicht angelegt, die Trennung belegt nur die Zeilenzahl der Sicht für das angemeldete Konto.",
    "Die Bereinigung hängender Zustellungen wird über ihr Zeitverhalten geprüft (junge Lease schont, abgelaufene Lease beendet); ein echter Worker-Absturz und ein echter Cron-Lauf entstehen dabei nicht.",
  ],
  writes: [
    { table: "notifications", columns: ["tenant_id", "user_id", "notification_type_id", "title", "message", "data", "priority", "is_read", "read_at"] },
    { table: "notification_deliveries", columns: ["notification_id", "tenant_id", "user_id", "channel", "target_id", "status", "attempts", "next_attempt_at", "sent_at", "receipt_status", "last_error", "dispatch_requested_at"] },
  ],
  steps: [
    {
      id: "create-notification", label: "Benachrichtigung erzeugen",
      run: async ctx => {
        const type = await supabase.from("notification_types")
          .select("id,name").eq("tenant_id", ctx.tenantId).eq("is_active", true)
          .order("name").limit(1).maybeSingle();
        if (type.error) return { ok: false, message: `Benachrichtigungstyp lesen: ${describeError(type.error)}` };
        if (!type.data) {
          return { ok: false, message: "Im Büro fehlt ein aktiver Benachrichtigungstyp; ohne Typ lässt sich keine Inbox-Benachrichtigung anlegen." };
        }
        ctx.data.notificationTypeId = type.data.id;
        ctx.data.notificationTypeName = type.data.name;

        const payload = {
          tenant_id: ctx.tenantId,
          user_id: ctx.userId,
          notification_type_id: type.data.id,
          title: tag(ctx.runId, "Benachrichtigung"),
          message: "Selbsttest: Diese Benachrichtigung gehört nur dem ausführenden Konto.",
          data: { route: "/notifications", selftest: ctx.runId },
          priority: "medium",
        };
        const { data, error } = await supabase.from("notifications").insert(payload).select("id,is_read,read_at").single();
        if (error || !data) return { ok: false, message: `Benachrichtigung anlegen: ${describeError(error)}` };
        ctx.data.notificationId = data.id;
        ctx.trackRecord({ table: "notifications", id: data.id });

        const own = await supabase.from("notifications")
          .select("id,tenant_id,user_id,title,is_read,read_at,data").eq("id", data.id).maybeSingle();
        if (own.error || !own.data) return { ok: false, message: `Benachrichtigung lesen: ${describeError(own.error)}` };

        const ok = own.data.tenant_id === ctx.tenantId
          && own.data.user_id === ctx.userId
          && own.data.title === payload.title
          && own.data.is_read === false
          && own.data.read_at === null;
        return {
          ok,
          message: ok
            ? "Benachrichtigung liegt ungelesen im eigenen Postfach und trägt Mandant, Typ und Deep-Link."
            : "Die angelegte Benachrichtigung weicht von Mandant, Empfänger oder Lesestatus ab.",
          details: own.data,
        };
      },
    },
    {
      id: "notification-types", label: "Alle vom Client erzeugten Meldungstypen existieren im Büro",
      run: async ctx => {
        const expected = [...REQUIRED_NOTIFICATION_TYPES];
        const { data, error } = await supabase.from("notification_types")
          .select("name,is_active")
          .eq("tenant_id", ctx.tenantId)
          .in("name", expected);
        if (error) return { ok: false, message: `Meldungstypen lesen: ${describeError(error)}` };

        const active = new Set((data ?? []).filter((row: { is_active: boolean }) => row.is_active).map((row: { name: string }) => row.name));
        const missing = expected.filter(name => !active.has(name));
        return {
          ok: missing.length === 0,
          message: missing.length === 0
            ? `${expected.length} clientseitig erzeugte Meldungstypen sind im Büro aktiv vorhanden.`
            : `Im Büro fehlen aktive Meldungstypen: ${missing.join(", ")}. create_notification würde diese Meldungen verwerfen.`,
          details: { expected: expected.length, missing },
        };
      },
    },
    {
      id: "mark-read", label: "Benachrichtigung als gelesen markieren",
      run: async ctx => {
        const id = ctx.data.notificationId as string;
        const readAt = new Date().toISOString();
        const updated = await supabase.from("notifications")
          .update({ is_read: true, read_at: readAt })
          .eq("id", id).eq("user_id", ctx.userId);
        if (updated.error) return { ok: false, message: `Als gelesen markieren: ${describeError(updated.error)}` };

        const read = await supabase.from("notifications")
          .select("is_read,read_at").eq("id", id).maybeSingle();
        if (read.error || !read.data) return { ok: false, message: `Benachrichtigung lesen: ${describeError(read.error)}` };
        const ok = read.data.is_read === true && read.data.read_at !== null;
        return {
          ok,
          message: ok ? "Benachrichtigung ist gelesen; der Lesezeitpunkt ist gespeichert." : "Der Lesestatus wurde nicht gespeichert.",
          details: read.data,
        };
      },
    },
    {
      id: "reset-unread", label: "Benachrichtigung wieder auf ungelesen zurücksetzen",
      run: async ctx => {
        const id = ctx.data.notificationId as string;
        const updated = await supabase.from("notifications")
          .update({ is_read: false, read_at: null })
          .eq("id", id).eq("user_id", ctx.userId);
        if (updated.error) return { ok: false, message: `Zurücksetzen: ${describeError(updated.error)}` };

        const read = await supabase.from("notifications")
          .select("is_read,read_at").eq("id", id).maybeSingle();
        if (read.error || !read.data) return { ok: false, message: `Benachrichtigung lesen: ${describeError(read.error)}` };
        const ok = read.data.is_read === false && read.data.read_at === null;
        return {
          ok,
          message: ok ? "Benachrichtigung ist wieder ungelesen; der Lesezeitpunkt ist geleert." : "Das Zurücksetzen hat den Lesestatus nicht geändert.",
          details: read.data,
        };
      },
    },
    {
      id: "access-boundary", label: "Fremde Benachrichtigungen bleiben unlesbar und unverändert",
      run: async ctx => {
        const id = ctx.data.notificationId as string;
        const other = await supabase.from("user_tenant_memberships")
          .select("user_id").eq("tenant_id", ctx.tenantId).eq("is_active", true)
          .neq("user_id", ctx.userId).limit(1).maybeSingle();
        if (other.error) return { ok: false, message: `Zweites Konto lesen: ${describeError(other.error)}` };

        const foreignId = other.data?.user_id ?? crypto.randomUUID();
        ctx.data.foreignUserId = foreignId;

        // Lesen: Die RLS-Policy liefert ausschließlich eigene Zeilen.
        const foreignRows = await supabase.from("notifications")
          .select("id").eq("user_id", foreignId).limit(5);
        if (foreignRows.error) return { ok: false, message: `Fremde Benachrichtigungen lesen: ${describeError(foreignRows.error)}` };
        const foreignVisible = (foreignRows.data ?? []).length;

        // Schreiben: Ein Update mit fremdem Nutzerbezug darf die eigene Zeile nicht treffen.
        const foreignUpdate = await supabase.from("notifications")
          .update({ is_read: true, read_at: new Date().toISOString() })
          .eq("id", id).eq("user_id", foreignId).select("id");
        if (foreignUpdate.error) return { ok: false, message: `Fremdbezug ändern: ${describeError(foreignUpdate.error)}` };
        const touched = (foreignUpdate.data ?? []).length;

        const own = await supabase.from("notifications").select("is_read,read_at").eq("id", id).maybeSingle();
        if (own.error || !own.data) return { ok: false, message: `Eigene Benachrichtigung lesen: ${describeError(own.error)}` };

        const checks = {
          foreignReadHidden: foreignVisible === 0,
          foreignUpdateBlocked: touched === 0,
          ownRowUntouched: own.data.is_read === false && own.data.read_at === null,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Fremde Postfächer sind weder lesbar noch über einen fremden Nutzerbezug änderbar; die eigene Zeile bleibt ungelesen."
            : "Die Zugriffsgrenze der Inbox hält nicht: fremde Zeilen waren sichtbar oder der Fremdbezug hat die eigene Zeile geändert.",
          details: { ...checks, foreignUserId: foreignId, hasSecondMember: Boolean(other.data) },
        };
      },
    },
    {
      id: "tenant-rpc", label: "Mandantengebundene Meldung nur im eigenen Büro",
      run: async ctx => {
        const typeName = ctx.data.notificationTypeName as string | undefined;
        if (!typeName) return { ok: false, message: "Kein Meldungstyp aus dem ersten Schritt verfügbar." };

        const own = await supabase.rpc("create_tenant_notification", {
          user_id_param: ctx.userId,
          type_name: typeName,
          title_param: tag(ctx.runId, "Mandanten-RPC"),
          message_param: "Selbsttest: Meldung im eigenen Mandanten.",
          data_param: { selftest: ctx.runId, route: "/notifications" },
          priority_param: "low",
          tenant_id_param: ctx.tenantId,
        });
        if (own.error || !own.data) {
          return { ok: false, message: `Eigene Meldung: ${describeError(own.error)}` };
        }
        ctx.trackRecord({ table: "notifications", id: own.data });

        const foreign = await supabase.rpc("create_tenant_notification", {
          user_id_param: ctx.userId,
          type_name: typeName,
          title_param: tag(ctx.runId, "Fremdmandant"),
          message_param: "Selbsttest: darf nicht entstehen.",
          data_param: { selftest: ctx.runId },
          priority_param: "low",
          tenant_id_param: crypto.randomUUID(),
        });
        const blocked = !foreign.data && foreign.error?.code === "42501";
        return {
          ok: blocked,
          message: blocked
            ? "Die Meldung entsteht im eigenen Mandanten; ein fremder Mandant wird mit 42501 abgewiesen."
            : `Fremder Mandant wurde nicht abgewiesen (${foreign.error?.code ?? "ohne Fehler"}).`,
          details: { ownId: own.data, foreignError: foreign.error?.code ?? null },
        };
      },
    },
    {
      id: "delivery-outbox", label: "Zustell-Outbox: Enqueue, Bestätigung, Backoff und Receipt", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_delivery_outbox_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Zustellzeilen entstehen je Kanal und Gerät, der Status folgt der Kanalrückmeldung, Fehlversuche warten mit Backoff und Mobile-Receipts entscheiden über die Gerätezustellung."
            : report?.message ?? "Die Outbox-Prüfung ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "toast-delivery-rules", label: "Unterbrechungsarm: Ruhezeiten, Fokus, Abwesenheit, offene Zentrale", kind: "logic",
      run: async () => {
        const prefs = (over: Partial<ToastDeliveryPreferences> = {}): ToastDeliveryPreferences => ({
          toastScope: "all", focusMode: false, quietHoursEnabled: false,
          quietHoursStart: "22:00", quietHoursEnd: "06:00", ...over,
        });
        const at = (hours: number, minutes = 0): Date => new Date(2026, 0, 15, hours, minutes);
        const show = (
          priority: "low" | "medium" | "high" | "urgent",
          preferences: ToastDeliveryPreferences = prefs(),
          extra: { now?: Date; appVisible?: boolean; inboxVisible?: boolean; category?: string } = {},
        ): boolean => resolveNotificationDelivery({ priority, category: extra.category, preferences, now: extra.now ?? at(12), appVisible: extra.appVisible ?? true, inboxVisible: extra.inboxVisible ?? false }).show;

        const checks = {
          quietOvernight: isWithinQuietHours(at(23, 30), "22:00", "06:00") && !isWithinQuietHours(at(12), "22:00", "06:00"),
          quietSameDay: isWithinQuietHours(at(10), "08:00", "16:00") && !isWithinQuietHours(at(17), "08:00", "16:00"),
          quietInvalidIgnored: !isWithinQuietHours(at(10), "26:00", "08:00") && !isWithinQuietHours(at(10), "08:00", "08:00"),
          quietHidesNormal: !show("medium", prefs({ quietHoursEnabled: true }), { now: at(23) }),
          quietKeepsUrgent: show("urgent", prefs({ quietHoursEnabled: true }), { now: at(23) }),
          focusHidesNormal: !show("medium", prefs({ focusMode: true })),
          focusKeepsUrgent: show("urgent", prefs({ focusMode: true })),
          hiddenTabHidesNormal: !show("medium", prefs(), { appVisible: false }),
          hiddenTabKeepsUrgent: show("urgent", prefs(), { appVisible: false }),
          openInboxHidesNormal: !show("medium", prefs(), { inboxVisible: true }),
          openInboxKeepsUrgent: show("urgent", prefs(), { inboxVisible: true }),
          importantScopeKeepsHigh: show("high", prefs({ toastScope: "important" })),
          importantScopeHidesMedium: !show("medium", prefs({ toastScope: "important" })),
          categoryMutedHidesNormal: !show("medium", prefs({ disabledToastCategories: ["editorial"] }), { category: "editorial" }),
          categoryMutedKeepsOtherAreas: show("medium", prefs({ disabledToastCategories: ["editorial"] }), { category: "tasks" }),
          categoryMutedKeepsUrgent: show("urgent", prefs({ disabledToastCategories: ["editorial"] }), { category: "editorial" }),
          priorityMutedHidesHigh: !show("high", prefs({ disabledToastPriorities: ["high"] })),
          priorityMutedKeepsUrgent: show("urgent", prefs({ disabledToastPriorities: ["low", "medium", "high"] })),
          urgentCannotBeMuted: show("urgent", prefs({ disabledToastPriorities: ["urgent"] })),
          defaultShowsNormal: show("medium"),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Normale Meldungen bleiben in Ruhezeiten (auch über Mitternacht), im Fokusmodus, bei unsichtbarem Fenster und bei offener Zentrale still und erscheinen nur in der Zentrale; „nur wichtige“ hält mittlere Prioritäten zurück, und dringende Meldungen erscheinen in jeder Lage."
            : "Die unterbrechungsarme Zustellung weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-category-priority-rules", label: "Einstellungen je Kategorie und Priorität: Ton, Stille und dauerhafte Anzeige", kind: "logic",
      run: async () => {
        const standard = DEFAULT_TOAST_DURATION_PREFERENCES;
        const persistedHigh = resolveToastDuration({
          severity: "info", message: "Frist heute", priority: "high",
          preferences: { ...standard, persistentFromPriority: "high" },
        });
        const automaticLow = resolveToastDuration({
          severity: "info", message: "Frist heute", priority: "low",
          preferences: { ...standard, persistentFromPriority: "high" },
        });
        const restricted = { disabledToastCategories: ["editorial"], disabledToastPriorities: ["low"] as const };

        const checks = {
          persistenceOffKeepsAutomatic: !shouldPersistForPriority("urgent", "off")
            && !shouldPersistForPriority("high", "off"),
          persistenceFromHigh: shouldPersistForPriority("high", "high")
            && shouldPersistForPriority("urgent", "high")
            && !shouldPersistForPriority("medium", "high"),
          persistenceOnlyUrgent: shouldPersistForPriority("urgent", "urgent")
            && !shouldPersistForPriority("high", "urgent"),
          priorityKeepsToastOpen: persistedHigh === PERSISTENT_TOAST_DURATION
            && automaticLow < PERSISTENT_TOAST_DURATION,
          categorySoundOverride: resolveCategorySound({ soundName: "ping", categorySounds: { tasks: "chime" } }, "tasks") === "chime",
          categorySoundFallsBack: resolveCategorySound({ soundName: "ping", categorySounds: { tasks: "chime" } }, "calendar") === "ping",
          categoryRuleApplies: isCategoryToastEnabled(restricted, "tasks") && !isCategoryToastEnabled(restricted, "editorial"),
          priorityRuleApplies: isPriorityToastEnabled(restricted, "medium") && !isPriorityToastEnabled(restricted, "low")
            && isPriorityToastEnabled(restricted, "urgent"),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Jede Kategorie nutzt ihren eigenen Ton (sonst den Standardton) und lässt sich still schalten; Prioritäten lassen sich einzeln abschalten, „dringend“ nie. Die dauerhafte Anzeige folgt der gewählten Prioritätsschwelle."
            : "Die Einstellungen je Kategorie und Priorität weichen von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-layout-rules", label: "Bildschirmgerechte Toasts: Telefon, Tablet, Desktop", kind: "logic",
      run: async () => {
        const layout = (over: Partial<Parameters<typeof resolveToastLayout>[0]> = {}) => resolveToastLayout({
          viewportWidth: 1280, viewportHeight: 900, preferredPosition: "bottom-right", size: "normal", ...over,
        });

        const checks = {
          phoneAlwaysBottom: layout({ viewportWidth: 390, preferredPosition: "top-right" }).position === "bottom-center",
          phoneUsesAvailableWidth: layout({ viewportWidth: 390 }).width === 366,
          phoneWidthCapped: layout({ viewportWidth: 600 }).width === 480,
          phoneGutterFits: layout({ viewportWidth: 320 }).width === 296,
          tabletWidths: layout({ viewportWidth: 834 }).width === 360
            && layout({ viewportWidth: 834, size: "large" }).width === 440,
          desktopWidths: layout({}).width === 380 && layout({ size: "large" }).width === 520,
          desktopKeepsPreference: layout({ preferredPosition: "top-right" }).position === "top-right",
          spacingShrinksOnSmallScreens: layout({ viewportWidth: 390 }).gap < layout({ viewportWidth: 834 }).gap
            && layout({ viewportWidth: 834 }).gap < layout({}).gap,
          fewerToastsOnPhone: layout({ viewportWidth: 390 }).visibleToasts === 2
            && layout({}).visibleToasts === MAX_VISIBLE_TOASTS,
          safeAreaLifts: layout({ viewportWidth: 390, safeAreaBottom: 34 }).offset === 46,
          keyboardLifts: layout({ viewportWidth: 390, keyboardInset: 300 }).offset === 312,
          focusedFieldKeepsClearance: layout({ viewportWidth: 1280, viewportHeight: 900, activeFieldTop: 820 }).offset
            > layout({ viewportWidth: 1280, viewportHeight: 900 }).offset,
          topClearsHeader: layout({ viewportWidth: 834, preferredPosition: "top-right" }).offset >= 56,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Auf dem Telefon sitzen Toasts unten über die verfügbare Breite (höchstens 480 px), auf dem Tablet bei 360/440 px und auf dem Desktop bei 380/520 px; Abstände und Anzahl sichtbarer Hinweise sinken mit der Fläche, sichere Randzone, Tastatur und fokussierte Eingabefelder heben den Toast an, und obere Positionen lassen die Kopfzeile frei."
            : "Die bildschirmgerechten Toast-Maße weichen von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-display-claim", label: "Einmalige Anzeige über Tabs, Push und Wiederverbindung", kind: "logic",
      run: async () => {
        const values = new Map<string, string>();
        const storage = {
          getItem: (key: string): string | null => values.get(key) ?? null,
          setItem: (key: string, value: string): void => { values.set(key, value); },
        };
        const now = Date.parse("2026-12-01T10:00:00.000Z");
        const claim = (notificationId: string, at: number) =>
          claimNotificationDisplay({ storage, scope: "user:tenant", notificationId, now: at });

        const checks = {
          firstTabShows: claim("notification-1", now),
          secondTabStaysQuiet: !claim("notification-1", now + 500),
          otherMessageShows: claim("notification-2", now + 600),
          afterTtlShowsAgain: claim("notification-1", now + TOAST_CLAIM_TTL_MS + 1),
          freshMessageShows: shouldOfferToast({ isRead: false, createdAt: new Date(now - 1000).toISOString(), now }),
          staleReplayStaysQuiet: !shouldOfferToast({ isRead: false, createdAt: new Date(now - 10 * 60_000).toISOString(), now }),
          readMessageStaysQuiet: !shouldOfferToast({ isRead: true, createdAt: new Date(now - 1000).toISOString(), now }),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Ein kurzer, geteilter Anspruch lässt nur einen Tab den Hinweis zeigen; weitere Tabs aktualisieren nur die Zentrale. Gelesene und nach der Verbindungspause veraltete Meldungen erscheinen gar nicht, und bei sichtbarer App zeigt der Service Worker keinen zweiten Systemhinweis."
            : "Die Einmalanzeige weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-motion-rules", label: "Bewegung: kurz, dezent und ohne Sprung", kind: "logic",
      run: async () => {
        const variables = toastMotionCssVariables();
        const required = [
          "--toast-motion-enter-duration", "--toast-motion-exit-duration",
          "--toast-motion-reflow-duration", "--toast-motion-fade-duration",
          "--toast-motion-enter-distance", "--toast-motion-exit-distance",
          "--toast-motion-stack-step", "--toast-motion-enter-ease", "--toast-motion-exit-ease",
        ];
        const checks = {
          enterIsShort: TOAST_MOTION.enterMs <= 200,
          exitIsQuicker: TOAST_MOTION.exitMs < TOAST_MOTION.enterMs && TOAST_MOTION.exitMs <= 150,
          groupingIsCalm: TOAST_MOTION.reflowMs <= 220 && TOAST_MOTION.stackScaleStep <= 0.03,
          travelIsSubtle: TOAST_MOTION.enterDistancePx <= 8 && TOAST_MOTION.exitDistancePx <= 6,
          noBounceOrZoom: !/bounce|elastic|back/i.test(`${TOAST_MOTION.enterEase} ${TOAST_MOTION.exitEase}`),
          variablesComplete: required.every((key) => typeof variables[key] === "string" && variables[key].length > 0),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? `Hinweise blenden in ${TOAST_MOTION.enterMs} ms über ${TOAST_MOTION.enterDistancePx} px ein und in ${TOAST_MOTION.exitMs} ms aus; Gruppieren läuft in ${TOAST_MOTION.reflowMs} ms mit höchstens ${Math.round(TOAST_MOTION.stackScaleStep * 100)} % Verkleinerung je Karte, ohne Feder, Zoom oder Sprung.`
            : "Die Bewegung weicht von den vereinbarten Grenzen ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-privacy-rules", label: "Vertraulichkeit: Inhalte im exponierten Kontext ersetzen", kind: "logic",
      run: async () => {
        const context = (over: Partial<ToastPrivacyContext> = {}): ToastPrivacyContext => ({
          windowFocused: true, fullscreen: false, ...over,
        });
        const settings = (over: Partial<ToastPrivacySettings> = {}): ToastPrivacySettings => ({
          mode: "auto", presentationMode: false, ...over,
        });
        rememberSensitiveToastId("selftest-sticky");
        const stickySensitivity = isSensitiveToastId("selftest-sticky");
        forgetSensitiveToastId("selftest-sticky");

        const checks = {
          focusedShowsContent: !shouldRedactToast({ sensitive: true, settings: settings(), context: context() }),
          unfocusedMasksSensitive: shouldRedactToast({ sensitive: true, settings: settings(), context: context({ windowFocused: false }) }),
          fullscreenMasksSensitive: shouldRedactToast({ sensitive: true, settings: settings(), context: context({ fullscreen: true }) }),
          unfocusedMasksOrdinaryToo: shouldRedactToast({ sensitive: false, settings: settings(), context: context({ windowFocused: false }) }),
          alwaysMasksSensitive: shouldRedactToast({ sensitive: true, settings: settings({ mode: "always" }), context: context() }),
          alwaysKeepsOrdinary: !shouldRedactToast({ sensitive: false, settings: settings({ mode: "always" }), context: context() }),
          offDisablesProtection: !shouldRedactToast({ sensitive: true, settings: settings({ mode: "off" }), context: context({ windowFocused: false }) }),
          presentationMasksEverything: shouldRedactToast({ sensitive: false, settings: settings({ mode: "off", presentationMode: true }), context: context() }),
          manualShieldMasksFocusedToast: shouldRedactToast({ sensitive: false, settings: settings({ presentationMode: true }), context: context() }),
          manualShieldEndsCleanly: !shouldRedactToast({ sensitive: true, settings: settings({ presentationMode: false }), context: context() }),
          shortcutWorksEverywhere: isPresentationShieldShortcut({ key: "p", code: "KeyP", ctrlKey: true, altKey: true })
            && isPresentationShieldShortcut({ key: "p", code: "KeyP", metaKey: true, altKey: true }),
          shortcutIgnoresTypingAndShift: !isPresentationShieldShortcut({ key: "p" })
            && !isPresentationShieldShortcut({ code: "KeyP", ctrlKey: true, altKey: true, shiftKey: true }),
          placeholderWithoutContent: REDACTED_TOAST_MESSAGE === "Vertrauliche Meldung",
          stickySensitivity: stickySensitivity && !isSensitiveToastId("selftest-sticky"),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Ohne Fensterfokus und im Vollbild tragen alle Hinweise nur „Vertrauliche Meldung“; „immer“ schützt vertrauliche Meldungen auch im eigenen Fenster, „aus“ hebt den automatischen Schutz auf, und der Präsentationsmodus ersetzt jeden Hinweis durch den neutralen Text. Die Meldung bleibt in der Zentrale."
            : "Der Vertraulichkeitsschutz weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-burst-rules", label: "Meldungsschub: drei einzeln, Rest sammeln, Dringendes einzeln", kind: "logic",
      run: async () => {
        let state = createNotificationBurst(1_000);
        const decisions: NotificationBurstDecision[] = [];
        for (let index = 0; index < 5; index += 1) {
          const decision = planBurstToast(state, { now: 1_000 + index, urgent: false });
          decisions.push(decision);
          state = decision.state;
        }
        const urgent = planBurstToast(state, { now: 1_010, urgent: true });
        const afterWindow = planBurstToast(state, {
          now: 1_000 + NOTIFICATION_BURST_WINDOW_MS,
          urgent: false,
        });

        const checks = {
          firstThreeIndividual: decisions.slice(0, 3).every((decision) => decision.mode === "individual"),
          fourthIsSummary: decisions[3].mode === "summary" && decisions[3].summaryCount === 1,
          counterGrows: decisions[4].summaryCount === 2,
          summaryStaysOneToast: decisions[3].summaryId === decisions[4].summaryId,
          phoneReservesSummarySlot: planBurstToast(createNotificationBurst(2_000), {
            now: 2_000,
            urgent: false,
            maxIndividual: 1,
          }).mode === "individual"
            && planBurstToast(
              { startedAt: 2_000, shown: 1, summarized: 0 },
              { now: 2_010, urgent: false, maxIndividual: 1 },
            ).mode === "summary",
          urgentAlwaysIndividual: urgent.mode === "individual",
          newBurstAfterWindow: afterWindow.mode === "individual" && afterWindow.state.shown === 1,
          pluralIsCorrect: burstSummaryMessage(1) === "1 weitere Meldung eingegangen"
            && burstSummaryMessage(4) === "4 weitere Meldungen eingegangen",
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Die ersten Meldungen eines Schubs erscheinen einzeln – auf dem Telefon nur eine, damit die Sammelmeldung sichtbar bleibt; weitere laufen in eine Sammelmeldung mit hochgezähltem Zähler, die in die Zentrale führt. Dringende Meldungen bleiben immer einzeln, nach 2,5 s beginnt ein neuer Schub."
            : "Die Schubregel weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-catch-up-rules", label: "Verbindungspause: verpasste Meldungen nachladen und sammeln", kind: "logic",
      run: async () => {
        const now = 1_800_000_000_000;
        const ago = (ms: number) => new Date(now - ms).toISOString();
        const checks = {
          countsUnknownUnreadOld: countMissedNotifications([
            { id: "a", is_read: false, created_at: ago(60_000) },
            { id: "b", is_read: false, created_at: ago(30_000) },
          ], { now, knownIds: new Set() }) === 2,
          ignoresReadAndKnown: countMissedNotifications([
            { id: "gelesen", is_read: true, created_at: ago(30_000) },
            { id: "bekannt", is_read: false, created_at: ago(30_000) },
          ], { now, knownIds: new Set(["bekannt"]) }) === 0,
          ignoresJustArrived: countMissedNotifications([
            { id: "frisch", is_read: false, created_at: ago(MISSED_NOTIFICATION_MIN_AGE_MS - 1_000) },
          ], { now, knownIds: new Set() }) === 0,
          singularAndPlural: missedNotificationsMessage(1) === "1 Meldung während der Verbindungspause eingegangen"
            && missedNotificationsMessage(3) === "3 Meldungen während der Verbindungspause eingegangen",
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Beim Wiederverbinden gleicht die App die Liste ab: Ungelesene, unbekannte und ältere Meldungen erscheinen als eine Sammelmeldung in der Zentrale, ganz frische bleiben dem eigenen Toast vorbehalten."
            : "Der Abgleich nach einer Verbindungspause weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-context-rules", label: "Kontext: offener Arbeitsbereich statt Doppel-Toast", kind: "logic",
      run: async () => {
        const current = (path: string) => ({ currentPath: path });
        // Reine Rechnung mit ausdrücklichen Ständen: Die Prüfung darf den echten
        // Arbeitskontext des Selbsttests nicht verändern.
        const context = (generation: number, userId: string | null, tenantId: string | null): ToastContextSnapshot =>
          ({ generation, userId, tenantId });
        const checks = {
          sameAreaIsOpen: isCurrentToastWorkspace({ current: { pathname: "/calendar", search: "" }, target: "/calendar" }),
          otherAreaShows: !isCurrentToastWorkspace({ current: { pathname: "/tasks", search: "" }, target: "/calendar" }),
          sameObjectHighlight: isCurrentToastWorkspace({
            current: { pathname: "/tasks", search: "?highlight=task-1" },
            target: "/tasks?highlight=task-1", entityId: "task-1",
          }),
          otherObjectShows: !isCurrentToastWorkspace({
            current: { pathname: "/tasks", search: "?highlight=task-2" },
            target: "/tasks?highlight=task-1", entityId: "task-1",
          }),
          detailPathIsOpen: isCurrentToastWorkspace({
            current: { pathname: "/letters/letter-1", search: "" },
            target: "/letters/letter-1", entityId: "letter-1",
          }),
          otherTabShows: !isCurrentToastWorkspace({
            current: { pathname: "/documents", search: "?tab=press" },
            target: "/documents?tab=letters",
          }),
          trailingSlashIgnored: isCurrentToastWorkspace({
            current: { pathname: "/calendar", search: "" }, target: "/calendar/",
          }),
          mediumSuppressed: shouldSuppressForOpenWorkspace({ ...current("/tasks?highlight=task-1"), targetPath: "/tasks?highlight=task-1", entityId: "task-1", priority: "medium" }),
          highStaysVisible: !shouldSuppressForOpenWorkspace({ ...current("/tasks?highlight=task-1"), targetPath: "/tasks?highlight=task-1", entityId: "task-1", priority: "high" }),
          urgentStaysVisible: !shouldSuppressForOpenWorkspace({ ...current("/tasks"), targetPath: "/tasks", priority: "urgent" }),
          currentContextAccepted: belongsToCurrentToastContext(
            context(4, "user-a", "tenant-1"), context(4, "user-a", "tenant-1"),
          ),
          logoutDropsPending: !belongsToCurrentToastContext(
            context(4, "user-a", "tenant-1"), context(5, null, null),
          ),
          accountSwitchDropsPending: !belongsToCurrentToastContext(
            context(4, "user-a", "tenant-1"), context(5, "user-b", "tenant-1"),
          ),
          tenantSwitchDropsPending: !belongsToCurrentToastContext(
            context(4, "user-a", "tenant-1"), context(5, "user-a", "tenant-2"),
          ),
          differentTenantRejected: !belongsToCurrentToastContext(
            context(4, "user-a", "tenant-1"), context(4, "user-a", "tenant-2"),
          ),
          differentAccountRejected: !belongsToCurrentToastContext(
            context(4, "user-a", "tenant-1"), context(4, "user-b", "tenant-1"),
          ),
          // Ein Wechsel schließt nur den bisherigen Kontext; ein Hinweis, der
          // bereits zum neuen Konto oder Büro gehört, bleibt erhalten.
          switchDismissesOnlyOld: toastsToDismiss([
            { id: "alt", owner: { userId: "user-a", tenantId: "tenant-1" } },
            { id: "neu", owner: { userId: "user-b", tenantId: "tenant-1" } },
          ], { userId: "user-b", tenantId: "tenant-1" }).join(",") === "alt",
          switchKeepsNewAndSameOffice: toastsToDismiss([
            { id: "neu", owner: { userId: "user-b", tenantId: "tenant-1" } },
          ], { userId: "user-b", tenantId: "tenant-1" }).length === 0,
          officeSwitchDismissesOtherOffice: toastsToDismiss([
            { id: "anderes-buero", owner: { userId: "user-b", tenantId: "tenant-2" } },
          ], { userId: "user-b", tenantId: "tenant-1" }).join(",") === "anderes-buero",
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Meldungen zum bereits geöffneten Bereich oder Objekt (Hervorhebung, Detailpfad) erzeugen keinen zusätzlichen Toast; ein anderer Tab, ein anderes Objekt und eine andere Seite zeigen ihn weiterhin. Hohe und dringende Priorität erscheinen immer. Verspätet eintreffende Meldungen eines früheren Kontos oder Büros werden verworfen. Beim Konto- oder Bürowechsel werden nur die Hinweise des bisherigen Kontexts geschlossen; bereits gültige Hinweise des neuen Kontexts bleiben sichtbar."
            : "Die kontextbezogene Anzeige weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-push-handover-rules", label: "Push und Toast: Übernahme statt offener App", kind: "logic",
      run: async () => {
        const prefs = (over: Partial<ToastDeliveryPreferences> = {}): ToastDeliveryPreferences => ({
          toastScope: "all", focusMode: false, quietHoursEnabled: false,
          quietHoursStart: "22:00", quietHoursEnd: "06:00", ...over,
        });
        const payload = (over: Partial<PushHandoverPayload> = {}): PushHandoverPayload => ({
          title: "Neuer Kommentar", body: "Bitte prüfen", priority: "medium",
          data: { type: "case_item_comment", case_item_id: "case-1" }, ...over,
        });
        const scoped = payload({
          data: {
            type: "case_item_comment", case_item_id: "case-1", notification_id: "meldung-1",
            user_id: "user-a", tenant_id: "tenant-1",
          },
        });
        const night = new Date(2026, 0, 15, 23, 0);

        const checks = {
          pushAndRealtimeShareKey: pushHandoverKey(payload()) === pushHandoverKey({
            title: "Neuer Kommentar", message: "Bitte prüfen", priority: "medium",
            data: { type: "case_item_comment", case_item_id: "case-1" },
          }),
          onlyMatchingContextAnswers: pushBelongsToContext(scoped, { userId: "user-a", tenantId: "tenant-1" })
            && !pushBelongsToContext(scoped, { userId: "user-b", tenantId: "tenant-1" })
            && !pushBelongsToContext(scoped, { userId: "user-a", tenantId: "tenant-2" }),
          unscopedPushNeverAnswers: !pushBelongsToContext(payload(), { userId: "user-a", tenantId: "tenant-1" })
            && !pushBelongsToContext(payload(), { userId: null, tenantId: null }),
          otherObjectDiffers: pushHandoverKey(payload()) !== pushHandoverKey(
            payload({ data: { type: "case_item_comment", case_item_id: "case-2" } }),
          ),
          takenOverSuppressesPush: suppressesPush("taken-over"),
          mutedSuppressesPush: suppressesPush("muted"),
          pushShownSuppressesToast: suppressesPush("push-shown"),
          privacyHoldSuppressesPush: suppressesPush("privacy-hold"),
          unhandledKeepsPush: !suppressesPush("not-taken-over") && !suppressesPush(null),
          settingsHoldBackPush: deliberateMuteReason(payload(), prefs({ disabledToastCategories: ["cases"] })) === "category-muted"
            && deliberateMuteReason(payload(), prefs({ disabledToastPriorities: ["medium"] })) === "priority-muted"
            && deliberateMuteReason(payload(), prefs({ toastScope: "important" })) === "scope-important"
            && deliberateMuteReason(payload(), prefs({ focusMode: true })) === "focus-mode"
            && deliberateMuteReason(payload(), prefs({ quietHoursEnabled: true }), night) === "quiet-hours",
          urgentIsNeverMuted: deliberateMuteReason(
            payload({ priority: "urgent" }), prefs({ focusMode: true, quietHoursEnabled: true }), night,
          ) === null,
          situationalReasonsKeepPush: !isDeliberateMuteReason("inbox-open")
            && !isDeliberateMuteReason("workspace-open")
            && !isDeliberateMuteReason("app-hidden"),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Eine geöffnete App unterdrückt keinen Systemhinweis: Nur die tatsächliche Übernahme als Toast oder ein bewusstes Zurückhalten aus persönlichen Einstellungen lässt den Push aus; sonst zeigt der Service Worker die Meldung, und ein bereits gezeigter Systemhinweis spart den doppelten Toast. Ein Tab antwortet dabei nur, wenn Meldungs-, Konto- und Mandanten-ID exakt zu seinem angemeldeten Arbeitskontext passen; fremde Tabs, Konten und Meldungen ohne Empfängerkennung beeinflussen die Zustellung nicht. Dringendes wird nie bewusst zurückgehalten."
            : "Das Zusammenspiel von Push und Toast weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-quick-action-rules", label: "Sofort-Aktionen: höchstens zwei, nur mit eindeutigem Ausgang", kind: "logic",
      run: async () => {
        const task = planToastQuickActions("task_due", { task_id: "task-1" });
        const protocol = planToastQuickActions("employee_protocol_requested", {
          meeting_id: "meeting-1", protocol_hash: "hash-1", protocol_viewable: true,
        });
        const checks = {
          taskReminderOffersCompleteAndSeen: task.length === 2
            && task[0].kind === "task-complete"
            && task[1].kind === "task-seen",
          actionsCarryTheirTarget: task.every((action) => action.targetId === "task-1")
            && protocol[0]?.targetId === "meeting-1",
          atMostTwoActions: task.length <= MAX_TOAST_QUICK_ACTIONS
            && protocol.length <= MAX_TOAST_QUICK_ACTIONS,
          missingTargetOffersNothing: planToastQuickActions("task_due", {}).length === 0
            && planToastQuickActions("employee_protocol_requested", {}).length === 0,
          protocolOnlyConfirmsWithoutObjection: protocol.length === 1
            && protocol[0].kind === "protocol-acknowledge",
          protocolNeedsReleasedHash: planToastQuickActions("employee_protocol_requested", { meeting_id: "meeting-1" }).length === 0
            && protocol[0]?.protocolHash === "hash-1",
          protocolNeedsViewableProof: planToastQuickActions("employee_protocol_requested", {
            meeting_id: "meeting-1", protocol_hash: "hash-1",
          }).length === 0
            && planToastQuickActions("employee_protocol_requested", {
              meeting_id: "meeting-1", protocol_hash: "hash-1", protocol_viewable: true,
            }).length === 1,
          decisionsStayInWorkspace: planToastQuickActions("task_decision_request", { decision_id: "d-1" }).length === 0,
          unknownTypesStayQuiet: planToastQuickActions("case_item_comment", { case_item_id: "c-1" }).length === 0,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Toasts bieten höchstens zwei unmittelbar ausführbare Aktionen, nur für Vorgänge mit eindeutigem Ausgang: Aufgaben-Erinnerungen schließen über denselben rollengeprüften Archivweg wie der Arbeitsbereich ab oder bestätigen nur die Erinnerung; Protokollanfragen bestätigen ausschließlich die in der Meldung festgehaltene, freigegebene Fassung. Fehlt die Prüfsumme, bleibt die Bestätigung dem Arbeitsbereich vorbehalten; alles andere bleibt beim Öffnen."
            : "Die Sofort-Aktionen im Toast weichen von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-action-outcome-rules", label: "Eine Aktion, eine Meldung: Erfolg oder benannte Lücken", kind: "logic",
      run: async () => {
        const base = {
          successTitle: "Meeting erstellt",
          warningTitle: "Meeting erstellt – mit Lücken",
          fallbackDescription: "Das Meeting ist angelegt.",
        };
        const partial = resolveActionOutcome({
          ...base,
          gaps: ["Kalendereintrag", "Agenda"],
          details: "3 Folgetermine angelegt.",
        });
        const checks = {
          fullSuccessIsOneSuccess: resolveActionOutcome({ ...base, details: "3 Folgetermine angelegt." }).severity === "success",
          emptyGapsDoNotWarn: resolveActionOutcome({ ...base, gaps: ["", "  "] }).severity === "success",
          fallbackWhenNothingToSay: resolveActionOutcome(base).description === "Das Meeting ist angelegt.",
          partialIsOneWarning: partial.severity === "warning" && partial.title === "Meeting erstellt – mit Lücken",
          warningNamesGaps: partial.description.includes("Kalendereintrag") && partial.description.includes("Agenda"),
          warningKeepsSuccessDetails: partial.description.includes("3 Folgetermine angelegt."),
          warningNamesNextStep: partial.description.includes("Bitte prüfen."),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Eine laufende Aktion schließt mit genau einer Meldung ab: Erfolg mit Zusatzangaben oder eine Warnung, die die nicht übernommenen Teile und den nächsten Schritt nennt."
            : "Die Ergebnisregel für laufende Aktionen weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-accessibility-rules", label: "Barrierearm: Vorlesehilfe, Bedeutung und Dringlichkeit", kind: "logic",
      run: async () => {
        const checks = {
          errorsAreAssertive: toastLiveRegionFor("error") === "assertive"
            && toastLiveRegionFor("urgent") === "assertive",
          routineIsPolite: toastLiveRegionFor("success") === "polite"
            && toastLiveRegionFor("info") === "polite"
            && toastLiveRegionFor("warning") === "polite"
            && toastLiveRegionFor(null) === "polite",
          announcementNamesSeverity: toastAnnouncementPrefix("urgent") === "Dringend: "
            && toastAnnouncementPrefix("error") === "Fehler: ",
          announcementForRoutine: toastAnnouncementPrefix("success") === "Erfolg: ",
          announcementEmptyForPlain: toastAnnouncementPrefix(null) === "",
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Fehler und dringende Meldungen werden sofort angekündigt, alles andere höflich; Vorlesehilfen hören die Bedeutung vor dem Titel („Dringend: “), der Fachbereich steht sichtbar in der Kontextzeile, und ein Toast ohne Bedeutungston bleibt ohne Vorsatz."
            : "Die barrierefreie Ausgabe weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-inbox-link-rules", label: "Toast und Zentrale: auffindbar bleiben, Schließen ohne Lese-Wirkung", kind: "logic",
      run: async () => {
        const decision = (id: string, message: string): Notification => ({
          id, title: message, message, data: { decision_id: "dec-1" },
          is_read: false, priority: "medium", created_at: "2026-01-01T10:00:00.000Z",
          notification_types: { name: "task_decision_request", label: "Entscheidung", category: "decisions" },
        });

        // Die Gruppierung rechnet mit einem Zeitfenster; die Fixtures tragen ein
        // festes Datum, deshalb wird derselbe Zeitpunkt ausdrücklich übergeben.
        const at = Date.parse("2026-01-01T10:00:00.000Z");
        const firstDecision = addNotificationToGroup(undefined, decision("d1", "Bitte abstimmen"), at);
        const group = firstDecision
          ? addNotificationToGroup(firstDecision, decision("d2", "Erinnerung: bitte abstimmen"), at)
          : null;
        const plan = group ? planNotificationToast(group) : null;
        const singleGroup = addNotificationToGroup(undefined, decision("d3", "Bitte abstimmen"), at);
        const single = singleGroup ? planNotificationToast(singleGroup) : null;

        const checks = {
          inboxPathPointsAtLatest: plan?.inboxPath === "/notifications?notification=d2",
          toastKeepsGroup: plan !== null && group !== null && plan.id === group.key && plan.title === "2 neue Meldungen",
          primaryActionVotes: plan?.action.label === "Abstimmen",
          secondaryActionOpensInbox: plan?.cancel?.label === "In der Zentrale",
          singleAlsoLinksInbox: single?.cancel?.label === "In der Zentrale",
          // Kein Abschluss-Handler: Schließen oder Ausblenden kann nichts als gelesen setzen.
          noLifecycleHandlers: !plan || (!("onDismiss" in plan) && !("onAutoClose" in plan)),
          inboxTargetWithoutId: notificationInboxTarget() === "/notifications",
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Jeder Meldungs-Toast führt zweitens in die Zentrale auf seinen Eintrag (bei Gruppen auf die neueste Meldung), der dort hervorgehoben wird. Der Toast trägt keinen Abschluss-Handler; Schließen und automatisches Ausblenden ändern den Lesestatus nicht."
            : "Die Verzahnung von Toast und Benachrichtigungszentrale weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-grouping-rules", label: "Toast-Gruppierung: Vorgang, Zeitfenster, Duplikat und Sichtbarkeitsgrenze", kind: "logic",
      run: async () => {
        // Fester Bezugspunkt: Gruppierung rechnet mit Zeitfenster und Frische.
        const at = Date.parse("2026-01-01T10:00:00.000Z");
        const notification = (id: string, data: Record<string, unknown>, message: string, created = at + 1_000): Notification => ({
          id, title: message, message, data, is_read: false, priority: "medium",
          created_at: new Date(created).toISOString(), notification_types: null,
        });

        // Zwei Kommentare zum selben Vorgang gehören in einen Toast.
        const firstComment = notification("c1", { case_item_id: "case-1" }, "Erster Kommentar");
        const secondComment = notification("c2", { case_item_id: "case-1" }, "Zweiter Kommentar");
        const otherCase = notification("c3", { case_item_id: "case-2" }, "Anderer Vorgang");
        const withoutReference = notification("n1", {}, "Ohne Bezug");

        const first = addNotificationToGroup(undefined, firstComment, at);
        const grouped = first ? addNotificationToGroup(first, secondComment, at) : null;
        const duplicate = grouped ? addNotificationToGroup(grouped, secondComment, at) : null;
        const singleSummary = first ? summarizeToastGroup(first) : null;
        const groupedSummary = grouped ? summarizeToastGroup(grouped) : null;

        // Gelesene Meldungen fließen nicht in eine bestehende Gruppe ein.
        const readComment = { ...notification("c4", { case_item_id: "case-1" }, "Bereits gelesen"), is_read: true };
        const readStaysOut = grouped ? addNotificationToGroup(grouped, readComment, at) === null : false;

        // Nach Ablauf des Zeitfensters beginnt eine neue Gruppe mit eigenem Zähler.
        const lateAt = at + TOAST_GROUP_WINDOW_MS + 60_000;
        const lateComment = notification("c5", { case_item_id: "case-1" }, "Späte Meldung", lateAt - 1_000);
        const afterWindow = grouped ? addNotificationToGroup(grouped, lateComment, lateAt) : null;

        // Die Dringlichkeit der neuen Gruppe stammt allein aus ihren Meldungen.
        const urgentFirst = { ...notification("u1", { case_item_id: "case-3" }, "Dringend zuerst"), priority: "urgent" as const };
        const urgentGroup = addNotificationToGroup(undefined, urgentFirst, at);
        const laterMedium = notification("u2", { case_item_id: "case-3" }, "Später ohne Dringlichkeit", lateAt - 1_000);
        const nextWindow = urgentGroup ? addNotificationToGroup(urgentGroup, laterMedium, lateAt) : null;

        const checks = {
          sameCaseSharesKey: toastGroupKey(firstComment) === toastGroupKey(secondComment),
          differentCasesDiffer: toastGroupKey(firstComment) !== toastGroupKey(otherCase),
          missingReferenceStaysSingle: toastGroupKey(withoutReference) === `toast-single:${withoutReference.id}`,
          countIncreases: first?.count === 1 && grouped?.count === 2,
          latestWins: grouped?.latest.id === "c2" && groupedSummary?.description === "Zweiter Kommentar",
          groupedTitleShowsCount: groupedSummary?.title === "2 neue Meldungen" && groupedSummary?.count === 2,
          singleKeepsOwnTitle: singleSummary?.title === "Erster Kommentar",
          duplicateIsIgnored: duplicate === grouped && grouped?.count === 2,
          readMessageStaysOut: readStaysOut,
          windowStartsFreshGroup: afterWindow?.count === 1
            && afterWindow?.latest.id === "c5"
            && afterWindow?.seen.has("c1") === false,
          urgencyIsIndependent: urgentGroup?.urgent === true && nextWindow?.urgent === false,
          visibleLimitIsThree: MAX_VISIBLE_TOASTS === 3,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Meldungen zum selben Vorgang teilen sich einen Toast, solange sie ins selbe Zeitfenster fallen: der Zähler wächst, die neueste Meldung bestimmt den Text, ein Duplikat ändert nichts, gelesene Meldungen bleiben draußen, nach Ablauf des Fensters beginnt eine neue Gruppe mit eigener Dringlichkeit, und höchstens drei Toasts sind gleichzeitig sichtbar."
            : "Die Gruppierung zusammengehöriger Meldungen weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-duration-rules", label: "Anzeigedauer: Bedeutung, Textmenge, Handlung und Einstellung", kind: "logic",
      run: async () => {
        // Reine Rechnung: gleiche Eingabe, gleiche Dauer – ohne Timer und Oberfläche.
        const standard = DEFAULT_TOAST_DURATION_PREFERENCES;
        const short = { severity: "success" as const, message: "Gespeichert", preferences: standard };
        const actionable = resolveToastDuration({
          severity: "info", message: "Neue Meldung", hasAction: true, preferences: standard,
        });
        const longText = resolveToastDuration({
          severity: "info",
          message: "Neue Meldung",
          description: "".padEnd(400, "x"),
          preferences: standard,
        });
        const baseInfo = resolveToastDuration({ severity: "info", message: "", preferences: standard });
        const fastPreference = resolveToastDuration({
          ...short, preferences: { ...standard, duration: 3000 },
        });
        const slowPreference = resolveToastDuration({
          ...short, preferences: { ...standard, duration: 8000 },
        });

        const severityOrder = (["success", "info", "warning", "error", "urgent"] as const)
          .map((severity) => TOAST_BASE_DURATION_MS[severity]);

        const checks = {
          successIsShortest: TOAST_BASE_DURATION_MS.success === Math.min(...severityOrder)
            && TOAST_BASE_DURATION_MS.urgent === Math.max(...severityOrder),
          shortConfirmationUnderFiveSeconds: resolveToastDuration(short) < 5000,
          textExtendsDuration: longText > baseInfo,
          actionExtendsDuration: actionable > baseInfo,
          userDurationScales: fastPreference < resolveToastDuration(short) && slowPreference > resolveToastDuration(short),
          boundedByLimits: resolveToastDuration({
            severity: "urgent", message: "".padEnd(5000, "x"), hasAction: true, preferences: { duration: 8000, persist: false },
          }) <= TOAST_DURATION_LIMITS.max,
          neverBelowMinimum: fastPreference >= TOAST_DURATION_LIMITS.min,
          criticalStaysOpen: resolveToastDuration({ ...short, persistent: true }) === PERSISTENT_TOAST_DURATION,
          persistPreferenceStaysOpen: resolveToastDuration({
            ...short, preferences: { ...standard, persist: true },
          }) === PERSISTENT_TOAST_DURATION,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Kurze Bestätigungen verschwinden unter fünf Sekunden, mehr Text und eine Handlung verlängern die Anzeige, höhere Bedeutungsebenen bleiben länger, die persönliche Einstellung skaliert die Dauer innerhalb fester Grenzen, und kritische Hinweise sowie die Einstellung „stehen lassen“ laufen nie ab."
            : "Die Berechnung der Anzeigedauer weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-action-rules", label: "Toast-Handlung: öffnen, antworten und abstimmen nach Meldungstyp", kind: "logic",
      run: async () => {
        // Reine Zuordnungsregel: Der Typ entscheidet, welche Handlung der Toast anbietet.
        const decisionPath = "/decisions?highlight=abc&respond=1";
        const checks = {
          decisionRequestVotes: resolveToastActionKind("task_decision_request", decisionPath) === "vote",
          digestVotes: resolveToastActionKind("task_decision_digest") === "vote",
          pollVotes: resolveToastActionKind("poll_follow_up") === "vote",
          messageReplies: resolveToastActionKind("message_received", "/messages") === "reply",
          commentReplies: resolveToastActionKind("task_decision_comment_received") === "reply",
          knowledgeReplies: resolveToastActionKind("knowledge_qa_assigned") === "reply",
          respondFormCountsAsReply: resolveToastActionKind("unknown_type", decisionPath) === "reply",
          plainNotificationsOpen: resolveToastActionKind("task_due", "/tasks?highlight=1") === "open",
          missingTypeOpens: resolveToastActionKind(null, "/documents") === "open",
          everyActionLabelled: (["open", "reply", "vote", "undo"] as const).every(
            (kind) => Boolean(TOAST_ACTION_LABELS[kind]),
          ),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Entscheidungs- und Abstimmungsanfragen bieten „Abstimmen“, Nachrichten, Kommentare und Wissensfragen „Antworten“, alle übrigen Meldungen „Öffnen“; jede Handlungsart hat eine Beschriftung."
            : "Die Zuordnung von Meldungstyp zu Toast-Handlung weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-severity-rules", label: "Toast-Bedeutung: Erfolg, Information, Warnung, Fehler und dringend", kind: "logic",
      run: async () => {
        // Reine Zuordnungsregel: Toast-Art, Meldungspriorität und Radix-Variante
        // entscheiden über Akzent und Symbol, nicht über den Fachbereich.
        const checks = {
          successKind: severityForKind("success") === "success",
          errorKind: severityForKind("error") === "error",
          warningKind: severityForKind("warning") === "warning",
          infoKind: severityForKind("info") === "info" && severityForKind("message") === "info",
          loadingNeutral: severityForKind("loading") === null,
          urgentPriority: severityForNotificationPriority("urgent") === "urgent",
          otherPrioritiesAreInfo: ["low", "medium", "high", null, undefined].every(
            (priority) => severityForNotificationPriority(priority) === "info",
          ),
          destructiveVariantIsError: severityForVariant("destructive") === "error"
            && severityForVariant("default") === null,
          everySeverityDescribed: TOAST_SEVERITIES.every((severity) => {
            const meta = TOAST_SEVERITY_META[severity];
            return Boolean(meta && meta.label && meta.icon);
          }),
          urgentHasOwnIcon: TOAST_SEVERITY_META.urgent.icon !== TOAST_SEVERITY_META.error.icon,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Erfolg, Warnung, Fehler und Information folgen der Toast-Art; eine reine Mitteilung ist Information, ein laufender Vorgang bleibt neutral. Nur die Meldungspriorität „urgent“ wird dringend dargestellt, und jede Stufe hat eigenes Symbol und Label."
            : "Die Zuordnung von Toast-Art, Priorität oder Variante zur Bedeutungsebene weicht von der Vereinbarung ab.",
          details: checks,
        };
      },
    },
    {
      id: "toast-category-rules", label: "Toast-Fachbereich: gespeicherte Kategorie, Typname und neutraler Auffangbereich", kind: "logic",
      run: async () => {
        // Reine Zuordnungsregel: Sie entscheidet, welches Symbol und Kurzlabel ein Toast trägt.
        const checks = {
          storedCategoryWins: resolveNotificationCategory("task_created", "calendar") === "calendar",
          decisionBeforeTask: resolveNotificationCategory("task_decision_request") === "decisions",
          tasks: resolveNotificationCategory("task_due") === "tasks",
          appointments: resolveNotificationCategory("appointment_reminder") === "calendar",
          messages: resolveNotificationCategory("message_received") === "messages",
          letters: resolveNotificationCategory("letter_review_requested") === "documents",
          meetings: resolveNotificationCategory("meeting_created") === "meetings",
          employee: resolveNotificationCategory("leave_request_approved") === "employee",
          unknownStoredIgnored: resolveNotificationCategory("poll_follow_up", "birthday") === "polls",
          emptyTypeFallsBack: resolveNotificationCategory(null) === "system",
          everyCategoryDescribed: NOTIFICATION_CATEGORIES.every((category) => {
            const meta = NOTIFICATION_CATEGORY_META[category];
            return Boolean(meta && meta.toastLabel && meta.label && meta.icon);
          }),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Die gespeicherte Kategorie gewinnt, sonst ordnet der Typname (Entscheidung vor Aufgabe) den Fachbereich zu; unbekannte oder fehlende Angaben landen neutral bei System, und jeder Fachbereich hat Symbol und Kurzlabel."
            : "Die Zuordnung von Meldungstyp zu Fachbereich weicht von der vereinbarten Reihenfolge ab.",
          details: checks,
        };
      },
    },
    {
      id: "history-paging", label: "Verlauf: Ungelesen-Zähler, Seitenbereich und Suche", kind: "logic",
      run: async () => {
        // Die Zahlen kommen aus der Datenbank; hier zählt nur die reine Rechnung.
        const first = notificationPageRange(1);
        const third = notificationPageRange(3);
        const clamped = notificationPageRange(0);
        const search = notificationSearchOr("  Frist, 40 %  ");

        const checks = {
          firstPage: first.page === 1 && first.from === 0 && first.to === NOTIFICATION_PAGE_SIZE - 1,
          thirdPage: third.from === 2 * NOTIFICATION_PAGE_SIZE && third.to === 3 * NOTIFICATION_PAGE_SIZE - 1,
          neverBelowFirst: clamped.page === 1 && clamped.from === 0,
          pageCount: notificationPageCount(120) === 5 && notificationPageCount(0) === 1,
          searchSeparators: search === "title.ilike.%Frist 40%,message.ilike.%Frist 40%",
          emptySearch: notificationSearchOr("   ") === null,
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Seiten sind 1-basiert und höchstens so groß wie die Seitengröße, der leere Verlauf bleibt Seite 1 von 1, und Suchbegriffe mit Filterzeichen werden entschärft."
            : "Seitenbereich, Seitenzahl oder Suchfilter weichen von der vereinbarten Rechnung ab.",
          details: checks,
        };
      },
    },
    {
      id: "delivery-health-rules", label: "Zustelllage: Schwellen und Warnung", kind: "logic",
      run: async () => {
        // Fester Zeitpunkt: Die Prüfung darf nicht davon abhängen, wann sie läuft.
        const at = Date.parse("2026-11-28T12:00:00.000Z");
        const since = (seconds: number) => new Date(at - seconds * 1000).toISOString();
        const quiet = assessDeliveryHealth(normalizeDeliveryHealth(null, at));
        const fresh = assessDeliveryHealth(normalizeDeliveryHealth(
          { open_count: 1, urgent_unconfirmed_count: 1, urgent_unconfirmed_since: since(60) }, at,
        ));
        const stuck = assessDeliveryHealth(normalizeDeliveryHealth(
          { urgent_unconfirmed_count: 1, urgent_unconfirmed_since: since(600) }, at,
        ));
        const failed = assessDeliveryHealth(normalizeDeliveryHealth({ failed_count: 2 }, at));
        const stale = assessDeliveryHealth(normalizeDeliveryHealth(
          { open_count: 1, oldest_open_age_seconds: 1_200 }, at,
        ));

        const checks = {
          emptyGreen: quiet.level === "green" && quiet.warning === null,
          freshUrgentYellow: fresh.level === "yellow" && (fresh.warning ?? "").includes("zugestellt"),
          stuckUrgentRed: stuck.level === "red" && (stuck.warning ?? "").includes("ohne Bestätigung"),
          failedRed: failed.level === "red" && (failed.warning ?? "").includes("fehlgeschlagen"),
          staleOpenYellow: stale.level === "yellow" && (stale.warning ?? "").includes("alt"),
        };
        const ok = Object.values(checks).every(Boolean);
        return {
          ok,
          message: ok
            ? "Fehlgeschlagene Zustellungen sind rot, eine unbestätigte kritische Meldung wird nach der Kulanzzeit rot und davor gelb, und eine lange offene Zustellung bleibt ein Prüfhinweis."
            : "Die Schwellen der Zustelllage weichen von der vereinbarten Bewertung ab.",
          details: checks,
        };
      },
    },
    {
      id: "delivery-health", label: "Zustelllage: Kennzahlen-Sicht je Mandant", kind: "workflow",
      run: async ctx => {
        const view = await supabase.from("notification_delivery_health")
          .select("tenant_id,open_count,processing_count,failed_count,oldest_open_age_seconds,urgent_unconfirmed_count,urgent_unconfirmed_since")
          .eq("tenant_id", ctx.tenantId)
          .maybeSingle();
        if (view.error) return { ok: false, message: `Zustelllage lesen: ${describeError(view.error)}` };

        const row = (view.data ?? null) as (DeliveryHealthRow & { tenant_id?: string | null }) | null;
        const numbers = [
          row?.open_count, row?.processing_count, row?.failed_count,
          row?.oldest_open_age_seconds, row?.urgent_unconfirmed_count,
        ];
        const numbersOk = numbers.every(value => value === null || value === undefined || (typeof value === "number" && value >= 0))
          && (row === null || row.tenant_id === ctx.tenantId);
        // Eine Warnung braucht ein Alter: Zählt die Sicht eine unbestätigte
        // kritische Meldung, muss sie auch deren Zeitpunkt nennen.
        const warningConsistent = !row
          || (row.urgent_unconfirmed_count ?? 0) === 0
          || row.urgent_unconfirmed_since !== null;

        const { data, error } = await supabase.rpc("notification_delivery_health_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };

        const health = normalizeDeliveryHealth(row);
        const assessment = assessDeliveryHealth(health);
        const ok = report?.ok === true && numbersOk && warningConsistent;
        return {
          ok,
          message: ok
            ? `Die Kennzahlen-Sicht liefert für das eigene Büro ${health.open} offene, ${health.processing} in Zustellung und ${health.failed} fehlgeschlagene Zustellungen (${assessment.level}).`
            : `Die Zustelllage ist unplausibel: ${numbersOk ? "" : "Kennzahlen fehlen oder sind negativ. "}${warningConsistent ? "" : "Eine kritische Meldung ist ohne Zeitpunkt gezählt. "}${report?.message ?? "Die Sichtprüfung ist fehlgeschlagen."}`,
          details: { view: row, checks: report?.checks ?? null },
        };
      },
    },
    {
      id: "delivery-cleanup", label: "Zustell-Outbox: abgebrochener letzter Versuch wird beendet", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_delivery_cleanup_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Ein im fünften Versuch abgebrochener Zustellversuch wird nach Ablauf der Lease endgültig beendet; ein laufender Versuch und eine Zeile mit Restbudget bleiben unangetastet."
            : report?.message ?? "Die Bereinigung hängender Zustellungen ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "delivery-permission", label: "Zustell-Outbox: Berechtigung vor jedem Versuch prüfen", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_delivery_permission_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Austritt, abgeschaltetes Push, abgemeldetes Gerät, Gelesen-Status, Ruhezeit und zurückgezogene Entscheidung werden vor dem Versuch erkannt: Es wird übersprungen, zurückgestellt oder gesendet – und der Anspruch nimmt nur noch Berechtigtes mit."
            : report?.message ?? "Die erneute Zustellprüfung ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "delivery-health-email", label: "Zustelllage: E-Mail-Zeilen sind sichtbar", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_delivery_health_email_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Die Zustelllage zählt offene und fehlgeschlagene Entscheidungs-E-Mails und liefert das Alter der ältesten offenen E-Mail; abgeschlossene Zeilen bleiben außen vor."
            : report?.message ?? "Die Prüfung der E-Mail-Kennzahlen ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "delivery-claim-token", label: "Zustell-Outbox: verspätete Rückmeldung wird abgewiesen", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_delivery_claim_token_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Jeder Versuch hat seine eigene Kennung: Die verspätete Rückmeldung eines abgestürzten älteren Laufs wird abgewiesen, der laufende Versuch verbucht normal, und jede Beendigung verbraucht die Kennung."
            : report?.message ?? "Die Prüfung der Versuchskennung ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "delivery-receipts", label: "Zustell-Outbox: fehlendes Receipt wird nach Frist abgeschlossen", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_delivery_receipt_resolution_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Ein nach sieben Stunden noch fehlendes Receipt wird als ungeklärt abgeschlossen und nicht weiter abgefragt; frische und bestätigte Receipts bleiben unberührt."
            : report?.message ?? "Die Prüfung der Receipt-Frist ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "delivery-receipt-token", label: "Zustell-Outbox: verspätetes Receipt-Ergebnis wird abgewiesen", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_delivery_receipt_token_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Ein verspäteter Receipt-Abruf ändert nichts mehr: doppeltes Verbuchen bleibt wirkungslos, ein abgelöstes Ergebnis wird abgewiesen, „unknown“ und „ok“ lassen sich nicht überschreiben und das Gerät bleibt aktiv."
            : report?.message ?? "Die Prüfung der Receipt-Kennung ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "email-expiry", label: "Entscheidungs-E-Mail: zu alte Zeilen werden abgeschlossen", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("decision_notification_email_expiry_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Zeilen älter als sieben Tage enden als abgeschlossen mit Begründung statt still pending zu bleiben; frische Zeilen bleiben offen, und der Claim wendet die Frist selbst an."
            : report?.message ?? "Die Prüfung des E-Mail-Verfalls ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "email-claim-token", label: "Entscheidungs-E-Mail: verspäteter Versand wird abgewiesen", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("decision_notification_email_claim_token_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Jeder E-Mail-Versand hat seine eigene Kennung: Doppeltes Verbuchen bleibt wirkungslos, eine abgelöste Kennung wird abgewiesen, ein hängender Versuch mit Restbudget wird erneut übernommen und ein abgebrochener letzter Versuch wird von der Bereinigung abgeschlossen."
            : report?.message ?? "Die Prüfung der E-Mail-Versuchskennung ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "email-membership", label: "Entscheidungs-E-Mail: Austritt aus dem Büro stoppt den Versand", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("decision_notification_email_membership_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Wer das Büro verlassen hat, bekommt keine eingeplante E-Mail mehr: Die Zeile endet übersprungen mit derselben Begründung wie bei Push, auch während einer Ruhezeit; ein laufender Versuch und abgeschlossene Zeilen bleiben unberührt."
            : report?.message ?? "Die Prüfung der E-Mail-Mitgliedschaft ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "finish-token-required", label: "Zustell-Outbox: Verbuchen ohne Versuchskennung wird abgewiesen", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_delivery_token_required_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Push, E-Mail und Receipt verlangen die Versuchskennung als Pflichtparameter: ohne Kennung wird nichts verbucht, eine fremde Kennung wird abgewiesen, die eigene verbucht normal."
            : report?.message ?? "Die Prüfung der Pflichtkennung ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "delivery-policy", label: "Ruhezeiten: gespeicherte Fenster werden je Meldungstyp erkannt", kind: "workflow",
      run: async ctx => {
        // An den aktuellen Zustellpfad angepasst: Die alte fachübergreifende Policy-RPC
        // existiert nicht mehr; Ruhezeiten prüft jetzt decision_quiet_hours_active/end_at.
        const { data: type, error: typeError } = await supabase.from("notification_types")
          .select("id, name").eq("tenant_id", ctx.tenantId).eq("is_active", true)
          .order("name").limit(1).maybeSingle();
        if (typeError) return { ok: false, message: describeError(typeError) };
        if (!type) return { ok: true, message: "Keine aktiven Meldungstypen im Mandanten – Ruhezeiten sind nicht prüfbar." };
        const { data: before, error: readError } = await supabase.from("user_notification_settings")
          .select("id, quiet_hours_start, quiet_hours_end").eq("user_id", ctx.userId)
          .eq("notification_type_id", type.id).maybeSingle();
        if (readError) return { ok: false, message: describeError(readError) };

        const berlinTime = (date: Date) => date.toLocaleTimeString("en-GB", { timeZone: "Europe/Berlin", hour12: false });
        const now = new Date();
        const quietStart = berlinTime(new Date(now.getTime() - 60 * 60_000));
        const quietEnd = berlinTime(new Date(now.getTime() + 2 * 60 * 60_000));
        const { error: saveError } = await supabase.from("user_notification_settings").upsert({
          user_id: ctx.userId, notification_type_id: type.id,
          quiet_hours_start: quietStart, quiet_hours_end: quietEnd,
        }, { onConflict: "user_id,notification_type_id" });
        if (saveError) return { ok: false, message: describeError(saveError) };

        try {
          const [active, endsAt] = await Promise.all([
            supabase.rpc("decision_quiet_hours_active", { _user_id: ctx.userId, _tenant_id: ctx.tenantId, _type_name: type.name }),
            supabase.rpc("decision_quiet_hours_end_at", { _user_id: ctx.userId, _tenant_id: ctx.tenantId, _type_name: type.name }),
          ]);
          if (active.error) return { ok: false, message: describeError(active.error) };
          if (endsAt.error) return { ok: false, message: describeError(endsAt.error) };
          const endMs = endsAt.data ? Date.parse(endsAt.data) : NaN;
          const checks = {
            quietWindowRecognized: active.data === true,
            endInFuture: Number.isFinite(endMs) && endMs > Date.now(),
            typeNamed: type.name.length > 0,
          };
          const ok = Object.values(checks).every(Boolean);
          return {
            ok,
            message: ok
              ? "Eine gespeicherte Ruhezeit wird für den Meldungstyp erkannt und endet zu einem späteren Zeitpunkt; die Testeinstellung wird anschließend zurückgesetzt."
              : "Die gespeicherte Ruhezeit wird vom aktuellen Zustellpfad nicht wie erwartet erkannt.",
            details: { ...checks, type: type.name, quietStart, quietEnd },
          };
        } finally {
          if (before) {
            await supabase.from("user_notification_settings")
              .update({ quiet_hours_start: before.quiet_hours_start, quiet_hours_end: before.quiet_hours_end })
              .eq("id", before.id);
          } else {
            await supabase.from("user_notification_settings").delete()
              .eq("user_id", ctx.userId).eq("notification_type_id", type.id);
          }
        }
      },
    },
    {
      id: "notification-privacy", label: "Vertraulichkeit: Sperrbildschirm zeigt standardmäßig keinen Inhalt", kind: "workflow",
      run: async ctx => {
        const { data, error } = await supabase.rpc("notification_privacy_mode_selftest", { p_tenant: ctx.tenantId });
        if (error) return { ok: false, message: describeError(error) };
        const report = data as { ok?: boolean; message?: string; skipped?: string; checks?: Record<string, unknown> } | null;
        if (report?.skipped) return { ok: true, skipped: report.skipped, message: report.skipped };
        return {
          ok: report?.ok === true,
          message: report?.ok === true
            ? "Ohne eigene Wahl geht nur ein neutraler Hinweis an den Sperrbildschirm, „voller Text“ gibt Titel und Text weiter, „nur Hinweis“ lässt den Text weg – die Meldung in der App bleibt vollständig."
            : report?.message ?? "Die Prüfung des Vertraulichkeitsmodus ist fehlgeschlagen.",
          details: report?.checks ?? null,
        };
      },
    },
    {
      id: "push-device-binding", label: "Push-Zustellung endet mit Gerät und Sitzung, Anmeldung aktiviert sie wieder", kind: "logic",
      run: async () => {
        const user = "5d2e8b7a-selftest-push-device";
        const device = "geraet-selbsttest";
        // 1. Freigeben nur mit Konto und Gerätekennung – sonst würde ein fremdes Gerät getroffen.
        const plans = {
          bound: planPushDeviceRelease({ userId: user, deviceId: device }).release,
          withoutUser: planPushDeviceRelease({ userId: null, deviceId: device }).reason === "no-user",
          withoutDevice: planPushDeviceRelease({ userId: user, deviceId: "   " }).reason === "no-device",
        };
        // 2. Jede Registrierung trägt die Gerätekennung und ist aktiv (Anmeldung aktiviert sie).
        const row = pushSubscriptionRow({
          userId: user, deviceId: device, endpoint: "https://push.invalid/selftest",
          p256dh: new Uint8Array([1, 2, 3]), auth: new Uint8Array([4]), userAgent: "Selbsttest",
        });
        const binding = row?.device_id === device && row?.is_active === true
          && row?.p256dh_key === base64FromBytes(new Uint8Array([1, 2, 3]));
        const withoutKeys = pushSubscriptionRow({
          userId: user, deviceId: device, endpoint: "https://push.invalid/selftest",
          p256dh: null, auth: new Uint8Array([4]), userAgent: null,
        }) === null;
        // 3. Reihenfolge und Verhalten: Ziele deaktivieren, Abo abmelden, Anzeigen schließen.
        const calls: string[] = [];
        const release = await runPushDeviceRelease({
          userId: user, deviceId: device,
          deactivate: async (id) => {
            calls.push(`deactivate:${id}`);
            return { subscriptions: 1, tokens: 1, deliveriesSkipped: 2 };
          },
          unsubscribe: async () => { calls.push("unsubscribe"); return true; },
          closeNotifications: async () => { calls.push("close"); return 2; },
        });
        const failedDb = await runPushDeviceRelease({
          userId: user, deviceId: device,
          deactivate: async () => { throw new Error("keine Sitzung"); },
          unsubscribe: async () => true,
          closeNotifications: async () => 1,
        });
        const second = await runPushDeviceRelease({
          userId: user, deviceId: device,
          deactivate: async () => ({ subscriptions: 0, tokens: 0, deliveriesSkipped: 0 }),
          unsubscribe: async () => false,
          closeNotifications: async () => 0,
        });
        const checks = {
          ...plans,
          binding,
          withoutKeys,
          order: calls.join(",") === `deactivate:${device},unsubscribe,close`,
          counted: release.deactivated?.subscriptions === 1 && release.deactivated?.tokens === 1
            && release.deactivated?.deliveriesSkipped === 2 && release.notificationsClosed === 2,
          localStepsSurviveDbFailure: failedDb.released && failedDb.unsubscribed
            && failedDb.notificationsClosed === 1 && failedDb.problems.length === 1,
          idempotent: second.released && second.problems.length === 0
            && second.deactivated?.subscriptions === 0 && second.notificationsClosed === 0,
        };
        const failedChecks = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
        const ok = failedChecks.length === 0;
        return {
          ok,
          message: ok
            ? "Ein Push-Abo trägt die Gerätekennung und ist aktiv; beim Abmelden werden nur die Ziele dieses Geräts deaktiviert, offene Zustellungen übersprungen, das Browser-Abo abgemeldet und angezeigte Meldungen geschlossen – auch wenn die Datenbankfreigabe scheitert. Erneutes Anmelden aktiviert dieselbe Zeile wieder."
            : `Gerätebindung der Push-Zustellung weicht ab: ${failedChecks.join(", ")}.`,
          details: { checks, row, release, failedDb, second },
        };
      },
    },
  ],
};
