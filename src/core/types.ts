export const NODE_TYPES = ['compute', 'storage', 'service', 'queue', 'actor'] as const;
export const NODE_STATES = ['absent', 'normal', 'active', 'bottleneck', 'added', 'removed', 'muted'] as const;
export const FLOW_STATES = ['hidden', 'idle', 'active', 'bottleneck', 'blocked'] as const;
export const FLOW_KINDS = ['data', 'control', 'io', 'event'] as const;
export const CLAIM_STATUSES = ['observed', 'planned', 'verified'] as const;
export const METRIC_STATUSES = ['observed', 'planned', 'verified', 'unmeasured'] as const;
export const PHASES = ['before', 'transition', 'after'] as const;
export const VISUAL_STYLES = ['drafting', 'anthropomorphic'] as const;
export const DESIGN_LANGUAGES = ['paper-drafting', 'cyanotype-blueprint', 'studio-slate'] as const;
export const USER_SURFACE_KINDS = ['terminal', 'output', 'ui'] as const;
export const USER_SURFACE_MAX_LINES = 12;
export const CAMERA_PRESETS = ['overview', 'focus', 'isometric', 'top'] as const;
export const SEVERITIES = ['info', 'warning', 'change'] as const;

export const UNMEASURED = '[UNMEASURED]';
export const SCHEMA_VERSION = 1;
export const GENERATOR = 'mockitup 0.1.0';

export type NodeType = (typeof NODE_TYPES)[number];
export type NodeState = (typeof NODE_STATES)[number];
export type FlowState = (typeof FLOW_STATES)[number];
export type FlowKind = (typeof FLOW_KINDS)[number];
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
export type MetricStatus = (typeof METRIC_STATUSES)[number];
export type Phase = (typeof PHASES)[number];
export type VisualStyle = (typeof VISUAL_STYLES)[number];
export type DesignLanguage = (typeof DESIGN_LANGUAGES)[number];
export type UserSurfaceKind = (typeof USER_SURFACE_KINDS)[number];
export type CameraPreset = (typeof CAMERA_PRESETS)[number];
export type CalloutSeverity = (typeof SEVERITIES)[number];

export interface Diagnostic {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  line?: number;
  section?: string;
}

export interface Layer {
  id: string;
  label: string;
  order: number;
}

export interface SystemNode {
  id: string;
  label: string;
  layer: string;
  type: NodeType;
  initialState: 'normal' | 'absent';
  position: [number, number];
  positionSource: 'explicit' | 'auto';
  description: string;
}

export interface Group {
  id: string;
  label: string;
  members: string[];
}

export interface Flow {
  id: string;
  from: string;
  to: string;
  label: string;
  kind: FlowKind;
}

export interface Metric {
  label: string;
  value: string;
  unit?: string;
  status: MetricStatus;
  source?: string;
}

export interface Callout {
  target: string;
  targetKind: 'node' | 'flow' | 'group';
  text: string;
  severity: CalloutSeverity;
  /** Voiceover cue that highlights this callout during narrated playback. */
  cue: string | null;
}

export interface Cue {
  name: string;
  /** Spoken words before the mark. */
  wordOffset: number;
  /** wordOffset divided by the scene word count (0 to 1). */
  ratio: number;
}

export interface StateDelta {
  kind: 'node' | 'flow';
  id: string;
  from: string;
  to: string;
}

export interface UserSurface {
  kind: UserSurfaceKind;
  title: string;
  lines: string[];
}

/** Scene-level view hints. null leaves the viewer's current setting unchanged. */
export interface SceneView {
  explode: boolean | null;
  xray: boolean | null;
  style: VisualStyle | null;
}

export interface Scene {
  index: number;
  number: number;
  id: string;
  title: string;
  phase: Phase;
  claimStatus: ClaimStatus;
  durationSec: number;
  audio: { src: string; exists: boolean } | null;
  camera: { preset: CameraPreset; focusNodes: string[] };
  nodeStates: Record<string, NodeState>;
  flowStates: Record<string, FlowState>;
  callouts: Callout[];
  metrics: Metric[];
  userSurface: UserSurface | null;
  /** Per-scene tooltip text by node id. Overrides the node description in this scene. */
  tooltips: Record<string, string>;
  view: SceneView;
  deltas: StateDelta[];
  script: string[];
  /** Voiceover bookmarks from `<mark:name/>` in the narration, in spoken order. */
  cues: Cue[];
  captions: string[];
  wordCount: number;
}

export interface Storyboard {
  schemaVersion: 1;
  generator: string;
  meta: {
    title: string;
    subtitle: string;
    overallStatus: ClaimStatus;
    visualStyle: VisualStyle;
    designLanguage: DesignLanguage;
    sourceFile: string;
  };
  scope: {
    summary: string[];
    nonGoals: string[];
    layers: Layer[];
    nodes: SystemNode[];
    groups: Group[];
    flows: Flow[];
  };
  beforeSummary: string[];
  beforeMetrics: Metric[];
  afterSummary: string[];
  afterStatus: ClaimStatus;
  verificationCriteria: string[];
  constraints: string[];
  scenes: Scene[];
  validation: {
    warnings: Diagnostic[];
    unmeasuredCount: number;
  };
}

export interface CompileResult {
  storyboard: Storyboard | null;
  diagnostics: Diagnostic[];
  errors: Diagnostic[];
  warnings: Diagnostic[];
  ok: boolean;
}
