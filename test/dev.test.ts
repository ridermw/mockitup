import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDev, type DevServer, type DevState } from '../src/cli/dev.js';
import { TEMPLATE_PATH, captureIO } from './helpers.js';

interface StoryboardLike {
  meta: { title: string };
  scenes: unknown[];
}

describe('dev server', () => {
  let tmp: string;
  let plan: string;
  let server: DevServer;
  const io = captureIO();

  const getState = async (): Promise<DevState> => {
    const res = await fetch(new URL('/__mockitup/state', server.url));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    return (await res.json()) as DevState;
  };

  beforeAll(async () => {
    tmp = mkdtempSync(path.join(os.tmpdir(), 'mockitup-dev-'));
    plan = path.join(tmp, 'plan.md');
    copyFileSync(TEMPLATE_PATH, plan);
    server = await startDev(plan, { port: 0, host: '127.0.0.1' }, io);
  });

  afterAll(async () => {
    await server?.close();
    rmSync(tmp, { recursive: true, force: true });
  });

  it('listens on an ephemeral port', () => {
    expect(server.port).toBeGreaterThan(0);
    expect(server.url).toBe(`http://127.0.0.1:${server.port}/`);
    expect(io.outs.join('\n')).toMatch(/dev server: http:\/\/127\.0\.0\.1:/);
  });

  it('GET / returns the viewer HTML in dev mode', async () => {
    const res = await fetch(server.url);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toMatch(/<html/i);
    expect(html).toContain('window.__MOCKITUP_DEV__ = true;');
  });

  it('GET /__mockitup/state returns an ok state with the storyboard', async () => {
    const s = await getState();
    expect(s.ok).toBe(true);
    expect(s.file).toBe('plan.md');
    expect(s.errors).toEqual([]);
    const sb = s.storyboard as StoryboardLike;
    expect(sb.meta.title).toBe('Replace Me: System Name');
    expect(sb.scenes).toHaveLength(3);
  });

  it('GET /storyboard.json returns the storyboard and unknown paths 404', async () => {
    const sb = (await (await fetch(new URL('/storyboard.json', server.url))).json()) as StoryboardLike;
    expect(sb.scenes).toHaveLength(3);
    expect((await fetch(new URL('/nope', server.url))).status).toBe(404);
    expect((await fetch(new URL('/audio/missing.mp3', server.url))).status).toBe(404);
    expect((await fetch(new URL('/audio/%', server.url))).status).toBe(400);
    expect((await fetch(new URL('/__mockitup/state', server.url))).status).toBe(200);
  });

  it('reports errors after an invalid edit and keeps serving, then recovers', async () => {
    const original = readFileSync(plan, 'utf8');
    const before = (await getState()).version;

    writeFileSync(plan, original.replace('mockitup: 1', 'mockitup: 3'));
    server.refresh();
    const broken = await getState();
    expect(broken.ok).toBe(false);
    expect(broken.storyboard).toBeNull();
    expect(broken.errors.map((e) => e.code)).toContain('E_SCHEMA_VERSION');
    expect(broken.errors[0].line).toBe(2);
    expect(broken.version).toBeGreaterThan(before);
    expect(io.errs.join('\n')).toMatch(/\[E_SCHEMA_VERSION\]/);
    expect((await fetch(server.url)).status).toBe(200);

    writeFileSync(plan, original.replace('title: "Replace Me: System Name"', 'title: "Fixed"'));
    server.refresh();
    const fixed = await getState();
    expect(fixed.ok).toBe(true);
    expect((fixed.storyboard as StoryboardLike).meta.title).toBe('Fixed');
    expect(fixed.version).toBeGreaterThan(broken.version);
  });

  it('reports a read error when the plan disappears, without crashing', async () => {
    const original = readFileSync(plan, 'utf8');
    rmSync(plan);
    server.refresh();
    const s = await getState();
    expect(s.ok).toBe(false);
    expect(s.errors[0].code).toBe('E_READ');
    writeFileSync(plan, original);
    server.refresh();
    expect((await getState()).ok).toBe(true);
  });

  it('sends an SSE hello event on /__mockitup/events', async () => {
    const controller = new AbortController();
    const res = await fetch(new URL('/__mockitup/events', server.url), { signal: controller.signal });
    expect(res.headers.get('content-type')).toMatch(/text\/event-stream/);
    const reader = res.body!.getReader();
    const { value } = await reader.read();
    expect(new TextDecoder().decode(value)).toMatch(/^event: hello\ndata: \d+/);
    controller.abort();
    await reader.cancel().catch(() => undefined);
  });

  it('serves audio assets referenced by the plan', async () => {
    const original = readFileSync(plan, 'utf8');
    writeFileSync(path.join(tmp, 'scene-01.mp3'), Buffer.from([9, 8, 7]));
    writeFileSync(plan, original.replace('id: baseline', 'id: baseline\naudio: scene-01.mp3'));
    server.refresh();
    const res = await fetch(new URL('/audio/scene-01.mp3', server.url));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([9, 8, 7]);
    writeFileSync(plan, original);
    server.refresh();
  });

  it('answers 404 for an audio path that is a directory, and keeps serving', async () => {
    const original = readFileSync(plan, 'utf8');
    mkdirSync(path.join(tmp, 'clip-dir.mp3'));
    writeFileSync(plan, original.replace('id: baseline', 'id: baseline\naudio: clip-dir.mp3'));
    server.refresh();
    expect((await fetch(new URL('/audio/clip-dir.mp3', server.url))).status).toBe(404);
    expect((await fetch(new URL('/__mockitup/state', server.url))).status).toBe(200);
    writeFileSync(plan, original);
    server.refresh();
  });

  it('answers 500 for an unreadable audio file, and keeps serving', async () => {
    if (process.platform === 'win32' || process.getuid?.() === 0) return;
    const original = readFileSync(plan, 'utf8');
    const clip = path.join(tmp, 'locked.mp3');
    writeFileSync(clip, Buffer.from([1]));
    chmodSync(clip, 0o000);
    writeFileSync(plan, original.replace('id: baseline', 'id: baseline\naudio: locked.mp3'));
    server.refresh();
    try {
      expect((await fetch(new URL('/audio/locked.mp3', server.url))).status).toBe(500);
      expect((await fetch(new URL('/__mockitup/state', server.url))).status).toBe(200);
    } finally {
      chmodSync(clip, 0o644);
      writeFileSync(plan, original);
      server.refresh();
    }
  });

  it('notices an audio folder that is created after the server starts', async () => {
    const original = readFileSync(plan, 'utf8');
    writeFileSync(plan, original.replace('id: baseline', 'id: baseline\naudio: later/voice/intro.mp3'));
    server.refresh();
    expect((await getState()).storyboard).not.toBeNull();
    const clipExists = async () => ((await getState()).storyboard as { scenes: { audio: { exists: boolean } | null }[] }).scenes[0].audio?.exists;
    expect(await clipExists()).toBe(false);
    mkdirSync(path.join(tmp, 'later', 'voice'), { recursive: true });
    await new Promise((r) => setTimeout(r, 400));
    writeFileSync(path.join(tmp, 'later', 'voice', 'intro.mp3'), Buffer.from([1, 2]));
    let exists = false;
    for (let i = 0; i < 40 && !exists; i++) {
      await new Promise((r) => setTimeout(r, 100));
      exists = (await clipExists()) === true;
    }
    expect(exists).toBe(true);
    writeFileSync(plan, original);
    server.refresh();
  });

  it('answers 400 for a request target that is not a valid URL, and keeps serving', async () => {
    const status = await new Promise<string>((resolve, reject) => {
      const sock = net.connect(server.port, '127.0.0.1', () => sock.end('GET //[ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'));
      let data = '';
      sock.on('data', (d) => (data += d));
      sock.on('end', () => resolve(data.split('\r\n')[0]));
      sock.on('error', reject);
    });
    expect(status).toMatch(/^HTTP\/1\.1 400/);
    expect((await fetch(new URL('/__mockitup/state', server.url))).status).toBe(200);
  });

  it('notices a new missing audio folder when the watched ancestor stays the same', async () => {
    const original = readFileSync(plan, 'utf8');
    const clipExists = async () => ((await getState()).storyboard as { scenes: { audio: { exists: boolean } | null }[] }).scenes[0].audio?.exists;
    writeFileSync(plan, original.replace('id: baseline', 'id: baseline\naudio: first/a/one.mp3'));
    server.refresh();
    writeFileSync(plan, original.replace('id: baseline', 'id: baseline\naudio: second/b/two.mp3'));
    server.refresh();
    expect(await clipExists()).toBe(false);
    mkdirSync(path.join(tmp, 'second', 'b'), { recursive: true });
    await new Promise((r) => setTimeout(r, 400));
    writeFileSync(path.join(tmp, 'second', 'b', 'two.mp3'), Buffer.from([1]));
    let exists = false;
    for (let i = 0; i < 40 && !exists; i++) {
      await new Promise((r) => setTimeout(r, 100));
      exists = (await clipExists()) === true;
    }
    expect(exists).toBe(true);
    writeFileSync(plan, original);
    server.refresh();
  });
});

describe('dev server startup errors', () => {
  it('rejects a missing plan file', async () => {
    await expect(startDev(path.join(os.tmpdir(), 'mockitup-does-not-exist', 'plan.md'), { port: 0 }, captureIO())).rejects.toThrow(/file not found/);
  });

  it('closes its file watchers when the port is in use', async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), 'mockitup-dev-busy-'));
    const plan = path.join(tmp, 'plan.md');
    copyFileSync(TEMPLATE_PATH, plan);
    const first = await startDev(plan, { port: 0, host: '127.0.0.1' }, captureIO());
    // Let handles from earlier tests finish closing so the count is stable.
    await new Promise((r) => setTimeout(r, 100));
    const before = process.getActiveResourcesInfo().filter((r) => r === 'FSEventWrap').length;
    try {
      await expect(startDev(plan, { port: first.port, host: '127.0.0.1' }, captureIO())).rejects.toThrow(/in use/);
      await new Promise((r) => setTimeout(r, 100));
      expect(process.getActiveResourcesInfo().filter((r) => r === 'FSEventWrap').length).toBe(before);
    } finally {
      await first.close();
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
