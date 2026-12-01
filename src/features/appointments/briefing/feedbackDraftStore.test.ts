import { beforeEach, describe, expect, it } from "vitest";
import {
  feedbackDraftKey, feedbackDraftRef, listLocalFeedbackDrafts, mergeFeedbackDrafts,
} from "./feedbackDraftStore";

const id = "11111111-1111-4111-8111-111111111111";

describe("private Rückmeldungsentwürfe", () => {
  beforeEach(() => localStorage.clear());

  it("erkennt nur gültige Terminbezüge", () => {
    expect(feedbackDraftRef(feedbackDraftKey("appointment", id))).toEqual({ appointmentId: id, externalEventId: null });
    expect(feedbackDraftRef(`external_event:${id}`)).toEqual({ appointmentId: null, externalEventId: id });
    expect(feedbackDraftRef("appointment:keine-uuid")).toBeNull();
    expect(feedbackDraftRef(`series:${id}`)).toBeNull();
    expect(feedbackDraftRef("")).toBeNull();
  });

  it("liest nur Entwürfe des Kontos aus dem lokalen Puffer", () => {
    const prefix = "office-feedback-draft:";
    localStorage.setItem(`${prefix}t1:u1:appointment:${id}`, "Beim Ministerium nachhaken");
    localStorage.setItem(`${prefix}t1:u2:appointment:${id}`, "Andere Person");
    localStorage.setItem(`${prefix}t1:u1:kaputt`, "ohne Terminbezug");
    expect(listLocalFeedbackDrafts("t1", "u1")).toEqual({ [`appointment:${id}`]: "Beim Ministerium nachhaken" });
  });

  it("legt den Datenbankstand über lokale Fassungen, außer bei laufender Eingabe", () => {
    const local = { [`appointment:${id}`]: "alt", "external_event:x": "lokal" };
    const remote = { [`appointment:${id}`]: "vom anderen Gerät" };
    expect(mergeFeedbackDrafts(local, remote, new Set())).toEqual({
      [`appointment:${id}`]: "vom anderen Gerät", "external_event:x": "lokal",
    });
    expect(mergeFeedbackDrafts(local, remote, new Set([`appointment:${id}`]))[`appointment:${id}`]).toBe("alt");
    expect(mergeFeedbackDrafts({}, remote, new Set())).toEqual({ [`appointment:${id}`]: "vom anderen Gerät" });
  });
});
