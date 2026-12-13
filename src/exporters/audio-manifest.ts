import type { Scene, Storyboard } from '../core/index.js';
import { SPEECH_WPM, escapeXml, pad2, plainText, spokenText, splitSentences, timeline, totalSec, writeOut } from './shared.js';
import type { Exporter } from './types.js';

export const PARAGRAPH_BREAK_MS = 600;

/** Target audio path for a scene: the plan's own audio src, or a suggested name. */
export function audioTarget(scene: Scene): string {
  return scene.audio?.src ?? `audio/scene-${pad2(scene.number)}-${scene.id}.mp3`;
}

/** SSML 1.1 document: one <p> per paragraph, one <s> per sentence, a <break> between paragraphs. */
export function toSsml(paragraphs: string[], lang = 'en-US'): string {
  const body = paragraphs
    .map((p) => `<p>${splitSentences(plainText(p)).map((s) => `<s>${escapeXml(s)}</s>`).join('')}</p>`)
    .join(`<break time="${PARAGRAPH_BREAK_MS}ms"/>`);
  return `<speak version="1.1" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${lang}">${body}</speak>`;
}

export function audioManifest(sb: Storyboard) {
  return {
    title: sb.meta.title,
    totalSec: totalSec(sb),
    voice: {
      language: 'en-US',
      rateWpm: SPEECH_WPM,
      style: 'calm, neutral narrator',
      gender: 'any',
      format: { container: 'mp3', sampleRateHz: 48000, channels: 1 },
    },
    engineNotes: [
      'Each scene has plain text and SSML. Use "ssml" if the engine supports SSML, else use "text".',
      'Write each clip to "targetFile", relative to the audio_base_path folder of the plan (default: the plan folder). Then add "audio: <targetFile>" to the scene block in the plan so the viewer plays it.',
      'Keep each clip shorter than durationSec. If estimatedSpeechSec is near durationSec, increase the scene duration or shorten the script.',
      'The SSML uses only <speak>, <p>, <s>, and <break>. Most engines (Azure, Google, Amazon Polly, Piper with SSML) accept these elements.',
      `estimatedSpeechSec uses ${SPEECH_WPM} words per minute.`,
    ],
    scenes: timeline(sb).map(({ scene: s, startSec }) => ({
      sceneId: s.id,
      number: s.number,
      title: s.title,
      targetFile: audioTarget(s),
      audioExists: s.audio?.exists ?? false,
      startSec,
      durationSec: s.durationSec,
      text: spokenText(s),
      wordCount: s.wordCount,
      estimatedSpeechSec: Math.round((s.wordCount / SPEECH_WPM) * 60 * 10) / 10,
      ssml: toSsml(s.script),
    })),
  };
}

export const audioManifestExporter: Exporter = {
  name: 'audio-manifest',
  description: 'Per-scene narration text and SSML for any text-to-speech engine (audio-manifest.json)',
  async run(ctx) {
    const files: string[] = [];
    writeOut(ctx.outDir, files, 'audio-manifest.json', JSON.stringify(audioManifest(ctx.storyboard), null, 2) + '\n');
    return { format: 'audio-manifest', outDir: ctx.outDir, files };
  },
};
