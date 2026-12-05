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

export interface LawTextKeyboardShortcutOptions {
  /** Bei offenem Dialog oder Fassungsvergleich sind alle Reader-Kürzel inaktiv. */
  blocked?: boolean;
}

/**
 * Tastaturkürzel des Readers: J/K wechselt die Norm, Alt+L beendet oder
 * startet den Lesemodus. In Eingabefeldern und editierbaren Bereichen bleiben
 * die Tasten unangetastet; Browser- und Betriebssystemkürzel wie Alt+←/→ werden
 * nicht überschrieben. Bei offenem Dialog oder Fassungsvergleich ist kein
 * Kürzel aktiv.
 */
export function lawTextKeyboardShortcut(
  event: {
    key: string;
    altKey: boolean;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    target: EventTarget | null;
  },
  options: LawTextKeyboardShortcutOptions = {},
): LawTextKeyboardShortcut | null {
  if (options.blocked) return null;
  const target = event.target as HTMLElement | null;
  if (
    target?.closest?.(
      "input, textarea, select, [contenteditable='true'], [role='textbox']",
    )
  ) {
    return null;
  }
  if (event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const key = event.key.toLowerCase();
  if (!event.altKey) {
    if (key === "k") return "previous-norm";
    if (key === "j") return "next-norm";
    return null;
  }
  if (key === "l") return "toggle-reading";
  return null;
}
