import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const inner = vi.fn(async (_fn: string, _args?: Record<string, unknown>) => ({
    data: [],
    error: null,
  }));
  const supabase = {
    rest: { rpc: inner },
    rpc: vi.fn(function (
      this: { rest: { rpc: typeof inner } },
      fn: string,
      args?: Record<string, unknown>,
    ) {
      // Der echte Supabase-Client greift hier auf this.rest zu.
      return this.rest.rpc(fn, args);
    }),
  };
  return { inner, supabase };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase: mocks.supabase }));

import {
  archiveAdminAct,
  getAdminActs,
  getAdminActUsage,
  getAdminSources,
  scanAdminHyphenation,
  purgeAdminAct,
  restoreAdminAct,
  restoreSoftDeletedAdminAct,
  softDeleteAdminAct,
  unpublishAdminVersion,
} from "../api";

describe("legal-admin api", () => {
  it("ruft supabase.rpc gebunden auf und verliert this.rest nicht", async () => {
    await expect(getAdminSources()).resolves.toEqual([]);
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_sources", {});
  });

  it("archiviert und stellt eine Akte revisionsgebunden wieder her", async () => {
    mocks.inner.mockResolvedValueOnce({
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        archived_at: "2026-12-03T10:00:00Z",
        archived_by: "33333333-3333-4333-8333-333333333333",
        archive_reason: "Außer Kraft",
        revision: 4,
      },
      error: null,
    });

    await expect(
      archiveAdminAct("11111111-1111-4111-8111-111111111111", 3, "Außer Kraft"),
    ).resolves.toMatchObject({
      archive_reason: "Außer Kraft",
      revision: 4,
    });
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_act_archive", {
      p_act: "11111111-1111-4111-8111-111111111111",
      p_revision: 3,
      p_reason: "Außer Kraft",
    });

    mocks.inner.mockResolvedValueOnce({
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        archived_at: null,
        archived_by: null,
        archive_reason: null,
        revision: 5,
      },
      error: null,
    });
    await expect(
      restoreAdminAct("11111111-1111-4111-8111-111111111111", 4),
    ).resolves.toMatchObject({ archived_at: null, revision: 5 });
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_act_restore", {
      p_act: "11111111-1111-4111-8111-111111111111",
      p_revision: 4,
    });
  });

  it("endgültiges Löschen ist eine eigene, bestätigungsgebundene Purge-RPC", async () => {
    mocks.inner.mockResolvedValueOnce({
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        canonical_key: "land/test",
        title: "Testgesetz",
        versions: 1,
        provisions: 1,
        provision_versions: 1,
        links_released: 1,
        questions: 1,
        comments: 1,
        proceedings: 0,
        provision_notes: 2,
        faction_notes: 1,
        text_highlights: 3,
        private_notes: 2,
        task_links: 1,
        watchlist: 4,
      },
      error: null,
    });

    await expect(
      purgeAdminAct("11111111-1111-4111-8111-111111111111", 5, true),
    ).resolves.toMatchObject({
      provision_notes: 2,
      faction_notes: 1,
      links_released: 1,
      text_highlights: 3,
      private_notes: 2,
      task_links: 1,
      watchlist: 4,
    });
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_act_purge", {
      p_act: "11111111-1111-4111-8111-111111111111",
      p_revision: 5,
      p_acknowledge_usage: true,
    });
  });

  it("blendet per Soft Delete nur aus und hebt den Soft Delete wieder auf", async () => {
    mocks.inner.mockResolvedValueOnce({
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        canonical_key: "land/test",
        title: "Testgesetz",
        deleted_at: "2026-01-02T00:00:00Z",
        deleted_by: "33333333-3333-4333-8333-333333333333",
        delete_reason: "Nur ausblenden",
        archived_at: "2026-01-02T00:00:00Z",
        revision: 6,
        text_highlights: 2,
        private_notes: 1,
        task_links: 0,
        watchlist: 3,
      },
      error: null,
    });

    await expect(
      softDeleteAdminAct("11111111-1111-4111-8111-111111111111", 5, "Nur ausblenden"),
    ).resolves.toMatchObject({ revision: 6, text_highlights: 2, watchlist: 3 });
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_act_soft_delete", {
      p_act: "11111111-1111-4111-8111-111111111111",
      p_revision: 5,
      p_reason: "Nur ausblenden",
    });

    mocks.inner.mockResolvedValueOnce({
      data: { id: "11111111-1111-4111-8111-111111111111", deleted_at: null, revision: 7 },
      error: null,
    });
    await expect(
      restoreSoftDeletedAdminAct("11111111-1111-4111-8111-111111111111", 6),
    ).resolves.toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      deleted_at: null,
      revision: 7,
    });
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_act_soft_delete_restore", {
      p_act: "11111111-1111-4111-8111-111111111111",
      p_revision: 6,
    });
  });

  it("übergibt Keyset-Cursor und die gemeldete Seitengrenze statt Offset", async () => {
    const cursor = {
      title: "Testgesetz",
      id: "11111111-1111-4111-8111-111111111111",
    };
    mocks.inner.mockResolvedValueOnce({
      data: {
        total: 2,
        limit: 1,
        limit_cap: 50,
        next_cursor: null,
        items: [],
      },
      error: null,
    });
    await expect(getAdminActs("Test", 1, cursor)).resolves.toMatchObject({
      limit_cap: 50,
      next_cursor: null,
    });
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_acts", {
      p_query: "Test",
      p_limit: 1,
      p_cursor: cursor,
    });

    mocks.inner.mockResolvedValueOnce({
      data: { limit_cap: 200, next_cursor: { created_at: "2026-12-05T10:00:00Z" }, items: [] },
      error: null,
    });
    await expect(
      scanAdminHyphenation({
        reason: null,
        limit: 1,
        cursor,
        includeUnpublished: true,
      }),
    ).resolves.toMatchObject({ limit_cap: 200 });
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_hyphenation_scan", {
      p_limit: 1,
      p_include_unpublished: true,
      p_reason: null,
      p_cursor: cursor,
    });
  });

  it("liest die Warnzähler und depubliziert revisionsgebunden", async () => {
    mocks.inner.mockResolvedValueOnce({
      data: {
        links: 2,
        tenants: 1,
        questions: 1,
        comments: 1,
        proceedings: 1,
        provision_notes: 2,
        faction_notes: 1,
        text_highlights: 3,
        private_notes: 2,
        task_links: 1,
        watchlist: 4,
      },
      error: null,
    });
    await expect(getAdminActUsage("11111111-1111-4111-8111-111111111111")).resolves.toEqual({
      links: 2,
      tenants: 1,
      proceedings: 1,
      questions: 1,
      comments: 1,
      provision_notes: 2,
      faction_notes: 1,
      text_highlights: 3,
      private_notes: 2,
      task_links: 1,
      watchlist: 4,
    });
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_act_usage", {
      p_act: "11111111-1111-4111-8111-111111111111",
    });

    mocks.inner.mockResolvedValueOnce({ data: { is_published: false }, error: null });
    await unpublishAdminVersion("22222222-2222-4222-8222-222222222222", 4);
    expect(mocks.inner).toHaveBeenCalledWith("legal_corpus_admin_version_unpublish", {
      p_version: "22222222-2222-4222-8222-222222222222",
      p_revision: 4,
    });
  });
});
