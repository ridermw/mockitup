import { createReadStream, existsSync, statSync, watch, type FSWatcher } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { PlanCompileResult } from '../core/index.js';
import { compileFile, defaultIO, renderIndexHtml, type IO } from './commands.js';

export interface DevServer {
  url: string;
  port: number;
  close: () => Promise<void>;
  /** Recompiles the plan and notifies browsers. Exposed for tests. */
  refresh: () => void;
  state: () => DevState;
}

export interface DevState {
  ok: boolean;
  file: string;
  storyboard: unknown;
  errors: PlanCompileResult['errors'];
  warnings: PlanCompileResult['warnings'];
  version: number;
}

const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.json': 'application/json',
};

export async function startDev(planPath: string, opts: { port?: number; host?: string } = {}, io: IO = defaultIO): Promise<DevServer> {
  const abs = path.resolve(planPath);
  if (!existsSync(abs)) throw new Error(`file not found: ${planPath}`);
  let result: PlanCompileResult = compileFile(abs);
  let version = 1;
  const clients = new Set<http.ServerResponse>();

  const state = (): DevState => ({
    ok: result.ok,
    file: path.basename(abs),
    storyboard: result.storyboard,
    errors: result.errors,
    warnings: result.warnings,
    version,
  });

  const report = () => {
    const s = state();
    if (s.ok) io.out(`[mockitup] ${s.file}: valid, ${result.warnings.length} warning(s). Viewer updated.`);
    else {
      io.err(`[mockitup] ${s.file}: ${result.errors.length} error(s). The browser shows the error overlay.`);
      for (const e of result.errors) io.err(`  line ${e.line ?? '?'}: [${e.code}] ${e.message}`);
    }
  };

  const refresh = () => {
    try {
      result = compileFile(abs);
    } catch (e) {
      result = {
        ok: false,
        storyboard: null,
        diagnostics: [],
        warnings: [],
        audioAssets: result.audioAssets,
        errors: [{ severity: 'error', code: 'E_READ', message: `Cannot read ${planPath}: ${(e as Error).message}` }],
      };
    }
    version++;
    report();
    for (const c of clients) c.write(`event: update\ndata: ${version}\n\n`);
    rewatch();
  };

  let html = '';
  const loadHtml = () => {
    html = renderIndexHtml({ storyboard: null, dev: true, title: 'mockitup dev' });
  };
  loadHtml();

  const server = http.createServer((req, res) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      res.writeHead(400, { 'content-type': 'text/plain' });
      res.end('Bad request: invalid URL');
      return;
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(html);
      return;
    }
    if (url.pathname === '/__mockitup/state' || url.pathname === '/storyboard.json') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(url.pathname === '/storyboard.json' ? result.storyboard : state()));
      return;
    }
    if (url.pathname === '/__mockitup/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`event: hello\ndata: ${version}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname.startsWith('/audio/')) {
      let src: string;
      try {
        src = decodeURIComponent(url.pathname.slice(1));
      } catch {
        res.writeHead(400, { 'content-type': 'text/plain' });
        res.end('Bad request: malformed URL encoding');
        return;
      }
      const asset = result.audioAssets.find((a) => a.src === src);
      let size = -1;
      try {
        if (asset) {
          const st = statSync(asset.absPath);
          if (st.isFile()) size = st.size;
        }
      } catch {
        // missing or unreadable: fall through to 404
      }
      if (asset && size >= 0) {
        const ext = path.extname(asset.absPath).toLowerCase();
        const stream = createReadStream(asset.absPath);
        // A read failure (for example, no permission) ends only this response.
        stream.on('error', () => {
          if (!res.headersSent) {
            res.writeHead(500, { 'content-type': 'text/plain' });
            res.end('Cannot read audio file');
          } else res.destroy();
        });
        stream.once('open', () => {
          res.writeHead(200, {
            'content-type': MIME[ext] ?? 'application/octet-stream',
            'content-length': size,
            'cache-control': 'no-store',
          });
          stream.pipe(res);
        });
        return;
      }
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
  });

  // Watch directories (editors often replace files, which breaks single-file watchers).
  let watchers: FSWatcher[] = [];
  let timer: NodeJS.Timeout | null = null;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(refresh, 120);
  };
  const watchedKey = { value: '' };
  /** The directory itself, or its nearest existing ancestor so its creation is noticed. */
  const existingAncestor = (dir: string): string => {
    let d = dir;
    while (!existsSync(d)) {
      const up = path.dirname(d);
      if (up === d) return d;
      d = up;
    }
    return d;
  };
  const rewatch = () => {
    const wanted = new Set<string>([path.dirname(abs)]);
    for (const a of result.audioAssets) wanted.add(path.dirname(a.absPath));
    const dirs = new Set([...wanted].map(existingAncestor));
    // The callbacks filter on `wanted`, so a change there must rebuild them even when `dirs` is unchanged.
    const key = [...dirs].sort().join('|') + '>' + [...wanted].sort().join('|');
    if (key === watchedKey.value) return;
    watchedKey.value = key;
    for (const w of watchers) w.close();
    watchers = [];
    const audioFiles = () => new Set(result.audioAssets.map((a) => a.absPath));
    const leadsToWanted = (p: string) => [...wanted].some((w) => w === p || w.startsWith(p + path.sep));
    for (const dir of dirs) {
      if (!existsSync(dir)) continue;
      try {
        watchers.push(
          watch(dir, (_event, name) => {
            if (!name) return schedule();
            const p = path.join(dir, name.toString());
            if (p === abs || audioFiles().has(p) || leadsToWanted(p)) schedule();
          }),
        );
      } catch {
        // directory not watchable; skip
      }
    }
  };
  rewatch();

  const port = opts.port ?? 4173;
  const host = opts.host ?? '127.0.0.1';
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', (e: NodeJS.ErrnoException) =>
        reject(e.code === 'EADDRINUSE' ? new Error(`port ${port} is in use. Pass --port <number> to choose another port.`) : e),
      );
      server.listen(port, host, () => resolve());
    });
  } catch (e) {
    if (timer) clearTimeout(timer);
    for (const w of watchers) w.close();
    watchers = [];
    throw e;
  }
  const actualPort = (server.address() as { port: number }).port;
  const url = `http://${host === '0.0.0.0' ? 'localhost' : host}:${actualPort}/`;
  io.out(`[mockitup] dev server: ${url}`);
  io.out(`[mockitup] watching ${path.relative(process.cwd(), abs) || abs} and its audio files. Press Ctrl+C to stop.`);
  report();

  return {
    url,
    port: actualPort,
    refresh,
    state,
    close: () =>
      new Promise<void>((resolve) => {
        if (timer) clearTimeout(timer);
        for (const w of watchers) w.close();
        for (const c of clients) c.end();
        server.close(() => resolve());
        server.closeAllConnections?.();
      }),
  };
}
