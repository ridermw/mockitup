import './styles.css';
import type { ClaimStatus, Diagnostic, Metric, MetricStatus, PartAction, Phase, Scene, Storyboard, VisualStyle } from '../core/types';
import { PALETTES, WORLDS, WORLD_LABELS, isWorld, type ThemeName, type WorldName } from './theme';
import { escapeHtml, inline, paragraphs } from './md';
import { World, webglAvailable } from './world';
import { CARTRIDGES } from './live-screen';

type Mode = 'presenter' | 'playback';
type Tab = 'script' | 'constraints';

interface AppState {
  scene: number;
  mode: Mode;
  theme: ThemeName;
  world: WorldName;
  style: VisualStyle;
  userView: boolean;
  baselineOpen: boolean;
  explode: boolean;
  xray: boolean;
  panelOpen: boolean;
  tab: Tab;
  playing: boolean;
  speed: number;
  muted: boolean;
  volume: number;
  narration: boolean;
  reducedMotion: boolean;
}

interface DevState {
  ok: boolean;
  file: string;
  storyboard: Storyboard | null;
  errors: Diagnostic[];
  warnings: Diagnostic[];
  version: number;
}

declare global {
  interface Window {
    __MOCKITUP_DEV__?: boolean;
    __mockitup?: unknown;
  }
}

const SPEEDS = [0.5, 1, 2];
const MOBILE = '(max-width: 759px)';
const PHASE_LABEL: Record<Phase, string> = { before: 'Before', transition: 'Sequence', after: 'After' };

const root = document.getElementById('app')!;
const hash = new URLSearchParams(location.hash.slice(1));
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const mobileQuery = window.matchMedia(MOBILE);

const state: AppState = {
  scene: 0,
  mode: hash.get('mode') === 'playback' ? 'playback' : 'presenter',
  theme: hash.get('theme') === 'dark' ? 'dark' : 'light',
  world: 'paper-drafting',
  style: 'drafting',
  userView: hash.get('user') !== '0',
  baselineOpen: hash.get('baseline') === '1',
  explode: hash.get('explode') === '1',
  xray: hash.get('xray') === '1',
  panelOpen: !mobileQuery.matches,
  tab: hash.get('tab') === 'constraints' ? 'constraints' : 'script',
  playing: true,
  speed: SPEEDS.includes(Number(hash.get('speed'))) ? Number(hash.get('speed')) : 1,
  muted: false,
  volume: 0.8,
  narration: hash.get('narration') !== '0',
  reducedMotion: hash.get('motion') === 'reduce' || motionQuery.matches,
};
if (hash.get('panel') === '0') state.panelOpen = false;
if (hash.get('panel') === '1') state.panelOpen = true;
if (hash.get('paused') === '1') state.playing = false;

let sb: Storyboard | null = null;
let world: World | null = null;
let webglError: string | null = hash.get('nowebgl') === '1' ? 'WebGL is turned off for this session (nowebgl flag).' : null;
let panelBeforePlayback = state.panelOpen;
let sceneElapsed = 0;
let audioActive = false;
type NarrationEngine = 'audio' | 'speech' | 'silent' | 'off';
let engine: NarrationEngine = 'off';
let speechToken = 0;
let speechStarted = false;
let speechEnded = false;
let speechChar = 0;
let speechLen = 1;
let speechWatchdog = 0;
let narrationProgress = 0;
let activeCue: string | null = null;
const SPEECH_WATCHDOG_MS = 1500;
let devErrors: { file: string; errors: Diagnostic[] } | null = null;

// ---------------- DOM skeleton ----------------

