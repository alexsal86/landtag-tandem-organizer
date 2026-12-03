import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../prepare-supabase-deploy.mjs', import.meta.url));
const approvedLate = '20261203140000';
const appliedThrough = '20261203910000';

async function validate(t, missing = [], newDatabase = false) {
  const dir = await mkdtemp(join(tmpdir(), 'supabase-deploy-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  const prepared = run('init', dir);
  assert.equal(prepared.status, 0, prepared.stderr);

  const files = await readdir(join(dir, 'supabase', 'migrations'));
  const applied = newDatabase ? [] : files
    .map(name => name.split('_')[0])
    .filter(version => version <= appliedThrough && !missing.includes(version));
  const history = join(dir, 'history.txt');
  await writeFile(history, ['Local | Remote | Time', ...applied.map(version => `${version} | ${version} | `)].join('\n'));
  return { result: run('validate', dir, history, String(newDatabase)), flagsFile: join(dir, 'db-push-flags') };
}

test('allows only the reviewed late RPC restoration to be included', async t => {
  const { result, flagsFile } = await validate(t, [approvedLate]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(await readFile(flagsFile, 'utf8'), '--include-all\n');
});

test('rejects other gaps even when the reviewed migration is pending', async t => {
  const { result, flagsFile } = await validate(t, [approvedLate, '20261203900000']);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unreviewed migration gaps: 20261203900000/);
  await assert.rejects(readFile(flagsFile), { code: 'ENOENT' });
});

test('leaves normal and new-database deployments in strict chronological mode', async t => {
  for (const emptyTarget of [false, true]) {
    const { result, flagsFile } = await validate(t, [], emptyTarget);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(await readFile(flagsFile, 'utf8'), '');
  }
});
