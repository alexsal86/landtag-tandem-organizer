import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import {
  NOTIFICATION_CATEGORY_META,
  toastCategoryClassName,
} from "@/features/notifications/notificationCategories"
import {
  TOAST_SEVERITY_META,
  severityForVariant,
  toastSeverityClassName,
} from "@/features/notifications/toastSeverity"
import {
  PERSISTENT_TOAST_MS,
  resolveToastDuration,
} from "@/features/notifications/toastDuration"
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast"

export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, category, severity, persistent, variant, ...props }) {
        const categoryMeta = category ? NOTIFICATION_CATEGORY_META[category] : null
        // Ohne eigene Stufe gilt die Fehlervariante als Fehler, alles andere bleibt neutral.
        const effectiveSeverity = severity ?? severityForVariant(variant)
        const severityMeta = effectiveSeverity ? TOAST_SEVERITY_META[effectiveSeverity] : null
        const severityClass = effectiveSeverity ? toastSeverityClassName(effectiveSeverity) : undefined
        const duration = resolveToastDuration({
          severity: effectiveSeverity,
          message: title,
          description,
          hasAction: Boolean(action),
          persistent,
        })

        return (
          <Toast
            key={id}
            variant={variant}
            duration={duration === Infinity ? PERSISTENT_TOAST_MS : duration}
            className={cn(effectiveSeverity && "toast-accent-bar", severityClass)}
            {...props}
          >
            {severityMeta ? (
              <span className={cn("toast-severity-chip", severityClass)} aria-hidden>
                <severityMeta.icon className="h-3.5 w-3.5" />
              </span>
            ) : null}
            <div className="grid gap-0.5">
              {severityMeta ? <span className="sr-only">{severityMeta.label}</span> : null}
              {categoryMeta && category ? (
                <span className={`toast-category-label ${toastCategoryClassName(category)}`}>
                  <categoryMeta.icon className="toast-category-glyph" aria-hidden />
                  {categoryMeta.toastLabel}
                </span>
              ) : null}
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
