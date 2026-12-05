import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, ClipboardCheck, ListTodo, Loader2, NotebookPen, Quote, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawPersonalAnnotations.module.css";
import {
  lawAnnotationParagraphAnchor,
  lawAnnotationVersionLabel,
  lawHighlightIsCarriable,
  lawParagraphLabel,
  lawPrivateNoteIsCarriable,
  lawVersionBadgeLabel,
  plainLawNoteBody,
  sortLawProvisionTasks,
} from "../annotations";
import {
  useLawPrivateNoteMutations,
  useLawPrivateNotes,
  useLawProvisionTasks,
  useLawTextHighlightMutations,
  useLawTextHighlights,
} from "../hooks";

function noteDate(value: string | null | undefined): string {
  if (!value) return "";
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
 * Persönliche Ebene unter dem Normtext: eigene Textmarker, private Notizen und
 * bestehende Aufgaben zur Norm. Die Markierungen tragen immer ihre Fassung;
 * eine Übernahme auf die geöffnete Fassung geschieht nur auf ausdrücklichen
 * Klick und nur, wenn der markierte Text dort noch steht (Serverprüfung).
 */
export function LawPersonalAnnotations({
  lawId,
  provisionId,
  versionId,
  versionLabel,
}: {
  lawId: string;
  provisionId: string;
  versionId: string;
  versionLabel: string | null;
}) {
  const highlights = useLawTextHighlights(lawId, provisionId, versionId);
  const notes = useLawPrivateNotes(lawId, provisionId, versionId);
  const tasks = useLawProvisionTasks(lawId, provisionId);
  const highlightMutations = useLawTextHighlightMutations();
  const noteMutations = useLawPrivateNoteMutations();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, action: () => Promise<unknown>) => {
    setError("");
    setBusy(key);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Aktion konnte nicht ausgeführt werden.",
      );
      return false;
    } finally {
      setBusy(null);
    }
  };

  const saveNote = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) {
      setError("Bitte einen Notiztext eingeben.");
      return;
    }
    const saved = await run("note", () =>
      noteMutations.save.mutateAsync({
        lawId,
        provisionId,
        body,
        versionId,
        paragraphLabel: null,
      }),
    );
    if (saved) setDraft("");
  };

  const highlightItems = highlights.data ?? [];
  const noteItems = notes.data ?? [];
  const taskItems = sortLawProvisionTasks(tasks.data ?? []);

  return (
    <section className={styles.panel} aria-label="Persönliche Notizen und Markierungen">
      <div className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Nur für Sie sichtbar</p>
          <h3 className={styles.title}>Eigene Markierungen und Notizen</h3>
          <p className={styles.hint}>
            Markierungen und private Notizen gelten für Ihre Person im aktiven
            Büro. Sie sind an die Fassung gebunden, in der sie entstanden sind.
          </p>
        </div>
        <NotebookPen aria-hidden="true" className="h-5 w-5" />
      </div>

      <div className={styles.section}>
        <h4 className={styles.sectionTitle}>
          <Quote aria-hidden="true" className="h-4 w-4" />
          Eigene Markierungen ({highlightItems.length})
        </h4>
        {highlights.isPending ? (
          <p className={styles.empty} role="status">
            <Loader2 aria-hidden="true" className="mr-1 inline h-3 w-3 animate-spin" />
            Markierungen werden geladen …
          </p>
        ) : highlightItems.length === 0 ? (
          <p className={styles.empty}>
            Noch keine eigene Markierung zu dieser Norm. Markieren Sie Text und
            wählen Sie „Markierung speichern“.
          </p>
        ) : (
          <ul className={styles.list}>
            {highlightItems.map((highlight) => {
              const anchor = lawAnnotationParagraphAnchor(
                highlight.paragraph_anchor,
                highlight.paragraph_label,
              );
              const version = lawVersionBadgeLabel(highlight);
              return (
                <li key={highlight.id} className={styles.item}>
                  <p className={styles.itemQuote}>
                    {anchor ? (
                      <a className={styles.taskLink} href={`#${anchor}`}>
                        „{highlight.quote}“
                      </a>
                    ) : (
                      <>„{highlight.quote}“</>
                    )}
                  </p>
                  <p className={styles.meta}>
                    {highlight.paragraph_label
                      ? `${lawParagraphLabel(highlight.paragraph_label)} · `
                      : ""}
                    Fassung {lawAnnotationVersionLabel(highlight)} ·{" "}
                    {noteDate(highlight.created_at)}
                    {version ? <span className={styles.badge}>{version}</span> : null}
                  </p>
                  <div className={styles.actions}>
                    {lawHighlightIsCarriable(highlight) ? (
                      <Button
                        className={workspaceStyles.button}
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy === highlight.id}
                        onClick={() =>
                          void run(highlight.id, () =>
                            highlightMutations.carry.mutateAsync({
                              highlightId: highlight.id,
                              targetVersionId: versionId,
                            }),
                          )
                        }
                      >
                        <ClipboardCheck aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                        Auf diese Fassung übernehmen
                      </Button>
                    ) : null}
                    <Button
                      className={workspaceStyles.button}
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy === highlight.id}
                      onClick={() =>
                        void run(highlight.id, () =>
                          highlightMutations.remove.mutateAsync(highlight.id),
                        )
                      }
                    >
                      <Trash2 aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                      Entfernen
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className={styles.section}>
        <h4 className={styles.sectionTitle}>
          <NotebookPen aria-hidden="true" className="h-4 w-4" />
          Private Notizen ({noteItems.length})
        </h4>
        {notes.isPending ? (
          <p className={styles.empty} role="status">Notizen werden geladen …</p>
        ) : noteItems.length === 0 ? (
          <p className={styles.empty}>Noch keine private Notiz zu dieser Norm.</p>
        ) : (
          <ul className={styles.list}>
            {noteItems.map((note) => {
              const noteAnchor = lawAnnotationParagraphAnchor(
                note.paragraph_anchor,
                note.paragraph_label,
              );
              const version = lawVersionBadgeLabel({
                version_label: note.version_label,
                version_valid_from: null,
                is_other_version: note.is_other_version,
              });
              return (
                <li key={note.id} className={styles.item}>
                  <p className={styles.itemBody}>
                    {noteAnchor ? (
                      <a className={styles.taskLink} href={`#${noteAnchor}`}>
                        {plainLawNoteBody(note.body)}
                      </a>
                    ) : (
                      plainLawNoteBody(note.body)
                    )}
                  </p>
                  <p className={styles.meta}>
                    {note.paragraph_label
                      ? `${lawParagraphLabel(note.paragraph_label)} · `
                      : ""}
                    {note.version_id
                      ? `Fassung ${lawAnnotationVersionLabel(note)} · `
                      : "ohne Fassungsbezug · "}
                    {noteDate(note.updated_at)}
                    {version ? <span className={styles.badge}>{version}</span> : null}
                  </p>
                  <div className={styles.actions}>
                    {lawPrivateNoteIsCarriable(note) ? (
                      <Button
                        className={workspaceStyles.button}
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy === note.id}
                        onClick={() =>
                          void run(note.id, () =>
                            noteMutations.carry.mutateAsync({
                              noteId: note.id,
                              targetVersionId: versionId,
                            }),
                          )
                        }
                      >
                        Auf diese Fassung übernehmen
                      </Button>
                    ) : null}
                    <Button
                      className={workspaceStyles.button}
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy === note.id}
                      onClick={() =>
                        void run(note.id, () => noteMutations.remove.mutateAsync(note.id))
                      }
                    >
                      <Trash2 aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                      Löschen
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        <form className={styles.form} onSubmit={saveNote}>
          <label className={styles.meta} htmlFor="law-private-note">
            Neue private Notiz (Fassung {versionLabel || "aktuell"})
          </label>
          <textarea
            id="law-private-note"
            className={styles.textarea}
            value={draft}
            maxLength={4000}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Eigene Überlegung, Fragen, Argumente …"
          />
          <div className={styles.formFooter}>
            <Button
              className={workspaceStyles.button}
              type="submit"
              size="sm"
              disabled={busy === "note" || !draft.trim()}
            >
              {busy === "note" ? "Wird gespeichert …" : "Private Notiz speichern"}
            </Button>
          </div>
        </form>
      </div>

      <div className={styles.section}>
        <h4 className={styles.sectionTitle}>
          <ListTodo aria-hidden="true" className="h-4 w-4" />
          Aufgaben zu dieser Norm ({taskItems.length})
        </h4>
        {tasks.isPending ? (
          <p className={styles.empty} role="status">Aufgaben werden geladen …</p>
        ) : taskItems.length === 0 ? (
          <p className={styles.empty}>
            Keine Aufgabe ist mit dieser Norm verknüpft. Aufgaben aus einer
            Textauswahl erscheinen hier automatisch.
          </p>
        ) : (
          <ul className={styles.list}>
            {taskItems.map((task) => (
              <li
                key={task.link_id}
                className={`${styles.item} ${task.is_done ? styles.done : ""}`}
              >
                <p className={styles.itemBody}>
                  <Link className={styles.taskLink} to={`/tasks?highlight=${task.task_id}`}>
                    {task.title}
                  </Link>
                  {task.is_done ? <span className={styles.badge}>erledigt</span> : null}
                </p>
                <p className={styles.meta}>
                  {task.paragraph_label
                    ? `${lawParagraphLabel(task.paragraph_label)} · `
                    : ""}
                  {task.status}
                  {task.assignee_name ? ` · ${task.assignee_name}` : ""}
                  {task.due_date
                    ? ` · fällig ${new Date(task.due_date).toLocaleDateString("de-DE")}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error ? (
        <p className={styles.error} role="alert">{error}</p>
      ) : null}
      {tasks.isError || highlights.isError || notes.isError ? (
        <p className={styles.error} role="status">
          <Bell aria-hidden="true" className="mr-1 inline h-3 w-3" />
          Ein Teil der persönlichen Angaben konnte nicht geladen werden.
        </p>
      ) : null}
    </section>
  );
}
