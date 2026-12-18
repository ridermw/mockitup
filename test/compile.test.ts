import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compile, mutate, template } from './helpers.js';
import type { Storyboard } from '../src/core/index.js';

function storyboard(source: string, options = {}): Storyboard {
  const r = compile(source, options);
  expect(r.errors).toEqual([]);
  expect(r.storyboard).not.toBeNull();
  return r.storyboard!;
}

describe('storyboard shape', () => {
  const sb = storyboard(template(), { planPath: '/somewhere/my-plan.md' });

  it('includes meta, scope, before, after, and constraints', () => {
    expect(sb.schemaVersion).toBe(1);
    expect(sb.generator).toMatch(/^mockitup /);
    expect(sb.meta).toEqual({
      title: 'Replace Me: System Name',
      subtitle: 'One line that states what changes',
      overallStatus: 'planned',
      visualStyle: 'drafting',
      designLanguage: 'paper-drafting',
      stage: 'diorama',
      explodeAxis: 'y',
      sourceFile: 'my-plan.md',
    });
    expect(sb.scope.summary[0]).toMatch(/^State the system boundary/);
    expect(sb.scope.nonGoals).toEqual(['Name one thing this work does not change.']);
    expect(sb.scope.layers.map((l) => l.id)).toEqual(['data', 'services', 'interface']);
    expect(sb.scope.nodes.map((n) => [n.id, n.initialState])).toEqual([
      ['user', 'normal'],
      ['api', 'normal'],
      ['worker', 'absent'],
      ['store', 'normal'],
    ]);
    expect(sb.scope.groups).toEqual([{ id: 'backend', label: 'Backend', members: ['api', 'worker'] }]);
    expect(sb.scope.flows).toHaveLength(4);
    expect(sb.beforeSummary[0]).toMatch(/^Describe the baseline/);
    expect(sb.afterSummary[0]).toMatch(/^Describe the end state/);
    expect(sb.afterStatus).toBe('planned');
    expect(sb.verificationCriteria).toEqual(['Measure request latency p95 before and after the change with the same load test']);
    expect(sb.constraints).toHaveLength(3);
    expect(sb.validation.unmeasuredCount).toBe(2);
    expect(sb.validation.warnings.map((w) => w.code)).toEqual(['W_UNMEASURED', 'W_UNMEASURED']);
  });

  it('defaults sourceFile to plan.md without a planPath', () => {
    expect(storyboard(template()).meta.sourceFile).toBe('plan.md');
  });

  it('stores beforeMetrics', () => {
    expect(sb.beforeMetrics).toEqual([{ label: 'Request latency p95', value: '[UNMEASURED]', status: 'unmeasured' }]);
    const measured = storyboard(
      mutate(['- { label: "Request latency p95", value: "[UNMEASURED]", status: unmeasured }', '- { label: "p95", value: 250, unit: ms, status: observed, source: "  prod dashboard  " }']),
    );
    expect(measured.beforeMetrics).toEqual([{ label: 'p95', value: '250', unit: 'ms', status: 'observed', source: 'prod dashboard' }]);
  });

  it('resolves scene metadata, script, captions, camera, and word counts', () => {
    const s = sb.scenes[0];
    expect(s).toMatchObject({ index: 0, number: 1, id: 'baseline', title: 'Baseline', phase: 'before', claimStatus: 'observed', durationSec: 10, audio: null });
    expect(s.camera).toEqual({ preset: 'overview', focusNodes: [] });
    expect(s.script).toEqual(['The API writes to the store before it answers the user. Every request waits for that write.']);
    expect(s.captions).toEqual(s.script);
    expect(s.wordCount).toBe(17);
    expect(sb.scenes[2].metrics).toEqual([{ label: 'Request latency p95', value: '[UNMEASURED]', status: 'unmeasured' }]);
  });

  it('splits multi-paragraph scripts into caption chunks without inline markdown', () => {
    const sb2 = storyboard(mutate(['Every request waits for that write.', 'Every request **waits** for that `write`.\n\nSecond paragraph.']));
    expect(sb2.scenes[0].script).toHaveLength(2);
    expect(sb2.scenes[0].captions).toEqual(['The API writes to the store before it answers the user. Every request waits for that write.', 'Second paragraph.']);
  });

  it('applies duration and camera overrides', () => {
    const sb2 = storyboard(mutate(['id: baseline\nphase: before\nclaim_status: observed\nduration_sec: 10', 'id: baseline\nphase: before\nclaim_status: observed\nduration_sec: 4.5\ncamera: { preset: focus, focus_nodes: [api] }']));
    expect(sb2.scenes[0].durationSec).toBe(4.5);
    expect(sb2.scenes[0].camera).toEqual({ preset: 'focus', focusNodes: ['api'] });
  });
});

