import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import {
  hasQueryId,
  invalidateKnowledgeRoots,
  knowledgeKey,
  lawsKey,
} from "./queryRoots";

it("invalidates the knowledge and laws roots together", () => {
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, "invalidateQueries");

  invalidateKnowledgeRoots(client, "user-a", "office-a");

  expect(invalidate).toHaveBeenCalledWith({
    queryKey: knowledgeKey("user-a", "office-a"),
  });
  expect(invalidate).toHaveBeenCalledWith({
    queryKey: lawsKey("user-a", "office-a"),
  });
});

it("rejects missing, empty and whitespace-only resource ids", () => {
  expect(hasQueryId(undefined)).toBe(false);
  expect(hasQueryId(null)).toBe(false);
  expect(hasQueryId("")).toBe(false);
  expect(hasQueryId("   ")).toBe(false);
  expect(hasQueryId("office-a")).toBe(true);
});

it("keeps the laws branch below the knowledge root", () => {
  expect(lawsKey("user-a", "office-a")).toEqual([
    ...knowledgeKey("user-a", "office-a"),
    "laws",
  ]);
});
