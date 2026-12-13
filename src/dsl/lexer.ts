/** Token kinds of the mockitup lexicon. */
export type TokenKind = 'word' | 'string' | 'sym';

export interface Token {
  kind: TokenKind;
  value: string;
  /** 0-based column of the token start in the source line. */
  col: number;
}

export class LexError extends Error {
  constructor(
    message: string,
    public col: number,
  ) {
    super(message);
  }
}

const SYMBOLS = ['-->', '->', '=', '@', ':', '{', '}', ',', '(', ')', '|'] as const;

/**
 * Splits one DSL line into tokens. Strings use double quotes and support \" and \\ escapes.
 * Words are runs of characters that are not whitespace, quotes, or symbols.
 * A hyphen starts the "->" or "-->" symbol only when an arrow follows it, so kebab-case ids stay one word.
 */
export function tokenize(line: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === ' ' || ch === '\t') {
      i++;
      continue;
    }
    if (ch === '"') {
      const start = i;
      let value = '';
      let closed = false;
      i++;
      while (i < line.length) {
        const c = line[i];
        if (c === '\\' && i + 1 < line.length) {
          value += line[i + 1];
          i += 2;
          continue;
        }
        if (c === '"') {
          closed = true;
          i++;
          break;
        }
        value += c;
        i++;
      }
      if (!closed) throw new LexError('String has no closing double quote.', start);
      out.push({ kind: 'string', value, col: start });
      continue;
    }
    const sym = SYMBOLS.find((s) => line.startsWith(s, i));
    if (sym) {
      out.push({ kind: 'sym', value: sym, col: i });
      i += sym.length;
      continue;
    }
    const start = i;
    while (i < line.length) {
      const c = line[i];
      if (c === ' ' || c === '\t' || c === '"') break;
      if (line.startsWith('->', i) || line.startsWith('-->', i)) break;
      if (c !== '-' && SYMBOLS.some((s) => line.startsWith(s, i))) break;
      i++;
    }
    out.push({ kind: 'word', value: line.slice(start, i), col: start });
  }
  return out;
}
