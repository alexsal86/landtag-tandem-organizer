import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface InlineActionFeedbackProps {
  message?: string | null;
  className?: string;
}

/**
 * Confirms a micro-action next to the control that triggered it.
 * The live region is always mounted so screen readers announce the change.
 */
export function InlineActionFeedback({ message, className }: InlineActionFeedbackProps) {
  return (
    <span
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cn("inline-flex min-h-4 items-center text-xs text-muted-foreground", className)}
    >
      {message ?? ""}
    </span>
  );
}

export function useInlineActionFeedback(durationMs = 2200) {
  const [message, setMessage] = useState<string | null>(null);
  const timeoutRef = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setMessage(null);
  }, []);

  const show = useCallback((next: string) => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    setMessage(next);
    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      setMessage(null);
    }, durationMs);
  }, [durationMs]);

  useEffect(() => () => {
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
  }, []);

  return { message, show, clear };
}