describe('cumulative node state resolution', () => {
  const sb = storyboard(template());

  it('scene 1 starts from initial_state and applies overrides', () => {
    expect(sb.scenes[0].nodeStates).toEqual({ user: 'normal', api: 'bottleneck', worker: 'absent', store: 'normal' });
  });

  it('later scenes inherit the prior resolved states', () => {
    expect(sb.scenes[1].nodeStates).toEqual({ user: 'normal', api: 'active', worker: 'added', store: 'normal' });
  });

  it('promotes added -> normal on the next scene', () => {
    expect(sb.scenes[2].nodeStates).toEqual({ user: 'normal', api: 'normal', worker: 'normal', store: 'normal' });
  });

  it('promotes removed -> absent on the next scene', () => {
    const sb2 = storyboard(mutate(['node_states: { api: active, worker: added }', 'node_states: { api: active, worker: added, store: removed }']));
    expect(sb2.scenes[1].nodeStates.store).toBe('removed');
    expect(sb2.scenes[2].nodeStates.store).toBe('absent');
  });

  it('keeps added/removed when the next scene sets them again', () => {
    const sb2 = storyboard(
      mutate(
        ['node_states: { api: active, worker: added }', 'node_states: { api: active, worker: added, user: removed }'],
        ['node_states: { api: normal }', 'node_states: { api: normal, worker: added, user: removed }'],
      ),
    );
    expect(sb2.scenes[2].nodeStates.worker).toBe('added');
    expect(sb2.scenes[2].nodeStates.user).toBe('removed');
  });

  it('non-transient states persist across scenes', () => {
    const sb2 = storyboard(mutate(['node_states: { api: active, worker: added }', 'node_states: { worker: added, store: muted }']));
    expect(sb2.scenes[1].nodeStates.api).toBe('bottleneck');
    expect(sb2.scenes[2].nodeStates.store).toBe('muted');
  });
});

describe('flow state resolution', () => {
  const sb = storyboard(template());

  it('hides flows whose endpoint is absent and defaults others to idle', () => {
    expect(sb.scenes[0].flowStates).toEqual({ 'user-api': 'active', 'api-store': 'bottleneck', 'api-worker': 'hidden', 'worker-store': 'hidden' });
  });

  it('resets flow overrides every scene instead of inheriting them', () => {
    expect(sb.scenes[1].flowStates).toEqual({ 'user-api': 'active', 'api-store': 'idle', 'api-worker': 'active', 'worker-store': 'idle' });
    expect(sb.scenes[2].flowStates).toEqual({ 'user-api': 'active', 'api-store': 'idle', 'api-worker': 'active', 'worker-store': 'active' });
  });

  it('hides a flow when its "from" endpoint becomes absent', () => {
    const sb2 = storyboard(mutate(['node_states: { api: active, worker: added }', 'node_states: { api: active, worker: added, user: removed }']));
    expect(sb2.scenes[1].flowStates['user-api']).toBe('active');
    expect(sb2.scenes[2].flowStates['user-api']).toBe('hidden');
  });

  it('allows an explicit hidden override on a present flow', () => {
    const sb2 = storyboard(mutate(['flow_states: { user-api: active, api-store: bottleneck }', 'flow_states: { user-api: hidden, api-store: blocked }']));
    expect(sb2.scenes[0].flowStates['user-api']).toBe('hidden');
    expect(sb2.scenes[0].flowStates['api-store']).toBe('blocked');
  });
});

describe('callouts', () => {
  const sb = storyboard(template());

  it('resolves target kinds and default severity', () => {
    expect(sb.scenes[0].callouts).toEqual([{ target: 'api', targetKind: 'node', text: 'Writes block the request path', severity: 'warning', cue: null }]);
    expect(sb.scenes[2].callouts).toEqual([{ target: 'backend', targetKind: 'group', text: 'Writes leave the request path', severity: 'change', cue: null }]);
    const sb2 = storyboard(mutate(['  - { target: api, text: "Writes block the request path", severity: warning }', '  - { target: api-store, text: "Sync write" }']));
    expect(sb2.scenes[0].callouts).toEqual([{ target: 'api-store', targetKind: 'flow', text: 'Sync write', severity: 'info', cue: null }]);
  });

  it('allows a group callout when only some members are absent', () => {
    const sb2 = storyboard(mutate(['  - { target: api, text: "Writes block the request path", severity: warning }', '  - { target: backend, text: "API only" }']));
    expect(sb2.scenes[0].callouts[0].targetKind).toBe('group');
  });
});

