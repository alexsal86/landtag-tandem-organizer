import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { applyLegalImport, prepareLegalImport } from "../flow";
import type { ExistingActSnapshot, RawArtifact } from "../types";
import { artifactOf } from "./helpers";

const SYNTHETIC_TEXT = `Synthetisches Schulgesetz
SynthSchG
In der Fassung der synthetischen Gesamtausgabe.
Inkrafttreten am 1. Januar 2026.
§ 1 Anwendungsbereich
(1) Dieses Gesetz gilt ausschließlich für Tests.
§ 2 Begriffe
(1) Begriffe sind synthetisch.`;

type RpcArgs = {
  p_dry_run: boolean;
  p_payload_hash: string;
  p_idempotency_key: string;
  p_change_kind: string;
};

const createRpc = () => {
  const calls: RpcArgs[] = [];
  const rpc = vi.fn(async (_fn: string, args: Record<string, unknown>) => {
    const typed = args as unknown as RpcArgs;
    calls.push(typed);
    const appliedCalls = calls.filter((call) => !call.p_dry_run).length;
    const idempotent = appliedCalls > 1;
    return {
      data: {
        status: idempotent ? "unchanged" : "create",
        applied: appliedCalls === 1,
        dry_run: typed.p_dry_run,
        idempotent,
        payload_hash: typed.p_payload_hash,
        idempotency_key: typed.p_idempotency_key,
        change_kind: typed.p_change_kind,
        run_id: "run-1",
        counts: { provisions: 2, conflicts: 0 },
        conflicts: [],
      },
      error: null,
    };
  });
  return { rpc, calls };
};

const dependencies = (rpc: ReturnType<typeof createRpc>["rpc"], overrides: Record<string, unknown> = {}) => ({
  rpc: rpc as never,
  fetch: vi.fn(async () => {
    throw new Error("Es darf kein Netzabruf stattfinden.");
  }),
  now: () => "2026-12-03T10:00:00.000Z",
  ...overrides,
});

