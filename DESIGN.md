# DESIGN.md: Scientific Drafting and Living Diorama

This file defines the visual system of the `mockitup` viewer. It derives from Section 5 of the design specification: [docs/superpowers/specs/2026-12-13-mockitup-design.md](docs/superpowers/specs/2026-12-13-mockitup-design.md).

The viewer shows a system as a technical drawing on a physical slab. The drawing must be clear, honest about status, and legible on a projector and on a phone.

## 1. Principles

1. **Truth first.** Status (observed, planned, verified, unmeasured) is always visible. Planned work never looks finished.
2. **Restraint.** Each visual effect has a reason. No decorative glow. No motion without meaning.
3. **One change at a time.** Each scene shows one main state change. The eye goes to the delta.
4. **Same meaning everywhere.** A color means the same thing in the 3D stage, the badges, the script panel, and the timeline.

## 2. Color tokens

Light is the default theme. Dark is a toggle (`T` key or the header control).

### Core tokens

| Token | Light (default) | Dark | Use |
|---|---|---|---|
| `--canvas` | `#F6F4EF` | `#11151B` | Page and 3D background |
| `--panel` | `#FFFFFF` | `#1A2029` | Top bar, side panel, control bar, drawers |
| `--border` | `#D8D3C8` | `#2D3644` | Panel borders, dividers, layer plate edges (decorative only) |
| `--ink` | `#171A1F` | `#ECEFF4` | Primary text, ink contours on 3D geometry |
| `--ink-2` | `#4E5563` | `#A3AEBF` | Secondary text, labels, inactive controls |

### Semantic accents

| Token | Light | Dark | Meaning |
|---|---|---|---|
| `--observed` | `#0F6B54` | `#45C4A0` | `OBSERVED` and `VERIFIED` claims, verified metrics |
| `--planned` | `#1D54B5` | `#6EA4FF` | `PLANNED` claims, added planned nodes, focus rings |
| `--risk` | `#B44B1A` | `#F28B50` | `BOTTLENECK`, `RISK`, `[UNMEASURED]`, blocked flows |

### Contrast (WCAG 2.x ratio)

| Foreground | Light on canvas | Light on panel | Dark on canvas | Dark on panel |
|---|---|---|---|---|
| `--ink` | 15.87 | 17.44 | 15.89 | 14.21 |
| `--ink-2` | 6.81 | 7.49 | 8.16 | 7.30 |
| `--observed` | 5.88 | 6.46 | 8.42 | 7.53 |
| `--planned` | 6.39 | 7.03 | 7.34 | 6.56 |
| `--risk` | 4.82 | 5.30 | 7.48 | 6.69 |

Every text token passes 4.5:1 on both surfaces in both themes. `--border` is below 3:1. Do not use it to carry meaning or as the only edge of a control.

### Visual worlds

The viewer has three visual worlds. The plan frontmatter key `design_language` sets the starting world. The `W` key and the World selector cycle the worlds: `paper-drafting`, then `cyanotype-blueprint`, then `studio-slate`. Each world has a Light and a Dark palette. Status meaning stays the same in every world.

Each world fills five roles:

| Role | Token | Meaning |
|---|---|---|
| `canvas` | `--canvas` | Page and 3D background |
| `ink` | `--ink` | Primary text and ink contours |
| `accent-ok` | `--observed` | Verified and observed claims |
| `accent-plan` | `--planned` | Planned claims and focus rings |
| `accent-risk` | `--risk` | Bottleneck, blocked, and `[UNMEASURED]` |

#### `paper-drafting` (default)

Warm drafting paper. Charcoal ink in Light, chalk ink in Dark. Emerald, cobalt, and rust accents. The palette is the core token set above: canvas `#F6F4EF` (Light) and `#11151B` (Dark).

#### `cyanotype-blueprint`

A blueprint print. The Light canvas is deep cyanotype blue with darker panels and drafted grid lines. Ink is near white. Accents are ice-cyan, amber, and mint.

| Token | Light | Dark |
|---|---|---|
| `--canvas` | `#092E7E` | `#031233` |
| `--panel` | `#06256C` | `#061A45` |
| `--border` | `#3A64B8` | `#24458A` |
| grid lines | `#4F7DD0` | `#2B53A3` |
| `--ink` | `#F4F9FF` | `#F4F9FF` |
| `--ink-2` | `#C5D8F7` | `#B6CBEF` |
| `--observed` (mint) | `#86F0C8` | `#72E4BA` |
| `--planned` (ice-cyan) | `#A6E8FF` | `#8FDBFF` |
| `--risk` (amber) | `#FFC46B` | `#FFB84F` |

#### `studio-slate`