describe('deltas', () => {
  const sb = storyboard(template());

  it('scene 1 deltas compare against the initial state', () => {
    expect(sb.scenes[0].deltas).toEqual([
      { kind: 'node', id: 'api', from: 'normal', to: 'bottleneck' },
      { kind: 'flow', id: 'user-api', from: 'idle', to: 'active' },
      { kind: 'flow', id: 'api-store', from: 'idle', to: 'bottleneck' },
    ]);
  });

  it('later scene deltas compare against the previous scene', () => {
    expect(sb.scenes[1].deltas).toEqual([
      { kind: 'node', id: 'api', from: 'bottleneck', to: 'active' },
      { kind: 'node', id: 'worker', from: 'absent', to: 'added' },
      { kind: 'flow', id: 'api-store', from: 'bottleneck', to: 'idle' },
      { kind: 'flow', id: 'api-worker', from: 'hidden', to: 'active' },
      { kind: 'flow', id: 'worker-store', from: 'hidden', to: 'idle' },
    ]);
    expect(sb.scenes[2].deltas).toEqual([
      { kind: 'node', id: 'api', from: 'active', to: 'normal' },
      { kind: 'node', id: 'worker', from: 'added', to: 'normal' },
      { kind: 'flow', id: 'worker-store', from: 'idle', to: 'active' },
    ]);
  });
});

describe('determinism', () => {
  it('compiling twice yields identical storyboard JSON', () => {
    const a = compile(template(), { planPath: '/x/plan.md' });
    const b = compile(template(), { planPath: '/x/plan.md' });
    expect(JSON.stringify(a.storyboard)).toBe(JSON.stringify(b.storyboard));
    expect(a.diagnostics).toEqual(b.diagnostics);
  });

  it('CRLF sources compile to the same storyboard', () => {
    const lf = compile(template()).storyboard;
    const crlf = compile(template().replace(/\n/g, '\r\n')).storyboard;
    expect(crlf).toEqual(lf);
  });

  it('returns no storyboard when there are errors', () => {
    const r = compile(mutate(['mockitup: 1', 'mockitup: 2']));
    expect(r.storyboard).toBeNull();
    expect(r.ok).toBe(false);
  });
});

describe('visual_style', () => {
  it('defaults to drafting when omitted', () => {
    expect(storyboard(mutate(['visual_style: drafting # drafting | anthropomorphic\n', ''])).meta.visualStyle).toBe('drafting');
  });

  it('accepts anthropomorphic', () => {
    expect(storyboard(mutate(['visual_style: drafting', 'visual_style: anthropomorphic'])).meta.visualStyle).toBe('anthropomorphic');
  });

  it('rejects unknown styles', () => {
    const r = compile(mutate(['visual_style: drafting', 'visual_style: neon']));
    expect(r.errors.map((d) => d.code)).toContain('E_FRONTMATTER_INVALID');
  });
});

describe('audio', () => {
  const planPath = path.resolve('/plans/demo/plan.md');
  const withAudio = (...edits: [string, string][]) =>
    mutate(['id: baseline', 'id: baseline\naudio: scene-01.mp3'], ['id: add-worker', 'id: add-worker\naudio: scene-01.mp3'], ...edits);

  it('resolves audio relative to the plan directory', () => {
    const seen: string[] = [];
    const r = compile(withAudio(), { planPath, fileExists: (p) => (seen.push(p), true) });
    expect(r.errors).toEqual([]);
    expect(r.storyboard!.scenes[0].audio).toEqual({ src: 'audio/scene-01.mp3', ref: 'scene-01.mp3', exists: true });
    expect(r.audioAssets).toEqual([{ src: 'audio/scene-01.mp3', absPath: path.join(path.dirname(planPath), 'scene-01.mp3'), exists: true }]);
    expect(seen[0]).toBe(path.join(path.dirname(planPath), 'scene-01.mp3'));
    expect(r.warnings.map((w) => w.code)).not.toContain('W_AUDIO_MISSING');
  });

  it('resolves audio against audio_base_path', () => {
    const r = compile(withAudio(['# audio_base_path: ./audio # optional, relative to this file', 'audio_base_path: ./narration']), { planPath, fileExists: () => true });
    expect(r.audioAssets[0].absPath).toBe(path.join(path.dirname(planPath), 'narration', 'scene-01.mp3'));
    expect(r.storyboard!.scenes[1].audio?.src).toBe('audio/scene-01.mp3');
  });

  it('keeps nested paths and flattens paths that escape the base', () => {
    const r = compile(
      mutate(['id: baseline', 'id: baseline\naudio: voice/intro.mp3'], ['id: add-worker', 'id: add-worker\naudio: ../../etc/outside.mp3']),
      { planPath, fileExists: () => true },
    );
    expect(r.storyboard!.scenes.map((s) => s.audio?.src ?? null)).toEqual(['audio/voice/intro.mp3', 'audio/outside.mp3', null]);
  });

  it('gives distinct URLs to flattened files that share a basename', () => {
    const r = compile(
      mutate(['id: baseline', 'id: baseline\naudio: ../voice-a/intro.mp3'], ['id: add-worker', 'id: add-worker\naudio: ../voice-b/intro.mp3']),
      { planPath, fileExists: () => true },
    );
    expect(r.storyboard!.scenes.map((s) => s.audio?.src ?? null)).toEqual(['audio/intro.mp3', 'audio/intro-2.mp3', null]);
    expect(r.audioAssets.map((a) => a.absPath)).toEqual([path.resolve('/plans/voice-a/intro.mp3'), path.resolve('/plans/voice-b/intro.mp3')]);
  });

  it('marks missing audio and warns per scene', () => {
    const r = compile(withAudio(), { planPath, fileExists: () => false });
    expect(r.ok).toBe(true);
    expect(r.storyboard!.scenes[0].audio).toEqual({ src: 'audio/scene-01.mp3', ref: 'scene-01.mp3', exists: false });
    expect(r.warnings.filter((w) => w.code === 'W_AUDIO_MISSING')).toHaveLength(2);
    expect(r.audioAssets).toHaveLength(1);
  });
});