root.innerHTML = `
<a class="skip" href="#panel">Skip to script panel</a>
<header class="topbar">
  <div class="brand">
    <div class="brand-row">
      <span class="wordmark mono" aria-hidden="true">mockitup</span>
      <span class="badge" id="overall-status"></span>
    </div>
    <h1 id="title">mockitup</h1>
    <p id="subtitle" class="subtitle"></p>
  </div>
  <div class="tools" role="toolbar" aria-label="View controls">
    <div class="tgroup seg-ctl wide" role="group" aria-label="Visual style (V)">
      <span class="tg-k mono" aria-hidden="true">V</span>
      <button type="button" class="tool" id="btn-style-drafting" data-style="drafting" aria-pressed="true" title="Drafting style: flow particles (V)">Drafting</button>
      <button type="button" class="tool" id="btn-style-couriers" data-style="anthropomorphic" aria-pressed="false" title="Courier style: figures carry artifacts (V)">Couriers</button>
    </div>
    <div class="tgroup seg-ctl wide" role="group" aria-label="Visual world (W)">
      <span class="tg-k mono" aria-hidden="true">W</span>
      ${WORLDS.map((w) => `<button type="button" class="tool" data-world="${w}" aria-pressed="false" title="${WORLD_LABELS[w]} world (W)">${WORLD_LABELS[w]}</button>`).join('')}
    </div>
    <div class="tgroup narrow-only" role="group" aria-label="Look">
      <button type="button" class="tool" id="btn-style" title="Visual style (V)"><span class="t" id="style-label">Drafting</span></button>
      <button type="button" class="tool" id="btn-world" title="Visual world (W)"><span class="t" id="world-label">Paper</span></button>
    </div>
    <div class="tgroup" role="group" aria-label="Cutaway">
      <button type="button" class="tool" id="btn-explode" aria-pressed="false" title="Explode layers (E)"><span class="k" aria-hidden="true">E</span><span class="t">Explode</span></button>
      <button type="button" class="tool" id="btn-xray" aria-pressed="false" title="X-Ray (X)"><span class="k" aria-hidden="true">X</span><span class="t">X-Ray</span></button>
      <button type="button" class="tool" id="btn-reset" title="Reset camera (R)"><span class="k" aria-hidden="true">R</span><span class="t">Reset</span></button>
    </div>
    <div class="tgroup" role="group" aria-label="Panels and mode">
      <button type="button" class="tool" id="btn-user" aria-pressed="true" aria-controls="user-view" title="User View card (U)"><span class="k" aria-hidden="true">U</span><span class="t">User</span></button>
      <button type="button" class="tool" id="btn-theme" aria-pressed="false" title="Dark theme (T)"><span class="k" aria-hidden="true">T</span><span class="t">Dark</span></button>
      <button type="button" class="tool" id="btn-mode" aria-pressed="false" title="Playback mode (P)"><span class="k" aria-hidden="true">P</span><span class="t">Playback</span></button>
      <button type="button" class="tool" id="btn-panel" aria-pressed="true" aria-controls="panel" title="Script panel (S)"><span class="k" aria-hidden="true">S</span><span class="t">Script</span></button>
    </div>
  </div>
</header>
<main class="body">
  <section class="stage" id="stage" aria-label="System diorama" tabindex="-1">
    <div class="overlay" id="overlay"></div>
    <div class="scene-chip" id="scene-chip" aria-live="polite" data-obstacle="chip"></div>
    <div class="dock">
      <section class="user-view" id="user-view" aria-label="User View" aria-live="polite" data-obstacle="user" hidden></section>
      <div class="action-bar" id="action-bar" role="group" aria-label="Console controls" data-obstacle="actions" hidden></div>
      <div class="legend" id="legend" aria-label="Legend" data-obstacle="legend"></div>
    </div>
    <div class="captions" id="captions" aria-live="polite" data-obstacle="captions" hidden></div>
    <div class="node-tip" id="node-tip" role="tooltip" hidden></div>
    <nav class="node-nav sr" id="node-nav" aria-label="Diorama nodes. Focus a node to read its tooltip."></nav>
    <div class="stage-msg" id="stage-msg" role="status"></div>
    <div class="fallback" id="fallback" hidden></div>
  </section>
  <aside class="panel" id="panel" tabindex="-1" aria-label="Script and constraints">
    <div class="panel-head">
      <div class="tabs" role="tablist" aria-label="Panel">
        <button type="button" role="tab" id="tab-script" aria-controls="panel-body" aria-selected="true">Script</button>
        <button type="button" role="tab" id="tab-constraints" aria-controls="panel-body" aria-selected="false">Constraints</button>
      </div>
      <button type="button" class="icon-btn" id="btn-close-panel" aria-label="Close panel">Close</button>
    </div>
    <section class="baseline" id="baseline" aria-label="Baseline before the change"></section>
    <div class="panel-body" id="panel-body" role="tabpanel"></div>
  </aside>
</main>
<footer class="controls" aria-label="Scene controls">
  <div class="transport">
    <button type="button" class="ctl" id="btn-prev" aria-label="Previous scene">Prev</button>
    <button type="button" class="ctl primary" id="btn-play" aria-label="Pause simulation">Pause</button>
    <button type="button" class="ctl" id="btn-next" aria-label="Next scene">Next</button>
    <label class="speed"><span class="sr">Simulation speed</span>
      <select id="speed">${SPEEDS.map((s) => `<option value="${s}">${s}x</option>`).join('')}</select>
    </label>
    <span class="counter mono" id="counter"></span>
  </div>
  <div class="timeline" id="timeline" role="group" aria-label="Scene timeline"></div>
  <div class="audio-ctl" id="audio-ctl" hidden>
    <button type="button" class="ctl" id="btn-narration" aria-pressed="true" title="Voice walkthrough: plays scene audio, or reads the script with the browser voice">Narration</button>
    <button type="button" class="ctl" id="btn-mute" aria-pressed="false">Mute</button>
    <label class="vol"><span class="sr">Volume</span><input type="range" id="volume" min="0" max="1" step="0.05" value="0.8" /></label>
  </div>
</footer>
<div class="dev-overlay" id="dev-overlay" role="alertdialog" aria-modal="false" aria-labelledby="dev-title" hidden></div>
<audio id="audio" preload="auto"></audio>
`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const narrationBtn = $('btn-narration');
const el = {
  title: $('title'),
  subtitle: $('subtitle'),
  overall: $('overall-status'),
  stage: $('stage'),
  overlay: $('overlay'),
  chip: $('scene-chip'),
  userView: $('user-view'),
  tip: $('node-tip'),
  nodeNav: $('node-nav'),
  legend: $('legend'),
  captions: $('captions'),
  msg: $('stage-msg'),
  fallback: $('fallback'),
  panel: $('panel'),
  baseline: $('baseline'),
  body: $('panel-body'),
  tabScript: $('tab-script'),
  tabConstraints: $('tab-constraints'),
  timeline: $('timeline'),
  counter: $('counter'),
  audioCtl: $('audio-ctl'),
  audio: $<HTMLAudioElement>('audio'),
  speed: $<HTMLSelectElement>('speed'),
  volume: $<HTMLInputElement>('volume'),
  dev: $('dev-overlay'),
  btn: {
    style: $('btn-style'),
    styleLabel: $('style-label'),
    world: $('btn-world'),
    worldLabel: $('world-label'),
    user: $('btn-user'),
    explode: $('btn-explode'),
    xray: $('btn-xray'),
    reset: $('btn-reset'),
    theme: $('btn-theme'),
    mode: $('btn-mode'),
    panel: $('btn-panel'),
    close: $('btn-close-panel'),
    prev: $('btn-prev'),
    play: $('btn-play'),
    next: $('btn-next'),
    mute: $('btn-mute'),
  },
};

// ---------------- helpers ----------------

function statusBadge(status: ClaimStatus | MetricStatus): string {
  return `<span class="badge st-${status}">${status.toUpperCase()}</span>`;
}

function metricRow(m: Metric): string {
  const unmeasured = m.status === 'unmeasured';
  const value = `${escapeHtml(m.value)}${m.unit && !unmeasured ? ` <span class="unit">${escapeHtml(m.unit)}</span>` : ''}`;
  const src = m.source ? `<div class="src">Source: ${inline(m.source)}</div>` : '';
  return `<li class="metric${unmeasured ? ' unmeasured' : ''}"><div class="m-top"><span class="m-label">${escapeHtml(m.label)}</span>${statusBadge(m.status)}</div><div class="m-value mono">${value}</div>${src}</li>`;
}

