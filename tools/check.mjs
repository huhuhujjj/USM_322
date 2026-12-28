import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');

function walk(dir) {
  return readdirSync(dir).flatMap(name => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : (full.endsWith('.js') ? [full] : []);
  }).sort();
}

let failed = 0;
// Vendored jsQR is a browser UMD script, not an ES module; events-test verifies its decoder.
const files = walk(SRC).filter(f => !f.endsWith('main.js') && !relative(SRC,f).replaceAll('\\','/').startsWith('vendor/'));

for (const file of files) {
  try {
    await import(pathToFileURL(file).href);
    console.log('OK   ' + relative(ROOT, file));
  } catch (error) {
    failed++;
    console.error('FAIL ' + relative(ROOT, file) + ' -> ' + error.message);
  }
}

console.log('\nChecked ' + files.length + ' ES modules, ' + failed + ' failed.');
process.exit(failed ? 1 : 0);
