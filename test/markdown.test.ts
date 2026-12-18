import { describe, expect, it } from 'vitest';
import { countWords, extractBlocks, parseMarkdown, stripInlineMarkdown, toBullets, toParagraphs } from '../src/core/index.js';

const SAMPLE = [
  '---', // 1
  'mockitup: 1', // 2
  'title: Demo', // 3
  '---', // 4
  'preamble text', // 5
  '## Scope', // 6
  'intro line', // 7
  '', // 8
  '```yaml mockitup-system', // 9
  'layers: []', // 10
  '## not a heading inside a fence', // 11
  '```', // 12
  '## Sequence ##', // 13
  '### Scene 1: First', // 14
  'one', // 15
  '#### deeper heading stays in body', // 16
  '### Scene 2: Second', // 17
  'two', // 18
].join('\n');

describe('parseMarkdown', () => {
  const md = parseMarkdown(SAMPLE);

  it('parses frontmatter with the line of its first content line', () => {
    expect(md.frontmatter).toEqual({ raw: 'mockitup: 1\ntitle: Demo', line: 2 });
  });

  it('returns null frontmatter when the file does not start with ---', () => {
    expect(parseMarkdown('# Title\n## Scope\n').frontmatter).toBeNull();
  });

  it('returns null frontmatter when the opening fence is never closed', () => {
    const r = parseMarkdown('---\nmockitup: 1\n## Scope\n');
    expect(r.frontmatter).toBeNull();
  });

  it('accepts "..." as the frontmatter terminator and CRLF line endings', () => {
    const r = parseMarkdown('---\r\na: 1\r\n...\r\n## Scope\r\nbody\r\n');
    expect(r.frontmatter?.raw).toBe('a: 1');
    expect(r.sections[0]).toMatchObject({ title: 'Scope', line: 4 });
  });

  it('collects preamble lines before the first H2', () => {
    expect(md.preamble).toEqual([{ text: 'preamble text', line: 5 }]);
  });

  it('splits H2 sections with line numbers and strips closing hashes', () => {
    expect(md.sections.map((s) => [s.title, s.line])).toEqual([
      ['Scope', 6],
      ['Sequence', 13],
    ]);
  });

  it('ignores headings inside fenced blocks', () => {
    const scope = md.sections[0];
    expect(scope.subsections).toHaveLength(0);
    expect(scope.body.map((l) => l.line)).toEqual([7, 8, 9, 10, 11, 12]);
    expect(scope.intro).toEqual(scope.body);
  });

  it('splits H3 subsections and keeps H4 headings in the body', () => {
    const seq = md.sections[1];
    expect(seq.subsections.map((s) => [s.title, s.line])).toEqual([
      ['Scene 1: First', 14],
      ['Scene 2: Second', 17],
    ]);
    expect(seq.subsections[0].body.map((l) => l.text)).toEqual(['one', '#### deeper heading stays in body']);
    expect(seq.subsections[1].body).toEqual([{ text: 'two', line: 18 }]);
    expect(seq.intro).toEqual([]);
    expect(seq.body.map((l) => l.line)).toEqual([14, 15, 16, 17, 18]);
  });
});

describe('extractBlocks', () => {
  it('extracts fenced blocks with lang, tag, content, and opening line', () => {
    const md = parseMarkdown(SAMPLE);
    const { blocks, prose } = extractBlocks(md.sections[0].body);
    expect(blocks).toEqual([
      {
        info: 'yaml mockitup-system',
        lang: 'yaml',
        tag: 'mockitup-system',
        content: 'layers: []\n## not a heading inside a fence',
        line: 9,
      },
    ]);
    expect(prose).toEqual([
      { text: 'intro line', line: 7 },
      { text: '', line: 8 },
    ]);
  });

  it('supports tilde fences and longer closing fences, and does not close on a different fence char', () => {
    const body = [
      { text: '~~~yaml mockitup-scene', line: 1 },
      { text: 'id: a', line: 2 },
      { text: '```', line: 3 },
      { text: '~~~~', line: 4 },
      { text: 'after', line: 5 },
    ];
    const { blocks, prose } = extractBlocks(body);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ lang: 'yaml', tag: 'mockitup-scene', content: 'id: a\n```', line: 1 });
    expect(prose).toEqual([{ text: 'after', line: 5 }]);
  });

  it('keeps an unclosed block', () => {
    const { blocks } = extractBlocks([
      { text: '```json', line: 10 },
      { text: '{}', line: 11 },
    ]);
    expect(blocks).toEqual([{ info: 'json', lang: 'json', tag: '', content: '{}', line: 10 }]);
  });
});

describe('toParagraphs and toBullets', () => {
  const lines = (texts: string[]) => texts.map((text, i) => ({ text, line: i + 1 }));

  it('groups prose into paragraphs separated by blank lines and drops headings', () => {
    const p = toParagraphs(lines(['First line', 'continues  ', '', '', '### Heading', 'Second', '- a', '- b']));
    expect(p).toEqual(['First line\ncontinues', 'Second\n- a\n- b']);
  });

  it('returns no paragraphs for blank input', () => {
    expect(toParagraphs(lines(['', '   ']))).toEqual([]);
  });

  it('collects bullet items including numbered items and continuation lines', () => {
    const b = toBullets(lines(['Intro text', '- one', '  continued', '* two', '+ three', '1. four', '2) five', 'not a bullet']));
    expect(b).toEqual(['one continued', 'two', 'three', 'four', 'five']);
  });
});

describe('stripInlineMarkdown', () => {
  it('removes inline markers', () => {
    expect(stripInlineMarkdown('**Bold** and _em_ and *x* with `code` and [link](http://x) ![img](a.png)')).toBe(
      'Bold and em and x with code and link img',
    );
  });

  it('removes bullet and quote prefixes and collapses whitespace', () => {
    expect(stripInlineMarkdown('- item one\n> quoted   text\n1. numbered')).toBe('item one quoted text numbered');
  });

  it('keeps snake_case identifiers intact', () => {
    expect(stripInlineMarkdown('use initial_state here')).toBe('use initial_state here');
    expect(stripInlineMarkdown('audio_base_path')).toBe('audio_base_path');
    expect(stripInlineMarkdown('initial_state and final_state')).toBe('initial_state and final_state');
    expect(stripInlineMarkdown('set `__init__` and `*glob*`')).toBe('set __init__ and *glob*');
    expect(stripInlineMarkdown('a __strong__ word')).toBe('a strong word');
  });
});

describe('countWords', () => {
  it('counts words after stripping markdown', () => {
    expect(countWords('The **API** writes to the `store`.')).toBe(6);
  });

  it('ignores punctuation-only tokens', () => {
    expect(countWords(`one - two ${String.fromCharCode(0x2014)} three !!`)).toBe(3);
  });

  it('returns 0 for empty text', () => {
    expect(countWords('')).toBe(0);
    expect(countWords('   ')).toBe(0);
  });

  it('counts unicode words', () => {
    expect(countWords('café naïve 42')).toBe(3);
  });
});
