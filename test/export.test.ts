import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileFile, listFiles, runBuild, runExport } from '../src/cli/commands.js';
import type { Storyboard } from '../src/core/index.js';
import { toSsml } from '../src/exporters/audio-manifest.js';
import { EXPORT_FORMATS } from '../src/exporters/index.js';
import { plainText } from '../src/exporters/shared.js';
import { ROOT, captureIO } from './helpers.js';

const CLI = path.join(ROOT, 'dist', 'cli.js');
const DISK = path.join(ROOT, 'examples', 'disk-cleanup-cli', 'plan.md');
const COURIERS = path.join(ROOT, 'examples', 'hammer-couriers', 'plan.md');
const PLANS = [DISK, COURIERS];
const DATA_OPEN = '<script id="mockitup-data" type="application/json">';

// Scratch output stays inside the gitignored out/ folder of the package.
const tmp = path.join(ROOT, 'out', `.test-export-${process.pid}`);
beforeAll(() => mkdirSync(tmp, { recursive: true }));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

let counter = 0;
function dir(): string {
  return path.join(tmp, `case-${++counter}`);
}

function storyboardOf(plan: string): Storyboard {
  const r = compileFile(plan);
  expect(r.ok).toBe(true);
  return r.storyboard!;
}

async function exportTo(plan: string, format: string, extra: { renderFrames?: boolean } = {}) {
  const out = dir();
  const io = captureIO();
  const code = await runExport(plan, { format, out, ...extra }, io);
  expect(code, io.text()).toBe(0);
  return { out, io };
}

