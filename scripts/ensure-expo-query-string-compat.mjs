import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const mobileRequire = createRequire(new URL('../apps/mobile/package.json', import.meta.url));
let expoRouter;
try {
  expoRouter = mobileRequire.resolve('expo-router/package.json');
} catch (error) {
  // Web-only installations do not install the mobile workspace.
  if (error.code === 'MODULE_NOT_FOUND') process.exit(0);
  throw error;
}

const requireFromRouter = createRequire(expoRouter);
const packageFile = requireFromRouter.resolve('query-string/package.json');
const { version } = JSON.parse(readFileSync(packageFile, 'utf8'));
if (!version.startsWith('7.')) process.exit(0);

const file = requireFromRouter.resolve('query-string');
const requireFromQueryString = createRequire(file);
if (typeof requireFromQueryString('decode-uri-component').default !== 'function') {
  throw new Error('query-string requires the patched decode-uri-component version.');
}
const original = "const decodeComponent = require('decode-uri-component');";
const patched = "const decodeComponent = require('decode-uri-component').default;";
const source = readFileSync(file, 'utf8');
if (source.includes(original)) {
  writeFileSync(file, source.replace(original, patched));
} else if (!source.includes(patched)) {
  throw new Error('Could not locate the query-string decoder import.');
}
