import './styles.css';
import type { ClaimStatus, Diagnostic, Metric, MetricStatus, Phase, Scene, Storyboard, VisualStyle } from '../core/types';
import { PALETTES, type ThemeName } from './theme';
import { escapeHtml, inline, paragraphs } from './md';
import { World, webglAvailable } from './world';

type Mode = 'presenter' | 'playback';
type Tab = 'script' | 'constraints';

interface AppState {
  scene: number;
  mode: Mode;
  theme: ThemeName;
  style: VisualStyle;
  explode: boolean;
  xray: boolean;
  panelOpen: boolean;
  tab: Tab;
  playing: boolean;
  speed: number;
  muted: boolean;
  volume: number;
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
  style: 'drafting',
  explode: hash.get('explode') === '1',
  xray: hash.get('xray') === '1',
  panelOpen: !mobileQuery.matches,
  tab: hash.get('tab') === 'constraints' ? 'constraints' : 'script',
  playing: true,
  speed: SPEEDS.includes(Number(hash.get('speed'))) ? Number(hash.get('speed')) : 1,
  muted: false,
  volume: 0.8,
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
    <button type="button" class="tool" id="btn-style" aria-pressed="false" title="Visual style (V)"><span class="k" aria-hidden="true">V</span><span class="t" id="style-label">Couriers</span></button>
    <button type="button" class="tool" id="btn-explode" aria-pressed="false" title="Explode layers (E)"><span class="k" aria-hidden="true">E</span><span class="t">Explode</span></button>
    <button type="button" class="tool" id="btn-xray" aria-pressed="false" title="X-Ray (X)"><span class="k" aria-hidden="true">X</span><span class="t">X-Ray</span></button>
    <button type="button" class="tool" id="btn-reset" title="Reset camera (R)"><span class="k" aria-hidden="true">R</span><span class="t">Reset</span></button>
    <button type="button" class="tool" id="btn-theme" aria-pressed="false" title="Dark theme (T)"><span class="k" aria-hidden="true">T</span><span class="t">Dark</span></button>
    <button type="button" class="tool" id="btn-mode" aria-pressed="false" title="Playback mode (P)"><span class="k" aria-hidden="true">P</span><span class="t">Playback</span></button>
    <button type="button" class="tool" id="btn-panel" aria-pressed="true" aria-controls="panel" title="Script panel (S)"><span class="k" aria-hidden="true">S</span><span class="t">Script</span></button>
  </div>
</header>
<main class="body">
  <section class="stage" id="stage" aria-label="System diorama">
    <div class="overlay" id="overlay"></div>
    <div class="scene-chip" id="scene-chip" aria-live="polite"></div>
    <div class="legend" id="legend" aria-label="Legend"></div>
    <div class="captions" id="captions" aria-live="polite" hidden></div>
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
    <button type="button" class="ctl" id="btn-mute" aria-pressed="false">Mute</button>
    <label class="vol"><span class="sr">Volume</span><input type="range" id="volume" min="0" max="1" step="0.05" value="0.8" /></label>
  </div>
</footer>
<div class="dev-overlay" id="dev-overlay" role="alertdialog" aria-modal="false" aria-labelledby="dev-title" hidden></div>
<audio id="audio" preload="auto"></audio>
`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  title: $('title'),
  subtitle: $('subtitle'),
  overall: $('overall-status'),
  stage: $('stage'),
  overlay: $('overlay'),
  chip: $('scene-chip'),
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
  const p = PALETTES[state.theme];
  document.documentElement.dataset.theme = state.theme;
  const s = document.documentElement.style;
  for (const [k, v] of Object.entries(p)) s.setProperty(`--${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`, v);
}

function writeHash() {
  const h = new URLSearchParams();
  h.set('scene', String(state.scene + 1));
  if (state.theme !== 'light') h.set('theme', state.theme);
  if (sb && state.style !== sb.meta.visualStyle) h.set('style', state.style);
  if (state.explode) h.set('explode', '1');
  if (state.xray) h.set('xray', '1');
  if (state.mode === 'playback') h.set('mode', 'playback');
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

  el.baseline.innerHTML = `
    <h2 class="eyebrow">Baseline (Before)</h2>
    ${sb.beforeMetrics.length ? `<ul class="metrics compact">${sb.beforeMetrics.map(metricRow).join('')}</ul>` : `<p class="muted">No baseline metrics declared in the plan.</p>`}
  `;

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
  el.audioCtl.hidden = !sb.scenes.some((s) => s.audio);

  el.legend.innerHTML = `
    <span class="lg"><i class="sw solid"></i>Observed / verified</span>
    <span class="lg"><i class="sw dashed"></i>Planned</span>
    <span class="lg"><i class="sw risk"></i>Bottleneck / unmeasured</span>`;
}

function renderScene() {
  if (!sb) return;
  const sc = sb.scenes[state.scene];
  const n = sb.scenes.length;
  el.chip.innerHTML = `
    <div class="chip-top"><span class="mono">Scene ${sc.number} of ${n}</span><span class="phase-tag ph-${sc.phase}">${PHASE_LABEL[sc.phase]}</span>${statusBadge(sc.claimStatus)}</div>
    <h2 class="chip-title">${escapeHtml(sc.title)}</h2>`;
  el.counter.textContent = `${sc.number} / ${n}`;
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

function renderCaptions(progress: number) {
  if (!sb) return;
  const show = state.mode === 'playback';
  el.captions.hidden = !show;
  if (!show) return;
  const sc = sb.scenes[state.scene];
  const i = captionIndex(sc, progress);
  const text = sc.captions[i] ?? '';
  if (el.captions.dataset.key !== `${state.scene}:${i}`) {
    el.captions.dataset.key = `${state.scene}:${i}`;
    el.captions.innerHTML = `<p>${inline(text)}</p>`;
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
  b.style.setAttribute('aria-pressed', String(state.style === 'anthropomorphic'));
  b.explode.setAttribute('aria-pressed', String(state.explode));
  b.xray.setAttribute('aria-pressed', String(state.xray));
  b.theme.setAttribute('aria-pressed', String(state.theme === 'dark'));
  b.mode.setAttribute('aria-pressed', String(state.mode === 'playback'));
  b.panel.setAttribute('aria-pressed', String(state.panelOpen));
  b.play.textContent = state.playing ? 'Pause' : 'Play';
  b.play.setAttribute('aria-label', state.playing ? (state.mode === 'playback' ? 'Pause playback' : 'Pause simulation') : state.mode === 'playback' ? 'Start playback' : 'Resume simulation');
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
  world?.setScene(next);
  renderScene();
  writeHash();
  if (changed || state.mode === 'playback') startSceneAudio();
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
      if (audioActive) el.audio.play().catch(() => (audioActive = false));
      else startSceneAudio();
    } else el.audio.pause();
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

function stopAudio() {
  audioActive = false;
  el.audio.pause();
  el.audio.removeAttribute('src');
}

function startSceneAudio() {
  if (!sb) return;
  stopAudio();
  if (state.mode !== 'playback' || !state.playing) return;
  const sc = sb.scenes[state.scene];
  if (!sc.audio || !sc.audio.exists || state.muted) return;
  el.audio.src = sc.audio.src;
  el.audio.volume = state.volume;
  audioActive = true;
  el.audio.play().catch(() => {
    // Autoplay can be blocked. The scene then falls back to the duration timer.
    audioActive = false;
  });
}

el.audio.addEventListener('ended', () => {
  if (state.mode === 'playback' && audioActive) advance();
});
el.audio.addEventListener('error', () => {
  audioActive = false;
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

// ---------------- events ----------------

el.btn.style.addEventListener('click', () => setStyle(state.style === 'drafting' ? 'anthropomorphic' : 'drafting'));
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
el.btn.mute.addEventListener('click', () => {
  state.muted = !state.muted;
  el.audio.muted = state.muted;
  if (state.muted) stopAudio();
  else startSceneAudio();
  renderControls();
});
el.volume.addEventListener('input', () => {
  state.volume = Number(el.volume.value);
  el.audio.volume = state.volume;
});
el.speed.addEventListener('change', () => {
  state.speed = Number(el.speed.value);
  world?.sim.setSpeed(state.speed);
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
      const map: Record<string, () => void> = {
        v: () => el.btn.style.click(),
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
  world.onTick = playbackTick;
  world.onFirstFrame = () => showMessage('none');
  world.setScene(state.scene, true);
}

function loadStoryboard(next: Storyboard, keepScene: boolean) {
  const first = !sb;
  sb = next;
  if (first) state.style = (hash.get('style') as VisualStyle) === 'anthropomorphic' ? 'anthropomorphic' : (hash.get('style') as VisualStyle) === 'drafting' ? 'drafting' : sb.meta.visualStyle;
  const fromHash = Number(hash.get('scene'));
  state.scene = keepScene ? Math.min(state.scene, sb.scenes.length - 1) : Number.isFinite(fromHash) && fromHash >= 1 ? Math.min(fromHash - 1, sb.scenes.length - 1) : 0;
  renderStatic();
  renderControls();
  mountWorld();
  renderScene();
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
  goTo,
  setMode,
  setPlaying,
  setStyle,
  setTheme,
};

init();
