import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const baseline = '20261130110000';
// This RPC restoration was merged after newer versions had already been deployed.
const allowedLateMigration = '20261203140000';
const source = new URL('../supabase/', import.meta.url);
const [mode, workdir, historyFile, newDatabase] = process.argv.slice(2);

if (!workdir || !['init', 'validate'].includes(mode)) {
  throw new Error('Usage: node scripts/prepare-supabase-deploy.mjs init <workdir> | validate <workdir> <migration-list> <true|false>');
}

const project = join(workdir, 'supabase');
const migrations = join(project, 'migrations');

if (mode === 'init') {
  const directory = new URL('migrations/', source);
  const files = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort();
  const versions = files.map(name => /^(\d{14})_.+\.sql$/.exec(name)?.[1]);
  if (versions[0] !== baseline || versions.some(version => !version) || new Set(versions).size !== versions.length) {
    throw new Error('The deployment migrations must start with the baseline and use unique versions.');
  }
  await mkdir(migrations, { recursive: true });
  if ((await readdir(migrations)).length) throw new Error('Use an empty staging directory.');
  await copyFile(new URL('config.toml', source), join(project, 'config.toml'));
  await Promise.all(files.map(name => copyFile(new URL(name, directory), join(migrations, name))));
}

if (mode === 'validate') {
  if (!historyFile || !['true', 'false'].includes(newDatabase)) throw new Error('Specify the migration list and whether this is a new database.');
  const lines = (await readFile(historyFile, 'utf8')).split(/\r?\n/);
  if (!lines.some(line => /^\s*Local\s*\|\s*Remote\s*\|/.test(line))) {
    throw new Error('Supabase did not return a migration history table.');
  }
  const remote = new Set();
  for (const line of lines) {
    if (!line.includes('|') || /^\s*Local\s*\|/.test(line) || /^\s*[-|+\s]+$/.test(line)) continue;
    const columns = /^\s*(\d{14})?\s*\|\s*(\d{14})?\s*\|/.exec(line);
    if (!columns) throw new Error('Unexpected row in Supabase migration history.');
    if (columns[2]) remote.add(columns[2]);
  }

  if (!remote.has(baseline) && (remote.size || newDatabase !== 'true')) {
    throw new Error('Baseline is missing from target history. Adopt it only after verifying the existing schema, or explicitly select a new empty database.');
  }

  const latestRemote = [...remote].sort().at(-1);
  const pendingBeforeRemote = latestRemote
    ? (await readdir(migrations)).map(name => /^(\d{14})_.+\.sql$/.exec(name)?.[1])
      .filter(version => version && version < latestRemote && !remote.has(version)).sort()
    : [];
  const unexpectedLate = pendingBeforeRemote.filter(version => version !== allowedLateMigration);
  if (unexpectedLate.length) {
    throw new Error(`Target history has unreviewed migration gaps: ${unexpectedLate.join(', ')}`);
  }

  const historic = [...remote].filter(version => version < baseline);
  if (historic.length) {
    const expected = (await readFile(new URL('legacy/versions.txt', source), 'utf8')).trim().split(/\r?\n/);
    if (historic.length !== expected.length || expected.some(version => !remote.has(version))) {
      throw new Error('Target history differs from the recorded legacy history. Review the differences before deploying.');
    }
    // Preserve CLI visibility of versions already recorded on the target.
    // Only generate these files after checking the entire historical version set.
    for (const version of historic) {
      await writeFile(join(migrations, `${version}_already_applied.sql`),
        '-- Existing target history entry. Never used for a new database.\nSELECT 1;\n', { flag: 'wx' });
    }
  }
  const includeAll = pendingBeforeRemote.includes(allowedLateMigration);
  await writeFile(join(workdir, 'db-push-flags'), includeAll ? '--include-all\n' : '');
  if (includeAll) console.log(`Including reviewed late migration ${allowedLateMigration}.`);
  console.log(`Validated target migration history (${remote.size} existing versions).`);
}