describe('design_language', () => {
  const line = 'design_language: paper-drafting # paper-drafting | cyanotype-blueprint | studio-slate';

  it('defaults to paper-drafting when omitted', () => {
    expect(storyboard(mutate([line + '\n', ''])).meta.designLanguage).toBe('paper-drafting');
  });

  it('accepts cyanotype-blueprint and studio-slate', () => {
    expect(storyboard(mutate([line, 'design_language: cyanotype-blueprint'])).meta.designLanguage).toBe('cyanotype-blueprint');
    expect(storyboard(mutate([line, 'design_language: studio-slate'])).meta.designLanguage).toBe('studio-slate');
  });

  it('rejects unknown worlds', () => {
    const r = compile(mutate([line, 'design_language: neon-noir']));
    expect(r.errors.map((d) => d.code)).toContain('E_FRONTMATTER_INVALID');
  });
});

describe('user_surface', () => {
  const block = `user_surface: # optional: what the end user sees in this scene
  kind: terminal # terminal | output | ui
  title: "Terminal: client"
  lines:
    - "$ replace-me request"
    - "[response arrives after the store write]"
    - "Latency: [UNMEASURED]"`;
  const withSurface = (s: string) => mutate([block, s]);
  const sceneErrors = (s: string) => compile(withSurface(s)).errors.map((d) => d.code);

  it('carries the surface into the scene and leaves other scenes null', () => {
    const sb = storyboard(template());
    const withS = sb.scenes.filter((s) => s.userSurface);
    expect(withS.length).toBeGreaterThan(0);
    expect(withS[0].userSurface).toEqual({
      kind: 'terminal',
      title: 'Terminal: client',
      lines: ['$ replace-me request', '[response arrives after the store write]', 'Latency: [UNMEASURED]'],
    });
    expect(storyboard(withSurface('')).scenes.every((s) => s.userSurface === null || s.userSurface.kind)).toBe(true);
  });

  it('accepts output and ui kinds', () => {
    for (const kind of ['output', 'ui']) {
      const sb = storyboard(withSurface(`user_surface:\n  kind: ${kind}\n  title: "Panel"\n  lines: ["one"]`));
      expect(sb.scenes.some((s) => s.userSurface?.kind === kind)).toBe(true);
    }
  });

  it('rejects an unknown kind', () => {
    expect(sceneErrors('user_surface:\n  kind: hologram\n  title: "x"\n  lines: ["a"]')).toContain('E_SCENE_INVALID');
  });

  it('rejects empty lines', () => {
    expect(sceneErrors('user_surface:\n  kind: terminal\n  title: "x"\n  lines: []')).toContain('E_SCENE_INVALID');
  });

  it('rejects more than 12 lines', () => {
    const lines = Array.from({ length: 13 }, (_, i) => `"line ${i}"`).join(', ');
    expect(sceneErrors(`user_surface:\n  kind: terminal\n  title: "x"\n  lines: [${lines}]`)).toContain('E_SCENE_INVALID');
  });

  it('rejects unknown keys and a missing title', () => {
    expect(sceneErrors('user_surface:\n  kind: terminal\n  title: "x"\n  lines: ["a"]\n  color: red')).toContain('E_SCENE_INVALID');
    expect(sceneErrors('user_surface:\n  kind: terminal\n  lines: ["a"]')).toContain('E_SCENE_INVALID');
  });
});
