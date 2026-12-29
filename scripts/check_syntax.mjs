// Syntax-check every RALLYGON module by parsing it as an ES module (node --check on .mjs copies).
import { execFileSync } from 'node:child_process';
import { readdirSync, copyFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), 'rallygon-check-'));
let failed = 0, count = 0;

function walk(dir) {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, name.name);
    if (name.isDirectory()) walk(p);
    else if (name.name.endsWith('.js')) {
      count++;
      const tmpFile = join(tmp, `check-${count}.mjs`);
      copyFileSync(p, tmpFile);
      try {
        execFileSync(process.execPath, ['--check', tmpFile], { stdio: 'pipe' });
      } catch (e) {
        failed++;
        console.error(`FAIL ${p.replace(root, '')}`);
        console.error(String(e.stderr || e.message));
      }
    }
  }
}

walk(join(root, 'src'));
console.log(failed === 0 ? `OK — ${count} modules parsed` : `${failed}/${count} modules FAILED`);
process.exit(failed === 0 ? 0 : 1);
