import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatDiagnostic } from '../src/core/index.js';
import { EXAMPLE_PLANS, TEMPLATE_PATH, compile, expectCode, findCode, mutate, template } from './helpers.js';

const BEFORE_METRIC = '- { label: "Request latency p95", value: "[UNMEASURED]", status: unmeasured }';
const SCENE1_CALLOUT = '  - { target: api, text: "Writes block the request path", severity: warning }';
const AFTER_STATUS = 'status: planned # must match every phase: after scene';

describe('valid plans', () => {
  it('template compiles with 0 errors and only the expected warnings', () => {
    const r = compile(template(), { planPath: TEMPLATE_PATH });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.storyboard).not.toBeNull();
    expect(r.warnings.map((w) => w.code)).toEqual(['W_UNMEASURED', 'W_UNMEASURED']);
  });

  it.each(EXAMPLE_PLANS.map((p) => [path.basename(path.dirname(p)), p]))('example %s compiles with 0 errors', (_name, p) => {
    const r = compile(readFileSync(p, 'utf8'), { planPath: p });
    expect(r.errors).toEqual([]);
    expect(r.storyboard?.scenes.length).toBeGreaterThanOrEqual(2);
  });

  it('diagnostics carry line numbers and sections', () => {
    const r = compile(template());
    const unmeasured = findCode(r, 'W_UNMEASURED');
    expect(unmeasured.map((d) => d.line)).toEqual([42, 102]);
    expect(unmeasured.map((d) => d.section)).toEqual(['Before', 'Sequence']);
  });

  it('formatDiagnostic renders file:line, severity, and code', () => {
    const r = compile(mutate(['mockitup: 1', 'mockitup: 2']));
    const d = findCode(r, 'E_SCHEMA_VERSION')[0];
    expect(formatDiagnostic(d, 'plan.md')).toMatch(/^plan\.md:2 {2}error {4}\[E_SCHEMA_VERSION\] /);
    expect(formatDiagnostic({ severity: 'warning', code: 'W_X', message: 'm' })).toBe('plan.md  warning  [W_X] m');
  });

  it('diagnostics are sorted by line', () => {
    const r = compile(mutate(['mockitup: 1', 'mockitup: 2'], ['### Scene 2: Add the worker', '### Add the worker']));
    const lines = r.errors.map((d) => d.line ?? Infinity);
    expect([...lines].sort((a, b) => a - b)).toEqual(lines);
  });
});

describe('frontmatter errors', () => {
  it('E_FRONTMATTER_MISSING', () => {
    const r = compile(template().replace(/^---\n[\s\S]*?\n---\n/, ''));
    expect(expectCode(r, 'E_FRONTMATTER_MISSING', 'error')[0].line).toBe(1);
  });

  it('E_YAML_PARSE in frontmatter points at the bad line', () => {
    const r = compile(mutate(['title: "Replace Me: System Name"', 'title: [unclosed']));
    const d = expectCode(r, 'E_YAML_PARSE', 'error')[0];
    expect(d.section).toBe('frontmatter');
    expect(d.line).toBeGreaterThanOrEqual(3);
  });

  it('E_YAML_PARSE in a scene block', () => {
    const r = compile(mutate(['node_states: { api: bottleneck }', 'node_states: { api: bottleneck']));
    expect(expectCode(r, 'E_YAML_PARSE', 'error')[0].section).toBe('Sequence');
  });

  it('E_SCHEMA_VERSION for unsupported version', () => {
    const r = compile(mutate(['mockitup: 1', 'mockitup: 2']));
    expect(expectCode(r, 'E_SCHEMA_VERSION', 'error')[0].line).toBe(2);
  });

  it('E_SCHEMA_VERSION when the version is missing', () => {
    expectCode(compile(mutate(['mockitup: 1\n', ''])), 'E_SCHEMA_VERSION', 'error');
  });

  it('E_FRONTMATTER_INVALID for a bad enum value', () => {
    const r = compile(mutate(['overall_status: planned', 'overall_status: maybe']));
    expect(expectCode(r, 'E_FRONTMATTER_INVALID', 'error')[0].line).toBe(5);
  });

  it('E_FRONTMATTER_INVALID for an unknown key and a missing title', () => {
    const r = compile(mutate(['title: "Replace Me: System Name"', 'headline: "x"']));
    const found = expectCode(r, 'E_FRONTMATTER_INVALID', 'error');
    expect(found.map((d) => d.message).join(' ')).toMatch(/title/);
    expect(found.find((d) => /headline/.test(d.message))?.line).toBe(3);
  });
});

