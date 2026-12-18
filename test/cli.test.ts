import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileFile, listFiles, renderIndexHtml, runBuild, runInit, runValidate } from '../src/cli/commands.js';
import { ROOT, captureIO, mutate, template } from './helpers.js';

const CLI = path.join(ROOT, 'dist', 'cli.js');
const DATA_OPEN = '<script id="mockitup-data" type="application/json">';

let tmp: string;
beforeAll(() => {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'mockitup-cli-'));
});
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

let counter = 0;
function dir(): string {
  const d = path.join(tmp, `case-${++counter}`);
  mkdirSync(d, { recursive: true });
  return d;
}

function writePlan(source: string): string {
  const p = path.join(dir(), 'plan.md');
  writeFileSync(p, source);
  return p;
}

function runCli(args: string[], cwd = tmp) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', timeout: 20000 });
}

function embeddedData(html: string): unknown {
  const start = html.indexOf(DATA_OPEN);
  expect(start).toBeGreaterThanOrEqual(0);
  const body = html.slice(start + DATA_OPEN.length, html.indexOf('</script>', start));
  expect(body).not.toContain('<');
  return JSON.parse(body);
}

describe('init', () => {
  it('writes a plan that validates with 0 errors', () => {
    const io = captureIO();
    const target = path.join(dir(), 'new-plan.md');
    expect(runInit(target, {}, io)).toBe(0);
    expect(readFileSync(target, 'utf8')).toBe(template());
    expect(compileFile(target).errors).toEqual([]);
    expect(io.outs.join('\n')).toMatch(/Created .*new-plan\.md/);
  });

  it('writes the lexicon template with --lexicon', () => {
    const target = path.join(dir(), 'lex.md');
    expect(runInit(target, { lexicon: true }, captureIO())).toBe(0);
    expect(readFileSync(target, 'utf8')).toContain('```mockitup');
    expect(compileFile(target).errors).toEqual([]);
  });

  it('refuses to overwrite without --force', () => {
    const target = path.join(dir(), 'plan.md');
    writeFileSync(target, 'keep me');
    const io = captureIO();
    expect(runInit(target, {}, io)).not.toBe(0);
    expect(readFileSync(target, 'utf8')).toBe('keep me');
    expect(io.errs.join('\n')).toMatch(/already exists.*--force/);
  });

  it('overwrites with --force', () => {
    const target = path.join(dir(), 'plan.md');
    writeFileSync(target, 'replace me');
    expect(runInit(target, { force: true }, captureIO())).toBe(0);
    expect(readFileSync(target, 'utf8')).toBe(template());
  });

  it('writes plan.md inside a directory target, creating it', () => {
    const target = path.join(dir(), 'nested', 'deeper');
    expect(runInit(target, {}, captureIO())).toBe(0);
    expect(existsSync(path.join(target, 'plan.md'))).toBe(true);
  });
});

describe('validate', () => {
  it('returns 0 and prints PASS for a valid plan', () => {
    const io = captureIO();
    expect(runValidate(writePlan(template()), {}, io)).toBe(0);
    expect(io.outs.join('\n')).toMatch(/^PASS .*0 error\(s\), 2 warning\(s\), 3 scenes$/m);
    expect(io.errs.join('\n')).toMatch(/plan\.md:42 {2}warning {2}\[W_UNMEASURED\]/);
  });

  it('returns non-zero and prints line-numbered errors for an invalid plan', () => {
    const io = captureIO();
    expect(runValidate(writePlan(mutate(['mockitup: 1', 'mockitup: 9'])), {}, io)).toBe(1);
    expect(io.errs.join('\n')).toMatch(/plan\.md:2 {2}error {4}\[E_SCHEMA_VERSION\]/);
    expect(io.errs.join('\n')).toMatch(/^FAIL /m);
  });

  it('returns non-zero for a missing file', () => {
    expect(runValidate(path.join(tmp, 'nope.md'), {}, captureIO())).toBe(1);
    const io = captureIO();
    expect(runValidate(path.join(tmp, 'nope.md'), { json: true }, io)).toBe(1);
    expect(JSON.parse(io.outs.join('\n')).errors[0].code).toBe('E_FILE_NOT_FOUND');
  });

  it('--json prints parseable JSON with diagnostics and a summary', () => {
    const ok = captureIO();
    expect(runValidate(writePlan(template()), { json: true }, ok)).toBe(0);
    const okJson = JSON.parse(ok.outs.join('\n'));
    expect(okJson).toMatchObject({ ok: true, errors: [], summary: { errorCount: 0, warningCount: 2, sceneCount: 3, unmeasuredCount: 2 } });
    expect(okJson.warnings[0]).toMatchObject({ severity: 'warning', code: 'W_UNMEASURED', line: 42 });

    const bad = captureIO();
    expect(runValidate(writePlan(mutate(['## Constraints', '## Notes'])), { json: true }, bad)).toBe(1);
    const badJson = JSON.parse(bad.outs.join('\n'));
    expect(badJson.ok).toBe(false);
    expect(badJson.errors.map((e: { code: string }) => e.code)).toContain('E_SECTION_MISSING');
    expect(badJson.summary.errorCount).toBe(badJson.errors.length);
    expect(bad.errs).toEqual([]);
  });
});

