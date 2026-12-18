import { describe, expect, it } from 'vitest';
import { desugar, findDslBlock } from '../src/dsl/parse.js';
import { compile, expectCode, mutate } from './helpers.js';

const ASSEMBLY = `# Handheld

\`\`\`mockitup
world "Handheld"
subtitle "Assembly stage test"
status observed
stage assembly
theme cyanotype-blueprint

scope: "A small handheld assembly."

layer front "Front Shell"
layer core "Mainboard"

part shell "Front Shell" @ front shape chassis size 3,5,0.3 at 0,0,0.4 fill #2b5ea8 : "Beveled front casing."
part lcd "Live Screen" @ front shape screen size 2,1.8,0.05 at 0,0.9,0.6 screen space-arcade : "Live display."
part pad "D-Pad" @ front shape dpad size 0.8,0.8,0.15 at -0.8,-1,0.6 action dpad:up
part btn-a "A Button" @ front shape button size 0.4,0.4,0.15 at 0.9,-0.9,0.6 rot 90,0,0 action btn:a
part board "Mainboard" @ core shape pcb size 2.8,4.6,0.1 at 0,0,-0.2 ink #ffffff
part cart "Cartridge" @ core shape cartridge size 1.6,1.8,0.3 at 0,1.6,-0.6 absent

pad --> board : "Input" control
board --> lcd : "Frame" io

before:
  "The handheld is closed."
  metric "Frame time" = [UNMEASURED] (unmeasured)

scene closed "The Closed Handheld"
  phase before
  claim observed
  duration 8
  camera hero
  say: The handheld is closed. <mark:start/> Press a button.

scene open "Open the Case"
  phase transition
  claim observed
  duration 8
  camera cutaway focus board, lcd
  animate explode
  screen_preset orbital-dash
  state cart=added
  flow pad->board active
  callout board "Traces route input." change
  say: The case opens and the board shows.

scene done "Interactive Product"
  phase after
  claim observed
  duration 8
  camera front
  say: Everything works.

after observed: "The viewer reproduces the handheld."
verify "Every part renders."
constraint "Procedural art only."
\`\`\`
`;

const edit = (search: string, replacement: string): string => {
  if (!ASSEMBLY.includes(search)) throw new Error(`fixture does not contain ${search}`);
  return ASSEMBLY.replace(search, replacement);
};

describe('stage assembly', () => {
  it('compiles parts, stage, and explode axis into the IR', () => {
    const r = compile(ASSEMBLY);
    expect(r.errors).toEqual([]);
    const sb = r.storyboard!;
    expect(sb.meta.stage).toBe('assembly');
    expect(sb.meta.explodeAxis).toBe('z');
    const lcd = sb.scope.nodes.find((n) => n.id === 'lcd')!;
    expect(lcd.type).toBe('part');
    expect(lcd.part).toEqual({
      shape: 'screen',
      size: [2, 1.8, 0.05],
      at: [0, 0.9, 0.6],
      rot: [0, 0, 0],
      fill: null,
      ink: null,
      screen: 'space-arcade',
      action: null,
    });
    expect(lcd.position).toEqual([0, 0.6]);
    expect(lcd.positionSource).toBe('explicit');
    const btn = sb.scope.nodes.find((n) => n.id === 'btn-a')!;
    expect(btn.part!.rot).toEqual([90, 0, 0]);
    expect(btn.part!.action).toBe('btn:a');
    expect(sb.scope.nodes.find((n) => n.id === 'pad')!.part!.action).toBe('dpad:up');
    expect(sb.scope.nodes.find((n) => n.id === 'shell')!.part!.fill).toBe('#2b5ea8');
    expect(sb.scope.nodes.find((n) => n.id === 'board')!.part!.ink).toBe('#ffffff');
    expect(sb.scope.nodes.find((n) => n.id === 'cart')!.initialState).toBe('absent');
  });

  it('carries screen_preset forward and accepts the new camera presets', () => {
    const sb = compile(ASSEMBLY).storyboard!;
    expect(sb.scenes.map((s) => s.screenPreset)).toEqual([null, 'orbital-dash', 'orbital-dash']);
    expect(sb.scenes.map((s) => s.camera.preset)).toEqual(['hero', 'cutaway', 'front']);
    expect(sb.scenes[1].camera.focusNodes).toEqual(['board', 'lcd']);
    expect(sb.scenes[1].view.explode).toBe(true);
  });

  it('keeps truthfulness rules on part ids', () => {
    expectCode(compile(edit('callout board "Traces route input." change', 'callout ghost "x"')), 'E_UNKNOWN_REF', 'error');
    expectCode(compile(edit('state cart=added', 'state cart=absent\n  callout cart "Gone"')), 'E_CALLOUT_ABSENT', 'error');
  });

  it('honors an explicit explode_axis', () => {
    expect(compile(edit('stage assembly', 'stage assembly\nexplode_axis x')).storyboard!.meta.explodeAxis).toBe('x');
  });

  it('desugars a part into a YAML node with a part block', () => {
    const md = desugar(findDslBlock(ASSEMBLY).block!).markdown;
    expect(md).toContain('stage: "assembly"');
    expect(md).toMatch(/id: "btn-a".*type: "part".*part: \{ shape: "button", size: \[0\.4, 0\.4, 0\.15\], at: \[0\.9, -0\.9, 0\.6\], rot: \[90, 0, 0\], action: "btn:a" \}/);
    expect(md).toContain('screen_preset: "orbital-dash"');
  });

  it('rejects invalid part specs', () => {
    expectCode(compile(edit('shape dpad', 'shape blob')), 'E_SYSTEM_INVALID', 'error');
    expectCode(compile(edit('action btn:a', 'action btn:z')), 'E_SYSTEM_INVALID', 'error');
    expectCode(compile(edit('fill #2b5ea8', 'fill blue')), 'E_SYSTEM_INVALID', 'error');
    expectCode(compile(edit('size 0.8,0.8,0.15', 'size 0.8,0,0.15')), 'E_SYSTEM_INVALID', 'error');
    expectCode(compile(edit('screen_preset orbital-dash', 'screen_preset pong')), 'E_SCENE_INVALID', 'error');
  });

  it('reports DSL syntax errors for incomplete parts', () => {
    const r = compile(edit(' size 3,5,0.3 at 0,0,0.4', ''));
    expect(r.ok).toBe(false);
    expect(r.errors[0].message).toMatch(/size w,h,d/);
    expect(compile(edit('at -0.8,-1,0.6', 'at -0.8,-1')).ok).toBe(false);
  });

  it('requires parts and stage assembly to go together', () => {
    expectCode(compile(edit('stage assembly\n', '')), 'E_PART_STAGE', 'error');
    expectCode(compile(edit('layer core "Mainboard"', 'layer core "Mainboard"\nservice api "API" @ core')), 'E_ASSEMBLY_NODE', 'error');
  });

  it('rejects screen parts with different presets and accepts matching ones', () => {
    const second = (preset: string) =>
      edit('part board "Mainboard"', `part lcd2 "Second Screen" @ core shape screen size 1,1,0.05 at 0,-1,-0.1 screen ${preset}\npart board "Mainboard"`);
    expectCode(compile(second('signal-maze')), 'E_PART_SCREEN_MIXED', 'error');
    expect(compile(second('space-arcade')).errors).toEqual([]);
  });

  it('keeps diorama plans on the y axis by default', () => {
    const sb = compile(mutate()).storyboard!;
    expect(sb.meta.stage).toBe('diorama');
    expect(sb.meta.explodeAxis).toBe('y');
    expect(sb.scenes.every((s) => s.screenPreset === null)).toBe(true);
  });
});

