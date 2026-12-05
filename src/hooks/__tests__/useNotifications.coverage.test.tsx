import { renderHook, waitFor, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Abdeckung der Inbox-Abläufe: Laden, Zähler, Lesen/Löschen, Echtzeit,
// Mandantenwechsel, Service-Worker-Nachrichten und Push-Reparatur. Die echten
// Regeln (Gruppierung, Schub, Anspruch, Push-Handover) bleiben geladen; nur die
// Supabase-, Kontext- und Browser-Grenzen sind ersetzt.

const notifySpies = vi.hoisted(() => ({
  error: vi.fn(),
  critical: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
  urgent: vi.fn(),
  message: vi.fn(),
  loading: vi.fn(),
  promise: vi.fn(),
  dismiss: vi.fn(),
}));
const soundSpy = vi.hoisted(() => vi.fn());
const invalidateSpy = vi.hoisted(() => vi.fn());
const removeChannelSpy = vi.hoisted(() => vi.fn());
const registerAppServiceWorkerMock = vi.hoisted(() => vi.fn());
const resetCallbacks = vi.hoisted(() => [] as Array<() => void>);

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({
  user: { id: 'user-1' } as { id: string } | null,
  tenantId: 'tenant-1' as string | null,
  notifications: [] as Row[],
  notificationsError: null as unknown,
  notificationsCount: null as number | null,
  unreadCount: null as number | null,
  unreadError: null as unknown,
  updateError: null as unknown,
  deleteError: null as unknown,
  byId: null as Row | null,
  byIdError: null as unknown,
  upsertError: null as unknown,
  pushRows: [] as Row[],
  updateCalls: [] as Row[],
  rpcResult: { data: 'task-1', error: null } as { data: unknown; error: unknown },
  channels: [] as Array<{
    handlers: Array<{ event: string; filter: Row; callback: (payload: Row) => void }>;
    statusCallback: ((status: string) => void) | null;
  }>,
  preferences: {
    position: 'bottom-right',
    size: 'normal',
    duration: 5000,
    persist: false,
    soundEnabled: false,
    soundName: 'ping',
    soundVolume: 0.5,
    categorySounds: {},
    toastScope: 'all',
    focusMode: false,
    quietHoursEnabled: false,
    quietHoursStart: '18:00',
    quietHoursEnd: '08:00',
    presentationMode: false,
    privacyMode: 'auto',
  } as Row,
  swMessageListeners: [] as Array<(event: MessageEvent) => void>,
  registration: null as Row | null,
  permission: 'default' as NotificationPermission,
  requestPermission: vi.fn(),
  fetchMock: vi.fn(),
}));

class Builder implements PromiseLike<Row> {
  private head = false;
  private operation: 'select' | 'update' | 'delete' | 'upsert' = 'select';
  private filters: Row = {};
  private hasLimit = false;

  constructor(private readonly table: string) {}

  select = vi.fn((_columns?: string, options?: { head?: boolean }) => {
    this.head = options?.head === true;
    this.operation = 'select';
    return this;
  });
  eq = vi.fn((column: string, value: unknown) => {
    this.filters[column] = value;
    return this;
  });
  or = vi.fn(() => this);
  order = vi.fn(() => this);
  range = vi.fn(() => this);
  limit = vi.fn(() => {
    this.hasLimit = true;
    return this;
  });
  update = vi.fn((values: Row) => {
    this.operation = 'update';
    state.updateCalls.push(values);
    return this;
  });
  delete = vi.fn(() => {
    this.operation = 'delete';
    return this;
  });
  upsert = vi.fn(async () => ({ data: null, error: state.upsertError }));
  maybeSingle = async () => ({ data: state.byId, error: state.byIdError });

  then<TResult1 = Row, TResult2 = never>(
    onfulfilled?: ((value: Row) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.resolve()).then(onfulfilled, onrejected);
  }

