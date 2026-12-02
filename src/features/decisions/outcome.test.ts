import { describe, expect, it } from "vitest";
import {
  computeDecisionOutcome,
  countDecisionResponses,
  decisionOutcomeMeta,
  inferOptionOutcome,
  normalizeDecisionRule,
  resolveDecisionOutcome,
} from "./model";

const approveReject = [
  { key: "approve", label: "Zustimmen", color: "green", outcome: "accept" as const },
  { key: "reject", label: "Ablehnen", color: "red", outcome: "reject" as const },
];

describe("Beschlussermittlung für Antwortoptionen", () => {
  it("wertet approve/reject als Zustimmung und Ablehnung, nicht als Sonstige", () => {
    const accepted = computeDecisionOutcome({ type: "majority" }, approveReject, { approve: 2, reject: 1 }, 3);
    expect(accepted.outcome).toBe("accepted");
    expect(accepted.accept).toBe(2);
    expect(accepted.reject).toBe(1);
    expect(accepted.neutral).toBe(0);

    const rejected = computeDecisionOutcome({ type: "majority" }, approveReject, { approve: 1, reject: 2 }, 3);
    expect(rejected.outcome).toBe("rejected");
  });

  it("erkennt Beschlusswerte aus dem Schlüssel und ausdrückliche Angaben", () => {
    expect(inferOptionOutcome("yes")).toBe("accept");
    expect(inferOptionOutcome("approve")).toBe("accept");
    expect(inferOptionOutcome("no")).toBe("reject");
    expect(inferOptionOutcome("reject")).toBe("reject");
    expect(inferOptionOutcome("frage")).toBe("neutral");
    expect(inferOptionOutcome("a", { outcome: "reject" })).toBe("reject");
  });

  it("lässt Stimmengleichheit offen und wendet die konfigurierte Tie-Regel an", () => {
    expect(computeDecisionOutcome({ type: "majority" }, approveReject, { approve: 1, reject: 1 }, 2).outcome)
      .toBe("tie");
    expect(computeDecisionOutcome({ type: "majority", tie: "accepted" }, approveReject, { approve: 1, reject: 1 }, 2).outcome)
      .toBe("accepted");
    expect(computeDecisionOutcome({ type: "majority", tie: "rejected" }, approveReject, { approve: 1, reject: 1 }, 2).outcome)
      .toBe("rejected");
  });

  it("prüft Schwelle, Quorum und Einstimmigkeit", () => {
    expect(computeDecisionOutcome({ type: "threshold", threshold: 0.66 }, approveReject, { approve: 2, reject: 1 }, 3).outcome)
      .toBe("accepted");
    expect(computeDecisionOutcome({ type: "threshold", threshold: 0.66 }, approveReject, { approve: 1, reject: 2 }, 3).outcome)
      .toBe("rejected");
    expect(computeDecisionOutcome({ type: "majority", quorum: 0.75 }, approveReject, { approve: 1 }, 4).outcome)
      .toBe("no_quorum");
    expect(computeDecisionOutcome({ type: "unanimous" }, approveReject, { approve: 2, reject: 0 }, 2).outcome)
      .toBe("accepted");
    expect(computeDecisionOutcome({ type: "unanimous" }, approveReject, { approve: 2, reject: 1 }, 3).outcome)
      .toBe("rejected");
  });

  it("wählt bei individuellen Optionen ohne Zustimmungs-/Ablehnungssemantik die häufigste Option", () => {
    const options = [
      { key: "a", label: "Option A", color: "blue" },
      { key: "b", label: "Option B", color: "purple" },
    ];
    const selected = computeDecisionOutcome({ type: "majority" }, options, { a: 2, b: 1 }, 3);
    expect(selected.outcome).toBe("selected");
    expect(selected.winner).toEqual({ key: "a", label: "Option A" });
    expect(selected.options.map((option) => [option.key, option.count, option.outcome])).toEqual([
      ["a", 2, "neutral"],
      ["b", 1, "neutral"],
    ]);
  });

  it("wertet gleich häufige individuelle Optionen als Gleichstand", () => {
    const options = [
      { key: "a", label: "Option A", color: "blue" },
      { key: "b", label: "Option B", color: "purple" },
    ];
    expect(computeDecisionOutcome({ type: "most_votes" }, options, { a: 1, b: 1 }, 2).outcome).toBe("tie");
  });

  it("zählt je Teilnehmer nur die erste (letzte) Hauptantwort", () => {
    expect(countDecisionResponses([
      { responses: [{ response_type: "approve" }, { response_type: "reject" }] },
      { responses: [{ response_type: "reject" }] },
      { responses: [] },
    ])).toEqual({ approve: 1, reject: 1 });
  });

  it("nutzt das gespeicherte Ergebnis und andernfalls die Live-Auswertung", () => {
    const stored = computeDecisionOutcome({ type: "majority" }, approveReject, { approve: 2, reject: 1 }, 3);
    expect(resolveDecisionOutcome({
      decision_result: stored,
      decision_rule: { type: "majority" },
      response_options: approveReject,
      participants: [{ responses: [{ response_type: "reject" }] }],
    })).toEqual(stored);

    expect(resolveDecisionOutcome({
      decision_result: null,
      decision_rule: { type: "majority" },
      response_options: approveReject,
      participants: [{ responses: [{ response_type: "approve" }] }],
    }).outcome).toBe("accepted");
  });

  it("normalisiert Regeln und liefert eine verständliche Bezeichnung", () => {
    expect(normalizeDecisionRule({ type: "threshold", threshold: 0.75 })).toMatchObject({
      type: "threshold",
      threshold: 0.75,
      tie: "tie",
    });
    expect(decisionOutcomeMeta({
      ...computeDecisionOutcome({ type: "most_votes" }, [{ key: "a", label: "Option A", color: "blue" }], { a: 2 }, 2),
    }).label).toBe("Gewählt: Option A");
  });
});
