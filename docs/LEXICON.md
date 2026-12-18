# The mockitup lexicon

The mockitup lexicon is a compact, line-based language for a 3D plan narrative. It works like a Mermaid diagram: you write one fenced block in any Markdown file, and the `mockitup` compiler turns it into a site, a script, a slide deck, a voiceover manifest, or a video plan.

````markdown
```mockitup
world "Disk Cleanup CLI"
status planned
layer cli "CLI"
layer fs "File system"
actor user "User" @ cli
service scanner "Scanner" @ cli : "Walks the tree and sizes each folder"
storage disk "Disk" @ fs
user --> scanner : "scan ~/Downloads" control
scanner --> disk : "stat calls" io
...
```
````

The compiler desugars the block into the canonical YAML plan format (see `skills/mockitup-plan/references/plan-template.md`). Both formats compile to the same `storyboard.json` intermediate representation (IR) and pass through the same validator. The lexicon does not weaken any `E_*` error or `W_*` warning. Diagnostics point to lines in the lexicon block.

`mockitup validate`, `dev`, `build`, and `export` detect the block automatically. A file that has no ```` ```mockitup ```` block compiles as a YAML plan.

## File rules

- Use one ```` ```mockitup ```` block per file. A second block gives `E_DSL_DUPLICATE`. A block with no closing fence gives `E_DSL_SYNTAX`.
- Markdown outside the block is ignored by the compiler. Use it for a title and a short introduction.
- Use one statement per line. Indent the body of `scope:`, `before:`, `after:`, `constraints:`, and `scene` with spaces.
- A line that starts with `%%`, `#`, or `//` is a comment.
- Put text in double quotes. Use `\"` for a quote inside a string.
- Identifiers use letters, digits, `-`, and `_`. Example: `eval-bench`.

## World settings

| Statement | IR field | Values |
| --- | --- | --- |
| `world "Title"` (or `title`) | `meta.title` | Text. Required. |
| `subtitle "Text"` | `meta.subtitle` | Text. |
| `status <s>` | `meta.overallStatus` | `observed`, `planned`, `verified` |
| `theme <t>` | `meta.designLanguage` | `paper-drafting`, `cyanotype-blueprint`, `studio-slate` |
| `style <s>` | `meta.visualStyle` | `drafting`, `anthropomorphic` |
| `audio_base "path"` | `meta.audioBasePath` | Folder for scene audio files. |
| `stage <s>` | `meta.stage` | `diorama` (default), `assembly` |
| `explode_axis <a>` | `meta.explodeAxis` | `y`, `z`, `x`. Default `y` for `diorama`, `z` for `assembly`. |

## Scope

```text
scope:
  The system boundary, in prose. A blank line starts a new paragraph.
  nongoal "One thing this work does not change."
```

## Layers, nodes, groups, flows

```text
layer <id> "Label"
<type> <id> "Label" @ <layer> [absent] [at x,z] [: "Tooltip text"]
group <id> "Label" { <node>, <node>, ... }
<from> --> <to> [: "Label"] [data|control|io|event] [as <flowId>]
```

- Declare layers from top to bottom. The first layer is the top tier of the diorama.
- Node types are `actor`, `service`, `compute`, `storage`, and `queue`.
- `absent` sets `initial_state: absent`. Use it for a node that a later scene adds.
- `at x,z` pins the node position on its layer. Without it, the auto-layout places the node.
- The text after `:` is the node description. The viewer shows it in the node tooltip.
- The flow kind defaults to `data`. The flow label defaults to `<from> to <to>`. The flow id defaults to `<from>-<to>`. Use `as <flowId>` only when two flows join the same nodes.

## Assembly stage and parts

Use `stage assembly` to reproduce a physical product, such as a handheld console, instead of a system diagram. The viewer removes the diorama slab and floor plates. It shows the parts on a drafted backdrop. Explode (`E`) moves each layer along `explode_axis`, and dashed guide rails keep the layers aligned.

```text
stage assembly
explode_axis z
layer display "Display & Bezel"
layer shell "Front Shell & Controls"
part <id> "Label" @ <layer> shape <shape> size w,h,d at x,y,z [rot rx,ry,rz] [fill #hex] [ink #hex] [screen <preset>] [action <cmd>] [absent] [: "Tooltip text"]
```

