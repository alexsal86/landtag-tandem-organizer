import { describe, expect, it } from "vitest";
import {
  mergeLocalSearchResults,
  noteMatchesSearch,
  noteSearchSnippet,
  noteSnippetFor,
  parseNoteSearchCursor,
  plainNoteText,
  searchSnippetSegments,
} from "./search";
import type { QuickNote } from "./types";

const note = (overrides: Partial<QuickNote> = {}): QuickNote => ({
  id: "n1", tenant_id: "t1", user_id: "u1", revision: 3,
  title: "Haushalt", content: "<p>Der <b>Haushaltsplan</b> 2027</p>",
  color: null, is_pinned: false,
  created_at: "2026-11-01T10:00:00Z", updated_at: "2026-11-01T10:00:00Z",
  ...overrides,
});

describe("search cursor", () => {
  const cursor = {
    version: 1, q: "Haushalt", rank: 0.25,
    created_at: "2026-11-01T10:00:00Z", id: "n1",
  };

  it("accepts the cursor of the same query", () => {
    expect(parseNoteSearchCursor(cursor, "Haushalt")).toEqual(cursor);
  });

  it("rejects a cursor from another query, another version or a broken value", () => {
    expect(parseNoteSearchCursor(cursor, "Schule")).toBeNull();
    expect(parseNoteSearchCursor({ ...cursor, version: 2 }, "Haushalt")).toBeNull();
    expect(parseNoteSearchCursor({ ...cursor, rank: Number.NaN }, "Haushalt")).toBeNull();
    expect(parseNoteSearchCursor({ ...cursor, rank: -1 }, "Haushalt")).toBeNull();
    expect(parseNoteSearchCursor({ ...cursor, created_at: "kein Datum" }, "Haushalt")).toBeNull();
    expect(parseNoteSearchCursor({ ...cursor, id: "" }, "Haushalt")).toBeNull();
    expect(parseNoteSearchCursor(null, "Haushalt")).toBeNull();
    expect(parseNoteSearchCursor("cursor", "Haushalt")).toBeNull();
  });
});

describe("local search matches", () => {
  it("ignores HTML markup and case", () => {
    expect(plainNoteText("<p>Der <b>Haushaltsplan</b></p>")).toBe("Der Haushaltsplan");
    expect(noteMatchesSearch(note(), "haushaltsplan")).toBe(true);
    expect(noteMatchesSearch(note(), "HAUSHALT")).toBe(true);
  });

  it("matches the meeting title and rejects unrelated text", () => {
    expect(noteMatchesSearch(note({ meetings: { title: "Haushaltsausschuss", meeting_date: "2026-11-02", status: null } }), "ausschuss")).toBe(true);
    expect(noteMatchesSearch(note(), "Schulgesetz")).toBe(false);
    expect(noteMatchesSearch(note(), "   ")).toBe(true);
  });
});

describe("local snippets", () => {
  it("marks the matching word with the same markers as ts_headline", () => {
    expect(noteSearchSnippet(note(), "Haushaltsplan")).toContain("[[[Haushaltsplan]]]");
    expect(noteSearchSnippet(note(), "Haushaltsplan")).not.toContain("<b>");
  });

  it("falls back to the beginning when the word appears only in the title", () => {
    const snippet = noteSearchSnippet(note({ title: "Haushalt", content: "<p>Etwas anderes</p>" }), "Haushalt");
    expect(snippet).toBe("Etwas anderes");
  });
});

describe("search snippets in the results", () => {
  it("splits the ts_headline markers into marked and plain segments", () => {
    expect(searchSnippetSegments("Der [[[Haushaltsplan]]] 2027")).toEqual([
      { text: "Der ", marked: false },
      { text: "Haushaltsplan", marked: true },
      { text: " 2027", marked: false },
    ]);
  });

  it("keeps missing or unpaired markers as plain text", () => {
    expect(searchSnippetSegments("ohne Marker")).toEqual([{ text: "ohne Marker", marked: false }]);
    expect(searchSnippetSegments("kaputt [[[ offen")).toEqual([{ text: "kaputt [[[ offen", marked: false }]);
  });

  it("prefers the server snippet and falls back to the note text", () => {
    expect(noteSnippetFor(note({ search_snippet: "[[[Haushalt]]]" }), "Haushalt")).toBe("[[[Haushalt]]]");
    expect(noteSnippetFor(note(), "Haushaltsplan")).toContain("[[[Haushaltsplan]]]");
  });
});

describe("merge local and server results", () => {
  it("puts local-only matches first and keeps every note once", () => {
    const server = [note({ id: "server", search_snippet: "[[[Haushalt]]]" })];
    const local = [note({ id: "server" }), note({ id: "lokal", title: "Haushaltsnotiz" }), note({ id: "unrelated", title: "Schule", content: "Schulgesetz" })];

    const merged = mergeLocalSearchResults(server, local, "Haushalt");

    expect(merged.map(entry => entry.id)).toEqual(["lokal", "server"]);
    expect(merged[1].search_snippet).toBe("[[[Haushalt]]]");
  });
});
