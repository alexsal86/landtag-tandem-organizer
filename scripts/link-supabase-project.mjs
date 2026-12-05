import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Retry only a transient control-plane failure during linking. Never replay SQL
// or hide authentication, migration-history or schema errors behind retries.
export async function linkWithRetry({ run, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), report = () => {} }) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const result = run();
    report(result.output);
    if (result.status === 0) return 0;
    const transient = /error code:\s*(502|503|504)\b|ETIMEDOUT|ECONNRESET|Client\.Timeout exceeded/i.test(result.output);
    if (!transient || attempt === 3) return result.status || 1;
    report(`Supabase link: transient connection failure, retry ${attempt + 1}/3.\n`);
    await wait(attempt * 5000);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [workdir, projectRef] = process.argv.slice(2);
  if (!workdir || !projectRef) throw new Error('Usage: node scripts/link-supabase-project.mjs <workdir> <project-ref>');
  process.exitCode = await linkWithRetry({
    run: () => {
      const result = spawnSync('supabase', ['--workdir', workdir, 'link', '--project-ref', projectRef], { encoding: 'utf8' });
      return { status: result.status ?? 1, output: (result.stdout ?? '') + (result.stderr ?? '') + (result.error?.message ?? '') };
    },
    report: output => process.stdout.write(output),
  });
}