function readJson(file: string): any {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** Checks that a string is well-formed XML: balanced tags, quoted attributes, no raw & or <. */
function expectWellFormedXml(xml: string): void {
  const stack: string[] = [];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<&]*")*)\s*(\/?)>|([^<]+)|(<)/g;
  let m: RegExpExecArray | null;
  let consumed = 0;
  while ((m = re.exec(xml))) {
    consumed += m[0].length;
    if (m[6]) throw new Error(`raw "<" at ${m.index}`);
    if (m[5] !== undefined) {
      expect(m[5].replace(/&(amp|lt|gt|quot|apos);/g, '')).not.toMatch(/[&<>]/);
      continue;
    }
    const [, close, name, , selfClose] = m;
    if (selfClose) continue;
    if (close) expect(stack.pop()).toBe(name);
    else stack.push(name!);
  }
  expect(consumed).toBe(xml.length);
  expect(stack).toEqual([]);
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Visible text of a DrawingML part: the joined <a:t> runs. */
function xmlText(xml: string): string {
  return [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decodeXml(m[1]!)).join(' ');
}

describe('export: web', () => {
  it('writes the same files as "mockitup build"', async () => {
    const { out } = await exportTo(COURIERS, 'web');
    const html = readFileSync(path.join(out, 'index.html'), 'utf8');
    const start = html.indexOf(DATA_OPEN);
    expect(start).toBeGreaterThanOrEqual(0);
    const embedded = JSON.parse(html.slice(start + DATA_OPEN.length, html.indexOf('</script>', start)));
    expect(embedded.meta.title).toBe(storyboardOf(COURIERS).meta.title);

    const buildOut = dir();
    expect(runBuild(COURIERS, { out: buildOut }, captureIO())).toBe(0);
    expect(listFiles(out)).toEqual(listFiles(buildOut));
    for (const f of listFiles(out)) expect(readFileSync(path.join(out, f), 'utf8')).toBe(readFileSync(path.join(buildOut, f), 'utf8'));
  });
});

describe('export: script', () => {
  it.each(PLANS)('lists every scene, the stamps, and cumulative cue times (%s)', async (plan) => {
    const sb = storyboardOf(plan);
    const { out } = await exportTo(plan, 'script');
    const md = readFileSync(path.join(out, 'script.md'), 'utf8');
    expect(md).toContain(`# ${sb.meta.title}`);
    expect(md).toContain(`Overall status: **${sb.meta.overallStatus.toUpperCase()}**`);
    for (const s of sb.scenes) expect(md).toContain(`## Scene ${s.number} of ${sb.scenes.length}: ${s.title}`);
    expect(md).toContain('[UNMEASURED]');
    expect(md).toContain('## After: verification');
    expect(md).toContain('## Constraints');
    expect(md).not.toContain('\u2014');

    const json = readJson(path.join(out, 'script.json'));
    expect(json.cues).toHaveLength(sb.scenes.length);
    let t = 0;
    json.cues.forEach((c: any, i: number) => {
      expect(c.sceneId).toBe(sb.scenes[i]!.id);
      expect(c.startSec).toBe(t);
      expect(c.durationSec).toBe(sb.scenes[i]!.durationSec);
      t += c.durationSec;
    });
    expect(json.totalSec).toBe(t);
  });
});

describe('export: audio-manifest', () => {
  it.each(PLANS)('gives each scene a target file, timing, and well-formed SSML (%s)', async (plan) => {
    const sb = storyboardOf(plan);
    const { out } = await exportTo(plan, 'audio-manifest');
    const m = readJson(path.join(out, 'audio-manifest.json'));
    expect(m.voice.rateWpm).toBe(150);
    expect(m.engineNotes.length).toBeGreaterThan(0);
    expect(m.scenes).toHaveLength(sb.scenes.length);
    let t = 0;
    m.scenes.forEach((e: any, i: number) => {
      const s = sb.scenes[i]!;
      expect(e.targetFile).toBe(s.audio?.src ?? `audio/scene-${String(s.number).padStart(2, '0')}-${s.id}.mp3`);
      expect(e.startSec).toBe(t);
      expect(e.estimatedSpeechSec).toBeCloseTo((s.wordCount / 150) * 60, 1);
      expect(e.ssml).toMatch(/^<speak version="1\.1" xmlns="http:\/\/www\.w3\.org\/2001\/10\/synthesis" xml:lang="en-US">.*<\/speak>$/s);
      expect(e.ssml).not.toContain('`');
      expectWellFormedXml(e.ssml);
      t += s.durationSec;
    });
  });

  it('writes SSML cue marks, cue times, and captions.vtt (pocket-arcade-decompile)', async () => {
    const plan = path.join(ROOT, 'examples', 'pocket-arcade-decompile', 'plan.md');
    const sb = storyboardOf(plan);
    const { out } = await exportTo(plan, 'audio-manifest');
    const m = readJson(path.join(out, 'audio-manifest.json'));
    m.scenes.forEach((e: any, i: number) => {
      const s = sb.scenes[i]!;
      expect(e.cues.map((c: any) => c.name)).toEqual(s.cues.map((c) => c.name));
      for (const c of s.cues) expect(e.ssml).toContain(`<mark name="${c.name}"/>`);
      for (const c of e.cues) {
        expect(c.atSec).toBeGreaterThanOrEqual(e.startSec);
        expect(c.atSec).toBeLessThanOrEqual(e.startSec + e.durationSec);
      }
      expect(e.text).not.toContain('<mark');
      expectWellFormedXml(e.ssml);
    });
    const vtt = readFileSync(path.join(out, 'captions.vtt'), 'utf8');
    expect(vtt.startsWith('WEBVTT\n')).toBe(true);
    expect(vtt).not.toContain('<mark');
    expect(vtt).toContain(`--> ${'00:03:28.000'}`);
  });

  it('escapes XML and adds a break between paragraphs', () => {
    const ssml = toSsml(['Compare a < b & "c". Then stop.', "Run `rm` on Bob's > files."]);
    expectWellFormedXml(ssml);
    expect(ssml).toContain('<s>Compare a &lt; b &amp; &quot;c&quot;.</s><s>Then stop.</s>');
    expect(ssml).toContain('</p><break time="600ms"/><p>');
    expect(ssml).toContain('Run rm on Bob&apos;s &gt; files.');
  });
});

describe('export: slides', () => {
  async function openDeck(file: string) {
    const buf = readFileSync(file);
    expect(buf.length).toBeGreaterThan(1000);
    expect([...buf.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    return JSZip.loadAsync(buf);
  }

  it.each(PLANS)('writes a PPTX with one slide per scene plus title, before, after, and constraints (%s)', async (plan) => {
    const sb = storyboardOf(plan);
    const { out } = await exportTo(plan, 'slides');
    const zip = await openDeck(path.join(out, 'deck.pptx'));
    expect(zip.file('ppt/presentation.xml')).not.toBeNull();
    const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
    expect(slides).toHaveLength(sb.scenes.length + 4);

    const title = xmlText(await zip.file('ppt/slides/slide1.xml')!.async('string'));
    expect(title).toContain(sb.meta.title);
    expect(title).toContain(`OVERALL: ${sb.meta.overallStatus.toUpperCase()}`);

    for (const [i, s] of sb.scenes.entries()) {
      const n = i + 3;
      const slide = xmlText(await zip.file(`ppt/slides/slide${n}.xml`)!.async('string'));
      expect(slide).toContain(s.title);
      expect(slide).toContain(s.claimStatus.toUpperCase());
      expect(slide).toContain(s.phase === 'before' ? 'BEFORE' : s.phase === 'after' ? 'AFTER' : 'SEQUENCE');
      const notes = xmlText(await zip.file(`ppt/notesSlides/notesSlide${n}.xml`)!.async('string'));
      expect(notes).toContain(plainText(s.script[0]!).slice(0, 60));
    }
    const before = await zip.file('ppt/slides/slide2.xml')!.async('string');
    if (sb.beforeMetrics.some((m) => m.status === 'unmeasured')) {
      expect(xmlText(before)).toContain('UNMEASURED');
      expect(before).toContain('A8431B');
    }
  });

  it('embeds frames/scene-XX.png when the files exist', async () => {
    const sb = storyboardOf(DISK);
    const out = dir();
    // 1x1 PNG
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
    mkdirSync(path.join(out, 'frames'), { recursive: true });
    for (const s of sb.scenes) writeFileSync(path.join(out, 'frames', `scene-${String(s.number).padStart(2, '0')}.png`), png);
    expect(await runExport(DISK, { format: 'slides', out }, captureIO())).toBe(0);
    const zip = await openDeck(path.join(out, 'deck.pptx'));
    const media = Object.keys(zip.files).filter((f) => f.startsWith('ppt/media/'));
    expect(media.length).toBeGreaterThanOrEqual(sb.scenes.length);
  });
});

describe('export: video', () => {
  it.each(PLANS)('writes a timeline, a concat list, and an executable assemble.sh (%s)', async (plan) => {
    const sb = storyboardOf(plan);
    const { out } = await exportTo(plan, 'video');
    const vp = readJson(path.join(out, 'video-plan.json'));
    expect(vp.scenes).toHaveLength(sb.scenes.length);
    let t = 0;
    vp.scenes.forEach((e: any, i: number) => {
      const s = sb.scenes[i]!;
      expect(e.durationSec).toBe(s.durationSec);
      expect(e.startSec).toBe(t);
      expect(e.frame).toBe(`frames/scene-${String(s.number).padStart(2, '0')}.png`);
      t += s.durationSec;
    });
    expect(vp.totalSec).toBe(t);

    const sh = readFileSync(path.join(out, 'assemble.sh'), 'utf8');
    expect(sh.startsWith('#!/bin/sh\n')).toBe(true);
    expect(sh).toContain('command -v ffmpeg');
    expect(sh).toContain('ffmpeg -hide_banner');
    expect(sh).toContain('mockitup.mp4');
    expect(statSync(path.join(out, 'assemble.sh')).mode & 0o111).not.toBe(0);
    expect(spawnSync('sh', ['-n', path.join(out, 'assemble.sh')]).status).toBe(0);

    const list = readFileSync(path.join(out, 'frames.txt'), 'utf8');
    for (const s of sb.scenes) expect(list).toContain(`duration ${s.durationSec}`);
    expect(existsSync(path.join(out, 'frames'))).toBe(false);
    expect(readFileSync(path.join(out, 'captions.vtt'), 'utf8').startsWith('WEBVTT\n')).toBe(true);
  });
});

describe('export: all and errors', () => {
  it('runs every format into <out>/<format>/', async () => {
    const { out } = await exportTo(COURIERS, 'all');
    const files = listFiles(out);
    for (const f of [
      'web/index.html',
      'web/storyboard.json',
      'script/script.md',
      'script/script.json',
      'audio-manifest/audio-manifest.json',
      'slides/deck.pptx',
      'video/video-plan.json',
      'video/frames.txt',
      'video/assemble.sh',
    ]) {
      expect(files).toContain(f);
    }
    expect(EXPORT_FORMATS.every((f) => existsSync(path.join(out, f)))).toBe(true);
  });

  it('writes nothing and returns 1 for a plan with errors', async () => {
    const planDir = dir();
    mkdirSync(planDir, { recursive: true });
    const plan = path.join(planDir, 'plan.md');
    writeFileSync(plan, '# Not a plan\n\nNo sections.\n');
    const out = path.join(planDir, 'export');
    const io = captureIO();
    expect(await runExport(plan, { format: 'all', out }, io)).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(io.errs.join('\n')).toMatch(/Export stopped/);
  });

  it('returns 1 and lists the formats for an unknown format', async () => {
    const out = dir();
    const io = captureIO();
    expect(await runExport(DISK, { format: 'gif', out }, io)).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(io.errs.join('\n')).toContain('web, script, audio-manifest, slides, video, all');
  });

  it('runs from the built CLI', () => {
    const out = dir();
    const r = spawnSync(process.execPath, [CLI, 'export', DISK, '--format', 'script', '--out', out], { encoding: 'utf8', timeout: 20000 });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain('Exported script');
    expect(existsSync(path.join(out, 'script.md'))).toBe(true);
    const bad = spawnSync(process.execPath, [CLI, 'export', DISK, '--format', 'nope', '--out', out], { encoding: 'utf8', timeout: 20000 });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('unknown export format');
  });
});
