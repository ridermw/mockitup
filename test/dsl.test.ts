import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tokenize, LexError } from '../src/dsl/lexer.js';
import { desugar, findDslBlock } from '../src/dsl/parse.js';
import { desugarPlan } from '../src/core/compile.js';
import { ROOT, compile, expectCode, template } from './helpers.js';

const FIXTURE = path.join(ROOT, 'skills', 'mockitup-plan', 'references', 'plan-template-dsl.md');
const dslTemplate = (): string => readFileSync(FIXTURE, 'utf8');

/** Applies string edits to the DSL fixture. Each search must match. */
function mutateDsl(...edits: [string, string][]): string {
  let src = dslTemplate();
  for (const [search, replacement] of edits) {
    if (!src.includes(search)) throw new Error(`mutateDsl: fixture does not contain ${JSON.stringify(search)}`);
    src = src.replace(search, () => replacement);
  }
  return src;
}

/** Returns the 1-based line number of the first fixture line that contains `needle`. */
function lineOf(src: string, needle: string): number {
  const i = src.split('\n').findIndex((l) => l.includes(needle));
  if (i < 0) throw new Error(`lineOf: ${needle} not found`);
  return i + 1;
}

function stripLines(sb: unknown): unknown {
  const copy = JSON.parse(JSON.stringify(sb));
  delete copy.meta.sourceFile;
  for (const w of copy.validation.warnings) delete w.line;
  return copy;
}

describe('dsl lexer', () => {
  it('splits words, strings, and symbols', () => {
    const toks = tokenize('service api "API" @ services : "Receives requests"');
    expect(toks.map((t) => `${t.kind}:${t.value}`)).toEqual([
      'word:service',
      'word:api',
      'string:API',
      'sym:@',
      'word:services',
      'sym::',
      'string:Receives requests',
    ]);
  });

  it('keeps hyphens inside identifiers and splits arrows', () => {
    expect(tokenize('eval-bench-->skill-store').map((t) => t.value)).toEqual(['eval-bench', '-->', 'skill-store']);
    expect(tokenize('flow a-b->c-d active').map((t) => t.value)).toEqual(['flow', 'a-b', '->', 'c-d', 'active']);
  });

  it('decodes escapes in strings and rejects an open string', () => {
    expect(tokenize('"say \\"hi\\""')[0].value).toBe('say "hi"');
    expect(() => tokenize('"open')).toThrow(LexError);
  });
});

describe('dsl block detection', () => {
  it('finds one block and reports missing fences and duplicates', () => {
    expect(findDslBlock(template()).block).toBeNull();
    expect(findDslBlock(dslTemplate()).block).not.toBeNull();
    const open = findDslBlock('# x\n\n```mockitup\nworld "A"\n');
    expect(open.diagnostics[0].code).toBe('E_DSL_SYNTAX');
    const dup = compile('```mockitup\nworld "A"\n```\n\n```mockitup\nworld "B"\n```\n');
    expectCode(dup, 'E_DSL_DUPLICATE', 'error');
    expect(dup.storyboard).toBeNull();
  });

  it('ignores a mockitup-system yaml fence', () => {
    expect(desugarPlan(template())).toBeNull();
  });
});

describe('dsl parity with yaml plans', () => {
  it('compiles the DSL template to the same storyboard as the YAML template', () => {
    const yamlResult = compile(template());
    const dslResult = compile(dslTemplate());
    expect(yamlResult.ok).toBe(true);
    expect(dslResult.ok).toBe(true);
    expect(stripLines(dslResult.storyboard)).toEqual(stripLines(yamlResult.storyboard));
  });

  it('maps warning lines back to the DSL source', () => {
    const src = dslTemplate();
    const r = compile(src);
    const lines = r.storyboard!.validation.warnings.map((w) => w.line);
    expect(lines).toContain(lineOf(src, 'metric "Request latency p95" = [UNMEASURED] (unmeasured)'));
    for (const d of r.diagnostics) expect(src.split('\n')[d.line! - 1]).toBeDefined();
  });

  it('compiles the hammer-dsl example to the same world as hammer-drafting', () => {
    const a = compile(readFileSync(path.join(ROOT, 'examples', 'hammer-drafting', 'plan.md'), 'utf8')).storyboard!;
    const dsl = compile(readFileSync(path.join(ROOT, 'examples', 'hammer-dsl', 'plan.md'), 'utf8'));
    expect(dsl.ok).toBe(true);
    const b = dsl.storyboard!;
    expect(b.validation.warnings.length).toBe(a.validation.warnings.length);
    const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((x, y) => x.id.localeCompare(y.id));
    expect(byId(b.scope.nodes)).toEqual(byId(a.scope.nodes));
    expect(b.scenes.map((s) => s.title)).toEqual(a.scenes.map((s) => s.title));
    expect(b.scenes.map((s) => s.script)).toEqual(a.scenes.map((s) => s.script));
    expect(b.scenes.map((s) => s.nodeStates)).toEqual(a.scenes.map((s) => s.nodeStates));
    expect(b.afterSummary).toEqual(a.afterSummary);
    expect(b.constraints).toEqual(a.constraints);
    expect(Object.keys(b.scenes[3].tooltips)).toContain('mcp-bridge');
    expect(b.scenes[4].view).toEqual({ explode: true, xray: true, style: null });
  });
});

