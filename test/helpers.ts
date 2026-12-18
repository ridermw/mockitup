import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { compilePlan, type CompileOptions, type Diagnostic, type PlanCompileResult } from '../src/core/index.js';
import type { IO } from '../src/cli/commands.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TEMPLATE_PATH = path.join(ROOT, 'skills', 'mockitup-plan', 'references', 'plan-template.md');
export const EXAMPLE_PLANS = ['disk-cleanup-cli', 'hammer-drafting', 'hammer-couriers', 'hammer-specimen', 'hammer-dsl', 'pocket-arcade-decompile'].map((name) =>
  path.join(ROOT, 'examples', name, 'plan.md'),
);

export function template(): string {
  return readFileSync(TEMPLATE_PATH, 'utf8');
}

export type Edit = [search: string | RegExp, replacement: string];

/** Applies edits to the template. Each string search must match, so a stale edit fails loudly instead of silently testing nothing. */
export function mutate(...edits: Edit[]): string {
  let src = template();
  for (const [search, replacement] of edits) {
    if (typeof search === 'string') {
      if (!src.includes(search)) throw new Error(`mutate: template does not contain ${JSON.stringify(search)}`);
    } else if (!search.test(src)) {
      throw new Error(`mutate: template does not match ${search}`);
    }
    src = src.replace(search, () => replacement);
  }
  return src;
}

export function compile(source: string, options: CompileOptions = {}): PlanCompileResult {
  return compilePlan(source, options);
}

export function findCode(result: PlanCompileResult, code: string): Diagnostic[] {
  return result.diagnostics.filter((d) => d.code === code);
}

/** Asserts that `code` was reported with the given severity and returns the matching diagnostics. */
export function expectCode(result: PlanCompileResult, code: string, severity: 'error' | 'warning'): Diagnostic[] {
  const found = findCode(result, code);
  expect(found, `expected ${code}; got ${JSON.stringify(result.diagnostics.map((d) => d.code))}`).not.toHaveLength(0);
  for (const d of found) expect(d.severity).toBe(severity);
  if (severity === 'error') expect(result.ok).toBe(false);
  return found;
}

export function captureIO(): IO & { outs: string[]; errs: string[]; text: () => string } {
  const outs: string[] = [];
  const errs: string[] = [];
  return {
    outs,
    errs,
    out: (s) => outs.push(s),
    err: (s) => errs.push(s),
    text: () => [...outs, ...errs].join('\n'),
  };
}
