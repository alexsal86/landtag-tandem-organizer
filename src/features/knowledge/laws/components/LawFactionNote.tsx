import { useState } from "react";
import { Landmark, Loader2, Pencil, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  useLawFactionNote,
  useLawFactionNoteMutations,
} from "../hooks";
import type { LawFactionNote as LawFactionNoteRecord } from "../types";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

function noteDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

/**
 * Offizieller Fraktions-Fachvermerk direkt unter dem Normtext. Die Fraktion
 * wird serverseitig aus dem aktuellen Mandanten und der Büro-Verknüpfung
 * aufgelöst; der Client kann sie nicht wählen. Sichtbar ist der Vermerk für
 * alle aktiven Mitglieder der Fraktion und ihrer aktuell verknüpften Büros.
 */
export function LawFactionNote({
  lawId,
  provisionId,
}: {
  lawId: string;
  provisionId: string;
}) {
  const noteQuery = useLawFactionNote(lawId, provisionId);
  return <ScopedFactionNote key={noteQuery.scopeKey} lawId={lawId} provisionId={provisionId} noteQuery={noteQuery} />;
}

function ScopedFactionNote({ lawId, provisionId, noteQuery }: {
  lawId: string;
  provisionId: string;
  noteQuery: ReturnType<typeof useLawFactionNote>;
}) {
  const { save, remove } = useLawFactionNoteMutations();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftRevision, setDraftRevision] = useState<number | null>(null);
  const [error, setError] = useState("");

  const note: LawFactionNoteRecord | null = noteQuery.data?.note ?? null;
  const canWrite = noteQuery.data?.can_write ?? false;
  const factionName = noteQuery.data?.faction_name || "Fraktion";

  const startEdit = () => {
    setDraft(note?.body ?? "");
    setDraftRevision(note?.revision ?? null);
    setEditing(true);
    setError("");
  };

  const cancelEdit = () => {
    setEditing(false);
    setDraft("");
    setError("");
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) {
      setError("Bitte einen Vermerktext eingeben.");
      return;
    }
    setError("");
    try {
      await save.mutateAsync({
        lawId,
        provisionId,
        body,
        expectedRevision: editing ? draftRevision : null,
      });
      cancelEdit();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Der Fraktions-Fachvermerk konnte nicht gespeichert werden.",
      );
    }
  };

  const deleteNote = async () => {
    if (!window.confirm("Diesen Fraktions-Fachvermerk endgültig entfernen?")) {
      return;
    }
    setError("");
    try {
      await remove.mutateAsync({ lawId, provisionId });
      cancelEdit();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Der Fraktions-Fachvermerk konnte nicht entfernt werden.",
      );
    }
  };

  if (noteQuery.isPending) return null;

  if (noteQuery.isError) {
    return (
      <section className={styles.factionNote} role="alert">
        <div className={styles.factionNoteHeader}>
          <div>
            <p className={styles.factionNoteEyebrow}>Fraktionswissen</p>
            <h3 className={styles.factionNoteTitle}>
              Fraktions-Fachvermerk nicht erreichbar
            </h3>
            <p className={styles.factionNoteMeta}>
              Der Normtext bleibt sichtbar. Der offizielle Fraktionsvermerk
              konnte für diese Ansicht nicht geprüft werden.
            </p>
          </div>
          <Landmark aria-hidden="true" className={styles.factionNoteIcon} />
        </div>
        <div className={styles.factionNoteActions}>
          <Button
            className={workspaceStyles.button}
            variant="outline"
            type="button"
            onClick={() => void noteQuery.refetch()}
          >
            Erneut versuchen
          </Button>
        </div>
      </section>
    );
  }

  if (!noteQuery.data?.faction_id) return null;

  if (!note && !canWrite) return null;

  return (
    <section
      className={styles.factionNote}
      aria-label="Fraktions-Fachvermerk zur ausgewählten Norm"
    >
      <div className={styles.factionNoteHeader}>
        <div>
          <p className={styles.factionNoteEyebrow}>
            Fraktionswissen · {factionName}
          </p>
          <h3 className={styles.factionNoteTitle}>Fraktions-Fachvermerk</h3>
          <p className={styles.factionNoteMeta}>
            Offizieller Hinweis der Fraktion für alle verknüpften Büros.
          </p>
        </div>
        <ShieldCheck aria-hidden="true" className={styles.factionNoteIcon} />
      </div>

      {note ? (
        <>
          <p className={styles.factionNoteBody}>{note.body}</p>
          <p className={styles.factionNoteMeta}>
            Angelegt von {note.author_name} · {noteDate(note.created_at)}
            {note.updated_at !== note.created_at
              ? ` · zuletzt geändert ${noteDate(note.updated_at)}`
              : ""}
          </p>
          {canWrite ? (
            <div className={styles.factionNoteActions}>
              <Button
                className={workspaceStyles.button}
                type="button"
                variant="outline"
                size="sm"
                onClick={startEdit}
              >
                <Pencil aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                Bearbeiten
              </Button>
              <Button
                className={workspaceStyles.button}
                type="button"
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                onClick={() => void deleteNote()}
              >
                <Trash2 aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                Entfernen
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <p className={styles.factionNoteEmpty}>
          Noch kein offizieller Fraktions-Fachvermerk zu dieser Norm.
        </p>
      )}

      {canWrite && (editing || !note) ? (
        <form className={styles.factionNoteForm} onSubmit={submit}>
          <label className={styles.factionNoteLabel} htmlFor="law-faction-note">
            {note ? "Fraktions-Fachvermerk bearbeiten" : "Fraktions-Fachvermerk hinterlegen"}
          </label>
          <Textarea
            id="law-faction-note"
            value={draft}
            maxLength={4000}
            rows={4}
            placeholder="z. B. Achtung: § 8 Abs. 2 wird im kommenden Haushaltsbegleitgesetz geändert; Streitpunkt: Kita-Finanzierung; Fraktionslinie: Ablehnung der Deckelung."
            onChange={(event) => setDraft(event.target.value)}
          />
          {error ? (
            <p className={styles.factionNoteError} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.factionNoteActions}>
            <Button
              className={workspaceStyles.button}
              type="submit"
              disabled={save.isPending}
            >
              {save.isPending ? "Wird gespeichert …" : "Vermerk speichern"}
            </Button>
            {note ? (
              <Button
                className={workspaceStyles.button}
                type="button"
                variant="ghost"
                onClick={cancelEdit}
              >
                Abbrechen
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {noteQuery.isFetching && !noteQuery.isPending ? (
        <Loader2
          aria-label="Fraktions-Fachvermerk wird aktualisiert"
          className="mt-2 h-3.5 w-3.5 animate-spin"
        />
      ) : null}
    </section>
  );
}