function applyThemeVars() {
  const p = PALETTES[state.world][state.theme];
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.dataset.world = state.world;
  const s = document.documentElement.style;
  for (const [k, v] of Object.entries(p)) s.setProperty(`--${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, v || 'transparent');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.panel);
}

function writeHash() {
  const h = new URLSearchParams();
  h.set('scene', String(state.scene + 1));
  if (state.theme !== 'light') h.set('theme', state.theme);
  if (sb && state.world !== sb.meta.designLanguage) h.set('world', state.world);
  if (!state.userView) h.set('user', '0');
  if (sb && state.style !== sb.meta.visualStyle) h.set('style', state.style);
  if (state.explode) h.set('explode', '1');
  if (state.xray) h.set('xray', '1');
  if (state.mode === 'playback') h.set('mode', 'playback');
  if (!state.narration) h.set('narration', '0');
  history.replaceState(null, '', '#' + h.toString());
}

function captionIndex(scene: Scene, progress: number): number {
  const weights = scene.captions.map((c) => Math.max(1, c.split(/\s+/).length));
  const total = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i] / total;
    if (progress < acc) return i;
  }
  return Math.max(0, weights.length - 1);
}

// ---------------- rendering ----------------

function renderStatic() {
  if (!sb) return;
  document.title = `${sb.meta.title} | mockitup`;
  el.title.textContent = sb.meta.title;
  el.subtitle.textContent = sb.meta.subtitle;
  el.subtitle.hidden = !sb.meta.subtitle;
  el.overall.className = `badge st-${sb.meta.overallStatus}`;
  el.overall.textContent = `Plan ${sb.meta.overallStatus.toUpperCase()}`;

  renderBaseline();

  const total = sb.scenes.reduce((a, s) => a + s.durationSec, 0);
  const phases: { phase: Phase; scenes: Scene[] }[] = [];
  for (const s of sb.scenes) {
    const last = phases[phases.length - 1];
    if (last && last.phase === s.phase) last.scenes.push(s);
    else phases.push({ phase: s.phase, scenes: [s] });
  }
  el.timeline.innerHTML = phases
    .map(
      (g) => `<div class="phase ph-${g.phase}" style="flex-grow:${g.scenes.reduce((a, s) => a + s.durationSec, 0) / total}">
        <span class="phase-label">${PHASE_LABEL[g.phase]}</span>
        <div class="segs">${g.scenes
          .map(
            (s) =>
              `<button type="button" class="seg" data-scene="${s.index}" style="flex-grow:${s.durationSec}" aria-label="Scene ${s.number}: ${escapeHtml(s.title)}"><span class="seg-fill"></span><span class="seg-n mono">${s.number}</span></button>`,
          )
          .join('')}</div></div>`,
    )
    .join('');
  el.timeline.querySelectorAll<HTMLButtonElement>('.seg').forEach((b) => b.addEventListener('click', () => goTo(Number(b.dataset.scene))));

  el.legend.innerHTML = `
    <span class="lg"><i class="sw solid"></i>Observed / verified</span>
    <span class="lg"><i class="sw dashed"></i>Planned</span>
    <span class="lg"><i class="sw risk"></i>Bottleneck / unmeasured</span>`;
}

function baselineSummary(): string {
  if (!sb || !sb.beforeMetrics.length) return 'Baseline: no metrics declared';
  const counts = new Map<string, number>();
  for (const m of sb.beforeMetrics) counts.set(m.status, (counts.get(m.status) ?? 0) + 1);
  const order = ['observed', 'verified', 'planned', 'unmeasured'];
  return `Baseline: ${order.filter((k) => counts.get(k)).map((k) => `${counts.get(k)} ${k}`).join(', ')}`;
}

function renderBaseline() {
  if (!sb) return;
  const has = sb.beforeMetrics.length > 0;
  const open = state.baselineOpen && has;
  el.baseline.dataset.open = open ? '1' : '0';
  el.baseline.innerHTML = `
    <div class="bl-head">
      <h2 class="bl-chip"><span class="sr">Baseline (Before). </span><span aria-hidden="true" class="bl-eyebrow">Before</span> <span id="bl-summary">${escapeHtml(baselineSummary())}</span></h2>
      ${has ? `<button type="button" class="ctl bl-toggle" id="btn-baseline" aria-expanded="${open}" aria-controls="bl-list">${open ? 'Collapse' : 'Expand'}</button>` : ''}
    </div>
    ${has ? `<ul class="metrics compact" id="bl-list"${open ? '' : ' hidden'}>${sb.beforeMetrics.map(metricRow).join('')}</ul>` : ''}`;
  el.baseline.querySelector('#btn-baseline')?.addEventListener('click', () => {
    state.baselineOpen = !state.baselineOpen;
    renderBaseline();
    (el.baseline.querySelector('#btn-baseline') as HTMLElement | null)?.focus();
  });
}

function renderUserView() {
  if (!sb) return;
  const sc = sb.scenes[state.scene];
  const u = sc.userSurface;
  const visible = state.userView && !!u;
  el.userView.hidden = !visible;
  root.dataset.user = visible ? 'on' : 'off';
  if (!u) return;
  el.userView.dataset.kind = u.kind;
  const kindLabel = u.kind === 'terminal' ? 'Terminal' : u.kind === 'output' ? 'Output' : 'Interface';
  el.userView.innerHTML = `
    <div class="uv-head"><span class="uv-kind mono">User View · ${kindLabel}</span><span class="uv-title">${escapeHtml(u.title)}</span></div>
    <pre class="uv-body mono">${u.lines.map((line) => `<span class="uv-line${/^\s*[$>#]\s/.test(line) ? ' cmd' : ''}">${escapeHtml(line).replace(/\[UNMEASURED\]/g, '<span class="uv-unm">[UNMEASURED]</span>')}</span>`).join('\n')}</pre>`;
}

function renderScene() {
  if (!sb) return;
  const sc = sb.scenes[state.scene];
  const n = sb.scenes.length;
  el.chip.innerHTML = `
    <div class="chip-top"><span class="mono">Scene ${sc.number} of ${n}</span><span class="phase-tag ph-${sc.phase}">${PHASE_LABEL[sc.phase]}</span>${statusBadge(sc.claimStatus)}</div>
    <h2 class="chip-title">${escapeHtml(sc.title)}</h2>`;
  el.counter.textContent = `${sc.number} / ${n}`;
  renderUserView();
  el.timeline.querySelectorAll<HTMLButtonElement>('.seg').forEach((b) => {
    const i = Number(b.dataset.scene);
    b.classList.toggle('done', i < state.scene);
    b.classList.toggle('current', i === state.scene);
    if (i === state.scene) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  (el.btn.prev as HTMLButtonElement).disabled = state.scene === 0;
  (el.btn.next as HTMLButtonElement).disabled = state.scene === n - 1;
  renderPanel();
  renderCaptions(0);
  if (webglError) renderFallback();
}

function renderPanel() {
  if (!sb) return;
  const sc = sb.scenes[state.scene];
  el.tabScript.setAttribute('aria-selected', String(state.tab === 'script'));
  el.tabConstraints.setAttribute('aria-selected', String(state.tab === 'constraints'));
  el.tabScript.tabIndex = state.tab === 'script' ? 0 : -1;
  el.tabConstraints.tabIndex = state.tab === 'constraints' ? 0 : -1;
  el.body.setAttribute('aria-labelledby', state.tab === 'script' ? 'tab-script' : 'tab-constraints');
  if (state.tab === 'script') {
    const deltas = sc.deltas.length
      ? `<ul class="deltas">${sc.deltas
          .map((d) => {
            const label = d.kind === 'node' ? sb!.scope.nodes.find((x) => x.id === d.id)?.label : sb!.scope.flows.find((x) => x.id === d.id)?.label;
            return `<li><span class="d-kind mono">${d.kind}</span><span class="d-id">${escapeHtml(label ?? d.id)}</span><span class="d-change mono"><span class="st st-${d.from}">${d.from}</span> to <span class="st st-${d.to}">${d.to}</span></span></li>`;
          })
          .join('')}</ul>`
      : `<p class="muted">No state changes from the previous scene.</p>`;
    let audio = '';
    if (sc.audio) {
      audio = sc.audio.exists
        ? `<p class="audio-note">Audio track: <span class="mono">${escapeHtml(sc.audio.src)}</span></p>`
        : `<p class="audio-note warn">Audio file missing: <span class="mono">${escapeHtml(sc.audio.src)}</span>. Playback uses the ${sc.durationSec}s timer.</p>`;
    }
    el.body.innerHTML = `
      <div class="scene-head">
        <p class="eyebrow">Scene ${sc.number} · ${PHASE_LABEL[sc.phase]} · ${statusBadge(sc.claimStatus)}</p>
        <h2>${escapeHtml(sc.title)}</h2>
      </div>
      <div class="script">${paragraphs(sc.script)}</div>
      ${audio}
      <h3 class="eyebrow">Scene metrics</h3>
      ${sc.metrics.length ? `<ul class="metrics">${sc.metrics.map(metricRow).join('')}</ul>` : `<p class="muted">This scene declares no metrics.</p>`}
      <h3 class="eyebrow">State changes</h3>
      ${deltas}`;
  } else {
    const crit = sb.verificationCriteria.map((c) => `<li>${inline(c)}</li>`).join('');
    el.body.innerHTML = `
      <h3 class="eyebrow">Scope</h3>
      <div class="script">${paragraphs(sb.scope.summary)}</div>
      ${sb.scope.nonGoals.length ? `<h3 class="eyebrow">Non-goals</h3><ul class="plain">${sb.scope.nonGoals.map((g) => `<li>${inline(g)}</li>`).join('')}</ul>` : ''}
      <h3 class="eyebrow">Constraints</h3>
      ${sb.constraints.length ? `<ul class="plain">${sb.constraints.map((c) => `<li>${inline(c)}</li>`).join('')}</ul>` : `<p class="muted">The plan declares no constraints.</p>`}
      <h3 class="eyebrow">After ${statusBadge(sb.afterStatus)}</h3>
      <div class="script">${paragraphs(sb.afterSummary)}</div>
      <h3 class="eyebrow">Verification criteria</h3>
      <ol class="plain">${crit}</ol>
      <p class="muted small">${sb.validation.unmeasuredCount} unmeasured value(s). ${sb.validation.warnings.length} validation warning(s).</p>`;
  }
}

/** The last narration cue at or before the progress point (0 to 1), or null. */
function cueAt(scene: Scene, progress: number): string | null {
  let name: string | null = null;
  for (const c of scene.cues ?? []) if (c.ratio <= progress + 1e-6) name = c.name;
  return name;
}

function renderCaptions(progress: number) {
  if (!sb) return;
  narrationProgress = progress;
  const show = state.mode === 'playback';
  el.captions.hidden = !show;
  if (!show) {
    if (activeCue !== null) {
      activeCue = null;
      world?.setActiveCue(null);
    }
    return;
  }
  const sc = sb.scenes[state.scene];
  const i = captionIndex(sc, progress);
  const text = sc.captions[i] ?? '';
  const cue = cueAt(sc, progress);
  if (cue !== activeCue) {
    activeCue = cue;
    world?.setActiveCue(cue);
  }
  const key = `${state.scene}:${i}:${cue ?? ''}`;
  if (el.captions.dataset.key !== key) {
    el.captions.dataset.key = key;
    el.captions.innerHTML = `<p>${inline(text)}</p>${cue ? `<span class="cue-chip mono" aria-label="Narration cue ${escapeHtml(cue)}">cue: ${escapeHtml(cue)}</span>` : ''}`;
  }
  const seg = el.timeline.querySelector<HTMLElement>(`.seg[data-scene="${state.scene}"] .seg-fill`);
  if (seg) seg.style.transform = `scaleX(${Math.min(1, progress)})`;
}

function renderFallback() {
  if (!sb) return;
  el.fallback.hidden = false;
  el.fallback.innerHTML = `
    <div class="fb-head" role="alert"><strong>3D view unavailable.</strong> ${escapeHtml(webglError ?? '')} The text storyboard below shows the same content.</div>
    <ol class="fb-scenes">${sb.scenes
      .map(
        (s) => `<li class="${s.index === state.scene ? 'current' : ''}"><p class="eyebrow">Scene ${s.number} · ${PHASE_LABEL[s.phase]} · ${statusBadge(s.claimStatus)}</p>
        <h3>${escapeHtml(s.title)}</h3>
        <ul class="plain small">${Object.entries(s.nodeStates)
          .filter(([, v]) => v !== 'absent' && v !== 'normal')
          .map(([k, v]) => `<li><span class="mono">${escapeHtml(k)}</span>: ${v}</li>`)
          .join('')}</ul></li>`,
      )
      .join('')}</ol>`;
  el.fallback.querySelector('li.current')?.scrollIntoView({ block: 'nearest' });
}

function renderControls() {
  const b = el.btn;
  b.styleLabel.textContent = state.style === 'anthropomorphic' ? 'Couriers' : 'Drafting';
  b.worldLabel.textContent = WORLD_LABELS[state.world];
  document.querySelectorAll<HTMLButtonElement>('button[data-style]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.style === state.style)));
  document.querySelectorAll<HTMLButtonElement>('button[data-world]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.world === state.world)));
  b.user.setAttribute('aria-pressed', String(state.userView));
  (b.user as HTMLButtonElement).disabled = !!sb && !sb.scenes.some((x) => x.userSurface);
  b.explode.setAttribute('aria-pressed', String(state.explode));
  b.xray.setAttribute('aria-pressed', String(state.xray));
  b.theme.setAttribute('aria-pressed', String(state.theme === 'dark'));
  b.mode.setAttribute('aria-pressed', String(state.mode === 'playback'));
  b.panel.setAttribute('aria-pressed', String(state.panelOpen));
  b.play.textContent = state.playing ? 'Pause' : 'Play';
  b.play.setAttribute('aria-label', state.playing ? (state.mode === 'playback' ? 'Pause playback' : 'Pause simulation') : state.mode === 'playback' ? 'Start playback' : 'Resume simulation');
  narrationBtn.setAttribute('aria-pressed', String(state.narration));
  el.audioCtl.hidden = !(state.mode === 'playback' || (!!sb && sb.scenes.some((x) => x.audio)));
  b.mute.setAttribute('aria-pressed', String(state.muted));
  b.mute.textContent = state.muted ? 'Unmute' : 'Mute';
  el.speed.value = String(state.speed);
  el.volume.value = String(state.volume);
  root.dataset.mode = state.mode;
  root.dataset.panel = state.panelOpen ? 'open' : 'closed';
  root.dataset.style = state.style;
  el.panel.setAttribute('aria-hidden', String(!state.panelOpen));
  el.panel.inert = !state.panelOpen;
}

// ---------------- actions ----------------

function goTo(i: number) {
  if (!sb) return;
  const next = Math.max(0, Math.min(i, sb.scenes.length - 1));
  const changed = next !== state.scene;
  state.scene = next;
  sceneElapsed = 0;
  renderScene();
  world?.setScene(next);
  if (changed) applySceneView();
  renderNodeNav();
  writeHash();
  if (changed || state.mode === 'playback') startSceneAudio();
}

/** Applies the scene's authored view hints (from `animate` in the lexicon). Null hints keep the current setting. */
function applySceneView() {
  if (!sb) return;
  const v = sb.scenes[state.scene].view;
  if (!v) return;
  if (v.explode !== null && v.explode !== state.explode) toggle('explode');
  if (v.xray !== null && v.xray !== state.xray) toggle('xray');
  if (v.style !== null && v.style !== state.style) setStyle(v.style);
}

function setMode(m: Mode) {
  if (state.mode === m) return;
  state.mode = m;
  if (m === 'playback') {
    panelBeforePlayback = state.panelOpen;
    state.panelOpen = false;
    state.playing = true;
    world?.sim.setPlaying(true);
    sceneElapsed = 0;
    startSceneAudio();
  } else {
    state.panelOpen = panelBeforePlayback && !mobileQuery.matches;
    stopAudio();
  }
  renderControls();
  renderCaptions(0);
  writeHash();
}

function setPlaying(p: boolean) {
  state.playing = p;
  world?.sim.setPlaying(p);
  if (state.mode === 'playback') {
    if (p) {
      if (audioActive) {
        const token = speechToken;
        el.audio.play().catch(() => {
          if (token === speechToken) audioActive = false;
        });
      } else if (engine === 'speech' && speechStarted && !speechEnded) speech()?.resume();
      else startSceneAudio();
    } else {
      el.audio.pause();
      if (engine === 'speech') speech()?.pause();
    }
  }
  renderControls();
}

function toggle(key: 'explode' | 'xray') {
  state[key] = !state[key];
  if (key === 'explode') world?.setExplode(state.explode);
  else world?.setXray(state.xray);
  renderControls();
  writeHash();
}

function setStyle(s: VisualStyle) {
  state.style = s;
  world?.setStyle(s);
  renderControls();
  writeHash();
}

function setWorld(w: WorldName) {
  state.world = w;
  applyThemeVars();
  world?.setWorld(w);
  renderControls();
  writeHash();
}

function setUserView(on: boolean) {
  state.userView = on;
  renderUserView();
  renderControls();
  writeHash();
  world?.refreshFraming();
}

function setTheme(t: ThemeName) {
  state.theme = t;
  applyThemeVars();
  world?.setTheme(t);
  renderControls();
  writeHash();
}

function setPanel(open: boolean) {
  state.panelOpen = open;
  renderControls();
  if (open && mobileQuery.matches) el.panel.focus({ preventScroll: true });
}

function speech(): SpeechSynthesis | null {
  return typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined' ? window.speechSynthesis : null;
}

function stopAudio() {
  audioActive = false;
  el.audio.pause();
  el.audio.removeAttribute('src');
  speechToken++;
  window.clearTimeout(speechWatchdog);
  if (engine === 'speech') speech()?.cancel();
  engine = 'off';
}

/**
 * Starts the voice for the current scene. Order: the scene audio file, then the browser
 * speech voice, then a silent timer. The silent timer also applies when no voice starts
 * within SPEECH_WATCHDOG_MS (for example, a headless browser with no voices).
 */
function startSceneAudio() {
  if (!sb) return;
  stopAudio();
  if (state.mode !== 'playback' || !state.playing) return;
  const sc = sb.scenes[state.scene];
  engine = 'silent';
  if (!state.narration) return;
  if (sc.audio?.exists) {
    // src keeps literal file name characters; encode each segment so "#", "?", and "%" survive.
    el.audio.src = sc.audio.src.split('/').map(encodeURIComponent).join('/');
    el.audio.volume = state.volume;
    el.audio.muted = state.muted;
    // Loading a new src resets playbackRate to defaultPlaybackRate, so set both.
    el.audio.defaultPlaybackRate = el.audio.playbackRate = state.speed;
    audioActive = true;
    engine = 'audio';
    // stopAudio() bumps speechToken, so a later scene change marks this request as stale.
    const token = speechToken;
    el.audio.play().catch(() => {
      // A stale request was aborted by a scene change: leave the new scene's audio alone.
      if (token !== speechToken) return;
      // Autoplay can be blocked. The scene then falls back to the duration timer.
      audioActive = false;
      engine = 'silent';
    });
    return;
  }
  // The browser voice cannot be silenced mid-utterance, so muting skips it and the timer paces the scene.
  if (state.muted) return;
  const synth = speech();
  const text = sc.captions.join(' ').replace(/[`*_]/g, '');
  if (!synth || !text) return;
  const token = ++speechToken;
  const u = new SpeechSynthesisUtterance(text);
  const estSec = (sc.wordCount / 150) * 60;
  // The scene clock runs at state.speed, so the voice does too; otherwise 2x would cut it off at the 1.5x cap.
  u.rate = Math.min(10, Math.max(0.1, Math.min(1.5, Math.max(1, estSec / (sc.durationSec * 0.9))) * state.speed));
  u.volume = state.volume;
  u.lang = 'en-US';
  speechStarted = false;
  speechEnded = false;
  speechChar = 0;
  speechLen = Math.max(1, text.length);
  u.onstart = () => {
    if (token === speechToken) speechStarted = true;
  };
  u.onboundary = (e) => {
    if (token === speechToken) speechChar = e.charIndex;
  };
  u.onend = () => {
    if (token === speechToken) speechEnded = true;
  };
  u.onerror = () => {
    if (token === speechToken && engine === 'speech') engine = 'silent';
  };
  engine = 'speech';
  try {
    synth.cancel();
    synth.speak(u);
  } catch {
    engine = 'silent';
    return;
  }
  speechWatchdog = window.setTimeout(() => {
    if (token !== speechToken || speechStarted) return;
    synth.cancel();
    engine = 'silent';
  }, SPEECH_WATCHDOG_MS);
}