describe('build', () => {
  it('writes a self-contained index.html and storyboard.json', () => {
    const out = path.join(dir(), 'out');
    const io = captureIO();
    expect(runBuild(writePlan(template()), { out }, io)).toBe(0);
    expect(listFiles(out)).toEqual(['index.html', 'storyboard.json']);

    const html = readFileSync(path.join(out, 'index.html'), 'utf8');
    const storyboard = JSON.parse(readFileSync(path.join(out, 'storyboard.json'), 'utf8'));
    expect(html).toContain(DATA_OPEN);
    expect(embeddedData(html)).toEqual(storyboard);
    expect(storyboard.scenes).toHaveLength(3);
    expect(html).not.toMatch(/<script\b[^>]*\bsrc=/i);
    expect(html).not.toMatch(/<link\b[^>]*rel="stylesheet"/i);
    expect(html).toMatch(/<script type="module">/);
    expect(html).toContain('<title>Replace Me: System Name | mockitup</title>');
    expect(io.outs.join('\n')).toMatch(/Built .*index\.html \(3 scenes, 0 audio file\(s\)\)/);
  });

  it('embeds plan text with $&, $1, and </script> without corruption or script breakout', () => {
    const nasty = "Plan $& $1 $' $$ </script><script>alert(1)</script> <!-- x";
    const plan = writePlan(
      mutate(
        ['title: "Replace Me: System Name"', `title: ${JSON.stringify(nasty)}`],
        ['Every request waits for that write.', 'Every request waits for that write. $& $1 </script><script>alert(2)</script>'],
      ),
    );
    const out = path.join(path.dirname(plan), 'out');
    expect(runBuild(plan, { out }, captureIO())).toBe(0);
    const html = readFileSync(path.join(out, 'index.html'), 'utf8');
    const storyboard = JSON.parse(readFileSync(path.join(out, 'storyboard.json'), 'utf8'));

    expect(storyboard.meta.title).toBe(nasty);
    expect(storyboard.scenes[0].script[0]).toContain('$& $1 </script><script>alert(2)</script>');
    const data = embeddedData(html) as typeof storyboard;
    expect(data).toEqual(storyboard);
    expect(data.meta.title).toBe(nasty);

    expect(html).not.toContain('<script>alert(');
    expect(html).toContain('<title>Plan $&amp; $1 $\' $$ &lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt; &lt;!-- x | mockitup</title>');
    expect(html.match(/<\/head>/g)).toHaveLength(1);
  });

  it('copies local audio files referenced by scenes into out/audio/', () => {
    const d = dir();
    const plan = path.join(d, 'plan.md');
    writeFileSync(
      plan,
      mutate(
        ['# audio_base_path: ./audio # optional, relative to this file', 'audio_base_path: ./narration'],
        ['id: baseline', 'id: baseline\naudio: scene-01.mp3'],
        ['id: add-worker', 'id: add-worker\naudio: sub/scene-02.wav'],
        ['id: end-state', 'id: end-state\naudio: missing.mp3'],
      ),
    );
    mkdirSync(path.join(d, 'narration', 'sub'), { recursive: true });
    writeFileSync(path.join(d, 'narration', 'scene-01.mp3'), Buffer.from([1, 2, 3, 4]));
    writeFileSync(path.join(d, 'narration', 'sub', 'scene-02.wav'), Buffer.from([5, 6]));

    const out = path.join(d, 'out');
    const io = captureIO();
    expect(runBuild(plan, { out }, io)).toBe(0);
    expect(listFiles(out)).toEqual(['audio/scene-01.mp3', 'audio/sub/scene-02.wav', 'index.html', 'storyboard.json']);
    expect([...readFileSync(path.join(out, 'audio', 'scene-01.mp3'))]).toEqual([1, 2, 3, 4]);
    expect(io.outs.join('\n')).toMatch(/2 audio file\(s\)/);
    expect(io.errs.join('\n')).toMatch(/W_AUDIO_MISSING/);

    const storyboard = JSON.parse(readFileSync(path.join(out, 'storyboard.json'), 'utf8'));
    expect(storyboard.scenes.map((s: { audio: unknown }) => s.audio)).toEqual([
      { src: 'audio/scene-01.mp3', ref: 'scene-01.mp3', exists: true },
      { src: 'audio/sub/scene-02.wav', ref: 'sub/scene-02.wav', exists: true },
      { src: 'audio/missing.mp3', ref: 'missing.mp3', exists: false },
    ]);
  });

  it('refuses to build an invalid plan and writes nothing', () => {
    const plan = writePlan(mutate(['## Before', '## Baseline']));
    const out = path.join(path.dirname(plan), 'out');
    const io = captureIO();
    expect(runBuild(plan, { out }, io)).toBe(1);
    expect(existsSync(out)).toBe(false);
    expect(io.errs.join('\n')).toMatch(/E_SECTION_MISSING[\s\S]*Build stopped/);
  });

  it('returns non-zero for a missing file', () => {
    expect(runBuild(path.join(tmp, 'missing.md'), { out: path.join(tmp, 'never') }, captureIO())).toBe(1);
  });

  it('renderIndexHtml omits the data tag without a storyboard and marks dev mode', () => {
    const html = renderIndexHtml({ storyboard: null, dev: true });
    expect(html).not.toContain(DATA_OPEN);
    expect(html).toContain('window.__MOCKITUP_DEV__ = true;');
  });
});

