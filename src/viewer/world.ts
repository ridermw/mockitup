import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Callout, ClaimStatus, FlowState, NodeState, PartAction, Scene, ScreenPreset, Storyboard, SystemNode, Flow, VisualStyle } from '../core/types';
import { PALETTES, TUNING, type Palette, type ThemeName, type WorldName, type WorldTuning } from './theme';
import { SimulationController } from './sim';
import { contactShadowTexture, courierFigure, FIGURE_HEIGHT, HAND_POS, nodeShape, stripeTexture, type CourierFigure, type ShapeSpec } from './shapes';
import { escapeHtml } from './md';
import { buildPart, partFill, partInk, type PartBuild, type PartLook } from './assembly-shapes';
import { CARTRIDGES, LiveScreen, type LiveScreenSnapshot } from './live-screen';

export const LAYER_GAP = 2.6;
export const EXPLODE_FACTOR = 2.1;
const PLATE_T = 0.08;
const PLATE_MARGIN = 1.6;
const FLOW_RADIUS = 0.04;
const CAMERA_MS = 600;
/** Assembly stage: distance between neighbor layers along the explode axis, per unit of explode. */
const ASSEMBLY_GAP = 1.15;
const PRESS_MS = 240;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const GAP = 3;
function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y;
}
function hits(r: Rect, list: Rect[]): boolean {
  return list.some((q) => overlaps(r, q));
}
function overlapArea(r: Rect, list: Rect[]): number {
  let total = 0;
  for (const q of list) {
    const ox = Math.min(r.x + r.w, q.x + q.w) + GAP - Math.max(r.x, q.x);
    const oy = Math.min(r.y + r.h, q.y + q.h) + GAP - Math.max(r.y, q.y);
    if (ox > 0 && oy > 0) total += ox * oy;
  }
  return total;
}

export interface WorldSettings {
  theme: ThemeName;
  world: WorldName;
  style: VisualStyle;
  explode: boolean;
  xray: boolean;
  reducedMotion: boolean;
}

interface Visual {
  presence: number;
  fillOpacity: number;
  edgeOpacity: number;
  color: THREE.Color;
  edgeColor: THREE.Color;
  lift: number;
}

interface NodeView {
  node: SystemNode;
  shape: ShapeSpec;
  group: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  edgeMat: THREE.LineBasicMaterial;
  dashMat: THREE.LineDashedMaterial;
  solidEdges: THREE.LineSegments[];
  dashEdges: THREE.LineSegments[];
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  label: HTMLDivElement;
  cur: Visual;
  tgt: Visual & { dashed: boolean; ring: boolean };
  state: NodeState;
  planned: boolean;
  /** Assembly part data. Null for diorama nodes. */
  part: { build: PartBuild; fill: string; ink: string; pressAt: number } | null;
}

interface FlowView {
  flow: Flow;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  arrow: THREE.Mesh;
  block: THREE.Group;
  particles: THREE.InstancedMesh;
  partMat: THREE.MeshBasicMaterial;
  curve: THREE.Curve<THREE.Vector3>;
  length: number;
  state: FlowState;
  dashed: boolean;
  cur: { presence: number; opacity: number; color: THREE.Color };
  tgt: { presence: number; opacity: number; color: THREE.Color };
}

interface GroupView {
  id: string;
  members: string[];
  lines: THREE.LineSegments;
  mat: THREE.LineDashedMaterial;
  label: HTMLDivElement;
  box: THREE.Box3 | null;
}

interface PlateView {
  id: string;
  order: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  edges: THREE.LineSegments;
  edgeMat: THREE.LineBasicMaterial;
  ticks: THREE.LineSegments;
  label: HTMLDivElement;
}

interface CourierView {
  key: string;
  fig: CourierFigure;
  tag: HTMLDivElement | null;
  theme: ThemeName;
}

export interface WorldSnapshot {
  simTime: number;
  playing: boolean;
  speed: number;
  couriers: { key: string; x: number; y: number; z: number; carrying: boolean; envelope: [number, number, number] | null }[];
  particles: { flow: string; x: number; y: number; z: number }[];
  explode: number;
  visibleNodes: string[];
  /** Stage-pixel anchors of active, bottleneck, and added nodes. */
  activeAnchors: Array<{ id: string; x: number; y: number }>;
  camera: [number, number, number];
  /** Assembly stage only: world position of each part. */
  parts: Record<string, [number, number, number]>;
}

export interface LiveScreenState extends LiveScreenSnapshot {
  distinctColors: number;
  cartridgeTitle: string;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const UP = new THREE.Vector3(0, 1, 0);

export class World {
  readonly sim = new SimulationController();
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  onTick: ((dtSec: number) => void) | null = null;
  onFirstFrame: (() => void) | null = null;
  /** Called when the live screen changes cartridge. */
  onCartridge: ((index: number) => void) | null = null;

  private palette: Palette;
  private settings: WorldSettings;
  private sceneIndex = 0;
  private nodes = new Map<string, NodeView>();
  private flows = new Map<string, FlowView>();
  private groups = new Map<string, GroupView>();
  private plates: PlateView[] = [];
  private couriers = new Map<string, CourierView>();
  private slabMats: { top: THREE.MeshStandardMaterial; side: THREE.MeshStandardMaterial; edge: THREE.LineBasicMaterial } | null = null;
  private slab = new THREE.Group();
  private shadowPlane: THREE.Mesh | null = null;
  private tuning: WorldTuning;
  private gridLines: THREE.LineSegments | null = null;
  private gridMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
  private explodeCur = 1;
  private layoutDirty = true;
  private bounds = { minX: -2, maxX: 2, minZ: -2, maxZ: 2 };
  private tween: { fromPos: THREE.Vector3; fromTarget: THREE.Vector3; toPos: THREE.Vector3; toTarget: THREE.Vector3; start: number } | null = null;
  private userMoved = false;
  private pendingTags: { el: HTMLDivElement; pos: THREE.Vector3 }[] = [];
  private calloutEls: { callout: Callout; box: HTMLDivElement; line: SVGLineElement; dot: SVGCircleElement }[] = [];
  private svg: SVGSVGElement;
  private labelLayer: HTMLDivElement;
  private raf = 0;
  private last = performance.now();
  private firstFrame = true;
  private stripe = stripeTexture();
  private resizeObs: ResizeObserver;
  private ambient: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private disposed = false;
  private assembly = false;
  private axis: 'x' | 'y' | 'z' = 'y';
  private liveScreen: LiveScreen | null = null;
  private initialPreset: ScreenPreset = 'space-arcade';
  private rails: THREE.LineSegments | null = null;
  private railMat = new THREE.LineDashedMaterial({ transparent: true, dashSize: 0.14, gapSize: 0.1, depthWrite: false });
  private backdrop: THREE.CanvasTexture | null = null;

  constructor(
    private container: HTMLElement,
    private overlay: HTMLElement,
    private sb: Storyboard,
    settings: WorldSettings,
  ) {
    this.settings = { ...settings };
    this.assembly = sb.meta.stage === 'assembly';
    this.axis = sb.meta.explodeAxis ?? (this.assembly ? 'z' : 'y');
    this.palette = PALETTES[settings.world][settings.theme];
    this.tuning = TUNING[settings.world][settings.theme];
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = 'stage-canvas';
    this.renderer.domElement.setAttribute('aria-label', '3D diorama of the system. Drag to orbit, scroll to zoom.');
    this.renderer.domElement.setAttribute('role', 'img');
    container.prepend(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 500);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !settings.reducedMotion;
    this.controls.dampingFactor = 0.12;
    this.controls.maxPolarAngle = this.assembly ? Math.PI * 0.88 : Math.PI * 0.49;
    this.controls.addEventListener('start', () => {
      this.userMoved = true;
      this.tween = null;
    });

    this.ambient = new THREE.HemisphereLight(0xffffff, 0x888070, 1.5);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.scene.add(this.ambient, this.sun, this.sun.target, this.slab);

    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'leaders');
    this.svg.setAttribute('aria-hidden', 'true');
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'labels';
    overlay.append(this.svg, this.labelLayer);

    this.build();
    this.applyTheme();
    this.resize();
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.setScene(0, true);
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------------- construction ----------------

  private build() {
    const { nodes, layers, groups, flows } = this.sb.scope;
    const xs = nodes.map((n) => n.position[0]);
    const zs = nodes.map((n) => n.position[1]);
    this.bounds = {
      minX: Math.min(...xs) - 1,
      maxX: Math.max(...xs) + 1,
      minZ: Math.min(...zs) - 0.9,
      maxZ: Math.max(...zs) + 0.9,
    };
    const W = this.bounds.maxX - this.bounds.minX + PLATE_MARGIN * 2;
    const D = this.bounds.maxZ - this.bounds.minZ + PLATE_MARGIN * 2;
    const cx = (this.bounds.minX + this.bounds.maxX) / 2;
    const cz = (this.bounds.minZ + this.bounds.maxZ) / 2;

    if (!this.assembly) {
      // Diorama slab: base block plus an inset top plate for a beveled profile.
      const top = new THREE.MeshStandardMaterial({ roughness: 0.95 });
      const side = new THREE.MeshStandardMaterial({ roughness: 0.95 });
      const edge = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9 });
      this.slabMats = { top, side, edge };
      const baseGeom = new THREE.BoxGeometry(W + 1.4, 0.5, D + 1.4);
      const base = new THREE.Mesh(baseGeom, [side, side, top, side, side, side]);
      base.position.set(cx, -0.55, cz);
      base.receiveShadow = true;
      const baseEdges = new THREE.LineSegments(new THREE.EdgesGeometry(baseGeom), edge);
      baseEdges.position.copy(base.position);
      const capGeom = new THREE.BoxGeometry(W + 0.8, 0.08, D + 0.8);
      const cap = new THREE.Mesh(capGeom, top);
      cap.position.set(cx, -0.26, cz);
      cap.receiveShadow = true;
      const capEdges = new THREE.LineSegments(new THREE.EdgesGeometry(capGeom), edge);
      capEdges.position.copy(cap.position);
      this.slab.add(base, baseEdges, cap, capEdges);
      this.gridLines = new THREE.LineSegments(this.draftGrid(W + 0.8, D + 0.8, 0.5), this.gridMat);
      this.gridLines.position.set(cx, -0.215, cz);
      this.gridLines.visible = false;
      this.slab.add(this.gridLines);

