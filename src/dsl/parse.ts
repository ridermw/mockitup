import { NODE_TYPES } from '../core/types.js';
import type { Diagnostic } from '../core/types.js';
import { LexError, tokenize, type Token } from './lexer.js';

/** A fenced ```mockitup block found in a Markdown file. */
export interface DslBlock {
  /** Lines inside the fence. */
  lines: string[];
  /** 1-based file line of the first line inside the fence. */
  firstLine: number;
}

export interface DslFindResult {
  block: DslBlock | null;
  diagnostics: Diagnostic[];
}

export interface DesugarResult {
  /** Canonical mockitup Markdown (frontmatter, five sections, yaml mockitup-* blocks). */
  markdown: string;
  /** lineMap[i] is the 1-based DSL file line for generated line i + 1. */
  lineMap: number[];
  diagnostics: Diagnostic[];
}

const FENCE_OPEN = /^```mockitup\s*$/;
const FENCE_CLOSE = /^```\s*$/;

/** Finds the ```mockitup fence. Returns block null when the file has no DSL block. */
export function findDslBlock(source: string): DslFindResult {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const diagnostics: Diagnostic[] = [];
  let block: DslBlock | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (!FENCE_OPEN.test(lines[i])) continue;
    let end = i + 1;
    while (end < lines.length && !FENCE_CLOSE.test(lines[end])) end++;
    if (end >= lines.length) {
      diagnostics.push({ severity: 'error', code: 'E_DSL_SYNTAX', message: 'The ```mockitup block has no closing ``` fence.', line: i + 1, section: 'mockitup' });
    }
    if (block) {
      diagnostics.push({ severity: 'error', code: 'E_DSL_DUPLICATE', message: 'The file contains more than one ```mockitup block. Keep one block per plan.', line: i + 1, section: 'mockitup' });
    } else {
      block = { lines: lines.slice(i + 1, end), firstLine: i + 2 };
    }
    i = end;
  }
  return { block, diagnostics };
}

// ---------- AST ----------

interface Src {
  line: number;
}
interface Prose extends Src {
  text: string;
}
interface MetricDecl extends Src {
  label: string;
  value: string | number;
  unit?: string;
  status?: string;
  source?: string;
}
interface FlowRef extends Src {
  /** Explicit flow id, or null when the reference uses endpoints. */
  id: string | null;
  from?: string;
  to?: string;
}
interface SceneDecl extends Src {
  id: string;
  title: string;
  fields: { key: string; value: string | number; line: number }[];
  camera?: { preset: string; focus: string[]; line: number };
  view: { explode?: boolean; xray?: boolean; style?: string; line: number } | null;
  states: { id: string; state: string; line: number }[];
  flows: { ref: FlowRef; state: string }[];
  callouts: { target: string | FlowRef; text: string; severity?: string; cue?: string; line: number }[];
  tooltips: { id: string; text: string; line: number }[];
  metrics: MetricDecl[];
  surface?: { kind: string; title: string; lines: string[]; line: number };
  say: Prose[][];
}

interface PartDecl {
  shape: string;
  size?: number[];
  at?: number[];
  rot?: number[];
  fill?: string;
  ink?: string;
  screen?: string;
  action?: string;
}

interface Program {
  meta: { key: string; value: string; line: number }[];
  scopeLine: number | null;
  scope: Prose[];
  nonGoals: Prose[];
  layers: { id: string; label: string; line: number }[];
  nodes: {
    id: string;
    label: string;
    layer: string;
    type: string;
    absent: boolean;
    at?: [number, number];
    tooltip?: string;
    part?: PartDecl;
    line: number;
  }[];
  groups: { id: string; label: string; members: string[]; line: number }[];
  flows: { id: string; from: string; to: string; label?: string; kind: string; line: number }[];
  beforeLine: number | null;
  before: Prose[];
  beforeMetrics: MetricDecl[];
  afterLine: number | null;
  afterStatus: { value: string; line: number } | null;
  after: Prose[];
  verify: Prose[];
  constraintsLine: number | null;
  constraints: Prose[];
  scenes: SceneDecl[];
}

interface RawLine {
  /** 1-based file line. */
  no: number;
  indent: number;
  text: string;
}

const META_KEYS: Record<string, string> = {
  world: 'title',
  title: 'title',
  subtitle: 'subtitle',
  status: 'overall_status',
  theme: 'design_language',
  style: 'visual_style',
  audio_base: 'audio_base_path',
  stage: 'stage',
  explode_axis: 'explode_axis',
};

