import { beforeEach, describe, expect, it } from "vitest";
import {
  draftStorageKey,
  listEditDraftKeys,
  planEditDraftRemoval,
  removeEditDraft,
  removeEditDrafts,
} from "./localRetention";

const draft = (content: string) => JSON.stringify({ title: "Titel", content, updatedAt: 1 });
const editKey = (userId: string, tenantId: string, noteId: string) =>
  draftStorageKey(userId, tenantId, `edit:${noteId}`);

beforeEach(() => localStorage.clear());

describe("orphaned editor drafts", () => {
  it("entfernt nur den Entwurf der bestätigt gelöschten Notiz", () => {
    localStorage.setItem(editKey("user", "tenant", "note"), draft("Ziel"));
    localStorage.setItem(editKey("user", "tenant", "other"), draft("Andere Notiz"));
    localStorage.setItem(editKey("other", "tenant", "note"), draft("Fremdes Konto"));
    localStorage.setItem(editKey("user", "other", "note"), draft("Fremder Mandant"));
    localStorage.setItem(draftStorageKey("user", "tenant", "capture"), draft("Erfassung"));

    removeEditDraft("user", "tenant", "note");

    expect(localStorage.getItem(editKey("user", "tenant", "note"))).toBeNull();
    expect(localStorage.getItem(editKey("user", "tenant", "other"))).not.toBeNull();
    expect(localStorage.getItem(editKey("other", "tenant", "note"))).not.toBeNull();
    expect(localStorage.getItem(editKey("user", "other", "note"))).not.toBeNull();
    expect(localStorage.getItem(draftStorageKey("user", "tenant", "capture"))).not.toBeNull();
  });

  it("leert bei verlorenem Arbeitsbereich nur dessen Editor-Entwürfe", () => {
    localStorage.setItem(editKey("user", "tenant", "one"), draft("Eins"));
    localStorage.setItem(editKey("user", "tenant", "two"), draft("Zwei"));
    localStorage.setItem(draftStorageKey("user", "tenant", "capture"), draft("Erfassung"));
    localStorage.setItem(editKey("user", "other", "one"), draft("Anderer Mandant"));

    expect(listEditDraftKeys("user", "tenant")).toHaveLength(2);
    removeEditDrafts("user", "tenant");

    expect(listEditDraftKeys("user", "tenant")).toEqual([]);
    expect(localStorage.getItem(draftStorageKey("user", "tenant", "capture"))).not.toBeNull();
    expect(localStorage.getItem(editKey("user", "other", "one"))).not.toBeNull();
  });

  it("wählt ohne vollständige Identität und für unbekannte Notizen nichts aus", () => {
    const keys = [editKey("user", "tenant", "note"), draftStorageKey("user", "tenant", "capture")];

    expect(planEditDraftRemoval({ userId: "user", tenantId: "tenant", noteId: "fremd", draftKeys: keys })).toEqual([]);
    expect(planEditDraftRemoval({ userId: "", tenantId: "tenant", draftKeys: keys })).toEqual([]);
    expect(planEditDraftRemoval({ userId: "user", tenantId: "", draftKeys: keys })).toEqual([]);
    expect(planEditDraftRemoval({ userId: "user", tenantId: "tenant", noteId: "note", draftKeys: keys }))
      .toEqual([editKey("user", "tenant", "note")]);
  });

  it("löscht ohne vollständige Identität keinen Entwurf", () => {
    localStorage.setItem(editKey("user", "tenant", "note"), draft("Bleibt"));

    removeEditDraft("", "tenant", "note");
    removeEditDraft("user", "", "note");
    removeEditDraft("user", "tenant", "");

    expect(localStorage.getItem(editKey("user", "tenant", "note"))).not.toBeNull();
  });
});