function setNarration(on: boolean) {
  state.narration = on;
  if (state.mode === 'playback') {
    const keep = sceneElapsed;
    startSceneAudio();
    sceneElapsed = keep;
  }
  renderControls();
  writeHash();
}

el.audio.addEventListener('ended', () => {
  if (state.mode === 'playback' && audioActive) advance();
});
el.audio.addEventListener('error', () => {
  audioActive = false;
  if (engine === 'audio') engine = 'silent';
});

function advance() {
  if (!sb) return;
  if (state.scene < sb.scenes.length - 1) goTo(state.scene + 1);
  else {
    setPlaying(false);
    renderCaptions(1);
  }
}

function playbackTick(dt: number) {
  if (!sb || state.mode !== 'playback' || !state.playing) return;
  const sc = sb.scenes[state.scene];
  let progress: number;
  if (audioActive && el.audio.duration > 0 && isFinite(el.audio.duration)) {
    progress = el.audio.currentTime / el.audio.duration;
  } else if (engine === 'speech' && speechStarted) {
    // The voice sets the pace. The scene waits for the voice to end, for at most 50% extra time.
    sceneElapsed += dt;
    const timed = sceneElapsed / sc.durationSec;
    progress = speechEnded ? 1 : Math.min(0.999, speechChar / speechLen);
    if ((speechEnded && timed >= 1) || timed >= 1.5) {
      advance();
      return;
    }
  } else {
    sceneElapsed += dt;
    progress = sceneElapsed / sc.durationSec;
    if (progress >= 1) {
      advance();
      return;
    }
  }
  renderCaptions(progress);
}