describe('section errors', () => {
  it('E_SECTION_MISSING', () => {
    const r = compile(mutate(['## Constraints', '## Notes']));
    expect(expectCode(r, 'E_SECTION_MISSING', 'error')[0].section).toBe('Constraints');
  });

  it('E_SECTION_DUPLICATE', () => {
    const src = template() + '\n## Constraints\n\n- Duplicate\n';
    const d = expectCode(compile(src), 'E_SECTION_DUPLICATE', 'error')[0];
    expect(d.line).toBe(128);
  });

  it('section matching is case-insensitive', () => {
    expect(compile(mutate(['## Constraints', '## constraints'])).ok).toBe(true);
  });
});

describe('scope errors', () => {
  it('E_SYSTEM_MISSING', () => {
    const r = compile(mutate(['```yaml mockitup-system', '```yaml']));
    expect(expectCode(r, 'E_SYSTEM_MISSING', 'error')[0].line).toBe(11);
  });

  it('E_BLOCK_DUPLICATE for a second system block', () => {
    const r = compile(mutate(['## Before', '```yaml mockitup-system\nlayers: []\n```\n\n## Before']));
    expect(expectCode(r, 'E_BLOCK_DUPLICATE', 'error')[0].section).toBe('Scope');
  });

  it('E_BLOCK_DUPLICATE for a second metrics block', () => {
    const r = compile(mutate(['## Sequence', '```yaml mockitup-metrics\n[]\n```\n\n## Sequence']));
    expect(expectCode(r, 'E_BLOCK_DUPLICATE', 'error')[0].section).toBe('Before');
  });

  it('E_BLOCK_DUPLICATE for a second scene block and a second after block', () => {
    const scene = compile(mutate(['The API writes to the store', '```yaml mockitup-scene\nid: x\n```\n\nThe API writes to the store']));
    expect(expectCode(scene, 'E_BLOCK_DUPLICATE', 'error')[0].section).toBe('Sequence');
    const after = compile(mutate(['Describe the end state', '```yaml mockitup-after\nstatus: planned\n```\n\nDescribe the end state']));
    expect(expectCode(after, 'E_BLOCK_DUPLICATE', 'error')[0].section).toBe('After');
  });

  it('E_SYSTEM_INVALID for a bad node type, with the line of the field', () => {
    const r = compile(mutate(['layer: interface, type: actor', 'layer: interface, type: robot']));
    const d = expectCode(r, 'E_SYSTEM_INVALID', 'error')[0];
    expect(d.message).toMatch(/nodes\[0\]\.type/);
    expect(d.line).toBe(24);
  });

  it('E_SYSTEM_INVALID for a non-kebab id and unknown fields', () => {
    const r = compile(mutate(['{ id: store, label: "Store"', '{ id: Store_DB, colour: red, label: "Store"']));
    const found = expectCode(r, 'E_SYSTEM_INVALID', 'error');
    expect(found.some((d) => /kebab-case/.test(d.message))).toBe(true);
    expect(found.find((d) => /colour/.test(d.message))?.line).toBe(27);
  });

  it('E_SYSTEM_EMPTY for zero layers', () => {
    const r = compile(mutate([/layers:\n(?: {2}- .*\n){3}/, 'layers: []\n']));
    expect(expectCode(r, 'E_SYSTEM_EMPTY', 'error')[0].message).toMatch(/layers/);
  });

  it('E_SYSTEM_EMPTY for missing nodes', () => {
    const r = compile(mutate([/nodes:\n(?: {2}- .*\n){4}/, '']));
    expect(expectCode(r, 'E_SYSTEM_EMPTY', 'error')[0].message).toMatch(/nodes/);
  });

  it('E_GROUP_EMPTY', () => {
    const r = compile(mutate(['members: [api, worker]', 'members: []']));
    expect(expectCode(r, 'E_GROUP_EMPTY', 'error')[0].line).toBe(29);
  });

  it('E_DUPLICATE_ID for flow ids', () => {
    const r = compile(mutate(['id: worker-store', 'id: api-store']));
    expect(expectCode(r, 'E_DUPLICATE_ID', 'error')[0].section).toBe('Scope');
  });

  it('E_DUPLICATE_ID across the shared node/flow/group namespace', () => {
    const r = compile(mutate(['{ id: backend, label: "Backend"', '{ id: api, label: "Backend"']));
    expect(expectCode(r, 'E_DUPLICATE_ID', 'error')[0].message).toMatch(/node and a group/);
  });

  it('E_DUPLICATE_ID for layers', () => {
    const r = compile(mutate(['{ id: services, label: "Services", order: 1 }', '{ id: data, label: "Services", order: 1 }']));
    expect(expectCode(r, 'E_DUPLICATE_ID', 'error')[0].message).toMatch(/layer id "data"/);
  });

  it('E_DUPLICATE_ID for scene ids', () => {
    const r = compile(mutate(['id: end-state', 'id: baseline']));
    const d = expectCode(r, 'E_DUPLICATE_ID', 'error')[0];
    expect(d.section).toBe('Sequence');
    expect(d.line).toBe(93);
  });

  it('E_UNKNOWN_REF for an unknown layer', () => {
    const r = compile(mutate(['layer: data, type: storage', 'layer: basement, type: storage']));
    expect(expectCode(r, 'E_UNKNOWN_REF', 'error')[0].line).toBe(27);
  });

  it('E_UNKNOWN_REF for an unknown flow endpoint and group member', () => {
    const r = compile(mutate(['from: worker, to: store', 'from: worker, to: cache'], ['members: [api, worker]', 'members: [api, ghost]']));
    const msgs = expectCode(r, 'E_UNKNOWN_REF', 'error').map((d) => d.message);
    expect(msgs.some((m) => /Flow "worker-store" references unknown node "cache"/.test(m))).toBe(true);
    expect(msgs.some((m) => /Group "backend" references unknown node "ghost"/.test(m))).toBe(true);
  });

  it('E_UNKNOWN_REF for scene node_states, flow_states, camera focus, and callout targets', () => {
    const r = compile(
      mutate(
        ['node_states: { api: bottleneck }', 'node_states: { api: bottleneck, ghost: active }\ncamera: { preset: focus, focus_nodes: [phantom] }'],
        ['flow_states: { user-api: active, api-store: bottleneck }', 'flow_states: { user-api: active, nowhere: active }'],
        [SCENE1_CALLOUT, SCENE1_CALLOUT + '\n  - { target: mystery, text: "x" }'],
      ),
    );
    const msgs = expectCode(r, 'E_UNKNOWN_REF', 'error').map((d) => d.message).join('\n');
    expect(msgs).toMatch(/node_states references unknown node "ghost"/);
    expect(msgs).toMatch(/flow_states references unknown flow "nowhere"/);
    expect(msgs).toMatch(/focus_nodes references unknown node "phantom"/);
    expect(msgs).toMatch(/callout targets unknown id "mystery"/);
  });
});

