import path from 'node:path';
import { CORE_SCHEMA, load } from 'js-yaml';
import type { z } from 'zod';
import { layoutNodes } from './layout.js';
import { desugar, findDslBlock } from '../dsl/parse.js';
import { countWords, extractBlocks, parseMarkdown, stripInlineMarkdown, toBullets, toParagraphs, bulletText } from './markdown.js';
import { cueRatio, extractCues, type RawCue } from './cues.js';
import type { FencedBlock, Section, SourceLine } from './markdown.js';
import {
  afterSchema,
  formatPath,
  frontmatterSchema,
  metricsSchema,
  sceneSchema,
  systemSchema,
  type FrontmatterInput,
  type MetricInput,
  type SceneInput,
  type SystemInput,
} from './schema.js';
import {
  GENERATOR,
  UNMEASURED,
  type Callout,
  type ClaimStatus,
  type Diagnostic,
  type FlowState,
  type Metric,
  type NodeState,
  type Scene,
  type StateDelta,
  type Storyboard,
} from './types.js';

export const REQUIRED_SECTIONS = ['Scope', 'Before', 'Sequence', 'After', 'Constraints'] as const;
export const SCRIPT_WORD_LIMIT = 120;
export const CALLOUT_LIMIT = 4;

export interface CompileOptions {
  /** Absolute or relative path of plan.md. Used to resolve audio files. */
  planPath?: string;
  /** File existence check. Defaults to "every file is missing" when no planPath is given. */
  fileExists?: (absPath: string) => boolean;
}

export interface AudioAsset {
  src: string;
  absPath: string;
  exists: boolean;
}

export interface PlanCompileResult {
  storyboard: Storyboard | null;
  diagnostics: Diagnostic[];
  errors: Diagnostic[];
  warnings: Diagnostic[];
  ok: boolean;
  audioAssets: AudioAsset[];
}

interface ParsedScene {
  input: SceneInput;
  title: string;
  number: number;
  line: number;
  blockLine: number;
  blockContent: string;
  script: string[];
  rawCues: RawCue[];
}

/**
 * Compiles a plan. A file with a ```mockitup block is a lexicon (DSL) plan: the block is desugared to
 * canonical Markdown, and the same validator runs on it. Diagnostic lines point to the DSL source lines.
 */
export function compilePlan(source: string, options: CompileOptions = {}): PlanCompileResult {
  const found = findDslBlock(source);
  if (!found.block && found.diagnostics.length === 0) return compileMarkdownPlan(source, options);
  const fail = (diagnostics: Diagnostic[]): PlanCompileResult => ({
    storyboard: null,
    diagnostics,
    errors: diagnostics.filter((d) => d.severity === 'error'),
    warnings: diagnostics.filter((d) => d.severity === 'warning'),
    ok: false,
    audioAssets: [],
  });
  if (!found.block) return fail(found.diagnostics);
  const d = desugar(found.block);
  const syntax = [...found.diagnostics, ...d.diagnostics];
  if (syntax.length) return fail(syntax);
  const r = compileMarkdownPlan(d.markdown, options);
  const remap = (x: Diagnostic): Diagnostic => (x.line === undefined ? x : { ...x, line: d.lineMap[x.line - 1] ?? x.line });
  const storyboard = r.storyboard ? { ...r.storyboard, validation: { ...r.storyboard.validation, warnings: r.storyboard.validation.warnings.map(remap) } } : null;
  return { ...r, storyboard, diagnostics: r.diagnostics.map(remap), errors: r.errors.map(remap), warnings: r.warnings.map(remap) };
}

/** Desugars a ```mockitup block to canonical Markdown without compiling it. Returns null when the file has no block. */
export function desugarPlan(source: string): string | null {
  const found = findDslBlock(source);
  return found.block ? desugar(found.block).markdown : null;
}