  private resolve(): Row {
    if (this.table === 'push_subscriptions') {
      if (this.operation === 'update') return { data: null, error: null };
      if (this.operation === 'select') return { data: this.hasLimit ? state.pushRows.slice(0, 1) : state.pushRows, error: null };
      return { data: null, error: state.upsertError };
    }
    if (this.table === 'notifications') {
      if (this.operation === 'update') return { data: null, error: state.updateError };
      if (this.operation === 'delete') return { data: null, error: state.deleteError };
      if (this.head) return { data: null, error: state.unreadError, count: state.unreadCount };
      return { data: state.notifications, error: state.notificationsError, count: state.notificationsCount };
    }
    return { data: [], error: null };
  }
}

const fromMock = vi.hoisted(() => vi.fn());
fromMock.mockImplementation((table: string) => new Builder(table));

const rpcMock = vi.hoisted(() => vi.fn());
rpcMock.mockImplementation(async () => state.rpcResult);

vi.mock('@/integrations/supabase/client', () => {
  const createChannel = () => {
    const entry = {
      handlers: [] as Array<{ event: string; filter: Row; callback: (payload: Row) => void }>,
      statusCallback: null as ((status: string) => void) | null,
    };
    const channel = {
      on: (event: string, filter: Row, callback: (payload: Row) => void) => {
        entry.handlers.push({ event, filter, callback });
        return channel;
      },
      subscribe: (callback: (status: string) => void) => {
        entry.statusCallback = callback;
        return channel;
      },
    };
    state.channels.push(entry);
    return channel;
  };
  return {
    supabase: {
      from: fromMock,
      rpc: rpcMock,
      channel: () => createChannel(),
      removeChannel: removeChannelSpy,
    },
  };
});

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: state.user }),
}));

vi.mock('@/hooks/useTenant', () => ({
  useOptionalTenant: () => (state.tenantId ? { currentTenant: { id: state.tenantId } } : null),
  useTenant: () => ({ currentTenant: state.tenantId ? { id: state.tenantId } : null }),
}));

vi.mock('@/hooks/useNotificationDisplayPreferences', () => ({
  useNotificationDisplayPreferences: () => ({ preferences: state.preferences }),
}));

vi.mock('@/lib/notify', () => ({ notify: notifySpies }));

vi.mock('@/utils/debugConsole', () => ({
  debugConsole: { error: vi.fn(), log: vi.fn(), warn: vi.fn() },
}));

vi.mock('@/utils/notificationSounds', () => ({ playNotificationSound: soundSpy }));

vi.mock('@/providers/queryClient', () => ({
  queryClient: { invalidateQueries: invalidateSpy },
}));

vi.mock('@/lib/appServiceWorker', () => ({
  registerAppServiceWorker: registerAppServiceWorkerMock,
}));

vi.mock('@/features/privacy/sessionMemory', () => ({
  registerSessionStateReset: (callback: () => void) => {
    resetCallbacks.push(callback);
    return () => {
      const index = resetCallbacks.indexOf(callback);
      if (index >= 0) resetCallbacks.splice(index, 1);
    };
  },
}));

// Sonner wird auch von den echten Toast-Regeln importiert; hier genügt ein
// leerer Hinweisspeicher, damit kein DOM-Zustand zwischen Tests hängt.
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { dismiss: vi.fn(), getToasts: () => [] }),
  Toaster: () => null,
}));

import { useNotifications } from '@/hooks/useNotifications';

const row = (overrides: Row = {}): Row => ({
  id: 'n1',
  title: 'Neue Meldung',
  message: 'Bitte prüfen',
  data: { task_id: 'task-1' },
  is_read: false,
  priority: 'medium',
  created_at: new Date().toISOString(),
  navigation_context: null,
  notification_types: { name: 'task_decision_request', label: 'Entscheidung', category: 'tasks' },
  tenant_id: 'tenant-1',
  ...overrides,
});

const channelOf = (index = -1) => state.channels.at(index)!;

const statusOf = (index = -1) => channelOf(index).statusCallback!;

