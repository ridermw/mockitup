#!/usr/bin/env node
// Headless browser verification for built mockitup bundles.
// Usage: node scripts/verify-browser.mjs [--shots <dir>] [--skip-build]
// Builds every example into out/<name>, opens each bundle from file:// in Chromium,
// checks console errors, overflow, contrast, tap targets, controls, and the simulation clock,
// and writes PNG screenshots when --shots is set.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const shotsDir = args.includes('--shots') ? path.resolve(args[args.indexOf('--shots') + 1]) : null;
const skipBuild = args.includes('--skip-build');
const EXAMPLES = ['disk-cleanup-cli', 'hammer-drafting', 'hammer-couriers', 'hammer-specimen'];
const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };
// Software WebGL in headless Chromium logs GPU stall notices. These are driver notes, not app errors.
const IGNORED = [/GPU stall due to ReadPixels/i, /GL Driver Message/i, /Automatic fallback to software WebGL/i];

let failures = 0;
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

if (!skipBuild) {
  for (const ex of EXAMPLES) {
    execFileSync('node', ['dist/cli.js', 'build', `examples/${ex}/plan.md`, '--out', `out/${ex}`], { cwd: root, stdio: 'pipe' });
  }
}
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

const url = (ex, hash = '') => `${pathToFileURL(path.join(root, 'out', ex, 'index.html')).href}${hash ? `#${hash}` : ''}`;

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

async function open(ex, hash, viewport = DESKTOP, extra = {}) {
  const context = await browser.newContext({ viewport, ...extra });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && !IGNORED.some((r) => r.test(m.text()))) errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  await page.goto(url(ex, hash));
  await page.waitForFunction(() => window.__mockitup && window.__mockitup.storyboard);
  await page.waitForTimeout(1800);
  return { page, context, errors };
}

const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const state = (page) => page.evaluate(() => window.__mockitup.state);
const snap = (page) => page.evaluate(() => window.__mockitup.snapshot());

async function shot(page, name) {
  if (!shotsDir) return;
  await page.screenshot({ path: path.join(shotsDir, name) });
  console.log(`      saved ${name}`);
}

