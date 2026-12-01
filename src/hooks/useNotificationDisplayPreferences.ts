import { useCallback, useMemo } from 'react';
import { useUserPreference } from '@/hooks/useUserPreference';
import type { SoundName } from '@/utils/notificationSounds';
import type {
  ToastPersistentFromPriority,
  ToastPriority,
} from '@/features/notifications/toastPreferences';
import type { ToastPrivacyMode } from '@/features/notifications/toastPrivacy';

export interface NotificationDisplayPreferences {
  position: 'top-right' | 'top-center' | 'bottom-right';
  size: 'normal' | 'large';
  duration: number;
  persist: boolean;
  soundEnabled: boolean;
  soundName: SoundName;
  soundVolume: number;
  categorySounds: Record<string, SoundName>;
  /** Alle Meldungen als Toast oder nur wichtige (hoch und dringend). */
  toastScope: 'all' | 'important';
  focusMode: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  /** Fachbereiche ohne Toast (nur Zentrale). Dringendes bleibt sichtbar. */
  disabledToastCategories: string[];
  /** Prioritäten ohne Toast; „dringend“ lässt sich nicht abschalten. */
  disabledToastPriorities: ToastPriority[];
  /** Ab dieser Priorität bleibt der Hinweis stehen, bis er geschlossen wird. */
  persistentFromPriority: ToastPersistentFromPriority;
  /** Schutz vertraulicher Inhalte in Toasts (automatisch, immer, aus). */
  privacyMode: ToastPrivacyMode;
  /** Präsentationsmodus: alle Hinweise ohne Inhalte, auch ohne Vollbild. */
  presentationMode: boolean;
}

const DEFAULT_PREFERENCES: NotificationDisplayPreferences = {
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
  disabledToastCategories: [],
  disabledToastPriorities: [],
  persistentFromPriority: 'off',
  privacyMode: 'auto',
  presentationMode: false,
};

export interface NotificationDisplayPreferencesHookResult {
  preferences: NotificationDisplayPreferences;
  setPreferences: (update: Partial<NotificationDisplayPreferences>) => void;
  resetPreferences: () => void;
}

export const useNotificationDisplayPreferences = (): NotificationDisplayPreferencesHookResult => {
  const [raw, setRaw] = useUserPreference<NotificationDisplayPreferences>(
    'notification_display_preferences',
    DEFAULT_PREFERENCES,
  );

  const preferences = useMemo<NotificationDisplayPreferences>(
    () => ({ ...DEFAULT_PREFERENCES, ...raw }),
    [raw],
  );

  const setPreferences = useCallback((update: Partial<NotificationDisplayPreferences>): void => {
    setRaw((prev: NotificationDisplayPreferences): NotificationDisplayPreferences => ({
      ...prev,
      ...update,
    }));
  }, [setRaw]);

  const resetPreferences = useCallback((): void => {
    setRaw(DEFAULT_PREFERENCES);
  }, [setRaw]);

  return { preferences, setPreferences, resetPreferences };
};