function compileMarkdownPlan(source: string, options: CompileOptions = {}): PlanCompileResult {
  const diags: Diagnostic[] = [];
  const err = (code: string, message: string, line?: number, section?: string) =>
    diags.push({ severity: 'error', code, message, line, section });
  const warn = (code: string, message: string, line?: number, section?: string) =>
    diags.push({ severity: 'warning', code, message, line, section });

  const md = parseMarkdown(source);

  // ---------- Frontmatter ----------
  let fm: FrontmatterInput | null = null;
  if (!md.frontmatter) {
    err('E_FRONTMATTER_MISSING', 'Missing YAML frontmatter. Start the file with a "---" block that declares "mockitup: 1".', 1, 'frontmatter');
  } else {
    const data = loadYaml(md.frontmatter.raw, md.frontmatter.line, 'frontmatter', err);
    if (data !== undefined) {
      if (!isRecord(data) || data.mockitup === undefined) {
        err('E_SCHEMA_VERSION', 'Frontmatter must declare "mockitup: 1".', md.frontmatter.line, 'frontmatter');
      } else if (data.mockitup !== 1) {
        err('E_SCHEMA_VERSION', `Unsupported schema version "mockitup: ${String(data.mockitup)}". This version of mockitup supports "mockitup: 1".`, locate(md.frontmatter.raw, md.frontmatter.line, 'mockitup'), 'frontmatter');
      } else {
        const r = frontmatterSchema.safeParse(data);
        if (r.success) fm = r.data;
        else reportIssues(r.error, 'E_FRONTMATTER_INVALID', 'frontmatter', md.frontmatter.raw, md.frontmatter.line, 'frontmatter', err);
      }
    }
  }

  // ---------- Sections ----------
  const sections = new Map<string, Section>();
  for (const s of md.sections) {
    const key = s.title.toLowerCase();
    if (!REQUIRED_SECTIONS.some((r) => r.toLowerCase() === key)) continue;
    if (sections.has(key)) {
      err('E_SECTION_DUPLICATE', `Section "## ${s.title}" appears more than once. Keep one.`, s.line, s.title);
      continue;
    }
    sections.set(key, s);
  }
  for (const name of REQUIRED_SECTIONS) {
    if (!sections.has(name.toLowerCase())) {
      err('E_SECTION_MISSING', `Missing required section "## ${name}".`, undefined, name);
    }
  }

  // ---------- Scope ----------
  let system: SystemInput | null = null;
  let scopeSummary: string[] = [];
  let nonGoals: string[] = [];
  let systemBlock: FencedBlock | null = null;
  const scope = sections.get('scope');
  if (scope) {
    const { blocks, prose } = extractBlocks(scope.body);
    ({ summary: scopeSummary, nonGoals } = splitScopeProse(prose));
    const sys = blocks.filter((b) => b.lang === 'yaml' && b.tag === 'mockitup-system');
    if (sys.length === 0) {
      err('E_SYSTEM_MISSING', 'Section "## Scope" must contain one ```yaml mockitup-system block.', scope.line, 'Scope');
    } else {
      if (sys.length > 1) err('E_BLOCK_DUPLICATE', 'Section "## Scope" contains more than one mockitup-system block. Keep one.', sys[1].line, 'Scope');
      systemBlock = sys[0];
      const data = loadYaml(systemBlock.content, systemBlock.line + 1, 'Scope', err);
      if (data !== undefined) {
        const r = systemSchema.safeParse(data);
        if (r.success) system = r.data;
        else {
          reportIssues(r.error, 'E_SYSTEM_INVALID', 'mockitup-system', systemBlock.content, systemBlock.line + 1, 'Scope', err, (p, code) => {
            if ((p.length === 1 && (p[0] === 'layers' || p[0] === 'nodes')) && (code === 'too_small' || code === 'invalid_type')) return 'E_SYSTEM_EMPTY';
            if (p[0] === 'groups' && p[2] === 'members' && p.length === 3 && code === 'too_small') return 'E_GROUP_EMPTY';
            return null;
          });
        }
      }
    }
  }

  const layerIds = new Set<string>();
  const nodeIds = new Set<string>();
  const flowIds = new Set<string>();
  const groupIds = new Set<string>();
  if (system && systemBlock) {
    const sb = systemBlock;
    const at = (needle: string) => locate(sb.content, sb.line + 1, needle);
    for (const l of system.layers) {
      if (layerIds.has(l.id)) err('E_DUPLICATE_ID', `Duplicate layer id "${l.id}".`, at(`id: ${l.id}`), 'Scope');
      layerIds.add(l.id);
    }
    const seen = new Map<string, string>();
    const claim = (id: string, kind: string) => {
      const prev = seen.get(id);
      if (prev) err('E_DUPLICATE_ID', `Duplicate id "${id}" (used by a ${prev} and a ${kind}). Node, flow, and group ids share one namespace.`, at(`id: ${id}`), 'Scope');
      else seen.set(id, kind);
    };
    for (const n of system.nodes) {
      claim(n.id, 'node');
      nodeIds.add(n.id);
      if (!layerIds.has(n.layer)) err('E_UNKNOWN_REF', `Node "${n.id}" references unknown layer "${n.layer}".`, at(`layer: ${n.layer}`), 'Scope');
      if (n.type === 'part' && !n.part) err('E_PART_SPEC', `Node "${n.id}" has type "part" but no "part" block. Add shape, size, and at.`, at(`id: ${n.id}`), 'Scope');
      if (n.part && n.type !== 'part') err('E_PART_SPEC', `Node "${n.id}" has a "part" block but type "${n.type}". Set type: part.`, at(`id: ${n.id}`), 'Scope');
      if (fm && fm.stage !== 'assembly' && n.type === 'part') err('E_PART_STAGE', `Part "${n.id}" needs "stage: assembly" in the frontmatter (lexicon: "stage assembly").`, at(`id: ${n.id}`), 'Scope');
      if (fm && fm.stage === 'assembly' && n.type !== 'part') err('E_ASSEMBLY_NODE', `Node "${n.id}" has type "${n.type}". In stage assembly, every node is a physical part. Declare it with "part" and a shape.`, at(`id: ${n.id}`), 'Scope');
    }
    // The viewer drives one live screen, so all screen parts must share a preset.
    const screenParts = system.nodes.filter((n) => n.part?.screen);
    const firstScreen = screenParts[0];
    for (const n of screenParts.slice(1)) {
      if (n.part!.screen !== firstScreen!.part!.screen) {
        err('E_PART_SCREEN_MIXED', `Part "${n.id}" uses screen "${n.part!.screen}", but part "${firstScreen!.id}" uses "${firstScreen!.part!.screen}". All screen parts share one live screen; use the same preset.`, at(`id: ${n.id}`), 'Scope');
      }
    }
    for (const f of system.flows) {
      claim(f.id, 'flow');
      flowIds.add(f.id);
      for (const end of [f.from, f.to]) {
        if (!nodeIds.has(end)) err('E_UNKNOWN_REF', `Flow "${f.id}" references unknown node "${end}".`, at(`id: ${f.id}`), 'Scope');
      }
    }
    const layerOrder = new Map(system.layers.map((l) => [l.id, l.order]));
    const nodeLayer = new Map(system.nodes.map((n) => [n.id, n.layer]));
    for (const g of system.groups) {
      claim(g.id, 'group');
      groupIds.add(g.id);
      for (const m of g.members) {
        if (!nodeIds.has(m)) err('E_UNKNOWN_REF', `Group "${g.id}" references unknown node "${m}".`, at(`id: ${g.id}`), 'Scope');
      }
      const orders = [...new Set(g.members.filter((m) => nodeIds.has(m)).map((m) => layerOrder.get(nodeLayer.get(m)!) ?? 0))].sort((a, b) => a - b);
      if (orders.length > 1 && orders[orders.length - 1] - orders[0] > orders.length - 1) {
        warn('W_GROUP_LAYERS', `Group "${g.id}" spans non-adjacent layers. Groups read best when members share one layer or adjacent layers.`, at(`id: ${g.id}`), 'Scope');
      }
    }
  }

  // ---------- Metrics helper ----------
  let unmeasuredCount = 0;
  const checkMetrics = (metrics: MetricInput[], content: string, baseLine: number, context: string, section: string): Metric[] => {
    const out: Metric[] = [];
    for (const m of metrics) {
      const value = typeof m.value === 'number' ? String(m.value) : m.value.trim();
      const line = locate(content, baseLine, `label: ${m.label}`) ?? locate(content, baseLine, m.label);
      if (value === UNMEASURED) {
        unmeasuredCount++;
        if (m.status !== 'unmeasured') {
          err('E_METRIC_UNMEASURED_STATUS', `${context}: metric "${m.label}" has value "${UNMEASURED}" but status "${m.status}". Use status "unmeasured".`, line, section);
        }
        warn('W_UNMEASURED', `${context}: metric "${m.label}" is ${UNMEASURED}. Measure it and add a source before claiming a result.`, line, section);
      } else {
        if (m.status === 'unmeasured') {
          err('E_METRIC_UNMEASURED_STATUS', `${context}: metric "${m.label}" has status "unmeasured" but a concrete value "${value}". Use value "${UNMEASURED}" or a real status with a source.`, line, section);
        }
        if (!m.source || !m.source.trim()) {
          err('E_METRIC_SOURCE', `${context}: metric "${m.label}" has concrete value "${value}" but no source. Add a non-empty "source" or use value "${UNMEASURED}" with status "unmeasured".`, line, section);
        }
      }
      const metric: Metric = { label: m.label, value, status: m.status };
      if (m.unit) metric.unit = m.unit;
      if (m.source && m.source.trim()) metric.source = m.source.trim();
      out.push(metric);
    }
    return out;
  };

  // ---------- Before ----------
  let beforeSummary: string[] = [];
  let beforeMetrics: Metric[] = [];
  const before = sections.get('before');
  if (before) {
    const { blocks, prose } = extractBlocks(before.body);
    beforeSummary = toParagraphs(prose);
    const mb = blocks.filter((b) => b.lang === 'yaml' && b.tag === 'mockitup-metrics');
    if (mb.length > 1) err('E_BLOCK_DUPLICATE', 'Section "## Before" contains more than one mockitup-metrics block. Keep one.', mb[1].line, 'Before');
    if (mb.length) {
      const data = loadYaml(mb[0].content, mb[0].line + 1, 'Before', err);
      if (data !== undefined && data !== null) {
        const r = metricsSchema.safeParse(data);
        if (r.success) beforeMetrics = checkMetrics(r.data, mb[0].content, mb[0].line + 1, 'Baseline', 'Before');
        else reportIssues(r.error, 'E_METRICS_INVALID', 'mockitup-metrics', mb[0].content, mb[0].line + 1, 'Before', err);
      }
    }
  }

  // ---------- Sequence ----------
  const parsedScenes: ParsedScene[] = [];
  let sceneCount = 0;
  let allScenesValid = true;
  const sequence = sections.get('sequence');
  if (sequence) {
    for (const sub of sequence.subsections) {
      const hm = /^Scene\s+(\d+)\s*:\s*(.+)$/i.exec(sub.title);
      if (!hm) {
        err('E_SCENE_HEADING', `Heading "### ${sub.title}" in "## Sequence" must use the form "### Scene N: Title".`, sub.line, 'Sequence');
        allScenesValid = false;
        continue;
      }
      sceneCount++;
      const number = Number(hm[1]);
      const title = hm[2].trim();
      const label = `Scene ${number}`;
      const { blocks, prose } = extractBlocks(sub.body);
      const ex = extractCues(toParagraphs(prose));
      const script = ex.script;
      const markLine = (needle: string) => prose.find((l) => l.text.includes(needle))?.line ?? sub.line;
      for (const bad of ex.malformed) {
        err('E_CUE_SYNTAX', `${label}: "${bad}" is not a valid voiceover mark. Use <mark:cue-name/> with letters, digits, ".", "_", or "-" in the name.`, markLine(bad), 'Sequence');
      }
      const seenCues = new Set<string>();
      for (const c of ex.cues) {
        if (seenCues.has(c.name)) err('E_CUE_DUPLICATE', `${label}: voiceover mark "${c.name}" is used more than once. Give each mark a unique name in the scene.`, markLine(`<mark:${c.name}`), 'Sequence');
        seenCues.add(c.name);
      }
      if (script.length === 0) err('E_SCENE_SCRIPT_EMPTY', `${label} "${title}" has no narrative script. Write the spoken script as prose below the mockitup-scene block.`, sub.line, 'Sequence');
      const sb = blocks.filter((b) => b.lang === 'yaml' && b.tag === 'mockitup-scene');
      if (sb.length === 0) {
        err('E_SCENE_BLOCK_MISSING', `${label} "${title}" is missing a \`\`\`yaml mockitup-scene block.`, sub.line, 'Sequence');
        allScenesValid = false;
        continue;
      }
      if (sb.length > 1) err('E_BLOCK_DUPLICATE', `${label} contains more than one mockitup-scene block. Keep one.`, sb[1].line, 'Sequence');
      const data = loadYaml(sb[0].content, sb[0].line + 1, 'Sequence', err);
      if (data === undefined) {
        allScenesValid = false;
        continue;
      }
      if (isRecord(data) && data.claim_status === undefined) {
        err('E_SCENE_CLAIM_MISSING', `${label} "${title}" must declare claim_status (observed, planned, or verified).`, sb[0].line, 'Sequence');
      }
      const r = sceneSchema.safeParse(data);
      if (!r.success) {
        reportIssues(r.error, 'E_SCENE_INVALID', `${label} mockitup-scene`, sb[0].content, sb[0].line + 1, 'Sequence', err, (p, code) =>
          p[0] === 'claim_status' && code === 'invalid_value' ? 'E_SCENE_CLAIM_INVALID' : p[0] === 'claim_status' ? 'SKIP' : null,
        );
        allScenesValid = false;
        continue;
      }
      parsedScenes.push({ input: r.data, title, number, line: sub.line, blockLine: sb[0].line + 1, blockContent: sb[0].content, script, rawCues: ex.cues });
    }

    if (sceneCount < 2) {
      err('E_SCENES_TOO_FEW', `"## Sequence" must contain at least two scenes (found ${sceneCount}).`, sequence.line, 'Sequence');
    }
    if (allScenesValid && parsedScenes.length > 0) {
      const phases = parsedScenes.map((s) => s.input.phase);
      if (!phases.includes('before')) err('E_SCENE_PHASE_MISSING_BEFORE', '"## Sequence" must contain at least one scene with phase: before.', sequence.line, 'Sequence');
      if (!phases.includes('after')) err('E_SCENE_PHASE_MISSING_AFTER', '"## Sequence" must contain at least one scene with phase: after.', sequence.line, 'Sequence');
      const rank = { before: 0, transition: 1, after: 2 } as const;
      for (let i = 1; i < parsedScenes.length; i++) {
        if (rank[parsedScenes[i].input.phase] < rank[parsedScenes[i - 1].input.phase]) {
          err('E_SCENE_PHASE_ORDER', `Scene ${parsedScenes[i].number} has phase "${parsedScenes[i].input.phase}" after a "${parsedScenes[i - 1].input.phase}" scene. Order scenes as before, then transition, then after.`, parsedScenes[i].line, 'Sequence');
        }
      }
    }
    const sceneIds = new Set<string>();
    parsedScenes.forEach((s, i) => {
      if (sceneIds.has(s.input.id)) err('E_DUPLICATE_ID', `Duplicate scene id "${s.input.id}".`, s.blockLine, 'Sequence');
      sceneIds.add(s.input.id);
      if (s.number !== i + 1 && allScenesValid) warn('W_SCENE_NUMBER', `Scene heading number ${s.number} does not match its position ${i + 1}.`, s.line, 'Sequence');
    });
  }

  // ---------- Scene resolution ----------
  const audioAssets: AudioAsset[] = [];
  const planDir = options.planPath ? path.dirname(path.resolve(options.planPath)) : process.cwd();
  const audioBase = path.resolve(planDir, fm?.audio_base_path ?? '.');
  const fileExists = options.fileExists ?? (() => false);
  const scenes: Scene[] = [];

  if (system && systemBlock) {
    const nodeById = new Map(system.nodes.map((n) => [n.id, n]));
    const groupById = new Map(system.groups.map((g) => [g.id, g]));
    const initialNodes: Record<string, NodeState> = {};
    for (const n of system.nodes) initialNodes[n.id] = n.initial_state;
    const resolveFlows = (nodes: Record<string, NodeState>, overrides: Record<string, FlowState>, onIgnored?: (id: string) => void) => {
      const out: Record<string, FlowState> = {};
      for (const f of system!.flows) {
        const hidden = nodes[f.from] === 'absent' || nodes[f.to] === 'absent';
        const o = overrides[f.id];
        if (hidden) {
          if (o && o !== 'hidden') onIgnored?.(f.id);
          out[f.id] = 'hidden';
        } else out[f.id] = o ?? 'idle';
      }
      return out;
    };

    let prevNodes = { ...initialNodes };
    let prevScreen: Scene['screenPreset'] = null;
    let prevFlows = resolveFlows(initialNodes, {});

    parsedScenes.forEach((ps, index) => {
      const s = ps.input;
      const label = `Scene ${ps.number}`;
      const at = (needle: string) => locate(ps.blockContent, ps.blockLine, needle) ?? ps.blockLine;

      const nodes: Record<string, NodeState> = {};
      for (const [id, st] of Object.entries(prevNodes)) nodes[id] = st === 'added' ? 'normal' : st === 'removed' ? 'absent' : st;
      for (const [id, st] of Object.entries(s.node_states)) {
        if (!nodeIds.has(id)) err('E_UNKNOWN_REF', `${label}: node_states references unknown node "${id}".`, at(id), 'Sequence');
        else nodes[id] = st;
      }
      for (const id of Object.keys(s.flow_states)) {
        if (!flowIds.has(id)) err('E_UNKNOWN_REF', `${label}: flow_states references unknown flow "${id}".`, at(id), 'Sequence');
      }
      const flows = resolveFlows(nodes, s.flow_states, (id) =>
        warn('W_FLOW_OVERRIDE_IGNORED', `${label}: flow "${id}" is set to "${s.flow_states[id]}" but one endpoint is absent, so it stays hidden.`, at(id), 'Sequence'),
      );

      const camera = { preset: s.camera?.preset ?? 'overview', focusNodes: s.camera?.focus_nodes ?? [] };
      for (const id of camera.focusNodes) {
        if (!nodeIds.has(id)) err('E_UNKNOWN_REF', `${label}: camera.focus_nodes references unknown node "${id}".`, at(id), 'Sequence');
      }

      const callouts: Callout[] = [];
      const cueNames = new Set(ps.rawCues.map((c) => c.name));
      for (const c of s.callouts) {
        const line = at(c.target);
        if (c.cue !== undefined && !cueNames.has(c.cue)) {
          err('E_CUE_UNKNOWN', `${label}: callout on "${c.target}" links to cue "${c.cue}", but the narration has no <mark:${c.cue}/>.`, at(c.cue), 'Sequence');
        }
        if (nodeIds.has(c.target)) {
          if (nodes[c.target] === 'absent') err('E_CALLOUT_ABSENT', `${label}: callout targets node "${c.target}", which is absent in this scene.`, line, 'Sequence');
          callouts.push({ target: c.target, targetKind: 'node', text: c.text, severity: c.severity, cue: c.cue ?? null });
        } else if (flowIds.has(c.target)) {
          if (flows[c.target] === 'hidden') err('E_CALLOUT_ABSENT', `${label}: callout targets flow "${c.target}", which is hidden in this scene.`, line, 'Sequence');
          callouts.push({ target: c.target, targetKind: 'flow', text: c.text, severity: c.severity, cue: c.cue ?? null });
        } else if (groupIds.has(c.target)) {
          const g = groupById.get(c.target)!;
          if (g.members.every((m) => nodes[m] === 'absent' || !nodeById.has(m))) err('E_CALLOUT_ABSENT', `${label}: callout targets group "${c.target}", whose members are all absent in this scene.`, line, 'Sequence');
          callouts.push({ target: c.target, targetKind: 'group', text: c.text, severity: c.severity, cue: c.cue ?? null });
        } else {
          err('E_UNKNOWN_REF', `${label}: callout targets unknown id "${c.target}".`, line, 'Sequence');
        }
      }
      if (callouts.length > CALLOUT_LIMIT) {
        warn('W_CALLOUTS_MANY', `${label} has ${callouts.length} callouts. Keep ${CALLOUT_LIMIT} or fewer per scene so labels stay legible.`, ps.blockLine, 'Sequence');
      }

      const metrics = checkMetrics(s.metrics, ps.blockContent, ps.blockLine, label, 'Sequence');

      const tooltips: Record<string, string> = {};
      for (const [id, t] of Object.entries(s.tooltips)) {
        if (!nodeIds.has(id)) err('E_UNKNOWN_REF', `${label}: tooltips references unknown node "${id}".`, at(id), 'Sequence');
        else if (nodes[id] === 'absent') err('E_CALLOUT_ABSENT', `${label}: tooltip targets node "${id}", which is absent in this scene.`, at(id), 'Sequence');
        else tooltips[id] = t;
      }

      let audio: Scene['audio'] = null;
      if (s.audio) {
        const absPath = path.resolve(audioBase, s.audio);
        const rel = path.relative(audioBase, absPath);
        const safeRel = rel.startsWith('..') || path.isAbsolute(rel) ? path.basename(absPath) : rel;
        const baseSrc = 'audio/' + safeRel.split(path.sep).join('/');
        // Files outside audioBase are flattened to their basename; give colliding sources distinct URLs.
        let src = baseSrc;
        const ext = path.posix.extname(baseSrc);
        for (let n = 2; audioAssets.some((a) => a.src === src && a.absPath !== absPath); n++) {
          src = `${baseSrc.slice(0, baseSrc.length - ext.length)}-${n}${ext}`;
        }
        const exists = fileExists(absPath);
        if (!exists) warn('W_AUDIO_MISSING', `${label}: audio file "${s.audio}" was not found (looked for ${path.relative(planDir, absPath) || absPath}). Playback falls back to duration_sec (${s.duration_sec} s).`, at('audio'), 'Sequence');
        audio = { src, ref: s.audio, exists };
        if (!audioAssets.some((a) => a.src === src)) audioAssets.push({ src, absPath, exists });
      }

      if (s.screen_preset && fm && fm.stage !== 'assembly') err('E_PART_STAGE', `${label}: screen_preset needs "stage: assembly" in the frontmatter.`, at('screen_preset'), 'Sequence');
      const screenPreset = s.screen_preset ?? prevScreen;
      prevScreen = screenPreset;

      const scriptText = ps.script.join('\n\n');
      const wordCount = countWords(scriptText);
      if (wordCount > SCRIPT_WORD_LIMIT) {
        warn('W_SCRIPT_LONG', `${label} narrative script has ${wordCount} words. Keep it at ${SCRIPT_WORD_LIMIT} words or fewer for live pacing.`, ps.line, 'Sequence');
      }

      const deltas: StateDelta[] = [];
      for (const n of system!.nodes) if (prevNodes[n.id] !== nodes[n.id]) deltas.push({ kind: 'node', id: n.id, from: prevNodes[n.id], to: nodes[n.id] });
      for (const f of system!.flows) if (prevFlows[f.id] !== flows[f.id]) deltas.push({ kind: 'flow', id: f.id, from: prevFlows[f.id], to: flows[f.id] });

      scenes.push({
        index,
        // Sequential, so frame and audio file names stay unique even when headings repeat a number.
        number: index + 1,
        id: s.id,
        title: ps.title,
        phase: s.phase,
        claimStatus: s.claim_status,
        durationSec: s.duration_sec,
        audio,
        camera,
        nodeStates: nodes,
        flowStates: flows,
        callouts,
        metrics,
        userSurface: s.user_surface ? { kind: s.user_surface.kind, title: s.user_surface.title, lines: s.user_surface.lines } : null,
        tooltips,
        view: { explode: s.view?.explode ?? null, xray: s.view?.xray ?? null, style: s.view?.style ?? null },
        screenPreset,
        deltas,
        script: ps.script,
        cues: ps.rawCues.map((c) => ({ name: c.name, wordOffset: c.wordOffset, ratio: cueRatio(c.wordOffset, wordCount) })),
        captions: ps.script.map(stripInlineMarkdown).filter(Boolean),
        wordCount,
      });
      prevNodes = nodes;
      prevFlows = flows;
    });
  } else {
    // System is invalid: still check metrics so authors see every metric problem in one run.
    for (const ps of parsedScenes) checkMetrics(ps.input.metrics, ps.blockContent, ps.blockLine, `Scene ${ps.number}`, 'Sequence');
  }

  // ---------- After ----------
  let afterStatus: ClaimStatus | null = null;
  let verificationCriteria: string[] = [];
  let afterSummary: string[] = [];
  const after = sections.get('after');
  if (after) {
    const { blocks, prose } = extractBlocks(after.body);
    afterSummary = toParagraphs(prose);
    const ab = blocks.filter((b) => b.lang === 'yaml' && b.tag === 'mockitup-after');
    if (ab.length === 0) {
      err('E_AFTER_MISSING', 'Section "## After" must contain one ```yaml mockitup-after block with status and verification_criteria.', after.line, 'After');
    } else {
      if (ab.length > 1) err('E_BLOCK_DUPLICATE', 'Section "## After" contains more than one mockitup-after block. Keep one.', ab[1].line, 'After');
      const data = loadYaml(ab[0].content, ab[0].line + 1, 'After', err);
      if (data !== undefined) {
        const r = afterSchema.safeParse(data);
        if (r.success) {
          afterStatus = r.data.status;
          verificationCriteria = r.data.verification_criteria;
          if (verificationCriteria.length === 0) {
            err('E_AFTER_CRITERIA_EMPTY', '"## After" verification_criteria must list at least one concrete check.', locate(ab[0].content, ab[0].line + 1, 'verification_criteria') ?? ab[0].line, 'After');
          }
        } else {
          reportIssues(r.error, 'E_AFTER_INVALID', 'mockitup-after', ab[0].content, ab[0].line + 1, 'After', err, (p, code) =>
            p[0] === 'verification_criteria' && p.length === 1 && code === 'invalid_type' ? 'E_AFTER_CRITERIA_EMPTY' : null,
          );
        }
      }
    }
    if (afterStatus) {
      for (const s of scenes.length ? scenes : []) {
        if (s.phase === 'after' && s.claimStatus !== afterStatus) {
          const ps = parsedScenes[s.index];
          err('E_AFTER_STATUS_MISMATCH', `Scene ${s.number} (phase: after) has claim_status "${s.claimStatus}" but "## After" status is "${afterStatus}". They must match.`, ps.line, 'Sequence');
        }
      }
    }
  }

  // ---------- Overall verified gate ----------
  if (fm?.overall_status === 'verified') {
    const fmLine = md.frontmatter ? locate(md.frontmatter.raw, md.frontmatter.line, 'overall_status') : undefined;
    if (afterStatus && afterStatus !== 'verified') err('E_OVERALL_VERIFIED', `overall_status is "verified" but "## After" status is "${afterStatus}".`, fmLine, 'frontmatter');
    for (const ps of parsedScenes) {
      if (ps.input.phase === 'after' && ps.input.claim_status && ps.input.claim_status !== 'verified') {
        err('E_OVERALL_VERIFIED', `overall_status is "verified" but Scene ${ps.number} (phase: after) is "${ps.input.claim_status}".`, ps.line, 'frontmatter');
      }
    }
    if (unmeasuredCount > 0) err('E_OVERALL_VERIFIED', `overall_status is "verified" but ${unmeasuredCount} metric(s) are ${UNMEASURED}.`, fmLine, 'frontmatter');
  }

  // ---------- Constraints ----------
  let constraints: string[] = [];
  const cons = sections.get('constraints');
  if (cons) {
    constraints = toBullets(extractBlocks(cons.body).prose);
    if (constraints.length === 0) warn('W_CONSTRAINTS_EMPTY', '"## Constraints" has no bullet items. List risks, assumptions, and open unknowns as bullets.', cons.line, 'Constraints');
  }

  // ---------- Assemble ----------
  const sorted = sortDiagnostics(diags);
  const errors = sorted.filter((d) => d.severity === 'error');
  const warnings = sorted.filter((d) => d.severity === 'warning');
  let storyboard: Storyboard | null = null;

  if (errors.length === 0 && fm && system && afterStatus) {
    const layout = layoutNodes(
      system.nodes.filter((n) => !n.part).map((n) => ({ id: n.id, layer: n.layer, position: n.position as [number, number] | undefined })),
      system.layers,
      system.flows,
    );
    warnings.push(...layout.warnings);
    storyboard = {
      schemaVersion: 1,
      generator: GENERATOR,
      meta: {
        title: fm.title,
        subtitle: fm.subtitle,
        overallStatus: fm.overall_status,
        visualStyle: fm.visual_style,
        designLanguage: fm.design_language,
        stage: fm.stage,
        explodeAxis: fm.explode_axis ?? (fm.stage === 'assembly' ? 'z' : 'y'),
        sourceFile: options.planPath ? path.basename(options.planPath) : 'plan.md',
      },
      scope: {
        summary: scopeSummary,
        nonGoals,
        layers: [...system.layers].sort((a, b) => a.order - b.order),
        nodes: system.nodes.map((n) => ({
          id: n.id,
          label: n.label,
          layer: n.layer,
          type: n.type,
          initialState: n.initial_state,
          position: n.part ? ([n.part.at[0], n.part.at[2]] as [number, number]) : layout.positions[n.id].position,
          positionSource: n.part ? ('explicit' as const) : layout.positions[n.id].source,
          description: n.description,
          ...(n.part
            ? {
                part: {
                  shape: n.part.shape,
                  size: n.part.size,
                  at: n.part.at,
                  rot: n.part.rot ?? [0, 0, 0],
                  fill: n.part.fill ?? null,
                  ink: n.part.ink ?? null,
                  screen: n.part.screen ?? null,
                  action: n.part.action ?? null,
                },
              }
            : {}),
        })),
        groups: system.groups,
        flows: system.flows,
      },
      beforeSummary,
      beforeMetrics,
      afterSummary,
      afterStatus,
      verificationCriteria,
      constraints,
      scenes,
      validation: { warnings, unmeasuredCount },
    };
  }

  const all = [...errors, ...warnings];
  return { storyboard, diagnostics: all, errors, warnings, ok: errors.length === 0, audioAssets };
}

