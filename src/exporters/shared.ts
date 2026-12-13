import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ClaimStatus, Metric, MetricStatus, Phase, Scene, Storyboard } from '../core/index.js';

export const SPEECH_WPM = 150;

export interface TimedScene {
  scene: Scene;
  startSec: number;
  endSec: number;
}

/** Gives each scene a cumulative start time from the durations of the scenes before it. */
export function timeline(sb: Storyboard): TimedScene[] {
  let t = 0;
  return sb.scenes.map((scene) => {
    const startSec = t;
    t += scene.durationSec;
    return { scene, startSec, endSec: t };
  });
}

export function totalSec(sb: Storyboard): number {
  return sb.scenes.reduce((n, s) => n + s.durationSec, 0);
}

export function mmss(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function frameName(scene: Scene): string {
  return `scene-${pad2(scene.number)}.png`;
}

export function phaseLabel(phase: Phase): string {
  return phase === 'before' ? 'BEFORE' : phase === 'after' ? 'AFTER' : 'SEQUENCE';
}

export function stamp(status: ClaimStatus | MetricStatus): string {
  return status.toUpperCase();
}

export function metricValue(m: Metric): string {
  return m.unit ? `${m.value} ${m.unit}` : m.value;
}

/** Removes inline code and bold marks so the text reads well aloud and on slides. */
export function plainText(s: string): string {
  return s.replace(/`([^`]*)`/g, '$1').replace(/\*\*(.+?)\*\*/g, '$1');
}

/** Joins the spoken paragraphs of a scene into one plain text. */
export function spokenText(scene: Scene): string {
  return scene.script.map(plainText).join('\n\n');
}

export function splitSentences(paragraph: string): string[] {
  return paragraph
    .split(/(?<=[.!?])\s+(?=\S)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!);
}

/** Writes a file below outDir and records its relative path. */
export function writeOut(outDir: string, files: string[], rel: string, data: string | Uint8Array, mode?: number): void {
  const abs = path.join(outDir, ...rel.split('/'));
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, data, mode === undefined ? undefined : { mode });
  files.push(rel);
}
