import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compilePlan, formatDiagnostic, type PlanCompileResult } from '../core/index.js';
import { templatePath, viewerDir } from './paths.js';

export interface IO {
  out: (s: string) => void;
  err: (s: string) => void;
}

export const defaultIO: IO = {
  out: (s) => process.stdout.write(s + '\n'),
  err: (s) => process.stderr.write(s + '\n'),
};

export function compileFile(planPath: string): PlanCompileResult {
  const abs = path.resolve(planPath);
  const source = readFileSync(abs, 'utf8');
  return compilePlan(source, { planPath: abs, fileExists: (p) => existsSync(p) });
}

// ---------- init ----------

export function runInit(target = 'plan.md', opts: { force?: boolean } = {}, io: IO = defaultIO): number {
  const dest = path.resolve(target.endsWith('.md') ? target : path.join(target, 'plan.md'));
  if (existsSync(dest) && !opts.force) {
    io.err(`error: ${path.relative(process.cwd(), dest) || dest} already exists. Use --force to overwrite it.`);
    return 1;
  }
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(templatePath(), dest);
  const rel = path.relative(process.cwd(), dest) || dest;
  io.out(`Created ${rel}`);
  io.out(`Next: edit the plan, then run "mockitup validate ${rel}" and "mockitup dev ${rel}".`);
  return 0;
}

// ---------- validate ----------

export function runValidate(planPath: string, opts: { json?: boolean } = {}, io: IO = defaultIO): number {
  if (!existsSync(planPath)) {
    if (opts.json) io.out(JSON.stringify({ ok: false, file: planPath, errors: [{ severity: 'error', code: 'E_FILE_NOT_FOUND', message: `File not found: ${planPath}` }], warnings: [] }, null, 2));
    else io.err(`error: file not found: ${planPath}`);
    return 1;
  }
  const r = compileFile(planPath);
  if (opts.json) {
    io.out(
      JSON.stringify(
        {
          ok: r.ok,
          file: planPath,
          errors: r.errors,
          warnings: r.warnings,
          summary: {
            errorCount: r.errors.length,
            warningCount: r.warnings.length,
            sceneCount: r.storyboard?.scenes.length ?? 0,
            unmeasuredCount: r.storyboard?.validation.unmeasuredCount ?? r.warnings.filter((w) => w.code === 'W_UNMEASURED').length,
          },
        },
        null,
        2,
      ),
    );
    return r.ok ? 0 : 1;
  }
  printDiagnostics(r, planPath, io);
  return r.ok ? 0 : 1;
}

function printDiagnostics(r: PlanCompileResult, planPath: string, io: IO) {
  for (const d of r.errors) io.err(formatDiagnostic(d, planPath));
  for (const d of r.warnings) io.err(formatDiagnostic(d, planPath));
  const scenes = r.storyboard ? `, ${r.storyboard.scenes.length} scenes` : '';
  const line = `${r.ok ? 'PASS' : 'FAIL'} ${planPath}: ${r.errors.length} error(s), ${r.warnings.length} warning(s)${scenes}`;
  if (r.ok) io.out(line);
  else io.err(line);
}

// ---------- build ----------

export interface BundleOptions {
  storyboard: unknown;
  dev?: boolean;
  title?: string;
}

/** Produces one self-contained index.html: viewer JS and CSS are inlined so the file also opens from disk. */
export function renderIndexHtml(opts: BundleOptions): string {
  const dir = viewerDir();
  const indexPath = path.join(dir, 'index.html');
  if (!existsSync(indexPath)) {
    throw new Error(`Viewer bundle not found at ${indexPath}. Run "npm run build" in the mockitup package first.`);
  }
  let html = readFileSync(indexPath, 'utf8');
  html = html.replace(/<script\b([^>]*)\bsrc="([^"]+)"([^>]*)><\/script>/g, (_m, _a, src: string) => {
    const code = readFileSync(path.join(dir, src), 'utf8').replace(/<\/script/gi, '<\\/script');
    return `<script type="module">${code}</script>`;
  });
  html = html.replace(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_m, href: string) => {
    const css = readFileSync(path.join(dir, href), 'utf8').replace(/<\/style/gi, '<\\/style');
    return `<style>${css}</style>`;
  });
  const data = opts.storyboard
    ? `<script id="mockitup-data" type="application/json">${JSON.stringify(opts.storyboard).replace(/</g, '\\u003c')}</script>`
    : '';
  const dev = opts.dev ? '<script>window.__MOCKITUP_DEV__ = true;</script>' : '';
  html = html.replace('</head>', () => `${dev}${data}</head>`);
  if (opts.title) html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(opts.title!)} | mockitup</title>`);
  return html;
}

export function runBuild(planPath: string, opts: { out?: string } = {}, io: IO = defaultIO): number {
  if (!existsSync(planPath)) {
    io.err(`error: file not found: ${planPath}`);
    return 1;
  }
  const r = compileFile(planPath);
  printDiagnostics(r, planPath, io);
  if (!r.ok || !r.storyboard) {
    io.err('Build stopped. Fix the errors above and run the build again.');
    return 1;
  }
  const out = path.resolve(opts.out ?? 'mockitup-build');
  mkdirSync(out, { recursive: true });
  let html: string;
  try {
    html = renderIndexHtml({ storyboard: r.storyboard, title: r.storyboard.meta.title });
  } catch (e) {
    io.err(`error: ${(e as Error).message}`);
    return 1;
  }
  writeFileSync(path.join(out, 'index.html'), html);
  writeFileSync(path.join(out, 'storyboard.json'), JSON.stringify(r.storyboard, null, 2) + '\n');
  let copied = 0;
  for (const a of r.audioAssets) {
    if (!a.exists) continue;
    const dest = path.join(out, ...a.src.split('/'));
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(a.absPath, dest);
    copied++;
  }
  const rel = path.relative(process.cwd(), out) || '.';
  io.out(`Built ${rel}/index.html (${r.storyboard.scenes.length} scenes, ${copied} audio file(s)).`);
  return 0;
}

export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(path.relative(dir, p).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
