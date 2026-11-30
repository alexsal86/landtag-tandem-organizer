import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const LEGACY_MIGRATIONS_DIR = 'supabase/legacy/migrations';
const ACTIVE_MIGRATIONS_DIR = 'supabase/migrations';
const BASELINE_FILE = '20261130110000_live_schema_baseline.sql';

export function readMigrationSources(root) {
  // Retain historical source attribution. The snapshot repeats those definitions.
  return [LEGACY_MIGRATIONS_DIR, ACTIVE_MIGRATIONS_DIR].flatMap(directory =>
    readdirSync(join(root, directory))
      .filter(file => file.endsWith('.sql') && file !== BASELINE_FILE)
      .sort()
      .map(file => ({
        file: `${directory}/${file}`,
        sql: readFileSync(join(root, directory, file), 'utf8'),
      })),
  );
}