A neutral product-studio look. Slate surfaces, sharper contact shadows than the other worlds. Accents are verdigris, indigo, and vermilion.

| Token | Light | Dark |
|---|---|---|
| `--canvas` | `#EEF0F2` | `#14171D` |
| `--panel` | `#FFFFFF` | `#1C2028` |
| `--border` | `#CDD2D8` | `#323845` |
| `--ink` | `#15181D` | `#EDEFF2` |
| `--ink-2` | `#4A525E` | `#A8B0BC` |
| `--observed` (verdigris) | `#1E6B63` | `#5CC7B5` |
| `--planned` (indigo) | `#3B3FA8` | `#A2A6FF` |
| `--risk` (vermilion) | `#B5361E` | `#FF7F61` |

#### World contrast (WCAG 2.x ratio, on canvas / on panel)

| Foreground | Cyanotype Light | Cyanotype Dark | Slate Light | Slate Dark |
|---|---|---|---|---|
| `--ink` | 11.65 / 13.33 | 17.43 / 15.98 | 15.57 / 17.79 | 15.58 / 14.17 |
| `--ink-2` | 8.53 / 9.77 | 11.23 / 10.29 | 6.91 / 7.90 | 8.21 / 7.46 |
| `--observed` | 8.99 / 10.28 | 11.88 / 10.89 | 5.51 / 6.29 | 8.80 / 8.00 |
| `--planned` | 9.16 / 10.48 | 12.08 / 11.07 | 7.46 / 8.53 | 8.06 / 7.33 |
| `--risk` | 7.84 / 8.97 | 10.74 / 9.84 | 5.24 / 5.98 | 7.23 / 6.58 |

Every world must pass WCAG AA text contrast in Light and in Dark. `scripts/verify-browser.mjs` checks the text contrast of the rendered page. A new or changed palette must pass that check before it ships.

#### Custom worlds with `impeccable`

A project can define its own look with the `impeccable` design skill:

1. Run `impeccable` on the project to produce a project `DESIGN.md`.
2. Pick the closest preset in `design_language`.
3. Map the project `DESIGN.md` color tokens to the five roles: `canvas`, `ink`, `accent-ok`, `accent-plan`, and `accent-risk`.

The viewer renders only the three presets today. Custom palettes beyond the presets are future work. A custom palette must keep the role meanings and pass the same contrast check.

### Color rules

- Do not use color alone to show status. Pair each color with a text badge, an icon, or a line style.
- Do not add new hues for status. Use the three semantic accents.
- Severity of callouts: `info` uses `--ink-2`, `change` uses `--planned`, `warning` uses `--risk`.

## 3. Typography

| Role | Family | Fallback | Use |
|---|---|---|---|
| Sans | `IBM Plex Sans` | `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif` | Narrative script, captions, labels, buttons |
| Mono | `IBM Plex Mono` | `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` | Node ids, metric values, status badges, scene counter |

- Bundle fonts locally or use the system fallback. Do not load fonts from the network. Offline builds must render with correct metrics.
- Use mono only for ids, metrics, and badges. Use sans for all prose.
- Base size: 16px for script text. Minimum 14px for labels. Captions in Playback mode: 20px or larger.
- Badges use uppercase mono: `OBSERVED`, `PLANNED`, `VERIFIED`, `[UNMEASURED]`.

## 4. Design dials

| Dial | Value | Meaning |
|---|---|---|
| ENERGY | 2 (balanced) | Calm surfaces. Accents mark status and change only. |
| RHYTHM | 2 (consistent) | The presenter frame stays fixed. The stage shifts clearly between Before, Transition, and After. |
| MOTION | 2 (smooth) | 600 ms camera moves and directed flow particles. Off under reduced motion. |

## 5. Identity motif

Architectural drafting plates. Each layer is a thin beveled plate. Plate corners carry small coordinate ticks. Callouts connect to their targets with crisp hairline leader lines. Labels sit on the front-left edge of each plate.

## 6. 3D vocabulary

### Slab

The whole system sits on one beveled slab with contact shadows. Geometry has ink contours (`EdgesGeometry`) in `--ink`.

### Layers (plates)

Horizontal translucent plates stacked along Y. `order: 0` is the bottom plate. The label sits on the front-left edge.

### Node primitives

| Type | Shape |
|---|---|
| `compute` | Sharp rectangular block |
| `storage` | Vertical cylinder |
| `service` | Chamfered box |
| `queue` | Three segmented parallel bars |
| `actor` | Upright architectural prism |

Every primitive has an ink contour. Labels use sans. Node ids use mono.

### Node states