// ---------- helpers ----------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

type ErrFn = (code: string, message: string, line?: number, section?: string) => void;

function loadYaml(content: string, firstLine: number, section: string, err: ErrFn): unknown {
  try {
    const data = load(content, { schema: CORE_SCHEMA });
    return data === undefined ? null : data;
  } catch (e) {
    const mark = (e as { mark?: { line?: number } }).mark;
    const reason = (e as { reason?: string }).reason ?? String((e as Error).message).split('\n')[0];
    err('E_YAML_PARSE', `YAML parse error: ${reason}.`, firstLine + (mark?.line ?? 0), section);
    return undefined;
  }
}

/** Returns the 1-based line of the first content line containing needle. */
function locate(content: string, firstLine: number, needle: string): number | undefined {
  const idx = content.split('\n').findIndex((l) => l.includes(needle));
  return idx >= 0 ? firstLine + idx : undefined;
}

function reportIssues(
  error: z.ZodError,
  defaultCode: string,
  context: string,
  content: string,
  firstLine: number,
  section: string,
  err: ErrFn,
  mapCode?: (path: PropertyKey[], code: string) => string | null,
) {
  const lines = content.split('\n');
  for (const issue of error.issues) {
    const p = issue.path as PropertyKey[];
    const mapped = mapCode?.(p, issue.code);
    if (mapped === 'SKIP') continue;
    const code = mapped ?? defaultCode;
    const where = p.length ? `"${formatPath(p)}"` : 'block';
    let message: string;
    if (issue.code === 'unrecognized_keys') {
      const keys = (issue as unknown as { keys: string[] }).keys;
      message = `${context}: unknown field(s) ${keys.map((k) => `"${k}"`).join(', ')}${p.length ? ` in ${where}` : ''}.`;
    } else if (issue.code === 'invalid_type' && /received undefined/.test(issue.message)) {
      message = `${context}: ${where} is required.`;
    } else {
      message = `${context}: ${where} ${issue.message.replace(/^Invalid input:?\s*/i, '')}.`.replace(/\.\.$/, '.');
    }
    const target = issue.code === 'unrecognized_keys' ? [...p, (issue as unknown as { keys: string[] }).keys[0]] : p;
    const idx = locateYamlPath(lines, target);
    err(code, message, idx !== undefined ? firstLine + idx : Math.max(1, firstLine - 1), section);
  }
}