// Text contrast: every visible text node against its first opaque ancestor background.
async function contrast(page) {
  return page.evaluate(() => {
    const parse = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const blend = (fg, bg) => ({
      r: fg.r * fg.a + bg.r * (1 - fg.a),
      g: fg.g * fg.a + bg.g * (1 - fg.a),
      b: fg.b * fg.a + bg.b * (1 - fg.a),
      a: 1,
    });
    const bgOf = (el) => {
      const layers = [];
      for (let n = el; n; n = n.parentElement) {
        const c = parse(getComputedStyle(n).backgroundColor);
        if (c && c.a > 0) {
          layers.push(c);
          if (c.a >= 0.99) break;
        }
      }
      let bg = parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
      for (const l of layers.reverse()) bg = blend(l, bg);
      return bg;
    };
    const bad = [];
    let checked = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    while (walker.nextNode()) {
      const t = walker.currentNode;
      const el = t.parentElement;
      if (!el || seen.has(el) || !t.textContent.trim()) continue;
      seen.add(el);
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (cs.visibility !== 'visible' || Number(cs.opacity) === 0 || r.width === 0 || r.height === 0) continue;
      if (el.closest('[hidden]') || el.closest('[aria-hidden="true"]')) continue;
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      // Disabled controls are exempt under WCAG 1.4.3.
      if (el.closest('button:disabled')) continue;
      let o = 1;
      for (let n = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
      if (o < 0.99) continue;
      const fg0 = parse(cs.color);
      if (!fg0) continue;
      const bg = bgOf(el);
      const fg = blend(fg0, bg);
      const L1 = lum(fg);
      const L2 = lum(bg);
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      const need = large ? 3 : 4.5;
      checked++;
      if (ratio < need) bad.push(`${el.tagName.toLowerCase()}.${el.className} "${t.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}`);
    }
    return { checked, bad };
  });
}

const EM_DASH = String.fromCharCode(0x2014);
const textHasEmDash = (page) => page.evaluate((d) => document.body.innerText.includes(d), EM_DASH);

// ---------- 1. Desktop Light, drafting ----------
{
  const { page, context, errors } = await open('disk-cleanup-cli', 'scene=3');
  const st = await state(page);
  check('light: default theme is light', st.theme === 'light');
  check('light: default style is drafting', st.style === 'drafting');
  const s = await snap(page);
  check('drafting: flow particles render on active flows', s.particles.length > 0, `${s.particles.length} particles`);
  check('drafting: no couriers in drafting style', s.couriers.length === 0);
  const c = await contrast(page);
  check('light: WCAG AA text contrast', c.bad.length === 0, `${c.checked} checked; ${c.bad.slice(0, 4).join('; ')}`);
  check('light: zero horizontal overflow', (await overflow(page)) <= 0);
  check('light: no em dash in rendered text', !(await textHasEmDash(page)));
  await shot(page, '01-desktop-light-drafting.png');

  // Scene navigation through buttons, keys, and the timeline.
  await page.click('#btn-next');
  check('controls: Next button advances scene', (await state(page)).scene === 3);
  await page.click('#btn-prev');
  check('controls: Prev button goes back', (await state(page)).scene === 2);
  await page.keyboard.press('ArrowRight');
  check('keys: ArrowRight advances', (await state(page)).scene === 3);
  await page.keyboard.press('ArrowLeft');
  check('keys: ArrowLeft goes back', (await state(page)).scene === 2);
  await page.keyboard.press('1');
  check('keys: digit 1 jumps to scene 1', (await state(page)).scene === 0);
  await page.click('.seg[data-scene="5"]');
  check('timeline: segment click jumps to scene 6', (await state(page)).scene === 5);
  await page.click('#tab-constraints');
  check('panel: Constraints tab opens', (await page.getAttribute('#tab-constraints', 'aria-selected')) === 'true');
  await page.click('#tab-script');
  check('panel: baseline strip stays visible', await page.isVisible('#baseline'));
  await page.click('#btn-panel');
  check('panel: S button closes the panel', (await state(page)).panelOpen === false);
  await page.keyboard.press('s');
  check('keys: S reopens the panel', (await state(page)).panelOpen === true);

  // Simulation clock: pause freezes, speed scales.
  await page.click('.seg[data-scene="2"]');
  await page.waitForTimeout(2000);
  await page.click('#btn-play');
  const p1 = await snap(page);
  await page.waitForTimeout(700);
  const p2 = await snap(page);
  check('clock: pause freezes simulation time', p1.simTime === p2.simTime && !p2.playing);
  check(
    'clock: pause freezes flow particles',
    JSON.stringify(p1.particles) === JSON.stringify(p2.particles),
  );
  await page.click('#btn-play');
  const rate = async () => {
    const a = await page.evaluate(() => [window.__mockitup.snapshot().simTime, performance.now()]);
    await page.waitForTimeout(1200);
    const b = await page.evaluate(() => [window.__mockitup.snapshot().simTime, performance.now()]);
    return (b[0] - a[0]) / ((b[1] - a[1]) / 1000);
  };
  await page.selectOption('#speed', '1');
  const r1 = await rate();
  await page.selectOption('#speed', '2');
  const r2 = await rate();
  await page.selectOption('#speed', '0.5');
  const r05 = await rate();
  check('clock: speed 2x runs about twice as fast as 1x', r2 / r1 > 1.6 && r2 / r1 < 2.4, `ratio ${(r2 / r1).toFixed(2)}`);
  check('clock: speed 0.5x runs about half as fast as 1x', r05 / r1 > 0.35 && r05 / r1 < 0.65, `ratio ${(r05 / r1).toFixed(2)}`);
  await page.selectOption('#speed', '1');
  check('light: zero console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

// ---------- 2. Desktop Dark, anthropomorphic couriers ----------
{
  const { page, context, errors } = await open('disk-cleanup-cli', 'scene=4');
  await page.click('#btn-theme');
  await page.click('#btn-style');
  await page.waitForTimeout(1500);
  const st = await state(page);
  check('dark: theme toggle switches to dark', st.theme === 'dark' && (await page.getAttribute('#btn-theme', 'aria-pressed')) === 'true');
  check('couriers: style toggle switches to anthropomorphic', st.style === 'anthropomorphic');
  const s1 = await snap(page);
  check('couriers: couriers render on active flows', s1.couriers.length > 0, `${s1.couriers.length} couriers`);
  check('couriers: at least one courier carries an envelope', s1.couriers.some((c) => c.carrying));
  check('couriers: no flow particles in courier style', s1.particles.length === 0);
  // Couriers move along paths between frames (no idle fidget, no teleport). Sample motion over time.
  const samples = [];
  for (let i = 0; i < 6; i++) {
    samples.push(await snap(page));
    await page.waitForTimeout(150);
  }
  const key = s1.couriers[0].key;
  const track = samples.map((s) => s.couriers.find((c) => c.key === key)).filter(Boolean);
  const steps = track.slice(1).map((c, i) => Math.hypot(c.x - track[i].x, c.z - track[i].z));
  check('couriers: couriers move while playing', steps.some((d) => d > 0.001));
  check('couriers: no teleport between samples', steps.every((d) => d < 2.5), steps.map((d) => d.toFixed(2)).join(','));
  await page.keyboard.press('p');
  await page.keyboard.press('Escape');
  await page.click('#btn-play');
  const f1 = await snap(page);
  await page.waitForTimeout(700);
  const f2 = await snap(page);
  check('couriers: pause freezes courier positions', JSON.stringify(f1.couriers) === JSON.stringify(f2.couriers));
  await page.click('#btn-play');
  await page.waitForTimeout(600);
  const c = await contrast(page);
  check('dark: WCAG AA text contrast', c.bad.length === 0, `${c.checked} checked; ${c.bad.slice(0, 4).join('; ')}`);
  check('dark: zero horizontal overflow', (await overflow(page)) <= 0);
  await shot(page, '02-desktop-dark-couriers.png');
  await page.keyboard.press('v');
  check('keys: V toggles style back to drafting', (await state(page)).style === 'drafting');
  await page.keyboard.press('t');
  check('keys: T toggles theme back to light', (await state(page)).theme === 'light');
  check('dark: zero console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

// ---------- 3. Explode, X-Ray, Playback ----------
{
  const { page, context, errors } = await open('disk-cleanup-cli', 'scene=3');
  const e0 = (await snap(page)).explode;
  await page.click('#btn-explode');
  await page.waitForTimeout(1200);
  const e1 = (await snap(page)).explode;
  check('explode: E expands layer spacing', e1 > e0 + 0.5, `${e0.toFixed(2)} -> ${e1.toFixed(2)}`);
  await page.click('#btn-xray');
  check('xray: X-Ray button sets aria-pressed', (await page.getAttribute('#btn-xray', 'aria-pressed')) === 'true');
  await page.keyboard.press('x');
  check('keys: X toggles X-Ray off', (await state(page)).xray === false);
  await page.keyboard.press('x');
  await page.keyboard.press('e');
  await page.waitForTimeout(1200);
  check('keys: E collapses layers', (await snap(page)).explode < e1 - 0.5);
  await page.keyboard.press('e');
  await page.click('#btn-reset');

  await page.click('#btn-mode');
  await page.waitForTimeout(1500);
  const st = await state(page);
  check('playback: P switches to playback mode', st.mode === 'playback' && st.playing);
  check('playback: captions are visible', await page.isVisible('#captions'));
  const cap = (await page.textContent('#captions')).trim();
  check('playback: captions show script text', cap.length > 0, cap.slice(0, 40));
  check('playback: zero horizontal overflow', (await overflow(page)) <= 0);
  await page.waitForTimeout(1200);
  await shot(page, '03-playback-explode-xray.png');
  // Auto-advance: jump to near the end of the scene through a short duration check.
  const before = (await state(page)).scene;
  const dur = await page.evaluate(() => window.__mockitup.storyboard.scenes[window.__mockitup.state.scene].durationSec);
  await page.selectOption('#speed', '2');
  const advanced = await page
    .waitForFunction((b) => window.__mockitup.state.scene === b + 1, before, { timeout: dur * 1000 + 8000, polling: 200 })
    .then(() => true)
    .catch(() => false);
  check('playback: timed auto-advance moves to the next scene', advanced, `duration ${dur}s at 2x`);
  await page.keyboard.press('Escape');
  check('keys: Escape leaves playback', (await state(page)).mode === 'presenter');
  check('explode/xray/playback: zero console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

// ---------- 4. Mobile 390x844 ----------
{
  const { page, context, errors } = await open('disk-cleanup-cli', 'scene=2', MOBILE, { isMobile: true, hasTouch: true });
  check('mobile: zero horizontal overflow', (await overflow(page)) <= 0);
  check('mobile: panel starts closed', (await state(page)).panelOpen === false);
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, select, input, [role="tab"]')]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        return r.width > 0 && r.height > 0 && cs.visibility === 'visible' && !b.closest('[hidden]');
      })
      .map((b) => ({ id: b.id || b.className, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height }))
      .filter((r) => r.w < 44 || r.h < 44),
  );
  check('mobile: tap targets are at least 44px', small.length === 0, JSON.stringify(small.slice(0, 4)));
  await page.tap('#btn-next');
  check('mobile: tap Next advances', (await state(page)).scene === 2);
  await page.waitForTimeout(1200);
  await shot(page, '04-mobile-390x844.png');
  await page.tap('#btn-panel');
  await page.waitForTimeout(400);
  check('mobile: script drawer opens', (await state(page)).panelOpen === true && (await page.isVisible('#panel')));
  check('mobile: zero horizontal overflow with drawer', (await overflow(page)) <= 0);
  const c = await contrast(page);
  check('mobile: WCAG AA text contrast', c.bad.length === 0, `${c.checked} checked; ${c.bad.slice(0, 4).join('; ')}`);
  await page.tap('#btn-close-panel');
  check('mobile: drawer closes', (await state(page)).panelOpen === false);
  check('mobile: zero console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

// ---------- 5. Reduced motion, WebGL error, every example ----------
{
  const { page, context, errors } = await open('disk-cleanup-cli', '', DESKTOP, { reducedMotion: 'reduce' });
  check('motion: prefers-reduced-motion is honored', (await state(page)).reducedMotion === true);
  check('motion: zero console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}
{
  const { page, context, errors } = await open('disk-cleanup-cli', 'nowebgl=1');
  check('webgl error: fallback storyboard is visible', await page.isVisible('#fallback'));
  const txt = await page.textContent('#fallback .fb-head');
  check('webgl error: message explains the problem', /WebGL/i.test(txt || ''), (txt || '').slice(0, 60));
  check('webgl error: zero console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

const HAMMER = [
  { ex: 'hammer-drafting', key: 'scene=1', keyName: '10-hammer-drafting-light-key.png', tr: 'scene=4', trName: '11-hammer-drafting-light-transition.png' },
  {
    ex: 'hammer-couriers',
    key: 'scene=1&style=anthropomorphic',
    keyName: '20-hammer-couriers-light-key.png',
    tr: 'scene=3&style=anthropomorphic',
    trName: '21-hammer-couriers-light-transition.png',
  },
  {
    ex: 'hammer-specimen',
    key: 'scene=4&theme=dark&style=anthropomorphic&xray=1',
    keyName: '30-hammer-specimen-dark-xray-key.png',
    tr: 'scene=5&theme=dark&style=anthropomorphic&xray=1&explode=1',
    trName: '31-hammer-specimen-dark-xray-transition.png',
  },
];
for (const h of HAMMER) {
  for (const [hash, name] of [
    [h.key, h.keyName],
    [h.tr, h.trName],
  ]) {
    const { page, context, errors } = await open(h.ex, hash);
    await page.waitForTimeout(800);
    const st = await state(page);
    const want = new URLSearchParams(hash);
    check(`${h.ex} ${hash}: scene and style load from hash`, st.scene === Number(want.get('scene')) - 1 && st.style === (want.get('style') || 'drafting'));
    check(`${h.ex} ${hash}: zero horizontal overflow`, (await overflow(page)) <= 0);
    const c = await contrast(page);
    check(`${h.ex} ${hash}: WCAG AA text contrast`, c.bad.length === 0, `${c.checked} checked; ${c.bad.slice(0, 3).join('; ')}`);
    check(`${h.ex} ${hash}: zero console errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    await shot(page, name);
    // Click through every scene so each one renders without errors.
    const n = await page.evaluate(() => window.__mockitup.storyboard.scenes.length);
    if (hash === h.key) {
      for (let i = 0; i < n; i++) {
        await page.evaluate((k) => window.__mockitup.goTo(k), i);
        await page.waitForTimeout(150);
      }
      check(`${h.ex}: all ${n} scenes render without errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
    }
    await context.close();
  }
}

await browser.close();
console.log(`\n${results.length - failures}/${results.length} checks passed.`);
process.exit(failures ? 1 : 0);
