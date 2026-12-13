import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cueRatio, extractCues } from '../src/core/cues.js';
import { toSsml } from '../src/exporters/audio-manifest.js';
import { captionsVtt, vttTime } from '../src/exporters/shared.js';
import { ROOT, compile, expectCode, mutate } from './helpers.js';

const BASELINE_PROSE = 'The API writes to the store before it answers the user. Every request waits for that write.';
const POCKET = path.join(ROOT, 'examples', 'pocket-arcade-decompile', 'plan.md');
const DSL_FIXTURE = path.join(ROOT, 'skills', 'mockitup-plan', 'references', 'plan-template-dsl.md');

describe('voiceover cue marks', () => {
  it('strips marks from the script and records word offsets across paragraphs', () => {
    const r = extractCues(['Alpha beta <mark:one/>gamma.', '<mark:two/>Delta epsilon <mark:end/>']);
    expect(r.script).toEqual(['Alpha beta gamma.', 'Delta epsilon']);
    expect(r.cues).toEqual([
      { name: 'one', wordOffset: 2 },
      { name: 'two', wordOffset: 3 },
      { name: 'end', wordOffset: 5 },
    ]);
    expect(r.malformed).toEqual([]);
    expect(cueRatio(2, 5)).toBe(0.4);
    expect(cueRatio(3, 0)).toBe(0);
  });

  it('removes the space a mark leaves before punctuation', () => {
    expect(extractCues(['Stop here <mark:x/>. Next']).script).toEqual(['Stop here. Next']);
  });

  it('stores cues on the scene and keeps marks out of the script and captions', () => {
    const r = compile(mutate([BASELINE_PROSE, 'The API writes to the store <mark:write/>before it answers the user. <mark:wait/>Every request waits for that write.']));
    expect(r.ok).toBe(true);
    const s = r.storyboard!.scenes[0];
    expect(s.script.join(' ')).not.toContain('mark');
    expect(s.captions.join(' ')).not.toContain('<');
    expect(s.wordCount).toBe(17);
    expect(s.cues).toEqual([
      { name: 'write', wordOffset: 6, ratio: cueRatio(6, 17) },
      { name: 'wait', wordOffset: 11, ratio: cueRatio(11, 17) },
    ]);
    expect(r.storyboard!.scenes[1].cues).toEqual([]);
  });

  it('links a YAML callout to a cue', () => {
    const r = compile(
      mutate(
        [BASELINE_PROSE, 'The API <mark:block/>writes first.'],
        ['severity: warning }', 'severity: warning, cue: block }'],
      ),
    );
    expect(r.ok).toBe(true);
    expect(r.storyboard!.scenes[0].callouts[0].cue).toBe('block');
    expect(r.storyboard!.scenes[1].callouts[0].cue).toBeNull();
  });

  it('rejects a malformed mark (E_CUE_SYNTAX)', () => {
    const r = compile(mutate([BASELINE_PROSE, 'The API <mark:bad name/> writes first.']));
    const [d] = expectCode(r, 'E_CUE_SYNTAX', 'error');
    expect(d.line).toBeGreaterThan(1);
  });

  it('rejects a duplicate mark in one scene (E_CUE_DUPLICATE)', () => {
    expectCode(compile(mutate([BASELINE_PROSE, 'The API <mark:a/>writes. <mark:a/>It waits.'])), 'E_CUE_DUPLICATE', 'error');
  });

  it('rejects a callout cue with no matching mark (E_CUE_UNKNOWN)', () => {
    expectCode(compile(mutate(['severity: warning }', 'severity: warning, cue: missing }'])), 'E_CUE_UNKNOWN', 'error');
  });

  it('parses "cue <name>" on a DSL callout in any order with the severity', () => {
    const src = readFileSync(DSL_FIXTURE, 'utf8')
      .replace('callout api "Writes block the request path" warning', 'callout api "Writes block the request path" cue block warning')
      .replace(/(\n  say:\n\s+)/, '$1<mark:block/>');
    const r = compile(src);
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const c = r.storyboard!.scenes[0].callouts[0];
    expect(c.cue).toBe('block');
    expect(c.severity).toBe('warning');
    expect(r.storyboard!.scenes[0].cues[0]).toMatchObject({ name: 'block', wordOffset: 0, ratio: 0 });
  });
});

