#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const inventoryPath = path.join(repoRoot, 'docs/dangerouslysetinnerhtml-inventory.md');
const inventory = fs.readFileSync(inventoryPath, 'utf8');

function findHtmlSinks(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith('.')) return [];
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return findHtmlSinks(file);
    if (!entry.isFile() || !/\.[cm]?[jt]sx?$/.test(entry.name)) return [];
    return fs.readFileSync(file, 'utf8').split(/\r?\n/).flatMap((line, index) =>
      line.includes('dangerouslySetInnerHTML') ? [`${file.split(path.sep).join('/')}:${index + 1}`] : [],
    );
  });
}

const sourceEntries = findHtmlSinks('src');

const docEntries = inventory
  .split(/\r?\n/)
  .filter((line) => line.startsWith('| `src/'))
  .map((line) => {
    const match = line.match(/^\| `([^`]+)` \| (\d+) \|/);
    if (!match) return null;
    return `${match[1]}:${match[2]}`;
  })
  .filter(Boolean);

const docSet = new Set(docEntries);
const sourceSet = new Set(sourceEntries);

const missingInDoc = sourceEntries.filter((entry) => !docSet.has(entry));
const staleInDoc = docEntries.filter((entry) => !sourceSet.has(entry));

if (missingInDoc.length || staleInDoc.length) {
  console.error('❌ dangerouslySetInnerHTML inventory drift detected.');
  if (missingInDoc.length) {
    console.error('Missing in docs/dangerouslysetinnerhtml-inventory.md:');
    for (const item of missingInDoc) console.error(` - ${item}`);
  }
  if (staleInDoc.length) {
    console.error('Stale entries in docs/dangerouslysetinnerhtml-inventory.md:');
    for (const item of staleInDoc) console.error(` - ${item}`);
  }
  process.exit(1);
}

console.log(`✅ dangerouslySetInnerHTML inventory is in sync (${sourceEntries.length} occurrences checked).`);
