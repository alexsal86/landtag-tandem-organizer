import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { debugConsole } from "@/utils/debugConsole";

/**
 * Vertraulichkeitsmodus für Push-Meldungen außerhalb der angemeldeten Sitzung.
 *
 * Die Einstellung gilt je Person (nicht je Büro): Sie schützt den Sperrbildschirm
 * eines Geräts, unabhängig davon, in welchem Büro gerade gearbeitet wird. Ohne
 * gespeicherte Wahl gilt `generic` – die Datenbank setzt denselben Standard durch
 * (`notification_push_text`), auch wenn hier noch nichts geladen ist.
 */
export type NotificationPrivacyMode = "full" | "generic" | "hidden";

export const DEFAULT_NOTIFICATION_PRIVACY_MODE: NotificationPrivacyMode = "generic";

export interface NotificationPrivacyModeOption {
  value: NotificationPrivacyMode;
  label: string;
  description: string;
}

export const NOTIFICATION_PRIVACY_MODE_OPTIONS: NotificationPrivacyModeOption[] = [
  {
    value: "generic",
    label: "Neutral (Standard)",
    description: "Fester Titel und Hinweis, kein Inhalt – Details erst nach der Anmeldung.",
  },
  {
    value: "hidden",
    label: "Nur Hinweis",
    description: "Nur ein neutraler Titel, ganz ohne Text.",
  },
  {
    value: "full",
    label: "Voller Text",
    description: "Titel und Text wie in der App. Nur auf einem Gerät wählen, das niemand sonst sieht.",
  },
];

export interface NotificationPrivacyModeHookResult {
  mode: NotificationPrivacyMode;
  loading: boolean;
  saving: boolean;
  setMode: (next: NotificationPrivacyMode) => Promise<void>;
}

const toMode = (value: unknown): NotificationPrivacyMode =>
  value === "full" || value === "hidden" || value === "generic"
    ? value
    : DEFAULT_NOTIFICATION_PRIVACY_MODE;

export const useNotificationPrivacyMode = (): NotificationPrivacyModeHookResult => {
  const { user } = useAuth();
  const [mode, setModeState] = useState<NotificationPrivacyMode>(DEFAULT_NOTIFICATION_PRIVACY_MODE);
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);

  useEffect(() => {
    if (!user) {
      setModeState(DEFAULT_NOTIFICATION_PRIVACY_MODE);
      return;
    }

    let cancelled = false;
    setLoading(true);

    void (async (): Promise<void> => {
      const { data, error } = await supabase
        .from("user_notification_privacy")
        .select("mode")
        .eq("user_id", user.id)
        .maybeSingle();

      if (cancelled) return;

      if (error) {
        debugConsole.error("useNotificationPrivacyMode: load error", error);
        setLoading(false);
        return;
      }

      setModeState(toMode(data?.mode));
      setLoading(false);
    })();

    return (): void => {
      cancelled = true;
    };
  }, [user]);

  const setMode = useCallback(
    async (next: NotificationPrivacyMode): Promise<void> => {
      if (!user || saving) return;
      const previous = mode;
      setModeState(next);
      setSaving(true);

      const { data, error } = await supabase.rpc("set_notification_privacy_mode", { _mode: next });

      setSaving(false);

      if (error) {
        debugConsole.error("useNotificationPrivacyMode: save error", error);
        setModeState(previous);
        throw error;
      }

      setModeState(toMode(data));
    },
    [mode, saving, user],
  );

  return { mode, loading, saving, setMode };
};
