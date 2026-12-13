import { existsSync } from 'node:fs';
import path from 'node:path';
import PptxGenJS from 'pptxgenjs';
import { UNMEASURED, type ClaimStatus, type Metric, type MetricStatus, type Phase, type Storyboard } from '../core/index.js';
import { frameName, metricValue, mmss, phaseLabel, plainText, spokenText, stamp, timeline, totalSec, writeOut } from './shared.js';
import type { Exporter } from './types.js';

// Paper-drafting palette. Each text color has a contrast ratio of 4.5:1 or more on PAPER (WCAG AA).
const PAPER = 'F6F4EF';
const PAPER_DARK = 'E9E5DB';
const INK = '1B1F24';
const MUTED = '4B5563';
const RULE = 'C9C3B5';
const EMERALD = '0B6E4F';
const COBALT = '1F4FA8';
const RUST = 'A8431B';
const SLATE = '3D4A5C';

const SANS = 'Arial';
const MONO = 'Courier New';
const W = 13.333;
const H = 7.5;
const M = 0.6;

const STATUS_COLOR: Record<ClaimStatus | MetricStatus, string> = {
  observed: SLATE,
  planned: COBALT,
  verified: EMERALD,
  unmeasured: RUST,
};
const PHASE_COLOR: Record<Phase, string> = { before: SLATE, transition: COBALT, after: EMERALD };

type Slide = PptxGenJS.Slide;

function badge(slide: Slide, text: string, color: string, x: number, y: number, w = 1.5): void {
  slide.addText(text, {
    x,
    y,
    w,
    h: 0.34,
    fontFace: MONO,
    fontSize: 11,
    bold: true,
    color,
    align: 'center',
    valign: 'middle',
    margin: 0,
    line: { color, width: 1.25 },
    fill: { color: PAPER },
  });
}

function heading(slide: Slide, text: string, y = 0.95, w = W - 2 * M): void {
  slide.addText(text, { x: M, y, w, h: 0.75, fontFace: SANS, fontSize: 30, bold: true, color: INK, valign: 'top', margin: 0, fit: 'shrink' });
  slide.addShape('line', { x: M, y: y + 0.82, w, h: 0, line: { color: RULE, width: 1 } });
}

function footer(slide: Slide, sb: Storyboard, n: number, total: number): void {
  slide.addText(sb.meta.title, { x: M, y: H - 0.45, w: 8, h: 0.3, fontFace: SANS, fontSize: 10, color: MUTED, margin: 0 });
  slide.addText(`${n} / ${total}`, { x: W - M - 2, y: H - 0.45, w: 2, h: 0.3, fontFace: MONO, fontSize: 10, color: MUTED, align: 'right', margin: 0 });
}

function label(slide: Slide, text: string, x: number, y: number, w: number): void {
  slide.addText(text.toUpperCase(), { x, y, w, h: 0.3, fontFace: MONO, fontSize: 11, bold: true, color: MUTED, margin: 0, charSpacing: 1 });
}

function bulletText(items: string[], fontSize = 15): PptxGenJS.TextProps[] {
  if (items.length === 0) return [{ text: 'None stated.', options: { fontFace: SANS, fontSize, color: MUTED, italic: true } }];
  return items.map((t) => ({
    text: plainText(t),
    options: { bullet: { indent: 14 }, breakLine: true, fontFace: SANS, fontSize, color: INK, paraSpaceAfter: 6 },
  }));
}

function metricRows(metrics: Metric[]): PptxGenJS.TableRow[] {
  const head = (text: string): PptxGenJS.TableCell => ({
    text,
    options: { bold: true, fontFace: MONO, fontSize: 10, color: INK, fill: { color: PAPER_DARK } },
  });
  const rows: PptxGenJS.TableRow[] = [[head('METRIC'), head('VALUE'), head('STATUS'), head('SOURCE')]];
  for (const m of metrics) {
    const unmeasured = m.value === UNMEASURED || m.status === 'unmeasured';
    rows.push([
      { text: plainText(m.label), options: { fontFace: SANS, fontSize: 11, color: INK } },
      { text: metricValue(m), options: { fontFace: MONO, fontSize: 11, bold: unmeasured, color: unmeasured ? RUST : INK } },
      { text: stamp(m.status), options: { fontFace: MONO, fontSize: 10, bold: true, color: STATUS_COLOR[m.status] } },
      { text: m.source ?? 'none', options: { fontFace: MONO, fontSize: 9, color: MUTED } },
    ]);
  }
  return rows;
}

