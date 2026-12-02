import type { ResponseOption } from '@/lib/decisionTemplates';

export interface EmailVoteIntent {
  /** Option, die der Link aus der E-Mail lediglich vorauswählt. */
  preselectedOption: ResponseOption | null;
  /** Die Antwort ist immer erst nach einer bewussten Bestätigung gültig. */
  requiresConfirmation: true;
  /** Das Öffnen des Links löst nie ein Votum aus. */
  autoSubmit: false;
}

/**
 * Übersetzt den `response`-Parameter eines E-Mail-Links in eine Vorauswahl.
 * Unbekannte oder manipulierte Schlüssel werden ignoriert, statt zu raten.
 */
export function resolveEmailVoteIntent(
  initialKey: string | null | undefined,
  options: ResponseOption[],
): EmailVoteIntent {
  const preselectedOption = initialKey
    ? options.find((option) => option.key === initialKey) ?? null
    : null;

  return { preselectedOption, requiresConfirmation: true, autoSubmit: false };
}
