import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Finds the mockitup package root from both src/cli (tests, tsx) and dist (published CLI). */
export function packageRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    const pkg = path.join(dir, 'package.json');
    if (existsSync(pkg)) {
      try {
        if (JSON.parse(readFileSync(pkg, 'utf8')).name === 'mockitup') return dir;
      } catch {
        // keep searching
      }
    }
    dir = path.dirname(dir);
  }
  throw new Error('Cannot locate the mockitup package root.');
}

export function viewerDir(): string {
  return path.join(packageRoot(), 'dist', 'viewer');
}

export function templatePath(lexicon = false): string {
  return path.join(packageRoot(), 'skills', 'mockitup-plan', 'references', lexicon ? 'plan-template-dsl.md' : 'plan-template.md');
}
