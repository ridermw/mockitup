import * as THREE from 'three';
import type { PartAction, ScreenPreset } from '../core/types';

export const SCREEN_W = 160;
export const SCREEN_H = 144;

/** Playable cartridges in shelf order. `cartridge-art` is a title card, not a cartridge. */
export const CARTRIDGES: ReadonlyArray<{ preset: Exclude<ScreenPreset, 'cartridge-art'>; title: string; color: string; ink: string }> = [
  { preset: 'space-arcade', title: 'SPACE ARCADE', color: '#F2A03D', ink: '#1B1A2E' },
  { preset: 'orbital-dash', title: 'ORBITAL DASH', color: '#7FC4F0', ink: '#0C2B4A' },
  { preset: 'signal-maze', title: 'SIGNAL MAZE', color: '#9BD37A', ink: '#183015' },
];

export interface LiveScreenSnapshot {
  preset: ScreenPreset;
  cartridge: number;
  score: number;
  ship: [number, number];
  ring: number;
  cell: [number, number];
  actions: number;
  lastAction: string | null;
  frame: number;
}

/** Seeded random numbers, so every run draws the same stars. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 11 x 7 ship sprite. 1 = hull, 2 = cockpit, 3 = flame.
const SHIP = ['00011000000', '00111100000', '31111111100', '33111221110', '31111111100', '00111100000', '00011000000'];

// 10 x 9 maze. # = wall, . = path, o = signal node.
const MAZE = ['##########', '#....#..o#', '#.##.#.#.#', '#.#....#.#', '#.#.##.#.#', '#...o#...#', '###.##.###', '#o......o#', '##########'];

const MAZE_NODES = MAZE.join('').split('o').length - 1;

/**
 * Live mini-arcade screen. It draws 160 x 144 pixel frames into a CanvasTexture
 * with nearest-neighbor filtering. Simulation time drives every animation, so a
 * paused simulation freezes the screen. Input changes the game state at once.
 */
export class LiveScreen {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;
  onCartridge: ((index: number) => void) | null = null;
  private ctx: CanvasRenderingContext2D;
  private preset: ScreenPreset;
  private cart = 0;
  private stars: { x: number; y: number; s: number; far: boolean }[] = [];
  private ship = { x: 34, y: 72, tx: 34, ty: 72 };
  private shots: { x: number; y: number; born: number }[] = [];
  private boostUntil = -1;
  private pulseAt = -10;
  private score = 0;
  private ring = 1;
  private cell: [number, number] = [1, 1];
  private collected = new Set<string>();
  private actions = 0;
  private lastAction: string | null = null;
  private time = 0;
  private frame = 0;
  private flashUntil = -1;

  constructor(
    preset: ScreenPreset = 'space-arcade',
    private reducedMotion = false,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN_W;
    this.canvas.height = SCREEN_H;
    this.ctx = this.canvas.getContext('2d')!;
    this.ctx.imageSmoothingEnabled = false;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.magFilter = THREE.NearestFilter;
    this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const r = rng(7);
    for (let i = 0; i < 46; i++) this.stars.push({ x: r() * SCREEN_W, y: r() * SCREEN_H, s: r() < 0.2 ? 2 : 1, far: r() < 0.6 });
    this.preset = preset;
    const idx = CARTRIDGES.findIndex((c) => c.preset === preset);
    this.cart = idx >= 0 ? idx : 0;
    this.draw();
  }

  get currentPreset(): ScreenPreset {
    return this.preset;
  }

  get cartridgeIndex(): number {
    return this.cart;
  }

  setReducedMotion(on: boolean) {
    this.reducedMotion = on;
  }

  /** Switches the screen to a preset. A cartridge preset also selects that cartridge. */
  setPreset(preset: ScreenPreset) {
    if (preset === this.preset) return;
    this.preset = preset;
    const idx = CARTRIDGES.findIndex((c) => c.preset === preset);
    if (idx >= 0 && idx !== this.cart) {
      this.cart = idx;
      this.onCartridge?.(idx);
    }
    this.flashUntil = this.time + 0.35;
    this.draw();
  }