describe('dist CLI binary', () => {
  beforeAll(() => {
    if (!existsSync(CLI)) throw new Error(`${CLI} is missing. Run "npm run build" first (npm test does this).`);
  });

  it('--help exits 0 and prints usage', () => {
    const r = runCli(['--help']);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/Usage:/);
    expect(r.stdout).toMatch(/mockitup validate <plan\.md>/);
  });

  it('--version prints the version', () => {
    const r = runCli(['--version']);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('validate exits 0 for a valid plan', () => {
    const r = runCli(['validate', writePlan(template())]);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^PASS /m);
  });

  it('validate exits 1 for an invalid plan', () => {
    const r = runCli(['validate', writePlan(mutate(['```yaml mockitup-after', '```yaml']))]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/\[E_AFTER_MISSING\]/);
  });

  it('validate --json exits with the right code and prints JSON on stdout', () => {
    const r = runCli(['validate', '--json', writePlan(mutate(['claim_status: observed', 'claim_status: guessed']))]);
    expect(r.status).toBe(1);
    expect(JSON.parse(r.stdout).errors.map((e: { code: string }) => e.code)).toContain('E_SCENE_CLAIM_INVALID');
  });

  it('init writes ./plan.md by default and refuses a second run', () => {
    const cwd = dir();
    expect(runCli(['init'], cwd).status).toBe(0);
    expect(existsSync(path.join(cwd, 'plan.md'))).toBe(true);
    const again = runCli(['init'], cwd);
    expect(again.status).toBe(1);
    expect(again.stderr).toMatch(/--force/);
    expect(runCli(['init', '--force'], cwd).status).toBe(0);
  });

  it('build writes the bundle', () => {
    const plan = writePlan(template());
    const out = path.join(path.dirname(plan), 'site');
    const r = runCli(['build', plan, '--out', out]);
    expect(r.status).toBe(0);
    expect(listFiles(out)).toEqual(['index.html', 'storyboard.json']);
  });

  it('usage errors exit 1', () => {
    expect(runCli(['frobnicate']).status).toBe(1);
    expect(runCli(['validate']).status).toBe(1);
    expect(runCli(['build', writePlan(template())]).stderr).toMatch(/--out/);
  });
});