/**
 * Best-effort 0-based line of a schema issue path inside a YAML block.
 * Walks keys and list items so flow-style items (`- { id: a, type: b }`) resolve to their own line.
 * Returns the deepest line it could resolve.
 */
function locateYamlPath(lines: string[], p: PropertyKey[]): number | undefined {
  let start = 0;
  let end = lines.length;
  let best: number | undefined;
  for (const seg of p) {
    if (typeof seg === 'number') {
      const dashes: { i: number; indent: number }[] = [];
      for (let i = start; i < end; i++) {
        const m = /^(\s*)-(\s|$)/.exec(lines[i]);
        if (m) dashes.push({ i, indent: m[1].length });
      }
      if (!dashes.length) return best;
      const min = Math.min(...dashes.map((d) => d.indent));
      const items = dashes.filter((d) => d.indent === min).map((d) => d.i);
      if (seg >= items.length) return best;
      start = items[seg];
      end = items[seg + 1] ?? end;
      best = start;
    } else {
      const re = new RegExp(`(^|[\\s{,])${escapeRe(String(seg))}\\s*:`);
      let found = -1;
      let col = 0;
      for (let i = start; i < end; i++) {
        const m = re.exec(lines[i]);
        if (m) {
          found = i;
          col = m.index + m[1].length;
          break;
        }
      }
      if (found < 0) return best;
      let stop = end;
      for (let j = found + 1; j < end; j++) {
        const l = lines[j];
        if (!l.trim()) continue;
        const indent = l.length - l.trimStart().length;
        if (indent < col || (indent === col && !/^\s*-(\s|$)/.test(l))) {
          stop = j;
          break;
        }
      }
      start = found;
      end = stop;
      best = found;
    }
  }
  return best;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitScopeProse(prose: SourceLine[]): { summary: string[]; nonGoals: string[] } {
  const nonGoals: string[] = [];
  const summaryLines: SourceLine[] = [];
  let inNonGoals = false;
  for (const sl of prose) {
    const b = bulletText(sl.text);
    if (b === null && sl.text.trim() !== '') {
      if (/non-?goals?/i.test(sl.text)) {
        inNonGoals = true;
        continue;
      }
      inNonGoals = false;
    }
    if (b !== null && inNonGoals) nonGoals.push(b);
    else summaryLines.push(sl);
  }
  return { summary: toParagraphs(summaryLines), nonGoals };
}

function sortDiagnostics(diags: Diagnostic[]): Diagnostic[] {
  return diags
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (a.d.line ?? Number.MAX_SAFE_INTEGER) - (b.d.line ?? Number.MAX_SAFE_INTEGER) || a.i - b.i)
    .map((x) => x.d);
}

export function formatDiagnostic(d: Diagnostic, file = 'plan.md'): string {
  const loc = d.line ? `${file}:${d.line}` : file;
  return `${loc}  ${d.severity === 'error' ? 'error  ' : 'warning'}  [${d.code}] ${d.message}`;
}
