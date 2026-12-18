import type { Metric, Scene, Storyboard } from '../core/index.js';
import { metricValue, mmss, phaseLabel, stamp, timeline, totalSec, writeOut, type TimedScene } from './shared.js';
import type { Exporter } from './types.js';

function cell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
}

function metricTable(metrics: Metric[]): string[] {
  if (metrics.length === 0) return ['None.'];
  return [
    '| Metric | Value | Status | Source |',
    '| --- | --- | --- | --- |',
    ...metrics.map((m) => `| ${cell(m.label)} | ${cell(metricValue(m))} | ${stamp(m.status)} | ${cell(m.source ?? 'none')} |`),
  ];
}

function bullets(items: string[], empty = 'None stated.'): string[] {
  return items.length ? items.map((i) => `- ${i}`) : [empty];
}

function sceneSection(t: TimedScene, count: number): string[] {
  const s = t.scene;
  const cam = s.camera.focusNodes.length ? `${s.camera.preset} (${s.camera.focusNodes.join(', ')})` : s.camera.preset;
  const out = [
    `## Scene ${s.number} of ${count}: ${s.title}`,
    '',
    `\`${phaseLabel(s.phase)}\` \`${stamp(s.claimStatus)}\``,
    '',
    `- Start: ${mmss(t.startSec)}`,
    `- Duration: ${mmss(s.durationSec)}`,
    `- Camera: ${cam}`,
    '',
    '### Spoken script',
    '',
  ];
  for (const p of s.script) out.push(p, '');
  if (s.script.length === 0) out.push('No script.', '');
  out.push('### Callouts', '');
  out.push(...(s.callouts.length ? s.callouts.map((c) => `- **${c.target}** (${c.targetKind}, ${c.severity}): ${c.text}`) : ['None.']), '');
  out.push('### Metrics', '', ...metricTable(s.metrics), '');
  if (s.userSurface) {
    out.push(`### User surface (${s.userSurface.kind}): ${s.userSurface.title}`, '', '```text', ...s.userSurface.lines, '```', '');
  }
  out.push('### State changes', '');
  out.push(...(s.deltas.length ? s.deltas.map((d) => `- ${d.kind} \`${d.id}\`: ${d.from} -> ${d.to}`) : ['None.']), '');
  return out;
}

export function renderScriptMarkdown(sb: Storyboard): string {
  const tl = timeline(sb);
  const out = [
    `# ${sb.meta.title}`,
    '',
    ...(sb.meta.subtitle ? [sb.meta.subtitle, ''] : []),
    `Overall status: **${stamp(sb.meta.overallStatus)}**`,
    '',
    `Scenes: ${sb.scenes.length}. Total time: ${mmss(totalSec(sb))}.`,
    '',
    '## Before: baseline',
    '',
    ...bullets(sb.beforeSummary),
    '',
    '### Baseline metrics',
    '',
    ...metricTable(sb.beforeMetrics),
    '',
  ];
  for (const t of tl) out.push(...sceneSection(t, sb.scenes.length));
  out.push(
    '## After: verification',
    '',
    `After status: **${stamp(sb.afterStatus)}**`,
    '',
    ...bullets(sb.afterSummary),
    '',
    '### Verification criteria',
    '',
    ...bullets(sb.verificationCriteria),
    '',
    '## Constraints',
    '',
    ...bullets(sb.constraints),
    '',
  );
  return out.join('\n');
}

export interface ScriptCue {
  sceneId: string;
  number: number;
  title: string;
  phase: Scene['phase'];
  claimStatus: Scene['claimStatus'];
  startSec: number;
  durationSec: number;
  script: string[];
  callouts: Scene['callouts'];
  metrics: Scene['metrics'];
}

export function scriptCues(sb: Storyboard): ScriptCue[] {
  return timeline(sb).map(({ scene: s, startSec }) => ({
    sceneId: s.id,
    number: s.number,
    title: s.title,
    phase: s.phase,
    claimStatus: s.claimStatus,
    startSec,
    durationSec: s.durationSec,
    script: s.script,
    callouts: s.callouts,
    metrics: s.metrics,
  }));
}

export const scriptExporter: Exporter = {
  name: 'script',
  description: 'Presenter cue sheet (script.md) and structured cues (script.json)',
  async run(ctx) {
    const sb = ctx.storyboard;
    const files: string[] = [];
    writeOut(ctx.outDir, files, 'script.md', renderScriptMarkdown(sb));
    const json = {
      title: sb.meta.title,
      subtitle: sb.meta.subtitle,
      overallStatus: sb.meta.overallStatus,
      totalSec: totalSec(sb),
      cues: scriptCues(sb),
    };
    writeOut(ctx.outDir, files, 'script.json', JSON.stringify(json, null, 2) + '\n');
    return { format: 'script', outDir: ctx.outDir, files };
  },
};