// ---------------- node tooltips ----------------

let tipId: string | null = null;
let tipPinned = false;

function tooltipHtml(id: string): string {
  if (!sb) return '';
  const sc = sb.scenes[state.scene];
  const node = sb.scope.nodes.find((n) => n.id === id);
  if (!node) return '';
  const label = (nid: string) => sb!.scope.nodes.find((n) => n.id === nid)?.label ?? nid;
  const st = sc.nodeStates[id] ?? 'normal';
  const layer = sb.scope.layers.find((l) => l.id === node.layer)?.label ?? node.layer;
  const sceneTip = sc.tooltips?.[id];
  const flows = sb.scope.flows.filter((f) => (f.from === id || f.to === id) && sc.flowStates[f.id] !== 'hidden');
  const flowLine = (f: (typeof flows)[number]) => {
    const inbound = f.to === id;
    const fs = sc.flowStates[f.id] ?? 'idle';
    return `<li class="tt-flow fs-${fs}"><span class="tt-dir mono" aria-label="${inbound ? 'incoming' : 'outgoing'}">${inbound ? 'IN' : 'OUT'}</span> ${escapeHtml(inbound ? label(f.from) : label(f.to))}: ${escapeHtml(f.label)} <span class="tt-fs mono">${fs}</span></li>`;
  };
  const ins = flows.filter((f) => f.to === id);
  const outs = flows.filter((f) => f.from === id);
  return `
    <div class="tt-head"><strong class="tt-label">${escapeHtml(node.label)}</strong><span class="tt-state mono st-${st}">${st.toUpperCase()}</span></div>
    <div class="tt-meta mono">${escapeHtml(node.type)} · ${escapeHtml(layer)}</div>
    ${sceneTip ? `<p class="tt-text">${escapeHtml(sceneTip)}</p>` : ''}
    ${node.description ? `<p class="tt-desc${sceneTip ? ' muted' : ''}">${escapeHtml(node.description)}</p>` : ''}
    ${ins.length + outs.length ? `<ul class="tt-flows">${[...ins, ...outs].map(flowLine).join('')}</ul>` : '<p class="tt-desc muted">No visible flows in this scene.</p>'}`;
}

