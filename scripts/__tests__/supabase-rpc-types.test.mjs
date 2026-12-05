import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectRpcTypeReport, renderReport } from '../check-supabase-rpc-types.mjs';

function fixture(t, { functions = [], sources = {} }) {
  const root = mkdtempSync(join(tmpdir(), 'supabase-rpc-types-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path, source) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), source);
  };
  const entries = functions
    .map(entry => (Array.isArray(entry) ? `${entry[0]}: { Args: { ${entry[1]} }; Returns: string }` : `${entry}: { Args: {}; Returns: string }`))
    .join('; ');
  write(
    'src/integrations/supabase/types.ts',
    `export type Database = { public: { Tables: {}; Functions: { ${entries} }; Enums: {} } }`,
  );
  for (const [path, source] of Object.entries(sources)) write(path, source);
  return root;
}

test('meldet clientseitig aufgerufene RPCs ohne Typ-Eintrag', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: ['present_rpc'],
      sources: {
        'src/features/a.ts': `
          supabase.rpc("present_rpc");
          supabase.rpc("missing_rpc", { p_id: "1" });
          // supabase.rpc("comment_only")
          const text = "supabase.rpc('in_a_string')";
        `,
      },
    }),
  );
  assert.deepEqual(report.missing, ['missing_rpc']);
  assert.equal(report.calls.length, 2);
  assert.equal(report.unresolved.length, 0);
  assert.match(renderReport(report), /missing_rpc \(src\/features\/a\.ts:3\)/);
});

test('prueft nur den Functions-Block und akzeptiert Konstanten sowie Ternaere', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: ['const_rpc', 'left_rpc', 'right_rpc'],
      sources: {
        'src/features/b.tsx': `
          const CONST_RPC = "const_rpc";
          export const load = (readOnly: boolean) => {
            supabase.rpc(CONST_RPC, {});
            supabase.rpc(readOnly ? "left_rpc" : "right_rpc", {});
          };
        `,
      },
    }),
  );
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.referenced, ['const_rpc', 'left_rpc', 'right_rpc']);
  assert.equal(report.calls.length, 3);
  assert.match(renderReport(report), /3 RPC-Namen aus 3 Aufrufen/);
});

test('dynamische Namen gelten als ungeprueft statt als fehlend', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: [],
      sources: {
        'src/features/c.ts': `
          supabase.rpc(request.name, request.args);
          supabase.rpc(nameFromParameter(), {});
          supabase.rpc();
        `,
      },
    }),
  );
  assert.deepEqual(report.missing, []);
  assert.equal(report.unresolved.length, 3);
  assert.match(renderReport(report), /3 Aufruf\(e\) mit dynamischem Namen bleiben ungeprüft/);
});

test('meldet fehlende Pflichtargumente und akzeptiert optionale Args', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: [['save_note', 'p_tenant_id: string; p_content: string; p_pinned?: boolean']],
      sources: {
        'src/features/e.ts': `
          supabase.rpc("save_note", { p_tenant_id: "t", p_content: "c" });
          supabase.rpc("save_note", { p_tenant_id: "t" });
        `,
      },
    }),
  );
  assert.deepEqual(report.missingArguments, [
    { name: 'save_note', file: 'src/features/e.ts', line: 3, argument: 'p_content' },
  ]);
  assert.deepEqual(report.unknownArguments, []);
  assert.equal(report.argumentChecks, 2);
  assert.match(renderReport(report), /Fehlende Pflichtargumente bei supabase\.rpc/);
  assert.match(renderReport(report), /„p_content“ fehlt/);
});

test('unterscheidet unbekannte und falsch benannte Argumente', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: [['update_note', 'p_note_id: string; p_title: string']],
      sources: {
        'src/features/f.ts': `
          supabase.rpc("update_note", { p_note_id: "n", p_titel: "x" });
          supabase.rpc("update_note", { p_note_id: "n", p_title: "x", p_tenant: "t" });
        `,
      },
    }),
  );
  assert.deepEqual(report.misnamedArguments, [
    { name: 'update_note', file: 'src/features/f.ts', line: 2, argument: 'p_titel', suggestion: 'p_title' },
  ]);
  assert.deepEqual(report.unknownArguments, [
    { name: 'update_note', file: 'src/features/f.ts', line: 3, argument: 'p_tenant' },
  ]);
  // Der Tippfehler wird als falsch benannt gemeldet, nicht zusätzlich als fehlend.
  assert.deepEqual(report.missingArguments, []);
  assert.match(renderReport(report), /Falsch benannte Argumente bei supabase\.rpc/);
  assert.match(renderReport(report), /„p_titel“ statt „p_title“/);
  assert.match(renderReport(report), /Unbekannte Argumente bei supabase\.rpc/);
});

