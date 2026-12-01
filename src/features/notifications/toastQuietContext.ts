/**
 * Ruhiger Kontext für normale Erfolgs-Toasts.
 *
 * Solange mindestens ein Editor oder Dialog ungespeicherte Änderungen hält,
 * werden neue Erfolgs-Toasts nicht gezeigt. Fehler, Konflikte, Warnungen und
 * dringende Meldungen laufen weiterhin direkt durch. Explizite Fortschritte
 * und Rückgängig-Hinweise dürfen den Kontext mit `allowWhileEditing` umgehen.
 *
 * Die Besitzer werden als Menge geführt: Schließt ein Editor, während ein
 * zweiter noch ungespeicherte Änderungen hat, bleibt der Kontext ruhig.
 */
const successToastHolders = new Set<string>();

export function holdSuccessToasts(ownerId: string): void {
  successToastHolders.add(ownerId);
}

export function releaseSuccessToasts(ownerId: string): void {
  successToastHolders.delete(ownerId);
}

export function areSuccessToastsHeld(): boolean {
  return successToastHolders.size > 0;
}

/** Nur für Tests und einen vollständigen Reset nach einem abgebrochenen Lauf. */
export function resetSuccessToastHold(): void {
  successToastHolders.clear();
}