function showTooltip(id: string | null, pin = false) {
  if (!sb || !id || (sb.scenes[state.scene].nodeStates[id] ?? 'normal') === 'absent') {
    tipId = null;
    tipPinned = false;
    el.tip.hidden = true;
    el.tip.removeAttribute('data-node');
    return;
  }
  tipId = id;
  tipPinned = pin;
  el.tip.dataset.node = id;
  el.tip.dataset.pinned = pin ? '1' : '0';
  el.tip.innerHTML = tooltipHtml(id);
  el.tip.hidden = false;
  positionTooltip();
}

function positionTooltip() {
  if (!tipId || el.tip.hidden || !world) return;
  const p = world.nodeScreen(tipId);
  if (!p) {
    el.tip.style.visibility = 'hidden';
    return;
  }
  el.tip.style.visibility = 'visible';
  const W = el.stage.clientWidth;
  const H = el.stage.clientHeight;
  const w = el.tip.offsetWidth;
  const h = el.tip.offsetHeight;
  let x = p.x + 16;
  let y = p.y - h - 12;
  if (x + w > W - 8) x = p.x - w - 16;
  if (y < 8) y = p.y + 16;
  x = Math.max(8, Math.min(x, W - w - 8));
  y = Math.max(8, Math.min(y, H - h - 8));
  el.tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

function renderNodeNav() {
  if (!sb) return;
  const sc = sb.scenes[state.scene];
  el.nodeNav.innerHTML = sb.scope.nodes
    .filter((n) => (sc.nodeStates[n.id] ?? 'normal') !== 'absent')
    .map((n) => `<button type="button" class="node-focus" data-node="${escapeHtml(n.id)}">${escapeHtml(n.label)}</button>`)
    .join('');
  if (tipId) showTooltip(tipId, tipPinned);
}

el.nodeNav.addEventListener('focusin', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-node]');
  if (b) showTooltip(b.dataset.node!, true);
});
el.nodeNav.addEventListener('focusout', (e) => {
  if (!el.nodeNav.contains(e.relatedTarget as Node)) showTooltip(null);
});

function cycleNodeFocus(dir: 1 | -1) {
  const btns = [...el.nodeNav.querySelectorAll<HTMLButtonElement>('.node-focus')];
  if (!btns.length) return;
  const cur = btns.findIndex((b) => b.dataset.node === tipId);
  const next = btns[(cur + dir + btns.length) % btns.length];
  next.focus();
}

// ---------------- assembly actions ----------------

const actionBar = document.getElementById('action-bar') as HTMLDivElement;
// Captions go beside the dock when the stage has room, otherwise above it (see .captions in styles.css).
const dockEl = actionBar.parentElement as HTMLElement;
const CAPTION_SIDE_MIN_STAGE = 760; // 430px for the User View card plus a readable caption box
function layoutCaptions() {
  const h = dockEl.offsetHeight;
  el.stage.style.setProperty('--dock-h', `${h > 0 ? h + 8 : 0}px`);
  const userOnly = el.userView.offsetHeight > 0 && actionBar.offsetHeight === 0;
  el.stage.dataset.capside = userOnly && el.stage.clientWidth >= CAPTION_SIDE_MIN_STAGE ? '1' : '0';
}
const captionObserver = new ResizeObserver(layoutCaptions);
captionObserver.observe(dockEl);
captionObserver.observe(el.stage);
const ACTION_LABELS: Partial<Record<PartAction, [string, string]>> = {
  'dpad:up': ['\u25B2', 'D-pad up'],
  'dpad:left': ['\u25C0', 'D-pad left'],
  'dpad:down': ['\u25BC', 'D-pad down'],
  'dpad:right': ['\u25B6', 'D-pad right'],
  'btn:a': ['A', 'A button'],
  'btn:b': ['B', 'B button'],
  'btn:start': ['Start', 'Start button'],
  'btn:select': ['Select', 'Select button'],
};

function sceneActions(): Set<PartAction> {
  const out = new Set<PartAction>();
  for (const n of sb?.scope.nodes ?? []) if (n.part?.action) out.add(n.part.action);
  if ([...out].some((a) => a.startsWith('dpad:'))) for (const d of ['up', 'left', 'down', 'right'] as const) out.add(`dpad:${d}`);
  return out;
}

function sceneDpadId(): string | undefined {
  return sb?.scope.nodes.find((n) => n.part?.action?.startsWith('dpad:'))?.id;
}

function runPartAction(cmd: PartAction, id?: string) {
  if (!world) return;
  if (cmd === 'toggle:explode') return toggle('explode');
  if (cmd === 'toggle:xray') return toggle('xray');
  world.pressAction(cmd, id ?? (cmd.startsWith('dpad:') ? sceneDpadId() : undefined));
  world.screenAction(cmd);
  renderActionBar();
}

function renderActionBar() {
  const show = !!world?.isAssembly && (world.hasLiveScreen || sceneActions().size > 0);
  actionBar.hidden = !show;
  if (!show || !world) {
    actionBar.innerHTML = '';
    return;
  }
  const cur = world.liveScreenState()?.cartridge ?? -1;
  const acts = sceneActions();
  const carts = world.hasLiveScreen
    ? `<div class="ab-row" role="group" aria-label="Cartridges">${CARTRIDGES.map(
        (c, i) => `<button type="button" class="ab-cart" data-cart="${i}" aria-pressed="${i === cur}" style="--cart:${c.color}">${escapeHtml(c.title)}</button>`,
      ).join('')}</div>`
    : '';
  const pads = (Object.keys(ACTION_LABELS) as PartAction[])
    .filter((a) => acts.has(a))
    .map((a) => `<button type="button" class="ab-act" data-act="${a}" aria-label="${ACTION_LABELS[a]![1]}" title="${ACTION_LABELS[a]![1]}">${ACTION_LABELS[a]![0]}</button>`)
    .join('');
  actionBar.innerHTML = carts + (pads ? `<div class="ab-row" role="group" aria-label="Controls">${pads}</div>` : '');
}

actionBar.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b || !world) return;
  if (b.dataset.cart) {
    world.selectCartridge(Number(b.dataset.cart));
    world.pressAction('cart:next');
    renderActionBar();
    (actionBar.querySelector(`[data-cart="${b.dataset.cart}"]`) as HTMLButtonElement | null)?.focus();
  } else if (b.dataset.act) {
    runPartAction(b.dataset.act as PartAction);
    (actionBar.querySelector(`[data-act="${b.dataset.act}"]`) as HTMLButtonElement | null)?.focus();
  }
});

let downAt: { x: number; y: number } | null = null;
el.stage.addEventListener('pointermove', (e) => {
  if (!world || tipPinned || e.pointerType === 'touch' || (e.target as HTMLElement).tagName !== 'CANVAS') return;
  const id = world.pickNode(e.clientX, e.clientY);
  if (id !== tipId) showTooltip(id);
  el.stage.style.cursor = id ? 'pointer' : '';
});
el.stage.addEventListener('pointerleave', () => {
  if (!tipPinned) showTooltip(null);
});
el.stage.addEventListener('pointerdown', (e) => {
  downAt = { x: e.clientX, y: e.clientY };
});
el.stage.addEventListener('pointerup', (e) => {
  if (!world || !downAt || (e.target as HTMLElement).tagName !== 'CANVAS') return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5;
  downAt = null;
  if (moved) return;
  const id = world.pickNode(e.clientX, e.clientY);
  let act = id ? world.partAction(id) : null;
  if (id && act) {
    if (act.startsWith('dpad:')) {
      // One D-pad part covers four directions. The click offset from its center picks one.
      const c = world.partScreenCenter(id);
      const sr = el.stage.getBoundingClientRect();
      if (c) {
        const dx = e.clientX - sr.left - c.x;
        const dy = e.clientY - sr.top - c.y;
        act = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'dpad:right' : 'dpad:left') : dy > 0 ? 'dpad:down' : 'dpad:up';
      }
    }
    runPartAction(act, id);
    showTooltip(id);
    return;
  }
  if (id && !(tipPinned && tipId === id)) showTooltip(id, true);
  else showTooltip(null);
});