      const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry((W + 1.4) * 1.5, (D + 1.4) * 1.6),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
      );
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(cx, -0.81, cz + 0.3);
      this.shadowPlane = shadow;
      this.scene.add(shadow);

      // Layer plates.
      for (const l of layers) {
        const geom = new THREE.BoxGeometry(W, PLATE_T, D);
        const mat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.9, depthWrite: false });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.receiveShadow = true;
        mesh.position.set(cx, 0, cz);
        const edgeMat = new THREE.LineBasicMaterial({ transparent: true });
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geom), edgeMat);
        mesh.add(edges);
        const ticks = new THREE.LineSegments(this.cornerTicks(W, D), edgeMat);
        mesh.add(ticks);
        const label = this.makeLabel('lbl layer', `<span class="mono">L${l.order}</span> ${escapeHtml(l.label)}`);
        this.scene.add(mesh);
        this.plates.push({ id: l.id, order: l.order, mesh, mat, edges, edgeMat, ticks, label });
      }
    } else {
      this.buildAssemblyChrome();
    }

    // Nodes.
    for (const n of nodes) {
      if (n.part) {
        this.buildPartNode(n);
        continue;
      }
      const shape = nodeShape(n.type);
      const group = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const edgeMat = new THREE.LineBasicMaterial({ transparent: true });
      const dashMat = new THREE.LineDashedMaterial({ transparent: true, dashSize: 0.12, gapSize: 0.08 });
      const solidEdges: THREE.LineSegments[] = [];
      const dashEdges: THREE.LineSegments[] = [];
      for (const g of shape.parts) {
        const mesh = new THREE.Mesh(g, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        const eg = new THREE.EdgesGeometry(g, 28);
        const solid = new THREE.LineSegments(eg, edgeMat);
        const dashed = new THREE.LineSegments(eg, dashMat);
        dashed.computeLineDistances();
        group.add(solid, dashed);
        solidEdges.push(solid);
        dashEdges.push(dashed);
      }
      const ringMat = new THREE.MeshBasicMaterial({ transparent: true });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(shape.radius + 0.22, 0.035, 8, 48), ringMat);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
      this.scene.add(group);
      const label = this.makeLabel('lbl node', `${escapeHtml(n.label)}`);
      label.dataset.node = n.id;
      const v = (): Visual => ({ presence: 0, fillOpacity: 1, edgeOpacity: 1, color: new THREE.Color(), edgeColor: new THREE.Color(), lift: 0 });
      this.nodes.set(n.id, {
        node: n,
        shape,
        group,
        mat,
        edgeMat,
        dashMat,
        solidEdges,
        dashEdges,
        ring,
        ringMat,
        label,
        cur: v(),
        tgt: { ...v(), dashed: false, ring: false },
        state: n.initialState,
        planned: false,
        part: null,
      });
    }

    // Groups.
    for (const g of groups) {
      const mat = new THREE.LineDashedMaterial({ transparent: true, dashSize: 0.25, gapSize: 0.12 });
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), mat);
      lines.computeLineDistances();
      this.scene.add(lines);
      const label = this.makeLabel('lbl group', escapeHtml(g.label));
      this.groups.set(g.id, { id: g.id, members: g.members, lines, mat, label, box: null });
    }

    // Flows.
    for (const f of flows) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0 });
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.32, 16), mat);
      const blockMat = new THREE.MeshBasicMaterial({ color: this.palette.risk });
      const block = new THREE.Group();
      for (const r of [Math.PI / 4, -Math.PI / 4]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.07), blockMat);
        bar.rotation.z = r;
        block.add(bar);
      }
      const partMat = new THREE.MeshBasicMaterial();
      const particles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.065, 10, 8), partMat, 8);
      particles.count = 0;
      particles.frustumCulled = false;
      this.scene.add(mesh, arrow, block, particles);
      this.flows.set(f.id, {
        flow: f,
        mesh,
        mat,
        arrow,
        block,
        particles,
        partMat,
        curve: new THREE.LineCurve3(new THREE.Vector3(), new THREE.Vector3(0, 0, 1)),
        length: 1,
        state: 'hidden',
        dashed: false,
        cur: { presence: 0, opacity: 0, color: new THREE.Color() },
        tgt: { presence: 0, opacity: 0, color: new THREE.Color() },
      });
    }
  }

  private get authoredWorld(): WorldName {
    return this.sb.meta.designLanguage ?? 'paper-drafting';
  }

  private partLook(fill: string, ink: string): PartLook {
    return { world: this.settings.world, theme: this.settings.theme, palette: this.palette, fill, ink };
  }

  private buildAssemblyChrome() {
    this.rails = new THREE.LineSegments(new THREE.BufferGeometry(), this.railMat);
    this.rails.frustumCulled = false;
    this.scene.add(this.rails);
    const nodes = this.sb.scope.nodes;
    const shot = nodes.find((n) => n.part?.screen && n.part.shape === 'screen') ?? nodes.find((n) => n.part?.screen);
    if (shot?.part?.screen) {
      this.initialPreset = shot.part.screen;
      this.liveScreen = new LiveScreen(shot.part.screen, this.settings.reducedMotion);
      this.liveScreen.onCartridge = (i) => {
        this.drawStickers(i);
        this.onCartridge?.(i);
      };
    }
  }

  private drawStickers(index: number) {
    const c = CARTRIDGES[index] ?? CARTRIDGES[0];
    for (const v of this.nodes.values()) v.part?.build.sticker?.draw(c.title, c.color, c.ink);
  }

  /** Builds one assembly part. Parts reuse the node material model, so state and X-Ray styling apply. */
  private buildPartNode(n: SystemNode) {
    const spec = n.part!;
    const fill = partFill(spec, this.settings.world, this.authoredWorld);
    const ink = partInk(spec, this.settings.world, this.authoredWorld, this.palette);
    const build = buildPart(n.id, spec, this.partLook(fill, ink));
    const group = new THREE.Group();
    group.rotation.set(THREE.MathUtils.degToRad(spec.rot[0]), THREE.MathUtils.degToRad(spec.rot[1]), THREE.MathUtils.degToRad(spec.rot[2]));
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.05, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const edgeMat = new THREE.LineBasicMaterial({ transparent: true });
    const dashMat = new THREE.LineDashedMaterial({ transparent: true, dashSize: 0.08, gapSize: 0.06 });
    const solidEdges: THREE.LineSegments[] = [];
    const dashEdges: THREE.LineSegments[] = [];
    for (const g of build.parts) {
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      const eg = new THREE.EdgesGeometry(g, 30);
      const solid = new THREE.LineSegments(eg, edgeMat);
      const dashed = new THREE.LineSegments(eg, dashMat);
      dashed.computeLineDistances();
      group.add(solid, dashed);
      solidEdges.push(solid);
      dashEdges.push(dashed);
    }
    for (const o of build.overlays) {
      (o.material as THREE.MeshBasicMaterial).transparent = true;
      group.add(o);
    }
    if (build.screenFace && this.liveScreen && spec.screen) {
      const m = build.screenFace.material as THREE.MeshBasicMaterial;
      m.map = this.liveScreen.texture;
      m.color.set('#FFFFFF');
      m.needsUpdate = true;
    }
    if (build.sticker && this.liveScreen) {
      const c = CARTRIDGES[this.liveScreen.cartridgeIndex];
      build.sticker.draw(c.title, c.color, c.ink);
    }
    const ringMat = new THREE.MeshBasicMaterial({ transparent: true });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(build.radius + 0.12, 0.03, 8, 48), ringMat);
    ring.position.z = spec.size[2] / 2 + 0.03;
    group.add(ring);
    this.scene.add(group);
    const label = this.makeLabel('lbl node', escapeHtml(n.label));
    label.dataset.node = n.id;
    const v = (): Visual => ({ presence: 0, fillOpacity: 1, edgeOpacity: 1, color: new THREE.Color(), edgeColor: new THREE.Color(), lift: 0 });
    this.nodes.set(n.id, {
      node: n,
      shape: { parts: build.parts, height: build.height, radius: build.radius },
      group,
      mat,
      edgeMat,
      dashMat,
      solidEdges,
      dashEdges,
      ring,
      ringMat,
      label,
      cur: v(),
      tgt: { ...v(), dashed: false, ring: false },
      state: n.initialState,
      planned: false,
      part: { build, fill, ink, pressAt: -Infinity },
    });
  }

  private rethemeParts() {
    for (const v of this.nodes.values()) {
      if (!v.part) continue;
      const spec = v.node.part!;
      v.part.fill = partFill(spec, this.settings.world, this.authoredWorld);
      v.part.ink = partInk(spec, this.settings.world, this.authoredWorld, this.palette);
      v.part.build.retheme(this.partLook(v.part.fill, v.part.ink));
    }
    if (this.liveScreen) this.drawStickers(this.liveScreen.cartridgeIndex);
  }

  /** Full-stage drafted backdrop for the assembly stage: grid plus a soft radial vignette. */
  private paintBackdrop() {
    const p = this.palette;
    const W = 1600;
    const H = 1000;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = p.canvas;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = p.grid || p.ink2;
    for (const [step, alpha] of [
      [25, 0.16],
      [125, 0.38],
    ] as const) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = step > 50 ? 1.2 : 0.8;
      ctx.beginPath();
      for (let x = 0; x <= W; x += step) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, H);
      }
      for (let y = 0; y <= H; y += step) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(W, y + 0.5);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.2, W / 2, H / 2, W * 0.62);
    const shade = this.settings.theme === 'dark' || this.settings.world === 'cyanotype-blueprint' ? '0,0,0' : '60,50,30';
    g.addColorStop(0, `rgba(${shade},0)`);
    g.addColorStop(1, `rgba(${shade},0.2)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    this.backdrop?.dispose();
    this.backdrop = new THREE.CanvasTexture(c);
    this.backdrop.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = this.backdrop;
  }

  /** Drafted grid on the slab top. Lines are spaced `step` world units apart. */
  private draftGrid(W: number, D: number, step: number): THREE.BufferGeometry {
    const pts: number[] = [];
    const hx = W / 2;
    const hz = D / 2;
    for (let x = -hx + step; x < hx - 1e-6; x += step) pts.push(x, 0, -hz, x, 0, hz);
    for (let z = -hz + step; z < hz - 1e-6; z += step) pts.push(-hx, 0, z, hx, 0, z);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }

  private cornerTicks(W: number, D: number): THREE.BufferGeometry {
    const pts: number[] = [];
    const t = 0.45;
    const y = PLATE_T / 2 + 0.002;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const x = (sx * W) / 2 + sx * 0.15;
        const z = (sz * D) / 2 + sz * 0.15;
        pts.push(x, y, z, x - sx * t, y, z, x, y, z, x, y, z - sz * t);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }

  private makeLabel(cls: string, html: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = cls;
    el.innerHTML = html;
    el.style.visibility = 'hidden';
    this.labelLayer.append(el);
    return el;
  }

  // ---------------- public API ----------------

  get currentScene(): Scene {
    return this.sb.scenes[this.sceneIndex];
  }

  setScene(index: number, instant = false) {
    this.sceneIndex = Math.max(0, Math.min(index, this.sb.scenes.length - 1));
    const sc = this.currentScene;
    for (const v of this.nodes.values()) v.state = sc.nodeStates[v.node.id] ?? 'normal';
    for (const v of this.flows.values()) v.state = sc.flowStates[v.flow.id] ?? 'idle';
    this.applyTargets();
    if (instant || this.settings.reducedMotion) this.snapVisuals();
    if (this.liveScreen) this.liveScreen.setPreset(sc.screenPreset ?? this.initialPreset);
    this.buildCallouts();
    this.userMoved = false;
    this.goToAuthoredView(instant);
  }

  setTheme(theme: ThemeName) {
    this.setLook(this.settings.world, theme);
  }

  setWorld(world: WorldName) {
    this.setLook(world, this.settings.theme);
  }

  private setLook(world: WorldName, theme: ThemeName) {
    this.settings.theme = theme;
    this.settings.world = world;
    this.palette = PALETTES[world][theme];
    this.tuning = TUNING[world][theme];
    if (this.assembly) this.rethemeParts();
    this.applyTheme();
    this.applyTargets();
    this.snapVisuals();
    for (const c of this.couriers.values()) this.disposeCourier(c);
    this.couriers.clear();
  }

  /** True when the plan uses the assembly stage. */
  get isAssembly(): boolean {
    return this.assembly;
  }

  /** Interactive action of a part, or null. */
  partAction(id: string): PartAction | null {
    return this.nodes.get(id)?.node.part?.action ?? null;
  }

  /** Plays the tactile press animation on one part, or on every part with this action. */
  pressAction(cmd: PartAction, id?: string) {
    const now = performance.now();
    for (const v of this.nodes.values()) {
      if (!v.part) continue;
      if (id ? v.node.id === id : v.node.part!.action === cmd) v.part.pressAt = now;
    }
  }

  /** Sends an input command to the live screen. Returns true when the screen changes. */
  screenAction(cmd: PartAction): boolean {
    return this.liveScreen?.triggerAction(cmd) ?? false;
  }

  selectCartridge(index: number) {
    this.liveScreen?.selectCartridge(index);
  }

  /** Finishes transient effects that only sim time would expire, for paused frame capture. */
  settleTransients() {
    this.liveScreen?.settle();
  }

  get hasLiveScreen(): boolean {
    return !!this.liveScreen;
  }

  liveScreenState(): LiveScreenState | null {
    if (!this.liveScreen) return null;
    const snap = this.liveScreen.snapshot();
    return { ...snap, distinctColors: this.liveScreen.distinctColors(), cartridgeTitle: CARTRIDGES[snap.cartridge]?.title ?? '' };
  }


  setStyle(style: VisualStyle) {
    this.settings.style = style;
    this.layoutDirty = true;
    this.applyTargets();
  }

  setExplode(on: boolean) {
    this.settings.explode = on;
    if (this.settings.reducedMotion) {
      this.explodeCur = on ? EXPLODE_FACTOR : 1;
      this.layoutDirty = true;
    }
    if (!this.userMoved) this.goToAuthoredView(false);
  }

  setXray(on: boolean) {
    this.settings.xray = on;
    this.applyTargets();
    if (this.settings.reducedMotion) this.snapVisuals();
  }

  setReducedMotion(on: boolean) {
    this.settings.reducedMotion = on;
    this.controls.enableDamping = !on;
    this.liveScreen?.setReducedMotion(on);
  }

  resetCamera() {
    this.userMoved = false;
    this.goToAuthoredView(false);
  }

  /** Returns the id of the visible node under a client point, or null. */
  pickNode(clientX: number, clientY: number): string | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const targets: THREE.Object3D[] = [];
    const owner = new Map<THREE.Object3D, string>();
    for (const v of this.nodes.values()) {
      if (!v.group.visible || v.state === 'absent') continue;
      v.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o !== v.ring) {
          targets.push(o);
          owner.set(o, v.node.id);
        }
      });
    }
    const hit = ray.intersectObjects(targets, false)[0];
    return hit ? (owner.get(hit.object) ?? null) : null;
  }

  /** Stage-pixel position of the top of a node, or null when the node is not on screen. */
  nodeScreen(id: string): { x: number; y: number } | null {
    const v = this.nodes.get(id);
    if (!v || !v.group.visible) return null;
    const s = this.toScreen(this.nodeTop(id));
    return s.ok ? { x: s.x, y: s.y } : null;
  }

  private hiddenAt = 0;
  private hiddenParts = new Set<string>();

  /**
   * Assembly stage: true when other parts cover the part from the camera. The check casts rays
   * at five points of the part face that looks to the camera. Results refresh every 150 ms.
   */
  private partHidden(id: string): boolean {
    const now = performance.now();
    if (now - this.hiddenAt > 150) {
      this.hiddenAt = now;
      this.hiddenParts.clear();
      const meshes: THREE.Object3D[] = [];
      const owner = new Map<THREE.Object3D, string>();
      for (const v of this.nodes.values()) {
        if (!v.part || !v.group.visible || v.cur.presence < 0.5) continue;
        v.group.traverse((o) => {
          if ((o as THREE.Mesh).isMesh && o !== v.ring) {
            meshes.push(o);
            owner.set(o, v.node.id);
          }
        });
      }
      const ray = new THREE.Raycaster();
      const cam = this.camera.position;
      for (const v of this.nodes.values()) {
        if (!v.part || v.cur.presence < 0.5) continue;
        const [w, h, d] = v.node.part!.size;
        const c = this.nodeCenter(v.node.id);
        const face = cam.z >= c.z ? d / 2 : -d / 2;
        let seen = false;
        for (const [fx, fy] of [[0, 0], [0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, -0.4]]) {
          const p = new THREE.Vector3(c.x + fx * w, c.y + fy * h, c.z + face);
          const dir = p.clone().sub(cam);
          const dist = dir.length();
          ray.set(cam, dir.normalize());
          ray.far = dist + 0.05;
          const hit = ray.intersectObjects(meshes, false)[0];
          if (!hit || owner.get(hit.object) === v.node.id || hit.distance > dist - 0.02) {
            seen = true;
            break;
          }
        }
        if (!seen) this.hiddenParts.add(v.node.id);
      }
    }
    return this.hiddenParts.has(id);
  }

  /** Stage-pixel center of a part front face, or null. */
  partScreenCenter(id: string): { x: number; y: number } | null {
    const v = this.nodes.get(id);
    if (!v?.part || !v.group.visible) return null;
    const s = this.toScreen(this.nodeCenter(id).add(new THREE.Vector3(0, 0, v.node.part!.size[2] / 2)));
    return s.ok ? { x: s.x, y: s.y } : null;
  }

  getSettings(): WorldSettings {
    return { ...this.settings };
  }

  snapshot(): WorldSnapshot {
    const couriers: WorldSnapshot['couriers'] = [];
    for (const c of this.couriers.values()) {
      if (!c.fig.root.visible) continue;
      const p = c.fig.root.position;
      const e = c.fig.envelope.visible ? c.fig.envelope.position : null;
      couriers.push({ key: c.key, x: p.x, y: p.y, z: p.z, carrying: !!e, envelope: e ? [e.x, e.y, e.z] : null });
    }
    const particles: WorldSnapshot['particles'] = [];
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    for (const f of this.flows.values()) {
      for (let i = 0; i < f.particles.count; i++) {
        f.particles.getMatrixAt(i, m);
        pos.setFromMatrixPosition(m);
        particles.push({ flow: f.flow.id, x: pos.x, y: pos.y, z: pos.z });
      }
    }
    return {
      simTime: this.sim.time,
      playing: this.sim.playing,
      speed: this.sim.speed,
      couriers,
      particles,
      explode: this.explodeCur,
      visibleNodes: [...this.nodes.values()].filter((n) => n.group.visible).map((n) => n.node.id),
      activeAnchors: [...this.nodes.values()]
        .filter((n) => n.state === 'active' || n.state === 'bottleneck' || n.state === 'added')
        .map((n) => {
          const s = this.toScreen(this.nodeTop(n.node.id));
          return { id: n.node.id, x: s.x, y: s.y };
        }),
      camera: this.camera.position.toArray() as [number, number, number],
      parts: Object.fromEntries(
        [...this.nodes.values()].filter((v) => v.part).map((v) => [v.node.id, v.group.position.toArray().map((x) => Math.round(x * 1000) / 1000) as [number, number, number]]),
      ),
    };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.controls.dispose();
    for (const v of this.nodes.values()) v.part?.build.dispose();
    this.liveScreen?.dispose();
    this.backdrop?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.svg.remove();
    this.labelLayer.remove();
  }

  // ---------------- visuals ----------------

  private claimColor(status: ClaimStatus): string {
    return status === 'planned' ? this.palette.planned : this.palette.verified;
  }

  private applyTheme() {
    const p = this.palette;
    if (this.assembly) this.paintBackdrop();
    else this.scene.background = new THREE.Color(p.canvas);
    if (this.slabMats) {
      this.slabMats.top.color.set(p.slab);
      this.slabMats.side.color.set(p.slabSide);
      this.slabMats.edge.color.set(p.ink);
    }
    if (this.shadowPlane) {
      const m = this.shadowPlane.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.map = contactShadowTexture(p.shadow, this.tuning.shadowAlpha, this.tuning.shadowSharpness);
      m.needsUpdate = true;
    }
    const dim = this.settings.theme === 'dark' || this.settings.world === 'cyanotype-blueprint';
    this.ambient.color.set(dim ? 0xc8d2e0 : 0xffffff);
    this.ambient.groundColor.set(new THREE.Color(p.slabSide));
    this.ambient.intensity = dim ? 1.35 : 1.55;
    this.sun.intensity = dim ? 1.4 : this.tuning.shadowSharpness > 0.5 ? 2.1 : 1.9;
    this.sun.shadow.radius = this.tuning.shadowSharpness > 0.5 ? 1 : 3;
    if (this.gridLines) {
      this.gridLines.visible = !!p.grid;
      if (p.grid) this.gridMat.color.set(p.grid);
    }
    for (const pl of this.plates) {
      pl.mat.color.set(p.plate);
      pl.edgeMat.color.set(p.ink2);
    }
    for (const g of this.groups.values()) g.mat.color.set(p.ink2);
    this.railMat.color.set(this.settings.world === 'cyanotype-blueprint' ? '#CFE3FF' : p.ink2);
    for (const f of this.flows.values()) {
      (f.block.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.color.set(p.risk);
    }
  }

  private applyTargets() {
    const p = this.palette;
    const sc = this.currentScene;
    const accent = this.claimColor(sc.claimStatus);
    const xray = this.settings.xray;
    for (const v of this.nodes.values()) {
      const t = v.tgt;
      const s = v.state;
      const planned = sc.claimStatus === 'planned' && (v.node.initialState === 'absent' || s === 'added');
      v.planned = planned;
      t.presence = s === 'absent' ? 0 : 1;
      const base = v.part ? v.part.fill : p.fill;
      t.color.set(base);
      t.edgeColor.set(v.part ? v.part.ink : p.ink);
      t.fillOpacity = 1;
      t.edgeOpacity = 1;
      t.lift = 0;
      t.dashed = planned;
      t.ring = false;
      switch (s) {
        case 'active':
          if (v.part) t.color.set(base).lerp(new THREE.Color(accent), 0.18);
          else t.color.set(p.fillActive).lerp(new THREE.Color(accent), 0.12);
          t.edgeColor.set(accent);
          t.lift = 0.12;
          break;
        case 'bottleneck':
          t.color.set(base).lerp(new THREE.Color(p.risk), 0.38);
          t.edgeColor.set(p.risk);
          t.ring = true;
          break;
        case 'added':
          t.color.set(base).lerp(new THREE.Color(accent), 0.3);
          t.edgeColor.set(accent);
          t.lift = 0.12;
          break;
        case 'removed':
          t.fillOpacity = 0.1;
          t.edgeColor.set(p.ink2);
          t.edgeOpacity = 0.7;
          t.dashed = true;
          break;
        case 'muted':
          t.fillOpacity = 0.28;
          t.edgeOpacity = 0.35;
          t.edgeColor.set(p.ink2);
          break;
      }
      if (planned && s !== 'removed') t.fillOpacity = Math.min(t.fillOpacity, 0.42);
      if (xray && !['active', 'bottleneck', 'added'].includes(s)) t.fillOpacity *= 0.12;
      v.label.dataset.state = s;
      v.label.classList.toggle('planned', planned);
    }

    for (const f of this.flows.values()) {
      const s = f.state;
      const t = f.tgt;
      // Assembly stage: idle flows would cross the product face, so only live flows show.
      t.presence = s === 'hidden' || (this.assembly && s === 'idle') ? 0 : 1;
      const from = this.nodes.get(f.flow.from)!.node;
      const to = this.nodes.get(f.flow.to)!.node;
      f.dashed = s === 'blocked' || (sc.claimStatus === 'planned' && (from.initialState === 'absent' || to.initialState === 'absent'));
      switch (s) {
        case 'active':
          t.color.set(accent);
          t.opacity = 1;
          break;
        case 'bottleneck':
          t.color.set(p.risk);
          t.opacity = 1;
          break;
        case 'blocked':
          t.color.set(p.risk);
          t.opacity = 0.75;
          break;
        default:
          t.color.set(p.ink2);
          t.opacity = xray ? 0.4 : 0.6;
      }
      f.block.visible = s === 'blocked';
      f.partMat.color.set(s === 'bottleneck' ? p.risk : accent);
      this.updateFlowMaterial(f);
    }

    for (const pl of this.plates) {
      pl.mat.opacity = xray ? 0.12 : this.tuning.plateOpacity;
      pl.edgeMat.opacity = 0.75;
    }
  }

  private updateFlowMaterial(f: FlowView) {
    if (f.dashed) {
      if (!f.mat.alphaMap) {
        f.mat.alphaMap = this.stripe.clone();
        f.mat.alphaMap.wrapS = THREE.RepeatWrapping;
        f.mat.alphaTest = 0.5;
        f.mat.needsUpdate = true;
      }
      f.mat.alphaMap.repeat.set(Math.max(1, f.length / 0.34), 1);
    } else if (f.mat.alphaMap) {
      f.mat.alphaMap.dispose();
      f.mat.alphaMap = null;
      f.mat.alphaTest = 0;
      f.mat.needsUpdate = true;
    }
  }

  private snapVisuals() {
    for (const v of this.nodes.values()) {
      v.cur.presence = v.tgt.presence;
      v.cur.fillOpacity = v.tgt.fillOpacity;
      v.cur.edgeOpacity = v.tgt.edgeOpacity;
      v.cur.color.copy(v.tgt.color);
      v.cur.edgeColor.copy(v.tgt.edgeColor);
      v.cur.lift = v.tgt.lift;
    }
    for (const f of this.flows.values()) {
      f.cur.presence = f.tgt.presence;
      f.cur.opacity = f.tgt.opacity;
      f.cur.color.copy(f.tgt.color);
    }
  }

  // ---------------- layout ----------------

  private plateY(order: number): number {
    return order * LAYER_GAP * this.explodeCur;
  }

  private layerOrder(layerId: string): number {
    return this.sb.scope.layers.find((l) => l.id === layerId)?.order ?? 0;
  }

  private axisVec(): THREE.Vector3 {
    return this.axis === 'x' ? new THREE.Vector3(1, 0, 0) : this.axis === 'z' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  }

  /**
   * Assembly stage: offset of a layer along the explode axis. The first declared layer
   * moves to the front (+Z or +X) or to the top (+Y). Assembled (explode 1) gives 0.
   */
  private layerOffset(order: number, explode: number): number {
    const orders = this.sb.scope.layers.map((l) => l.order);
    const mid = (Math.min(...orders) + Math.max(...orders)) / 2;
    return (order - mid) * ASSEMBLY_GAP * (explode - 1);
  }

  /** Assembly stage: center of a part for an explode factor, without lift or press. */
  private partPos(id: string, explode: number): THREE.Vector3 {
    const v = this.nodes.get(id)!;
    const at = v.node.part!.at;
    return new THREE.Vector3(at[0], at[1], at[2]).addScaledVector(this.axisVec(), this.layerOffset(this.layerOrder(v.node.layer), explode));
  }

  private partBox(id: string, explode: number, pad = 0): THREE.Box3 {
    const v = this.nodes.get(id)!;
    const c = this.partPos(id, explode);
    const [w, h, d] = v.node.part!.size;
    const [rx, ry, rz] = v.node.part!.rot.map((deg) => THREE.MathUtils.degToRad(deg));
    // Same Euler rotation as the part group, so a rotated part gets its true axis-aligned extents.
    const local = new THREE.Box3(new THREE.Vector3(-w / 2, -h / 2, -d / 2), new THREE.Vector3(w / 2, h / 2, d / 2));
    local.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    return local.expandByScalar(pad).translate(c);
  }


  nodeBase(id: string): THREE.Vector3 {
    const v = this.nodes.get(id)!;
    if (v.part) return this.nodeCenter(id).add(new THREE.Vector3(0, -v.shape.height / 2, 0));
    return new THREE.Vector3(v.node.position[0], this.plateY(this.layerOrder(v.node.layer)) + PLATE_T / 2, v.node.position[1]);
  }

  nodeTop(id: string): THREE.Vector3 {
    const v = this.nodes.get(id)!;
    if (v.part) return this.nodeCenter(id).add(new THREE.Vector3(0, v.shape.height / 2 + 0.04, 0));
    return this.nodeBase(id).add(new THREE.Vector3(0, v.shape.height + v.cur.lift, 0));
  }

  private nodeCenter(id: string): THREE.Vector3 {
    const v = this.nodes.get(id)!;
    if (v.part) return this.partPos(id, this.explodeCur).add(new THREE.Vector3(0, 0, v.cur.lift));
    return this.nodeBase(id).add(new THREE.Vector3(0, v.shape.height / 2 + v.cur.lift, 0));
  }

  private flowCurve(f: Flow): THREE.Curve<THREE.Vector3> {
    if (this.assembly) {
      // Flows arc in front of the parts, so they stay readable over the assembly faces.
      const front = (id: string) => this.nodeCenter(id).add(new THREE.Vector3(0, 0, (this.nodes.get(id)!.node.part?.size[2] ?? 0) / 2 + 0.06));
      const a = front(f.from);
      const b = front(f.to);
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.z = Math.max(a.z, b.z) + 0.35 + a.distanceTo(b) * 0.18;
      return new THREE.QuadraticBezierCurve3(a, mid, b);
    }
    if (this.settings.style === 'anthropomorphic') {
      const a = this.nodeBase(f.from);
      const b = this.nodeBase(f.to);
      const dir = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
      dir.normalize();
      const ra = this.nodes.get(f.from)!.shape.radius + 0.25;
      const rb = this.nodes.get(f.to)!.shape.radius + 0.25;
      const start = a.clone().addScaledVector(dir, ra);
      const end = b.clone().addScaledVector(dir, -rb);
      start.y += FLOW_RADIUS;
      end.y += FLOW_RADIUS;
      if (start.distanceTo(end) < 0.4) end.addScaledVector(dir, 0.4);
      return new THREE.LineCurve3(start, end);
    }
    const a = this.nodeTop(f.from).add(new THREE.Vector3(0, 0.12, 0));
    const b = this.nodeTop(f.to).add(new THREE.Vector3(0, 0.12, 0));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const horiz = Math.hypot(b.x - a.x, b.z - a.z);
    mid.y = Math.max(a.y, b.y) + Math.max(1.0, horiz * 0.22);
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }

  private rebuildFlows() {
    for (const f of this.flows.values()) {
      f.curve = this.flowCurve(f.flow);
      f.length = f.curve.getLength();
      f.mesh.geometry.dispose();
      f.mesh.geometry = new THREE.TubeGeometry(f.curve, 40, FLOW_RADIUS, 6, false);
      const end = f.curve.getPointAt(1);
      const tan = f.curve.getTangentAt(1).normalize();
      f.arrow.position.copy(end).addScaledVector(tan, -0.14);
      f.arrow.quaternion.setFromUnitVectors(UP, tan);
      f.block.position.copy(f.curve.getPointAt(0.5)).add(new THREE.Vector3(0, 0.05, 0));
      const t = f.curve.getTangentAt(0.5);
      f.block.rotation.set(0, Math.atan2(t.x, t.z), 0);
      this.updateFlowMaterial(f);
    }
    this.updateRails();
  }

  /**
   * Assembly stage: dashed alignment rails along the explode axis at the corners of the
   * whole assembly, plus a dashed registration frame around each layer.
   */
  private updateRails() {
    if (!this.rails) return;
    const ax = this.axis;
    const comp = (v: THREE.Vector3) => (ax === 'x' ? v.x : ax === 'y' ? v.y : v.z);
    const toV = (u: number, w: number, a: number) => (ax === 'z' ? new THREE.Vector3(u, w, a) : ax === 'x' ? new THREE.Vector3(a, u, w) : new THREE.Vector3(u, a, w));
    const uw = (v: THREE.Vector3): [number, number] => (ax === 'z' ? [v.x, v.y] : ax === 'x' ? [v.y, v.z] : [v.x, v.z]);
    const pts: number[] = [];
    const push = (p: THREE.Vector3, q: THREE.Vector3) => pts.push(p.x, p.y, p.z, q.x, q.y, q.z);
    const all = new THREE.Box3();
    const byLayer = new Map<string, THREE.Box3>();
    for (const v of this.nodes.values()) {
      if (!v.part || v.cur.presence < 0.5) continue;
      const b = this.partBox(v.node.id, this.explodeCur, 0.06);
      all.union(b);
      byLayer.set(v.node.layer, (byLayer.get(v.node.layer) ?? new THREE.Box3()).union(b));
    }
    if (!all.isEmpty()) {
      const [u0, w0] = uw(all.min);
      const [u1, w1] = uw(all.max);
      const a0 = comp(all.min) - 0.3;
      const a1 = comp(all.max) + 0.3;
      for (const u of [u0, u1]) for (const w of [w0, w1]) push(toV(u, w, a0), toV(u, w, a1));
      for (const lb of byLayer.values()) {
        const a = (comp(lb.min) + comp(lb.max)) / 2;
        const [lu0, lw0] = uw(lb.min);
        const [lu1, lw1] = uw(lb.max);
        const c = [toV(lu0, lw0, a), toV(lu1, lw0, a), toV(lu1, lw1, a), toV(lu0, lw1, a)];
        for (let i = 0; i < 4; i++) push(c[i], c[(i + 1) % 4]);
      }
    }
    this.rails.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.rails.geometry = g;
    this.rails.computeLineDistances();
    const e = Math.max(0, Math.min(1, (this.explodeCur - 1) / (EXPLODE_FACTOR - 1)));
    this.railMat.opacity = 0.12 + 0.68 * e;
  }

  // ---------------- camera ----------------

  private dioramaFrame(sc: Scene, explode: number): { box: THREE.Box3; dir: THREE.Vector3; anchors: THREE.Vector3[] } {
    const maxOrder = Math.max(...this.sb.scope.layers.map((l) => l.order));
    const top = maxOrder * LAYER_GAP * explode + 2.0;
    const minX = this.bounds.minX - PLATE_MARGIN;
    const maxX = this.bounds.maxX + PLATE_MARGIN;
    const minZ = this.bounds.minZ - PLATE_MARGIN;
    const maxZ = this.bounds.maxZ + PLATE_MARGIN;
    let box = new THREE.Box3(new THREE.Vector3(minX - 0.7, -0.8, minZ - 0.7), new THREE.Vector3(maxX + 0.7, top, maxZ + 0.7));
    let dir = new THREE.Vector3(0.5, 0.62, 1);
    if (sc.camera.preset === 'isometric') dir = new THREE.Vector3(1, 0.95, 1);
    if (sc.camera.preset === 'top') dir = new THREE.Vector3(0, 1, 0.12);
    if (sc.camera.preset === 'front') dir = new THREE.Vector3(0, 0.38, 1);
    if (sc.camera.preset === 'back') dir = new THREE.Vector3(0, 0.5, -1);
    if (sc.camera.preset === 'hero') dir = new THREE.Vector3(0.7, 0.5, 1);
    if (sc.camera.preset === 'cutaway') dir = new THREE.Vector3(1, 0.85, 0.55);
    if (sc.camera.preset === 'focus' && sc.camera.focusNodes.length) {
      const pts: THREE.Vector3[] = [];
      const ids = this.viewIds(sc);
      for (const id of ids) {
        const v = this.nodes.get(id)!;
        const y = this.layerOrder(v.node.layer) * LAYER_GAP * explode;
        pts.push(new THREE.Vector3(v.node.position[0] - 1.4, y - 0.2, v.node.position[1] - 1.4));
        pts.push(new THREE.Vector3(v.node.position[0] + 1.4, y + v.shape.height + 1.0, v.node.position[1] + 1.4));
      }
      const focus = new THREE.Box3().setFromPoints(pts);
      // Keep part of the full diorama in frame so the focus view keeps its context.
      focus.min.lerp(box.min, 0.4);
      focus.max.lerp(box.max, 0.4);
      box = focus;
      dir = new THREE.Vector3(0.45, 0.6, 1);
    }
    const anchors: THREE.Vector3[] = [];
    for (const v of this.nodes.values()) {
      if (sc.nodeStates[v.node.id] === 'absent') continue;
      const y = this.layerOrder(v.node.layer) * LAYER_GAP * explode;
      anchors.push(new THREE.Vector3(v.node.position[0], y + v.shape.height + 0.15, v.node.position[1]));
    }
    return { box, dir, anchors };
  }

  private viewIds(sc: Scene): Set<string> {
    const ids = new Set(sc.camera.focusNodes);
    for (const c of sc.callouts) {
      if (c.targetKind === 'node') ids.add(c.target);
      else if (c.targetKind === 'flow') {
        const f = this.flows.get(c.target)?.flow;
        if (f) ids.add(f.from).add(f.to);
      } else this.groups.get(c.target)?.members.forEach((m) => sc.nodeStates[m] !== 'absent' && ids.add(m));
    }
    return ids;
  }

  private assemblyFrame(sc: Scene, explode: number): { box: THREE.Box3; dir: THREE.Vector3; anchors: THREE.Vector3[] } {
    const box = new THREE.Box3();
    const anchors: THREE.Vector3[] = [];
    for (const v of this.nodes.values()) {
      if (!v.part || sc.nodeStates[v.node.id] === 'absent') continue;
      const b = this.partBox(v.node.id, explode, 0.15);
      box.union(b);
      anchors.push(new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2));
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(-2, -2, -2), new THREE.Vector3(2, 2, 2));
    const dirs: Record<string, THREE.Vector3> = {
      overview: new THREE.Vector3(0.28, 0.22, 1),
      front: new THREE.Vector3(0, 0.06, 1),
      back: new THREE.Vector3(-0.15, 0.12, -1),
      hero: new THREE.Vector3(0.62, 0.3, 1),
      isometric: new THREE.Vector3(1, 0.8, 1),
      cutaway: new THREE.Vector3(1.25, 0.5, 0.8),
      top: new THREE.Vector3(0, 1, 0.14),
      focus: new THREE.Vector3(0.35, 0.18, 1),
    };
    const dir = (dirs[sc.camera.preset] ?? dirs.overview).clone();
    if (sc.camera.preset === 'focus' && sc.camera.focusNodes.length) {
      const focus = new THREE.Box3();
      for (const id of this.viewIds(sc)) if (this.nodes.get(id)?.part) focus.union(this.partBox(id, explode, 0.4));
      if (!focus.isEmpty()) {
        focus.min.lerp(box.min, 0.35);
        focus.max.lerp(box.max, 0.35);
        return { box: focus, dir, anchors };
      }
    }
    return { box, dir, anchors };
  }

  private authoredView(): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const sc = this.currentScene;
    const explode = this.settings.explode ? EXPLODE_FACTOR : 1;
    const { box, dir, anchors } = this.assembly ? this.assemblyFrame(sc, explode) : this.dioramaFrame(sc, explode);
    dir.normalize();
    const target = box.getCenter(new THREE.Vector3());
    const corners: THREE.Vector3[] = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
    // Binary search the smallest distance at which every corner fits inside the frame with a margin.
    const cam = this.camera.clone();
    // Node label anchors of every present node. They must stay clear of the stage chrome
    // (scene card at the top left, User View card and legend at the bottom left).
    const cw = Math.max(1, this.container.clientWidth);
    const ch = Math.max(1, this.container.clientHeight);
    const LABEL_H = 26;
    const keepOut = this.chromeRects()
      .filter((r) => r.w < cw * 0.8)
      .map((r) => ({ x0: ((r.x - 6) / cw) * 2 - 1, x1: ((r.x + r.w + 6) / cw) * 2 - 1, y0: 1 - ((r.y + r.h + 6 + LABEL_H) / ch) * 2, y1: 1 - ((r.y - 6) / ch) * 2 }));
    const fits = (d: number) => {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
      const inFrame = corners.every((c) => {
        const p = c.clone().project(cam);
        return p.z < 1 && Math.abs(p.x) < 0.9 && p.y < 0.72 && p.y > -0.86;
      });
      if (!inFrame) return false;
      return anchors.every((a) => {
        const p = a.clone().project(cam);
        return !keepOut.some((k) => p.x > k.x0 && p.x < k.x1 && p.y > k.y0 && p.y < k.y1);
      });
    };
    let lo = 1;
    let hi = 400;
    for (let i = 0; i < 32; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    return { pos: target.clone().addScaledVector(dir, hi), target };
  }

  private goToAuthoredView(instant: boolean) {
    const v = this.authoredView();
    if (instant || this.settings.reducedMotion) {
      this.tween = null;
      this.camera.position.copy(v.pos);
      this.controls.target.copy(v.target);
      this.controls.update();
      return;
    }
    this.tween = {
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toPos: v.pos,
      toTarget: v.target,
      start: performance.now(),
    };
  }

  /** Re-frame the authored view after stage chrome changes size, unless the user moved the camera. */
  refreshFraming() {
    if (!this.userMoved) this.goToAuthoredView(false);
  }

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    if (!this.userMoved && !this.tween) this.goToAuthoredView(true);
  }

  // ---------------- callouts ----------------

  private activeCue: string | null = null;

  /** Highlights the callouts linked to a narration cue (by `cue` or by target id). Null clears the highlight. */
  setActiveCue(name: string | null) {
    if (name === this.activeCue) return;
    this.activeCue = name;
    for (const c of this.calloutEls) {
      const on = !!name && (c.callout.cue === name || c.callout.target === name);
      c.box.classList.toggle('cue-active', on);
      c.line.classList.toggle('cue-active', on);
      c.dot.classList.toggle('cue-active', on);
    }
  }

  private buildCallouts() {
    for (const c of this.calloutEls) {
      c.box.remove();
      c.line.remove();
      c.dot.remove();
    }
    this.calloutEls = [];
    for (const callout of this.currentScene.callouts) {
      const box = document.createElement('div');
      box.className = `callout sev-${callout.severity}`;
      box.innerHTML = `<span class="callout-text">${escapeHtml(callout.text)}</span>`;
      box.dataset.target = callout.target;
      if (callout.cue) box.dataset.cue = callout.cue;
      if (this.activeCue && (callout.cue === this.activeCue || callout.target === this.activeCue)) box.classList.add('cue-active');
      this.labelLayer.append(box);
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('class', `leader sev-${callout.severity}`);
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('r', '3.5');
      dot.setAttribute('class', `leader-dot sev-${callout.severity}`);
      this.svg.append(line, dot);
      this.calloutEls.push({ callout, box, line, dot });
    }
  }

  private calloutAnchor(c: Callout): THREE.Vector3 | null {
    if (c.targetKind === 'node') return this.nodes.has(c.target) ? this.nodeTop(c.target) : null;
    if (c.targetKind === 'flow') {
      const f = this.flows.get(c.target);
      return f ? f.curve.getPointAt(0.5) : null;
    }
    const g = this.groups.get(c.target);
    if (!g?.box) return null;
    return new THREE.Vector3((g.box.min.x + g.box.max.x) / 2, g.box.max.y, g.box.max.z);
  }

  private toScreen(v: THREE.Vector3): { x: number; y: number; ok: boolean } {
    const p = v.clone().project(this.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, ok: p.z < 1 && p.z > -1 };
  }

  /** Rects of stage chrome (scene card, User View card, legend, captions) in stage pixels. */
  private chromeRects(): Rect[] {
    const out: Rect[] = [];
    const sr = this.container.getBoundingClientRect();
    this.container.querySelectorAll<HTMLElement>('[data-obstacle]').forEach((el) => {
      if (el.hidden || el.offsetParent === null || getComputedStyle(el).visibility === 'hidden') return;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      out.push({ x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height });
    });
    return out;
  }

  private nodeLabelRect(v: NodeView): Rect | null {
    const s = this.toScreen(this.nodeTop(v.node.id));
    if (v.cur.presence <= 0.5 || !s.ok) return null;
    if (v.part && this.partHidden(v.node.id)) return null;
    const w = v.label.offsetWidth || 80;
    const h = v.label.offsetHeight || 20;
    return { x: s.x - w / 2, y: s.y - 6 - h, w, h };
  }

  /**
   * Deterministic 2D collision resolution for every projected label.
   * Priority: callouts, then active/bottleneck/added node labels, then group labels,
   * then layer labels, then normal node labels, then muted/removed node labels, then envelope tags.
   * A label that collides with a higher-priority box stays hidden. Callouts move instead of hiding.
   */
  private updateOverlay() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const sc = this.currentScene;
    const chrome = this.chromeRects();
    const taken: Rect[] = [...chrome];
    const show = (el: HTMLElement, r: Rect | null, tf: string) => {
      if (!r || hits(r, taken) || r.x < 0 || r.y < 0 || r.x + r.w > w || r.y + r.h > h) {
        el.style.visibility = 'hidden';
        return false;
      }
      taken.push(r);
      el.style.visibility = 'visible';
      el.style.transform = tf;
      return true;
    };

    // Labels of callout targets and focus nodes are placed first so a callout never covers its own target.
    // Each tries a short list of offsets near its node. A label with no free offset stays hidden.
    const important = new Set(sc.camera.focusNodes);
    for (const c of sc.callouts) if (c.targetKind === 'node') important.add(c.target);
    const nodeTf = (r: Rect) => `translate(${Math.round(r.x + r.w / 2)}px, ${Math.round(r.y + r.h)}px) translate(-50%, -100%)`;
    for (const id of [...important].sort()) {
      const v = this.nodes.get(id);
      if (!v) continue;
      const r = this.nodeLabelRect(v);
      if (!r) {
        v.label.style.visibility = 'hidden';
        continue;
      }
      const offsets: Array<[number, number]> = [
        [0, 0],
        [0, -(r.h + 3)],
        [r.w / 2 + 4, -(r.h / 2 + 2)],
        [-(r.w / 2 + 4), -(r.h / 2 + 2)],
        [0, -2 * (r.h + 3)],
      ];
      let placed = false;
      for (const [dx, dy] of offsets) {
        const c = { x: r.x + dx, y: r.y + dy, w: r.w, h: r.h };
        if (c.x < 0 || c.y < 0 || c.x + c.w > w || c.y + c.h > h || hits(c, taken)) continue;
        taken.push(c);
        v.label.style.visibility = 'visible';
        v.label.style.transform = nodeTf(c);
        placed = true;
        break;
      }
      if (!placed) v.label.style.visibility = 'hidden';
    }

    // 1. Callouts.
    const items = this.calloutEls
      .map((c) => ({ c, a: this.calloutAnchor(c.callout) }))
      .map(({ c, a }) => ({ c, s: a ? this.toScreen(a) : null }))
      .sort((p, q) => (p.s?.y ?? 0) - (q.s?.y ?? 0) || (p.s?.x ?? 0) - (q.s?.x ?? 0));
    const margin = 8;
    for (const { c, s } of items) {
      if (!s || !s.ok) {
        c.box.style.visibility = 'hidden';
        c.line.style.visibility = 'hidden';
        c.dot.style.visibility = 'hidden';
        continue;
      }
      const bw = c.box.offsetWidth;
      const bh = c.box.offsetHeight;
      const preferRight = s.x < w * 0.62;
      const clampR = (x: number, y: number): Rect => ({
        x: Math.max(margin, Math.min(w - bw - margin, x)),
        y: Math.max(margin, Math.min(h - bh - margin, y)),
        w: bw,
        h: bh,
      });
      const candidates: Rect[] = [];
      for (const dist of [0, 40, 80, 130, 190]) {
        const rx = s.x + 34;
        const lx = s.x - 34 - bw;
        const up = s.y - 56 - bh / 2 - dist;
        const down = s.y + 40 + dist;
        const sides = preferRight ? [rx, lx] : [lx, rx];
        for (const x of sides) candidates.push(clampR(x, up));
        for (const x of sides) candidates.push(clampR(x, down));
        for (const x of sides) candidates.push(clampR(x + (x === rx ? dist : -dist), s.y - bh / 2));
      }
      const blockers = taken;
      let best = candidates[0];
      let bestCost = Infinity;
      for (const r of candidates) {
        const cost = overlapArea(r, blockers);
        if (cost === 0) {
          best = r;
          bestCost = 0;
          break;
        }
        if (cost < bestCost) {
          best = r;
          bestCost = cost;
        }
      }
      taken.push(best);
      const { x, y } = best;
      c.box.style.visibility = 'visible';
      c.box.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      const ex = Math.max(x, Math.min(x + bw, s.x));
      const ey = s.y < y ? y : s.y > y + bh ? y + bh : y + bh / 2;
      c.line.setAttribute('x1', String(s.x));
      c.line.setAttribute('y1', String(s.y));
      c.line.setAttribute('x2', String(ex));
      c.line.setAttribute('y2', String(ey));
      c.dot.setAttribute('cx', String(s.x));
      c.dot.setAttribute('cy', String(s.y));
      c.line.style.visibility = 'visible';
      c.dot.style.visibility = 'visible';
    }

    // 2 to 6. Node, group, and layer labels by priority.
    const rank = (v: NodeView) => {
      if (important.has(v.node.id)) return 0;
      if (v.state === 'active' || v.state === 'bottleneck' || v.state === 'added') return 1;
      if (v.state === 'normal') return 3;
      return 5;
    };
    const views = [...this.nodes.values()].sort((a, b) => rank(a) - rank(b) || a.node.id.localeCompare(b.node.id));
    const placeNodes = (lo: number, hi: number) => {
      for (const v of views) {
        const k = rank(v);
        if (k === 0 || k < lo || k > hi) continue;
        const r = this.nodeLabelRect(v);
        show(v.label, r, r ? nodeTf(r) : '');
      }
    };
    placeNodes(0, 1);

    for (const g of [...this.groups.values()].sort((a, b) => a.id.localeCompare(b.id))) {
      if (!g.box) {
        g.label.style.visibility = 'hidden';
        continue;
      }
      const s = this.toScreen(new THREE.Vector3(g.box.min.x, g.box.max.y, g.box.max.z));
      const gw = g.label.offsetWidth || 80;
      const gh = g.label.offsetHeight || 18;
      const r = s.ok ? { x: s.x, y: s.y - 2 - gh, w: gw, h: gh } : null;
      show(g.label, r, r ? `translate(${Math.round(s.x)}px, ${Math.round(s.y - 2)}px) translate(0, -100%)` : '');
    }

    for (const pl of this.plates) {
      const p = new THREE.Vector3(this.bounds.minX - PLATE_MARGIN + 0.2, pl.mesh.position.y + PLATE_T / 2, this.bounds.maxZ + PLATE_MARGIN);
      const s = this.toScreen(p);
      const lw = pl.label.offsetWidth || 80;
      const lh = pl.label.offsetHeight || 18;
      const r = s.ok ? { x: s.x, y: s.y + 2, w: lw, h: lh } : null;
      show(pl.label, r, `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(0, 2px)`);
    }

    placeNodes(2, 5);

    // 7. Envelope tags have the lowest priority.
    for (const t of this.pendingTags) {
      const s = this.toScreen(t.pos);
      const tw = t.el.offsetWidth || 80;
      const th = t.el.offsetHeight || 18;
      const r = s.ok ? { x: s.x - tw / 2, y: s.y - 2 - th, w: tw, h: th } : null;
      show(t.el, r, `translate(${Math.round(s.x)}px, ${Math.round(s.y - 2)}px) translate(-50%, -100%)`);
    }
  }

  // ---------------- couriers ----------------

  private createCourier(key: string, f: FlowView, withTag: boolean): CourierView {
    const p = this.palette;
    const fig = courierFigure(f.flow.label, { figure: p.figure, ink: p.ink, paper: this.settings.theme === 'dark' || this.settings.world === 'cyanotype-blueprint' ? '#E9E4D8' : '#FFFFFF' });
    this.scene.add(fig.root, fig.envelope);
    let tag: HTMLDivElement | null = null;
    if (withTag) {
      tag = this.makeLabel('lbl env', escapeHtml(f.flow.label));
      tag.dataset.flow = f.flow.id;
    }
    return { key, fig, tag, theme: this.settings.theme };
  }

  private disposeCourier(c: CourierView) {
    this.scene.remove(c.fig.root, c.fig.envelope);
    c.fig.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
    c.fig.envelope.traverse((o) => (o as THREE.Mesh).geometry?.dispose?.());
    c.fig.envTopMat.map?.dispose();
    c.fig.materials.forEach((m) => m.dispose());
    c.tag?.remove();
  }

  private updateCouriers() {
    this.pendingTags = [];
    const used = new Set<string>();
    if (this.settings.style === 'anthropomorphic' && !this.assembly) {
      let tags = 0;
      for (const f of this.flows.values()) {
        if (f.cur.presence < 0.5 || !['active', 'bottleneck', 'blocked'].includes(f.state)) continue;
        const count = f.state === 'bottleneck' ? 3 : f.state === 'blocked' ? 1 : 2;
        for (let k = 0; k < count; k++) {
          const key = `${f.flow.id}#${k}`;
          let c = this.couriers.get(key);
          if (!c) {
            c = this.createCourier(key, f, k === 0);
            this.couriers.set(key, c);
          }
          const carrying = this.poseCourier(c, f, k, count);
          used.add(key);
          if (c.tag) {
            if (carrying && tags < 6) {
              tags++;
              this.pendingTags.push({ el: c.tag, pos: c.fig.envelope.position.clone().add(new THREE.Vector3(0, 0.12, 0)) });
            } else c.tag.style.visibility = 'hidden';
          }
        }
      }
    }
    for (const [key, c] of this.couriers) {
      if (used.has(key)) continue;
      c.fig.root.visible = false;
      c.fig.envelope.visible = false;
      if (c.tag) c.tag.style.visibility = 'hidden';
    }
  }

  /** Poses one courier from simulation time. Returns true while the courier carries an envelope. */
  private poseCourier(c: CourierView, f: FlowView, k: number, count: number): boolean {
    const fig = c.fig;
    fig.root.visible = true;
    const curve = f.curve;
    const L = Math.max(0.5, f.length);
    const lane = 0.2;
    const lat = (t: number) => {
      const tan = curve.getTangentAt(t);
      const l = new THREE.Vector3().crossVectors(tan, UP);
      if (l.lengthSq() < 1e-6) l.set(1, 0, 0);
      return l.normalize();
    };
    const face = (pos: THREE.Vector3, dir: THREE.Vector3) => {
      fig.root.position.copy(pos);
      const d = new THREE.Vector3(dir.x, 0, dir.z);
      if (d.lengthSq() > 1e-6) fig.root.lookAt(pos.clone().add(d));
      fig.root.updateMatrixWorld(true);
    };
    const hand = () => fig.root.localToWorld(HAND_POS.clone());
    const setLimbs = (arm: number, swing: number) => {
      fig.armL.rotation.x = arm;
      fig.armR.rotation.x = arm;
      fig.legL.rotation.x = swing;
      fig.legR.rotation.x = -swing;
    };
    const srcTop = this.nodeTop(f.flow.from);
    const dstTop = this.nodeTop(f.flow.to);
    const arc = (a: THREE.Vector3, b: THREE.Vector3, u: number) => {
      const e = ease(Math.min(1, Math.max(0, u)));
      return a.clone().lerp(b, e).addScaledVector(UP, Math.sin(Math.PI * e) * 0.4);
    };
    const CARRY = -1.15;

    if (f.state === 'blocked' || this.settings.reducedMotion) {
      const t = f.state === 'blocked' ? 0.36 : (k + 1) / (count + 1);
      face(curve.getPointAt(t).addScaledVector(lat(t), lane), curve.getTangentAt(t));
      setLimbs(CARRY, 0);
      fig.envelope.visible = true;
      fig.envelope.position.copy(hand());
      fig.envelope.quaternion.copy(fig.root.quaternion);
      return true;
    }

    const speed = f.state === 'bottleneck' ? 0.32 : 0.85;
    const P = 0.9;
    const H = 0.9;
    const W = L / speed;
    const T = P + W + H + W;
    const local = (((this.sim.time + (k * T) / count) % T) + T) % T;

    if (local < P) {
      // Pick up: step from the return lane into the delivery lane while the envelope arcs from the source node into the hands.
      const u = local / P;
      face(curve.getPointAt(0).addScaledVector(lat(0), THREE.MathUtils.lerp(-lane, lane, u)), curve.getTangentAt(0));
      setLimbs(THREE.MathUtils.lerp(0, CARRY, ease(u)), Math.sin(u * Math.PI) * 0.25);
      fig.envelope.visible = true;
      fig.envelope.position.copy(arc(srcTop, hand(), u));
      fig.envelope.quaternion.copy(fig.root.quaternion);
      return true;
    }
    if (local < P + W) {
      const t = (local - P) / W;
      face(curve.getPointAt(t).addScaledVector(lat(t), lane), curve.getTangentAt(t));
      setLimbs(CARRY, Math.sin(((t * L) / 0.5) * Math.PI) * 0.45);
      fig.envelope.visible = true;
      fig.envelope.position.copy(hand());
      fig.envelope.quaternion.copy(fig.root.quaternion);
      return true;
    }
    if (local < P + W + H) {
      // Hand off: the envelope arcs from the hands into the destination node.
      const u = (local - P - W) / H;
      face(curve.getPointAt(1).addScaledVector(lat(1), THREE.MathUtils.lerp(lane, -lane, u)), curve.getTangentAt(1));
      setLimbs(u < 0.5 ? THREE.MathUtils.lerp(CARRY, -1.5, u * 2) : THREE.MathUtils.lerp(-1.5, 0, (u - 0.5) * 2), Math.sin(u * Math.PI) * 0.25);
      fig.envelope.visible = u < 0.97;
      fig.envelope.position.copy(arc(hand(), dstTop, u * 1.03));
      return u < 0.5;
    }
    // Return empty-handed along the opposite lane.
    const t = 1 - (local - P - W - H) / W;
    face(curve.getPointAt(t).addScaledVector(lat(t), -lane), curve.getTangentAt(t).negate());
    setLimbs(0, Math.sin((((1 - t) * L) / 0.5) * Math.PI) * 0.45);
    fig.envelope.visible = false;
    return false;
  }

  // ---------------- frame loop ----------------

  private loop(now: number) {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const step = this.sim.tick(dt);
    // Playback timing follows simulation time, so pause and speed also apply to auto-advance.
    this.onTick?.(step);
    const k = this.settings.reducedMotion ? 1 : 1 - Math.exp(-dt * 9);

    const explodeTarget = this.settings.explode ? EXPLODE_FACTOR : 1;
    if (Math.abs(this.explodeCur - explodeTarget) > 1e-4) {
      this.explodeCur += (explodeTarget - this.explodeCur) * (this.settings.reducedMotion ? 1 : 1 - Math.exp(-dt * 6));
      if (Math.abs(this.explodeCur - explodeTarget) < 1e-3) this.explodeCur = explodeTarget;
      this.layoutDirty = true;
    }

    for (const pl of this.plates) pl.mesh.position.y = this.plateY(pl.order);

    let liftChanged = false;
    for (const v of this.nodes.values()) {
      const c = v.cur;
      const t = v.tgt;
      c.presence += (t.presence - c.presence) * k;
      c.fillOpacity += (t.fillOpacity - c.fillOpacity) * k;
      c.edgeOpacity += (t.edgeOpacity - c.edgeOpacity) * k;
      const oldLift = c.lift;
      c.lift += (t.lift - c.lift) * k;
      if (Math.abs(oldLift - c.lift) > 1e-4) liftChanged = true;
      c.color.lerp(t.color, k);
      c.edgeColor.lerp(t.edgeColor, k);
      const visible = c.presence > 0.01;
      v.group.visible = visible;
      if (!visible) continue;
      const pres = c.presence;
      v.mat.color.copy(c.color);
      v.mat.opacity = c.fillOpacity * pres;
      v.mat.depthWrite = v.mat.opacity > 0.6;
      v.edgeMat.color.copy(c.edgeColor);
      v.dashMat.color.copy(c.edgeColor);
      v.edgeMat.opacity = c.edgeOpacity * pres;
      v.dashMat.opacity = c.edgeOpacity * pres;
      for (const e of v.solidEdges) e.visible = !t.dashed;
      for (const e of v.dashEdges) e.visible = t.dashed;
      v.ring.visible = t.ring;
      v.ringMat.color.set(this.palette.risk);
      v.ringMat.opacity = pres;
      if (t.ring) {
        const s = this.settings.reducedMotion ? 1 : 1 + 0.07 * Math.sin(this.sim.time * 3.2);
        v.ring.scale.set(s, s, s);
      }
      if (v.part) {
        const pp = this.partPos(v.node.id, this.explodeCur);
        v.group.position.set(pp.x, pp.y, pp.z + c.lift);
        const sc = 0.85 + 0.15 * pres;
        v.group.scale.set(sc, sc, sc);
        const u = (now - v.part.pressAt) / PRESS_MS;
        if (u >= 0 && u < 1 && !this.settings.reducedMotion) {
          const depth = v.node.part!.shape === 'cartridge' ? 0.12 : Math.min(0.06, v.node.part!.size[2] * 0.45);
          v.group.translateZ(-Math.sin(Math.PI * u) * depth);
        }
        for (const o of v.part.build.overlays) {
          const om = o.material as THREE.MeshBasicMaterial;
          om.opacity = o === v.part.build.screenFace ? pres : c.fillOpacity * pres;
        }
        continue;
      }
      const base = this.nodeBase(v.node.id);
      const scaleY = 0.6 + 0.4 * pres;
      v.group.position.set(base.x, base.y + (v.shape.height / 2) * scaleY + c.lift, base.z);
      v.group.scale.set(1, scaleY, 1);
      v.ring.position.y = -v.shape.height / 2 + 0.03;
    }

    if (this.layoutDirty || liftChanged) {
      this.rebuildFlows();
      this.layoutDirty = false;
    }

    for (const f of this.flows.values()) {
      f.cur.presence += (f.tgt.presence - f.cur.presence) * k;
      f.cur.opacity += (f.tgt.opacity - f.cur.opacity) * k;
      f.cur.color.lerp(f.tgt.color, k);
      const vis = f.cur.presence > 0.01;
      f.mesh.visible = vis;
      f.arrow.visible = vis;
      f.mat.color.copy(f.cur.color);
      f.mat.opacity = f.cur.opacity * f.cur.presence;
      f.block.visible = vis && f.state === 'blocked';

      const flowing = vis && f.cur.presence > 0.5 && (f.state === 'active' || f.state === 'bottleneck') && (this.settings.style === 'drafting' || this.assembly) && !this.settings.reducedMotion;
      if (!flowing) {
        f.particles.count = 0;
        continue;
      }
      const n = f.state === 'bottleneck' ? 8 : 6;
      const speed = f.state === 'bottleneck' ? 0.45 : 1.6;
      const m = new THREE.Matrix4();
      f.particles.count = n;
      for (let i = 0; i < n; i++) {
        let t: number;
        if (f.state === 'bottleneck') {
          // Particles crowd near the destination to show a queue forming.
          const u = (((this.sim.time * speed) / f.length + i / n) % 1 + 1) % 1;
          t = 1 - Math.pow(1 - u, 2.2) * 0.98;
        } else {
          t = ((((this.sim.time * speed) / f.length + i / n) % 1) + 1) % 1;
        }
        m.makeTranslation(f.curve.getPointAt(Math.min(0.995, t)));
        f.particles.setMatrixAt(i, m);
      }
      f.particles.instanceMatrix.needsUpdate = true;
    }

    // Groups: dashed perimeter around present members.
    for (const g of this.groups.values()) {
      const pts: THREE.Vector3[] = [];
      for (const id of g.members) {
        const v = this.nodes.get(id);
        if (!v || v.cur.presence < 0.5) continue;
        if (v.part) {
          const pb = this.partBox(id, this.explodeCur, 0.2);
          pts.push(pb.min, pb.max);
          continue;
        }
        const b = this.nodeBase(id);
        const r = v.shape.radius + 0.35;
        pts.push(new THREE.Vector3(b.x - r, b.y + 0.02, b.z - r), new THREE.Vector3(b.x + r, b.y + v.shape.height + 0.35, b.z + r));
      }
      if (!pts.length) {
        g.lines.visible = false;
        g.box = null;
        continue;
      }
      const box = new THREE.Box3().setFromPoints(pts);
      g.box = box;
      g.lines.visible = true;
      box.getCenter(g.lines.position);
      box.getSize(g.lines.scale);
      g.mat.opacity = this.settings.xray ? 0.95 : 0.8;
      g.mat.dashSize = 0.25 / Math.max(1, g.lines.scale.x / 4);
    }

    this.updateCouriers();
    this.liveScreen?.update(this.sim.time);

    if (this.tween) {
      const u = Math.min(1, (performance.now() - this.tween.start) / CAMERA_MS);
      const e = ease(u);
      this.camera.position.lerpVectors(this.tween.fromPos, this.tween.toPos, e);
      this.controls.target.lerpVectors(this.tween.fromTarget, this.tween.toTarget, e);
      if (u >= 1) this.tween = null;
    }
    this.controls.update();

    const span = Math.max(this.bounds.maxX - this.bounds.minX, this.bounds.maxZ - this.bounds.minZ) + 8;
    if (this.assembly) this.sun.position.set(this.controls.target.x + span * 0.5, this.controls.target.y + span * 0.9, this.controls.target.z + span * 1.1);
    else this.sun.position.set(this.controls.target.x + span * 0.4, span * 1.2, this.controls.target.z + span * 0.6);
    this.sun.target.position.copy(this.controls.target);
    const sc = this.sun.shadow.camera;
    sc.left = -span;
    sc.right = span;
    sc.top = span;
    sc.bottom = -span;
    sc.far = span * 4;
    sc.updateProjectionMatrix();

    this.renderer.render(this.scene, this.camera);
    this.updateOverlay();
    if (this.firstFrame) {
      this.firstFrame = false;
      this.onFirstFrame?.();
    }
  }
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export { FIGURE_HEIGHT };
