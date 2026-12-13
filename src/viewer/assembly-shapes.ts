import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PartShape, PartSpec } from '../core/types';
import type { Palette, ThemeName, WorldName } from './theme';

/** Colors that a part uses to draw its canvas textures. */
export interface PartLook {
  world: WorldName;
  theme: ThemeName;
  palette: Palette;
  fill: string;
  ink: string;
}

/**
 * One built part. Geometries in `parts` use the shared node material, so state
 * and X-Ray styling apply to them. Meshes in `overlays` carry their own canvas
 * textures and sit just in front of the +Z face.
 */
export interface PartBuild {
  parts: THREE.BufferGeometry[];
  overlays: THREE.Mesh[];
  /** Overlay that shows the live screen texture, when the part is a display. */
  screenFace: THREE.Mesh | null;
  /** Overlay that shows the cartridge sticker, when the part is a cartridge. */
  sticker: { draw(title: string, color: string, ink: string): void } | null;
  height: number;
  radius: number;
  retheme(look: PartLook): void;
  dispose(): void;
}

const EPS = 0.004;

type Radii = [tl: number, tr: number, br: number, bl: number];

/** Rounded rectangle centered on the origin, with one radius per corner. */
export function roundedRect(w: number, h: number, r: number | Radii): THREE.Shape {
  const [tl, tr, br, bl] = (typeof r === 'number' ? [r, r, r, r] : r).map((v) => Math.max(0, Math.min(v, w / 2, h / 2)));
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + bl, y);
  s.lineTo(x + w - br, y);
  s.quadraticCurveTo(x + w, y, x + w, y + br);
  s.lineTo(x + w, y + h - tr);
  s.quadraticCurveTo(x + w, y + h, x + w - tr, y + h);
  s.lineTo(x + tl, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - tl);
  s.lineTo(x, y + bl);
  s.quadraticCurveTo(x, y, x + bl, y);
  return s;
}

function rectPath(cx: number, cy: number, w: number, h: number, r = 0): THREE.Path {
  const s = roundedRect(w, h, r);
  const p = new THREE.Path();
  const pts = s.getPoints(4);
  pts.forEach((v, i) => (i === 0 ? p.moveTo(v.x + cx, v.y + cy) : p.lineTo(v.x + cx, v.y + cy)));
  return p;
}

/** Extrudes a shape along Z and centers it, so it spans z = -d/2 to d/2. */
function extrude(shape: THREE.Shape, d: number, bevel = 0): THREE.BufferGeometry {
  const bt = Math.min(bevel, d * 0.3);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, d - bt * 2),
    bevelEnabled: bt > 0,
    bevelThickness: bt,
    bevelSize: bt,
    bevelOffset: -bt,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.translate(0, 0, -d / 2 + bt);
  return g;
}

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function zCylinder(r: number, d: number, seg = 40): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, d, seg);
  g.rotateX(Math.PI / 2);
  return g;
}

