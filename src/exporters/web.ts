import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { AudioAsset, Storyboard } from '../core/index.js';
import { viewerDir } from '../cli/paths.js';
import type { Exporter } from './types.js';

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

export interface WebBundleResult {
  files: string[];
  audioCopied: number;
}

/** Writes index.html, storyboard.json, and the existing audio files. Used by `build` and `export --format web`. */
export function writeWebBundle(storyboard: Storyboard, audioAssets: AudioAsset[], outDir: string): WebBundleResult {
  const html = renderIndexHtml({ storyboard, title: storyboard.meta.title });
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, 'index.html'), html);
  writeFileSync(path.join(outDir, 'storyboard.json'), JSON.stringify(storyboard, null, 2) + '\n');
  const files = ['index.html', 'storyboard.json'];
  let audioCopied = 0;
  for (const a of audioAssets) {
    if (!a.exists) continue;
    const dest = path.join(outDir, ...a.src.split('/'));
    mkdirSync(path.dirname(dest), { recursive: true });
    copyFileSync(a.absPath, dest);
    files.push(a.src);
    audioCopied++;
  }
  return { files, audioCopied };
}

export const webExporter: Exporter = {
  name: 'web',
  description: 'Self-contained viewer bundle (same output as "mockitup build")',
  async run(ctx) {
    const { files } = writeWebBundle(ctx.storyboard, ctx.audioAssets, ctx.outDir);
    return { format: 'web', outDir: ctx.outDir, files };
  },
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
