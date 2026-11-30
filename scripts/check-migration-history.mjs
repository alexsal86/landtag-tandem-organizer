import { readdir, readFile } from 'node:fs/promises';

const directory = new URL('../supabase/migrations/', import.meta.url);
const versions = new Map();
const contents = new Map();
const errors = [];

for (const file of (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()) {
  const match = /^(\d{14})_.+\.sql$/.exec(file);
  if (!match) {
    errors.push(`Invalid migration filename: ${file}`);
    continue;
  }

  const [, version] = match;
  if (versions.has(version)) errors.push(`Duplicate migration version: ${versions.get(version)} and ${file}`);
  versions.set(version, file);

  const sql = await readFile(new URL(file, directory), 'utf8');
  if (contents.has(sql)) errors.push(`Identical migration SQL: ${contents.get(sql)} and ${file}`);
  contents.set(sql, file);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`Checked ${versions.size} migration filenames, versions, and SQL files.`);
}
