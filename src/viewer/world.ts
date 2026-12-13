import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Callout, ClaimStatus, FlowState, NodeState, Scene, Storyboard, SystemNode, Flow, VisualStyle } from '../core/types';
import { PALETTES, type Palette, type ThemeName } from './theme';
import { SimulationController } from './sim';
import { contactShadowTexture, courierFigure, FIGURE_HEIGHT, HAND_POS, nodeShape, stripeTexture, type CourierFigure, type ShapeSpec } from './shapes';
import { escapeHtml } from './md';

export const LAYER_GAP = 2.6;
export const EXPLODE_FACTOR = 2.1;
const PLATE_T = 0.08;
const PLATE_MARGIN = 1.6;
const FLOW_RADIUS = 0.04;
const CAMERA_MS = 600;

export interface WorldSettings {
  theme: ThemeName;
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
  camera: [number, number, number];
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

  constructor(
    private container: HTMLElement,
    private overlay: HTMLElement,
    private sb: Storyboard,
    settings: WorldSettings,
  ) {
    this.settings = { ...settings };
    this.palette = PALETTES[settings.theme];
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
    this.controls.maxPolarAngle = Math.PI * 0.49;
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

    // Nodes.
    for (const n of nodes) {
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
    this.buildCallouts();
    this.userMoved = false;
    this.goToAuthoredView(instant);
  }

  setTheme(theme: ThemeName) {
    this.settings.theme = theme;
    this.palette = PALETTES[theme];
    this.applyTheme();
    this.applyTargets();
    this.snapVisuals();
    for (const c of this.couriers.values()) this.disposeCourier(c);
    this.couriers.clear();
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
  }

  resetCamera() {
    this.userMoved = false;
    this.goToAuthoredView(false);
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
      camera: this.camera.position.toArray() as [number, number, number],
    };
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.controls.dispose();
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
    this.scene.background = new THREE.Color(p.canvas);
    if (this.slabMats) {
      this.slabMats.top.color.set(p.slab);
      this.slabMats.side.color.set(p.slabSide);
      this.slabMats.edge.color.set(p.ink);
    }
    if (this.shadowPlane) {
      const m = this.shadowPlane.material as THREE.MeshBasicMaterial;
      m.map?.dispose();
      m.map = contactShadowTexture(p.shadow);
      m.needsUpdate = true;
    }
    this.ambient.color.set(this.settings.theme === 'dark' ? 0xc8d2e0 : 0xffffff);
    this.ambient.groundColor.set(this.settings.theme === 'dark' ? 0x20242c : 0x8a8270);
    this.ambient.intensity = this.settings.theme === 'dark' ? 1.25 : 1.55;
    this.sun.intensity = this.settings.theme === 'dark' ? 1.5 : 1.9;
    for (const pl of this.plates) {
      pl.mat.color.set(p.plate);
      pl.edgeMat.color.set(p.ink2);
    }
    for (const g of this.groups.values()) g.mat.color.set(p.ink2);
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
      t.color.set(p.fill);
      t.edgeColor.set(p.ink);
      t.fillOpacity = 1;
      t.edgeOpacity = 1;
      t.lift = 0;
      t.dashed = planned;
      t.ring = false;
      switch (s) {
        case 'active':
          t.color.set(p.fillActive).lerp(new THREE.Color(accent), 0.12);
          t.edgeColor.set(accent);
          t.lift = 0.12;
          break;
        case 'bottleneck':
          t.color.set(p.fill).lerp(new THREE.Color(p.risk), 0.38);
          t.edgeColor.set(p.risk);
          t.ring = true;
          break;
        case 'added':
          t.color.set(p.fill).lerp(new THREE.Color(accent), 0.3);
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
      t.presence = s === 'hidden' ? 0 : 1;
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
      pl.mat.opacity = xray ? 0.12 : this.settings.theme === 'dark' ? 0.6 : 0.55;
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

  nodeBase(id: string): THREE.Vector3 {
    const v = this.nodes.get(id)!;
    return new THREE.Vector3(v.node.position[0], this.plateY(this.layerOrder(v.node.layer)) + PLATE_T / 2, v.node.position[1]);
  }

  nodeTop(id: string): THREE.Vector3 {
    const v = this.nodes.get(id)!;
    return this.nodeBase(id).add(new THREE.Vector3(0, v.shape.height + v.cur.lift, 0));
  }

  private nodeCenter(id: string): THREE.Vector3 {
    const v = this.nodes.get(id)!;
    return this.nodeBase(id).add(new THREE.Vector3(0, v.shape.height / 2 + v.cur.lift, 0));
  }

  private flowCurve(f: Flow): THREE.Curve<THREE.Vector3> {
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
  }

  // ---------------- camera ----------------

  private authoredView(): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const sc = this.currentScene;
    const explode = this.settings.explode ? EXPLODE_FACTOR : 1;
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
    if (sc.camera.preset === 'focus' && sc.camera.focusNodes.length) {
      const pts: THREE.Vector3[] = [];
      const ids = new Set(sc.camera.focusNodes);
      for (const c of sc.callouts) {
        if (c.targetKind === 'node') ids.add(c.target);
        else if (c.targetKind === 'flow') {
          const f = this.flows.get(c.target)?.flow;
          if (f) ids.add(f.from).add(f.to);
        } else this.groups.get(c.target)?.members.forEach((m) => sc.nodeStates[m] !== 'absent' && ids.add(m));
      }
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
    dir.normalize();
    const target = box.getCenter(new THREE.Vector3());
    const corners: THREE.Vector3[] = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
    // Binary search the smallest distance at which every corner fits inside the frame with a margin.
    const cam = this.camera.clone();
    const fits = (d: number) => {
      cam.position.copy(target).addScaledVector(dir, d);
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
      return corners.every((c) => {
        const p = c.clone().project(cam);
        return p.z < 1 && Math.abs(p.x) < 0.9 && p.y < 0.72 && p.y > -0.86;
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

  private placeLabel(el: HTMLElement, v: THREE.Vector3, show: boolean, dy = 0) {
    if (!show) {
      el.style.visibility = 'hidden';
      return;
    }
    const s = this.toScreen(v);
    if (!s.ok) {
      el.style.visibility = 'hidden';
      return;
    }
    el.style.visibility = 'visible';
    el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y + dy)}px) translate(-50%, -100%)`;
  }

  // Node labels: place high-priority labels first and hide lower-priority labels that overlap them.
  private placeNodeLabels() {
    const sc = this.currentScene;
    const important = new Set(sc.camera.focusNodes);
    for (const c of sc.callouts) if (c.targetKind === 'node') important.add(c.target);
    const rank = (v: NodeView) => {
      if (important.has(v.node.id)) return 0;
      if (v.state === 'active' || v.state === 'bottleneck' || v.state === 'added' || v.state === 'removed') return 1;
      if (v.state === 'normal') return 2;
      return 3;
    };
    const views = [...this.nodes.values()].sort((a, b) => rank(a) - rank(b));
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    for (const v of views) {
      const s = this.toScreen(this.nodeTop(v.node.id));
      if (v.cur.presence <= 0.5 || !s.ok) {
        v.label.style.visibility = 'hidden';
        continue;
      }
      const w = v.label.offsetWidth || 80;
      const h = v.label.offsetHeight || 20;
      const r = { x: s.x - w / 2, y: s.y - 6 - h, w, h };
      const hit = taken.some((t) => r.x < t.x + t.w + 2 && r.x + r.w + 2 > t.x && r.y < t.y + t.h + 1 && r.y + r.h + 1 > t.y);
      if (hit && rank(v) > 0) {
        v.label.style.visibility = 'hidden';
        continue;
      }
      taken.push(r);
      v.label.style.visibility = 'visible';
      v.label.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y - 6)}px) translate(-50%, -100%)`;
    }
    // Envelope tags have the lowest priority. A tag that overlaps any visible label stays hidden.
    for (const t of this.pendingTags) {
      const s = this.toScreen(t.pos);
      const w = t.el.offsetWidth || 80;
      const h = t.el.offsetHeight || 18;
      const r = { x: s.x - w / 2, y: s.y - 2 - h, w, h };
      if (!s.ok || taken.some((q) => r.x < q.x + q.w + 2 && r.x + r.w + 2 > q.x && r.y < q.y + q.h + 1 && r.y + r.h + 1 > q.y)) {
        t.el.style.visibility = 'hidden';
        continue;
      }
      taken.push(r);
      t.el.style.visibility = 'visible';
      t.el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y - 2)}px) translate(-50%, -100%)`;
    }
  }

  private updateOverlay() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.placeNodeLabels();
    for (const pl of this.plates) {
      const p = new THREE.Vector3(
        this.bounds.minX - PLATE_MARGIN + 0.2,
        pl.mesh.position.y + PLATE_T / 2,
        this.bounds.maxZ + PLATE_MARGIN,
      );
      const s = this.toScreen(p);
      pl.label.style.visibility = s.ok ? 'visible' : 'hidden';
      pl.label.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px) translate(0, 2px)`;
    }
    for (const g of this.groups.values()) {
      if (!g.box) {
        g.label.style.visibility = 'hidden';
        continue;
      }
      this.placeLabel(g.label, new THREE.Vector3(g.box.min.x, g.box.max.y, g.box.max.z), true, -2);
      g.label.style.transform += ' translate(50%, 0)';
    }

