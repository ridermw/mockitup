import type { AudioAsset, Storyboard } from '../core/index.js';

export const EXPORT_FORMATS = ['web', 'script', 'audio-manifest', 'slides', 'video'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export interface ExportOptions {
  /** Video only: capture one PNG per scene with headless Chromium (needs Playwright). */
  renderFrames: boolean;
  /** Slides only: folder with scene-XX.png frames to embed. Default: <outDir>/frames. */
  framesDir?: string;
}

export interface ExportContext {
  storyboard: Storyboard;
  /** Absolute path of the source plan. */
  planPath: string;
  /** Absolute output folder. The exporter makes it if it does not exist. */
  outDir: string;
  audioAssets: AudioAsset[];
  options: ExportOptions;
  log: (message: string) => void;
}

export interface ExportResult {
  format: ExportFormat;
  outDir: string;
  /** Written files, relative to outDir, with forward slashes. */
  files: string[];
}

export interface Exporter {
  name: ExportFormat;
  description: string;
  run(ctx: ExportContext): Promise<ExportResult>;
}