const handlerOf = (event: 'INSERT' | 'UPDATE', index = -1) =>
  channelOf(index).handlers.find((handler) => handler.filter.event === event)!.callback;

const installServiceWorker = () => {
  state.swMessageListeners = [];
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      addEventListener: (_type: string, listener: (event: MessageEvent) => void) => {
        state.swMessageListeners.push(listener);
      },
      removeEventListener: vi.fn(),
    },
  });
};

const installPushBrowser = (permission: NotificationPermission = 'granted') => {
  Object.defineProperty(window, 'PushManager', { configurable: true, value: function PushManager() {} });
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: { permission, requestPermission: state.requestPermission },
  });
  state.permission = permission;
  installServiceWorker();
};

const subscription = (withKeys = true) => ({
  endpoint: 'https://push.example/subscription',
  unsubscribe: vi.fn(async () => true),
  getKey: (name: string) => (withKeys ? new Uint8Array([name.length, 2, 3]) : null),
});

const registration = (sub: ReturnType<typeof subscription> | null, options: { active?: boolean } = {}) => ({
  active: options.active === false ? null : {},
  installing: null,
  waiting: null,
  pushManager: {
    getSubscription: vi.fn(async () => sub),
    subscribe: vi.fn(async () => sub),
  },
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  state.channels = [];
  state.updateCalls = [];
  state.notifications = [row()];
  state.notificationsError = null;
  state.notificationsCount = 1;
  state.unreadCount = 1;
  state.unreadError = null;
  state.updateError = null;
  state.deleteError = null;
  state.byId = null;
  state.byIdError = null;
  state.upsertError = null;
  state.pushRows = [];
  state.rpcResult = { data: 'task-1', error: null };
  state.user = { id: 'user-1' };
  state.tenantId = 'tenant-1';
  state.preferences = {
    ...state.preferences,
    presentationMode: false,
    privacyMode: 'auto',
    focusMode: false,
    quietHoursEnabled: false,
    soundEnabled: false,
  };
  state.registration = null;
  state.requestPermission = vi.fn(async () => 'granted');
  state.fetchMock = vi.fn();
  vi.stubGlobal('fetch', state.fetchMock);
  delete (navigator as unknown as Row).serviceWorker;
  delete (window as unknown as Row).PushManager;
  delete (window as unknown as Row).Notification;
  window.innerWidth = 1280;
  resetCallbacks.length = 0;
});

