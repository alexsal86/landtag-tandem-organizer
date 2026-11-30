import { describe, expect, it } from "vitest";
import type { MyWorkDecision } from "@/components/my-work/decisions/types";
import { groupDecisionQuestions, mentionQuestions, participantQuestions, type DecisionCommentLike } from "./todayQuestions";

const decision = (fields: Partial<MyWorkDecision> = {}): MyWorkDecision => ({
  id: "d1", title: "Position abstimmen", description: null, response_deadline: null, status: "open",
  created_at: "2026-11-20T09:00:00+01:00", created_by: "me", participant_id: null,
  hasResponded: false, isCreator: true, isParticipant: false, pendingCount: 1,
  participants: [{
    id: "p1", user_id: "anna",
    profile: { display_name: "Anna Muster", badge_color: null, avatar_url: null },
    responses: [{ id: "r1", response_type: "question", comment: "Welche Frist gilt?", creator_response: null,
      created_at: "2026-11-25T09:00:00+01:00" }],
  }], ...fields,
});

const comment = (fields: Partial<DecisionCommentLike> = {}): DecisionCommentLike => ({
  id: "c1", decisionId: "d1", userId: "anna", authorName: "Anna Muster",
  content: "@Ich bitte um die Zahlen?", createdAt: "2026-11-25T09:00:00+01:00", ...fields,
});

describe("offene Rückfragen", () => {
  it("nimmt unbeantwortete Rückfragen an mich als Ersteller auf", () => {
    expect(participantQuestions([decision()], "me")).toEqual([{
      decisionId: "d1", decisionTitle: "Position abstimmen", askerName: "Anna Muster",
      comment: "Welche Frist gilt?", kind: "response", createdAt: "2026-11-25T09:00:00+01:00",
    }]);
    const answered = decision();
    answered.participants![0]!.responses[0]!.creator_response = "Bis Freitag.";
    expect(participantQuestions([answered], "me")).toEqual([]);
    expect(participantQuestions([decision({ isCreator: false })], "me")).toEqual([]);
    expect(participantQuestions([decision({ status: "archived" })], "me")).toEqual([]);
  });

  it("nimmt nur Erwähnungen mit ausdrücklicher Frage und ohne eigene Antwort", () => {
    const questions = mentionQuestions([decision({ isCreator: false })], [comment()], "Ich", "me");
    expect(questions).toEqual([{
      decisionId: "d1", decisionTitle: "Position abstimmen", askerName: "Anna Muster",
      comment: "@Ich bitte um die Zahlen?", kind: "mention", createdAt: "2026-11-25T09:00:00+01:00",
    }]);
    // Reine Erwähnung ohne Frage, eigene Erwähnung und spätere eigene Antwort erzeugen nichts.
    expect(mentionQuestions([decision({ isCreator: false })], [comment({ content: "@Ich zur Kenntnis" })], "Ich", "me")).toEqual([]);
    expect(mentionQuestions([decision({ isCreator: false })], [comment({ userId: "me" })], "Ich", "me")).toEqual([]);
    expect(mentionQuestions([decision({ isCreator: false })], [
      comment(),
      comment({ id: "c2", userId: "me", content: "Antwort: Freitag", createdAt: "2026-11-25T10:00:00+01:00" }),
    ], "Ich", "me")).toEqual([]);
  });

  it("erkennt Erwähnungen auch in bereits beantworteten, nicht archivierten Entscheidungen", () => {
    const answered = decision({ isCreator: false, hasResponded: true, status: "closed" });
    expect(mentionQuestions([answered], [comment()], "Ich", "me")).toHaveLength(1);
    expect(mentionQuestions([{ ...answered, status: "archived" }], [comment()], "Ich", "me")).toEqual([]);
    // Mehrere Fragen in derselben beantworteten Entscheidung bleiben ein Vorgang.
    const grouped = groupDecisionQuestions(mentionQuestions([answered], [
      comment(),
      comment({ id: "c2", content: "@Ich und bis wann?", createdAt: "2026-11-26T09:00:00+01:00" }),
    ], "Ich", "me"));
    expect(grouped).toHaveLength(1);
    expect(grouped[0]?.questions).toHaveLength(2);
  });

  it("erkennt Erwähnungen nur mit Wortgrenze und fasst Fragen je Entscheidung zusammen", () => {
    const noBoundary = comment({ content: "@Ichbin hier?" });
    expect(mentionQuestions([decision({ isCreator: false })], [noBoundary], "Ich", "me")).toEqual([]);
    const grouped = groupDecisionQuestions([
      ...participantQuestions([decision()], "me"),
      ...mentionQuestions([decision()], [comment()], "Ich", "me"),
      ...mentionQuestions([decision()], [comment({ id: "c2", content: "@Ich welche Zahlen?", createdAt: "2026-11-26T09:00:00+01:00" })], "Ich", "me"),
    ]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0]?.questions).toHaveLength(3);
  });
});