describe("einheitlicher Importablauf", () => {
  it("erzeugt einen validierten Entwurf und führt nur einen Dry Run aus", async () => {
    const { rpc, calls } = createRpc();
    const result = await prepareLegalImport({ kind: "text", text: SYNTHETIC_TEXT }, dependencies(rpc));
    const preparation = result.preparations[0];

    expect(preparation.status).toBe("ready");
    expect(preparation.document?.format).toBe("legal-act-import");
    expect(preparation.document?.act.canonical_key).toMatch(/^[a-z0-9][a-z0-9._/-]{2,200}$/);
    expect(preparation.document?.provisions).toHaveLength(2);
    expect(preparation.preparedHash).toMatch(/^[0-9a-f]{64}$/);
    expect(preparation.outline.map((entry) => entry.label)).toEqual(["§ 1", "§ 2"]);
    expect(preparation.metadata.validFrom).toBe("2026-01-01");
    expect(preparation.provenance?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(preparation.provenance?.adapterVersion).toBe("1.0.0");
    expect(preparation.hints.some((hint) => hint.code === "source_review_required")).toBe(true);
    expect(preparation.confirmationCodes).toContain("identity_unchecked");

    expect(calls).toHaveLength(1);
    expect(calls[0].p_dry_run).toBe(true);
    expect(preparation.preview).toMatchObject({ applied: false, dry_run: true });
  });

  it("übernimmt erst nach Bestätigung, Prüfsumme und bestätigten Hinweisen", async () => {
    const { rpc, calls } = createRpc();
    const prepared = (await prepareLegalImport({ kind: "text", text: SYNTHETIC_TEXT }, dependencies(rpc))).preparations[0];

    await expect(
      applyLegalImport(prepared, {
        confirm: true,
        preparedHash: prepared.preparedHash as string,
        acknowledgedHints: [],
      }, { rpc: rpc as never }),
    ).rejects.toThrow(/zu bestätigen/);
    expect(calls.filter((call) => !call.p_dry_run)).toHaveLength(0);

    await expect(
      applyLegalImport(prepared, {
        confirm: true,
        preparedHash: "f".repeat(64),
        acknowledgedHints: prepared.confirmationCodes,
      }, { rpc: rpc as never }),
    ).rejects.toThrow(/geändert/);

    const applied = await applyLegalImport(
      prepared,
      {
        confirm: true,
        preparedHash: prepared.preparedHash as string,
        acknowledgedHints: prepared.confirmationCodes,
      },
      { rpc: rpc as never },
    );
    expect(applied.applied).toBe(true);
    expect(applied.status).toBe("create");
    expect(calls.filter((call) => !call.p_dry_run)).toHaveLength(1);

    const repeated = await applyLegalImport(
      prepared,
      {
        confirm: true,
        preparedHash: prepared.preparedHash as string,
        acknowledgedHints: prepared.confirmationCodes,
        idempotencyKey: prepared.preparedHash as string,
      },
      { rpc: rpc as never },
    );
    expect(repeated.idempotent).toBe(true);
    expect(repeated.applied).toBe(false);
  });

  it("veröffentlicht nichts allein durch Abruf oder Extraktion", async () => {
    const { rpc, calls } = createRpc();
    const preparation = (await prepareLegalImport({ kind: "text", text: SYNTHETIC_TEXT }, dependencies(rpc))).preparations[0];
    expect(preparation.preview).toMatchObject({ applied: false });
    expect(calls.every((call) => call.p_dry_run)).toBe(true);
  });

  it("kennzeichnet fehlende Pflichtangaben statt Werte zu erfinden", async () => {
    const { rpc } = createRpc();
    const preparation = (
      await prepareLegalImport(
        { kind: "text", text: "Synthetisches Testgesetz\n§ 1 Zweck\n(1) Wortlaut ohne Datum." },
        dependencies(rpc),
      )
    ).preparations[0];
    expect(preparation.status).toBe("needs_input");
    expect(preparation.document).toBeNull();
    expect(preparation.missingFields).toContain("valid_from");
    expect(preparation.hints.some((hint) => hint.code === "missing_valid_from")).toBe(true);
  });

  it("weist nicht unterstützte Formate verständlich ab", async () => {
    const { rpc } = createRpc();
    const preparation = (
      await prepareLegalImport(
        { kind: "file", fileName: "altes-dokument.rtf", bytes: new TextEncoder().encode("{\\rtf1 Test}") },
        dependencies(rpc),
      )
    ).preparations[0];
    expect(preparation.status).toBe("blocked");
    expect(preparation.blockedReason).toMatch(/Format|erkannt/);
  });

  it("ruft gesperrte Quellen nicht ab", async () => {
    const { rpc } = createRpc();
    const fetch = vi.fn();
    const preparation = (
      await prepareLegalImport(
        { kind: "url", url: "https://www.landesrecht-bw.de/bsbw/document/jlr-SchulGBW1983V60P41" },
        dependencies(rpc, { fetch }),
      )
    ).preparations[0];
    expect(preparation.status).toBe("blocked");
    expect(preparation.blockedReason).toMatch(/gesperrt/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("verlangt für allgemeine Webseiten eine ausdrückliche Entscheidung", async () => {
    const { rpc } = createRpc();
    const fetch = vi.fn();
    const preparation = (
      await prepareLegalImport({ kind: "url", url: "https://example.org/gesetz.html" }, dependencies(rpc, { fetch }))
    ).preparations[0];
    expect(preparation.status).toBe("blocked");
    expect(preparation.hints.some((hint) => hint.code === "generic_web_confirmation")).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("verarbeitet Gesetze im Internet und markiert die nicht amtliche konsolidierte Fassung", async () => {
    const { rpc } = createRpc();
    const xml = `<?xml version="1.0"?><dokumente>
      <norm><metadaten><jurabk>TestG</jurabk><titel>Synthetisches Testgesetz</titel><standangabe>Stand: 1. Januar 2026</standangabe></metadaten></norm>
      <norm><metadaten><enbez>§ 1</enbez><titel>Zweck</titel></metadaten><textdaten><text><Content><P>(1) Wortlaut.</P></Content></text></textdaten></norm>
    </dokumente>`;
    const fetch = vi.fn(async (): Promise<RawArtifact> => artifactOf(xml, {
      fileName: "xml.zip",
      mediaType: "application/xml",
      sourceUrl: "https://www.gesetze-im-internet.de/testg/xml.zip",
    }));
    const preparation = (
      await prepareLegalImport(
        { kind: "url", url: "https://www.gesetze-im-internet.de/testg/" },
        dependencies(rpc, { fetch }),
      )
    ).preparations[0];
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(preparation.source.sourceKey).toBe("gii");
    expect(preparation.metadata.jurisdiction).toBe("bund");
    expect(preparation.document?.version.version_kind).toBe("consolidated");
    expect(preparation.hints.some((hint) => hint.code === "gii_consolidated_source")).toBe(true);
    expect(preparation.hints.some((hint) => hint.code === "legal_as_of_from_standangabe" && hint.requiresConfirmation)).toBe(true);
  });

  it("validiert jeden Archiv-Eintrag getrennt", async () => {
    const { rpc } = createRpc();
    const zip = new JSZip();
    zip.file("a.txt", SYNTHETIC_TEXT);
    zip.file("b.txt", SYNTHETIC_TEXT.replace("Synthetisches Schulgesetz", "Synthetisches Zweitgesetz"));
    zip.file("hinweis.exe", "MZ");
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const result = await prepareLegalImport(
      { kind: "file", fileName: "sammlung.zip", bytes, mediaType: "application/zip" },
      dependencies(rpc),
    );
    expect(result.preparations).toHaveLength(2);
    expect(result.preparations.every((preparation) => preparation.document !== null)).toBe(true);
    expect(result.skipped.some((entry) => entry.name === "hinweis.exe")).toBe(true);
  });

  it("verarbeitet verschachtelte oder umbenannte Archive nicht", async () => {
    const { rpc } = createRpc();
    const inner = new JSZip();
    inner.file("gesetz.txt", SYNTHETIC_TEXT);
    const innerBytes = await inner.generateAsync({ type: "uint8array" });
    const zip = new JSZip();
    zip.file("gesetz.txt", SYNTHETIC_TEXT);
    zip.file("archiv.txt", innerBytes);
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const result = await prepareLegalImport(
      { kind: "file", fileName: "sammlung.zip", bytes, mediaType: "application/zip" },
      dependencies(rpc),
    );
    expect(result.preparations).toHaveLength(1);
    expect(result.skipped.some((entry) => entry.name === "archiv.txt" && entry.reason.includes("verschachtelt"))).toBe(true);
  });

  it("erkennt ein umbenanntes Archiv an seiner Signatur", async () => {
    const { rpc } = createRpc();
    const zip = new JSZip();
    zip.file("a.txt", SYNTHETIC_TEXT);
    zip.file("b.txt", SYNTHETIC_TEXT.replace("Synthetisches Schulgesetz", "Synthetisches Zweitgesetz"));
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const result = await prepareLegalImport(
      { kind: "file", fileName: "gesetz.txt", bytes, mediaType: "text/plain" },
      dependencies(rpc),
    );
    expect(result.preparations).toHaveLength(2);
    expect(result.preparations.every((preparation) => preparation.document !== null)).toBe(true);
  });

  it("erzwingt das Dokumentlimit auch bei aufgelösten Archiven", async () => {
    const { rpc } = createRpc();
    const zip = new JSZip();
    zip.file("a.txt", SYNTHETIC_TEXT);
    zip.file("b.txt", SYNTHETIC_TEXT.replace("Synthetisches Schulgesetz", "Synthetisches Zweitgesetz"));
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const result = await prepareLegalImport(
      { kind: "file", fileName: "sammlung.zip", bytes, mediaType: "application/zip" },
      { ...dependencies(rpc), maxArchiveDocuments: 1 },
    );
    expect(result.preparations).toHaveLength(1);
    expect(result.preparations[0].blockedReason).toMatch(/mehr als 1 Dokumente/);
    expect(result.preparations[0].document).toBeNull();
  });
});

describe("Identitätsprüfung", () => {
  it("erkennt neue Fassung, identischen Stand, andere Quelle und bloße Titelähnlichkeit", async () => {
    const { rpc } = createRpc();
    const first = (await prepareLegalImport({ kind: "text", text: SYNTHETIC_TEXT }, dependencies(rpc))).preparations[0];
    const document = first.document;
    expect(document).not.toBeNull();
    if (!document) return;

    const base: ExistingActSnapshot = {
      canonicalKey: document.act.canonical_key,
      jurisdiction: document.act.jurisdiction,
      title: document.act.title,
      shortTitle: document.act.short_title,
      officialAbbreviation: document.act.official_abbreviation ?? null,
      officialReference: null,
      externalIdentifiers: [],
      versions: [],
    };

    const newVersion = (
      await prepareLegalImport(
        { kind: "text", text: SYNTHETIC_TEXT },
        dependencies(rpc, {
          existingActs: [{
            ...base,
            versions: [{
              versionKind: "consolidated",
              versionLabel: "Alt",
              validFrom: "2020-01-01",
              validTo: "2025-12-31",
              contentHash: "b".repeat(64),
              sourceKey: "manual/upload",
              sourceDocumentId: null,
              isPublished: true,
            }],
          }],
        }),
      )
    ).preparations[0];
    expect(newVersion.identity?.kind).toBe("new_version");

    const sameSlot = (
      await prepareLegalImport(
        { kind: "text", text: SYNTHETIC_TEXT },
        dependencies(rpc, {
          existingActs: [{
            ...base,
            versions: [{
              versionKind: "consolidated",
              versionLabel: "Anders",
              validFrom: "2026-01-01",
              validTo: null,
              contentHash: "b".repeat(64),
              sourceKey: "manual/upload",
              sourceDocumentId: null,
              isPublished: true,
            }],
          }],
        }),
      )
    ).preparations[0];
    expect(sameSlot.identity?.kind).toBe("uncertain");
    expect(sameSlot.identity?.requiresConfirmation).toBe(true);

    const identical = (
      await prepareLegalImport(
        { kind: "text", text: SYNTHETIC_TEXT },
        dependencies(rpc, {
          existingActs: [{
            ...base,
            versions: [{
              versionKind: "consolidated",
              versionLabel: "Gleich",
              validFrom: "2026-01-01",
              validTo: null,
              contentHash: document.version.content_hash,
              sourceKey: "manual/upload",
              sourceDocumentId: null,
              isPublished: true,
            }],
          }],
        }),
      )
    ).preparations[0];
    expect(identical.identity?.kind).toBe("identical");

    const otherSource = (
      await prepareLegalImport(
        { kind: "text", text: SYNTHETIC_TEXT },
        dependencies(rpc, {
          existingActs: [{
            ...base,
            versions: [{
              versionKind: "consolidated",
              versionLabel: "Gleich",
              validFrom: "2026-01-01",
              validTo: null,
              contentHash: document.version.content_hash,
              sourceKey: "gii",
              sourceDocumentId: null,
              isPublished: true,
            }],
          }],
        }),
      )
    ).preparations[0];
    expect(otherSource.identity?.kind).toBe("same_version_other_source");

    const similarTitle = (
      await prepareLegalImport(
        { kind: "text", text: SYNTHETIC_TEXT },
        dependencies(rpc, {
          existingActs: [{
            ...base,
            canonicalKey: "de-land/anderer-schluessel/2026-01-01",
            versions: [],
          }],
        }),
      )
    ).preparations[0];
    expect(similarTitle.identity?.kind).toBe("potential_duplicate");
    expect(similarTitle.identity?.requiresConfirmation).toBe(true);
  });

  it("hält einen Konflikt der Import-RPC von der Übernahme fern", async () => {
    const rpc = vi.fn(async () => ({
      data: {
        status: "conflict",
        applied: false,
        dry_run: true,
        idempotent: false,
        conflicts: [{ code: "published_version_conflict", message: "Veröffentlichte Fassung bleibt unveränderlich." }],
      },
      error: null,
    }));
    const preparation = (
      await prepareLegalImport({ kind: "text", text: SYNTHETIC_TEXT }, dependencies(rpc as never))
    ).preparations[0];
    expect(preparation.status).toBe("blocked");
    expect(preparation.blockedReason).toMatch(/unveränderlich/);
    await expect(
      applyLegalImport(preparation, {
        confirm: true,
        preparedHash: preparation.preparedHash ?? "0".repeat(64),
        acknowledgedHints: preparation.confirmationCodes,
      }, { rpc: rpc as never }),
    ).rejects.toThrow(/nicht übernahmebereit/);
  });
});
