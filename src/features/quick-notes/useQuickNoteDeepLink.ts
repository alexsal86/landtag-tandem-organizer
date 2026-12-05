import { useEffect, useRef } from "react";
import type { QuickNote } from "./types";

export type QuickNoteDeepLinkOptions = {
  /** Ziel aus `?highlight=`; `null`, wenn kein Deep-Link offen ist. */
  highlightId: string | null;
  /** Aktuell geladene Notizen (die Seiten im Cache). */
  notes: QuickNote[];
  /** Lädt eine einzelne Notiz; `null` heißt: nicht sichtbar (Recht, Mandant, Papierkorb). */
  loadNote: (noteId: string) => Promise<QuickNote | null>;
  /** Kein Ziel vorhanden: der Parameter darf nicht endlos stehen bleiben. */
  onMissing: () => void;
};

/**
 * Löst einen Notiz-Deep-Link (`?highlight=<id>`) auch für Notizen außerhalb der
 * geladenen Seiten auf (Audit QN-10): fehlt die Notiz im Cache, wird sie gezielt
 * über ihre ID nachgeladen. Erst wenn die Antwort vorliegt und die Notiz nicht
 * sichtbar ist, wird der Parameter entfernt – eine langsame Verbindung läuft
 * damit nicht in einen Abbruch, und fehlende Berechtigungen warten nicht ewig.
 */
export function useQuickNoteDeepLink({ highlightId, notes, loadNote, onMissing }: QuickNoteDeepLinkOptions): void {
  const requested = useRef<Set<string>>(new Set());
  // Die Aufrufer bauen ihre Funktionen pro Render neu; der Effekt soll aber nur
  // auf Ziel und Notizstand reagieren.
  const loadRef = useRef(loadNote);
  loadRef.current = loadNote;
  const missingRef = useRef(onMissing);
  missingRef.current = onMissing;

  useEffect(() => {
    if (!highlightId) return;
    if (notes.some(note => note.id === highlightId)) return;
    if (requested.current.has(highlightId)) return;
    requested.current.add(highlightId);
    let cancelled = false;
    void loadRef.current(highlightId).then(
      note => { if (!cancelled && !note) missingRef.current(); },
      () => { if (!cancelled) missingRef.current(); },
    );
    return () => { cancelled = true; };
  }, [highlightId, notes]);
}
