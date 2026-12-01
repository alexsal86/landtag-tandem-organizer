import { useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { debugConsole } from "@/utils/debugConsole";

/**
 * Ausführbare Sofort-Aktion in einem Toast. `run` wirft bei Fehlern; die
 * Rückmeldung bleibt im selben Hinweis, statt einen zweiten Toast zu öffnen.
 */
export interface ToastQuickAction {
  id: string;
  label: string;
  description?: string;
  tone?: "primary" | "neutral";
  successMessage: string;
  run: () => Promise<void>;
}

interface ToastQuickActionsProps {
  actions: ToastQuickAction[];
  /** Nach erfolgreicher Ausführung, z. B. um die Meldung als gelesen zu führen. */
  onSettled?: (action: ToastQuickAction) => void;
}

/**
 * Kompakte Schaltflächenzeile für höchstens zwei Sofort-Aktionen. Während der
 * Ausführung sind alle Schaltflächen gesperrt; danach zeigt dieselbe Zeile die
 * Bestätigung oder einen Fehler mit dem nächsten Schritt.
 */
export const ToastQuickActions = ({ actions, onSettled }: ToastQuickActionsProps) => {
  const [pending, setPending] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Ein Ref sperrt auch zwei Klicks im selben Render, bevor React den
  // pending-Zustand neu zeichnet. So läuft jede Aktion höchstens einmal.
  const runningRef = useRef(false);

  if (actions.length === 0) return null;

  const settle = async (action: ToastQuickAction): Promise<void> => {
    if (runningRef.current || done) return;
    runningRef.current = true;
    setPending(action.id);
    setFailed(false);
    try {
      await action.run();
      setDone(action.id);
      onSettled?.(action);
    } catch (error) {
      debugConsole.error("Schnellaktion fehlgeschlagen:", error);
      setFailed(true);
    } finally {
      runningRef.current = false;
      setPending(null);
    }
  };

  if (done) {
    const action = actions.find((entry) => entry.id === done);
    return (
      <p role="status" className="mt-1.5 flex items-center gap-1.5 text-xs font-medium">
        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {action?.successMessage ?? "Erledigt"}
      </p>
    );
  }

  return (
    <div
      role="group"
      aria-label="Schnellaktionen"
      className="mt-1.5 flex flex-wrap items-center gap-1.5"
      // Klicks in der Aktionszeile gehören nicht dem Toast selbst (Schließen
      // oder Navigation), sondern nur der gewählten Aktion.
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      {actions.map((action) => (
        <Button
          key={action.id}
          type="button"
          size="sm"
          variant={action.tone === "neutral" ? "outline" : "default"}
          className="h-7 px-2.5 text-xs"
          disabled={pending !== null}
          aria-label={action.description ?? action.label}
          onClick={() => void settle(action)}
        >
          {pending === action.id ? (
            <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden />
          ) : null}
          {action.label}
        </Button>
      ))}
      {failed ? (
        <p role="alert" className="w-full text-xs text-destructive">
          Nicht ausgeführt. Bitte im Vorgang erneut versuchen.
        </p>
      ) : null}
    </div>
  );
};