class SyntaxError_ extends Error {
  constructor(
    message: string,
    public line: number,
  ) {
    super(message);
  }
}

function indentOf(s: string): number {
  let n = 0;
  for (const c of s) {
    if (c === ' ') n++;
    else if (c === '\t') n += 4;
    else break;
  }
  return n;
}

/** Joins paragraph lines with spaces. A Markdown list item ("- x" or "1. x") starts on a new line. */
function joinPara(p: Prose[]): string {
  return p.reduce((acc, x, i) => (i === 0 ? x.text : acc + (/^(- |\d+\. )/.test(x.text) ? '\n' : ' ') + x.text), '');
}

function isComment(t: string): boolean {
  return t.startsWith('%%') || t.startsWith('#') || t.startsWith('//');
}

/** Reads tokens left to right with clear syntax errors. */
class Cursor {
  i = 0;
  constructor(
    public toks: Token[],
    public line: number,
    public stmt: string,
  ) {}
  get done() {
    return this.i >= this.toks.length;
  }
  peek(): Token | undefined {
    return this.toks[this.i];
  }
  fail(msg: string): never {
    throw new SyntaxError_(`${this.stmt}: ${msg}`, this.line);
  }
  word(what: string): string {
    const t = this.toks[this.i];
    if (!t || t.kind !== 'word') this.fail(`expected ${what}${t ? ` but found "${t.value}"` : ''}.`);
    this.i++;
    return t.value;
  }
  str(what: string): string {
    const t = this.toks[this.i];
    if (!t || t.kind !== 'string') this.fail(`expected ${what} in double quotes${t ? ` but found "${t.value}"` : ''}.`);
    this.i++;
    return t.value;
  }
  text(what: string): string {
    const t = this.toks[this.i];
    if (!t || t.kind === 'sym') this.fail(`expected ${what}${t ? ` but found "${t.value}"` : ''}.`);
    this.i++;
    return t.value;
  }
  sym(s: string): boolean {
    const t = this.toks[this.i];
    if (t && t.kind === 'sym' && t.value === s) {
      this.i++;
      return true;
    }
    return false;
  }
  expectSym(s: string) {
    if (!this.sym(s)) this.fail(`expected "${s}"${this.peek() ? ` but found "${this.peek()!.value}"` : ''}.`);
  }
  isWord(v: string): boolean {
    const t = this.toks[this.i];
    return !!t && t.kind === 'word' && t.value === v;
  }
  end() {
    const t = this.toks[this.i];
    if (t) this.fail(`unexpected "${t.value}" at the end of the line.`);
  }
}

function numberOr(v: string): string | number {
  return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
}

function lex(line: string, no: number): Token[] {
  try {
    return tokenize(line);
  } catch (e) {
    if (e instanceof LexError) throw new SyntaxError_(`${e.message} (column ${e.col + 1})`, no);
    throw e;
  }
}

/** Parses `metric "Label" = value [unit] (status[, source: "..."])`. */
function parseMetric(c: Cursor): MetricDecl {
  const label = c.str('the metric label');
  c.expectSym('=');
  const valTok = c.peek();
  const raw = c.text('the metric value');
  const value = valTok?.kind === 'word' ? numberOr(raw) : raw;
  let unit: string | undefined;
  if (c.peek() && !(c.peek()!.kind === 'sym' && c.peek()!.value === '(')) unit = c.text('the unit');
  const m: MetricDecl = { label, value, unit, line: c.line };
  if (c.sym('(')) {
    m.status = c.word('the metric status (observed, planned, verified, or unmeasured)');
    while (c.sym(',')) {
      const key = c.word('"source"');
      if (key !== 'source') c.fail(`unknown metric option "${key}". Use source: "...".`);
      c.expectSym(':');
      m.source = c.str('the metric source');
    }
    c.expectSym(')');
  } else c.fail('expected "(status)" after the value. Example: (observed, source: "bench run 12").');
  c.end();
  return m;
}

/** Parses `a->b`, `a-->b`, or a plain flow id. */
function parseFlowRef(c: Cursor): FlowRef {
  const first = c.word('a flow id or "from->to"');
  if (c.sym('->') || c.sym('-->')) return { id: null, from: first, to: c.word('the target node id'), line: c.line };
  return { id: first, line: c.line };
}