  /** Ends the preset-switch flash now. Frame capture runs paused, so sim time cannot expire it. */
  settle() {
    if (this.flashUntil < 0) return;
    this.flashUntil = -1;
    this.draw();
  }

  selectCartridge(index: number) {
    const n = CARTRIDGES.length;
    this.cart = ((index % n) + n) % n;
    this.preset = CARTRIDGES[this.cart].preset;
    this.flashUntil = this.time + 0.35;
    this.onCartridge?.(this.cart);
    this.draw();
  }

  /** Applies a part action. Returns true when the action changes the screen. */
  triggerAction(cmd: PartAction | string): boolean {
    this.actions++;
    this.lastAction = cmd;
    const [kind, arg] = cmd.split(':');
    if (kind === 'cart') {
      this.selectCartridge(this.cart + (arg === 'prev' ? -1 : 1));
      return true;
    }
    if (this.preset === 'cartridge-art') {
      if (cmd === 'btn:a' || cmd === 'btn:start') this.selectCartridge(this.cart);
      return true;
    }
    if (kind === 'dpad') this.move(arg);
    else if (cmd === 'btn:a') this.fire();
    else if (cmd === 'btn:b') {
      this.boostUntil = this.time + 1.2;
      this.pulseAt = this.time;
    } else if (cmd === 'btn:start' || cmd === 'btn:select') this.selectCartridge(this.cart + 1);
    else return false;
    this.draw();
    return true;
  }

  private move(dir: string) {
    const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    if (this.preset === 'space-arcade') {
      this.ship.tx = Math.max(8, Math.min(SCREEN_W - 40, this.ship.tx + dx * 14));
      this.ship.ty = Math.max(20, Math.min(SCREEN_H - 14, this.ship.ty + dy * 12));
      if (this.reducedMotion) {
        this.ship.x = this.ship.tx;
        this.ship.y = this.ship.ty;
      }
    } else if (this.preset === 'orbital-dash') {
      this.ring = Math.max(0, Math.min(2, this.ring + (dx || -dy)));
    } else if (this.preset === 'signal-maze') {
      const [cx, cy] = this.cell;
      const nx = cx + dx;
      const ny = cy + dy;
      if (MAZE[ny]?.[nx] && MAZE[ny][nx] !== '#') {
        this.cell = [nx, ny];
        const key = `${nx},${ny}`;
        if (MAZE[ny][nx] === 'o' && !this.collected.has(key)) {
          this.collected.add(key);
          this.score += 50;
          if (this.collected.size === MAZE_NODES) this.collected.clear();
        }
      }
    }
  }

  private fire() {
    if (this.preset === 'space-arcade') {
      this.shots.push({ x: this.ship.x + 11, y: this.ship.y + 3, born: this.time });
      if (this.shots.length > 6) this.shots.shift();
      this.score += 10;
    } else {
      this.pulseAt = this.time;
      this.score += 25;
    }
  }

