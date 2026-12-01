import type { ReactNode } from "react";

import {
  NOTIFICATION_CATEGORY_META,
  toastCategoryClassName,
  type NotificationCategory,
} from "./notificationCategories";

interface ToastCategoryHeadingProps {
  category: NotificationCategory;
  children: ReactNode;
}

/**
 * Toast-Titel mit vorangestellter Fachbereichszeile. Das Symbol der
 * Bedeutungsebene (Erfolg, Warnung, Fehler …) sitzt im Chip links; hier steht
 * der Fachbereich als kleine Kontextzeile mit eigenem Zeichen.
 */
export function ToastCategoryHeading({ category, children }: ToastCategoryHeadingProps) {
  const meta = NOTIFICATION_CATEGORY_META[category];

  return (
    <span className="toast-heading">
      <span className={`toast-category-label ${toastCategoryClassName(category)}`}>
        <meta.icon className="toast-category-glyph" aria-hidden />
        {meta.toastLabel}
      </span>
      <span className="toast-heading-text">{children}</span>
    </span>
  );
}