describe('callout errors', () => {
  it('E_CALLOUT_ABSENT for an absent node', () => {
    const r = compile(mutate([SCENE1_CALLOUT, '  - { target: worker, text: "Not built yet" }']));
    const d = expectCode(r, 'E_CALLOUT_ABSENT', 'error')[0];
    expect(d.line).toBe(57);
    expect(d.message).toMatch(/Scene 1/);
  });

  it('E_CALLOUT_ABSENT for a hidden flow', () => {
    const r = compile(mutate([SCENE1_CALLOUT, '  - { target: api-worker, text: "No job yet" }']));
    expect(expectCode(r, 'E_CALLOUT_ABSENT', 'error')[0].message).toMatch(/flow "api-worker"/);
  });

  it('E_CALLOUT_ABSENT for a group whose members are all absent', () => {
    const r = compile(mutate(['members: [api, worker]', 'members: [worker]'], [SCENE1_CALLOUT, '  - { target: backend, text: "x" }']));
    expect(expectCode(r, 'E_CALLOUT_ABSENT', 'error')[0].message).toMatch(/group "backend"/);
  });

  it('a callout on a node made absent by auto-promotion of removed errors in the next scene', () => {
    const r = compile(
      mutate(['node_states: { api: active, worker: added }', 'node_states: { api: active, worker: added, user: removed }'], [
        '  - { target: backend, text: "Writes leave the request path", severity: change }',
        '  - { target: user, text: "Gone" }',
      ]),
    );
    const d = expectCode(r, 'E_CALLOUT_ABSENT', 'error');
    expect(d.every((x) => /Scene 3/.test(x.message))).toBe(true);
  });
});

