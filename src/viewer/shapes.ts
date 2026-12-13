import * as THREE from 'three';
import type { NodeType } from '../core/types';

export interface ShapeSpec {
  parts: THREE.BufferGeometry[];
  height: number;
  radius: number;
}

function chamferedBox(w: number, d: number, h: number, c: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const x = w / 2;
  const z = d / 2;
  s.moveTo(-x + c, -z);
  s.lineTo(x - c, -z);
  s.lineTo(x, -z + c);
  s.lineTo(x, z - c);
  s.lineTo(x - c, z);
  s.lineTo(-x + c, z);
  s.lineTo(-x, z - c);
  s.lineTo(-x, -z + c);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -h / 2, 0);
  return g;
}

/** Typed node primitives. Every geometry is centered on y = 0. */
export function nodeShape(type: NodeType): ShapeSpec {
  switch (type) {
    case 'compute':
      return { parts: [new THREE.BoxGeometry(1.5, 1.0, 1.1)], height: 1.0, radius: 0.85 };
    case 'storage':
      return { parts: [new THREE.CylinderGeometry(0.62, 0.62, 1.1, 40)], height: 1.1, radius: 0.7 };
    case 'service':
      return { parts: [chamferedBox(1.6, 1.15, 0.9, 0.26)], height: 0.9, radius: 0.85 };
    case 'queue': {
      const parts = [-0.42, 0, 0.42].map((z) => {
        const g = new THREE.BoxGeometry(1.6, 0.55, 0.28);
        g.translate(0, 0, z);
        return g;
      });
      return { parts, height: 0.55, radius: 0.85 };
    }
    case 'actor':
    default:
      return { parts: [new THREE.CylinderGeometry(0.42, 0.42, 1.4, 6)], height: 1.4, radius: 0.55 };
  }
}

export interface CourierFigure {
  root: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  envelope: THREE.Group;
  envelopeLabel: string;
  materials: THREE.Material[];
  fillMat: THREE.MeshStandardMaterial;
  inkMat: THREE.LineBasicMaterial;
  envMat: THREE.MeshStandardMaterial;
  envTopMat: THREE.MeshStandardMaterial;
}

const FIG = { legH: 0.3, torsoH: 0.32, headR: 0.085, shoulderY: 0.58, hipY: 0.3 };
export const FIGURE_HEIGHT = 0.78;

function inked(geom: THREE.BufferGeometry, fill: THREE.Material, ink: THREE.LineBasicMaterial): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geom, fill);
  m.castShadow = true;
  g.add(m);
  g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geom, 25), ink));
  return g;
}

export function labelTexture(text: string, ink: string, paper: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.beginPath();
  ctx.moveTo(6, 6);
  ctx.lineTo(128, 60);
  ctx.lineTo(250, 6);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = '600 30px ui-monospace, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const t = text.length > 14 ? text.slice(0, 13) + '.' : text;
  ctx.fillText(t, 128, 94);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Faceless architectural scale figure: head, torso, two arms, two legs.
 * No face features. The figure moves only when the simulation clock moves it.
 */
export function courierFigure(label: string, colors: { figure: string; ink: string; paper: string }): CourierFigure {
  const fillMat = new THREE.MeshStandardMaterial({ color: colors.figure, roughness: 0.9, metalness: 0 });
  const inkMat = new THREE.LineBasicMaterial({ color: colors.ink });
  const envMat = new THREE.MeshStandardMaterial({ color: colors.paper, roughness: 0.8 });
  const envTopMat = new THREE.MeshStandardMaterial({ map: labelTexture(label, colors.ink, colors.paper), roughness: 0.8 });
  const root = new THREE.Group();

  const legGeom = new THREE.BoxGeometry(0.07, FIG.legH, 0.08);
  legGeom.translate(0, -FIG.legH / 2, 0);
  const legL = new THREE.Group();
  legL.position.set(-0.055, FIG.hipY, 0);
  legL.add(inked(legGeom, fillMat, inkMat));
  const legR = new THREE.Group();
  legR.position.set(0.055, FIG.hipY, 0);
  legR.add(inked(legGeom.clone(), fillMat, inkMat));

  const torsoGeom = new THREE.BoxGeometry(0.2, FIG.torsoH, 0.12);
  const torso = inked(torsoGeom, fillMat, inkMat);
  torso.position.y = FIG.hipY + FIG.torsoH / 2;

  const head = new THREE.Mesh(new THREE.SphereGeometry(FIG.headR, 20, 14), fillMat);
  head.castShadow = true;
  head.position.y = FIG.shoulderY + 0.03 + FIG.headR + 0.02;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 8), fillMat);
  neck.position.y = FIG.shoulderY + 0.03;

  const armGeom = new THREE.BoxGeometry(0.055, 0.27, 0.06);
  armGeom.translate(0, -0.135, 0);
  const armL = new THREE.Group();
  armL.position.set(-0.13, FIG.shoulderY - 0.02, 0);
  armL.add(inked(armGeom, fillMat, inkMat));
  const armR = new THREE.Group();
  armR.position.set(0.13, FIG.shoulderY - 0.02, 0);
  armR.add(inked(armGeom.clone(), fillMat, inkMat));

  const envGeom = new THREE.BoxGeometry(0.34, 0.035, 0.24);
  const envMesh = new THREE.Mesh(envGeom, [envMat, envMat, envTopMat, envMat, envMat, envMat]);
  envMesh.castShadow = true;
  const envelope = new THREE.Group();
  envelope.add(envMesh);
  envelope.add(new THREE.LineSegments(new THREE.EdgesGeometry(envGeom), inkMat));

  root.add(legL, legR, torso, neck, head, armL, armR);
  return {
    root,
    legL,
    legR,
    armL,
    armR,
    envelope,
    envelopeLabel: label,
    materials: [fillMat, inkMat, envMat, envTopMat],
    fillMat,
    inkMat,
    envMat,
    envTopMat,
  };
}

/** Local hand position (in figure space) where a carried envelope sits. */
export const HAND_POS = new THREE.Vector3(0, 0.5, 0.27);

export function stripeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 4;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 64, 4);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 38, 4);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function contactShadowTexture(color: string, alpha = 0.38, sharpness = 0): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const inner = 20 + sharpness * 60;
  const outer = 128 - sharpness * 28;
  const g = ctx.createRadialGradient(128, 128, inner, 128, 128, outer);
  const rgb = new THREE.Color(color);
  const css = (a: number) => `rgba(${Math.round(rgb.r * 255)},${Math.round(rgb.g * 255)},${Math.round(rgb.b * 255)},${a})`;
  g.addColorStop(0, css(alpha));
  g.addColorStop(0.6, css(alpha * (0.42 + sharpness * 0.3)));
  g.addColorStop(1, css(0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
