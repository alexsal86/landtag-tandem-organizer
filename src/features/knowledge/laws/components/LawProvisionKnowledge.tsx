import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, FileText, History, Loader2, NotebookPen, Trash2 } from "lucide-react";
import { useTenantProfiles } from "@/hooks/useTenantProfiles";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  useKnowledgeQuestionOptions,
  useLawProvisionKnowledge,
  useLawProvisionNoteHistory,
  useLawProvisionNoteMutations,
  useLawProvisionNotes,
} from "../hooks";
import {
  appendLawNoteMention,
  lawAnnotationParagraphAnchor,
  lawNoteHistoryEventLabel,
  lawParagraphLabel,
  plainLawNoteBody,
} from "../annotations";
import {
  groupLawProvisionKnowledge,
  lawProvisionKnowledgeRelationDescription,
  lawProvisionKnowledgeRelationLabel,
} from "../provisionPicker";
import type {
  LawProvisionKnowledgeItem,
  LawProvisionKnowledgeRelation,
  LawProvisionNote,
} from "../types";
import { knowledgeQuestionPath } from "../../logic";
import { formatKnowledgeCalendarDate } from "../../components/presentation";
import workspaceStyles from "../../components/KnowledgeWorkspace.module.css";
import styles from "./LawDetail.module.css";

const RELATION_ORDER: LawProvisionKnowledgeRelation[] = [
  "selected_version",
  "other_version",
  "no_version",
];

function linkLabel(item: LawProvisionKnowledgeItem): string {
  const link = item.links[0];
  if (!link) return "";
  if (link.version_label) return link.version_label;
  if (link.provision_label) return link.provision_label;
  return link.provision_reference ?? "";
}

function KnowledgeItem({
  item,
  relation,
}: {
  item: LawProvisionKnowledgeItem;
  relation: LawProvisionKnowledgeRelation;
}) {
  const label = linkLabel(item);
  return (
    <li className={styles.provisionKnowledgeItem}>
      <div className={styles.provisionKnowledgeTitleRow}>
        <Link
          className={styles.provisionKnowledgeTitle}
          to={knowledgeQuestionPath(item.id)}
        >
          {item.title}
        </Link>
        {!item.answered_at && (
          <span className={`${workspaceStyles.badge} ${styles.provisionKnowledgeBadge}`}>
            Offene Frage
          </span>
        )}
        {(item.effective_review_status ?? item.review_status) ===
          "needs_review" && (
          <span className={`${workspaceStyles.badge} ${styles.provisionKnowledgeBadge}`}>
            Prüfung erforderlich
          </span>
        )}
      </div>
      {(item.answer_short || item.answer_excerpt) && (
        <p className={styles.provisionKnowledgeExcerpt}>
          {item.answer_short || item.answer_excerpt}
        </p>
      )}
      <p className={styles.provisionKnowledgeMeta}>
        {relation === "selected_version"
          ? "Bezug auf die ausgewählte Fassung"
          : relation === "other_version"
            ? "Bezug auf eine andere Fassung"
            : "Bezug ohne konkrete Fassung"}
        {label ? ` · ${label}` : ""}
        {item.links[0]?.legal_as_of
          ? ` · Rechtsstand ${formatKnowledgeCalendarDate(item.links[0].legal_as_of)}`
          : ""}
      </p>
    </li>
  );
}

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
 * Interne Notizen des eigenen Büros. Sie sind bewusst vom verknüpften
 * Fachwissen getrennt: Notizen erscheinen nicht in der Wissenssuche und
 * werden nicht als Frage oder Antwort gezählt.
 */