describe('cue marks in SSML', () => {
  it('puts each mark before the word at its offset and keeps the XML valid', () => {
    const ssml = toSsml(['Alpha beta gamma.', 'Delta & epsilon.'], [
      { name: 'b', wordOffset: 1 },
      { name: 'd', wordOffset: 3 },
      { name: 'end', wordOffset: 5 },
    ]);
    expect(ssml).toContain('<s>Alpha <mark name="b"/>beta gamma.</s>');
    expect(ssml).toContain('<s><mark name="d"/>Delta &amp; epsilon.<mark name="end"/></s>');
  });

  it('writes no mark when the scene has no cues', () => {
    expect(toSsml(['One two.'])).not.toContain('<mark');
  });
});

describe('WebVTT captions', () => {
  it('formats timestamps as HH:MM:SS.mmm', () => {
    expect(vttTime(0)).toBe('00:00:00.000');
    expect(vttTime(3723.4567)).toBe('01:02:03.457');
  });

  it('writes contiguous cues that cover every scene and escape markup', () => {
    const r = compile(mutate([BASELINE_PROSE, 'Compare a < b & c --> d. Then stop.']));
    const sb = r.storyboard!;
    const vtt = captionsVtt(sb);
    expect(vtt.startsWith('WEBVTT\n')).toBe(true);
    const blocks = vtt.split('\n\n').slice(1).filter(Boolean);
    const times = blocks.map((b) => /(\S+) --> (\S+)/.exec(b)!.slice(1));
    expect(times[0][0]).toBe('00:00:00.000');
    for (let i = 1; i < times.length; i++) expect(times[i][0]).toBe(times[i - 1][1]);
    const total = sb.scenes.reduce((a, s) => a + s.durationSec, 0);
    expect(times.at(-1)![1]).toBe(vttTime(total));
    expect(vtt).toContain('Compare a &lt; b &amp; c --&gt; d.');
    for (const b of blocks) expect(b.split('\n').filter((l) => l.includes('-->'))).toHaveLength(1);
  });
});

describe('pocket-arcade-decompile example', () => {
  const r = compile(readFileSync(POCKET, 'utf8'));

  it('validates with zero errors and reproduces the handheld on the assembly stage', () => {
    expect(r.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
    const sb = r.storyboard!;
    expect(sb.meta.designLanguage).toBe('cyanotype-blueprint');
    expect(sb.meta.visualStyle).toBe('drafting');
    expect(sb.meta.stage).toBe('assembly');
    expect(sb.meta.explodeAxis).toBe('z');
    expect(sb.scope.layers.map((l) => l.label)).toEqual(['Power Cell & Cartridge', 'Mainboard & System Chip', 'Front Shell & Controls', 'Display & Bezel']);
    expect(sb.scenes.map((s) => s.phase)).toEqual(['before', 'transition', 'transition', 'transition', 'transition', 'after']);
    const parts = new Map(sb.scope.nodes.filter((n) => n.part).map((n) => [n.id, n.part!]));
    expect(parts.get('screen')?.screen).toBe('space-arcade');
    expect(parts.get('cart')?.action).toBe('cart:next');
    expect(parts.get('dpad')?.shape).toBe('dpad');
  });

  it('gives every scene cues and cue-linked callouts, and pins a user surface on the controls scene', () => {
    for (const s of r.storyboard!.scenes) {
      expect(s.cues.length, s.id).toBeGreaterThan(0);
      const names = new Set(s.cues.map((c) => c.name));
      expect(s.callouts.some((c) => c.cue && names.has(c.cue)), s.id).toBe(true);
      expect(s.script.join(' ')).not.toMatch(/<mark/);
    }
    expect(r.storyboard!.scenes.find((s) => s.id === 'controls')?.userSurface).not.toBeNull();
    expect(r.storyboard!.scenes[3].view?.explode).toBe(true);
  });
});
