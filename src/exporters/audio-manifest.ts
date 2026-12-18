import type { Cue, Scene, Storyboard } from '../core/index.js';
import { SPEECH_WPM, captionsVtt, escapeXml, pad2, plainText, spokenText, splitSentences, timeline, totalSec, writeOut } from './shared.js';
import type { Exporter } from './types.js';

export const PARAGRAPH_BREAK_MS = 600;

/** Target audio path for a scene, relative to audio_base_path: the plan's own audio reference, or a suggested name. */
export function audioTarget(scene: Scene): string {
  return scene.audio?.ref ?? `audio/scene-${pad2(scene.number)}-${scene.id}.mp3`;
}

const IS_WORD = /[\p{L}\p{N}]/u;

/**
 * SSML 1.1 document: one <p> per paragraph, one <s> per sentence, a <break> between paragraphs.
 * Each cue becomes <mark name="..."/> before the word at its wordOffset.
 */
export function toSsml(paragraphs: string[], cues: Pick<Cue, 'name' | 'wordOffset'>[] = [], lang = 'en-US'): string {
  const pending = [...cues].sort((a, b) => a.wordOffset - b.wordOffset);
  let words = 0;
  const marksUpTo = (n: number) => {
    let out = '';
    while (pending.length && pending[0]!.wordOffset <= n) out += `<mark name="${escapeXml(pending.shift()!.name)}"/>`;
    return out;
  };
  const paras = paragraphs.map((p) =>
    splitSentences(plainText(p)).map((sentence) =>
      sentence
        .split(/(\s+)/)
        .map((tok) => {
          if (!IS_WORD.test(tok)) return escapeXml(tok);
          const marks = marksUpTo(words);
          words++;
          return marks + escapeXml(tok);
        })
        .join(''),
    ),
  );
  const rest = pending.map((c) => `<mark name="${escapeXml(c.name)}"/>`).join('');
  if (rest) {
    const lastP = paras.at(-1);
    if (lastP && lastP.length) lastP[lastP.length - 1] += rest;
    else paras.push([rest]);
  }
  const body = paras.map((ss) => `<p>${ss.map((x) => `<s>${x}</s>`).join('')}</p>`).join(`<break time="${PARAGRAPH_BREAK_MS}ms"/>`);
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
      'The SSML uses only <speak>, <p>, <s>, <break>, and <mark>. Most engines (Azure, Google, Amazon Polly, Piper with SSML) accept these elements.',
      'Each <mark name="..."/> comes from a <mark:name/> cue in the plan narration. Engines that report mark events give the exact cue time. "cues[].atSec" is an estimate from the word position.',
      'captions.vtt is a WebVTT caption track for the full walkthrough, timed from the scene durations.',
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
      ssml: toSsml(s.script, s.cues),
      cues: s.cues.map((c) => ({ ...c, atSec: Math.round((startSec + c.ratio * s.durationSec) * 100) / 100 })),
    })),
  };
}

export const audioManifestExporter: Exporter = {
  name: 'audio-manifest',
  description: 'Per-scene narration text and SSML with cue marks for any text-to-speech engine (audio-manifest.json, captions.vtt)',
  async run(ctx) {
    const files: string[] = [];
    writeOut(ctx.outDir, files, 'audio-manifest.json', JSON.stringify(audioManifest(ctx.storyboard), null, 2) + '\n');
    writeOut(ctx.outDir, files, 'captions.vtt', captionsVtt(ctx.storyboard));
    return { format: 'audio-manifest', outDir: ctx.outDir, files };
  },
};