// ---------------- events ----------------

el.btn.style.addEventListener('click', () => setStyle(state.style === 'drafting' ? 'anthropomorphic' : 'drafting'));
el.btn.world.addEventListener('click', () => setWorld(WORLDS[(WORLDS.indexOf(state.world) + 1) % WORLDS.length]));
el.btn.user.addEventListener('click', () => setUserView(!state.userView));
document.querySelectorAll<HTMLButtonElement>('button[data-style]').forEach((b) => b.addEventListener('click', () => setStyle(b.dataset.style as VisualStyle)));
document.querySelectorAll<HTMLButtonElement>('button[data-world]').forEach((b) => b.addEventListener('click', () => setWorld(b.dataset.world as WorldName)));
el.btn.explode.addEventListener('click', () => toggle('explode'));
el.btn.xray.addEventListener('click', () => toggle('xray'));
el.btn.reset.addEventListener('click', () => world?.resetCamera());
el.btn.theme.addEventListener('click', () => setTheme(state.theme === 'light' ? 'dark' : 'light'));
el.btn.mode.addEventListener('click', () => setMode(state.mode === 'presenter' ? 'playback' : 'presenter'));
el.btn.panel.addEventListener('click', () => setPanel(!state.panelOpen));
el.btn.close.addEventListener('click', () => {
  setPanel(false);
  el.btn.panel.focus();
});
el.btn.prev.addEventListener('click', () => goTo(state.scene - 1));
el.btn.next.addEventListener('click', () => goTo(state.scene + 1));
el.btn.play.addEventListener('click', () => setPlaying(!state.playing));
narrationBtn.addEventListener('click', () => setNarration(!state.narration));
el.btn.mute.addEventListener('click', () => {
  state.muted = !state.muted;
  el.audio.muted = state.muted;
  // A recorded track keeps playing muted so the scene timeline and captions hold their place.
  if (engine !== 'audio' && state.mode === 'playback') {
    const keep = sceneElapsed;
    startSceneAudio();
    sceneElapsed = keep;
  }
  renderControls();
});
el.volume.addEventListener('input', () => {
  state.volume = Number(el.volume.value);
  el.audio.volume = state.volume;
});
el.speed.addEventListener('change', () => {
  state.speed = Number(el.speed.value);
  world?.sim.setSpeed(state.speed);
  el.audio.defaultPlaybackRate = el.audio.playbackRate = state.speed;
});
for (const [tab, btn] of [
  ['script', el.tabScript],
  ['constraints', el.tabConstraints],
] as const) {
  btn.addEventListener('click', () => {
    state.tab = tab;
    renderPanel();
  });
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      state.tab = state.tab === 'script' ? 'constraints' : 'script';
      renderPanel();
      (state.tab === 'script' ? el.tabScript : el.tabConstraints).focus();
    }
  });
}

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target as HTMLElement;
  const typing = t.closest('input, select, textarea');
  if (e.key === 'Escape') {
    if (tipId) {
      const fromNav = el.nodeNav.contains(t);
      showTooltip(null);
      if (fromNav) el.stage.focus();
      return;
    }
    if (!el.dev.hidden && el.dev.dataset.dismissable === '1') {
      el.dev.hidden = true;
      return;
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    if (state.mode === 'playback') return setMode('presenter');
    if (state.panelOpen && mobileQuery.matches) {
      setPanel(false);
      el.btn.panel.focus();
    }
    return;
  }
  if (typing) return;
  const onButton = !!t.closest('button, [role="tab"], a');
  switch (e.key) {
    case 'ArrowRight':
      if (t.closest('[role="tab"]')) return;
      e.preventDefault();
      goTo(state.scene + 1);
      break;
    case 'ArrowLeft':
      if (t.closest('[role="tab"]')) return;
      e.preventDefault();
      goTo(state.scene - 1);
      break;
    case ' ':
      if (onButton) return;
      e.preventDefault();
      goTo(state.scene + 1);
      break;
    default: {
      const k = e.key.toLowerCase();
      if (/^[1-9]$/.test(k)) return goTo(Number(k) - 1);
      if (world?.isAssembly && !actionBar.hidden) {
        const keyAct: Record<string, PartAction> = { i: 'dpad:up', j: 'dpad:left', k: 'dpad:down', l: 'dpad:right' };
        if (e.key === 'Enter' && !onButton) keyAct.enter = 'btn:a';
        if (keyAct[k]) {
          e.preventDefault();
          return runPartAction(keyAct[k]);
        }
      }
      const map: Record<string, () => void> = {
        v: () => setStyle(state.style === 'drafting' ? 'anthropomorphic' : 'drafting'),
        w: () => setWorld(WORLDS[(WORLDS.indexOf(state.world) + 1) % WORLDS.length]),
        u: () => setUserView(!state.userView),
        n: () => cycleNodeFocus(e.shiftKey ? -1 : 1),
        e: () => el.btn.explode.click(),
        x: () => el.btn.xray.click(),
        r: () => el.btn.reset.click(),
        t: () => el.btn.theme.click(),
        p: () => el.btn.mode.click(),
        s: () => el.btn.panel.click(),
      };
      if (map[k]) {
        e.preventDefault();
        map[k]();
      }
    }
  }
});

motionQuery.addEventListener('change', () => {
  if (hash.get('motion') === 'reduce') return;
  state.reducedMotion = motionQuery.matches;
  root.dataset.motion = state.reducedMotion ? 'reduce' : 'full';
  world?.setReducedMotion(state.reducedMotion);
});

// ---------------- world lifecycle ----------------

function showMessage(kind: 'loading' | 'empty' | 'none', html = '') {
  el.msg.dataset.kind = kind;
  el.msg.innerHTML = html;
  el.msg.hidden = kind === 'none';
  root.setAttribute('aria-busy', String(kind === 'loading'));
}

function mountWorld() {
  if (!sb) return;
  world?.dispose();
  world = null;
  if (!webglError && !webglAvailable()) webglError = 'This browser or device does not provide WebGL.';
  if (webglError) {
    showMessage('none');
    root.dataset.webgl = 'off';
    renderFallback();
    return;
  }
  showMessage('loading', '<span class="spinner" aria-hidden="true"></span><span>Building diorama</span>');
  try {
    world = new World(el.stage, el.overlay, sb, {
      theme: state.theme,
      world: state.world,
      style: state.style,
      explode: state.explode,
      xray: state.xray,
      reducedMotion: state.reducedMotion,
    });
  } catch (err) {
    world = null;
    webglError = `The 3D renderer failed to start: ${(err as Error).message}`;
    showMessage('none');
    root.dataset.webgl = 'off';
    renderFallback();
    return;
  }
  world.sim.setSpeed(state.speed);
  world.sim.setPlaying(state.playing);
  world.onTick = (dt) => {
    playbackTick(dt);
    positionTooltip();
  };
  world.onFirstFrame = () => showMessage('none');
  world.onCartridge = () => renderActionBar();
  world.setScene(state.scene, true);
  renderNodeNav();
  renderActionBar();
}

