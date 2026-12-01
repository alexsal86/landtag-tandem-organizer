/**
 * Arbeitskontext des Toast-Systems.
 *
 * Ein Hinweis gehört immer zu genau einem Konto und Büro. Beim Abmelden, beim
 * Kontowechsel und beim Mandantenwechsel werden sichtbare und wartende Hinweise
 * des bisherigen Kontexts sofort entfernt. Hinweise, die bereits zum neuen
 * Kontext gehören (etwa eine Begrüßung oder der erste Ladehinweis), bleiben
 * stehen. Verspätet eintreffende Meldungen werden über die Kontextgeneration
 * verworfen, statt im neuen Arbeitskontext aufzupoppen.
 */
import { toast } from "sonner";

import { resetPushHandover } from "./pushHandover";
import { forgetSensitiveToastId, rememberSensitiveToastId, takeSensitiveToastIds } from "./toastPrivacy";

export interface ToastContextIdentity {
  userId: string | null;
  tenantId: string | null;
}

export interface ToastContextSnapshot extends ToastContextIdentity {
  /** Steigt bei jedem Kontextwechsel (Abmeldung, Konto, Büro). */
  generation: number;
}

export interface ToastContextEntry {
  id: string | number;
  owner: ToastContextIdentity;
}

let generation = 0;
let identity: ToastContextIdentity = { userId: null, tenantId: null };

/**
 * Kennung des Arbeitskontexts. Konto und Büro müssen beide übereinstimmen;
 * derselbe Büro-Name in einem anderen Konto ist ein anderer Kontext.
 */
const toastContextKey = ({ userId, tenantId }: ToastContextIdentity): string =>
  `${userId ?? ""}\u0000${tenantId ?? ""}`;

/**
 * Hinweise des bisherigen Kontexts. Alles, was bereits zum Zielkontext gehört,
 * bleibt erhalten – ein Wechsel darf keine gültige neue Meldung verschlucken.
 */
export const toastsToDismiss = (
  entries: Iterable<ToastContextEntry>,
  next: ToastContextIdentity,
): Array<string | number> => {
  const keep = toastContextKey(next);
  const dismiss: Array<string | number> = [];
  for (const entry of entries) {
    if (toastContextKey(entry.owner) !== keep) {
      dismiss.push(entry.id);
    }
  }
  return dismiss;
};

/** Sichtbare und wartende Hinweise mit ihrem Ursprungskontext. */
const toastOwners = new Map<string | number, ToastContextIdentity>();

/**
 * Merkt, zu welchem Arbeitskontext ein Hinweis gehört. Wird von `notify` nach
 * dem Anlegen (und beim Aktualisieren derselben Kennung) aufgerufen, damit ein
 * späterer Wechsel genau die alten Hinweise schließen kann.
 */
export const trackToastContext = (id: string | number, owner: ToastContextIdentity = identity): void => {
  toastOwners.set(id, { userId: owner.userId, tenantId: owner.tenantId });
  if (toastOwners.size > 64) {
    // Bereits automatisch ausgeblendete Hinweise nicht unbegrenzt mitschleppen.
    const live = new Set(toast.getToasts().map((entry) => entry.id));
    for (const trackedId of [...toastOwners.keys()]) {
      if (!live.has(trackedId)) toastOwners.delete(trackedId);
    }
  }
};

/**
 * Schließt einen Hinweis und vergisst seinen Kontext. Ohne Kennung werden alle
 * Hinweise geschlossen (Präsentationsmodus, ausdrückliches „alle schließen“).
 */
export const dismissToast = (id?: string | number): void => {
  if (id === undefined) {
    toastOwners.clear();
    toast.dismiss();
    return;
  }
  toastOwners.delete(id);
  forgetSensitiveToastId(id);
  toast.dismiss(id);
};

/**
 * Hält den aktuellen Arbeitskontext nach. Der Provider setzt ihn bei jedem
 * Render, damit ein später eintreffendes Ereignis seinen Ursprungskontext
 * zuverlässig erkennt. Der Wechsel selbst erhöht die Generation sofort – auch
 * für Hinweise, die noch im selben Render zwischen Wechsel und Aufräumen
 * entstehen und deshalb bereits zum neuen Kontext gehören.
 */
export const setToastContextIdentity = (next: ToastContextIdentity): void => {
  if (identity.userId === next.userId && identity.tenantId === next.tenantId) return;
  identity = { userId: next.userId, tenantId: next.tenantId };
  generation += 1;
};

export const toastContextSnapshot = (): ToastContextSnapshot => ({ generation, ...identity });

/**
 * Entfernt die sichtbaren und wartenden Hinweise des bisherigen Kontexts,
 * vergisst deren vertrauliche Kennungen und erhöht – falls der Zielkontext
 * noch nicht gesetzt ist – die Kontextgeneration. Die Rückgabe ist der neue
 * Stand. Eine Fehler-Zusammenfassung braucht hier keinen eigenen Reset: Sie
 * unterdrückt nur noch sichtbare Meldungen, und die sind danach geschlossen.
 */
export const clearToastContext = (
  next: ToastContextIdentity = { userId: null, tenantId: null },
): ToastContextSnapshot => {
  // Kennungen vertraulicher Hinweise sammeln, aber erst nach der Auswahl
  // freigeben: Zwischen Identitätswechsel und Aufräum-Effekt können bereits
  // Hinweise des neuen Kontexts entstanden sein, die ihren Schutz behalten
  // müssen. Ihre Kennungen werden unten wieder eingetragen.
  const sensitiveIds = takeSensitiveToastIds();
  // Übergaben von Push und Toast gelten nur im Kontext ihrer Meldung.
  resetPushHandover();
  const entries: ToastContextEntry[] = [...toastOwners].map(([id, owner]) => ({ id, owner }));
  const dismissIds = new Set(toastsToDismiss(entries, next));
  dismissIds.forEach((id) => dismissToast(id));
  // Nur Hinweise, die den Wechsel überleben (also bereits zum neuen Kontext
  // gehören), behalten ihre Vertraulichkeitsmarkierung. Nicht mehr geführte
  // Kennungen verfallen wie bisher.
  entries.forEach((entry) => {
    if (!dismissIds.has(entry.id) && sensitiveIds.includes(entry.id)) {
      rememberSensitiveToastId(entry.id);
    }
  });
  // Beim Abmelden ist der Zielkontext noch nicht gesetzt; dann gehört der
  // Wechsel selbst hierher. Ist er bereits gesetzt (Render vor dem Effekt),
  // wurde die Generation dort schon genau einmal erhöht.
  if (identity.userId !== next.userId || identity.tenantId !== next.tenantId) {
    identity = { userId: next.userId, tenantId: next.tenantId };
    generation += 1;
  }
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
