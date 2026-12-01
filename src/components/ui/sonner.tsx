import { useEffect } from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, toast } from "sonner"
import { useNotificationDisplayPreferences } from "@/hooks/useNotificationDisplayPreferences"
import { setToastDurationPreferences } from "@/features/notifications/toastDuration"
import { toastSeverityClassName } from "@/features/notifications/toastSeverity"
import { MAX_VISIBLE_TOASTS } from "@/features/notifications/toastGrouping"
import { setToastAppVisible } from "@/features/notifications/toastDelivery"

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()
  const { preferences } = useNotificationDisplayPreferences()

  const isLarge = preferences.size === 'large'

  // Die Dauerberechnung in `notify` liest die persönliche Einstellung hier mit.
  useEffect(() => {
    setToastDurationPreferences({ duration: preferences.duration, persist: preferences.persist })
  }, [preferences.duration, preferences.persist])

  // Ein unsichtbarer Tab soll nicht unterbrechen; dringende Meldungen bleiben
  // ausgenommen (siehe toastDelivery).
  useEffect(() => {
    const syncVisibility = (): void => setToastAppVisible(document.visibilityState === 'visible')
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    return () => document.removeEventListener('visibilitychange', syncVisibility)
  }, [])

  // Höchstens drei Toasts gleichzeitig; weitere warten in der Warteschlange.
  return (
    <Sonner
      theme={(resolvedTheme ?? "system") as ToasterProps["theme"]}
      className="toaster group"
      position={preferences.position}
      closeButton={true}
      visibleToasts={MAX_VISIBLE_TOASTS}
      duration={preferences.persist ? Infinity : preferences.duration}
      toastOptions={{
        classNames: {
          toast: isLarge ? 'toast-large' : '',
          // Bedeutungsebene aus dem Toast-Typ: Akzentkante, Chipfarbe und Symbol.
          success: toastSeverityClassName('success'),
          error: toastSeverityClassName('error'),
          warning: toastSeverityClassName('warning'),
          info: toastSeverityClassName('info'),
        },
      }}
      {...props}
    />
  )
}

export { Toaster, toast }
