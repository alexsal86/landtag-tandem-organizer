import { useEffect } from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, toast } from "sonner"
import { useNotificationDisplayPreferences } from "@/hooks/useNotificationDisplayPreferences"
import { setToastDurationPreferences } from "@/features/notifications/toastDuration"
import { toastSeverityClassName } from "@/features/notifications/toastSeverity"
import { setToastAppVisible } from "@/features/notifications/toastDelivery"
import { useToastLayout } from "@/hooks/useToastLayout"
import { useToastPauseOnFocus } from "@/hooks/useToastPauseOnFocus"

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()
  const { preferences } = useNotificationDisplayPreferences()
  const layout = useToastLayout({ position: preferences.position, size: preferences.size })
  useToastPauseOnFocus()

  const isLarge = preferences.size === 'large'

  // Die Dauerberechnung in `notify` liest die persönliche Einstellung hier mit.
  useEffect(() => {
    setToastDurationPreferences({
      duration: preferences.duration,
      persist: preferences.persist,
      persistentFromPriority: preferences.persistentFromPriority,
    })
  }, [preferences.duration, preferences.persist, preferences.persistentFromPriority])

  // Ein unsichtbarer Tab soll nicht unterbrechen; dringende Meldungen bleiben
  // ausgenommen (siehe toastDelivery).
  useEffect(() => {
    const syncVisibility = (): void => setToastAppVisible(document.visibilityState === 'visible')
    syncVisibility()
    document.addEventListener('visibilitychange', syncVisibility)
    return () => document.removeEventListener('visibilitychange', syncVisibility)
  }, [])

  // Höchstens drei Toasts gleichzeitig (auf dem Telefon zwei); weitere warten in
  // der Warteschlange. Breite, Abstand und Position folgen der Bildschirmfläche.
  return (
    <Sonner
      theme={(resolvedTheme ?? "system") as ToasterProps["theme"]}
      className="toaster group"
      containerAriaLabel="Benachrichtigungen"
      position={layout.position}
      closeButton={true}
      visibleToasts={layout.visibleToasts}
      offset={layout.offset}
      mobileOffset={layout.offset}
      gap={layout.gap}
      duration={preferences.persist ? Infinity : preferences.duration}
      toastOptions={{
        // Die Breite kommt aus der Bildschirmfläche, nicht aus einer festen Zahl.
        style: { width: layout.width, maxWidth: "calc(100vw - 1.5rem)" },
        closeButtonAriaLabel: "Benachrichtigung schließen",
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
