import { parseLegalProvisionParagraphs } from "./reader";
import type { LegalProvisionVersion } from "./types";

export type LawTextNavigationDirection = "previous" | "next";

export type LawTextKeyboardShortcut =
  | "previous-norm"
  | "next-norm"
  | "toggle-reading";

/**
 * Eine Norm ist nur navigierbar, wenn sie sichtbaren Wortlaut hat. Reine
 * Gliederungsüberschriften ohne Text sind keine Stationen der Normnavigation.
 */
export function hasLawTextProvisionText(
  provision: LegalProvisionVersion,
): boolean {
  return Boolean(
    provision.text_content?.trim() ||
      parseLegalProvisionParagraphs(provision.paragraphs).some(
        (paragraph) => paragraph.text.trim(),
      ),
  );
}

export function lawTextNavigationProvisions(
  provisions: readonly LegalProvisionVersion[],
): LegalProvisionVersion[] {
  return provisions.filter(hasLawTextProvisionText);
}

export interface LawTextProvisionPosition {
  /** 1-basierte Position in der sichtbaren Fassung. */
  index: number;
  count: number;
}

export function lawTextProvisionPosition(
  provisions: readonly LegalProvisionVersion[],
  normKey: string | null | undefined,
): LawTextProvisionPosition | null {
  if (!normKey) return null;
  const navigable = lawTextNavigationProvisions(provisions);
  const index = navigable.findIndex(
    (provision) =>
      provision.canonical_key === normKey || provision.id === normKey,
  );
  return index < 0 ? null : { index: index + 1, count: navigable.length };
}

/**
 * Liefert die vorherige oder nächste Norm mit Wortlaut. Fehlt die aktuelle
 * Norm in der Fassung, gibt es keine Nachbarschaft – es wird nie eine
 * scheinbar benachbarte Norm aus einer anderen Fassung eingesetzt.
 */
export function neighborLawTextProvision(
  provisions: readonly LegalProvisionVersion[],
  normKey: string | null | undefined,
  direction: LawTextNavigationDirection,
): LegalProvisionVersion | null {
  if (!normKey) return null;
  const navigable = lawTextNavigationProvisions(provisions);
  const index = navigable.findIndex(
    (provision) =>
      provision.canonical_key === normKey || provision.id === normKey,
  );
  if (index < 0) return null;
  return navigable[index + (direction === "next" ? 1 : -1)] ?? null;
}

/**
 * Tastaturkürzel des Readers: Alt+←/→ wechselt die Norm, Alt+L beendet oder
 * startet den Lesemodus. In Eingabefeldern und editierbaren Bereichen bleiben
 * die Tasten unangetastet; Browser- und Betriebssystemkürzel werden nicht
 * überschrieben.
 */
export function lawTextKeyboardShortcut(event: {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  target: EventTarget | null;
}): LawTextKeyboardShortcut | null {
  const target = event.target as HTMLElement | null;
  if (
    target?.closest?.(
      "input, textarea, select, [contenteditable='true'], [role='textbox']",
    )
  ) {
    return null;
  }
  if (
    !event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey
  ) {
    return null;
  }
  if (event.key === "ArrowLeft") return "previous-norm";
  if (event.key === "ArrowRight") return "next-norm";
  if (event.key.toLowerCase() === "l") return "toggle-reading";
  return null;
}
