import { useEffect, useState } from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, toast } from "sonner"
import { useNotificationDisplayPreferences } from "@/hooks/useNotificationDisplayPreferences"
import { setToastDurationPreferences } from "@/features/notifications/toastDuration"
import { toastSeverityClassName } from "@/features/notifications/toastSeverity"
import { setToastAppVisible } from "@/features/notifications/toastDelivery"
import { useToastLayout } from "@/hooks/useToastLayout"
import { useToastPauseOnFocus } from "@/hooks/useToastPauseOnFocus"
import { toastMotionCssVariables } from "@/features/notifications/toastMotion"
import {
  getToastPrivacyContext,
  setToastPrivacyContext,
  setToastPrivacySettings,
  takeSensitiveToastIds,
} from "@/features/notifications/toastPrivacy"

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useTheme()
  const { preferences } = useNotificationDisplayPreferences()
  const layout = useToastLayout({ position: preferences.position, size: preferences.size })
  useToastPauseOnFocus()
  // Signal für den Kontextwechsel: löst das Entfernen bereits sichtbarer
  // vertraulicher Hinweise aus.
  const [privacySignal, setPrivacySignal] = useState(0)

  const isLarge = preferences.size === 'large'

  // Die Dauerberechnung in `notify` liest die persönliche Einstellung hier mit.
  useEffect(() => {
    setToastDurationPreferences({
      duration: preferences.duration,
      persist: preferences.persist,
      persistentFromPriority: preferences.persistentFromPriority,
    })
  }, [preferences.duration, preferences.persist, preferences.persistentFromPriority])

  // Vertraulichkeit: Präsentationsmodus und Schutzmodus steuern, ob Inhalte
  // durch einen neutralen Hinweis ersetzt werden (siehe toastPrivacy).
  useEffect(() => {
    setToastPrivacySettings({
      mode: preferences.privacyMode,
      presentationMode: preferences.presentationMode,
    })
    setPrivacySignal((value: number) => value + 1)
  }, [preferences.privacyMode, preferences.presentationMode])

  // Bildschirmfreigaben und Präsentationen: Vollbild und fehlender Fensterfokus
  // gelten als exponiert; vertrauliche Inhalte werden dann nicht gezeigt.
  useEffect(() => {
    const syncPrivacy = (): void => {
      setToastPrivacyContext({
        windowFocused: document.hasFocus(),
        fullscreen: Boolean(document.fullscreenElement),
      })
      setPrivacySignal((value: number) => value + 1)
    }
    syncPrivacy()
    window.addEventListener('focus', syncPrivacy)
    window.addEventListener('blur', syncPrivacy)
    document.addEventListener('visibilitychange', syncPrivacy)
    document.addEventListener('fullscreenchange', syncPrivacy)
    return () => {
      window.removeEventListener('focus', syncPrivacy)
      window.removeEventListener('blur', syncPrivacy)
      document.removeEventListener('visibilitychange', syncPrivacy)
      document.removeEventListener('fullscreenchange', syncPrivacy)
    }
  }, [])

  // „Immer“ schützt auch im eigenen Fenster: beim Umschalten verschwinden
  // bereits sichtbare vertrauliche Hinweise mit Inhalt.
  useEffect(() => {
    if (preferences.privacyMode !== 'always') return
    takeSensitiveToastIds().forEach((id: string | number) => toast.dismiss(id))
  }, [preferences.privacyMode])

  // Bereits sichtbare Inhalte dürfen nicht in eine Freigabe hineinragen:
  // vertrauliche Hinweise verschwinden beim Kontextwechsel, im
  // Präsentationsmodus alle Hinweise.
  useEffect(() => {
    if (preferences.presentationMode) {
      takeSensitiveToastIds()
      toast.dismiss()
      return
    }
    const context = getToastPrivacyContext()
    if (context.windowFocused && !context.fullscreen) return
    const sensitiveIds = takeSensitiveToastIds()
    // Vollbild ist eine Präsentation: Alles Sichtbare verschwindet sofort, damit
    // kein bereits gezeigter Inhalt in die Freigabe hineinragt.
    if (context.fullscreen) {
      toast.dismiss()
      return
    }
    sensitiveIds.forEach((id: string | number) => toast.dismiss(id))
  }, [privacySignal, preferences.presentationMode])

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
      /* Kurze, ruhige Übergänge: die Werte kommen aus toastMotion.ts, damit
         Selbsttest und Darstellung dieselben Grenzen nutzen. */
      style={{ ...toastMotionCssVariables(), ...(props.style as React.CSSProperties) }}
    />
  )
}

export { Toaster, toast }