describe('dsl truthfulness rules', () => {
  it('rejects a concrete metric without a source at the DSL line', () => {
    const src = mutateDsl([
      'metric "Request latency p95" = [UNMEASURED] (unmeasured)\n\nscene',
      'metric "Request latency p95" = 420 "ms" (observed)\n\nscene',
    ]);
    const [d] = expectCode(compile(src), 'E_METRIC_SOURCE', 'error');
    expect(d.line).toBe(lineOf(src, '= 420 "ms" (observed)'));
  });

  it('rejects a callout on an absent node', () => {
    const src = mutateDsl(['callout api "Writes block the request path" warning', 'callout worker "Not here yet" warning']);
    const [d] = expectCode(compile(src), 'E_CALLOUT_ABSENT', 'error');
    expect(d.line).toBe(lineOf(src, 'callout worker "Not here yet"'));
  });

  it('rejects an unknown flow endpoint', () => {
    const src = mutateDsl(['  flow api->worker active\n  callout worker', '  flow api->ghost active\n  callout worker']);
    expectCode(compile(src), 'E_UNKNOWN_REF', 'error');
  });

  it('rejects a verified overall status when the after status is planned', () => {
    expectCode(compile(mutateDsl(['status planned', 'status verified'])), 'E_OVERALL_VERIFIED', 'error');
  });

  it('rejects a verified overall status when the after status is observed', () => {
    const found = expectCode(compile(mutateDsl(['status planned', 'status verified'], ['after planned:', 'after observed:'])), 'E_OVERALL_VERIFIED', 'error');
    expect(found.map((d) => d.message).join('\n')).toMatch(/"## After" status is "observed"/);
  });

  it('gives an unlabeled flow a default label', () => {
    const r = compile(mutateDsl(['api    --> store  : "sync write"  data', 'api    --> store  data']));
    expect(r.errors).toEqual([]);
    expect(r.storyboard!.scope.flows.find((f) => f.id === 'api-store')?.label).toBe('api to store');
  });

  it('parses flows whose source id looks like a keyword', () => {
    const r = compile(
      mutateDsl([
        'storage store  "Store"  @ data      : "Persistent records"',
        'storage store  "Store"  @ data      : "Persistent records"\nservice status "Status" @ services\nstatus --> store : "poll" data',
      ]),
    );
    expect(r.errors).toEqual([]);
    expect(r.storyboard!.scope.flows.find((f) => f.id === 'status-store')).toMatchObject({ from: 'status', to: 'store', label: 'poll' });
    expect(r.storyboard!.meta.overallStatus).toBe('planned');
  });

  it('defaults a bare "after:" to planned', () => {
    const r = compile(mutateDsl(['after planned:', 'after:']));
    expect(r.errors).toEqual([]);
    expect(r.storyboard!.afterStatus).toBe('planned');
  });

  it('reports a missing section when the DSL omits it', () => {
    const src = mutateDsl(['constraints:', 'notes:']);
    const r = compile(src);
    expect(r.ok).toBe(false);
  });

  it('validates tooltip targets', () => {
    expectCode(compile(mutateDsl(['  state api=bottleneck\n', '  state api=bottleneck\n  tooltip ghost "No node"\n'])), 'E_UNKNOWN_REF', 'error');
    expectCode(compile(mutateDsl(['  state api=bottleneck\n', '  state api=bottleneck\n  tooltip worker "Absent"\n'])), 'E_CALLOUT_ABSENT', 'error');
  });

  it('reports syntax errors with the DSL line number', () => {
    const src = mutateDsl(['  state api=bottleneck\n', '  state api=bottleneck\n  wobble api\n']);
    const r = compile(src);
    const [d] = expectCode(r, 'E_DSL_SYNTAX', 'error');
    expect(d.line).toBe(lineOf(src, 'wobble api'));
    expect(r.storyboard).toBeNull();
  });
});

describe('dsl scene extensions', () => {
  it('stores tooltips and animate beats on the scene', () => {
    const src = mutateDsl([
      '  state api=bottleneck\n',
      '  state api=bottleneck\n  animate explode, xray, couriers\n  tooltip api "Holds the request until the write ends"\n',
    ]);
    const r = compile(src);
    expect(r.ok).toBe(true);
    const s = r.storyboard!.scenes[0];
    expect(s.tooltips).toEqual({ api: 'Holds the request until the write ends' });
    expect(s.view).toEqual({ explode: true, xray: true, style: 'anthropomorphic' });
    expect(r.storyboard!.scenes[1].view).toEqual({ explode: null, xray: null, style: null });
  });

  it('desugars to Markdown with the five required sections', () => {
    const out = desugar(findDslBlock(dslTemplate()).block!);
    expect(out.diagnostics).toEqual([]);
    for (const h of ['## Scope', '## Before', '## Sequence', '## After', '## Constraints']) expect(out.markdown).toContain(h);
  });
});
