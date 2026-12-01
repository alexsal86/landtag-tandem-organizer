// @refresh reset
import { useState, useEffect, useCallback, useRef } from 'react';
import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { useOptionalTenant } from './useTenant';
import { debugConsole } from '@/utils/debugConsole';
import type { UnknownRecord } from '@/utils/typeSafety';
import { notify } from "@/lib/notify";
import { notificationInboxTarget, openToastAction, retryToastAction } from "@/features/notifications/toastActions";
import { planNotificationToast } from "@/features/notifications/notificationToast";
import {
  claimNotificationToastDisplay,
  shouldOfferToast,
} from "@/features/notifications/toastDisplayClaim";
import { resolveNotificationDelivery } from "@/features/notifications/toastDelivery";
import { resolveCategorySound } from "@/features/notifications/toastPreferences";
import { useNotificationDisplayPreferences } from "@/hooks/useNotificationDisplayPreferences";
import { playNotificationSound } from "@/utils/notificationSounds";
import {
  addNotificationToGroup,
  notificationEntityId,
  rememberToastGroup,
  toastGroupKey,
  type ToastGroup,
} from "@/features/notifications/toastGrouping";
import { buildDeepLinkPath } from "@/utils/notificationDeepLinks";
import {
  DEFAULT_NOTIFICATION_FILTERS,
  NOTIFICATION_PAGE_SIZE,
  notificationPageRange,
  notificationSearchOr,
  type NotificationFilters,
  type NotificationStatusFilter,
} from '@/features/notifications/historyQuery';
import { registerAppServiceWorker } from '@/lib/appServiceWorker';
import { readDeviceId } from '@/features/privacy/sessionIdentity';
import { pushSubscriptionRow } from '@/features/notifications/pushDeviceBinding';
import { registerSessionStateReset } from '@/features/privacy/sessionMemory';
import {
  belongsToCurrentToastContext,
  clearToastContext,
  setToastContextIdentity,
  toastContextSnapshot,
} from '@/features/notifications/toastSession';
import { planToastQuickActions } from '@/features/notifications/toastQuickActions';
import {
  burstSummaryMessage,
  createNotificationBurst,
  planBurstToast,
} from '@/features/notifications/notificationBurst';
import {
  countMissedNotifications,
  missedNotificationsMessage,
} from '@/features/notifications/missedNotifications';
import { queryClient } from '@/providers/queryClient';
import { getToastPrivacyContext } from '@/features/notifications/toastPrivacy';
import {
  deliberateMuteReason,
  isDeliberateMuteReason,
  PUSH_HANDOVER_GRACE_MS,
  pushBelongsToContext,
  pushHandoverKey,
  readPushHandover,
  rememberPushHandover,
  type PushHandoverOutcome,
  type PushHandoverPayload,
} from '@/features/notifications/pushHandover';

export interface NotificationFeedbackContext {
  target?: {
    type?: string | null;
    id?: string | null;
  } | null;
  source?: {
    id?: string | null;
  } | null;
}

export interface NotificationTypeInfo {
  name: string;
  label: string;
  /** Fachbereich; ordnet die Meldung im Toast ihrem Kontext zu. */
  category?: string | null;
}

export interface NotificationData extends UnknownRecord {
  type?: string | null;
  question_id?: string | null;
  task_id?: string | null;
  taskId?: string | null;
  decision_id?: string | null;
  start_time?: string | null;
  appointment_id?: string | null;
  appointmentId?: string | null;
  message_id?: string | null;
  document_id?: string | null;
  annotation_id?: string | null;
  document_type?: string | null;
  documentId?: string | null;
  letter_id?: string | null;
  meeting_id?: string | null;
  protocol_hash?: string | null;
  protocolHash?: string | null;
  /** Serverseitig bestätigt: freigegebene Fassung war für den Empfänger einsehbar. */
  protocol_viewable?: boolean | null;
  protocolViewable?: boolean | null;
  noteId?: string | null;
  feedback_context?: NotificationFeedbackContext | null;
  feedback_id?: string | null;
  poll_id?: string | null;
  request_id?: string | null;
  leave_request_id?: string | null;
  planning_id?: string | null;
  article_link?: string | null;
  link?: string | null;
  run_id?: string | null;
  rule_id?: string | null;
  content_item_id?: string | null;
  source?: string | null;
  navigation_context?: string | null;
  digest?: boolean | null;
  result_summary?: string | null;
  digest_items?: DigestNotificationItem[] | null;
}

export interface DigestNotificationItem {
  type?: string | null;
  notification_id?: string | null;
  actor_name?: string | null;
  comment_id?: string | null;
  emoji?: string | null;
  excerpt?: string | null;
  result_summary?: string | null;
  created_at?: string | null;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  data?: NotificationData | null;
  is_read: boolean;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  created_at: string;
  navigation_context?: string | null;
  notification_types: NotificationTypeInfo | null;
}

export interface NotificationSettings {
  id: string;
  notification_type_id: string;
  is_enabled: boolean;
  push_enabled: boolean;
  email_enabled: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
}

export interface NotificationType {
  id: string;
  name: string;
  label: string;
  description?: string | null;
}

export interface PushSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

type NotificationRow = {
  id: string;
  title: string;
  message: string;
  data: NotificationData | null;
  is_read: boolean;
  priority: Notification['priority'];
  created_at: string;
  navigation_context: string | null;
  notification_types: Notification['notification_types'];
  tenant_id?: string | null;
};

export type { NotificationFilters, NotificationStatusFilter };
type NotificationInsertPayload = RealtimePostgresChangesPayload<NotificationRow> & { eventType: 'INSERT' };
type NotificationUpdatePayload = RealtimePostgresChangesPayload<NotificationRow> & { eventType: 'UPDATE' };

type NotificationRealtimeEvent =
  | { type: 'notification-insert'; payload: NotificationInsertPayload }
  | { type: 'notification-update'; payload: NotificationUpdatePayload };

type NotificationSyncEventDetail = {
  source: 'notifications' | 'navigation';
  notificationId?: string;
  context?: string;
};

const emitNotificationsChanged = (detail: NotificationSyncEventDetail): void => {
  window.dispatchEvent(new CustomEvent<NotificationSyncEventDetail>('notifications-changed', { detail }));
};

type PushManagerRegistration = ServiceWorkerRegistration & {
  pushManager?: globalThis.PushManager;
};

type VapidResponse = {
  success?: boolean;
  publicKey?: string;
  error?: string;
};

const mapNotificationRow = (row: NotificationRow): Notification => ({
  id: row.id,
  title: row.title,
  message: row.message,
  data: row.data,
  is_read: row.is_read,
  priority: row.priority,
  created_at: row.created_at,
  navigation_context: row.navigation_context,
  notification_types: row.notification_types,
});