- Declare layers from front to back. On the `z` axis, the first layer moves forward and the last layer moves back when the assembly explodes.
- A `part` is a node of type `part`. All node rules apply to it: `state`, `flow`, `callout`, `tooltip`, `camera focus`, groups, and validation.
- `shape` values: `chassis`, `bezel`, `screen`, `dpad`, `button`, `pill`, `grille`, `pcb`, `chip`, `ribbon`, `battery`, `slot`, `cartridge`, `plate`, `frame`, `cylinder`, `box`.
- `size` and `at` are in scene units. `rot` is in degrees.
- `screen <preset>` draws a live 160x144 pixel screen on the front face of the part. Presets: `space-arcade`, `orbital-dash`, `signal-maze`, `cartridge-art`. The screen pauses when the simulation pauses.
- `action <cmd>` makes the part clickable. A click presses the part and sends the command to the live screen. Commands: `dpad:up`, `dpad:down`, `dpad:left`, `dpad:right`, `btn:a`, `btn:b`, `btn:start`, `btn:select`, `cart:next`, `cart:prev`, `toggle:explode`, `toggle:xray`. A click on a `dpad` part picks the direction from the click position.
- When a plan has a live screen or an action, the viewer shows an action bar with the cartridges and the buttons. The keys `I`, `J`, `K`, `L` steer and `Enter` presses A.
- `part` is valid only in `stage assembly` plans.

## Before, After, Constraints

```text
before:
  Prose that describes the baseline and its evidence.
  metric "Label" = <value> ["unit"] (<status>[, source: "where the value comes from"])

after planned:
  verify "A check that proves the end state."
  Prose that describes the end state and the next action.

constraints:
  constraint "A limit, an assumption, a risk, or an unknown."
```

- The `after` status is `observed`, `planned`, or `verified`. The default is `planned`.
- Each `verify` line adds one verification criterion. At least one is required.
- `verify` and `constraint` can also appear at the top level.

## Metrics

```text
metric "Request latency p95" = 420 "ms" (observed, source: "load test 2026-12-01, k6 report")
metric "Request latency p95" = [UNMEASURED] "ms" (unmeasured)
```

- The status is `observed`, `planned`, `verified`, or `unmeasured`.
- A concrete value requires `source:`. If it has no source, the compiler gives `E_METRIC_SOURCE`.
- `[UNMEASURED]` gives the warning `W_UNMEASURED`. The viewer marks the value with the amber accent.
- A numeric value becomes a number. A quoted value stays text.

## Scenes

```text
scene <id> "Title"
  phase before|transition|after
  claim observed|planned|verified
  duration 30
  audio "scene-01.mp3"
  camera overview|focus|isometric|top|front|back|hero|cutaway [focus] <node>, <node>
  animate explode|assemble|xray|solid|couriers|drafting[, ...]
  state <node>=<state> <node>=<state> ...
  flow <from>-><to> <state>
  flow <flowId> <state>
  callout <target> "Text" [info|warning|change] [cue <name>]
  tooltip <node> "Text for this scene"
  screen_preset space-arcade|orbital-dash|signal-maze|cartridge-art
  metric "Label" = <value> ["unit"] (<status>[, source: "..."])
  surface terminal|output|ui "Title"
    | first line the user sees
    | second line
  say:
    Spoken narration. <mark:cue-name/>A blank line starts a new paragraph.
```

Scene statements:

