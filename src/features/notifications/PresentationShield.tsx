import { useEffect } from "react";
import { ShieldCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useNotificationDisplayPreferences } from "@/hooks/useNotificationDisplayPreferences";
import { isPresentationShieldShortcut } from "./toastPrivacy";

export const PRESENTATION_SHIELD_SHORTCUT_LABEL = "Strg+Alt+P";
export const PRESENTATION_SHIELD_ARIA_SHORTCUT = "Control+Alt+P Meta+Alt+P";

/**
 * Manueller Präsentationsschutz für Bildschirmfreigaben, die der Browser nicht
 * erkennt (etwa geteilter Tab oder Fenster ohne Vollbild).
 *
 * Das Kürzel schaltet ihn auf jeder Seite sofort ein und aus. Solange er aktiv
 * ist, zeigt jede Toast-Karte nur den neutralen Hinweis ohne Titel,
 * Beschreibung, Kategorie oder Handlung; bereits sichtbare Hinweise verschwinden
 * über den Toaster. Der sichtbare Hinweis unten links macht den Schutz
 * erkennbar und mit einem Klick beendbar.
 */
export const PresentationShield = () => {
  const { preferences, setPreferences } = useNotificationDisplayPreferences();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isPresentationShieldShortcut(event)) return;
      event.preventDefault();
      setPreferences({ presentationMode: !preferences.presentationMode });
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preferences.presentationMode, setPreferences]);

  if (!preferences.presentationMode) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-3 left-3 z-[70] flex max-w-[min(24rem,calc(100vw-1.5rem))] items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs shadow-lg"
    >
      <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">
        Präsentationsschutz aktiv – Toasts ohne Inhalte
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-6 shrink-0 px-2 text-xs"
        aria-keyshortcuts={PRESENTATION_SHIELD_ARIA_SHORTCUT}
        onClick={() => setPreferences({ presentationMode: false })}
      >
        Beenden
      </Button>
    </div>
  );
};
