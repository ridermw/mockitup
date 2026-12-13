import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { compilePlan, formatDiagnostic, type PlanCompileResult } from '../core/index.js';
import { ALL_FORMAT, EXPORTERS, EXPORT_FORMATS, isExportFormat, runAllExporters, type ExportContext, type ExportResult } from '../exporters/index.js';
import { writeWebBundle } from '../exporters/web.js';
import { templatePath } from './paths.js';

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

export function runInit(target = 'plan.md', opts: { force?: boolean; lexicon?: boolean } = {}, io: IO = defaultIO): number {
  const dest = path.resolve(target.endsWith('.md') ? target : path.join(target, 'plan.md'));
  if (existsSync(dest) && !opts.force) {
    io.err(`error: ${path.relative(process.cwd(), dest) || dest} already exists. Use --force to overwrite it.`);
    return 1;
  }
  mkdirSync(path.dirname(dest), { recursive: true });
  copyFileSync(templatePath(opts.lexicon), dest);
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

export { renderIndexHtml, type BundleOptions } from '../exporters/web.js';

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
  let copied: number;
  try {
    copied = writeWebBundle(r.storyboard, r.audioAssets, out).audioCopied;
  } catch (e) {
    io.err(`error: ${(e as Error).message}`);
    return 1;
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

// ---------- export ----------

export interface ExportCommandOptions {
  format?: string;
  out?: string;
  renderFrames?: boolean;
}

export function exportFormatList(): string {
  return [...EXPORT_FORMATS, ALL_FORMAT].join(', ');
}

/** Validates the plan, then writes one export format (or all formats) into opts.out. Writes nothing if the plan has errors. */
export async function runExport(planPath: string, opts: ExportCommandOptions = {}, io: IO = defaultIO): Promise<number> {
  const format = opts.format ?? '';
  if (format !== ALL_FORMAT && !isExportFormat(format)) {
    io.err(`error: unknown export format "${format}". Use one of: ${exportFormatList()}.`);
    return 1;
  }
  if (!opts.out) {
    io.err('error: export requires --out <dir>.');
    return 1;
  }
  if (!existsSync(planPath)) {
    io.err(`error: file not found: ${planPath}`);
    return 1;
  }
  const r = compileFile(planPath);
  printDiagnostics(r, planPath, io);
  if (!r.ok || !r.storyboard) {
    io.err('Export stopped. Fix the errors above and run the export again.');
    return 1;
  }
  const outDir = path.resolve(opts.out);
  const ctx: ExportContext = {
    storyboard: r.storyboard,
    planPath: path.resolve(planPath),
    outDir,
    audioAssets: r.audioAssets,
    options: { renderFrames: Boolean(opts.renderFrames) },
    log: (s) => io.out(s),
  };
  let results: ExportResult[];
  try {
    results = format === ALL_FORMAT ? await runAllExporters(ctx) : [await EXPORTERS[format].run(ctx)];
  } catch (e) {
    io.err(`error: ${(e as Error).message}`);
    return 1;
  }
  for (const res of results) {
    const rel = path.relative(process.cwd(), res.outDir) || '.';
    io.out(`Exported ${res.format} to ${rel}/ (${res.files.length} file(s)):`);
    for (const f of res.files) io.out(`  ${f}`);
  }
  return 0;
}