// Drives playback when there is no 3D world (WebGL off or failed). The world drives it otherwise.
let fallbackLast = 0;
function fallbackClock(now: number) {
  requestAnimationFrame(fallbackClock);
  const dt = fallbackLast ? Math.min(0.1, Math.max(0, (now - fallbackLast) / 1000)) : 0;
  fallbackLast = now;
  if (world || !state.playing) return;
  playbackTick(dt * state.speed);
}
requestAnimationFrame(fallbackClock);

function loadStoryboard(next: Storyboard, keepScene: boolean) {
  const first = !sb;
  sb = next;
  if (first) {
    const hw = hash.get('world');
    state.world = isWorld(hw) ? hw : sb.meta.designLanguage ?? 'paper-drafting';
    applyThemeVars();
  }
  if (first) state.style = (hash.get('style') as VisualStyle) === 'anthropomorphic' ? 'anthropomorphic' : (hash.get('style') as VisualStyle) === 'drafting' ? 'drafting' : sb.meta.visualStyle;
  const fromHash = Number(hash.get('scene'));
  state.scene = keepScene ? Math.min(state.scene, sb.scenes.length - 1) : Number.isInteger(fromHash) && fromHash >= 1 ? Math.min(fromHash - 1, sb.scenes.length - 1) : 0;
  if (first) {
    // The opening scene's authored view hints apply unless the URL hash sets the same key.
    const v = sb.scenes[state.scene]?.view;
    if (v?.explode != null && !hash.has('explode')) state.explode = v.explode;
    if (v?.xray != null && !hash.has('xray')) state.xray = v.xray;
    if (v?.style != null && !hash.has('style')) state.style = v.style;
  }
  renderStatic();
  renderControls();
  renderScene();
  mountWorld();
  writeHash();
  if (state.mode === 'playback') startSceneAudio();
}

function showDevErrors(d: { file: string; errors: Diagnostic[] }) {
  devErrors = d;
  el.dev.hidden = false;
  el.dev.dataset.dismissable = sb ? '1' : '0';
  el.dev.innerHTML = `
    <div class="dev-card">
      <h2 id="dev-title">Plan has ${d.errors.length} validation error${d.errors.length === 1 ? '' : 's'}</h2>
      <p class="muted">Fix <span class="mono">${escapeHtml(d.file)}</span> and save. The view reloads when the plan validates.${sb ? ' The last valid storyboard stays visible behind this message.' : ''}</p>
      <ol class="dev-errors">${d.errors
        .map((e) => `<li><span class="mono code">${escapeHtml(e.code)}</span>${e.line ? `<span class="mono line">line ${e.line}</span>` : ''}<span class="msg">${escapeHtml(e.message)}</span></li>`)
        .join('')}</ol>
    </div>`;
}

function hideDevErrors() {
  devErrors = null;
  el.dev.hidden = true;
}

async function devLoad(first: boolean) {
  try {
    const r = await fetch('/__mockitup/state', { cache: 'no-store' });
    const d = (await r.json()) as DevState;
    if (d.ok && d.storyboard) {
      hideDevErrors();
      loadStoryboard(d.storyboard, !first);
    } else {
      if (!sb) showMessage('empty', '<strong>No valid storyboard yet.</strong><span>Fix the errors in the plan to render the diorama.</span>');
      showDevErrors({ file: d.file, errors: d.errors });
    }
  } catch (err) {
    showMessage('empty', `<strong>Cannot reach the dev server.</strong><span>${escapeHtml((err as Error).message)}</span>`);
  }
}

function init() {
  applyThemeVars();
  root.dataset.motion = state.reducedMotion ? 'reduce' : 'full';
  renderControls();
  const dataEl = document.getElementById('mockitup-data');
  if (dataEl?.textContent?.trim()) {
    try {
      loadStoryboard(JSON.parse(dataEl.textContent) as Storyboard, false);
    } catch (err) {
      showMessage('empty', `<strong>The embedded storyboard is not valid JSON.</strong><span>${escapeHtml((err as Error).message)}</span>`);
    }
  } else if (window.__MOCKITUP_DEV__) {
    showMessage('loading', '<span class="spinner" aria-hidden="true"></span><span>Loading plan</span>');
    void devLoad(true);
    const es = new EventSource('/__mockitup/events');
    es.addEventListener('update', () => void devLoad(false));
  } else {
    showMessage(
      'empty',
      '<strong>No storyboard loaded.</strong><span>Run <code>mockitup dev plan.md</code> or <code>mockitup build plan.md --out site</code> to create one.</span>',
    );
  }
}

window.__mockitup = {
  get state() {
    return { ...state };
  },
  get storyboard() {
    return sb;
  },
  get devErrors() {
    return devErrors;
  },
  get webglError() {
    return webglError;
  },
  snapshot: () => world?.snapshot() ?? null,
  liveScreen: () => world?.liveScreenState() ?? null,
  partAction: (cmd: PartAction, id?: string) => runPartAction(cmd, id),
  selectCartridge: (i: number) => {
    world?.selectCartridge(i);
    renderActionBar();
  },
  get isAssembly() {
    return !!world?.isAssembly;
  },
  goTo,
  settle: () => world?.settleTransients(),
  setPlaying,
  setStyle,
  setTheme,
  setWorld,
  setUserView,
  setNarration,
  get narration() {
    return { enabled: state.narration, engine, activeCue, progress: Math.round(narrationProgress * 1000) / 1000 };
  },
  cueBoxes: () => [...el.stage.querySelectorAll<HTMLElement>('.callout.cue-active')].map((e) => ({ target: e.dataset.target ?? '', cue: e.dataset.cue ?? null, text: (e.textContent ?? '').trim() })),
  showTooltip: (id: string | null) => showTooltip(id, true),
  get tooltip() {
    if (!tipId || el.tip.hidden) return null;
    const sr = el.stage.getBoundingClientRect();
    const r = el.tip.getBoundingClientRect();
    return { id: tipId, pinned: tipPinned, text: (el.tip.textContent ?? '').replace(/\s+/g, ' ').trim(), x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height };
  },
  pickAt: (x: number, y: number) => {
    const sr = el.stage.getBoundingClientRect();
    return world?.pickNode(sr.left + x, sr.top + y) ?? null;
  },
  nodeScreen: (id: string) => world?.nodeScreen(id) ?? null,
  partScreen: (id: string) => world?.partScreenCenter(id) ?? null,
  overlayBoxes: () => {
    const sr = el.stage.getBoundingClientRect();
    const pick = (sel: string) =>
      [...el.stage.querySelectorAll<HTMLElement>(sel)]
        .filter((e) => !e.hidden && e.offsetParent !== null && getComputedStyle(e).visibility === 'visible')
        .map((e) => {
          const r = e.getBoundingClientRect();
          return { text: (e.textContent ?? '').trim().slice(0, 40), x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height };
        });
    return { callouts: pick('.callout'), labels: pick('.lbl'), chrome: pick('[data-obstacle]') };
  },
};

init();