const handleNotificationRealtimeEvent = (
  event: NotificationRealtimeEvent,
  onInsert: (payload: NotificationInsertPayload) => Promise<void>,
  onUpdate: (payload: NotificationUpdatePayload) => void,
): void => {
  switch (event.type) {
    case 'notification-insert':
      void onInsert(event.payload);
      return;
    case 'notification-update':
      onUpdate(event.payload);
      return;
  }
};

export const useNotifications = () => {
  const { user } = useAuth();
  // Meldungen gehören immer zu genau einem Büro. Ohne aufgelösten Mandanten wird
  // bewusst nichts geladen, statt Meldungen aus allen Mitgliedschaften zu mischen.
  const tenantContext = useOptionalTenant();
  const tenantId = tenantContext?.currentTenant?.id ?? null;
  // Antworten eines alten Mandanten dürfen einen Wechsel nicht überschreiben.
  const tenantRef = useRef<string | null>(tenantId);
  tenantRef.current = tenantId;
  const userRef = useRef<string | null>(user?.id ?? null);
  userRef.current = user?.id ?? null;
  // Der Toast-Arbeitskontext folgt Konto und Büro; verspätete Meldungen eines
  // früheren Kontexts erkennt er an derselben Kennung wie die Anzeige.
  setToastContextIdentity({ userId: user?.id ?? null, tenantId });
  const [notifications, setNotifications] = useState<Notification[]>([]);
  // Abgleich nach einer Verbindungspause: bekannte IDs und Zeitpunkt des
  // letzten erfolgreichen Ladens; nur ein ausdrücklicher Nachladevorgang meldet
  // verpasste Meldungen, nicht jedes Blättern oder Filtern.
  const knownNotificationIdsRef = useRef<Set<string>>(new Set());
  const lastNotificationLoadAtRef = useRef<number | null>(null);
  const catchUpNotificationsRef = useRef(false);

  // Alles, was bereits in der Liste stand (auch per Realtime), gilt als bekannt:
  // Der Abgleich meldet nur wirklich verpasste Meldungen.
  useEffect(() => {
    notifications.forEach((notification) => knownNotificationIdsRef.current.add(notification.id));
  }, [notifications]);
  // Gruppenzustand der Toast-Hinweise: Zielschlüssel → Anzahl und letzte Meldung.
  const toastGroupsRef = useRef<Map<string, ToastGroup>>(new Map());
  // Zählt Meldungen eines Schubs: Die ersten drei werden einzeln gezeigt, der
  // Rest läuft in eine Sammelmeldung. Wird beim Kontextwechsel zurückgesetzt.
  const notificationBurstRef = useRef(createNotificationBurst(0));
  // Ruhezeiten, Fokusmodus und Toast-Umfang für die Zustellung; der Ref hält die
  // Abo-Schleife stabil, ohne bei jeder Einstellung neu zu verbinden.
  const { preferences: displayPreferences } = useNotificationDisplayPreferences();
  const displayPreferencesRef = useRef(displayPreferences);
  displayPreferencesRef.current = displayPreferences;
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [filters, setFilters] = useState<NotificationFilters>(DEFAULT_NOTIFICATION_FILTERS);
  const [loading, setLoading] = useState<boolean>(false);
  const [pushSupported, setPushSupported] = useState<boolean>(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    const checkPushSupport = (): void => {
      const supported = 'serviceWorker' in navigator && 'PushManager' in window;
      setPushSupported(supported);

      if (supported && 'Notification' in window) {
        setPushPermission(Notification.permission);
      }
    };

    checkPushSupport();
  }, []);

  const loadNotifications = useCallback(async (): Promise<void> => {
    if (!user || !tenantId) {
      setNotifications([]);
      setUnreadCount(0);
      setTotalCount(0);
      setLoading(false);
      return;
    }

    const scopeTenant = tenantId;
    const scopeUser = user.id;
    const { page: pageIndex, from, to } = notificationPageRange(page);
    const searchOr = notificationSearchOr(filters.search);
    setLoading(true);
    try {
      // Filter und Blättern passieren in der Datenbank: Die Seite enthält nur
      // die sichtbaren Zeilen, die Gesamtzahl liefert `count` mit.
      let listQuery = supabase
        .from('notifications')
        .select(`
          id,
          title,
          message,
          data,
          is_read,
          priority,
          created_at,
          navigation_context,
          notification_types(name, label, category)
        `, { count: 'exact' })
        .eq('user_id', user.id)
        .eq('tenant_id', tenantId);

      if (filters.status === 'unread') listQuery = listQuery.eq('is_read', false);
      if (filters.status === 'read') listQuery = listQuery.eq('is_read', true);
      if (searchOr) {
        listQuery = listQuery.or(searchOr);
      }

      // Der Ungelesen-Zähler ist eine eigene Zählabfrage und damit unabhängig
      // davon, welche Seite gerade geladen ist oder wie viele Zeilen sie hat.
      const unreadQuery = supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('tenant_id', tenantId)
        .eq('is_read', false);

      const [listResult, unreadResult] = await Promise.all([
        listQuery.order('created_at', { ascending: false }).range(from, to),
        unreadQuery,
      ]);

      if (listResult.error) throw listResult.error;
      // Nach einem Konto- oder Mandantenwechsel darf eine verspätete Antwort
      // weder Liste noch Zähler des neuen Kontexts überschreiben.
      if (tenantRef.current !== scopeTenant || userRef.current !== scopeUser) return;

      const notificationRows: NotificationRow[] = (listResult.data ?? []) as NotificationRow[];
      const loadedNotifications = notificationRows.map(mapNotificationRow);
      const missedCount = catchUpNotificationsRef.current && lastNotificationLoadAtRef.current !== null
        ? countMissedNotifications(loadedNotifications, {
            now: Date.now(),
            knownIds: knownNotificationIdsRef.current,
          })
        : 0;
      catchUpNotificationsRef.current = false;
      lastNotificationLoadAtRef.current = Date.now();
      const knownIds = knownNotificationIdsRef.current;
      loadedNotifications.forEach((notification) => knownIds.add(notification.id));
      setNotifications(loadedNotifications);
      // Während der Verbindungspause eingegangene Meldungen bleiben nicht
      // unbemerkt: eine Sammelmeldung nennt sie und führt in die Zentrale.
      if (missedCount > 0) {
        notify.info(missedNotificationsMessage(missedCount), {
          id: 'notifications-missed',
          description: 'Alle Meldungen stehen in der Benachrichtigungszentrale.',
          category: 'system',
          action: openToastAction(notificationInboxTarget()),
        });
      }
      setTotalCount(listResult.count ?? notificationRows.length);
      // Ein früherer kritischer Hinweis zur Liste ist damit erledigt.
      notify.dismiss('notifications-unavailable');

      if (unreadResult.error) {
        debugConsole.error('Error counting unread notifications:', unreadResult.error.message, unreadResult.error);
      } else if (tenantRef.current === scopeTenant && userRef.current === scopeUser) {
        setUnreadCount(unreadResult.count ?? 0);
      }

      // Eine gelöschte letzte Seite darf nicht als leere Historie stehen bleiben.
      if (pageIndex > 1 && (listResult.count ?? 0) > 0 && from >= (listResult.count ?? 0)) {
        setPage(1);
      }
    } catch (error: unknown) {
      if (tenantRef.current !== scopeTenant || userRef.current !== scopeUser) return;
      const errorMessage = error instanceof Error ? error.message : String(error);
      debugConsole.error('Error loading notifications:', errorMessage, error);
      // Preserve existing notifications (stale data > no data)
      // Only show toast if we have no data at all
      if (notifications.length === 0) {
        // Fortbestehendes Problem: Der Hinweis bleibt stehen, bis die Liste
        // wieder geladen ist oder die Person ihn schließt.
        notify.critical('Benachrichtigungen nicht verfügbar', {
          id: 'notifications-unavailable',
          description: 'Die Meldungsliste konnte nicht geladen werden.',
          category: 'system',
          action: retryToastAction(() => {
            void loadNotifications();
          }),
        });
      }
    } finally {
      if (tenantRef.current === scopeTenant && userRef.current === scopeUser) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, tenantId, filters, page]);

  // Der Service Worker zeigt bei sichtbarer App keinen Systemhinweis, sondern
  // meldet den Push an den Tab: Zentrale und Zähler werden nachgeladen, ohne
  // eine zweite Anzeige zu erzeugen.
  //
  // Der Service Worker fragt offene Fenster vor dem Systemhinweis, ob die
  // Meldung als Toast übernommen oder bewusst zurückgehalten wurde. Die Antwort
  // darf kurz warten, damit eine noch laufende Echtzeit-Meldung zählt.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    const answerHandoverQuery = (payload: PushHandoverPayload, port: MessagePort | undefined): void => {
      // Nur der Tab, dessen angemeldetes Konto und Büro exakt zur Meldung
      // passen, darf sie übernehmen oder zurückhalten. Ohne diese Prüfung könnte
      // ein fremder Tab mit anderen Einstellungen den Push unterdrücken.
      if (!pushBelongsToContext(payload, toastContextSnapshot())) return;
      const key = pushHandoverKey(payload);
      const respond = (outcome: PushHandoverOutcome): void => {
        port?.postMessage({ type: 'PUSH_HANDOVER_REPLY', outcome });
      };

      // Präsentationsschutz: Der Systemhinweis würde Titel und Text zeigen,
      // obwohl die App jeden Inhalt ersetzt. Er unterbleibt daher; die Meldung
      // bleibt in der Zentrale, der geschützte In-App-Hinweis ist weiter möglich.
      const privacy = getToastPrivacyContext();
      const preferences = displayPreferencesRef.current;
      if (preferences.presentationMode || privacy.fullscreen || preferences.privacyMode === 'always') {
        rememberPushHandover(key, 'privacy-hold');
        respond('privacy-hold');
        return;
      }

      const known = readPushHandover(key);
      if (known) {
        respond(known);
        return;
      }

      const muted = deliberateMuteReason(payload, displayPreferencesRef.current);
      if (muted) {
        rememberPushHandover(key, 'muted');
        respond('muted');
        return;
      }

      // Die Echtzeit-Meldung kann noch unterwegs sein; danach entscheidet die
      // tatsächliche Übernahme. Ohne Antwort zeigt der Service Worker den
      // Systemhinweis, damit die Meldung nicht verloren geht.
      window.setTimeout(() => respond(readPushHandover(key) ?? 'not-taken-over'), PUSH_HANDOVER_GRACE_MS);
    };

    const handleServiceWorkerMessage = (event: MessageEvent): void => {
      const raw = event.data as unknown;
      if (!raw || typeof raw !== 'object') return;
      const message = raw as { type?: unknown; payload?: unknown };

      if (message.type === 'PUSH_HANDOVER_QUERY') {
        answerHandoverQuery((message.payload ?? {}) as PushHandoverPayload, event.ports?.[0]);
        return;
      }
      if (message.type === 'PUSH_SHOWN') {
        const shownPayload = (message.payload ?? {}) as PushHandoverPayload;
        // Nur eine Meldung des eigenen Kontos darf den Toast dieses Tabs sparen
        // und die eigene Liste nachladen.
        if (!pushBelongsToContext(shownPayload, toastContextSnapshot())) return;
        // Der Systemhinweis war zuerst da: derselbe Toast entfällt.
        rememberPushHandover(pushHandoverKey(shownPayload), 'push-shown');
        void loadNotifications();
        return;
      }
      if (message.type === 'PUSH_HANDLED_IN_APP') {
        void loadNotifications();
      }
    };

    navigator.serviceWorker.addEventListener('message', handleServiceWorkerMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleServiceWorkerMessage);
  }, [loadNotifications]);

  /** Holt die Gesamtzahl ungelesener Meldungen neu aus der Datenbank. */
  const refreshUnreadCount = useCallback(async (): Promise<void> => {
    if (!user || !tenantId) {
      setUnreadCount(0);
      return;
    }

    const scopeTenant = tenantId;
    try {
      const { count, error } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('tenant_id', tenantId)
        .eq('is_read', false);

      if (error) throw error;
      if (tenantRef.current === scopeTenant) setUnreadCount(count ?? 0);
    } catch (error: unknown) {
      debugConsole.error('Error counting unread notifications:', error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, tenantId]);

  const changeFilters = useCallback((next: Partial<NotificationFilters>): void => {
    setFilters((previous: NotificationFilters) => ({ ...previous, ...next }));
    setPage(1);
  }, []);

  const changePage = useCallback((next: number): void => {
    setPage(Math.max(1, next));
  }, []);

  const markAsRead = useCallback(async (notificationId: string): Promise<void> => {
    if (!user || !tenantId) {
      return;
    }

    setNotifications((prev: Notification[]) =>
      prev.map((notification: Notification) =>
        notification.id === notificationId ? { ...notification, is_read: true } : notification,
      ),
    );
    setUnreadCount((prev: number) => Math.max(0, prev - 1));

    try {
      const { error } = await supabase
        .from('notifications')
        .update({
          is_read: true,
          read_at: new Date().toISOString(),
        })
        .eq('id', notificationId)
        .eq('user_id', user.id)
        .eq('tenant_id', tenantId);

      if (error) throw error;

      localStorage.setItem(`notifications-update-${user.id}`, Date.now().toString());
      localStorage.removeItem(`notifications-update-${user.id}`);
      emitNotificationsChanged({ source: 'notifications', notificationId: notificationId });

      localStorage.setItem(
        'notifications_marked_read',
        JSON.stringify({
          timestamp: Date.now(),
          userId: user.id,
        }),
      );
      localStorage.removeItem('notifications_marked_read');
    } catch (error: unknown) {
      debugConsole.error('Error marking notification as read:', error);
      setNotifications((prev: Notification[]) =>
        prev.map((notification: Notification) =>
          notification.id === notificationId ? { ...notification, is_read: false } : notification,
        ),
      );
      setUnreadCount((prev: number) => prev + 1);
    }
  }, [user, tenantId]);

  const deleteNotification = useCallback(async (notificationId: string): Promise<void> => {
    if (!user || !tenantId) {
      return;
    }

    const wasUnread = notifications.some(
      (notification: Notification) => notification.id === notificationId && !notification.is_read,
    );
    setNotifications((prev: Notification[]) =>
      prev.filter((notification: Notification) => notification.id !== notificationId),
    );
    if (wasUnread) {
      setUnreadCount((prev: number) => Math.max(0, prev - 1));
    }

    try {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .eq('id', notificationId)
        .eq('user_id', user.id)
        .eq('tenant_id', tenantId);

      if (error) throw error;

      emitNotificationsChanged({ source: 'notifications', notificationId: notificationId });
    } catch (error: unknown) {
      debugConsole.error('Error deleting notification:', error);
      await loadNotifications();
    }
  }, [user, tenantId, notifications, loadNotifications]);

  const markAllAsRead = useCallback(async (): Promise<void> => {
    if (!user || !tenantId) {
      return;
    }

    if (unreadCount === 0) {
      return;
    }

    const previousNotifications = [...notifications];
    const previousUnreadCount = unreadCount;

    setNotifications((prev: Notification[]) =>
      prev.map((notification: Notification) => ({ ...notification, is_read: true })),
    );
    setUnreadCount(0);

    try {
      // Gefiltertes Update statt Liste aller IDs: Die Datenbank markiert auch
      // Meldungen als gelesen, die gerade auf keiner geladenen Seite stehen.
      const { error } = await supabase
        .from('notifications')
        .update({
          is_read: true,
          read_at: new Date().toISOString(),
        })
        .eq('user_id', user.id)
        .eq('tenant_id', tenantId)
        .eq('is_read', false);

      if (error) throw error;

      localStorage.setItem(`notifications-update-${user.id}`, Date.now().toString());
      localStorage.removeItem(`notifications-update-${user.id}`);
      emitNotificationsChanged({ source: 'notifications' });

      localStorage.setItem('notifications_marked_read', Date.now().toString());
      localStorage.removeItem('notifications_marked_read');
    } catch (error: unknown) {
      debugConsole.error('Error marking all notifications as read:', error);

      const message = error instanceof Error ? error.message : '';
      const isNetworkError =
        message.includes('Failed to fetch') || message.includes('NetworkError') || message.includes('fetch');

      if (isNetworkError) {
        setTimeout(() => {
          void loadNotifications();
        }, 1000);
      } else {
        setNotifications(previousNotifications);
        setUnreadCount(previousUnreadCount);
        void refreshUnreadCount();

        notify.error('Fehler', {
          description: 'Benachrichtigungen konnten nicht als gelesen markiert werden.'
});
      }
    }
  }, [user, tenantId, notifications, unreadCount, loadNotifications, refreshUnreadCount]);

  const urlBase64ToUint8Array = (base64String: string): Uint8Array => {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let index = 0; index < rawData.length; index += 1) {
      outputArray[index] = rawData.charCodeAt(index);
    }

    return outputArray;
  };

  const getPushRegistration = useCallback(async (): Promise<PushManagerRegistration> => {
    const registration = await registerAppServiceWorker();
    if (!registration) throw new Error('Push ist nur in der veröffentlichten Anwendung verfügbar.');
    // Wait for the SW to become active
    if (!registration.active) {
      await new Promise<void>((resolve) => {
        const sw = registration.installing ?? registration.waiting;
        if (!sw) {
          resolve();
          return;
        }
        sw.addEventListener('statechange', () => {
          if (sw.state === 'activated') resolve();
        });
      });
    }
    return registration as PushManagerRegistration;
  }, []);

  const subscribeToPush = useCallback(async (options?: { silent?: boolean }): Promise<void> => {
    const silent = options?.silent ?? false;
    if (!user || !pushSupported || pushPermission !== 'granted') {
      return;
    }

    let step = 'init';
    try {
      // Step 1: Get service worker registration
      step = 'sw-registration';
      const registration = await getPushRegistration();
      const pushManager = registration.pushManager;

      if (!pushManager) {
        throw new Error('PushManager is not available on the active service worker registration');
      }

      // Step 2: Check for existing browser subscription
      step = 'get-subscription';
      let subscription = await pushManager.getSubscription();

      // If we have an existing browser subscription, try to REPAIR the DB record
      // instead of destroying the subscription first. Die Zeile trägt die
      // Gerätekennung; nach einer Abmeldung wird sie hier wieder aktiviert.
      if (subscription) {
        step = 'repair-db';
        const row = pushSubscriptionRow({
          userId: user.id,
          deviceId: readDeviceId(),
          endpoint: subscription.endpoint,
          p256dh: subscription.getKey('p256dh'),
          auth: subscription.getKey('auth'),
          userAgent: navigator.userAgent,
        });

        if (row) {
          const { error } = await supabase
            .from('push_subscriptions')
            .upsert(row, {
              onConflict: 'user_id,endpoint',
            });

          if (error) {
            debugConsole.error('❌ DB repair error:', error);
            throw error;
          }

          if (!silent) {
            notify.success('Erfolgreich', {
              description: 'Push-Benachrichtigungen wurden aktiviert.'
});
          }
          return; // Successfully repaired — done
        }

        // Keys missing on existing subscription — need a fresh one
        debugConsole.log('⚠️ Existing subscription has missing keys, creating new one...');
        await subscription.unsubscribe();
        subscription = null;
      }

      // Step 3: No browser subscription exists — create a new one
      // Fetch VAPID public key
      step = 'vapid-fetch';
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
      const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
      const vapidUrl = `${supabaseUrl}/functions/v1/send-push-notification`;

      let vapidData: VapidResponse;
      const vapidResponse = await fetch(vapidUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${anonKey}`,
          apikey: anonKey,
          'Content-Type': 'application/json',
        },
      });

      if (!vapidResponse.ok) {
        const body = await vapidResponse.text().catch(() => '');
        throw new Error(`VAPID-Key-Request fehlgeschlagen (HTTP ${vapidResponse.status}): ${body}`);
      }

      vapidData = (await vapidResponse.json()) as VapidResponse;
      if (!vapidData.success || !vapidData.publicKey) {
        throw new Error(`VAPID-Key ungültig: ${vapidData.error ?? 'Kein publicKey in Antwort'}`);
      }

      // Validate VAPID key format (should be base64url, 65 bytes decoded = ~88 chars)
      if (vapidData.publicKey.length < 80 || vapidData.publicKey.length > 100) {
        throw new Error(`VAPID-Key hat unerwartete Länge: ${vapidData.publicKey.length} Zeichen`);
      }

      // Step 4: Create push subscription
      step = 'pushManager-subscribe';
      subscription = await pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidData.publicKey) as BufferSource,
      });

      if (subscription) {
        step = 'db-upsert';
        // Gerätekennung und Aktivierung gehören in dieselbe Zeile: Nur so trifft
        // die Abmeldung dieses Geräts genau dieses Abo.
        const row = pushSubscriptionRow({
          userId: user.id,
          deviceId: readDeviceId(),
          endpoint: subscription.endpoint,
          p256dh: subscription.getKey('p256dh'),
          auth: subscription.getKey('auth'),
          userAgent: navigator.userAgent,
        });

        if (!row) {
          debugConsole.error('❌ Invalid subscription keys');
          throw new Error('Invalid subscription keys');
        }

        const { error } = await supabase
          .from('push_subscriptions')
          .upsert(row, {
            onConflict: 'user_id,endpoint',
          });

        if (error) {
          debugConsole.error('❌ Database error:', error);
          throw error;
        }

        if (!silent) {
          notify.success('Erfolgreich', {
            description: 'Push-Benachrichtigungen wurden aktiviert.'
});
        }
      }
    } catch (error: unknown) {
      debugConsole.error(`❌ Push subscription failed at step "${step}":`, error);
      if (!silent) {
        const stepLabels: Record<string, string> = {
          'sw-registration': 'Service Worker konnte nicht registriert werden',
          'vapid-fetch': 'VAPID-Schlüssel konnte nicht abgerufen werden',
          'pushManager-subscribe': 'Browser-Push-Abo konnte nicht erstellt werden',
          'db-upsert': 'Abo konnte nicht in der Datenbank gespeichert werden',
          'repair-db': 'Bestehendes Abo konnte nicht repariert werden',
        };
        notify.error('Fehler', {
          description: stepLabels[step] ?? 'Push-Benachrichtigungen konnten nicht aktiviert werden.'
});
      }
      throw error;
    }
  }, [user, pushSupported, pushPermission, getPushRegistration]);

  // Die Abmeldung deaktiviert die Zustellung dieses Geräts. Eine neue Anmeldung
  // bindet dasselbe Gerät wieder an das Konto und aktiviert sie erneut – einmal
  // je Konto, still und ohne Nachfrage (die Berechtigung liegt bereits vor).
  const pushReactivatedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!user) {
      pushReactivatedFor.current = null;
      return;
    }
    if (!pushSupported || pushPermission !== 'granted') return;
    if (pushReactivatedFor.current === user.id) return;
    pushReactivatedFor.current = user.id;
    void subscribeToPush({ silent: true }).catch((error: unknown) => {
      debugConsole.warn('Push nach erneuter Anmeldung nicht aktiviert:', error);
    });
  }, [user, pushSupported, pushPermission, subscribeToPush]);

  const requestPushPermission = useCallback(async (): Promise<boolean> => {
    if (!pushSupported) {
      notify.error('Nicht unterstützt', {
        description: 'Push-Benachrichtigungen werden von diesem Browser nicht unterstützt.'
});
      return false;
    }

    try {
      const permission = await Notification.requestPermission();
      setPushPermission(permission);

      if (permission === 'granted') {
        await subscribeToPush();
        return true;
      }

      notify.error('Berechtigung verweigert', {
        description: 'Push-Benachrichtigungen wurden nicht erlaubt.'
});
      return false;
    } catch (error: unknown) {
      debugConsole.error('Error requesting push permission:', error);
      notify.error('Fehler', {
        description: 'Berechtigung für Push-Benachrichtigungen konnte nicht angefordert werden.'
});
      return false;
    }
  }, [pushSupported, subscribeToPush]);

  useEffect(() => {
    if (!user || !tenantId) {
      return;
    }

    let retryCount = 0;
    const maxRetries = 5;
    let retryTimeout: ReturnType<typeof setTimeout> | null = null;
    let currentChannel: ReturnType<typeof supabase.channel> | null = null;
    let pollingInterval: ReturnType<typeof setInterval> | null = null;
    let subscriptionHealthy = false;
    let hasSubscribed = false;

    const startPollingFallback = (): void => {
      if (pollingInterval) {
        return;
      }

      pollingInterval = setInterval(() => {
        if (!subscriptionHealthy) {
          catchUpNotificationsRef.current = true;
          void loadNotifications();
        }
      }, 120000);
    };

    const stopPollingFallback = (): void => {
      if (!pollingInterval) {
        return;
      }

      clearInterval(pollingInterval);
      pollingInterval = null;
    };

    const setupChannel = (): void => {
      if (currentChannel) {
        void supabase.removeChannel(currentChannel);
      }

      debugConsole.log(`Setting up notifications realtime subscription for user: ${user.id}, tenant ${tenantId} (attempt ${retryCount + 1})`);

      // Kontext beim Aufbau des Kanals merken: Ereignisse, die nach einem
      // Abmelde-, Konto- oder Mandantenwechsel eintreffen, gehören nicht mehr
      // hierher und dürfen weder Liste noch Toast verändern.
      const channelContext = toastContextSnapshot();

      currentChannel = supabase
        .channel(`user-notifications:${user.id}:${tenantId}:${Date.now()}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload: RealtimePostgresChangesPayload<NotificationRow>) => {
            if (payload.eventType !== 'INSERT') {
              return;
            }
            const insertPayload = payload as NotificationInsertPayload;
            handleNotificationRealtimeEvent(
              { type: 'notification-insert', payload: insertPayload },
              async (insertEventPayload: NotificationInsertPayload): Promise<void> => {
                debugConsole.log('📥 New notification received via realtime:', insertEventPayload);

                const insertedId = insertEventPayload.new.id;
                if (!insertedId) {
                  return;
                }

                // Realtime kennt nur einen Filter (user_id); fremde Büros werden hier verworfen.
                // Der INSERT-Payload enthält ohne `select` die ganze Zeile. Trotzdem entscheidet
                // die mandantengefilterte Nachladung: fehlt `tenant_id` im Payload (z. B. durch
                // eine spätere Spaltenauswahl), geht eine echte Meldung nicht verloren.
                const { data: fullNotification } = await supabase
                  .from('notifications')
                  .select(`
                    id,
                    title,
                    message,
                    data,
                    is_read,
                    priority,
                    created_at,
                    navigation_context,
                    notification_types(name, label, category)
                  `)
                  .eq('id', insertedId)
                  .eq('tenant_id', tenantId)
                  .maybeSingle();

                if (!fullNotification && insertEventPayload.new.tenant_id !== tenantId) {
                  return;
                }

                const newNotification = fullNotification
                  ? mapNotificationRow(fullNotification as NotificationRow)
                  : mapNotificationRow(insertEventPayload.new);

                if (tenantRef.current !== tenantId || userRef.current !== user.id) return;
                if (!belongsToCurrentToastContext(channelContext)) {
                  debugConsole.log('Meldung gehört zu einem früheren Arbeitskontext; kein Hinweis.');
                  return;
                }

                setNotifications((prev: Notification[]) => {
                  const exists = prev.some((notification: Notification) => notification.id === newNotification.id);
                  return exists ? prev : [newNotification, ...prev];
                });

                if (!newNotification.is_read) {
                  setUnreadCount((prev: number) => prev + 1);
                }

                emitNotificationsChanged({ source: 'notifications', notificationId: newNotification.id });

                // Verspätet nachgelieferte oder inzwischen gelesene Meldungen
                // bleiben in der Zentrale, statt als alter Toast zu erscheinen.
                if (!shouldOfferToast({
                  isRead: newNotification.is_read,
                  createdAt: newNotification.created_at,
                })) {
                  debugConsole.log('Kein Toast: Meldung ist gelesen oder älter als die Verbindungspause.');
                  return;
                }

                // Mehrere Meldungen zum selben Vorgang teilen sich einen Toast,
                // solange sie im selben Zeitfenster eintreffen; eine bereits
                // gemeldete Meldungs-ID löst keinen zweiten aus. Gelesene oder
                // zu alte Meldungen kommen gar nicht erst in eine Gruppe.
                const groupKey = toastGroupKey(newNotification);
                const previousGroup = toastGroupsRef.current.get(groupKey);
                const group = addNotificationToGroup(previousGroup, newNotification);
                if (!group || group === previousGroup) {
                  return;
                }
                rememberToastGroup(toastGroupsRef.current, group);

                // Eine eingehende Meldung ist Information, nicht Erfolg; nur eine
                // dringende Meldung der Gruppe erhält den dringenden Akzent. Der
                // Plan trägt auch den Weg in die Zentrale – ohne Abschluss-Handler,
                // denn Schließen darf keinen Lesestatus setzen.
                const plan = planNotificationToast(group);

                const effectivePriority = group.urgent ? 'urgent' : newNotification.priority;

                // Unterbrechungsarm: Ruhezeiten, Fokusmodus, unsichtbares Fenster und
                // eine offene Zentrale halten normale Meldungen zurück; zusätzlich
                // gelten die persönlichen Regeln je Fachbereich und Priorität. Die
                // Meldungen bleiben gespeichert und ungelesen in der Zentrale;
                // Dringendes erscheint immer.
                // Dieselbe Kennung trägt der Systemhinweis; so erkennen beide
                // Wege, dass es sich um dieselbe Meldung handelt.
                const handoverKey = pushHandoverKey({
                  title: newNotification.title,
                  message: newNotification.message,
                  priority: newNotification.priority,
                  data: newNotification.data,
                  // Die Zeilen-ID trennt Meldungen mit gleichem Titel und Objekt.
                  notificationId: newNotification.id,
                });
                const delivery = resolveNotificationDelivery({
                  priority: effectivePriority,
                  category: plan.category,
                  preferences: displayPreferencesRef.current,
                  now: new Date(),
                  // Kontext: Ist der Zielbereich samt Objekt schon offen, genügt
                  // die sichtbare Ansicht bzw. die Zentrale (Ausnahme: wichtig).
                  workspace: {
                    currentPath: `${window.location.pathname}${window.location.search}`,
                    targetPath: buildDeepLinkPath(group.latest),
                    entityId: notificationEntityId(group.latest),
                  },
                });
                if (!delivery.show) {
                  // Bewusst zurückgehaltene Meldungen (persönliche Einstellungen)
                  // unterdrücken auch den Push; rein situative Gründe nicht.
                  rememberPushHandover(
                    handoverKey,
                    isDeliberateMuteReason(delivery.reason) ? 'muted' : 'not-taken-over',
                  );
                  debugConsole.log(`Toast zurückgehalten (${delivery.reason}); Meldung bleibt in der Zentrale.`);
                  return;
                }

                // Mehrere Tabs empfangen dasselbe Realtime-Ereignis. Nur der Tab,
                // der den Anspruch erhält, zeigt den Hinweis; die übrigen bleiben
                // bei der aktualisierten Zentrale und am Glocken-Zähler.
                const claimed = await claimNotificationToastDisplay({
                  storage: window.localStorage,
                  scope: `${user.id}:${tenantId}`,
                  notificationId: newNotification.id,
                });
                if (!claimed) {
                  debugConsole.log('Toast bereits in einem anderen Tab angezeigt.');
                  return;
                }

                // Zwischen Ereignis und Anspruch kann der Arbeitskontext gewechselt
                // haben (Abmeldung, Konto, Büro): dann bleibt der Hinweis aus.
                if (!belongsToCurrentToastContext(channelContext)) {
                  debugConsole.log('Toast verworfen: Arbeitskontext hat gewechselt.');
                  return;
                }

                // Der Systemhinweis war schneller: derselbe Inhalt entfällt als Toast.
                if (readPushHandover(handoverKey) === 'push-shown') {
                  debugConsole.log('Toast entfällt: Der Systemhinweis zeigt die Meldung bereits.');
                  return;
                }

                // Meldungsschub: Die ersten drei eines Schubs erscheinen einzeln,
                // weitere in einer Sammelmeldung. So entsteht kein Stapel, in dem
                // wartende Hinweise unbemerkt ablaufen, und keine Meldung geht
                // verloren. Dringendes bleibt immer einzeln.
                // Auf dem Telefon sind nur zwei Hinweise sichtbar; dort bleibt
                // einer der beiden Plätze für die Sammelmeldung frei.
                const visibleToastSlots = window.innerWidth < 640 ? 2 : 3;
                const burstDecision = planBurstToast(notificationBurstRef.current, {
                  now: Date.now(),
                  urgent: plan.urgent,
                  maxIndividual: Math.max(1, visibleToastSlots - 1),
                });
                notificationBurstRef.current = burstDecision.state;
                if (burstDecision.mode === 'summary') {
                  rememberPushHandover(handoverKey, 'taken-over');
                  notify.info(burstSummaryMessage(burstDecision.summaryCount), {
                    id: burstDecision.summaryId,
                    description: 'Alle Meldungen stehen in der Benachrichtigungszentrale.',
                    category: plan.category,
                    priority: effectivePriority,
                    action: openToastAction(notificationInboxTarget()),
                  });
                  return;
                }

                // Höchstens zwei Sofort-Aktionen für Vorgänge mit eindeutigem
                // Ausgang; alles Weitere bleibt im Arbeitsbereich.
                const quickActionPlans = planToastQuickActions(
                  newNotification.notification_types?.name ?? newNotification.data?.type ?? null,
                  newNotification.data,
                );
                const quickActions = quickActionPlans.map((quickAction) => ({
                  id: `${newNotification.id}:${quickAction.kind}`,
                  label: quickAction.label,
                  description: quickAction.description,
                  tone: quickAction.tone,
                  successMessage: quickAction.successMessage,
                  run: async (): Promise<void> => {
                    if (quickAction.kind === 'task-complete') {
                      // Derselbe rollengeprüfte Weg wie im Arbeitsbereich:
                      // Rechte, Baum-Archiv, Undo und Timeline entstehen in der
                      // Datenbankfunktion, nicht durch ein direktes Update.
                      const { data: archivedId, error } = await supabase.rpc('archive_completed_task', {
                        p_task_id: quickAction.targetId,
                        p_user_id: user.id,
                      });
                      if (error) throw error;
                      if (!archivedId) throw new Error('Aufgabe nicht gefunden');
                      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
                      void queryClient.invalidateQueries({ queryKey: ['my-work-tasks'] });
                      return;
                    }
                    if (quickAction.kind === 'task-seen') {
                      const { error } = await supabase.rpc('ack_task_nudge', {
                        _task_id: quickAction.targetId,
                      });
                      if (error) throw error;
                      void queryClient.invalidateQueries({ queryKey: ['my-work-tasks'] });
                      return;
                    }
                    // Nur die in der Meldung freigegebene Fassung bestätigen;
                    // die Datenbank weist eine zwischenzeitliche Neu-Freigabe
                    // mit PT409 ab, statt sie stillschweigend zu übernehmen.
                    const { error } = await supabase.rpc('acknowledge_meeting_protocol', {
                      p_meeting_id: quickAction.targetId,
                      p_protocol_hash: quickAction.protocolHash,
                    });
                    if (error) throw error;
                  },
                }));

                const notificationToast = {
                  id: plan.id,
                  description: plan.description,
                  category: plan.category,
                  // Priorität steuert die persönliche Regel „ab Priorität stehen lassen“.
                  priority: effectivePriority,
                  // Eingehende Meldungen enthalten Fachinhalte: in exponierten
                  // Kontexten erscheinen sie nur als neutraler Hinweis.
                  sensitive: true,
                  // Primär in den Vorgang (öffnen, antworten, abstimmen), zweitens
                  // zum selben Eintrag in der Benachrichtigungszentrale.
                  action: plan.action,
                  cancel: plan.cancel,
                  // Nur bei echten Treffern; vertrauliche Hinweise blenden sie aus.
                  quickActions: quickActions.length > 0 ? quickActions : undefined,
                  onQuickActionSettled: () => {
                    // Ausgeführt heißt gelesen: Der Vorgang braucht keinen
                    // zweiten Weg über die Zentrale.
                    void markAsRead(newNotification.id);
                    void loadNotifications();
                  },
                };
                if (plan.urgent) {
                  notify.urgent(plan.title, notificationToast);
                } else {
                  notify.info(plan.title, notificationToast);
                }
                // Übernahme merken: Der Push zu dieser Meldung bleibt aus.
                rememberPushHandover(handoverKey, 'taken-over');

                // Der Ton gehört zur Kategorie: persönlicher Kategorierton, sonst
                // der Standardton. Nur wenn der Hinweis tatsächlich erscheint.
                const soundPreferences = displayPreferencesRef.current;
                if (soundPreferences.soundEnabled) {
                  playNotificationSound(
                    resolveCategorySound(soundPreferences, plan.category),
                    soundPreferences.soundVolume,
                  );
                }
              },
              () => undefined,
            );
          },
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload: RealtimePostgresChangesPayload<NotificationRow>) => {
            if (payload.eventType !== 'UPDATE') {
              return;
            }
            const updatePayload = payload as NotificationUpdatePayload;
            handleNotificationRealtimeEvent(
              { type: 'notification-update', payload: updatePayload },
              async () => undefined,
              (updateEventPayload: NotificationUpdatePayload): void => {
                const updatedId = updateEventPayload.new.id;
                const oldNotification = updateEventPayload.old.id
                  ? mapNotificationRow(updateEventPayload.old as NotificationRow)
                  : null;

                if (!updatedId) {
                  return;
                }

                if (!updateEventPayload.new.tenant_id || updateEventPayload.new.tenant_id !== tenantId) {
                  return;
                }

                const updatedNotification = mapNotificationRow(updateEventPayload.new);
                setNotifications((prev: Notification[]) =>
                  prev.map((notification: Notification) =>
                    notification.id === updatedId ? { ...updatedNotification } : notification,
                  ),
                );

                if (oldNotification && updatedNotification.is_read !== oldNotification.is_read) {
                  if (updatedNotification.is_read && !oldNotification.is_read) {
                    setUnreadCount((prev: number) => Math.max(0, prev - 1));
                    // Gelesene Meldungen zählen nicht weiter: Die nächste Meldung
                    // zum selben Objekt beginnt eine frische Gruppe, statt den
                    // alten Zähler samt alter Dringlichkeit fortzuschreiben.
                    toastGroupsRef.current.delete(toastGroupKey(updatedNotification));
                  } else if (!updatedNotification.is_read && oldNotification.is_read) {
                    setUnreadCount((prev: number) => prev + 1);
                  }
                }

                emitNotificationsChanged({ source: 'notifications', notificationId: updatedId });
              },
            );
          },
        )
        .subscribe((status: string) => {
          debugConsole.log('📡 Notifications realtime subscription status:', status);
          if (status === 'SUBSCRIBED') {
            subscriptionHealthy = true;
            retryCount = 0;
            stopPollingFallback();
            // Nach einer Unterbrechung gleicht die Liste ab und meldet
            // verpasste Meldungen; der erste Aufbau lädt nur die Liste.
            if (hasSubscribed) catchUpNotificationsRef.current = true;
            hasSubscribed = true;
            void loadNotifications();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            subscriptionHealthy = false;
            startPollingFallback();
            if (retryCount < maxRetries) {
              retryCount += 1;
              const delay = Math.min(1000 * Math.pow(2, retryCount), 30000);
              debugConsole.log(`🔄 Retrying subscription in ${delay}ms (attempt ${retryCount}/${maxRetries})`);
              retryTimeout = setTimeout(setupChannel, delay);
            }
          } else if (status === 'CLOSED') {
            subscriptionHealthy = false;
            startPollingFallback();
          }
        });
    };

    setupChannel();
    startPollingFallback();

    const handleStorageChange = (event: StorageEvent): void => {
      if (event.key === `notifications-update-${user.id}` && event.newValue) {
        debugConsole.log('🔄 Cross-tab notification update detected');
        void loadNotifications();
      }
    };

    window.addEventListener('storage', handleStorageChange);

    return () => {
      debugConsole.log('🧹 Cleaning up notifications realtime subscription');
      if (retryTimeout) {
        clearTimeout(retryTimeout);
      }
      stopPollingFallback();
      if (currentChannel) {
        void supabase.removeChannel(currentChannel);
      }
      window.removeEventListener('storage', handleStorageChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, tenantId]);

  // Beim Kontowechsel oder Mandantenwechsel darf kein fremder Bestand kurz
  // weiterleuchten: Liste, Zähler und Gruppenzustand werden geleert, sichtbare
  // und wartende Hinweise des bisherigen Kontexts sofort entfernt. Beim ersten
  // Lauf gibt es keinen vorherigen Kontext; dann bleibt Vorhandenes stehen.
  const previousContextKey = useRef<string | null>(null);
  useEffect(() => {
    setNotifications([]);
    setUnreadCount(0);
    toastGroupsRef.current.clear();
    notificationBurstRef.current = createNotificationBurst(0);
    knownNotificationIdsRef.current.clear();
    lastNotificationLoadAtRef.current = null;
    catchUpNotificationsRef.current = false;
    const nextContextKey = user?.id && tenantId ? `${user.id}:${tenantId}` : null;
    const previousKey = previousContextKey.current;
    previousContextKey.current = nextContextKey;
    if (previousKey !== null && previousKey !== nextContextKey) {
      // Nur Hinweise des bisherigen Kontos/Büros schließen; was bereits zum
      // neuen Kontext gehört (etwa eine Begrüßung), bleibt sichtbar.
      clearToastContext({ userId: user?.id ?? null, tenantId });
    }
  }, [tenantId, user?.id]);

  // Die Meldungsliste liegt außerhalb des Query-Caches im Speicher. Sie wird
  // bei der Abmeldung ausdrücklich samt Zählern, Seite und Filtern zurückgesetzt,
  // damit ein anschließender Kontowechsel nichts des vorherigen Kontos zeigt.
  const resetInboxState = useCallback((): void => {
    toastGroupsRef.current.clear();
    notificationBurstRef.current = createNotificationBurst(0);
    knownNotificationIdsRef.current.clear();
    lastNotificationLoadAtRef.current = null;
    catchUpNotificationsRef.current = false;
    // Abmeldung: sichtbare und wartende Hinweise des bisherigen Kontos entfernen
    // und die Generation erhöhen, damit verspätete Meldungen verworfen werden.
    clearToastContext();
    setNotifications([]);
    setUnreadCount(0);
    setTotalCount(0);
    setPage(1);
    setFilters(DEFAULT_NOTIFICATION_FILTERS);
    setLoading(false);
  }, []);
  useEffect(() => registerSessionStateReset(resetInboxState), [resetInboxState]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!user || !pushSupported || pushPermission !== 'granted') {
      return;
    }

    const checkAndRenewSubscription = async (): Promise<void> => {
      try {
        const registration = await getPushRegistration();
        const currentSubscription = registration?.pushManager
          ? await registration.pushManager.getSubscription()
          : null;
        const currentEndpoint = currentSubscription?.endpoint ?? null;

        // Detect legacy FCM endpoint and force re-subscribe
        const isLegacyEndpoint = currentEndpoint?.includes('fcm.googleapis.com/fcm/send/');
        if (isLegacyEndpoint && currentSubscription) {
          debugConsole.log('🔄 Legacy FCM endpoint detected, forcing re-subscription...', { endpoint: currentEndpoint });
          await currentSubscription.unsubscribe();
          await supabase
            .from('push_subscriptions')
            .update({ is_active: false })
            .eq('user_id', user.id)
            .eq('endpoint', currentSubscription.endpoint);
          await subscribeToPush({ silent: true });
          return;
        }

        const { data } = await supabase
          .from('push_subscriptions')
          .select('id, endpoint')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .limit(1);

        const dbEndpoint = data?.[0]?.endpoint ?? null;
        const isDbLegacy = dbEndpoint?.includes('fcm.googleapis.com/fcm/send/');

        // If browser has a valid subscription, ALWAYS prefer repairing the DB
        // instead of destroying the browser subscription
        if (currentSubscription && !isLegacyEndpoint) {
          const endpointMatchesDb = currentEndpoint === dbEndpoint;
          if (!endpointMatchesDb || !data || data.length === 0 || isDbLegacy) {
            debugConsole.log('🔧 Repairing DB record from existing browser subscription...', {
              hasDbRecord: Boolean(data?.length),
              endpointMatch: endpointMatchesDb,
              isDbLegacy,
            });
            // Deactivate stale legacy DB entries
            if (isDbLegacy && dbEndpoint) {
              await supabase
                .from('push_subscriptions')
                .update({ is_active: false })
                .eq('user_id', user.id)
                .eq('endpoint', dbEndpoint);
            }
            // Repair by calling subscribeToPush which now preserves existing subscriptions
            await subscribeToPush({ silent: true });
          }
          return;
        }

        // No browser subscription exists — create a fresh one
        if (!currentSubscription) {
          debugConsole.log('🔄 No browser subscription found — creating new one...');
          if (isDbLegacy && dbEndpoint) {
            await supabase
              .from('push_subscriptions')
              .update({ is_active: false })
              .eq('user_id', user.id)
              .eq('endpoint', dbEndpoint);
          }
          await subscribeToPush({ silent: true });
        }
      } catch (error: unknown) {
        debugConsole.error('Error checking/renewing push subscription:', error);
      }
    };

    void checkAndRenewSubscription();
  }, [user, pushSupported, pushPermission, subscribeToPush, getPushRegistration]);

  return {
    notifications,
    unreadCount,
    totalCount,
    page,
    pageSize: NOTIFICATION_PAGE_SIZE,
    filters,
    setPage: changePage,
    setFilters: changeFilters,
    loading,
    pushSupported,
    pushPermission,
    loadNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    requestPushPermission,
    subscribeToPush,
  };
};
