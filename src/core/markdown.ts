/**
 * Line-oriented Markdown structure parser.
 * It keeps 1-based source line numbers so that diagnostics can point at exact lines.
 */

export interface SourceLine {
  text: string;
  line: number;
}

export interface FencedBlock {
  info: string;
  lang: string;
  tag: string;
  content: string;
  /** 1-based line number of the opening fence. */
  line: number;
}

export interface Subsection {
  title: string;
  line: number;
  body: SourceLine[];
}

export interface Section {
  title: string;
  line: number;
  /** Body lines before the first H3 heading. */
  intro: SourceLine[];
  /** All body lines, including H3 headings and their content. */
  body: SourceLine[];
  subsections: Subsection[];
}

export interface Frontmatter {
  raw: string;
  /** 1-based line of the first content line. */
  line: number;
}

export interface ParsedMarkdown {
  frontmatter: Frontmatter | null;
  sections: Section[];
  /** Lines before the first H2 heading (after frontmatter). */
  preamble: SourceLine[];
}

const FENCE_RE = /^(\s{0,3})(`{3,}|~{3,})(.*)$/;

export function splitLines(source: string): string[] {
  return source.replace(/\r\n?/g, '\n').split('\n');
}

export function parseMarkdown(source: string): ParsedMarkdown {
  const lines = splitLines(source);
  let start = 0;
  let frontmatter: Frontmatter | null = null;

  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && (l.trim() === '---' || l.trim() === '...'));
    if (end > 0) {
      frontmatter = { raw: lines.slice(1, end).join('\n'), line: 2 };
      start = end + 1;
    }
  }

  const sections: Section[] = [];
  const preamble: SourceLine[] = [];
  let current: Section | null = null;
  let currentSub: Subsection | null = null;
  let fence: string | null = null;

  for (let i = start; i < lines.length; i++) {
    const text = lines[i];
    const sl: SourceLine = { text, line: i + 1 };
    const fm = FENCE_RE.exec(text);

    if (fence) {
      if (fm && fm[2][0] === fence[0] && fm[2].length >= fence.length && fm[3].trim() === '') {
        fence = null;
      }
    } else if (fm) {
      fence = fm[2];
    } else {
      const h2 = /^##\s+(.+?)\s*#*\s*$/.exec(text);
      if (h2 && !text.startsWith('###')) {
        current = { title: h2[1].trim(), line: i + 1, intro: [], body: [], subsections: [] };
        currentSub = null;
        sections.push(current);
        continue;
      }
      const h3 = /^###\s+(.+?)\s*#*\s*$/.exec(text);
      if (h3 && !text.startsWith('####') && current) {
        currentSub = { title: h3[1].trim(), line: i + 1, body: [] };
        current.subsections.push(currentSub);
        current.body.push(sl);
        continue;
      }
    }

    if (!current) {
      preamble.push(sl);
    } else {
      current.body.push(sl);
      if (currentSub) currentSub.body.push(sl);
      else current.intro.push(sl);
    }
  }

  return { frontmatter, sections, preamble };
}

export interface BodyParts {
  blocks: FencedBlock[];
  prose: SourceLine[];
}

/** Separates fenced code blocks from prose lines. */
export function extractBlocks(body: SourceLine[]): BodyParts {
  const blocks: FencedBlock[] = [];
  const prose: SourceLine[] = [];
  let open: { fence: string; info: string; line: number; content: string[] } | null = null;

  for (const sl of body) {
    const fm = FENCE_RE.exec(sl.text);
    if (open) {
      if (fm && fm[2][0] === open.fence[0] && fm[2].length >= open.fence.length && fm[3].trim() === '') {
        const info = open.info.trim();
        const [lang = '', tag = ''] = info.split(/\s+/);
        blocks.push({ info, lang, tag, content: open.content.join('\n'), line: open.line });
        open = null;
      } else {
        open.content.push(sl.text);
      }
      continue;
    }
    if (fm) {
      open = { fence: fm[2], info: fm[3], line: sl.line, content: [] };
      continue;
    }
    prose.push(sl);
  }
  if (open) {
    const info = open.info.trim();
    const [lang = '', tag = ''] = info.split(/\s+/);
    blocks.push({ info, lang, tag, content: open.content.join('\n'), line: open.line });
  }
  return { blocks, prose };
}

/** Groups prose lines into paragraphs separated by blank lines. Bullet lists stay in one paragraph. */
export function toParagraphs(prose: SourceLine[]): string[] {
  const paragraphs: string[] = [];
  let buf: string[] = [];
  const flush = () => {
    if (buf.length) paragraphs.push(buf.join('\n'));
    buf = [];
  };
  for (const { text } of prose) {
    if (text.trim() === '') {
      flush();
      continue;
    }
    if (/^#{1,6}\s/.test(text)) {
      flush();
      continue;
    }
    buf.push(text.trimEnd());
  }
  flush();
  return paragraphs;
}

const BULLET_RE = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;

export function bulletText(line: string): string | null {
  const m = BULLET_RE.exec(line);
  return m ? m[1].trim() : null;
}

/** Collects bullet items. Indented continuation lines join the previous item. */
export function toBullets(prose: SourceLine[]): string[] {
  const items: string[] = [];
  for (const { text } of prose) {
    const b = bulletText(text);
    if (b !== null) items.push(b);
    else if (items.length && /^\s{2,}\S/.test(text)) items[items.length - 1] += ' ' + text.trim();
  }
  return items;
}

/** Removes inline Markdown markers so text can be shown as a caption or counted. */
export function stripInlineMarkdown(text: string): string {
  // Hold code spans aside so emphasis rules never touch identifiers inside them.
  const code: string[] = [];
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, (_m, c: string) => `\u0000${code.push(c) - 1}\u0000`)
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/(?<![\p{L}\p{N}_])__(.*?)__(?![\p{L}\p{N}_])/gu, '$1')
    .replace(/\*(\S(?:.*?\S)?)\*/g, '$1')
    .replace(/(?<![\p{L}\p{N}_])_(\S(?:.*?\S)?)_(?![\p{L}\p{N}_])/gu, '$1')
    .replace(/\u0000(\d+)\u0000/g, (_m, i: string) => code[Number(i)]!)
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(text: string): number {
  const plain = stripInlineMarkdown(text);
  return plain ? plain.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
}