test('löst lokale Objekt-Konstanten und einfache Spreads statisch auf', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: [['list_notes', 'p_tenant_id: string; p_limit: number; p_cursor?: string']],
      sources: {
        'src/features/g.ts': `
          const filters = { p_tenant_id: "t" };
          const page = { ...filters, p_limit: 10 } satisfies Record<string, unknown>;
          export const load = (cursor?: string, request?: { args: object }) => {
            supabase.rpc("list_notes", { ...filters, p_limit: 10 });
            supabase.rpc("list_notes", page);
            supabase.rpc("list_notes", { ...page, ...(cursor ? { p_cursor: cursor } : {}) });
            supabase.rpc("list_notes", build());
            supabase.rpc("list_notes", request?.args);
          };
        `,
      },
    }),
  );
  // Literal, Konstante, Spread aus Konstante und bedingter Spread sind prüfbar.
  assert.equal(report.argumentChecks, 3);
  assert.deepEqual(report.missingArguments, []);
  assert.deepEqual(report.unknownArguments, []);
  // Aufruf-Ergebnis und Parameter-Objekt bleiben ungeprüft, ohne Fehlermeldung.
  assert.equal(report.unresolvedArguments.length, 2);
  assert.doesNotMatch(renderReport(report), /Fehlende Pflichtargumente/);
  assert.match(renderReport(report), /2 Aufruf\(e\) mit nicht statisch auflösbaren Argumenten/);
  assert.match(renderReport(report), /keine auflösbare lokale Objekt-Konstante/);
});

test('meldet fehlende Pflichtargumente auch in aufgelösten Konstanten', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: [['save_note', 'p_tenant_id: string; p_content: string']],
      sources: {
        'src/features/j.ts': `
          const args = { p_tenant_id: "t" };
          supabase.rpc("save_note", args);
        `,
      },
    }),
  );
  assert.deepEqual(report.missingArguments, [
    { name: 'save_note', file: 'src/features/j.ts', line: 3, argument: 'p_content' },
  ]);
  assert.match(renderReport(report), /„p_content“ fehlt/);
});

test('nähere Bindungen verdecken äußere Objekt-Konstanten ohne falschen Befund', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: [['list_notes', 'p_tenant_id: string; p_limit: number']],
      sources: {
        'src/features/i.ts': `
          const args = { p_tenant_id: "t", p_limit: 5 };
          export const withParameter = (args: unknown) => supabase.rpc("list_notes", args);
          export const withLocal = () => {
            let local = build();
            local = args;
            supabase.rpc("list_notes", local);
          };
          export const outer = () => supabase.rpc("list_notes", args);
        `,
      },
    }),
  );
  assert.deepEqual(report.missingArguments, []);
  assert.deepEqual(report.unknownArguments, []);
  // Parameter und `let` verdecken die äußere Konstante; nur der äußere Aufruf wird geprüft.
  assert.equal(report.argumentChecks, 1);
  assert.equal(report.unresolvedArguments.length, 2);
});

test('Baseline dokumentiert vorbestehende Abweichungen ohne neuen Befund', t => {
  const sources = {
    'src/features/h.ts': `supabase.rpc("birthday_rpc", { _contact_id: "c", _action: "x" });`,
  };
  const functions = [['birthday_rpc', '_contact_id: string']];
  const baseline = [
    { kind: 'unknown', rpc: 'birthday_rpc', file: 'src/features/h.ts', argument: '_action', reason: 'Produktentscheidung offen' },
  ];
  const known = collectRpcTypeReport(fixture(t, { functions, sources }), { baseline });
  assert.deepEqual(known.unknownArguments, []);
  assert.equal(known.knownArguments.length, 1);
  assert.deepEqual(known.staleBaseline, []);
  assert.match(renderReport(known), /Bekannte Abweichungen \(scripts\/supabase-rpc-args-baseline\.json, unverändert\)/);
  assert.match(renderReport(known), /Produktentscheidung offen/);

  const stale = collectRpcTypeReport(
    fixture(t, { functions, sources: { 'src/features/h.ts': `supabase.rpc("birthday_rpc", { _contact_id: "c" });` } }),
    { baseline },
  );
  assert.equal(stale.staleBaseline.length, 1);
  assert.match(renderReport(stale), /Baseline-Eintrag ohne aktuellen Befund/);
});

test('respektiert verschachtelte und mehrzeilige Aufrufe', t => {
  const report = collectRpcTypeReport(
    fixture(t, {
      functions: ['nested_rpc'],
      sources: {
        'src/features/d.ts': `
          await supabase
            .rpc(
              "nested_rpc",
              { p_tenant_id: "t" },
            )
            .abortSignal(signal);
        `,
      },
    }),
  );
  assert.deepEqual(report.missing, []);
  assert.deepEqual(report.calls, [{ name: 'nested_rpc', file: 'src/features/d.ts', line: 2 }]);
});
