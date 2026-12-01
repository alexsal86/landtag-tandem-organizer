/**
 * Vertraulichkeit parlamentarischer Arbeitsinhalte im Toast-System.
 *
 * Meldungen tragen oft Titel und Auszüge aus Vorgängen, Entscheidungen oder
 * Personalthemen. Bei Bildschirmfreigaben, Präsentationen oder einem nicht
 * fokussierten Fenster werden diese Inhalte durch einen neutralen Hinweis
 * ersetzt; die Meldung selbst bleibt vollständig in der Zentrale.
 *
 * Die Regeln sind rein und werden von `notify` sowie vom Selbsttest genutzt.
 */

export type ToastPrivacyMode = "auto" | "always" | "off";

export interface ToastPrivacyContext {
  /** Fenster hat den Fokus (Tastatur-/Mausaktivität der Person). */
  windowFocused: boolean;
  /** Vollbild — typisch für Präsentationen und geteilte Bildschirme. */
  fullscreen: boolean;
}

export interface ToastPrivacySettings {
  mode: ToastPrivacyMode;
  /** Manueller Präsentationsmodus für Freigaben ohne Vollbild. */
  presentationMode: boolean;
}

export const DEFAULT_TOAST_PRIVACY_SETTINGS: ToastPrivacySettings = {
  mode: "auto",
  presentationMode: false,
};

/** Inhalt eines geschützten Hinweises — ohne jeden Fachinhalt. */
export const REDACTED_TOAST_MESSAGE = "Vertrauliche Meldung";

let activeSettings: ToastPrivacySettings = DEFAULT_TOAST_PRIVACY_SETTINGS;
let activeContext: ToastPrivacyContext = { windowFocused: true, fullscreen: false };

/**
 * Kennungen bereits gezeigter vertraulicher Hinweise. Wechselt der Kontext in
 * eine Freigabe oder Präsentation, werden sie sofort entfernt, damit kein
 * einmal sichtbarer Inhalt stehen bleibt.
 */
const sensitiveToastIds = new Set<string | number>();
const MAX_REMEMBERED_SENSITIVE_TOASTS = 100;

/**
 * Bleibt eine Kennung vertraulich? Nachträgliche Aktualisierungen derselben
 * Meldung (Fortschritt, Abschluss, Fehler) dürfen den Schutz nicht aufheben,
 * nur weil der Aufrufer das Merkmal nicht erneut mitschickt.
 */
export const isSensitiveToastId = (id: string | number): boolean => sensitiveToastIds.has(id);

/** Gibt die Kennung nach dem Schließen frei. */
export const forgetSensitiveToastId = (id: string | number): void => {
  sensitiveToastIds.delete(id);
};

export const rememberSensitiveToastId = (id: string | number): void => {
  if (sensitiveToastIds.size >= MAX_REMEMBERED_SENSITIVE_TOASTS) {
    const oldest = sensitiveToastIds.values().next().value;
    if (oldest !== undefined) sensitiveToastIds.delete(oldest);
  }
  sensitiveToastIds.add(id);
};

/** Entnimmt alle gemerkten Kennungen; der Aufrufer schließt die Hinweise. */
export const takeSensitiveToastIds = (): Array<string | number> => {
  const ids = [...sensitiveToastIds];
  sensitiveToastIds.clear();
  return ids;
};

export const getToastPrivacySettings = (): ToastPrivacySettings => activeSettings;
export const getToastPrivacyContext = (): ToastPrivacyContext => activeContext;

export const setToastPrivacySettings = (next: Partial<ToastPrivacySettings>): void => {
  activeSettings = { ...activeSettings, ...next };
};

export const setToastPrivacyContext = (next: Partial<ToastPrivacyContext>): void => {
  activeContext = { ...activeContext, ...next };
};

export interface ToastRedactionInput {
  /** Inhalt der Meldung ist vertraulich (z. B. eingehende Glocken-Meldung). */
  sensitive?: boolean;
  settings?: Partial<ToastPrivacySettings>;
  context?: ToastPrivacyContext;
}

/**
 * Im Präsentationsmodus wird jeder Hinweis inhaltslos. Sonst gilt:
 * Ohne Fensterfokus oder im Vollbild sind alle Hinweise inhaltslos, weil
 * jede Karte Fachinhalte enthalten kann. „Immer“ schützt zusätzlich
 * vertrauliche Meldungen auch im eigenen Fenster; „aus“ hebt den automatischen
 * Schutz auf (der Präsentationsmodus bleibt).
 */
export const shouldRedactToast = ({
  sensitive = false,
  settings = activeSettings,
  context = activeContext,
}: ToastRedactionInput = {}): boolean => {
  const mode = settings.mode ?? "auto";
  if (settings.presentationMode) return true;
  if (mode === "off") return false;
  if (!context.windowFocused || context.fullscreen) return true;
  return mode === "always" && sensitive;
};

/** Neutrale Beschreibung ersetzt jeden Auszug; bewusst ohne Details. */
export const REDACTED_TOAST_DESCRIPTION = "Details stehen in der Benachrichtigungszentrale.";

export interface ToastShortcutLike {
  key?: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
}

/**
 * Tastenkürzel für den manuellen Präsentationsschutz: Strg/Cmd + Alt + P.
 * Es funktioniert auf jeder Seite und in Eingabefeldern, weil eine
 * Bildschirmfreigabe keine Zeit für Navigation lässt.
 */
export const isPresentationShieldShortcut = (event: ToastShortcutLike): boolean =>
  !event.defaultPrevented &&
  event.repeat !== true &&
  event.isComposing !== true &&
  !event.shiftKey &&
  (event.metaKey === true || event.ctrlKey === true) &&
  event.altKey === true &&
  (event.code === "KeyP" || (event.key ?? "").toLowerCase() === "p");