/** Reads the indented body lines that belong to the header at index i. */
function bodyOf(lines: RawLine[], i: number): { body: RawLine[]; next: number } {
  const head = lines[i];
  let j = i + 1;
  const body: RawLine[] = [];
  while (j < lines.length) {
    const l = lines[j];
    if (l.text.trim() !== '' && l.indent <= head.indent) break;
    body.push(l);
    j++;
  }
  return { body, next: j };
}

function proseLine(l: RawLine): Prose {
  const t = l.text.trim();
  if (t.startsWith('"')) {
    const toks = lex(t, l.no);
    if (toks.length === 1 && toks[0].kind === 'string') return { text: toks[0].value, line: l.no };
  }
  return { text: t, line: l.no };
}

/** Joins non-blank lines into paragraphs; a blank line starts a new paragraph. */
function paragraphs(body: RawLine[]): Prose[][] {
  const out: Prose[][] = [];
  let cur: Prose[] = [];
  for (const l of body) {
    if (l.text.trim() === '' || isComment(l.text.trim())) {
      if (l.text.trim() === '' && cur.length) {
        out.push(cur);
        cur = [];
      }
      continue;
    }
    cur.push(proseLine(l));
  }
  if (cur.length) out.push(cur);
  return out;
}

function parseScene(head: RawLine, body: RawLine[], prog: Program, errors: SyntaxError_[]) {
  const c = new Cursor(lex(head.text.trim(), head.no), head.no, 'scene');
  c.word('scene');
  const id = c.word('the scene id');
  const title = c.str('the scene title');
  c.end();
  const sc: SceneDecl = { id, title, line: head.no, fields: [], view: null, states: [], flows: [], callouts: [], tooltips: [], metrics: [], say: [] };
  let k = 0;
  while (k < body.length) {
    const l = body[k];
    const t = l.text.trim();
    if (t === '' || isComment(t)) {
      k++;
      continue;
    }
    try {
      const kw = t.split(/[\s:"]/)[0];
      if (kw === 'say') {
        const rest = t.slice(3).trim();
        if (rest.startsWith(':')) {
          const after = rest.slice(1).trim();
          const { body: sb, next } = bodyOf(body, k);
          const paras = paragraphs(sb);
          if (after) paras.unshift([proseLine({ ...l, text: after })]);
          if (!paras.length) throw new SyntaxError_('say: add the narration as indented lines below "say:".', l.no);
          sc.say.push(...paras);
          k = next;
          continue;
        }
        const sc2 = new Cursor(lex(t, l.no), l.no, 'say');
        sc2.word('say');
        sc.say.push([{ text: sc2.str('the narration'), line: l.no }]);
        sc2.end();
        k++;
        continue;
      }
      if (kw === 'surface') {
        const cc = new Cursor(lex(t, l.no), l.no, 'surface');
        cc.word('surface');
        const kind = cc.word('the surface kind (terminal, output, or ui)');
        const stitle = cc.str('the surface title');
        cc.end();
        const lines: string[] = [];
        k++;
        while (k < body.length) {
          const tt = body[k].text.trim();
          if (!tt.startsWith('|')) break;
          lines.push(tt.slice(1).replace(/^ /, ''));
          k++;
        }
        if (sc.surface) throw new SyntaxError_('surface: a scene can have one surface. Remove the second one.', l.no);
        sc.surface = { kind, title: stitle, lines, line: l.no };
        continue;
      }
      const cc = new Cursor(lex(t, l.no), l.no, kw);
      cc.word(kw);
      switch (kw) {
        case 'phase':
        case 'claim': {
          sc.fields.push({ key: kw === 'claim' ? 'claim_status' : 'phase', value: cc.word(`the ${kw} value`), line: l.no });
          cc.end();
          break;
        }
        case 'duration': {
          const v = cc.word('the duration in seconds');
          sc.fields.push({ key: 'duration_sec', value: numberOr(v.replace(/s$/, '')), line: l.no });
          cc.end();
          break;
        }
        case 'screen_preset': {
          sc.fields.push({ key: 'screen_preset', value: cc.word('the screen preset (space-arcade, orbital-dash, signal-maze, or cartridge-art)'), line: l.no });
          cc.end();
          break;
        }
        case 'audio': {
          sc.fields.push({ key: 'audio', value: cc.text('the audio file path'), line: l.no });
          cc.end();
          break;
        }
        case 'camera': {
          const preset = cc.word('the camera preset (overview, focus, isometric, top, front, back, hero, or cutaway)');
          const focus: string[] = [];
          if (cc.isWord('focus')) cc.word('focus');
          while (!cc.done) {
            focus.push(cc.word('a node id'));
            if (!cc.sym(',')) break;
          }
          cc.end();
          sc.camera = { preset, focus, line: l.no };
          break;
        }
        case 'animate': {
          sc.view ??= { line: l.no };
          do {
            const a = cc.word('an animation (explode, assemble, xray, solid, couriers, or drafting)');
            if (a === 'explode') sc.view.explode = true;
            else if (a === 'assemble') sc.view.explode = false;
            else if (a === 'xray') sc.view.xray = true;
            else if (a === 'solid') sc.view.xray = false;
            else if (a === 'couriers') sc.view.style = 'anthropomorphic';
            else if (a === 'drafting') sc.view.style = 'drafting';
            else cc.fail(`unknown animation "${a}". Use explode, assemble, xray, solid, couriers, or drafting.`);
          } while (cc.sym(','));
          cc.end();
          break;
        }
        case 'state': {
          do {
            const nid = cc.word('a node id');
            cc.expectSym('=');
            sc.states.push({ id: nid, state: cc.word('the node state'), line: l.no });
          } while (cc.sym(',') || (!cc.done && cc.peek()!.kind === 'word'));
          cc.end();
          break;
        }
        case 'flow': {
          const ref = parseFlowRef(cc);
          sc.flows.push({ ref, state: cc.word('the flow state') });
          cc.end();
          break;
        }
        case 'callout': {
          const ref = parseFlowRef(cc);
          const text = cc.str('the callout text');
          let severity: string | undefined;
          let cue: string | undefined;
          while (!cc.done) {
            const w = cc.word('the severity (info, warning, or change) or "cue <name>"');
            if (w === 'cue' && cue === undefined) cue = cc.word('the cue name');
            else if (severity === undefined) severity = w;
            else cc.fail(`unexpected "${w}" after the callout. Use: callout <target> "text" [info|warning|change] [cue <name>].`);
          }
          sc.callouts.push({ target: ref.id ?? ref, text, severity, cue, line: l.no });
          break;
        }
        case 'tooltip': {
          const nid = cc.word('a node id');
          sc.tooltips.push({ id: nid, text: cc.str('the tooltip text'), line: l.no });
          cc.end();
          break;
        }
        case 'metric': {
          sc.metrics.push(parseMetric(cc));
          break;
        }
        default:
          throw new SyntaxError_(
            `unknown scene statement "${kw}". Use phase, claim, duration, audio, camera, animate, state, flow, callout, tooltip, metric, surface, or say.`,
            l.no,
          );
      }
    } catch (e) {
      if (e instanceof SyntaxError_) errors.push(e);
      else throw e;
    }
    k++;
  }
  prog.scenes.push(sc);
}

function parseProgram(block: DslBlock): { prog: Program; errors: SyntaxError_[] } {
  const lines: RawLine[] = block.lines.map((text, i) => ({ no: block.firstLine + i, indent: indentOf(text), text }));
  const prog: Program = {
    meta: [],
    scopeLine: null,
    scope: [],
    nonGoals: [],
    layers: [],
    nodes: [],
    groups: [],
    flows: [],
    beforeLine: null,
    before: [],
    beforeMetrics: [],
    afterLine: null,
    afterStatus: null,
    after: [],
    verify: [],
    constraintsLine: null,
    constraints: [],
    scenes: [],
  };
  const errors: SyntaxError_[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    const t = l.text.trim();
    if (t === '' || isComment(t)) {
      i++;
      continue;
    }
    try {
      const toks = lex(t, l.no);
      const first = toks[0];
      if (first.kind !== 'word') throw new SyntaxError_(`unexpected "${first.value}" at the start of a statement.`, l.no);
      const kw = first.value;
      const c = new Cursor(toks, l.no, kw);
      // A flow line starts with a node id, which may look like a keyword (for example "status --> store").
      const isFlow = toks[1]?.kind === 'sym' && (toks[1].value === '-->' || toks[1].value === '->');
      if (!isFlow && kw === 'scene') {
        const { body, next } = bodyOf(lines, i);
        parseScene(l, body, prog, errors);
        i = next;
        continue;
      }
      if (!isFlow && (kw === 'scope' || kw === 'before' || kw === 'after' || kw === 'constraints')) {
        c.word(kw);
        let status: string | undefined;
        if (kw === 'after' && !c.done && c.peek()!.kind === 'word') status = c.word('the after status');
        let inline: string | undefined;
        if (c.sym(':')) {
          if (!c.done) inline = c.str('the text');
        } else if (!c.done && c.peek()!.kind === 'string') inline = c.str('the text');
        else c.fail(`expected ":" after "${kw}${status ? ' ' + status : ''}".`);
        c.end();
        const { body, next } = bodyOf(lines, i);
        const prose: RawLine[] = [];
        if (inline !== undefined) prose.push({ ...l, text: JSON.stringify(inline) });
        for (const b of body) {
          const bt = b.text.trim();
          const bkw = bt.split(/[\s"]/)[0];
          try {
            if (bkw === 'nongoal' && kw === 'scope') {
              const bc = new Cursor(lex(bt, b.no), b.no, 'nongoal');
              bc.word('nongoal');
              prog.nonGoals.push({ text: bc.str('the non-goal'), line: b.no });
              bc.end();
            } else if (bkw === 'metric' && kw === 'before') {
              const bc = new Cursor(lex(bt, b.no), b.no, 'metric');
              bc.word('metric');
              prog.beforeMetrics.push(parseMetric(bc));
            } else if (bkw === 'verify' && kw === 'after') {
              const bc = new Cursor(lex(bt, b.no), b.no, 'verify');
              bc.word('verify');
              prog.verify.push({ text: bc.str('the verification criterion'), line: b.no });
              bc.end();
            } else if (bkw === 'constraint' && kw === 'constraints') {
              const bc = new Cursor(lex(bt, b.no), b.no, 'constraint');
              bc.word('constraint');
              prog.constraints.push({ text: bc.str('the constraint'), line: b.no });
              bc.end();
            } else if (kw === 'constraints' && bt !== '' && !isComment(bt)) {
              prog.constraints.push(proseLine(b));
            } else prose.push(b);
          } catch (e) {
            if (e instanceof SyntaxError_) errors.push(e);
            else throw e;
          }
        }
        const text = paragraphs(prose).map((p) => ({ text: joinPara(p), line: p[0].line }));
        if (kw === 'scope') {
          prog.scopeLine ??= l.no;
          prog.scope.push(...text);
        } else if (kw === 'before') {
          prog.beforeLine ??= l.no;
          prog.before.push(...text);
        } else if (kw === 'after') {
          prog.afterLine ??= l.no;
          if (status) prog.afterStatus = { value: status, line: l.no };
          prog.after.push(...text);
        } else {
          prog.constraintsLine ??= l.no;
          prog.constraints.push(...text);
        }
        i = next;
        continue;
      }
      if (isFlow) {
        const from = c.word('the source node id');
        c.sym('-->') || c.sym('->');
        const to = c.word('the target node id');
        let label: string | undefined;
        if (c.sym(':')) label = c.str('the flow label');
        let kind = 'data';
        let id: string | undefined;
        while (!c.done) {
          const w = c.word('the flow kind (data, control, io, or event) or "as <id>"');
          if (w === 'as') id = c.word('the flow id');
          else kind = w;
        }
        let fid = id ?? `${from}-${to}`;
        if (!id) for (let n = 2; prog.flows.some((f) => f.id === fid); n++) fid = `${from}-${to}-${n}`;
        prog.flows.push({ id: fid, from, to, label, kind, line: l.no });
      } else if (META_KEYS[kw]) {
        c.word(kw);
        const v = c.text(`the ${kw} value`);
        c.end();
        prog.meta.push({ key: META_KEYS[kw], value: v, line: l.no });
      } else if (kw === 'layer') {
        c.word(kw);
        const id = c.word('the layer id');
        const label = c.str('the layer label');
        c.end();
        prog.layers.push({ id, label, line: l.no });
      } else if (kw === 'group') {
        c.word(kw);
        const id = c.word('the group id');
        const label = c.str('the group label');
        c.expectSym('{');
        const members: string[] = [];
        while (!c.sym('}')) {
          members.push(c.word('a member node id'));
          if (!c.sym(',')) {
            c.expectSym('}');
            break;
          }
        }
        c.end();
        prog.groups.push({ id, label, members, line: l.no });
      } else if (kw === 'constraint') {
        c.word(kw);
        prog.constraints.push({ text: c.str('the constraint'), line: l.no });
        prog.constraintsLine ??= l.no;
        c.end();
      } else if (kw === 'verify') {
        c.word(kw);
        prog.verify.push({ text: c.str('the verification criterion'), line: l.no });
        c.end();
      } else if (kw === 'part') {
        // part <id> "Label" @ <layer> shape <kind> size w,h,d at x,y,z [rot rx,ry,rz] [fill #hex] [ink #hex] [screen <preset>] [action <cmd>] [absent] [: "tooltip"]
        c.word('part');
        const id = c.word('the part id');
        const label = c.str('the part label');
        c.expectSym('@');
        const layer = c.word('the layer id');
        const part: PartDecl = { shape: '' };
        const node: Program['nodes'][number] = { id, label, layer, type: 'part', absent: false, part, line: l.no };
        const nums = (what: string, n: number): number[] => {
          const out: number[] = [];
          for (let k = 0; k < n; k++) {
            if (k > 0) c.expectSym(',');
            const v = Number(c.word(what));
            if (!Number.isFinite(v)) c.fail(`"${what}" needs ${n} numbers separated by commas.`);
            out.push(v);
          }
          return out;
        };
        const opts = '"shape", "size", "at", "rot", "fill", "ink", "screen", "action", "absent", or ": \\"tooltip\\""';
        while (!c.done) {
          if (c.sym(':')) {
            node.tooltip = c.str('the tooltip text');
            continue;
          }
          const w = c.word(opts);
          if (w === 'shape') part.shape = c.word('the shape kind');
          else if (w === 'size') part.size = nums('size w,h,d', 3);
          else if (w === 'at') part.at = nums('at x,y,z', 3);
          else if (w === 'rot') part.rot = nums('rot rx,ry,rz', 3);
          else if (w === 'fill') part.fill = c.word('the fill color (#rrggbb)');
          else if (w === 'ink') part.ink = c.word('the ink color (#rrggbb)');
          else if (w === 'screen') part.screen = c.word('the screen preset');
          else if (w === 'action') {
            let cmd = c.word('the action (for example btn:a or dpad:up)');
            if (c.sym(':')) cmd += ':' + c.word('the action argument');
            part.action = cmd;
          } else if (w === 'absent') node.absent = true;
          else c.fail(`unexpected "${w}". Use ${opts}.`);
        }
        if (!part.shape) c.fail('a part needs "shape <kind>".');
        if (!part.size) c.fail('a part needs "size w,h,d".');
        if (!part.at) c.fail('a part needs "at x,y,z".');
        prog.nodes.push(node);
      } else if (toks[1]?.kind === 'word' && toks[2]?.kind === 'string') {
        // Node: <type> <id> "Label" @ <layer> [absent] [at x,z] [: "tooltip"]
        if (!(NODE_TYPES as readonly string[]).includes(kw)) {
          throw new SyntaxError_(`unknown statement "${kw}". Node types are ${NODE_TYPES.join(', ')}.`, l.no);
        }
        c.word(kw);
        const id = c.word('the node id');
        const label = c.str('the node label');
        c.expectSym('@');
        const layer = c.word('the layer id');
        const node: Program['nodes'][number] = { id, label, layer, type: kw, absent: false, line: l.no };
        while (!c.done) {
          if (c.sym(':')) {
            node.tooltip = c.str('the tooltip text');
            continue;
          }
          const w = c.word('"absent", "at x,z", or ": \\"tooltip\\""');
          if (w === 'absent') node.absent = true;
          else if (w === 'at') {
            const x = Number(c.word('the x position'));
            c.expectSym(',');
            const z = Number(c.word('the z position'));
            if (!Number.isFinite(x) || !Number.isFinite(z)) c.fail('"at x,z" needs two numbers.');
            node.at = [x, z];
          } else c.fail(`unexpected "${w}". Use "absent", "at x,z", or ": \\"tooltip\\"".`);
        }
        prog.nodes.push(node);
      } else {
        throw new SyntaxError_(
          `unknown statement "${kw}". Use world, subtitle, status, theme, style, stage, explode_axis, scope, layer, a node type, part, group, "a --> b", before, after, constraint, or scene.`,
          l.no,
        );
      }
    } catch (e) {
      if (e instanceof SyntaxError_) errors.push(e);
      else throw e;
    }
    i++;
  }
  return { prog, errors };
}

// ---------- Desugar to canonical Markdown ----------

const q = (s: string | number) => (typeof s === 'number' ? String(s) : JSON.stringify(s));

function metricYaml(m: MetricDecl): string {
  const parts = [`label: ${q(m.label)}`, `value: ${q(m.value)}`];
  if (m.unit !== undefined) parts.push(`unit: ${q(m.unit)}`);
  if (m.status !== undefined) parts.push(`status: ${q(m.status)}`);
  if (m.source !== undefined) parts.push(`source: ${q(m.source)}`);
  return `{ ${parts.join(', ')} }`;
}

/** Compiles the DSL block to canonical mockitup Markdown. The validator then runs on that Markdown. */
export function desugar(block: DslBlock): DesugarResult {
  const { prog, errors } = parseProgram(block);
  const diagnostics: Diagnostic[] = errors.map((e) => ({ severity: 'error', code: 'E_DSL_SYNTAX', message: e.message, line: e.line, section: 'mockitup' }));
  const out: string[] = [];
  const map: number[] = [];
  const fenceLine = block.firstLine - 1;
  const emit = (text: string, line: number) => {
    out.push(text);
    map.push(line);
  };

  // Frontmatter
  emit('---', fenceLine);
  emit('mockitup: 1', fenceLine);
  for (const m of prog.meta) emit(`${m.key}: ${q(m.value)}`, m.line);
  emit('---', fenceLine);
  emit('', fenceLine);

  const flowFor = (ref: FlowRef): string => {
    if (ref.id) return ref.id;
    const f = prog.flows.find((x) => x.from === ref.from && x.to === ref.to);
    return f ? f.id : `${ref.from}->${ref.to}`;
  };

  // Scope + system
  const hasSystem = prog.layers.length + prog.nodes.length + prog.flows.length + prog.groups.length > 0;
  if (prog.scopeLine !== null || hasSystem) {
    const sl = prog.scopeLine ?? prog.layers[0]?.line ?? fenceLine;
    emit('## Scope', sl);
    emit('', sl);
    for (const p of prog.scope) {
      for (const part of p.text.split('\n')) emit(part, p.line);
      emit('', p.line);
    }
    if (prog.nonGoals.length) {
      emit('Non-goals:', prog.nonGoals[0].line);
      for (const n of prog.nonGoals) emit(`- ${n.text}`, n.line);
      emit('', sl);
    }
    if (hasSystem) {
      emit('```yaml mockitup-system', sl);
      emit('layers:', sl);
      prog.layers.forEach((L, i) => emit(`  - { id: ${q(L.id)}, label: ${q(L.label)}, order: ${prog.layers.length - 1 - i} }`, L.line));
      emit('nodes:', sl);
      for (const n of prog.nodes) {
        const parts = [`id: ${q(n.id)}`, `label: ${q(n.label)}`, `layer: ${q(n.layer)}`, `type: ${q(n.type)}`];
        if (n.absent) parts.push('initial_state: absent');
        if (n.at) parts.push(`position: [${n.at[0]}, ${n.at[1]}]`);
        if (n.tooltip !== undefined) parts.push(`description: ${q(n.tooltip)}`);
        if (n.part) {
          const p = n.part;
          const pp = [`shape: ${q(p.shape)}`];
          if (p.size) pp.push(`size: [${p.size.join(', ')}]`);
          if (p.at) pp.push(`at: [${p.at.join(', ')}]`);
          if (p.rot) pp.push(`rot: [${p.rot.join(', ')}]`);
          if (p.fill !== undefined) pp.push(`fill: ${q(p.fill)}`);
          if (p.ink !== undefined) pp.push(`ink: ${q(p.ink)}`);
          if (p.screen !== undefined) pp.push(`screen: ${q(p.screen)}`);
          if (p.action !== undefined) pp.push(`action: ${q(p.action)}`);
          parts.push(`part: { ${pp.join(', ')} }`);
        }
        emit(`  - { ${parts.join(', ')} }`, n.line);
      }
      if (prog.groups.length) {
        emit('groups:', sl);
        for (const g of prog.groups) emit(`  - { id: ${q(g.id)}, label: ${q(g.label)}, members: [${g.members.map(q).join(', ')}] }`, g.line);
      }
      if (prog.flows.length) {
        emit('flows:', sl);
        for (const f of prog.flows) {
          const parts = [`id: ${q(f.id)}`, `from: ${q(f.from)}`, `to: ${q(f.to)}`];
          parts.push(`label: ${q(f.label ?? `${f.from} to ${f.to}`)}`);
          parts.push(`kind: ${q(f.kind)}`);
          emit(`  - { ${parts.join(', ')} }`, f.line);
        }
      }
      emit('```', sl);
      emit('', sl);
    }
  }

  // Before
  if (prog.beforeLine !== null) {
    const bl = prog.beforeLine;
    emit('## Before', bl);
    emit('', bl);
    for (const p of prog.before) {
      for (const part of p.text.split('\n')) emit(part, p.line);
      emit('', p.line);
    }
    if (prog.beforeMetrics.length) {
      emit('```yaml mockitup-metrics', bl);
      for (const m of prog.beforeMetrics) emit(`- ${metricYaml(m)}`, m.line);
      emit('```', bl);
      emit('', bl);
    }
  }

  // Sequence
  if (prog.scenes.length) {
    emit('## Sequence', prog.scenes[0].line);
    emit('', prog.scenes[0].line);
    prog.scenes.forEach((s, idx) => {
      emit(`### Scene ${idx + 1}: ${s.title}`, s.line);
      emit('', s.line);
      emit('```yaml mockitup-scene', s.line);
      emit(`id: ${q(s.id)}`, s.line);
      for (const f of s.fields) emit(`${f.key}: ${q(f.value)}`, f.line);
      if (s.camera) {
        const parts = [`preset: ${q(s.camera.preset)}`];
        if (s.camera.focus.length) parts.push(`focus_nodes: [${s.camera.focus.map(q).join(', ')}]`);
        emit(`camera: { ${parts.join(', ')} }`, s.camera.line);
      }
      if (s.states.length) {
        emit('node_states:', s.states[0].line);
        for (const st of s.states) emit(`  ${q(st.id)}: ${q(st.state)}`, st.line);
      }
      if (s.flows.length) {
        emit('flow_states:', s.flows[0].ref.line);
        for (const f of s.flows) emit(`  ${q(flowFor(f.ref))}: ${q(f.state)}`, f.ref.line);
      }
      if (s.callouts.length) {
        emit('callouts:', s.callouts[0].line);
        for (const c of s.callouts) {
          const target = typeof c.target === 'string' ? c.target : flowFor(c.target);
          const parts = [`target: ${q(target)}`, `text: ${q(c.text)}`];
          if (c.severity !== undefined) parts.push(`severity: ${q(c.severity)}`);
          if (c.cue !== undefined) parts.push(`cue: ${q(c.cue)}`);
          emit(`  - { ${parts.join(', ')} }`, c.line);
        }
      }
      if (s.metrics.length) {
        emit('metrics:', s.metrics[0].line);
        for (const m of s.metrics) emit(`  - ${metricYaml(m)}`, m.line);
      }
      if (s.tooltips.length) {
        emit('tooltips:', s.tooltips[0].line);
        for (const t of s.tooltips) emit(`  ${q(t.id)}: ${q(t.text)}`, t.line);
      }
      if (s.view) {
        const parts: string[] = [];
        if (s.view.explode !== undefined) parts.push(`explode: ${s.view.explode}`);
        if (s.view.xray !== undefined) parts.push(`xray: ${s.view.xray}`);
        if (s.view.style !== undefined) parts.push(`style: ${q(s.view.style)}`);
        emit(`view: { ${parts.join(', ')} }`, s.view.line);
      }
      if (s.surface) {
        emit('user_surface:', s.surface.line);
        emit(`  kind: ${q(s.surface.kind)}`, s.surface.line);
        emit(`  title: ${q(s.surface.title)}`, s.surface.line);
        emit(s.surface.lines.length ? '  lines:' : '  lines: []', s.surface.line);
        s.surface.lines.forEach((x, n) => emit(`    - ${q(x)}`, s.surface!.line + 1 + n));
      }
      emit('```', s.line);
      emit('', s.line);
      for (const p of s.say) {
        for (const [n, part] of joinPara(p).split('\n').entries()) emit(part, p[n]?.line ?? p[0].line);
        emit('', p[0].line);
      }
    });
  }

  // After
  if (prog.afterLine !== null || prog.verify.length) {
    const al = prog.afterLine ?? prog.verify[0].line;
    emit('## After', al);
    emit('', al);
    emit('```yaml mockitup-after', al);
    emit(`status: ${q(prog.afterStatus?.value ?? 'planned')}`, prog.afterStatus?.line ?? al);
    emit(prog.verify.length ? 'verification_criteria:' : 'verification_criteria: []', al);
    for (const v of prog.verify) emit(`  - ${q(v.text)}`, v.line);
    emit('```', al);
    emit('', al);
    for (const p of prog.after) {
      for (const part of p.text.split('\n')) emit(part, p.line);
      emit('', p.line);
    }
  }

  // Constraints
  if (prog.constraintsLine !== null) {
    emit('## Constraints', prog.constraintsLine);
    emit('', prog.constraintsLine);
    for (const c of prog.constraints) emit(`- ${c.text}`, c.line);
    emit('', prog.constraintsLine);
  }

  return { markdown: out.join('\n'), lineMap: map, diagnostics };
}