function ProvisionNotes({
  lawId,
  provisionId,
  versionId,
  canWrite,
}: {
  lawId: string;
  provisionId: string;
  versionId: string | null | undefined;
  canWrite: boolean;
}) {
  const notes = useLawProvisionNotes(lawId, provisionId);
  const questions = useKnowledgeQuestionOptions(canWrite);
  const profiles = useTenantProfiles();
  const { save, remove } = useLawProvisionNoteMutations();
  const [draft, setDraft] = useState("");
  const [questionId, setQuestionId] = useState("");
  const [mentionId, setMentionId] = useState("");
  const [historyNote, setHistoryNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<LawProvisionNote | null>(null);
  const [error, setError] = useState("");

  const reset = () => {
    setDraft("");
    setQuestionId("");
    setMentionId("");
    setEditing(null);
    setError("");
  };

  const insertMention = () => {
    const profile = (profiles.data ?? []).find(
      (candidate) => candidate.user_id === mentionId,
    );
    if (!profile) return;
    setDraft((current) =>
      appendLawNoteMention(current, {
        name: profile.display_name || "Person",
        userId: profile.user_id,
      }),
    );
    setMentionId("");
  };

  const startEdit = (note: LawProvisionNote) => {
    setEditing(note);
    setDraft(note.body);
    setQuestionId(note.question_id ?? "");
    setError("");
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) {
      setError("Bitte einen Notiztext eingeben.");
      return;
    }
    setError("");
    try {
      await save.mutateAsync({
        lawId,
        provisionId,
        data: {
          noteId: editing?.id ?? null,
          versionId: editing ? editing.version_id : (versionId ?? null),
          questionId: questionId || null,
          paragraphLabel: editing?.paragraph_label ?? null,
          paragraphAnchor: editing?.paragraph_anchor ?? null,
          body,
          expectedRevision: editing?.revision ?? null,
        },
      });
      reset();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Notiz konnte nicht gespeichert werden.",
      );
    }
  };

  const deleteNote = async (note: LawProvisionNote) => {
    if (!window.confirm("Diese interne Notiz endgültig löschen?")) return;
    setError("");
    try {
      await remove.mutateAsync(note.id);
      if (editing?.id === note.id) reset();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Die Notiz konnte nicht gelöscht werden.",
      );
    }
  };

  return (
    <section
      className={styles.provisionNotes}
      aria-label="Interne Notizen zur ausgewählten Norm"
    >
      <div className={styles.provisionKnowledgeHeader}>
        <div>
          <p className={styles.eyebrow}>Nur im eigenen Büro sichtbar</p>
          <h3>Interne Notizen zu dieser Norm</h3>
          <p>
            Notizen sind kein Wissensbestand und erscheinen nicht in der Suche.
            Sichtbar sind sie für aktive Mitglieder Ihres Büros; bearbeiten darf
            sie nur die verfassende Person.
          </p>
        </div>
        <NotebookPen
          aria-hidden="true"
          className={styles.provisionKnowledgeIcon}
        />
      </div>

      {notes.isPending ? (
        <p className={styles.loading} role="status">
          <Loader2 aria-hidden="true" className="mr-2 inline h-4 w-4 animate-spin" />
          Notizen werden geladen …
        </p>
      ) : notes.isError ? (
        <div className={styles.readerError} role="alert">
          <FileText aria-hidden="true" className="h-5 w-5" />
          <div>
            <h3>Notizen konnten nicht geladen werden</h3>
            <p>
              {notes.error instanceof Error
                ? notes.error.message
                : "Die internen Notizen sind für diese Ansicht nicht erreichbar."}
            </p>
            <Button
              className={workspaceStyles.button}
              variant="outline"
              type="button"
              onClick={() => void notes.refetch()}
            >
              Erneut versuchen
            </Button>
          </div>
        </div>
      ) : (notes.data?.items.length ?? 0) === 0 ? (
        <p className={styles.provisionKnowledgeEmpty}>
          Noch keine interne Notiz zu dieser Norm.
        </p>
      ) : (
        <ul className={styles.provisionNoteList}>
          {notes.data?.items.map((note) => {
            const noteAnchor = lawAnnotationParagraphAnchor(
              note.paragraph_anchor,
              note.paragraph_label,
            );
            return (
            <li key={note.id} className={styles.provisionNoteItem}>
              <p className={styles.provisionNoteBody}>
                {noteAnchor ? (
                  <a className={styles.provisionNoteAnchorLink} href={`#${noteAnchor}`}>
                    {plainLawNoteBody(note.body)}
                  </a>
                ) : (
                  plainLawNoteBody(note.body)
                )}
              </p>
              <p className={styles.provisionNoteMeta}>
                {note.author_name} · {noteDate(note.created_at)}
                {note.updated_at !== note.created_at
                  ? ` · geändert ${noteDate(note.updated_at)}`
                  : ""}
                {note.paragraph_label
                  ? ` · ${lawParagraphLabel(note.paragraph_label)}`
                  : ""}
                {note.version_label
                  ? ` · Fassung ${note.version_label}`
                  : note.version_id
                    ? " · Fassung nicht mehr veröffentlicht"
                    : " · ohne Fassungsbezug"}
              </p>
              {note.question_id && note.question_title ? (
                <Link
                  className={styles.provisionNoteQuestion}
                  to={knowledgeQuestionPath(note.question_id)}
                >
                  Bezug: {note.question_title}
                </Link>
              ) : null}
              {note.can_edit || note.can_delete ? (
                <div className={styles.provisionNoteActions}>
                  {note.can_edit ? (
                    <Button
                      className={workspaceStyles.button}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => startEdit(note)}
                    >
                      Bearbeiten
                    </Button>
                  ) : null}
                  <Button
                    className={workspaceStyles.button}
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-expanded={historyNote === note.id}
                    onClick={() =>
                      setHistoryNote(historyNote === note.id ? null : note.id)
                    }
                  >
                    <History aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                    Verlauf
                  </Button>
                  {note.can_delete ? (
                    <Button
                      className={workspaceStyles.button}
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending}
                      onClick={() => void deleteNote(note)}
                    >
                      <Trash2 aria-hidden="true" className="mr-1 h-3.5 w-3.5" />
                      Löschen
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <ProvisionNoteHistory
                noteId={historyNote === note.id ? note.id : null}
              />
            </li>
            );
          })}
        </ul>
      )}

      {canWrite ? (
        <form className={styles.provisionNoteForm} onSubmit={submit}>
          <label className={styles.provisionNoteLabel} htmlFor="law-provision-note">
            {editing ? "Eigene Notiz bearbeiten" : "Neue interne Notiz"}
          </label>
          <Textarea
            id="law-provision-note"
            value={draft}
            maxLength={4000}
            rows={3}
            placeholder="Interner Hinweis, Auslegung oder offene Prüfung – nur für Ihr Büro."
            onChange={(event) => setDraft(event.target.value)}
          />
          {canWrite ? (
            <div className={styles.provisionNoteFormRow}>
              <label
                className={styles.provisionNoteLabel}
                htmlFor="law-provision-note-mention"
              >
                Person erwähnen
              </label>
              <div className="flex gap-2">
                <select
                  id="law-provision-note-mention"
                  className={workspaceStyles.select}
                  value={mentionId}
                  onChange={(event) => setMentionId(event.target.value)}
                  disabled={profiles.isLoading}
                >
                  <option value="">Person wählen …</option>
                  {(profiles.data ?? []).map((profile) => (
                    <option key={profile.user_id} value={profile.user_id}>
                      {profile.display_name || profile.user_id}
                    </option>
                  ))}
                </select>
                <Button
                  className={workspaceStyles.button}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!mentionId}
                  onClick={insertMention}
                >
                  Einfügen
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Erwähnte Personen erhalten eine Benachrichtigung, sofern sie
                aktive Mitglieder dieses Büros sind.
              </p>
            </div>
          ) : null}
          <div className={styles.provisionNoteFormRow}>
            <label
              className={styles.provisionNoteLabel}
              htmlFor="law-provision-note-question"
            >
              Bezug auf Wissensfrage (optional)
            </label>
            <select
              id="law-provision-note-question"
              className={workspaceStyles.select}
              value={questionId}
              onChange={(event) => setQuestionId(event.target.value)}
            >
              <option value="">Kein Fragenbezug</option>
              {(questions.data ?? []).map((question) => (
                <option key={question.id} value={question.id}>
                  {question.title}
                </option>
              ))}
            </select>
          </div>
          {error ? (
            <p className={styles.provisionNoteError} role="alert">
              {error}
            </p>
          ) : null}
          <div className={styles.provisionNoteActions}>
            <Button
              className={workspaceStyles.button}
              type="submit"
              disabled={save.isPending}
            >
              {save.isPending
                ? "Wird gespeichert …"
                : editing
                  ? "Änderung speichern"
                  : "Notiz speichern"}
            </Button>
            {editing ? (
              <Button
                className={workspaceStyles.button}
                type="button"
                variant="ghost"
                onClick={reset}
              >
                Abbrechen
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}

/**
 * Zeigt ausschließlich Wissen, das die Wissens-RLS für die aktuelle Person
 * sichtbar macht. Die Gruppierung kommt aus der bestätigten Normidentität und
 * der ausdrücklich gespeicherten Fassungs-ID, nicht aus einer Textähnlichkeit.
 */
export function LawProvisionKnowledge({
  lawId,
  provisionId,
  versionId,
  canWrite = false,
  sectionId = "law-provision-knowledge",
}: {
  lawId: string;
  provisionId: string | null | undefined;
  versionId: string | null | undefined;
  canWrite?: boolean;
  sectionId?: string;
}) {
  const knowledge = useLawProvisionKnowledge(lawId, provisionId, versionId);
  const groups = groupLawProvisionKnowledge(knowledge.data?.items ?? []);
  const counts: Record<LawProvisionKnowledgeRelation, number> = {
    selected_version: knowledge.data?.selected_count ?? 0,
    other_version: knowledge.data?.other_count ?? 0,
    no_version: knowledge.data?.no_version_count ?? 0,
  };
  const total = counts.selected_version + counts.other_version + counts.no_version;

  if (!provisionId) return null;

  return (
    <>
      <ProvisionNotes
        lawId={lawId}
        provisionId={provisionId}
        versionId={versionId}
        canWrite={canWrite}
      />
      <section
        id={sectionId}
        tabIndex={-1}
        className={styles.provisionKnowledge}
        aria-label="Fachwissen zur ausgewählten Norm"
      >
        <div className={styles.provisionKnowledgeHeader}>
          <div>
            <p className={styles.eyebrow}>Verknüpftes Fachwissen</p>
            <h3>Wissen zu dieser Norm</h3>
            <p>
              Sichtbare Beiträge werden nach ihrem ausdrücklichen Fassungsbezug
              getrennt. Freitextbezüge ohne bestätigte Normidentität werden hier
              nicht automatisch zugeordnet.
            </p>
          </div>
          <BookOpen aria-hidden="true" className={styles.provisionKnowledgeIcon} />
        </div>

        {knowledge.isPending ? (
          <p className={styles.loading} role="status">
            <Loader2 aria-hidden="true" className="mr-2 inline h-4 w-4 animate-spin" />
            Fachwissen wird geladen …
          </p>
        ) : knowledge.isError ? (
          <div className={styles.readerError} role="alert">
            <FileText aria-hidden="true" className="h-5 w-5" />
            <div>
              <h3>Fachwissen konnte nicht geladen werden</h3>
              <p>
                Die Norm und die Fassung bleiben sichtbar; die Wissensbezüge
                konnten für diese Ansicht nicht abgerufen werden.
              </p>
              <Button
                className={workspaceStyles.button}
                variant="outline"
                type="button"
                onClick={() => void knowledge.refetch()}
              >
                Erneut versuchen
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div
              className={styles.provisionKnowledgeCounts}
              role="list"
              aria-label="Wissensbeiträge nach Fassungsbezug"
            >
              {RELATION_ORDER.map((relation) => (
                <div
                  key={relation}
                  role="listitem"
                  className={styles.provisionKnowledgeCount}
                >
                  <strong>{counts[relation]}</strong>
                  <span>{lawProvisionKnowledgeRelationLabel(relation)}</span>
                </div>
              ))}
            </div>

            {total === 0 ? (
              <p className={styles.provisionKnowledgeEmpty}>
                Noch kein sichtbares Fachwissen mit bestätigter Normidentität zu
                dieser Norm.
              </p>
            ) : (
              groups.map((group) => (
                <div
                  key={group.relation}
                  className={styles.provisionKnowledgeGroup}
                >
                  <div className={styles.provisionKnowledgeGroupHeading}>
                    <h4>
                      {lawProvisionKnowledgeRelationLabel(group.relation)} (
                      {group.items.length})
                    </h4>
                    <p>
                      {lawProvisionKnowledgeRelationDescription(group.relation)}
                    </p>
                  </div>
                  <ul className={styles.provisionKnowledgeList}>
                    {group.items.map((item) => (
                      <KnowledgeItem
                        key={item.id}
                        item={item}
                        relation={group.relation}
                      />
                    ))}
                  </ul>
                </div>
              ))
            )}
          </>
        )}
      </section>
    </>
  );
}

/**
 * Nachvollziehbare Änderungshistorie einer gemeinsamen Büronotiz. Die Einträge
 * sind append-only und werden serverseitig vom Notiz-Trigger geschrieben;
 * gelöschte Notizen bleiben mit ihrem letzten Wortlaut sichtbar.
 */
function ProvisionNoteHistory({ noteId }: { noteId: string | null }) {
  const history = useLawProvisionNoteHistory(noteId, Boolean(noteId));
  if (!noteId) return null;

  return (
    <div className={styles.provisionNoteHistory} aria-label="Änderungshistorie der Notiz">
      <h4 className={styles.provisionNoteHistoryTitle}>Änderungshistorie</h4>
      {history.isPending ? (
        <p className={styles.provisionNoteMeta}>Verlauf wird geladen …</p>
      ) : history.isError ? (
        <p className={styles.provisionNoteError} role="alert">
          Der Verlauf konnte nicht geladen werden.
        </p>
      ) : (history.data ?? []).length === 0 ? (
        <p className={styles.provisionNoteMeta}>Noch keine Historieneinträge.</p>
      ) : (
        <ol className={styles.provisionNoteHistoryList}>
          {(history.data ?? []).map((entry) => (
            <li key={entry.id} className={styles.provisionNoteHistoryItem}>
              <p className={styles.provisionNoteMeta}>
                <strong>{lawNoteHistoryEventLabel(entry.event)}</strong>
                {" · "}
                {entry.actor_name}
                {" · "}
                {noteDate(entry.created_at)}
                {entry.paragraph_label
                  ? ` · ${lawParagraphLabel(entry.paragraph_label)}`
                  : ""}
              </p>
              <p className={styles.provisionNoteBody}>
                {plainLawNoteBody(entry.body)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