describe('metric errors', () => {
  it('E_METRICS_INVALID for a malformed metric', () => {
    const r = compile(mutate([BEFORE_METRIC, '- { value: "12", status: observed, source: "log" }']));
    expect(expectCode(r, 'E_METRICS_INVALID', 'error')[0].section).toBe('Before');
  });

  it('E_METRICS_INVALID when the block is not a list', () => {
    const r = compile(mutate([BEFORE_METRIC, 'label: oops']));
    expectCode(r, 'E_METRICS_INVALID', 'error');
  });

  it('E_METRIC_SOURCE when a concrete baseline value has no source', () => {
    const r = compile(mutate([BEFORE_METRIC, '- { label: "Latency", value: 120, unit: ms, status: observed }']));
    const d = expectCode(r, 'E_METRIC_SOURCE', 'error')[0];
    expect(d.line).toBe(42);
    expect(d.section).toBe('Before');
  });

  it('E_METRIC_SOURCE when the source is an empty or blank string', () => {
    for (const source of ['""', '"   "']) {
      const r = compile(mutate([BEFORE_METRIC, `- { label: "Latency", value: "120", status: observed, source: ${source} }`]));
      expectCode(r, 'E_METRIC_SOURCE', 'error');
    }
  });

  it('E_METRIC_SOURCE in a scene metric', () => {
    const r = compile(
      mutate(['metrics:\n  - { label: "Request latency p95", value: "[UNMEASURED]", status: unmeasured }', 'metrics:\n  - { label: "Request latency p95", value: "80 ms", status: planned }']),
    );
    const d = expectCode(r, 'E_METRIC_SOURCE', 'error')[0];
    expect(d.section).toBe('Sequence');
    expect(d.line).toBe(102);
  });

  it('a concrete metric with a source is accepted', () => {
    const r = compile(mutate([BEFORE_METRIC, '- { label: "Latency", value: 120, unit: ms, status: observed, source: "load test 2026-12-01" }']));
    expect(r.errors).toEqual([]);
  });

  it('E_METRIC_UNMEASURED_STATUS when [UNMEASURED] has a non-unmeasured status', () => {
    const r = compile(mutate([BEFORE_METRIC, '- { label: "Latency", value: "[UNMEASURED]", status: observed }']));
    expect(expectCode(r, 'E_METRIC_UNMEASURED_STATUS', 'error')[0].line).toBe(42);
    expectCode(r, 'W_UNMEASURED', 'warning');
  });

  it('E_METRIC_UNMEASURED_STATUS when status is unmeasured but the value is concrete', () => {
    const r = compile(mutate([BEFORE_METRIC, '- { label: "Latency", value: 120, status: unmeasured, source: "x" }']));
    expectCode(r, 'E_METRIC_UNMEASURED_STATUS', 'error');
  });

  it('metric checks still run when the system block is invalid', () => {
    const r = compile(
      mutate(
        ['layer: interface, type: actor', 'layer: interface, type: robot'],
        ['metrics:\n  - { label: "Request latency p95", value: "[UNMEASURED]", status: unmeasured }', 'metrics:\n  - { label: "L", value: 5, status: planned }'],
      ),
    );
    expectCode(r, 'E_SYSTEM_INVALID', 'error');
    expectCode(r, 'E_METRIC_SOURCE', 'error');
  });
});