    // Callouts: offset up and right of the anchor, clamped into the stage, stacked to avoid overlap.
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const stageRect = this.container.getBoundingClientRect();
    for (const v of this.nodes.values()) {
      if (v.label.style.visibility !== 'visible') continue;
      const r = v.label.getBoundingClientRect();
      placed.push({ x: r.left - stageRect.left, y: r.top - stageRect.top, w: r.width, h: r.height });
    }
    const items = this.calloutEls
      .map((c) => ({ c, a: this.calloutAnchor(c.callout) }))
      .map(({ c, a }) => ({ c, s: a ? this.toScreen(a) : null }))
      .sort((p, q) => (p.s?.y ?? 0) - (q.s?.y ?? 0));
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
      const right = s.x < w * 0.62;
      let x = right ? s.x + 34 : s.x - 34 - bw;
      let y = s.y - 56 - bh / 2;
      x = Math.max(margin, Math.min(w - bw - margin, x));
      y = Math.max(margin, Math.min(h - bh - margin, y));
      for (let guard = 0; guard < 12; guard++) {
        const hit = placed.find((r) => x < r.x + r.w + 6 && x + bw + 6 > r.x && y < r.y + r.h + 6 && y + bh + 6 > r.y);
        if (!hit) break;
        y = hit.y + hit.h + 8;
        if (y + bh > h - margin) {
          y = Math.max(margin, hit.y - bh - 8);
          x = Math.max(margin, Math.min(w - bw - margin, x + (right ? 24 : -24)));
        }
      }
      placed.push({ x, y, w: bw, h: bh });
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
  }

  // ---------------- couriers ----------------

  private createCourier(key: string, f: FlowView, withTag: boolean): CourierView {
    const p = this.palette;
    const fig = courierFigure(f.flow.label, { figure: p.figure, ink: p.ink, paper: this.settings.theme === 'dark' ? '#E9E4D8' : '#FFFFFF' });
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
    if (this.settings.style === 'anthropomorphic') {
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

      const flowing = vis && f.cur.presence > 0.5 && (f.state === 'active' || f.state === 'bottleneck') && this.settings.style === 'drafting' && !this.settings.reducedMotion;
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

    if (this.tween) {
      const u = Math.min(1, (performance.now() - this.tween.start) / CAMERA_MS);
      const e = ease(u);
      this.camera.position.lerpVectors(this.tween.fromPos, this.tween.toPos, e);
      this.controls.target.lerpVectors(this.tween.fromTarget, this.tween.toTarget, e);
      if (u >= 1) this.tween = null;
    }
    this.controls.update();

    const span = Math.max(this.bounds.maxX - this.bounds.minX, this.bounds.maxZ - this.bounds.minZ) + 8;
    this.sun.position.set(this.controls.target.x + span * 0.4, span * 1.2, this.controls.target.z + span * 0.6);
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
