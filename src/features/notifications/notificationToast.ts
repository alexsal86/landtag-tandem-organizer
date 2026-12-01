import type { Action } from "sonner";

import type { NotificationCategory } from "./notificationCategories";
import { notificationToastLinks } from "./toastActions";
import { summarizeToastGroup, type ToastGroup } from "./toastGrouping";

/**
 * Was ein Toast zu einer eingehenden Meldung anzeigt und wohin er führt.
 *
 * Der Plan enthält bewusst keine Abschluss-Handler (`onDismiss`,
 * `onAutoClose`): Ein Toast ist nur ein Hinweis. Ob er von selbst verschwindet
 * oder geschlossen wird, ändert weder den Lesestatus noch den Erledigungsstand
 * der Meldung – dafür entscheidet allein die Person in der Zentrale. Damit die
 * Meldung nach dem Verschwinden auffindbar bleibt, führt die zweite Handlung
 * immer auf ihren Eintrag in der Benachrichtigungszentrale.
 */
export interface NotificationToastPlan {
  /** Fest je Gruppe: eine weitere Meldung aktualisiert den bestehenden Toast. */
  id: string;
  title: string;
  description: string;
  category: NotificationCategory;
  urgent: boolean;
  action: Action;
  /** Weg in die Zentrale; fehlt, wenn die primäre Handlung schon dorthin führt. */
  cancel?: Action;
  /** Ziel in der Zentrale, z. B. `/notifications?notification=<id>`. */
  inboxPath: string;
}

export const planNotificationToast = (group: ToastGroup): NotificationToastPlan => {
  const summary = summarizeToastGroup(group);
  const links = notificationToastLinks(group.latest);

  return {
    id: group.key,
    title: summary.title,
    description: summary.description,
    category: group.category,
    urgent: group.urgent,
    action: links.action,
    cancel: links.cancel,
    inboxPath: links.inboxPath,
  };
};
