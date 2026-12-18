import { z } from 'zod';
import {
  CAMERA_PRESETS,
  DESIGN_LANGUAGES,
  EXPLODE_AXES,
  PART_ACTIONS,
  PART_SHAPES,
  SCREEN_PRESETS,
  STAGES,
  CLAIM_STATUSES,
  FLOW_KINDS,
  FLOW_STATES,
  METRIC_STATUSES,
  NODE_STATES,
  NODE_TYPES,
  PHASES,
  SEVERITIES,
  USER_SURFACE_KINDS,
  USER_SURFACE_MAX_LINES,
  VISUAL_STYLES,
} from './types.js';

const id = z
  .string({ error: 'must be a string id' })
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { error: 'must be a lowercase kebab-case id (for example "disk-scanner")' });
const text = z.string({ error: 'must be a string' }).trim().min(1, { error: 'must not be empty' });
const enumOf = <T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values, { error: `must be one of: ${values.join(', ')}` });

export const frontmatterSchema = z.strictObject({
  mockitup: z.literal(1, { error: 'must be 1 (supported schema version)' }),
  title: text,
  subtitle: z.string().optional().default(''),
  overall_status: enumOf(CLAIM_STATUSES),
  visual_style: enumOf(VISUAL_STYLES).optional().default('drafting'),
  design_language: enumOf(DESIGN_LANGUAGES).optional().default('paper-drafting'),
  audio_base_path: z.string().optional(),
  stage: enumOf(STAGES).optional().default('diorama'),
  explode_axis: enumOf(EXPLODE_AXES).optional(),
});

const num = z.number({ error: 'must be a number' });
const triple = (what: string) => z.tuple([num, num, num], { error: `must be an [x, y, z] list of three numbers (${what})` });
const hex = z.string({ error: 'must be a hex color' }).regex(/^#[0-9a-fA-F]{6}$/, { error: 'must be a 6-digit hex color such as "#F2A03D"' });

export const partSchema = z.strictObject({
  shape: enumOf(PART_SHAPES),
  size: triple('width, height, depth').refine((v) => v.every((n) => n > 0), { error: 'every size value must be greater than 0' }),
  at: triple('position'),
  rot: triple('rotation in degrees').optional(),
  fill: hex.optional(),
  ink: hex.optional(),
  screen: enumOf(SCREEN_PRESETS).optional(),
  action: enumOf(PART_ACTIONS).optional(),
});

export const systemSchema = z.strictObject({
  layers: z
    .array(
      z.strictObject({
        id,
        label: text,
        order: z.number({ error: 'must be a number' }).int({ error: 'must be an integer' }).min(0, { error: 'must be 0 or greater' }),
      }),
      { error: 'must be a list' },
    )
    .min(1, { error: 'must declare at least one layer' }),
  nodes: z
    .array(
      z.strictObject({
        id,
        label: text,
        layer: id,
        type: enumOf(NODE_TYPES),
        initial_state: enumOf(['normal', 'absent'] as const).optional().default('normal'),
        position: z.tuple([z.number(), z.number()], { error: 'must be an [x, z] pair of numbers' }).optional(),
        description: z.string().optional().default(''),
        part: partSchema.optional(),
      }),
      { error: 'must be a list' },
    )
    .min(1, { error: 'must declare at least one node' }),
  groups: z
    .array(
      z.strictObject({
        id,
        label: text,
        members: z.array(id, { error: 'must be a list of node ids' }).min(1, { error: 'must list at least one member node' }),
      }),
      { error: 'must be a list' },
    )
    .optional()
    .default([]),
  flows: z
    .array(
      z.strictObject({
        id,
        from: id,
        to: id,
        label: text,
        kind: enumOf(FLOW_KINDS),
      }),
      { error: 'must be a list' },
    )
    .optional()
    .default([]),
});

export const metricSchema = z.strictObject({
  label: text,
  value: z.union([z.string(), z.number()], { error: 'must be a string or number' }),
  unit: z.string().optional(),
  status: enumOf(METRIC_STATUSES),
  source: z.string().optional(),
});

export const metricsSchema = z.array(metricSchema, { error: 'must be a list of metrics' });

export const sceneSchema = z.strictObject({
  id,
  phase: enumOf(PHASES),
  claim_status: enumOf(CLAIM_STATUSES),
  duration_sec: z.number({ error: 'must be a number' }).positive({ error: 'must be greater than 0' }).optional().default(10),
  audio: z.string().trim().min(1).optional(),
  camera: z
    .strictObject({
      preset: enumOf(CAMERA_PRESETS).optional().default('overview'),
      focus_nodes: z.array(id).optional().default([]),
    })
    .optional(),
  node_states: z.record(z.string(), enumOf(NODE_STATES)).optional().default({}),
  flow_states: z.record(z.string(), enumOf(FLOW_STATES)).optional().default({}),
  callouts: z
    .array(
      z.strictObject({
        target: z.string({ error: 'must be a node, flow, or group id' }),
        text,
        severity: enumOf(SEVERITIES).optional().default('info'),
        cue: z
          .string({ error: 'must be a cue name' })
          .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/, { error: 'must match a <mark:name/> in the narration (letters, digits, ".", "_", "-")' })
          .optional(),
      }),
    )
    .optional()
    .default([]),
  metrics: metricsSchema.optional().default([]),
  tooltips: z.record(z.string(), text).optional().default({}),
  view: z
    .strictObject({
      explode: z.boolean({ error: 'must be true or false' }).optional(),
      xray: z.boolean({ error: 'must be true or false' }).optional(),
      style: enumOf(VISUAL_STYLES).optional(),
    })
    .optional(),
  screen_preset: enumOf(SCREEN_PRESETS).optional(),
  user_surface: z
    .strictObject({
      kind: enumOf(USER_SURFACE_KINDS),
      title: text,
      lines: z
        .array(z.string({ error: 'must be a string' }), { error: 'must be a list of strings' })
        .min(1, { error: 'must list at least one line' })
        .max(USER_SURFACE_MAX_LINES, { error: `must list ${USER_SURFACE_MAX_LINES} lines or fewer` }),
    })
    .optional(),
});

export const afterSchema = z.strictObject({
  status: enumOf(CLAIM_STATUSES),
  verification_criteria: z.array(text, { error: 'must be a list of strings' }),
});

export type FrontmatterInput = z.infer<typeof frontmatterSchema>;
export type SystemInput = z.infer<typeof systemSchema>;
export type SceneInput = z.infer<typeof sceneSchema>;
export type MetricInput = z.infer<typeof metricSchema>;
export type AfterInput = z.infer<typeof afterSchema>;

export function formatPath(path: PropertyKey[]): string {
  return path
    .map((p, i) => (typeof p === 'number' ? `[${p}]` : i === 0 ? String(p) : `.${String(p)}`))
    .join('');
}
