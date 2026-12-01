import { useState, type MouseEvent } from "react";
import { Star } from "lucide-react";

import { InlineActionFeedback, useInlineActionFeedback } from "@/components/ui/inline-action-feedback";
import { cn } from "@/lib/utils";
import type { Contact } from "@/types/contact";

interface ContactFavoriteStarProps {
  contact: Pick<Contact, "id" | "is_favorite">;
  onToggle: (id: string, isFavorite: boolean) => Promise<boolean>;
  className?: string;
  buttonClassName?: string;
  iconClassName?: string;
  feedbackClassName?: string;
}

/**
 * Stern mit lokaler Bestätigung: Erfolg erscheint direkt an der Aktion, nicht
 * als globaler Toast. Fehler meldet weiterhin der aufrufende Schreibpfad.
 */
export function ContactFavoriteStar({
  contact,
  onToggle,
  className,
  buttonClassName,
  iconClassName = "h-3.5 w-3.5",
  feedbackClassName,
}: ContactFavoriteStarProps) {
  const [updating, setUpdating] = useState(false);
  const { message, show } = useInlineActionFeedback();

  const handleToggle = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (updating) return;

    const nextFavorite = !contact.is_favorite;
    setUpdating(true);
    try {
      const saved = await onToggle(contact.id, nextFavorite);
      if (saved) show(nextFavorite ? "Als Favorit markiert" : "Favorit entfernt");
    } catch {
      // Der Schreibpfad meldet den Fehler bereits als Toast.
    } finally {
      setUpdating(false);
    }
  };

  return (
    <span className={cn("relative inline-flex items-center gap-1.5", className)}>
      <button
        type="button"
        onClick={handleToggle}
        disabled={updating}
        aria-label={contact.is_favorite ? "Favorit entfernen" : "Als Favorit markieren"}
        aria-pressed={Boolean(contact.is_favorite)}
        title={contact.is_favorite ? "Favorit entfernen" : "Als Favorit markieren"}
        className={cn(
          "inline-flex h-6 w-6 items-center justify-center rounded-md p-0.5 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-60",
          buttonClassName,
        )}
      >
        <Star
          className={cn(
            iconClassName,
            "transition-colors",
            contact.is_favorite
              ? "fill-current text-palette-yellow"
              : "text-muted-foreground hover:text-palette-yellow",
          )}
        />
      </button>
      <InlineActionFeedback
        message={message}
        className={cn("whitespace-nowrap", feedbackClassName)}
      />
    </span>
  );
}
