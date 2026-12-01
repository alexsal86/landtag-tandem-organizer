/**
 * Vertraulichkeit von Push-Meldungen beim geschlossenen oder abgemeldeten
 * Client.
 *
 * Der Service Worker kann ohne geöffnete App keinen Tab fragen. Deshalb muss
 * der Text bereits vor dem Versand dem gespeicherten Modus der Person
 * entsprechen – auch auf dem direkten Trigger-Weg, der die Outbox umgeht.
 * Die Regeln spiegeln `public.notification_push_text` exakt, damit In-App,
 * Outbox und Direktversand dieselben Grenzen verwenden.
 */

export type PushPrivacyMode = "full" | "generic" | "hidden";

export const DEFAULT_PUSH_PRIVACY_MODE: PushPrivacyMode = "generic";

export const NEUTRAL_PUSH_TITLE = "Neue Benachrichtigung";
export const NEUTRAL_PUSH_MESSAGE = "Details in der App – bitte nach der Anmeldung öffnen.";

export const resolvePushPrivacyMode = (value: unknown): PushPrivacyMode =>
  value === "full" || value === "hidden" || value === "generic"
    ? value
    : DEFAULT_PUSH_PRIVACY_MODE;

export interface PushText {
  title: string;
  message: string;
}

/**
 * Nur `full` gibt den fachlichen Text frei. `hidden` liefert ausschließlich den
 * neutralen Titel, alles andere den neutralen Hinweis. Unbekannte oder
 * fehlende Modi werden bewusst wie der Standard `generic` behandelt.
 */
export const applyPushPrivacy = (
  mode: unknown,
  title: string,
  message: string,
): PushText => {
  const resolved = resolvePushPrivacyMode(mode);
  if (resolved === "full") return { title, message };
  return {
    title: NEUTRAL_PUSH_TITLE,
    message: resolved === "hidden" ? "" : NEUTRAL_PUSH_MESSAGE,
  };
};