function metricTable(slide: Slide, metrics: Metric[], x: number, y: number, w: number): void {
  if (metrics.length === 0) {
    slide.addText('No metrics.', { x, y, w, h: 0.3, fontFace: SANS, fontSize: 12, italic: true, color: MUTED, margin: 0 });
    return;
  }
  slide.addTable(metricRows(metrics), {
    x,
    y,
    w,
    colW: [w * 0.36, w * 0.22, w * 0.17, w * 0.25],
    border: { type: 'solid', pt: 0.75, color: RULE },
    fill: { color: PAPER },
    margin: [3, 5, 3, 5],
    valign: 'middle',
    autoPage: false,
  });
}

export function buildDeck(sb: Storyboard, framesDir?: string): PptxGenJS {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.title = sb.meta.title;
  pptx.subject = sb.meta.subtitle;
  pptx.company = 'mockitup';
  pptx.theme = { headFontFace: SANS, bodyFontFace: SANS };
  pptx.defineSlideMaster({ title: 'PAPER', background: { color: PAPER } });

  const total = sb.scenes.length + 4;
  let n = 0;
  const next = () => {
    n++;
    return pptx.addSlide({ masterName: 'PAPER' });
  };

  // Title
  {
    const s = next();
    s.addText(sb.meta.title, { x: M, y: 2.2, w: W - 2 * M, h: 1.3, fontFace: SANS, fontSize: 44, bold: true, color: INK, margin: 0, fit: 'shrink' });
    if (sb.meta.subtitle) s.addText(sb.meta.subtitle, { x: M, y: 3.55, w: W - 2 * M, h: 0.7, fontFace: SANS, fontSize: 22, color: MUTED, margin: 0 });
    s.addShape('line', { x: M, y: 4.45, w: 3, h: 0, line: { color: INK, width: 2 } });
    badge(s, `OVERALL: ${stamp(sb.meta.overallStatus)}`, STATUS_COLOR[sb.meta.overallStatus], M, 4.75, 2.9);
    s.addText(`${sb.scenes.length} scenes | ${mmss(totalSec(sb))}`, { x: M + 3.1, y: 4.75, w: 4, h: 0.34, fontFace: MONO, fontSize: 12, color: MUTED, valign: 'middle', margin: 0 });
    s.addNotes(`${sb.meta.title}. ${sb.meta.subtitle}`.trim());
    footer(s, sb, n, total);
  }

  // Before
  {
    const s = next();
    badge(s, 'BEFORE', PHASE_COLOR.before, M, 0.4);
    heading(s, 'Before: baseline');
    label(s, 'Summary', M, 1.95, 5.6);
    s.addText(bulletText(sb.beforeSummary, 14), { x: M, y: 2.3, w: 5.6, h: 4.5, valign: 'top', margin: 0, fit: 'shrink' });
    label(s, 'Baseline metrics', 6.6, 1.95, W - M - 6.6);
    metricTable(s, sb.beforeMetrics, 6.6, 2.3, W - M - 6.6);
    s.addNotes(sb.beforeSummary.map(plainText).join('\n\n'));
    footer(s, sb, n, total);
  }

  // Scenes
  for (const t of timeline(sb)) {
    const sc = t.scene;
    const s = next();
    badge(s, phaseLabel(sc.phase), PHASE_COLOR[sc.phase], M, 0.4);
    badge(s, stamp(sc.claimStatus), STATUS_COLOR[sc.claimStatus], M + 1.65, 0.4);
    s.addText(`SCENE ${sc.number} OF ${sb.scenes.length} | ${mmss(t.startSec)} + ${mmss(sc.durationSec)}`, {
      x: W - M - 5,
      y: 0.4,
      w: 5,
      h: 0.34,
      fontFace: MONO,
      fontSize: 11,
      color: MUTED,
      align: 'right',
      valign: 'middle',
      margin: 0,
    });
    heading(s, sc.title);

    const frame = framesDir ? path.join(framesDir, frameName(sc)) : '';
    const hasFrame = Boolean(frame && existsSync(frame));
    const leftW = 6.0;
    const rightX = M + leftW + 0.4;
    const rightW = W - M - rightX;

    label(s, 'Callouts', M, 1.95, leftW);
    const callouts: PptxGenJS.TextProps[] = sc.callouts.length
      ? sc.callouts.map((c) => [
          { text: `${c.target}: `, options: { fontFace: MONO, fontSize: 12, bold: true, color: c.severity === 'change' ? COBALT : c.severity === 'warning' ? RUST : INK } },
          { text: plainText(c.text), options: { fontFace: SANS, fontSize: 13, color: INK, breakLine: true } },
        ]).flat()
      : [{ text: 'No callouts.', options: { fontFace: SANS, fontSize: 12, italic: true, color: MUTED } }];
    s.addText(callouts, { x: M, y: 2.3, w: leftW, h: 1.9, valign: 'top', margin: 0, paraSpaceAfter: 6, fit: 'shrink' });

    label(s, 'Metrics', M, 4.35, leftW);
    metricTable(s, sc.metrics, M, 4.7, leftW);

    let surfaceY = 1.95;
    let surfaceH = H - 0.7 - surfaceY;
    if (hasFrame) {
      const fh = rightW * (9 / 16);
      s.addImage({ path: frame, x: rightX, y: 1.95, w: rightW, h: fh, altText: `Viewer frame for scene ${sc.number}: ${sc.title}` });
      surfaceY = 1.95 + fh + 0.15;
      surfaceH = H - 0.7 - surfaceY;
    }
    if (sc.userSurface && surfaceH > 0.6) {
      const us = sc.userSurface;
      const fontSize = hasFrame ? 9 : 12;
      const lineH = (fontSize * 1.25) / 72;
      const perLine = Math.floor(((rightW - 0.3) * 72) / (fontSize * 0.6));
      const rows = [us.title, ...us.lines].reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
      const boxH = Math.min(surfaceH, rows * lineH * 1.15 + 0.35);
      s.addText(
        [
          { text: `${us.kind.toUpperCase()}: ${us.title}`, options: { bold: true, color: 'B9E3D2', breakLine: true } },
          ...us.lines.map((l, i) => ({ text: l || ' ', options: { color: PAPER, breakLine: i < us.lines.length - 1 } })),
        ],
        {
          x: rightX,
          y: surfaceY,
          w: rightW,
          h: boxH,
          fontFace: MONO,
          fontSize,
          valign: 'top',
          fill: { color: INK },
          margin: 10,
          fit: 'shrink',
        },
      );
    }
    s.addNotes(spokenText(sc));
    footer(s, sb, n, total);
  }

  // After
  {
    const s = next();
    badge(s, 'AFTER', PHASE_COLOR.after, M, 0.4);
    badge(s, stamp(sb.afterStatus), STATUS_COLOR[sb.afterStatus], M + 1.65, 0.4);
    heading(s, 'After: verification');
    label(s, 'Result', M, 1.95, 5.6);
    s.addText(bulletText(sb.afterSummary, 14), { x: M, y: 2.3, w: 5.6, h: 4.5, valign: 'top', margin: 0, fit: 'shrink' });
    label(s, 'Verification criteria', 6.6, 1.95, W - M - 6.6);
    s.addText(bulletText(sb.verificationCriteria, 14), { x: 6.6, y: 2.3, w: W - M - 6.6, h: 4.5, valign: 'top', margin: 0, fit: 'shrink' });
    s.addNotes([...sb.afterSummary, ...sb.verificationCriteria].map(plainText).join('\n\n'));
    footer(s, sb, n, total);
  }

  // Constraints
  {
    const s = next();
    heading(s, 'Constraints', 0.6);
    s.addText(bulletText(sb.constraints, 15), { x: M, y: 1.7, w: W - 2 * M, h: H - 2.4, valign: 'top', margin: 0, fit: 'shrink' });
    s.addNotes(sb.constraints.map(plainText).join('\n\n'));
    footer(s, sb, n, total);
  }
  return pptx;
}

export const slidesExporter: Exporter = {
  name: 'slides',
  description: 'PowerPoint deck (deck.pptx) with speaker notes; embeds frames/scene-XX.png if present',
  async run(ctx) {
    const framesDir = ctx.options.framesDir ?? path.join(ctx.outDir, 'frames');
    const pptx = buildDeck(ctx.storyboard, framesDir);
    const data = (await pptx.write({ outputType: 'nodebuffer' })) as Uint8Array;
    const files: string[] = [];
    writeOut(ctx.outDir, files, 'deck.pptx', data);
    return { format: 'slides', outDir: ctx.outDir, files };
  },
};
