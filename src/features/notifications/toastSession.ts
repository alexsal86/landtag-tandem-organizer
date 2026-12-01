/**
 * Arbeitskontext des Toast-Systems.
 *
 * Ein Hinweis gehört immer zu genau einem Konto und Büro. Beim Abmelden, beim
 * Kontowechsel und beim Mandantenwechsel werden sichtbare und wartende Hinweise
 * des bisherigen Kontexts sofort entfernt. Verspätet eintreffende Meldungen
 * werden über die Kontextgeneration verworfen, statt im neuen Arbeitskontext
 * aufzupoppen.
 */
import { toast } from "sonner";

import { resetPushHandover } from "./pushHandover";
import { takeSensitiveToastIds } from "./toastPrivacy";

export interface ToastContextIdentity {
  userId: string | null;
  tenantId: string | null;
}

export interface ToastContextSnapshot extends ToastContextIdentity {
  /** Steigt bei jedem Kontextwechsel (Abmeldung, Konto, Büro). */
  generation: number;
}

let generation = 0;
let identity: ToastContextIdentity = { userId: null, tenantId: null };

/**
 * Hält den aktuellen Arbeitskontext nach. Der Provider setzt ihn bei jedem
 * Render, damit ein später eintreffendes Ereignis seinen Ursprungskontext
 * zuverlässig erkennt.
 */
export const setToastContextIdentity = (next: ToastContextIdentity): void => {
  identity = { userId: next.userId, tenantId: next.tenantId };
};

export const toastContextSnapshot = (): ToastContextSnapshot => ({ generation, ...identity });

/**
 * Entfernt alle sichtbaren und wartenden Hinweise des bisherigen Kontexts,
 * vergisst gemerkte vertrauliche Kennungen und erhöht die Kontextgeneration.
 * Die Rückgabe ist der neue Stand. Eine Fehler-Zusammenfassung braucht hier
 * keinen eigenen Reset: Sie unterdrückt nur noch sichtbare Meldungen, und die
 * sind danach geschlossen.
 */
export const clearToastContext = (): ToastContextSnapshot => {
  generation += 1;
  // Kennungen vertraulicher Hinweise gehören zum alten Kontext; sie dürfen
  // keinen Hinweis des neuen Kontos treffen.
  takeSensitiveToastIds();
  // Übergaben von Push und Toast gelten nur im Kontext ihrer Meldung.
  resetPushHandover();
  toast.dismiss();
  return toastContextSnapshot();
};

/**
 * Wahr, solange eine beobachtete Meldung noch zum aktuellen Arbeitskontext
 * gehört. Konto, Büro und Generation müssen übereinstimmen; nach einem Wechsel
 * ist jede ältere Beobachtung ungültig und darf weder Liste noch Toast ändern.
 */
export const belongsToCurrentToastContext = (
  observed: ToastContextSnapshot,
  current: ToastContextSnapshot = toastContextSnapshot(),
): boolean =>
  observed.generation === current.generation
  && observed.userId === current.userId
  && observed.tenantId === current.tenantId;