/** A canvas-backed overlay plane on the +Z face. */
function overlay(w: number, h: number, d: number, px: number, transparent: boolean): { mesh: THREE.Mesh; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; cw: number; ch: number } {
  const cw = Math.max(16, Math.round(px));
  const ch = Math.max(16, Math.round((px * h) / w));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent, depthWrite: !transparent, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.z = d / 2 + EPS;
  mesh.renderOrder = 2;
  return { mesh, ctx, tex, cw, ch };
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Default fills per world. A part's authored fill applies only in the plan's own world, so other worlds reskin it. */
const WORLD_FILLS: Record<WorldName, Partial<Record<PartShape, string>> & { base: string; accent: string; dark: string }> = {
  'cyanotype-blueprint': {
    base: '#2E6DB8',
    accent: '#F07A2A',
    dark: '#123B6E',
    chassis: '#2E6DB8',
    bezel: '#103563',
    screen: '#0A1A33',
    dpad: '#0E2D55',
    pill: '#4F86C8',
    grille: '#1B4E8E',
    chip: '#0D1E38',
    ribbon: '#D98E2B',
    battery: '#A8C2E0',
    slot: '#0F2A4F',
    cartridge: '#DCE8F6',
    plate: '#2E6DB8',
    frame: '#1B4E8E',
  },
  'paper-drafting': {
    base: '#E9E3D5',
    accent: '#D9662B',
    dark: '#3E4048',
    chassis: '#E9E3D5',
    bezel: '#4A4C55',
    screen: '#1D1F24',
    dpad: '#2B2D33',
    pill: '#8D8A84',
    grille: '#CFC7B6',
    chip: '#24262B',
    ribbon: '#C98A2E',
    battery: '#BFC3C9',
    slot: '#3A3B40',
    cartridge: '#D8D2C4',
    plate: '#E9E3D5',
    frame: '#CFC7B6',
  },
  'studio-slate': {
    base: '#3B414B',
    accent: '#E8743B',
    dark: '#1D2128',
    chassis: '#3B414B',
    bezel: '#1C2027',
    screen: '#0C0E12',
    dpad: '#16191F',
    pill: '#5A616D',
    grille: '#2E333B',
    chip: '#111318',
    ribbon: '#C0883A',
    battery: '#6E7682',
    slot: '#1A1D23',
    cartridge: '#9AA3AF',
    plate: '#3B414B',
    frame: '#2E333B',
  },
};

/** Resolves the fill color of a part for a world. */
export function partFill(spec: PartSpec, world: WorldName, authoredWorld: WorldName): string {
  if (spec.fill && world === authoredWorld) return spec.fill;
  const w = WORLD_FILLS[world];
  if (spec.shape === 'button') return w.accent;
  return w[spec.shape] ?? w.base;
}

/** Resolves the ink (contour) color of a part for a world. */
export function partInk(spec: PartSpec, world: WorldName, authoredWorld: WorldName, palette: Palette): string {
  if (spec.ink && world === authoredWorld) return spec.ink;
  return world === 'cyanotype-blueprint' ? '#E6F1FF' : palette.ink;
}

// ---------------- canvas painters ----------------

function pcbColors(look: PartLook): { base: string; trace: string; pad: string; silk: string; finger: string } {
  switch (look.world) {
    case 'cyanotype-blueprint':
      return { base: '#0F3E75', trace: 'rgba(205,230,255,0.85)', pad: '#EAF4FF', silk: 'rgba(255,255,255,0.75)', finger: '#F2C46A' };
    case 'paper-drafting':
      return { base: '#2F5D3A', trace: 'rgba(222,178,96,0.9)', pad: '#E9C46A', silk: 'rgba(245,242,232,0.85)', finger: '#E3B454' };
    default:
      return { base: '#1C2A24', trace: 'rgba(201,154,75,0.9)', pad: '#D7AE5E', silk: 'rgba(230,232,236,0.7)', finger: '#D7AE5E' };
  }
}

function paintPcb(ctx: CanvasRenderingContext2D, cw: number, ch: number, look: PartLook, seed: number) {
  const col = pcbColors(look);
  const r = rng(seed);
  ctx.fillStyle = col.base;
  ctx.fillRect(0, 0, cw, ch);
  const u = cw / 64;
  // Copper buses: Manhattan routes with 45 degree corners.
  ctx.strokeStyle = col.trace;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 46; i++) {
    ctx.lineWidth = u * (r() < 0.25 ? 0.9 : 0.45);
    let x = Math.round((r() * cw) / (u * 2)) * u * 2;
    let y = Math.round((r() * ch) / (u * 2)) * u * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 4; s++) {
      const len = (4 + Math.floor(r() * 12)) * u;
      const dir = Math.floor(r() * 4);
      const diag = u * 2;
      if (dir === 0) x += len;
      else if (dir === 1) x -= len;
      else if (dir === 2) y += len;
      else y -= len;
      ctx.lineTo(x, y);
      x += r() < 0.5 ? diag : -diag;
      y += diag;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = col.pad;
    ctx.beginPath();
    ctx.arc(x, y, u * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.base;
    ctx.beginPath();
    ctx.arc(x, y, u * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  // Parallel data bus.
  ctx.lineWidth = u * 0.4;
  for (let k = 0; k < 8; k++) {
    const y = ch * 0.62 + k * u * 1.1;
    ctx.beginPath();
    ctx.moveTo(cw * 0.1, y);
    ctx.lineTo(cw * 0.55, y);
    ctx.lineTo(cw * 0.55 + u * 3, y - u * 3);
    ctx.lineTo(cw * 0.9, y - u * 3);
    ctx.stroke();
  }
  // Silkscreen component outlines.
  ctx.strokeStyle = col.silk;
  ctx.fillStyle = col.silk;
  ctx.lineWidth = u * 0.3;
  ctx.font = `${Math.round(u * 1.8)}px monospace`;
  ctx.textBaseline = 'top';
  const parts: [number, number, number, number, string][] = [
    [0.32, 0.3, 0.36, 0.24, 'U1'],
    [0.1, 0.12, 0.16, 0.1, 'U2'],
    [0.74, 0.12, 0.16, 0.12, 'U3'],
    [0.12, 0.44, 0.08, 0.05, 'C3'],
    [0.78, 0.44, 0.08, 0.05, 'C7'],
    [0.7, 0.72, 0.14, 0.08, 'J2'],
  ];
  for (const [x, y, w, h, label] of parts) {
    ctx.strokeRect(x * cw, y * ch, w * cw, h * ch);
    ctx.fillText(label, x * cw + u * 0.6, y * ch + u * 0.5);
  }
  // Test pads and mounting holes.
  ctx.fillStyle = col.pad;
  for (let i = 0; i < 14; i++) {
    ctx.beginPath();
    ctx.arc(r() * cw, r() * ch, u * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [x, y] of [
    [0.06, 0.04],
    [0.94, 0.04],
    [0.06, 0.96],
    [0.94, 0.96],
  ]) {
    ctx.beginPath();
    ctx.arc(x * cw, y * ch, u * 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.base;
    ctx.beginPath();
    ctx.arc(x * cw, y * ch, u * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = col.pad;
  }
  // Gold contact fingers along the bottom edge.
  ctx.fillStyle = col.finger;
  const n = 24;
  for (let i = 0; i < n; i++) ctx.fillRect(cw * 0.2 + (i * cw * 0.6) / n, ch - u * 4, (cw * 0.6) / n - u * 0.5, u * 3.4);
}

function paintBezel(ctx: CanvasRenderingContext2D, cw: number, ch: number, look: PartLook, hole: { x: number; y: number; w: number; h: number }) {
  ctx.clearRect(0, 0, cw, ch);
  const ink = look.world === 'cyanotype-blueprint' ? 'rgba(230,241,255,0.85)' : look.world === 'paper-drafting' ? 'rgba(240,236,226,0.85)' : 'rgba(220,224,230,0.8)';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = Math.max(1, cw / 260);
  const t = cw * 0.035;
  const hx = hole.x * cw;
  const hy = hole.y * ch;
  const hw = hole.w * cw;
  const hh = hole.h * ch;
  // Registration ticks at the window corners.
  for (const [x, y, sx, sy] of [
    [hx, hy, -1, -1],
    [hx + hw, hy, 1, -1],
    [hx, hy + hh, -1, 1],
    [hx + hw, hy + hh, 1, 1],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x + sx * t * 0.3, y + sy * t * 1.3);
    ctx.lineTo(x + sx * t * 0.3, y + sy * t * 0.3);
    ctx.lineTo(x + sx * t * 1.3, y + sy * t * 0.3);
    ctx.stroke();
  }
  // Power LED and micro markings.
  ctx.fillStyle = '#FF5A4A';
  ctx.beginPath();
  ctx.arc(hx - t * 1.6, hy + hh * 0.35, t * 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.font = `${Math.round(cw * 0.03)}px monospace`;
  ctx.textAlign = 'center';
  ctx.fillText('POWER', hx - t * 1.6, hy + hh * 0.35 + t * 1.4);
  ctx.font = `bold ${Math.round(cw * 0.06)}px sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText('POCKET', cw / 2, hy + hh + (ch - hy - hh) / 2);
  ctx.textAlign = 'left';
}

function paintDpad(ctx: CanvasRenderingContext2D, cw: number, ch: number, look: PartLook) {
  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = look.world === 'cyanotype-blueprint' ? 'rgba(230,241,255,0.6)' : 'rgba(255,255,255,0.35)';
  const c = cw / 2;
  const a = cw * 0.06;
  const tri = (x: number, y: number, dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(x + dx * a, y + dy * a);
    ctx.lineTo(x - dy * a - dx * a * 0.2, y - dx * a - dy * a * 0.2);
    ctx.lineTo(x + dy * a - dx * a * 0.2, y + dx * a - dy * a * 0.2);
    ctx.closePath();
    ctx.fill();
  };
  tri(c, ch * 0.14, 0, -1);
  tri(c, ch * 0.86, 0, 1);
  tri(cw * 0.14, c, -1, 0);
  tri(cw * 0.86, c, 1, 0);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.arc(c, ch / 2, cw * 0.08, 0, Math.PI * 2);
  ctx.fill();
}

function paintChip(ctx: CanvasRenderingContext2D, cw: number, ch: number, look: PartLook, label: string) {
  ctx.clearRect(0, 0, cw, ch);
  const ink = look.world === 'paper-drafting' ? 'rgba(235,230,218,0.85)' : 'rgba(220,232,246,0.85)';
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.arc(cw * 0.14, ch * 0.16, cw * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `bold ${Math.round(cw * 0.13)}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cw / 2, ch / 2);
  ctx.font = `${Math.round(cw * 0.07)}px monospace`;
  ctx.fillText('ARCADE CORE', cw / 2, ch * 0.7);
  ctx.textAlign = 'left';
}

function paintRibbon(ctx: CanvasRenderingContext2D, cw: number, ch: number) {
  ctx.clearRect(0, 0, cw, ch);
  ctx.strokeStyle = 'rgba(255,236,190,0.85)';
  ctx.lineWidth = Math.max(1, cw / 60);
  const n = 12;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) * cw) / n;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, ch);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(40,40,40,0.35)';
  ctx.fillRect(0, 0, cw, ch * 0.06);
  ctx.fillRect(0, ch * 0.94, cw, ch * 0.06);
}

function paintBattery(ctx: CanvasRenderingContext2D, cw: number, ch: number, look: PartLook) {
  ctx.clearRect(0, 0, cw, ch);
  const ink = look.world === 'cyanotype-blueprint' ? '#0E2D55' : look.world === 'paper-drafting' ? '#2B2D33' : '#E6E8EC';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.lineWidth = Math.max(1, cw / 200);
  ctx.setLineDash([cw / 60, cw / 90]);
  ctx.strokeRect(cw * 0.04, ch * 0.08, cw * 0.92, ch * 0.84);
  ctx.setLineDash([]);
  ctx.font = `bold ${Math.round(ch * 0.18)}px monospace`;
  ctx.textBaseline = 'middle';
  ctx.fillText('+', cw * 0.08, ch * 0.5);
  ctx.textAlign = 'right';
  ctx.fillText('-', cw * 0.92, ch * 0.5);
  ctx.textAlign = 'center';
  ctx.font = `${Math.round(ch * 0.13)}px monospace`;
  ctx.fillText('Li-Po 3.7V', cw / 2, ch * 0.42);
  ctx.fillText('1100 mAh', cw / 2, ch * 0.62);
  ctx.textAlign = 'left';
}

function paintSlot(ctx: CanvasRenderingContext2D, cw: number, ch: number) {
  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(cw * 0.05, ch * 0.3, cw * 0.9, ch * 0.4);
  ctx.fillStyle = '#E3B454';
  const n = 32;
  for (let i = 0; i < n; i++) ctx.fillRect(cw * 0.07 + (i * cw * 0.86) / n, ch * 0.36, (cw * 0.86) / n - 2, ch * 0.28);
}

function paintSticker(ctx: CanvasRenderingContext2D, cw: number, ch: number, title: string, color: string, ink: string) {
  ctx.clearRect(0, 0, cw, ch);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, cw, ch);
  ctx.fillStyle = ink;
  ctx.fillRect(0, ch * 0.78, cw, ch * 0.22);
  ctx.strokeStyle = ink;
  ctx.lineWidth = Math.max(2, cw / 90);
  ctx.strokeRect(cw * 0.06, ch * 0.08, cw * 0.88, ch * 0.62);
  ctx.font = `bold ${Math.round(cw * 0.1)}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const words = title.split(' ');
  words.forEach((wd, i) => ctx.fillText(wd, cw / 2, ch * (0.39 + (i - (words.length - 1) / 2) * 0.16)));
  ctx.fillStyle = color;
  ctx.font = `${Math.round(cw * 0.065)}px monospace`;
  ctx.fillText('POCKET CARTRIDGE', cw / 2, ch * 0.89);
  ctx.textAlign = 'left';
}

// ---------------- builders ----------------

/** Builds procedural geometry and textures for one assembly part. */
export function buildPart(id: string, spec: PartSpec, look: PartLook): PartBuild {
  const [w, h, d] = spec.size;
  const parts: THREE.BufferGeometry[] = [];
  const overlays: THREE.Mesh[] = [];
  const textures: THREE.Texture[] = [];
  const painters: ((l: PartLook) => void)[] = [];
  let screenFace: THREE.Mesh | null = null;
  let sticker: PartBuild['sticker'] = null;
  const m = Math.min(w, h);

  const addOverlay = (ow: number, oh: number, px: number, transparent: boolean, paint: (ctx: CanvasRenderingContext2D, cw: number, ch: number, l: PartLook) => void, x = 0, y = 0, z = d) => {
    const o = overlay(ow, oh, z, px, transparent);
    o.mesh.position.x = x;
    o.mesh.position.y = y;
    overlays.push(o.mesh);
    textures.push(o.tex);
    const run = (l: PartLook) => {
      paint(o.ctx, o.cw, o.ch, l);
      o.tex.needsUpdate = true;
    };
    painters.push(run);
    return o;
  };

  switch (spec.shape) {
    case 'chassis': {
      const r = m * 0.09;
      parts.push(extrude(roundedRect(w, h, [r, r, r * 3.2, r]), d, Math.min(0.06, d * 0.25)));
      // Raised lip on the front face.
      const lip = roundedRect(w - 0.12, h - 0.12, [r * 0.8, r * 0.8, r * 3, r * 0.8]);
      lip.holes.push(rectPath(0, 0, w - 0.24, h - 0.24, r * 0.6));
      const lg = extrude(lip, 0.04);
      lg.translate(0, 0, d / 2 + 0.02);
      parts.push(lg);
      break;
    }
    case 'bezel':
    case 'frame': {
      const r = m * 0.06;
      const outer = roundedRect(w, h, spec.shape === 'bezel' ? [r, r, r * 4, r] : r);
      const hole = spec.shape === 'bezel' ? { x: 0.14, y: 0.1, w: 0.72, h: 0.66 } : { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
      const hw = hole.w * w;
      const hh = hole.h * h;
      const hcx = -w / 2 + hole.x * w + hw / 2;
      const hcy = h / 2 - hole.y * h - hh / 2;
      outer.holes.push(rectPath(hcx, hcy, hw, hh, m * 0.02));
      parts.push(extrude(outer, d, Math.min(0.03, d * 0.25)));
      if (spec.shape === 'bezel') addOverlay(w, h, 512, true, (c, cw, ch, l) => paintBezel(c, cw, ch, l, hole));
      break;
    }
    case 'screen': {
      parts.push(box(w, h, d));
      const o = overlay(w * 0.97, h * 0.97, d, 8, false);
      (o.mesh.material as THREE.MeshBasicMaterial).map = null;
      (o.mesh.material as THREE.MeshBasicMaterial).color.set('#0A1A33');
      o.tex.dispose();
      o.mesh.name = 'live-screen';
      overlays.push(o.mesh);
      screenFace = o.mesh;
      break;
    }
    case 'dpad': {
      const a = w / 2;
      const t = w / 6;
      const s = new THREE.Shape();
      s.moveTo(-t, a);
      s.lineTo(t, a);
      s.lineTo(t, t);
      s.lineTo(a, t);
      s.lineTo(a, -t);
      s.lineTo(t, -t);
      s.lineTo(t, -a);
      s.lineTo(-t, -a);
      s.lineTo(-t, -t);
      s.lineTo(-a, -t);
      s.lineTo(-a, t);
      s.lineTo(-t, t);
      s.closePath();
      const g = extrude(s, d, Math.min(0.025, d * 0.25));
      g.scale(1, h / w, 1);
      parts.push(g);
      addOverlay(w, h, 256, true, paintDpad);
      break;
    }
    case 'button': {
      const r = m / 2;
      parts.push(zCylinder(r, d * 0.7, 40));
      const cap = new THREE.SphereGeometry(r * 0.96, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.32);
      cap.rotateX(Math.PI / 2);
      cap.translate(0, 0, d * 0.35 - r * 0.96 * Math.cos(Math.PI * 0.32));
      parts.push(cap);
      break;
    }
    case 'pill':
      parts.push(extrude(roundedRect(w, h, h / 2), d, Math.min(0.02, d * 0.25)));
      break;
    case 'grille': {
      const n = 6;
      const sw = w / (n * 1.9);
      for (let i = 0; i < n; i++) {
        const g = extrude(roundedRect(sw, h, sw / 2), d);
        g.rotateZ(-0.45);
        g.translate(-w / 2 + sw + (i * (w - sw * 2)) / (n - 1), 0, 0);
        parts.push(g);
      }
      break;
    }
    case 'pcb': {
      parts.push(box(w, h, d));
      const seed = hash(id);
      addOverlay(w, h, 1024, false, (c, cw, ch, l) => paintPcb(c, cw, ch, l, seed));
      break;
    }
    case 'chip': {
      const body = box(w, h, d);
      const pins: THREE.BufferGeometry[] = [body];
      const n = 8;
      const pl = Math.min(w, h) * 0.1;
      for (let i = 0; i < n; i++) {
        const fx = -w / 2 + ((i + 0.5) * w) / n;
        const fy = -h / 2 + ((i + 0.5) * h) / n;
        pins.push(box(w / (n * 2.2), pl, d * 0.25, fx, h / 2 + pl / 2, -d * 0.3));
        pins.push(box(w / (n * 2.2), pl, d * 0.25, fx, -h / 2 - pl / 2, -d * 0.3));
        pins.push(box(pl, h / (n * 2.2), d * 0.25, w / 2 + pl / 2, fy, -d * 0.3));
        pins.push(box(pl, h / (n * 2.2), d * 0.25, -w / 2 - pl / 2, fy, -d * 0.3));
      }
      parts.push(mergeGeometries(pins.map((g) => g.toNonIndexed()))!);
      pins.forEach((g) => g.dispose());
      addOverlay(w, h, 256, true, (c, cw, ch, l) => paintChip(c, cw, ch, l, 'SoC'));
      break;
    }
    case 'ribbon':
      parts.push(box(w, h, d));
      addOverlay(w, h, 128, true, (c, cw, ch) => paintRibbon(c, cw, ch));
      break;
    case 'battery':
      parts.push(extrude(roundedRect(w, h, m * 0.08), d, Math.min(0.03, d * 0.25)));
      addOverlay(w * 0.94, h * 0.9, 512, true, paintBattery);
      break;
    case 'slot':
      parts.push(box(w, h, d));
      addOverlay(w, h, 512, true, (c, cw, ch) => paintSlot(c, cw, ch));
      break;
    case 'cartridge': {
      const notch = m * 0.16;
      const s = new THREE.Shape();
      s.moveTo(-w / 2, -h / 2);
      s.lineTo(w / 2, -h / 2);
      s.lineTo(w / 2, h / 2 - notch);
      s.lineTo(w / 2 - notch, h / 2);
      s.lineTo(-w / 2, h / 2);
      s.closePath();
      parts.push(extrude(s, d, Math.min(0.02, d * 0.2)));
      // Molded grip ribs near the top edge.
      for (let i = 0; i < 5; i++) parts.push(box(w * 0.6, h * 0.012, d * 0.12, -notch * 0.3, h / 2 - h * 0.05 - i * h * 0.03, d / 2 + d * 0.06));
      let st = { title: 'SPACE ARCADE', color: '#F2A03D', ink: '#1B1A2E' };
      const o = addOverlay(w * 0.78, h * 0.52, 384, false, (c, cw, ch) => paintSticker(c, cw, ch, st.title, st.color, st.ink), 0, -h * 0.1);
      sticker = {
        draw(title, color, ink) {
          st = { title, color, ink };
          paintSticker(o.ctx, o.cw, o.ch, title, color, ink);
          o.tex.needsUpdate = true;
        },
      };
      break;
    }
    case 'cylinder':
      parts.push(zCylinder(m / 2, d));
      break;
    case 'plate':
    case 'box':
    default:
      parts.push(box(w, h, d));
  }

  const build: PartBuild = {
    parts,
    overlays,
    screenFace,
    sticker,
    height: h,
    radius: Math.max(w, h) / 2,
    retheme(l) {
      for (const p of painters) p(l);
    },
    dispose() {
      for (const g of parts) g.dispose();
      for (const o of overlays) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
      for (const t of textures) t.dispose();
    },
  };
  build.retheme(look);
  return build;
}
