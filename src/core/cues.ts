import { countWords } from './markdown.js';

/** Inline voiceover bookmark in narration prose: `<mark:cue-name/>` (manim-voiceover style). */
export const MARK_RE = /<mark:([A-Za-z0-9][A-Za-z0-9_.-]*)\s*\/>/g;
const LEFTOVER_RE = /<\/?mark\b[^>]*>?/g;

export interface RawCue {
  name: string;
  /** Number of spoken words before the mark, counted the same way as Scene.wordCount. */
  wordOffset: number;
}

export interface CueExtraction {
  script: string[];
  cues: RawCue[];
  /** Text that looks like a mark but does not match `<mark:name/>`. */
  malformed: string[];
}

/** Removes `<mark:name/>` bookmarks from the script paragraphs and records their word offsets. */
export function extractCues(paragraphs: string[]): CueExtraction {
  const script: string[] = [];
  const cues: RawCue[] = [];
  const malformed: string[] = [];
  let before = 0;
  for (const p of paragraphs) {
    let clean = '';
    let last = 0;
    let found = false;
    for (const m of p.matchAll(MARK_RE)) {
      found = true;
      clean += p.slice(last, m.index);
      cues.push({ name: m[1], wordOffset: before + countWords(clean) });
      last = m.index + m[0].length;
    }
    clean += p.slice(last);
    if (found) {
      clean = clean
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/ +([,.;:!?])/g, '$1')
        .replace(/^[ \t]+|[ \t]+$/gm, '');
    }
    const bad = clean.match(LEFTOVER_RE);
    if (bad) malformed.push(...bad);
    if (clean.trim()) {
      script.push(clean);
      before += countWords(clean);
    }
  }
  return { script, cues, malformed };
}

/** Position of a cue as a fraction of the scene narration (0 to 1). */
export function cueRatio(wordOffset: number, wordCount: number): number {
  return wordCount > 0 ? Math.round(Math.min(1, wordOffset / wordCount) * 10000) / 10000 : 0;
}