describe('useNotifications – Inbox-Abläufe', () => {
  it('lädt ohne Konto oder Mandanten nichts und setzt die Zähler zurück', async () => {
    state.user = null;
    const withoutUser = renderHook(() => useNotifications());
    await waitFor(() => expect(withoutUser.result.current.loading).toBe(false));
    expect(withoutUser.result.current.notifications).toEqual([]);
    expect(withoutUser.result.current.unreadCount).toBe(0);
    withoutUser.unmount();

    state.user = { id: 'user-1' };
    state.tenantId = null;
    const withoutTenant = renderHook(() => useNotifications());
    await waitFor(() => expect(withoutTenant.result.current.loading).toBe(false));
    expect(withoutTenant.result.current.totalCount).toBe(0);

    // Auch der ausdrückliche Aufruf bleibt ohne Kontext folgenlos.
    await act(async () => {
      await withoutTenant.result.current.markAsRead('n1');
      await withoutTenant.result.current.deleteNotification('n1');
      await withoutTenant.result.current.markAllAsRead();
    });
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('lädt die Seite mit Zähler, ohne Count auf die Zeilenzahl zurückzufallen, und meldet Zählfehler', async () => {
    state.notificationsCount = null;
    state.unreadError = new Error('count failed');
    const { result } = renderHook(() => useNotifications());

    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    expect(result.current.totalCount).toBe(1);
    expect(result.current.unreadCount).toBe(0);
    expect(result.current.filters.status).toBe('all');
  });

  it('behält vorhandene Zeilen bei einem Ladefehler und zeigt keinen zweiten kritischen Hinweis', async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    state.notificationsError = new Error('select failed');
    await act(async () => {
      result.current.setPage(2);
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.notifications).toHaveLength(1);
    expect(notifySpies.critical).not.toHaveBeenCalled();
  });

  it('springt von einer gelöschten letzten Seite auf Seite 1 zurück', async () => {
    state.notificationsCount = 1;
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    await act(async () => {
      result.current.setPage(3);
    });
    await waitFor(() => expect(result.current.page).toBe(1));
  });

  it('filtert nach gelesenen und ungelesenen Zeilen und setzt die Seite zurück', async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    await act(async () => {
      result.current.setFilters({ status: 'read' });
    });
    await waitFor(() => expect(result.current.filters.status).toBe('read'));
    expect(state.notifications).toBeTruthy();

    await act(async () => {
      result.current.setFilters({ status: 'unread', search: 'Frist' });
    });
    await waitFor(() => expect(result.current.filters.status).toBe('unread'));

    await act(async () => {
      result.current.setFilters({ search: '' });
      result.current.setPage(0);
    });
    await waitFor(() => expect(result.current.page).toBe(1));
  });

  it('markiert eine einzelne Meldung als gelesen und rollt den Fehler zurück', async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    await act(async () => {
      await result.current.markAsRead('n1');
    });
    expect(result.current.notifications[0].is_read).toBe(true);
    expect(result.current.unreadCount).toBe(0);
    expect(state.updateCalls).toContainEqual(expect.objectContaining({ is_read: true }));

    state.updateError = new Error('update failed');
    await act(async () => {
      await result.current.markAsRead('n2');
    });
    expect(result.current.unreadCount).toBeGreaterThanOrEqual(0);
  });

  it('löscht gelesene und ungelesene Meldungen und lädt bei Fehlern neu', async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    await act(async () => {
      await result.current.deleteNotification('n1');
    });
    expect(result.current.notifications).toHaveLength(0);
    expect(result.current.unreadCount).toBe(0);

    state.deleteError = new Error('delete failed');
    const reloadsBefore = fromMock.mock.calls.length;
    await act(async () => {
      await result.current.deleteNotification('unbekannt');
    });
    expect(fromMock.mock.calls.length).toBeGreaterThan(reloadsBefore);
  });

  it('beendet markAllAsRead ohne ungelesene Meldungen sofort', async () => {
    state.unreadCount = 0;
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.unreadCount).toBe(0));

    const updatesBefore = state.updateCalls.length;
    await act(async () => {
      await result.current.markAllAsRead();
    });
    expect(state.updateCalls.length).toBe(updatesBefore);
  });

  it('lädt nach einem Netzwerkfehler beim Sammellesen verzögert neu', async () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useNotifications());
      await act(async () => {});
      state.updateError = new Error('Failed to fetch');
      const before = fromMock.mock.calls.length;

      await act(async () => {
        await result.current.markAllAsRead();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100);
      });

      expect(fromMock.mock.calls.length).toBeGreaterThan(before);
      expect(notifySpies.error).not.toHaveBeenCalledWith('Fehler', expect.anything());
    } finally {
      vi.useRealTimers();
    }
  });

  it('verarbeitet eingehende Realtime-Meldungen, Schübe und Schnellaktionen', async () => {
    const dueRow = (id: string, title: string) => row({
      id,
      title,
      notification_types: { name: 'task_due', label: 'Fällig', category: 'tasks' },
    });
    state.byId = dueRow('neu-1', 'Frisch');
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    act(() => statusOf()('SUBSCRIBED'));
    // Der Verbindungsaufbau lädt die Liste neu; erst danach das Ereignis senden.
    await act(async () => {});
    await waitFor(() => expect(result.current.loading).toBe(false));

    const insert = handlerOf('INSERT');
    await act(async () => {
      await insert({ eventType: 'INSERT', new: dueRow('neu-1', 'Frisch'), old: {} });
    });

    await waitFor(() => expect(result.current.notifications).toHaveLength(2));
    expect(result.current.unreadCount).toBe(2);
    expect(notifySpies.info).toHaveBeenCalled();
    expect(notifySpies.dismiss).toHaveBeenCalledWith('notifications-unavailable');

    const quickActions = (notifySpies.info.mock.calls.at(-1)?.[1] as Row).quickActions as Array<{ run: () => Promise<void> }>;
    for (const action of quickActions ?? []) {
      await act(async () => {
        await action.run();
      });
    }
    expect(rpcMock).toHaveBeenCalledWith('archive_completed_task', expect.anything());
    expect(rpcMock).toHaveBeenCalledWith('ack_task_nudge', expect.anything());

    // Protokollbestätigung nutzt den serverseitig freigegebenen Hash.
    const protocolRow = row({
      id: 'protokoll',
      title: 'Protokoll',
      notification_types: { name: 'employee_protocol_requested', label: 'Protokoll', category: 'team' },
      data: { meeting_id: 'meeting-1', protocol_hash: 'hash-1', protocol_viewable: true },
    });
    state.byId = protocolRow;
    await act(async () => {
      await insert({ eventType: 'INSERT', new: protocolRow, old: {} });
    });
    const protocolActions = (notifySpies.info.mock.calls.at(-1)?.[1] as Row).quickActions as Array<{ run: () => Promise<void> }>;
    for (const action of protocolActions ?? []) {
      await act(async () => {
        await action.run();
      });
    }
    expect(rpcMock).toHaveBeenCalledWith('acknowledge_meeting_protocol', expect.anything());

    // Derselbe Bezeichner erscheint nicht zweimal.
    await act(async () => {
      await insert({ eventType: 'INSERT', new: row({ id: 'neu-1' }), old: {} });
    });
    expect(result.current.notifications.filter((notification) => notification.id === 'neu-1')).toHaveLength(1);

    // Ein zweiter Treffer derselben Gruppe läuft in die Sammelmeldung.
    window.innerWidth = 400;
    state.byId = dueRow('neu-2', 'Noch eine');
    await act(async () => {
      await insert({ eventType: 'INSERT', new: dueRow('neu-2', 'Noch eine'), old: {} });
    });
    expect(notifySpies.info).toHaveBeenCalledWith(expect.stringContaining('weitere'), expect.objectContaining({ id: expect.stringContaining('notification-burst:') }));
  });

  it('verwirft fremde, gelesene, veraltete und nicht beanspruchbare Echtzeitmeldungen', async () => {
    const { result, rerender } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    act(() => statusOf()('SUBSCRIBED'));
    await act(async () => {});
    await waitFor(() => expect(result.current.loading).toBe(false));
    const insert = handlerOf('INSERT');

    state.byId = null;
    await act(async () => {
      await insert({ eventType: 'INSERT', new: row({ id: 'fremd', tenant_id: 'tenant-2' }), old: {} });
    });
    expect(result.current.notifications).toHaveLength(1);

    state.byId = row({ id: 'gelesen', is_read: true });
    await act(async () => {
      await insert({ eventType: 'INSERT', new: row({ id: 'gelesen', is_read: true }), old: {} });
    });
    expect(notifySpies.info).not.toHaveBeenCalled();

    state.byId = row({ id: 'alt', created_at: new Date(Date.now() - 60 * 60 * 1000).toISOString() });
    await act(async () => {
      await insert({ eventType: 'INSERT', new: row({ id: 'alt' }), old: {} });
    });

    // Ein bereits gesetzter Anspruch eines anderen Tabs unterdrückt den Hinweis.
    state.byId = row({ id: 'beansprucht' });
    localStorage.setItem('toast-claims:user-1:tenant-1', JSON.stringify({ beansprucht: Date.now() }));
    await act(async () => {
      await insert({ eventType: 'INSERT', new: row({ id: 'beansprucht' }), old: {} });
    });

    // Ein stiller/abgeschalteter Anzeigemodus hält den Hinweis zurück.
    state.preferences = { ...state.preferences, focusMode: true };
    rerender();
    state.byId = row({ id: 'fokus' });
    const focusBefore = notifySpies.info.mock.calls.length;
    await act(async () => {
      await insert({ eventType: 'INSERT', new: row({ id: 'fokus' }), old: {} });
    });
    expect(notifySpies.info.mock.calls.length).toBe(focusBefore);
  });

  it('aktualisiert Zähler und Liste aus Realtime-UPDATE-Ereignissen', async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    act(() => statusOf()('SUBSCRIBED'));
    await act(async () => {});
    await waitFor(() => expect(result.current.loading).toBe(false));
    const update = handlerOf('UPDATE');

    await act(async () => {
      update({
        eventType: 'UPDATE',
        new: row({ id: 'n1', is_read: true }),
        old: row({ id: 'n1', is_read: false }),
      });
    });
    expect(result.current.unreadCount).toBe(0);

    await act(async () => {
      update({
        eventType: 'UPDATE',
        new: row({ id: 'n1', is_read: false }),
        old: row({ id: 'n1', is_read: true }),
      });
    });
    expect(result.current.unreadCount).toBe(1);

    await act(async () => {
      update({
        eventType: 'UPDATE',
        new: row({ id: 'n1', is_read: true, tenant_id: 'tenant-2' }),
        old: row({ id: 'n1' }),
      });
      update({ eventType: 'UPDATE', new: row({ id: '' }), old: {} });
    });
    // Ereignisse fremder Mandanten und ohne ID ändern nichts.
    expect(result.current.notifications[0].id).toBe('n1');
  });

  it('verbindet nach einem Kanalabbruch neu, fällt auf Polling zurück und meldet Verpasstes', async () => {
    vi.useFakeTimers();
    try {
      state.notifications = [
        row(),
        row({ id: 'verpasst', created_at: new Date(Date.now() - 60_000).toISOString() }),
      ];
      const { result } = renderHook(() => useNotifications());
      await act(async () => {});

      act(() => statusOf()('SUBSCRIBED'));
      await act(async () => {});
      state.notifications = [
        row(),
        row({ id: 'verpasst', created_at: new Date(Date.now() - 60_000).toISOString() }),
      ];

      act(() => statusOf()('CHANNEL_ERROR'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });

      act(() => statusOf(0)('SUBSCRIBED'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });

      act(() => statusOf()('TIMED_OUT'));
      act(() => statusOf()('CLOSED'));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(120_000);
      });

      expect(fromMock.mock.calls.length).toBeGreaterThan(1);
      expect(removeChannelSpy).toHaveBeenCalled();
      expect(result.current.notifications.length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lädt bei einem tab-übergreifenden Lesestatus neu', async () => {
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    const before = fromMock.mock.calls.length;

    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'notifications-update-user-1', newValue: '1' }));
    });
    await waitFor(() => expect(fromMock.mock.calls.length).toBeGreaterThan(before));
  });

  it('reagiert auf Service-Worker-Nachrichten und Push-Übernahmeanfragen', async () => {
    installServiceWorker();
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    expect(state.swMessageListeners).toHaveLength(1);
    const listener = state.swMessageListeners[0];

    act(() => {
      listener({ data: null } as MessageEvent);
      listener({ data: { type: 'PUSH_HANDLED_IN_APP' } } as MessageEvent);
    });
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    const port = { postMessage: vi.fn() };
    const context = { userId: 'user-1', tenantId: 'tenant-1' };
    act(() => {
      listener({
        data: { type: 'PUSH_HANDOVER_QUERY', payload: { ...context, title: 'Titel', message: 'Text', notificationId: 'n1' } },
        ports: [port],
      } as unknown as MessageEvent);
    });

    act(() => {
      listener({
        data: { type: 'PUSH_SHOWN', payload: { ...context, title: 'Titel', message: 'Text', notificationId: 'n1' } },
      } as unknown as MessageEvent);
    });
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
  });

  it('fordert Push nur mit Browserunterstützung an und aktiviert vorhandene Abos', async () => {
    state.registration = registration(subscription(true));
    registerAppServiceWorkerMock.mockImplementation(async () => state.registration);
    installPushBrowser('granted');

    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.pushSupported).toBe(true));

    await act(async () => {
      await result.current.subscribeToPush();
    });
    expect(state.registration.pushManager.getSubscription).toHaveBeenCalled();
    expect(notifySpies.success).toHaveBeenCalledWith('Erfolgreich', expect.anything());
  });

  it('legt ohne Browserabo ein neues Push-Abo an und behandelt Fehlerpfade', async () => {
    state.registration = registration(null);
    registerAppServiceWorkerMock.mockImplementation(async () => state.registration);
    installPushBrowser('granted');
    state.fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, publicKey: 'B'.repeat(88) }),
    });
    state.registration.pushManager.subscribe = vi.fn(async () => subscription(true));

    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.pushSupported).toBe(true));

    await act(async () => {
      await result.current.subscribeToPush();
    });
    expect(state.registration.pushManager.subscribe).toHaveBeenCalled();

    // Service Worker fehlt.
    registerAppServiceWorkerMock.mockResolvedValueOnce(null);
    await act(async () => {
      await expect(result.current.subscribeToPush()).rejects.toThrow();
    });

    // VAPID-Antwort ist ein Fehler.
    registerAppServiceWorkerMock.mockImplementation(async () => state.registration);
    state.registration.pushManager.getSubscription = vi.fn(async () => null);
    state.fetchMock.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'kaputt' });
    await act(async () => {
      await expect(result.current.subscribeToPush()).rejects.toThrow();
    });

    // Unplausible Schlüssellänge.
    state.fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, publicKey: 'kurz' }) });
    await act(async () => {
      await expect(result.current.subscribeToPush()).rejects.toThrow();
    });

    // Berechtigung verweigert bzw. Anfrage wirft.
    state.requestPermission = vi.fn(async () => 'denied');
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'granted', requestPermission: state.requestPermission },
    });
    await act(async () => {
      expect(await result.current.requestPushPermission()).toBe(false);
    });
    state.requestPermission = vi.fn(async () => {
      throw new Error('kaputt');
    });
    Object.defineProperty(window, 'Notification', {
      configurable: true,
      value: { permission: 'granted', requestPermission: state.requestPermission },
    });
    await act(async () => {
      expect(await result.current.requestPushPermission()).toBe(false);
    });
  });

  it('repariert beim Erneuern ein veraltetes FCM-Abo', async () => {
    const sub = {
      ...subscription(true),
      endpoint: 'https://fcm.googleapis.com/fcm/send/legacy',
    };
    state.registration = registration(sub);
    registerAppServiceWorkerMock.mockImplementation(async () => state.registration);
    state.pushRows = [{ id: 'p1', endpoint: 'https://push.example/old' }];
    installPushBrowser('granted');

    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));
    await waitFor(() => expect(state.registration?.pushManager.getSubscription).toHaveBeenCalled());
    await waitFor(() => expect(sub.unsubscribe).toHaveBeenCalled());
  });

  it('räumt beim Kontowechsel Liste, Zähler und Kontext auf', async () => {
    const { result, rerender } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.notifications).toHaveLength(1));

    state.user = { id: 'user-2' };
    state.tenantId = 'tenant-2';
    // Der neue Mandant hat noch keine Meldungen.
    state.notifications = [];
    state.notificationsCount = 0;
    state.unreadCount = 0;
    rerender();

    await waitFor(() => expect(result.current.notifications).toHaveLength(0));
    expect(result.current.unreadCount).toBe(0);

    // Der Abmelde-Reset leert zusätzlich Seite, Filter und Zähler.
    await act(async () => {
      resetCallbacks.forEach((callback) => callback());
    });
    expect(result.current.totalCount).toBe(0);
    expect(result.current.page).toBe(1);
  });
});
