/**
 * Obergrenzen für die Caches einer Notiz-Sitzung.
 *
 * Die Notizliste ist seitenweise begrenzt, die beiden Caches im Repository waren
 * es nicht: `knownNotes` hielt jede je gesehene Notiz (für „Archivieren
 * rückgängig“), `ownRevisions` jede Kette eigener bestätigter Revisionen. In
 * einer langen Sitzung wuchs beides mit jeder Notiz und jeder Bearbeitung weiter
 * (Audit QN-13/QN-27). Die Grenzen hier sind absichtlich klein: „Rückgängig“
 * betrifft die zuletzt bearbeitete Notiz, und Revisionen werden nur für direkt
 * aufeinanderfolgende eigene Änderungen gebraucht.
 *
 * Die Regeln sind rein und ohne Netzzugriff, damit sie im Test prüfbar sind.
 */

/** Zuletzt gesehene Notizen für Metadaten nach dem Ausblenden aus der Liste. */
export const MAX_KNOWN_NOTES = 200;
/** Notizen mit eigener Revisionskette (Basisstand → bestätigte Revision). */
export const MAX_REVISION_NOTES = 200;
/** Kettenlänge je Notiz; ältere Sprünge sind für den Rebase nicht nötig. */
export const MAX_REVISIONS_PER_NOTE = 20;
/** Registrierte Repository-Instanzen je QueryClient (Benutzer × Arbeitsbereich). */
export const MAX_SCOPE_REPOSITORIES = 8;

/**
 * Legt einen Eintrag als jüngsten ab und entfernt die ältesten, bis die Grenze
 * eingehalten ist. Ein vorhandener Schlüssel wird neu einsortiert (LRU).
 */
export function touchBounded<V>(map: Map<string, V>, key: string, value: V, limit: number): void {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  while (map.size > limit) {
    const oldest = map.keys().next();
    if (oldest.done) break;
    map.delete(oldest.value);
  }
}

/**
 * Merkt sich, dass Basisstand `base` als Revision `next` bestätigt wurde.
 * Ketten werden je Notiz auf die jüngsten `lineageLimit` Sprünge begrenzt und
 * die Zahl der Notizen auf `noteLimit`; ältere Notizen fallen zuerst heraus.
 */
export function recordRevision(
  store: Map<string, Map<number, number>>,
  noteId: string,
  base: number,
  next: number,
  noteLimit = MAX_REVISION_NOTES,
  lineageLimit = MAX_REVISIONS_PER_NOTE,
): void {
  const lineage = store.get(noteId) ?? new Map<number, number>();
  // Neu einsortieren, damit eine erneut bestätigte Basis als jüngste gilt.
  lineage.delete(base);
  lineage.set(base, next);
  while (lineage.size > lineageLimit) {
    const oldest = lineage.keys().next();
    if (oldest.done) break;
    lineage.delete(oldest.value);
  }
  touchBounded(store, noteId, lineage, noteLimit);
}

/**
 * Folgt der Kette eigener bestätigter Revisionen vom übergebenen Basisstand aus.
 * Unbekannte Stände, Zyklen und fehlende Einträge brechen ab und liefern den
 * zuletzt erreichten Stand – nie `undefined`, wenn ein Startwert vorlag.
 */
export function resolveRevision(
  store: Map<string, Map<number, number>>,
  noteId: string,
  start: number | undefined,
): number | undefined {
  const lineage = store.get(noteId);
  if (!lineage || start === undefined) return start;
  const seen = new Set<number>();
  let current = start;
  while (lineage.has(current) && !seen.has(current)) {
    seen.add(current);
    const next = lineage.get(current);
    if (next === undefined) break;
    current = next;
  }
  return current;
}