| State | Rendering |
|---|---|
| `absent` | Not rendered |
| `normal` | Neutral architectural tone |
| `active` | Higher contrast with a semantic accent outline |
| `bottleneck` | `--risk` accent and a subtle pulse. Static ring under reduced motion. |
| `added` | Dashed to solid highlight in `--planned` (planned scene) or `--observed` (observed or verified scene) |
| `removed` | Translucent wireframe ghost |
| `muted` | Opacity 0.28 |

Node states are cumulative across scenes. `added` becomes `normal` in the next scene. `removed` becomes `absent` in the next scene. A scene can override both.

### Flow states

| State | Rendering |
|---|---|
| `hidden` | Not rendered |
| `idle` | Thin ink path with an arrowhead, no motion |
| `active` | Accent path with moving flow ticks (Drafting) or walking couriers (Couriers) |
| `bottleneck` | `--risk` path with slow ticks |
| `blocked` | `--risk` dashed path with a stop mark, no motion |

Flow states are per scene. Each flow is `idle` unless the scene sets it. A flow is `hidden` when one endpoint is absent.

### Groups

A wireframe perimeter frame around the member nodes. The frame is computed from the member positions.

### Callouts

HTML overlays anchored to a node, flow, or group, with a hairline leader line. The viewer clamps callouts inside the viewport. A scene has at most 4 callouts. A callout never targets an absent node or a hidden flow.

### Node tooltips

A tooltip is a small panel next to a node. It shows the node label, its type and layer, the current state, the description (or the scene `tooltip` text), and the incoming and outgoing flows with their states. Hover a node to show it. Click a node to pin it. `N` and `Shift+N` move keyboard focus through the visible nodes and pin the tooltip. `Escape` closes it. The tooltip stays inside the stage and uses the panel color tokens of the active world.

### Label collision priority

Labels must not overlap. When two labels collide, the label with lower priority hides. Priority from high to low:

1. Callouts
2. Labels of `active`, `bottleneck`, and `added` nodes
3. Group labels
4. Labels of `normal` nodes
5. Labels of `muted` nodes

A hidden label returns when the collision ends, for example after a camera move.

## 7. Visual styles

Toggle with `V` or the header control. The plan frontmatter sets the default (`visual_style`).

| Style | UI label | Description |
|---|---|---|
| `drafting` | Drafting | Solid fills, ink contours, directed particles along active flows. |
| `anthropomorphic` | Couriers | The same slab and linework, plus faceless scale figures. A courier picks up a labeled envelope at the source node, walks along the active flow, and hands it off at the target with a short arc. Envelopes never teleport. Figures have no faces and do not fidget. |

Both styles use the same truthfulness materiality.

## 8. Simulation clock

Rendering time and simulation time are separate.

- Pause freezes particles and couriers in place.
- The speed selector offers `0.5x`, `1x`, and `2x`. It scales simulation speed only.
- Camera moves use real time, not simulation time.

## 9. Cutaways

| Control | Key | Effect |
|---|---|---|
| Explode layers | `E` | Expands vertical spacing between plates |
| X-Ray | `X` | Lowers fill opacity of non-active geometry. Ink contours stay crisp. |

A scene can set its opening cutaway with `animate explode`, `assemble`, `xray`, or `solid` in the lexicon (YAML: `view`). The presenter can still change it with `E` and `X`.

## 10. Truthfulness materiality

| Claim | Material |
|---|---|
| `observed`, `verified` | Solid fill and crisp ink edges |
| `planned` (scene claim or added planned node) | Translucent fill and dashed ink edges |
| `bottleneck`, `[UNMEASURED]` | `--risk` accent and a warning mark |

A planned item must never render with the solid observed material.

## 11. Camera

- Perspective camera, `fov: 35`.
- 600 ms cubic ease between scene targets.
- Orbit, pan, and zoom are always available.
- `R` or the Reset button returns to the authored view of the scene.
- Presets: `overview` (default), `focus` (frames `focus_nodes`), `isometric`, `top`.

## 12. UI chrome layout

```text
+----------------------------------------------------------------------------------+
| Title | BEFORE/SEQUENCE/AFTER | Scene 2 / 6 | PLANNED                            |
| [Drafting|Couriers] | World v | [Explode X-Ray Reset] | Mode | Theme | Script    |
+--------------------------------------------------------------+-------------------+
| +------------------+                                         | Script | Constr.  |
| | User View card   |       3D stage                          | Script text       |
| +------------------+  (callouts, unmeasured warning)         | Baseline chip [+] |
|                                                              | Scene metrics     |
|                                                              | State deltas      |
+--------------------------------------------------------------+-------------------+
| Prev | Play/Pause | Next | 0.5x 1x 2x | timeline (Before|Sequence|After) | Mode | Audio |
+----------------------------------------------------------------------------------+
```

