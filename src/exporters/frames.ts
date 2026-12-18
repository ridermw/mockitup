import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AudioAsset, Storyboard } from '../core/index.js';
import { frameName } from './shared.js';
import { writeWebBundle } from './web.js';

export const FRAME_WIDTH = 1920;
export const FRAME_HEIGHT = 1080;
const SETTLE_MS = 1500;

type PlaywrightModule = typeof import('playwright');

async function loadPlaywright(): Promise<PlaywrightModule> {
  try {
    return await import('playwright');
  } catch {
    throw new Error(
      'Cannot load Playwright. --render-frames needs it. Install it with "npm install playwright" and "npx playwright install chromium", then run the export again.',
    );
  }
}

/**
 * Builds the web bundle into webDir, opens it from file:// in headless Chromium,
 * and writes one PNG per scene into framesDir. Returns the frame paths relative to framesDir.
 */
export async function renderFrames(
  storyboard: Storyboard,
  audioAssets: AudioAsset[],
  webDir: string,
  framesDir: string,
  log: (s: string) => void,
): Promise<string[]> {
  const { chromium } = await loadPlaywright();
  writeWebBundle(storyboard, audioAssets, webDir);
  mkdirSync(framesDir, { recursive: true });
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const written: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: FRAME_WIDTH, height: FRAME_HEIGHT }, deviceScaleFactor: 1 });
    // Paused with narration off: playback must not advance to the next scene while visuals settle.
    const url = `${pathToFileURL(path.join(webDir, 'index.html')).href}#scene=1&mode=playback&panel=0&paused=1&narration=0`;
    await page.goto(url);
    await page.waitForFunction(() => {
      const m = (window as unknown as { __mockitup?: { storyboard?: unknown } }).__mockitup;
      return Boolean(m && m.storyboard);
    });
    for (let i = 0; i < storyboard.scenes.length; i++) {
      const scene = storyboard.scenes[i]!;
      await page.evaluate((idx) => {
        (window as unknown as { __mockitup: { goTo(i: number): void } }).__mockitup.goTo(idx);
      }, i);
      await page.waitForTimeout(SETTLE_MS);
      // Clear the live-screen switch flash, then wait two frames so the cleared texture is drawn.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            (window as unknown as { __mockitup: { settle(): void } }).__mockitup.settle();
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          }),
      );
      const name = frameName(scene);
      await page.screenshot({ path: path.join(framesDir, name), type: 'png' });
      written.push(name);
      log(`  frame ${name} (${scene.title})`);
    }
  } finally {
    await browser.close();
  }
  return written;
}
