/**
 * Persönlich adressierte, noch offene Rückfragen: Antworten vom Typ „Rückfrage“ an mich
 * als Ersteller einer Entscheidung und Erwähnungen in Diskussionskommentaren, die
 * ausdrücklich eine Frage stellen und von mir noch nicht beantwortet wurden.
 *
 * Reine Erwähnungen, ungelesene Meldungen und Kommentare ohne Frage werden bewusst nicht
 * zur Handlung. Reine Regeln für „Heute zuerst“, UI und Selbsttest.
 */

export interface QuestionDecisionLike {
  id: string;
  title: string;
  status: string;
  isCreator: boolean;
  participants?: Array<{
    user_id: string;
    profile?: { display_name: string | null } | null;
    responses: Array<{
      response_type: string;
      comment: string | null;
      creator_response: string | null;
      parent_response_id?: string | null;
      created_at: string;
      updated_at?: string;
    }>;
  }>;
}

export interface DecisionCommentLike {
  id: string;
  decisionId: string;
  userId: string;
  authorName: string | null;
  content: string;
  createdAt: string;
}

export type DecisionQuestionKind = "response" | "mention";

export interface DecisionQuestion {
  decisionId: string;
  decisionTitle: string;
  askerName: string | null;
  comment: string | null;
  kind: DecisionQuestionKind;
  createdAt: string;
}

const isActive = (decision: QuestionDecisionLike) => decision.status !== "archived";

const latestRootResponse = (participant: NonNullable<QuestionDecisionLike["participants"]>[number]) =>
  [...participant.responses]
    .filter(response => !response.parent_response_id)
    .sort((a, b) => (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at))[0];

/**
 * Offene Rückfragen von Teilnehmenden an mich als Ersteller: die jeweils letzte
 * Stammantwort ist eine Rückfrage und wurde noch nicht beantwortet.
 */
export function participantQuestions(
  decisions: readonly QuestionDecisionLike[],
  userId: string,
): DecisionQuestion[] {
  return decisions.filter(decision => isActive(decision) && decision.isCreator)
    .flatMap(decision => (decision.participants ?? []).flatMap(participant => {
      if (participant.user_id === userId) return [];
      const latest = latestRootResponse(participant);
      if (!latest || latest.response_type !== "question" || latest.creator_response) return [];
      return [{
        decisionId: decision.id,
        decisionTitle: decision.title,
        askerName: participant.profile?.display_name ?? null,
        comment: latest.comment,
        kind: "response" as const,
        createdAt: latest.created_at,
      }];
    }));
}

/** Erwähnung als `@Name` mit Wortgrenzen – dieselbe Erkennung wie in der Datenbank. */
function mentionsName(content: string, name: string): boolean {
  const lower = content.toLowerCase();
  const needle = `@${name.toLowerCase()}`;
  const boundary = /[a-z0-9_äöüß]/;
  let from = 0;
  while (from < lower.length) {
    const index = lower.indexOf(needle, from);
    if (index < 0) return false;
    const before = index > 0 ? lower[index - 1]! : " ";
    const after = lower[index + needle.length] ?? "";
    if (!boundary.test(before) && (after === "" || !boundary.test(after))) return true;
    from = index + 1;
  }
  return false;
}

/** Enthält der Kommentar eine ausdrückliche Frage? Reine Erwähnungen zählen nicht. */
export const asksQuestion = (content: string): boolean => content.includes("?");

/**
 * Erwähnungen mit Frage, die noch offen sind: nicht von mir, Entscheidung aktiv und
 * kein späterer eigener Kommentar in derselben Entscheidung als Antwort.
 */
export function mentionQuestions(
  decisions: readonly QuestionDecisionLike[],
  comments: readonly DecisionCommentLike[],
  myDisplayName: string | null | undefined,
  userId: string,
): DecisionQuestion[] {
  const active = new Map(decisions.filter(isActive).map(decision => [decision.id, decision]));
  const name = myDisplayName?.trim();
  if (!name) return [];

  const latestOwnComment = new Map<string, string>();
  for (const comment of comments) {
    if (comment.userId !== userId) continue;
    const previous = latestOwnComment.get(comment.decisionId);
    if (!previous || comment.createdAt > previous) latestOwnComment.set(comment.decisionId, comment.createdAt);
  }

  return comments.filter(comment => {
    const decision = active.get(comment.decisionId);
    if (!decision || comment.userId === userId) return false;
    if (!mentionsName(comment.content, name) || !asksQuestion(comment.content)) return false;
    const ownReply = latestOwnComment.get(comment.decisionId);
    return !ownReply || ownReply < comment.createdAt;
  }).map(comment => ({
    decisionId: comment.decisionId,
    decisionTitle: active.get(comment.decisionId)!.title,
    askerName: comment.authorName,
    comment: comment.content,
    kind: "mention" as const,
    createdAt: comment.createdAt,
  }));
}

/** Eine Entscheidung bleibt ein Vorgang: mehrere Fragen werden zusammengefasst. */
export interface GroupedDecisionQuestions {
  decisionId: string;
  decisionTitle: string;
  questions: DecisionQuestion[];
}

export function groupDecisionQuestions(questions: readonly DecisionQuestion[]): GroupedDecisionQuestions[] {
  const grouped = new Map<string, GroupedDecisionQuestions>();
  for (const question of [...questions].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const entry = grouped.get(question.decisionId) ?? {
      decisionId: question.decisionId, decisionTitle: question.decisionTitle, questions: [],
    };
    if (!entry.questions.some(existing => existing.kind === question.kind && existing.createdAt === question.createdAt
      && existing.askerName === question.askerName)) {
      entry.questions.push(question);
    }
    grouped.set(question.decisionId, entry);
  }
  return [...grouped.values()];
}
