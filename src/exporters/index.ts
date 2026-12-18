import path from 'node:path';
import { audioManifestExporter } from './audio-manifest.js';
import { scriptExporter } from './script.js';
import { slidesExporter } from './slides.js';
import { EXPORT_FORMATS, type ExportContext, type ExportFormat, type ExportResult, type Exporter } from './types.js';
import { videoExporter } from './video.js';
import { webExporter } from './web.js';

export * from './types.js';

export const EXPORTERS: Record<ExportFormat, Exporter> = {
  web: webExporter,
  script: scriptExporter,
  'audio-manifest': audioManifestExporter,
  slides: slidesExporter,
  video: videoExporter,
};

export const ALL_FORMAT = 'all';

export function isExportFormat(s: string): s is ExportFormat {
  return (EXPORT_FORMATS as readonly string[]).includes(s);
}

/**
 * Runs every exporter into <outDir>/<format>/. Video runs before slides so that
 * frames rendered with --render-frames are embedded in the deck.
 */
export async function runAllExporters(ctx: ExportContext): Promise<ExportResult[]> {
  const order: ExportFormat[] = ['web', 'script', 'audio-manifest', 'video', 'slides'];
  const results: ExportResult[] = [];
  for (const format of order) {
    const options = { ...ctx.options };
    if (format === 'slides') options.framesDir = path.join(ctx.outDir, 'video', 'frames');
    results.push(await EXPORTERS[format].run({ ...ctx, outDir: path.join(ctx.outDir, format), options }));
  }
  return results;
}
