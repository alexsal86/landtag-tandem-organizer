import { describe, expect, it } from "vitest";
import { showsInDailyBriefing, canAdvanceBriefing, needsBriefingApproval, needsBriefingDecision, nextBriefingStatus, suggestBriefingDue } from "./briefing";

describe("appointment briefing rules", () => {
  it("assignee may submit, but not approve", () => {
    expect(canAdvanceBriefing("assigned", "submit", { isDecider: false, isAssignee: true })).toBe(true);
    expect(canAdvanceBriefing("in_review", "approve", { isDecider: false, isAssignee: true })).toBe(false);
  });
  it("only deciders approve or return a briefing in review", () => {
    expect(canAdvanceBriefing("in_review", "approve", { isDecider: true, isAssignee: false })).toBe(true);
    expect(canAdvanceBriefing("in_review", "return", { isDecider: true, isAssignee: false })).toBe(true);
    expect(canAdvanceBriefing("assigned", "approve", { isDecider: true, isAssignee: false })).toBe(false);
  });
  it("assignee cannot return a briefing and outsiders cannot act", () => {
    expect(canAdvanceBriefing("in_review", "return", { isDecider: false, isAssignee: true })).toBe(false);
    expect(canAdvanceBriefing("assigned", "submit", { isDecider: false, isAssignee: false })).toBe(false);
    expect(canAdvanceBriefing("in_review", "approve", { isDecider: false, isAssignee: false })).toBe(false);
    expect(canAdvanceBriefing("approved", "approve", { isDecider: true, isAssignee: true })).toBe(false);
  });

  it("a decider may also submit; approval needs a future appointment", () => {
    expect(canAdvanceBriefing("assigned", "submit", { isDecider: true, isAssignee: false })).toBe(true);
    const now = new Date("2026-11-30T09:00:00Z");
    expect(needsBriefingApproval({ briefing_status: "in_review", start_time: "2026-11-30T11:00:00Z" }, now)).toBe(true);
    expect(needsBriefingApproval({ briefing_status: "in_review", start_time: "2026-11-29T11:00:00Z" }, now)).toBe(false);
    expect(needsBriefingApproval({ briefing_status: "approved", start_time: "2026-11-30T11:00:00Z" }, now)).toBe(false);
  });

  it("return sends the briefing back to work", () => {
    expect(nextBriefingStatus("in_review", "return")).toBe("assigned");
    expect(nextBriefingStatus("none", "submit")).toBeNull();
  });
  it("suggests the day before at 12:00", () => {
    const due = suggestBriefingDue(new Date(2026, 10, 12, 18, 0), new Date(2026, 10, 1));
    expect([due.getDate(), due.getHours()]).toEqual([11, 12]);
  });
  it("only undecided appointments within 14 days need a decision", () => {
    const now = new Date("2026-11-01T10:00:00Z");
    expect(needsBriefingDecision({ briefing_status: "undecided", start_time: "2026-11-10T10:00:00Z" }, now)).toBe(true);
    expect(needsBriefingDecision({ briefing_status: "undecided", start_time: "2026-11-20T10:00:00Z" }, now)).toBe(false);
    expect(needsBriefingDecision({ briefing_status: "none", start_time: "2026-11-05T10:00:00Z" }, now)).toBe(false);
  });
  it("approved briefings show in the daily briefing only on the appointment day", () => {
    const now = new Date(2026, 10, 12, 8);
    expect(showsInDailyBriefing({ briefing_status: "approved", start_time: new Date(2026, 10, 12, 18).toISOString() }, now)).toBe(true);
    expect(showsInDailyBriefing({ briefing_status: "approved", start_time: new Date(2026, 10, 13, 18).toISOString() }, now)).toBe(false);
    expect(showsInDailyBriefing({ briefing_status: "in_review", start_time: new Date(2026, 10, 12, 18).toISOString() }, now)).toBe(false);
  });
});