- `state` node states: `absent`, `normal`, `active`, `bottleneck`, `added`, `removed`, `muted`. States carry forward to the next scene. `added` becomes `normal` and `removed` becomes `absent` in the next scene unless you set them again.
- `flow` states: `hidden`, `idle`, `active`, `bottleneck`, `blocked`. A flow is hidden when either endpoint is absent.
- `callout` targets a node, a group, or a flow (`a->b`). A callout on an absent node gives `E_CALLOUT_ABSENT`. Use 4 callouts or fewer per scene.
- `tooltip` overrides the node description for this scene only. A tooltip on an unknown node gives `E_UNKNOWN_REF`. A tooltip on an absent node gives `E_CALLOUT_ABSENT`.
- `animate` sets the camera beats for the scene. `explode` and `assemble` set the layer spacing. `xray` and `solid` set the fill opacity. `couriers` and `drafting` set the visual style. The viewer applies these when the scene opens. The presenter can still change them with `E`, `X`, and `V`.
- `screen_preset` switches every live screen to that preset when the scene opens, for example to show a cartridge swap.
- `front`, `back`, `hero`, and `cutaway` camera presets suit the assembly stage. `hero` is a three-quarter front view. `cutaway` is an angled view of the exploded layers.
- `surface` pins the end-user view (12 lines or fewer). It stays visible when the layers explode.
- `say:` is the spoken script. Keep it at 120 words or fewer per scene. A single-line form is also valid: `say "Text."`.

## Cue marks

A cue mark is a named point in the spoken script. The syntax follows the `manim-voiceover` bookmark style:

```text
  callout emulator "ROM in, frames out" info cue loop
  say:
    <mark:loop/>The emulator reads the ROM and makes frames.
```

- Write `<mark:name/>` before the word where the cue starts. A name starts with a letter or a digit. It can contain letters, digits, `_`, `.`, and `-`.
- The compiler removes each mark from the captions and the script. It stores `cues[]` on the scene in `storyboard.json`. Each cue has `name`, `wordOffset` (the index of the next word), and `ratio` (`wordOffset` divided by the scene word count).
- A callout links to a cue when its `cue` option is the cue name, or when its target id is the cue name. In Playback mode, the viewer highlights the linked callout when narration reaches the cue.
- YAML plans use the same marks in the scene prose and `cue: name` on a callout.
- The `audio-manifest` export writes `<mark name="name"/>` into the SSML and gives each cue a time in seconds (`atSec`).

Cue errors:

| Code | Cause | Fix |
| --- | --- | --- |
| `E_CUE_SYNTAX` | A `<mark` tag does not match `<mark:name/>`. | Use `<mark:name/>` with a valid name. |
| `E_CUE_DUPLICATE` | Two marks in one scene have the same name. | Give each mark in a scene a different name. |
| `E_CUE_UNKNOWN` | A callout `cue` has no matching mark in the scene. | Add the mark to `say:` or remove the `cue` option. |

## Truthfulness rules

The lexicon uses the same rules as the YAML format:

- Each concrete metric value has a source.
- The `after` status must match the `claim` of each `phase after` scene.
- `status verified` requires `after verified`, and each `after` scene must claim `verified`.
- An unknown id in `state`, `flow`, `callout`, `tooltip`, or `camera focus` gives `E_UNKNOWN_REF`.
- A `part` or a `screen_preset` without `stage assembly` gives `E_PART_STAGE`.
- Screen parts with different `screen` presets give `E_PART_SCREEN_MIXED`. The viewer drives one live screen.

See the error table in `skills/mockitup-plan/SKILL.md` for each code and its fix.

## Export targets

```bash
mockitup export plan.md --format web            --out dist/web     # interactive Three.js site
mockitup export plan.md --format script         --out dist/script  # script.md + script.json cue sheet
mockitup export plan.md --format audio-manifest --out dist/audio   # SSML voiceover manifest + captions.vtt
mockitup export plan.md --format slides         --out dist/slides  # deck.pptx with speaker notes
mockitup export plan.md --format video          --out dist/video --render-frames  # frames + assemble.sh
mockitup export plan.md --format all            --out dist/all     # each target in its own folder
```

The `audio-manifest` and `video` targets also write `captions.vtt`, a WebVTT caption file. Each caption cue is one sentence. The time of each sentence is a share of the scene duration by its word count.

`--render-frames` requires Playwright and Chromium. `assemble.sh` requires `ffmpeg` at run time only.

## Full example

`examples/hammer-dsl/plan.md` is the `examples/hammer-drafting/plan.md` plan in the lexicon. It is 325 lines. The YAML version is 739 lines. Both compile to the same nodes, scene states, scripts, and warnings.
