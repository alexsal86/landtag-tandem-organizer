import { renderHook, waitFor, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const toastSpy = vi.fn();
const notifyErrorSpy = vi.fn();
const notifyCriticalSpy = vi.fn();
const useAuthMock = vi.fn();

type NotificationRow = {
  id: string;
  title: string;
  message: string;
  is_read: boolean;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  created_at: string;
  notification_types: { name: string; label: string };
};

type NotificationResult = { data: NotificationRow[] | null; error: unknown; count?: number | null };

type UnreadResult = { data: Array<{ id: string }> | null; error: unknown; count?: number | null };

type UpdateResult = { data: null; error: unknown };

type SelectOptions = { count?: 'exact' | 'planned' | 'estimated'; head?: boolean };

const state = vi.hoisted(() => ({
  notificationsResult: { data: [], error: null } as NotificationResult,
  unreadResult: { data: null, error: null } as UnreadResult,
  updateResult: { data: null, error: null } as UpdateResult,
  eqCalls: [] as Array<[string, unknown]>,
  orCalls: [] as string[],
  rangeCalls: [] as Array<[number, number]>,
}));

class NotificationsQueryBuilder {
  private selectClause: string | undefined;
  private headRequest = false;
  private operation: 'select' | 'update' | 'delete' = 'select';

  select = vi.fn((query?: string, options?: SelectOptions) => {
    this.selectClause = query;
    this.headRequest = options?.head === true;
    this.operation = 'select';
    return this;
  });

  eq = vi.fn((column: string, value: unknown) => {
    state.eqCalls.push([column, value]);
    return this;
  });
  or = vi.fn((expression: string) => {
    state.orCalls.push(expression);
    return this;
  });
  order = vi.fn(() => this);
  range = vi.fn((from: number, to: number) => {
    state.rangeCalls.push([from, to]);
    return this;
  });
  limit = vi.fn(async () => (this.headRequest ? state.unreadResult : state.notificationsResult));
  update = vi.fn(() => {
    this.operation = 'update';
    return this;
  });
  in = vi.fn(async () => state.updateResult);
  then = (
    onfulfilled?: (value: NotificationResult | UnreadResult | UpdateResult) => unknown,
    onrejected?: (reason: unknown) => unknown,
  ) => {
    if (this.operation !== 'select') {
      return Promise.resolve(state.updateResult).then(onfulfilled, onrejected);
    }
    return Promise.resolve(this.headRequest ? state.unreadResult : state.notificationsResult).then(
      onfulfilled,
      onrejected,
    );
  };
}

const fromMock = vi.hoisted(() => vi.fn());
fromMock.mockImplementation((_table: string) => new NotificationsQueryBuilder());

vi.mock('@/integrations/supabase/client', () => {
  const channel = {
    on: () => channel,
    subscribe: () => channel,
  };
  return {
    supabase: {
      from: fromMock,
      channel: () => channel,
      removeChannel: () => undefined,
    },
  };
});

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => useAuthMock(),
}));

vi.mock('@/hooks/useTenant', () => ({
  useOptionalTenant: () => ({ currentTenant: { id: 'tenant-1' } }),
  useTenant: () => ({ currentTenant: { id: 'tenant-1' } }),
}));

vi.mock('@/hooks/useNotificationDisplayPreferences', () => ({
  useNotificationDisplayPreferences: () => ({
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
    },
    setPreferences: vi.fn(),
    resetPreferences: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: toastSpy }),
  toast: (...args: unknown[]) => toastSpy(...args),
}));

vi.mock('@/lib/notify', () => ({
  notify: {
    error: (...args: unknown[]) => notifyErrorSpy(...args),
    critical: (...args: unknown[]) => notifyCriticalSpy(...args),
    success: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    message: vi.fn(),
    loading: vi.fn(),
    promise: vi.fn(),
    dismiss: vi.fn(),
  },
}));

vi.mock('@/utils/debugConsole', () => ({
  debugConsole: {
    error: vi.fn(),
    log: vi.fn(),
    warn: vi.fn(),
  },
}));

import { useNotifications } from '@/hooks/useNotifications';

const notificationsFixture: NotificationRow[] = [
  {
    id: 'n1',
    title: 'Neu',
    message: 'Bitte lesen',
    is_read: false,
    priority: 'medium',
    created_at: '2024-01-01T00:00:00.000Z',
    notification_types: { name: 'info', label: 'Info' },
  },
  {
    id: 'n2',
    title: 'Alt',
    message: 'Schon gelesen',
    is_read: true,
    priority: 'low',
    created_at: '2024-01-02T00:00:00.000Z',
    notification_types: { name: 'info', label: 'Info' },
  },
];

