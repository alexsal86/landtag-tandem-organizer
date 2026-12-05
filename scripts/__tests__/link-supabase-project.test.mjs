import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkWithRetry } from '../link-supabase-project.mjs';

test('recovers from a transient Supabase 502 without repeating later SQL steps', async () => {
  let calls = 0;
  const delays = [];
  const status = await linkWithRetry({
    run: () => ++calls === 1 ? { status: 1, output: 'Unexpected error retrieving remote project status: error code: 502' } : { status: 0, output: 'Finished supabase link.' },
    wait: async delay => delays.push(delay),
  });
  assert.equal(status, 0);
  assert.equal(calls, 2);
  assert.deepEqual(delays, [5000]);
});

test('stops after three transient failures and preserves failure status', async () => {
  let calls = 0;
  const status = await linkWithRetry({ run: () => { calls++; return { status: 1, output: 'error code: 503' }; }, wait: async () => {} });
  assert.equal(status, 1);
  assert.equal(calls, 3);
});

test('does not retry permission, history or SQL errors', async () => {
  for (const output of ['error code: 401', 'error code: 403', 'Target history has unreviewed migration gaps', 'ERROR: relation does not exist (SQLSTATE 42P01)']) {
    let calls = 0;
    const status = await linkWithRetry({ run: () => { calls++; return { status: 1, output }; }, wait: async () => assert.fail('must not retry') });
    assert.equal(status, 1);
    assert.equal(calls, 1);
  }
});