describe('overall_status: verified gate', () => {
  it('E_OVERALL_VERIFIED when After status and after scenes are planned and metrics are unmeasured', () => {
    const r = compile(mutate(['overall_status: planned', 'overall_status: verified']));
    const found = expectCode(r, 'E_OVERALL_VERIFIED', 'error');
    const msgs = found.map((d) => d.message).join('\n');
    expect(msgs).toMatch(/"## After" status is "planned"/);
    expect(msgs).toMatch(/Scene 3 \(phase: after\) is "planned"/);
    expect(msgs).toMatch(/2 metric\(s\) are \[UNMEASURED\]/);
    expect(found.find((d) => /After/.test(d.message))?.line).toBe(5);
  });

  it('E_OVERALL_VERIFIED only for unmeasured metrics once claims are verified', () => {
    const r = compile(
      mutate(['overall_status: planned', 'overall_status: verified'], ['id: end-state\nphase: after\nclaim_status: planned', 'id: end-state\nphase: after\nclaim_status: verified'], [AFTER_STATUS, 'status: verified']),
    );
    const found = expectCode(r, 'E_OVERALL_VERIFIED', 'error');
    expect(found).toHaveLength(1);
    expect(found[0].message).toMatch(/UNMEASURED/);
  });

  it('a fully verified plan passes', () => {
    const measured = '{ label: "Request latency p95", value: 40, unit: ms, status: verified, source: "bench run 12" }';
    const r = compile(
      mutate(
        ['overall_status: planned', 'overall_status: verified'],
        ['id: end-state\nphase: after\nclaim_status: planned', 'id: end-state\nphase: after\nclaim_status: verified'],
        [AFTER_STATUS, 'status: verified'],
        [BEFORE_METRIC, `- ${measured}`],
        ['  - { label: "Request latency p95", value: "[UNMEASURED]", status: unmeasured }', `  - ${measured}`],
      ),
    );
    expect(r.errors).toEqual([]);
    expect(r.storyboard?.meta.overallStatus).toBe('verified');
    expect(r.storyboard?.validation.unmeasuredCount).toBe(0);
  });
});