  /** Advances the screen by simulation time and redraws it. */
  update(simTime: number) {
    const dt = Math.max(0, Math.min(0.1, simTime - this.time));
    this.time = simTime;
    if (dt === 0 && this.frame > 0) return;
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 10);
    this.ship.x += (this.ship.tx - this.ship.x) * k;
    this.ship.y += (this.ship.ty - this.ship.y) * k;
    const speed = (this.time < this.boostUntil ? 3 : 1) * (this.reducedMotion ? 0.15 : 1);
    for (const s of this.stars) {
      s.x -= dt * (s.far ? 10 : 26) * speed;
      if (s.x < 0) s.x += SCREEN_W;
    }
    this.shots = this.shots.filter((b) => this.time - b.born < 1.4);
    this.draw();
  }

  snapshot(): LiveScreenSnapshot {
    return {
      preset: this.preset,
      cartridge: this.cart,
      score: this.score,
      ship: [Math.round(this.ship.tx), Math.round(this.ship.ty)],
      ring: this.ring,
      cell: [...this.cell] as [number, number],
      actions: this.actions,
      lastAction: this.lastAction,
      frame: this.frame,
    };
  }

  /** Counts distinct colors on a coarse grid. A blank screen returns 1. */
  distinctColors(): number {
    const d = this.ctx.getImageData(0, 0, SCREEN_W, SCREEN_H).data;
    const seen = new Set<number>();
    for (let y = 0; y < SCREEN_H; y += 3) for (let x = 0; x < SCREEN_W; x += 3) {
      const i = (y * SCREEN_W + x) * 4;
      seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    }
    return seen.size;
  }

  dispose() {
    this.texture.dispose();
  }

  // ---------------- drawing ----------------

  private draw() {
    this.frame++;
    const c = this.ctx;
    c.save();
    switch (this.preset) {
      case 'space-arcade':
        this.drawSpace(c);
        break;
      case 'orbital-dash':
        this.drawOrbital(c);
        break;
      case 'signal-maze':
        this.drawMaze(c);
        break;
      default:
        this.drawTitle(c);
    }
    if (this.time < this.flashUntil) {
      c.fillStyle = `rgba(255,255,255,${((this.flashUntil - this.time) / 0.35) * 0.6})`;
      c.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
    c.restore();
    this.texture.needsUpdate = true;
  }

  private hud(c: CanvasRenderingContext2D, label: string, fg: string) {
    c.fillStyle = fg;
    c.font = '8px monospace';
    c.textBaseline = 'top';
    c.fillText(label, 4, 3);
    const sc = String(this.score).padStart(5, '0');
    c.fillText(sc, SCREEN_W - 4 - sc.length * 5, 3);
  }

  private drawSpace(c: CanvasRenderingContext2D) {
    const g = c.createLinearGradient(0, 0, 0, SCREEN_H);
    g.addColorStop(0, '#0A0F2C');
    g.addColorStop(1, '#1B1446');
    c.fillStyle = g;
    c.fillRect(0, 0, SCREEN_W, SCREEN_H);
    for (const s of this.stars) {
      c.fillStyle = s.far ? '#6C74B8' : '#E8ECFF';
      c.fillRect(Math.floor(s.x), Math.floor(s.y), s.s, s.s);
    }
    // Ringed planet.
    const px = 116;
    const py = 52;
    c.fillStyle = '#F07A2A';
    c.beginPath();
    c.arc(px, py, 20, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#FFB060';
    c.beginPath();
    c.arc(px - 6, py - 6, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#C85418';
    c.fillRect(px - 18, py + 4, 36, 3);
    c.fillRect(px - 14, py + 11, 28, 2);
    c.strokeStyle = '#FFD38A';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(px, py, 34, 7, -0.3, Math.PI * 0.05, Math.PI * 0.95, true);
    c.stroke();
    // Shots.
    for (const b of this.shots) {
      const x = b.x + (this.time - b.born) * 140;
      c.fillStyle = '#FFF27A';
      c.fillRect(Math.floor(x), Math.floor(b.y), 6, 2);
    }
    // Ship with a short bob.
    const bob = this.reducedMotion ? 0 : Math.round(Math.sin(this.time * 3) * 1.2);
    const sx = Math.round(this.ship.x);
    const sy = Math.round(this.ship.y) + bob;
    const flame = this.time < this.boostUntil || Math.floor(this.time * 10) % 2 === 0;
    SHIP.forEach((row, y) =>
      [...row].forEach((p, x) => {
        if (p === '0' || (p === '3' && !flame)) return;
        c.fillStyle = p === '1' ? '#FFD21F' : p === '2' ? '#3FA9F5' : '#FF6A2A';
        c.fillRect(sx + x, sy + y, 1, 1);
      }),
    );
    c.fillStyle = '#FFD21F';
    c.fillRect(sx + 1, sy - 1, 2, 1);
    c.fillRect(sx + 1, sy + 7, 2, 1);
    this.hud(c, 'SPACE ARCADE', '#FFE9A8');
  }

  private drawOrbital(c: CanvasRenderingContext2D) {
    c.fillStyle = '#0C3A6E';
    c.fillRect(0, 0, SCREEN_W, SCREEN_H);
    c.strokeStyle = 'rgba(190,225,255,0.18)';
    c.lineWidth = 1;
    for (let x = 0; x <= SCREEN_W; x += 16) {
      c.beginPath();
      c.moveTo(x + 0.5, 0);
      c.lineTo(x + 0.5, SCREEN_H);
      c.stroke();
    }
    for (let y = 0; y <= SCREEN_H; y += 16) {
      c.beginPath();
      c.moveTo(0, y + 0.5);
      c.lineTo(SCREEN_W, y + 0.5);
      c.stroke();
    }
    const cx = 80;
    const cy = 78;
    const radii = [22, 38, 54];
    radii.forEach((r, i) => {
      c.strokeStyle = i === this.ring ? '#FFFFFF' : 'rgba(220,240,255,0.55)';
      c.setLineDash(i === this.ring ? [] : [3, 3]);
      c.beginPath();
      c.ellipse(cx, cy, r, r * 0.72, 0, 0, Math.PI * 2);
      c.stroke();
    });
    c.setLineDash([]);
    c.fillStyle = '#E8F4FF';
    c.beginPath();
    c.arc(cx, cy, 8, 0, Math.PI * 2);
    c.fill();
    const since = this.time - this.pulseAt;
    if (since < 1) {
      c.strokeStyle = `rgba(255,214,120,${1 - since})`;
      c.beginPath();
      c.arc(cx, cy, 8 + since * 70, 0, Math.PI * 2);
      c.stroke();
    }
    const a = this.time * (this.reducedMotion ? 0.2 : 1.4) * (1.6 - this.ring * 0.4);
    const r = radii[this.ring];
    const ox = Math.round(cx + Math.cos(a) * r);
    const oy = Math.round(cy + Math.sin(a) * r * 0.72);
    c.fillStyle = '#FFC85A';
    c.fillRect(ox - 2, oy - 2, 5, 5);
    c.fillStyle = '#FFFFFF';
    c.fillRect(ox, oy, 1, 1);
    this.hud(c, 'ORBITAL DASH', '#E8F4FF');
  }

  private drawMaze(c: CanvasRenderingContext2D) {
    c.fillStyle = '#10210F';
    c.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const cell = 16;
    const oy = 0;
    MAZE.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === '#') {
          c.fillStyle = '#2E6B2A';
          c.fillRect(x * cell, oy + y * cell, cell, cell);
          c.fillStyle = '#4C9A45';
          c.fillRect(x * cell, oy + y * cell, cell, 2);
        } else if (ch === 'o' && !this.collected.has(`${x},${y}`)) {
          const blink = this.reducedMotion || Math.floor(this.time * 3) % 2 === 0;
          c.fillStyle = blink ? '#D9F7B0' : '#9BD37A';
          c.fillRect(x * cell + 6, oy + y * cell + 6, 4, 4);
        }
      }),
    );
    const [bx, by] = this.cell;
    const r = 4 + (this.reducedMotion ? 0 : Math.sin(this.time * 6));
    c.fillStyle = '#FFE14D';
    c.beginPath();
    c.arc(bx * cell + 8, oy + by * cell + 8, r, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.fillRect(0, 0, SCREEN_W, 13);
    this.hud(c, 'SIGNAL MAZE', '#D9F7B0');
  }

  private drawTitle(c: CanvasRenderingContext2D) {
    const cart = CARTRIDGES[this.cart];
    c.fillStyle = cart.ink;
    c.fillRect(0, 0, SCREEN_W, SCREEN_H);
    c.fillStyle = cart.color;
    c.fillRect(10, 30, SCREEN_W - 20, 54);
    c.fillStyle = cart.ink;
    c.font = 'bold 12px monospace';
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.fillText(cart.title, SCREEN_W / 2, 57);
    c.fillStyle = '#FFFFFF';
    c.font = '8px monospace';
    if (this.reducedMotion || Math.floor(this.time * 2) % 2 === 0) c.fillText('PRESS A', SCREEN_W / 2, 108);
    c.textAlign = 'left';
  }
}