describe('useNotifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    state.eqCalls = [];
    state.orCalls = [];
    state.rangeCalls = [];
    useAuthMock.mockReturnValue({ user: { id: 'user-1' } });
    state.notificationsResult = { data: notificationsFixture, error: null, count: notificationsFixture.length };
    // Der Zähler kommt aus einer eigenen Zählabfrage und ist bewusst größer als
    // die eine ungelesene Zeile, die in der geladenen Seite steckt.
    state.unreadResult = { data: null, error: null, count: 1 };
    state.updateResult = { data: null, error: null };
    notifyErrorSpy.mockClear();
    notifyCriticalSpy.mockClear();
  });

  it('loads notifications and persists markAllAsRead through Supabase', async () => {
    const { result } = renderHook(() => useNotifications());

    await waitFor(() => {
      expect(result.current.notifications).toHaveLength(2);
    });

    expect(result.current.unreadCount).toBe(1);
    expect(state.eqCalls).toContainEqual(['tenant_id', 'tenant-1']);

    await act(async () => {
      await result.current.markAllAsRead();
    });

    expect(result.current.unreadCount).toBe(0);
    expect(result.current.notifications.every((notification) => notification.is_read)).toBe(true);
    expect(fromMock).toHaveBeenCalledWith('notifications');
    expect(localStorage.getItem('notifications_marked_read')).toBeNull();
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it('zählt Ungelesene serverseitig und blättert mit einer Bereichsabfrage', async () => {
    state.unreadResult = { data: null, error: null, count: 7 };
    state.notificationsResult = { data: notificationsFixture, error: null, count: 120 };

    const { result } = renderHook(() => useNotifications());

    await waitFor(() => expect(result.current.notifications).toHaveLength(2));

    // Die geladene Seite enthält genau eine ungelesene Zeile, der Zähler nicht.
    expect(result.current.notifications.filter((notification) => !notification.is_read)).toHaveLength(1);
    expect(result.current.unreadCount).toBe(7);
    expect(result.current.totalCount).toBe(120);
    expect(result.current.page).toBe(1);
    expect(state.rangeCalls).toContainEqual([0, result.current.pageSize - 1]);
  });

  it('setzt Suchbegriff und Status als Datenbankfilter und springt auf Seite 1', async () => {
    state.notificationsResult = { data: notificationsFixture, error: null, count: 120 };

    const { result } = renderHook(() => useNotifications());

    await waitFor(() => expect(result.current.notifications).toHaveLength(2));

    await act(async () => {
      result.current.setPage(3);
    });

    await waitFor(() => expect(result.current.page).toBe(3));
    expect(state.rangeCalls).toContainEqual([2 * result.current.pageSize, 3 * result.current.pageSize - 1]);

    await act(async () => {
      result.current.setFilters({ status: 'unread', search: 'Frist' });
    });

    await waitFor(() => expect(result.current.page).toBe(1));
    expect(state.eqCalls).toContainEqual(['is_read', false]);
    expect(state.orCalls).toContain('title.ilike.%Frist%,message.ilike.%Frist%');
  });

  it('shows a persistent critical hint with retry when the initial notifications fetch fails', async () => {
    state.notificationsResult = { data: null, error: new Error('select failed') };

    const { result } = renderHook(() => useNotifications());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.notifications).toEqual([]);
    expect(result.current.unreadCount).toBe(0);
    expect(notifyCriticalSpy).toHaveBeenCalledWith(
      'Benachrichtigungen nicht verfügbar',
      expect.objectContaining({
        description: 'Die Meldungsliste konnte nicht geladen werden.',
        id: 'notifications-unavailable',
        category: 'system',
        action: expect.objectContaining({ label: 'Erneut versuchen' }),
      }),
    );
    expect(notifyErrorSpy).not.toHaveBeenCalled();
  });

  it('rolls back optimistic markAllAsRead and shows a destructive toast on Supabase errors', async () => {
    state.updateResult = { error: new Error('update failed') };

    const { result } = renderHook(() => useNotifications());

    await waitFor(() => {
      expect(result.current.unreadCount).toBe(1);
    });

    await act(async () => {
      await result.current.markAllAsRead();
    });

    expect(result.current.unreadCount).toBe(1);
    expect(result.current.notifications.find((notification) => notification.id === 'n1')?.is_read).toBe(false);
    expect(notifyErrorSpy).toHaveBeenCalledWith(
      'Fehler',
      expect.objectContaining({
        description: 'Benachrichtigungen konnten nicht als gelesen markiert werden.',
      }),
    );
  });
});