describe('sequence errors', () => {
  it('E_SCENES_TOO_FEW', () => {
    const r = compile(mutate([/### Scene 2:[\s\S]*?(?=## After)/, ''], ['phase: before', 'phase: after'], ['claim_status: observed', 'claim_status: planned']));
    const d = expectCode(r, 'E_SCENES_TOO_FEW', 'error')[0];
    expect(d.line).toBe(45);
    expect(d.message).toMatch(/found 1/);
  });

  it('E_SCENE_HEADING', () => {
    const r = compile(mutate(['### Scene 2: Add the worker', '### Add the worker']));
    expect(expectCode(r, 'E_SCENE_HEADING', 'error')[0].line).toBe(69);
  });

  it('E_SCENE_BLOCK_MISSING', () => {
    const r = compile(mutate(['```yaml mockitup-scene\nid: add-worker', '```yaml\nid: add-worker']));
    expect(expectCode(r, 'E_SCENE_BLOCK_MISSING', 'error')[0].line).toBe(69);
  });

  it('E_SCENE_SCRIPT_EMPTY', () => {
    const r = compile(mutate(['We add a worker. The API hands the write to the worker as a job and answers the user at once.\n', '']));
    expect(expectCode(r, 'E_SCENE_SCRIPT_EMPTY', 'error')[0].line).toBe(69);
  });

  it('E_SCENE_CLAIM_MISSING reports only the missing claim, not a schema error', () => {
    const r = compile(mutate(['claim_status: observed\n', '']));
    expect(expectCode(r, 'E_SCENE_CLAIM_MISSING', 'error')[0].line).toBe(49);
    expect(findCode(r, 'E_SCENE_INVALID')).toEqual([]);
  });

  it('E_SCENE_CLAIM_INVALID', () => {
    const r = compile(mutate(['claim_status: observed', 'claim_status: guessed']));
    expect(expectCode(r, 'E_SCENE_CLAIM_INVALID', 'error')[0].line).toBe(52);
  });

  it('E_SCENE_INVALID for a bad phase, a negative duration, and an unknown field', () => {
    const r = compile(mutate(['id: baseline\nphase: before', 'id: baseline\nphase: during\nmood: calm'], ['duration_sec: 10\nnode_states: { api: active, worker: added }', 'duration_sec: -1\nnode_states: { api: active, worker: added }']));
    const msgs = expectCode(r, 'E_SCENE_INVALID', 'error').map((d) => d.message).join('\n');
    expect(msgs).toMatch(/Scene 1 mockitup-scene: "phase"/);
    expect(msgs).toMatch(/mood/);
    expect(msgs).toMatch(/Scene 2 mockitup-scene: "duration_sec"/);
    const lineOf = (re: RegExp) => findCode(r, 'E_SCENE_INVALID').find((d) => re.test(d.message))?.line;
    expect(lineOf(/"phase"/)).toBe(51);
    expect(lineOf(/mood/)).toBe(52);
    expect(lineOf(/duration_sec/)).toBe(76);
  });

  it('E_SCENE_INVALID for an unknown node state', () => {
    const r = compile(mutate(['node_states: { api: bottleneck }', 'node_states: { api: exploding }']));
    expectCode(r, 'E_SCENE_INVALID', 'error');
  });

  it('E_SCENE_PHASE_MISSING_BEFORE', () => {
    const r = compile(mutate(['phase: before', 'phase: transition']));
    expect(expectCode(r, 'E_SCENE_PHASE_MISSING_BEFORE', 'error')[0].line).toBe(45);
  });

  it('E_SCENE_PHASE_MISSING_AFTER', () => {
    const r = compile(mutate(['phase: after', 'phase: transition']));
    expectCode(r, 'E_SCENE_PHASE_MISSING_AFTER', 'error');
  });

  it('E_SCENE_PHASE_ORDER', () => {
    const r = compile(mutate(['id: add-worker\nphase: transition', 'id: add-worker\nphase: after'], ['id: end-state\nphase: after', 'id: end-state\nphase: transition']));
    const d = expectCode(r, 'E_SCENE_PHASE_ORDER', 'error')[0];
    expect(d.line).toBe(90);
  });
});

describe('after errors', () => {
  it('E_AFTER_MISSING', () => {
    const r = compile(mutate(['```yaml mockitup-after', '```yaml']));
    expect(expectCode(r, 'E_AFTER_MISSING', 'error')[0].line).toBe(112);
  });

  it('E_AFTER_INVALID', () => {
    const r = compile(mutate([AFTER_STATUS, 'status: done']));
    expect(expectCode(r, 'E_AFTER_INVALID', 'error')[0].line).toBe(115);
  });

  it('E_AFTER_CRITERIA_EMPTY for an empty list', () => {
    const r = compile(mutate([/verification_criteria:\n {2}- .*\n/, 'verification_criteria: []\n']));
    expect(expectCode(r, 'E_AFTER_CRITERIA_EMPTY', 'error')[0].line).toBe(116);
  });

  it('E_AFTER_CRITERIA_EMPTY when the list is missing', () => {
    const r = compile(mutate([/verification_criteria:\n {2}- .*\n/, '']));
    expectCode(r, 'E_AFTER_CRITERIA_EMPTY', 'error');
  });

  it('E_AFTER_STATUS_MISMATCH when an after scene does not match the After status', () => {
    const r = compile(mutate([AFTER_STATUS, 'status: observed']));
    const d = expectCode(r, 'E_AFTER_STATUS_MISMATCH', 'error')[0];
    expect(d.line).toBe(90);
    expect(d.message).toMatch(/"planned".*"observed"/);
  });

  it('every after scene must match, not only the last one', () => {
    const r = compile(
      mutate(['id: add-worker\nphase: transition\nclaim_status: planned', 'id: add-worker\nphase: after\nclaim_status: observed']),
    );
    const found = expectCode(r, 'E_AFTER_STATUS_MISMATCH', 'error');
    expect(found.map((d) => d.line)).toEqual([69]);
  });
});

describe('warnings', () => {
  it('W_UNMEASURED does not block the plan', () => {
    const r = compile(template());
    expectCode(r, 'W_UNMEASURED', 'warning');
    expect(r.ok).toBe(true);
    expect(r.storyboard?.validation.unmeasuredCount).toBe(2);
  });

  it('W_AUDIO_MISSING', () => {
    const r = compile(mutate(['id: baseline', 'id: baseline\naudio: scene-01.mp3']), { planPath: '/plans/plan.md', fileExists: () => false });
    const d = expectCode(r, 'W_AUDIO_MISSING', 'warning')[0];
    expect(d.line).toBe(51);
    expect(r.ok).toBe(true);
  });

  it('W_CALLOUTS_MANY', () => {
    const extra = Array.from({ length: 4 }, (_, i) => `  - { target: user, text: "Note ${i}" }`).join('\n');
    const r = compile(mutate([SCENE1_CALLOUT, `${SCENE1_CALLOUT}\n${extra}`]));
    expect(expectCode(r, 'W_CALLOUTS_MANY', 'warning')[0].message).toMatch(/5 callouts/);
    expect(r.ok).toBe(true);
  });

  it('4 callouts do not warn', () => {
    const extra = Array.from({ length: 3 }, (_, i) => `  - { target: user, text: "Note ${i}" }`).join('\n');
    expect(findCode(compile(mutate([SCENE1_CALLOUT, `${SCENE1_CALLOUT}\n${extra}`])), 'W_CALLOUTS_MANY')).toEqual([]);
  });

  it('W_CONSTRAINTS_EMPTY', () => {
    const r = compile(mutate([/- Assumption:[\s\S]*$/, 'Nothing listed yet.\n']));
    expect(expectCode(r, 'W_CONSTRAINTS_EMPTY', 'warning')[0].line).toBe(122);
  });

  it('W_FLOW_OVERRIDE_IGNORED when a flow touching an absent node is set visible', () => {
    const r = compile(mutate(['flow_states: { user-api: active, api-store: bottleneck }', 'flow_states: { user-api: active, api-store: bottleneck, api-worker: active }']));
    expectCode(r, 'W_FLOW_OVERRIDE_IGNORED', 'warning');
    expect(r.ok).toBe(true);
    expect(r.storyboard?.scenes[0].flowStates['api-worker']).toBe('hidden');
  });

  it('W_GROUP_LAYERS for a group spanning non-adjacent layers', () => {
    const r = compile(mutate(['members: [api, worker]', 'members: [user, store]']));
    expect(expectCode(r, 'W_GROUP_LAYERS', 'warning')[0].line).toBe(29);
  });

  it('adjacent-layer groups do not warn', () => {
    expect(findCode(compile(mutate(['members: [api, worker]', 'members: [api, store]'])), 'W_GROUP_LAYERS')).toEqual([]);
  });

  it('W_POSITION_OVERLAP for explicit positions that are too close', () => {
    const r = compile(
      mutate(
        ['layer: services, type: service,', 'layer: services, type: service, position: [0, 0],'],
        ['layer: services, type: compute,', 'layer: services, type: compute, position: [1, 0],'],
      ),
    );
    expectCode(r, 'W_POSITION_OVERLAP', 'warning');
    expect(r.ok).toBe(true);
  });

  it('W_SCENE_NUMBER', () => {
    const r = compile(mutate(['### Scene 3: Expected end state', '### Scene 7: Expected end state']));
    expect(expectCode(r, 'W_SCENE_NUMBER', 'warning')[0].line).toBe(90);
  });

  it('numbers scenes sequentially in the IR when headings repeat a number', () => {
    const r = compile(mutate(['### Scene 2:', '### Scene 1:']));
    expectCode(r, 'W_SCENE_NUMBER', 'warning');
    expect(r.storyboard!.scenes.map((s) => s.number)).toEqual([1, 2, 3]);
  });

  it('W_SCRIPT_LONG above 120 words', () => {
    const long = Array.from({ length: 121 }, () => 'word').join(' ');
    const r = compile(mutate(['The API writes to the store before it answers the user. Every request waits for that write.', long]));
    expect(expectCode(r, 'W_SCRIPT_LONG', 'warning')[0].message).toMatch(/121 words/);
    const ok = compile(mutate(['The API writes to the store before it answers the user. Every request waits for that write.', long.replace(/ word$/, '')]));
    expect(findCode(ok, 'W_SCRIPT_LONG')).toEqual([]);
  });
});