describe('live screen input', () => {
  // Node has no canvas. A stub 2D context accepts every draw call.
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (t, k) => (k in t ? t[k] : k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(160 * 144 * 4) }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}),
    set: (t, k, v) => ((t[k] = v), true),
  });
  (globalThis as Record<string, unknown>).document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };

  it('moves the ship, fires, and cycles cartridges', async () => {
    const { LiveScreen, CARTRIDGES } = await import('../src/viewer/live-screen.js');
    const s = new LiveScreen('space-arcade', true);
    const start = s.snapshot().ship;
    s.triggerAction('dpad:right');
    s.triggerAction('dpad:up');
    expect(s.snapshot().ship).toEqual([start[0] + 14, start[1] - 12]);
    s.triggerAction('btn:a');
    expect(s.snapshot().score).toBe(10);
    const seen: number[] = [];
    s.onCartridge = (i) => seen.push(i);
    s.triggerAction('cart:next');
    expect(s.currentPreset).toBe(CARTRIDGES[1].preset);
    s.triggerAction('cart:prev');
    s.triggerAction('cart:prev');
    expect(s.currentPreset).toBe('signal-maze');
    expect(seen).toEqual([1, 0, 2]);
    expect(s.snapshot().actions).toBe(6);
  });

  it('keeps the maze beacon out of walls and scores signal nodes', async () => {
    const { LiveScreen } = await import('../src/viewer/live-screen.js');
    const s = new LiveScreen('signal-maze', true);
    s.triggerAction('dpad:up');
    expect(s.snapshot().cell).toEqual([1, 1]);
    s.triggerAction('dpad:down');
    s.triggerAction('dpad:down');
    s.triggerAction('dpad:down');
    s.triggerAction('dpad:down');
    s.triggerAction('dpad:right');
    s.triggerAction('dpad:right');
    s.triggerAction('dpad:right');
    expect(s.snapshot().cell).toEqual([4, 5]);
    expect(s.snapshot().score).toBe(50);
  });

  it('follows scene presets and freezes when simulation time stops', async () => {
    const { LiveScreen } = await import('../src/viewer/live-screen.js');
    const s = new LiveScreen('space-arcade', false);
    s.update(0.5);
    const f = s.snapshot().frame;
    s.update(0.5);
    expect(s.snapshot().frame).toBe(f);
    s.setPreset('orbital-dash');
    expect(s.cartridgeIndex).toBe(1);
    s.triggerAction('dpad:right');
    expect(s.snapshot().ring).toBe(2);
  });
});