- **Top bar:** title, phase indicator, scene counter, and claim status badge, then grouped controls in this order:
  1. **Style:** a segmented control for Drafting and Couriers.
  2. **World:** a selector for Paper, Cyanotype, and Slate.
  3. **Cutaway group:** Explode, X-Ray, and Reset.
  4. **Mode**, **Theme**, and **Script** toggles.
- **User View card:** a docked card on the stage that shows the scene `user_surface`: the card title, a kind badge (`TERMINAL`, `OUTPUT`, or `UI`), and the lines in mono. It stays visible when the layers explode. `U` shows or hides it. Scenes without a `user_surface` hide the card.
- **Stage:** the 3D viewport, callouts, a camera reset button, and a warning mark when the scene has `[UNMEASURED]` metrics.
- **Baseline strip:** collapsible. It is collapsed by default to a summary chip, for example `Baseline: 2 observed, 2 unmeasured`, with an Expand button. Expanded, it lists each `## Before` metric with its status badge.
- **Right panel:** tabs **Script** (narrative, Baseline strip from `## Before` metrics, scene metrics, state deltas) and **Constraints** (non-goals, risks, assumptions, unknowns). Collapsible.
- **Control bar:** Prev, Play/Pause, Next, speed, timeline scrubber with phase segments, Presenter/Playback toggle, and the audio group: Narration, Mute, and volume. The audio group shows in Playback mode, or in Presenter mode when a scene has audio. A pressed control button (`aria-pressed="true"`) uses the inverted ink fill, the same as a pressed tool button.
- **Playback mode:** the right panel collapses. Captions show at the bottom. The scene advances when its audio ends, or after `duration_sec` when there is no audio.
- **Narration:** on by default in Playback mode. The voice source order is: the scene audio file, then the browser voice (`speechSynthesis`), then silent captions on the scene timer. With the browser voice, the scene advances when the voice ends and `duration_sec` has passed, or at 1.5 times `duration_sec`.
- **Cue highlight:** when narration reaches a `<mark:name/>` cue, the linked callout gets a 3px outline in the accent color, and its leader line and dot thicken. The caption shows a monospace `cue: name` chip. The highlight transition is off when the user prefers reduced motion.

## 13. Keyboard map

| Key | Action |
|---|---|
| `ArrowRight`, `Space` | Next scene |
| `ArrowLeft` | Previous scene |
| `1` to `9` | Jump to scene |
| `P` | Toggle Presenter and Playback |
| `V` | Toggle Drafting and Couriers |
| `E` | Toggle Explode layers |
| `X` | Toggle X-Ray |
| `R` | Reset camera |
| `S` | Toggle script panel |
| `T` | Toggle Light and Dark theme |
| `U` | Show or hide the User View card |
| `W` | Cycle the visual world: paper-drafting, cyanotype-blueprint, studio-slate |
| `N`, `Shift+N` | Focus the next or previous node and pin its tooltip |
| `Escape` | Close the tooltip, then drawers, or exit fullscreen |

`Tab`, `Shift+Tab`, `Enter`, and `Space` operate all controls.

## 14. Required UI states

| State | Behavior |
|---|---|
| Loading | Show an initialization indicator while the geometry builds. |
| No metrics | Show "No metrics for this scene." Do not show an empty table. |
| No audio | Hide audio controls when no scene has audio. Show a clear note when one scene has no track. Never show a broken player. |
| Missing audio file | Fall back to `duration_sec`. Flag the missing track. |
| WebGL unavailable | Show the storyboard as structured text and an error message. |
| Validation error (`mockitup dev`) | Show the structured error overlay. Keep the server running. Reload when the plan is valid again. |

## 15. Accessibility

- WCAG AA contrast in both themes and in every visual world: 4.5:1 for normal text, 3:1 for large text and UI components. `scripts/verify-browser.mjs` checks text contrast.
- Every control works by keyboard and has a visible focus ring in `--planned`, at least 2px.
- Tap targets are at least 44 by 44 px.
- No horizontal overflow from 320px wide to desktop projectors (1280x720 and up).
- `prefers-reduced-motion: reduce` replaces camera moves, particles, couriers, and pulses with direct state switches.
- Status never depends on color alone.
- Buttons and toggles have accessible names and state (`aria-pressed`, `aria-expanded`).
- Captions and script text stay selectable.

## 16. Copy rules

- Use ASD-STE100 Simplified Technical English: short sentences, one idea per sentence, active voice.
- Use imperative mood for instructions.
- Use the same term for the same thing. Examples: "scene", not "slide"; "Couriers", not "figures" in the UI.
- Do not use marketing words. Do not use em dashes.
- Write status labels in uppercase mono: `OBSERVED`, `PLANNED`, `VERIFIED`, `[UNMEASURED]`.
- Error messages state the problem and the fix.
