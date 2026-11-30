// Schrittweise Trennung: Die Redaktionslogik entscheidet selbst, ob ein Beitrag einen
// eigenen Eintrag in „Heute zuerst“ erhält oder eine vorhandene Aufgabe ihn trägt. Der
// Aggregator wendet das Ergebnis nur noch an (Eintrag setzen, Aufgabe einordnen). Damit
// liegt die fachliche Regel beim Redaktionsmodul, und weitere Quellen können demselben
// Plan-Vertrag folgen, ohne dass alle gleichzeitig umgebaut werden.

import {
  approvalEntryId,
  approvalRecommendation,
  type ApprovalDocument,
  type ApprovalRecommendation,
} from "@/features/approvals/register";
import type { Deadline } from "@/components/my-work/priorityDates";

/** Quelltyp, an dem Redaktionsaufgaben hängen (`tasks.source_type`). */
export const EDITORIAL_TASK_SOURCE = "social_content_item";

/** Genau ein Ergebnis je Beitrag: nichts, ein eigener Eintrag oder eine tragende Aufgabe. */
export type EditorialPriorityPlan =
  | { kind: "skip" }
  | { kind: "recommendation"; entryId: string; recommendation: ApprovalRecommendation }
  | { kind: "linkedTasks"; taskIds: string[]; label: string; due: Deadline };

/** Handlungen, die ein Redaktionsbeitrag verlangt – unabhängig von der Objektart. */
export type EditorialAction = "revision" | "approval" | "publish" | "finalize";

/**
 * Erkennt an der Aufgabe, welche Handlung sie tatsächlich ausführt. Der nächste Schritt
 * der Aufgabe und ihr Titel nennen die Handlung; nur eine gleich benannte Handlung ist
 * dieselbe Arbeit am Beitrag. Eine andere Aufgabe zum selben Beitrag (etwa Recherche)
 * sagt nichts über Freigabe, Überarbeitung oder Veröffentlichung aus.
 */
export function editorialTaskAction(task: { next_action?: string | null; title?: string | null }): EditorialAction | null {
  const text = `${task.next_action ?? ""} ${task.title ?? ""}`.toLowerCase();
  if (!text.trim()) return null;
  if (/änderungswunsch|überarbeit/.test(text)) return "revision";
  if (/freigabe/.test(text)) return "approval";
  if (/veröffentlich/.test(text)) return "publish";
  if (/fertigstell/.test(text)) return "finalize";
  return null;
}

/**
 * Zuständigkeit, Schritt und Frist kommen aus dem gemeinsamen Freigabe-Register, damit
 * Redaktion, Presse und Briefe nicht auseinanderlaufen. Redaktionlich ist hier die
 * Zusammenführung mit bestehenden Aufgaben: Nur eine Aufgabe mit derselben Handlung
 * (etwa „Änderungswunsch umsetzen“ bei einer Überarbeitung) trägt den Schritt und bleibt
 * der eine Eintrag; bei Überarbeitung oder Fertigstellung übernimmt sie zusätzlich die
 * Einordnung des Veröffentlichungstermins, ohne Termin bleibt sie unangetastet. Eine
 * Aufgabe mit anderer Handlung am selben Beitrag (etwa Recherche) verdeckt dagegen keinen
 * notwendigen Freigabe-, Überarbeitungs- oder Veröffentlichungsschritt.
 */
export function planEditorialPriority(document: ApprovalDocument, {
  profileId,
  canDecideApprovals,
  now,
  entryExists,
  linkedTasks = [],
}: {
  profileId?: string | null;
  canDecideApprovals?: boolean;
  now: Date;
  /** Für diesen Beitrag existiert bereits ein Eintrag (etwa die Freigabe). */
  entryExists: boolean;
  /** Offene Aufgaben zum Beitrag, die selbst schon einen Eintrag tragen. */
  linkedTasks?: readonly { id: string; next_action?: string | null; title?: string | null }[];
}): EditorialPriorityPlan {
  const recommendation = approvalRecommendation(document, {
    actorId: profileId,
    canDecideApprovals,
    now,
  });
  if (!recommendation) return { kind: "skip" };
  if (entryExists) return { kind: "skip" };
  const sameAction = linkedTasks.filter(task => editorialTaskAction(task) === recommendation.step);
  if (sameAction.length) {
    const carriesDeadline = recommendation.step === "revision" || recommendation.step === "finalize";
    if (!carriesDeadline || !recommendation.due) return { kind: "skip" };
    return {
      kind: "linkedTasks",
      taskIds: sameAction.map(task => task.id),
      label: recommendation.step === "finalize" ? "Beitrag fertigstellen" : "Änderungswunsch offen",
      due: recommendation.due,
    };
  }
  return { kind: "recommendation", entryId: approvalEntryId(document), recommendation };
}
