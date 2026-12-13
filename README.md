# mockitup

`mockitup` converts a Markdown design plan into an interactive Three.js visual narrative. Use it to explain a system change to other engineers in a design meeting or as a recorded walkthrough.

`mockitup` is a lexicon and a compiler. You write the plan in a compact Mermaid-like block (```` ```mockitup ````). The compiler turns it into a site, a presenter script, a voiceover manifest, a PowerPoint deck, or a video plan.

```mockitup
world "Disk Cleanup CLI"
status planned
layer cli "CLI"
layer fs "File system"
actor user "User" @ cli
service scanner "Scanner" @ cli : "Walks the tree and sizes each folder"
storage disk "Disk" @ fs
user --> scanner : "scan ~/Downloads" control

scene scan "Scan the folder"
  phase before
  claim observed
  state scanner=active
  flow user->scanner active
  callout scanner "Read only: no file moves" info
  surface terminal "Terminal"
    | $ cleanup scan ~/Downloads
  say:
    The user runs a scan. The scanner reads the tree and moves nothing.
```

The block above is a fragment. A complete plan also has `before:`, `after:`, and `constraints:`. See [docs/LEXICON.md](docs/LEXICON.md) for the full grammar.

## The idea: Before, Sequence, After

A design plan often hides state changes in long text. `mockitup` shows the same plan as an ordered set of 3D scenes with callouts and a spoken script:

1. **Before:** the current system, its bottlenecks, and the evidence for them.
2. **Sequence:** the ordered changes and the state after each one.
3. **After:** the resulting system, labeled `PLANNED` (expected) or `VERIFIED` (measured with evidence).

The validator enforces honesty. Every scene declares a claim status. Every concrete metric needs a source. A metric without a source must use `[UNMEASURED]`. A plan cannot claim `verified` while any result is planned or unmeasured.

The CLI runs offline. It needs no API keys and makes no network calls.

## Install

Requires Node.js 20 or later.

```sh
git clone https://github.com/ridermw/mockitup.git
cd mockitup
npm install
npm run build
npm link            # puts "mockitup" on your PATH
```

If you do not want to link, run `node dist/cli.js <command>` from the repository root.

## CLI quickstart

```sh
mockitup init my-plan.md                    # copy the starter template (add --force to overwrite)
mockitup validate my-plan.md                # check the plan; exit code 1 on errors
mockitup validate my-plan.md --json         # machine-readable diagnostics
mockitup dev my-plan.md                     # serve the viewer on port 4173 and reload on edits
mockitup dev my-plan.md --port 5000         # use another port
mockitup build my-plan.md --out dist-site   # write a static bundle
mockitup export my-plan.md --format all --out dist-media   # write every export target
```

- `dev` keeps running when an edit breaks the plan. The browser shows an error overlay until the plan is valid again.
- `build` writes one self-contained `index.html` with inlined JS and CSS, a `storyboard.json`, and copies of referenced audio files in `audio/`.
- Each command reads a ```` ```mockitup ```` lexicon block or a YAML plan. The compiler detects the format.

## Export targets

`mockitup export <plan.md> --format <format> --out <dir>` writes one target. `--format all` writes each target to its own subfolder.

| Format | Output |
|---|---|
| `web` | The interactive Three.js site. Same output as `build`. |
| `script` | `script.md` and `script.json`: a presenter cue sheet with timings, callouts, metrics, and the spoken script. |
| `audio-manifest` | `audio-manifest.json`: per-scene SSML with `<mark name="..."/>` cue tags, cue times, timing, and target audio filenames for any text-to-speech engine. Also writes `captions.vtt` (WebVTT). |
| `slides` | `deck.pptx`: one slide per scene with phase badges, claim stamps, callouts, metrics, a constraints slide, and speaker notes. |
| `video` | `video-plan.json` (with cue times), `frames.txt`, `captions.vtt`, and `assemble.sh`. Add `--render-frames` to capture one PNG per scene with Playwright. `assemble.sh` needs `ffmpeg` only when you run it. |

If a `frames/` folder exists in the slides output folder, `deck.pptx` embeds those frames.

## Examples

| Plan | Description |
|---|---|
| [`examples/hammer-dsl/plan.md`](examples/hammer-dsl/plan.md) | The `hammer-drafting` plan in the ```` ```mockitup ```` lexicon: 325 lines instead of 739, with per-scene tooltips and `animate` camera beats. |
| [`examples/pocket-arcade-decompile/plan.md`](examples/pocket-arcade-decompile/plan.md) | "Pocket Arcade": a `stage assembly` reproduction of the Pocket Arcade cyanotype handheld. It has a live pixel screen on the console face, a clickable D-pad, A and B buttons, swappable cartridges, and a mainboard that explodes along Z. Six narrated scenes with `<mark:cue/>` voiceover marks. |
| [`examples/disk-cleanup-cli/plan.md`](examples/disk-cleanup-cli/plan.md) | Starter coding-session plan: a planned CLI that scans a disk, shows a dry-run report, and moves files to quarantine after confirmation. |
| [`examples/hammer-drafting/plan.md`](examples/hammer-drafting/plan.md) | "The Bitter Lesson Architecture": the 1-tool inner loop and evidence-gated outer loop of `ridermw/hammer`, in the Drafting style. |
| [`examples/hammer-couriers/plan.md`](examples/hammer-couriers/plan.md) | "Follow One Command": couriers trace one command through `ridermw/hammer`, from task intake to the adoption gate. |
| [`examples/hammer-specimen/plan.md`](examples/hammer-specimen/plan.md) | "Specimen on a Slab": a cutaway of three `ridermw/hammer` invariants: the archive rail, the empty tool rack with the MCP hose, and the reject shelf. |

The three `hammer` plans come from a read-only inspection of `ridermw/hammer`. They compare narrative approaches for the same repository.

Try one:

```sh
mockitup dev examples/disk-cleanup-cli/plan.md
```

## Viewer controls

| Key | Action |
|---|---|
| `ArrowRight`, `Space` | Next scene |
| `ArrowLeft` | Previous scene |
| `1` to `9` | Jump to scene |
| `P` | Toggle Presenter and Playback mode |
| `V` | Toggle visual style: Drafting or Couriers |
| `E` | Explode layers |
| `X` | X-Ray |
| `R` | Reset camera |
| `S` | Toggle script panel |
| `T` | Toggle Light and Dark theme |
| `U` | Show or hide the User View card |
| `W` | Cycle the visual world: paper-drafting, cyanotype-blueprint, studio-slate |
| `N`, `Shift+N` | Focus the next or previous node and show its tooltip |
| `I`, `J`, `K`, `L`, `Enter` | Assembly stage: steer the live screen and press A |
| `Escape` | Close drawers |

- **Presenter mode** shows the script panel, the baseline metrics, and the constraints.
- **Playback mode** shows captions and advances when the scene audio ends, or after `duration_sec`. It has a timeline scrubber and mute and volume controls.
- **Narration** (Playback mode) reads the walkthrough from start to finish. It plays the scene audio file when the plan has one. Otherwise it uses the browser voice (`speechSynthesis`). When the browser has no voice, playback continues on the scene timer with captions only. Add `narration=0` to the URL hash to start with the voice off.
- **Cue marks:** a `<mark:name/>` tag in the spoken script marks a point in the narration. When narration reaches the mark, the viewer highlights the linked callout and the caption shows a `cue: name` chip. See [`docs/LEXICON.md`](docs/LEXICON.md#cue-marks).
- The speed selector sets `0.5x`, `1x`, or `2x`. Pause freezes the simulation.
- The **User View** card shows what the end user sees in the current scene: the exact command, terminal output, file content, or UI text. It stays visible when you explode the layers.
- The **Baseline** strip starts collapsed as a summary chip. Expand it to see each `## Before` metric.
- **Node tooltips:** hover a node to see its description, current state, and incoming and outgoing flows. Click a node to pin the tooltip. Press `Escape` to close it.
- Planned items render dashed and translucent. Observed and verified items render solid. Bottlenecks and unmeasured items use an amber-rust accent.

## Plan additions: user surfaces and visual worlds

In the lexicon, use `theme <world>` and `surface <kind> "Title"`. In the YAML format, two optional keys extend the plan. Plans without them render as before.

**`design_language`** (frontmatter) picks the starting visual world:

| Value | Look |
|---|---|
| `paper-drafting` (default) | Warm paper, charcoal ink, emerald, cobalt, and rust accents |
| `cyanotype-blueprint` | Blueprint blue with drafted grid lines, white ink, mint, ice-cyan, and amber accents |
| `studio-slate` | Neutral slate, sharp contact shadows, verdigris, indigo, and vermilion accents |

**`user_surface`** (scene block) shows the end-user experience for that scene in the User View card:

```yaml
user_surface:
  kind: terminal                 # terminal | output | ui
  title: "Terminal: cleanup apply (planned)"
  lines:                         # 1 to 12 strings
    - "$ cleanup apply"
    - "[confirmation prompt: text not final]"
```

Use only commands, flags, paths, and output formats from a cited source. Write `[UNMEASURED]` for runtime values that nobody measured. All four example plans have a `user_surface` in each scene.

### Assembly stage: reproduce a physical product

Set `stage assembly` to build a product, such as a handheld console, from `part` primitives instead of a system diagram. Each part has a shape, a size, and a position. A part can carry a live `screen` and a click `action`:

```text
stage assembly
explode_axis z
layer display "Display & Bezel"
part screen "Live Screen" @ display shape screen size 1.9,1.7,0.06 at 0,0.9,0.2 screen space-arcade action btn:a
part dpad "D-Pad" @ display shape dpad size 0.7,0.7,0.14 at -0.8,-0.9,0.2 action dpad:up
```

Explode (`E`) moves the layers apart along `explode_axis`, with dashed guide rails. The live screen keeps running. Click a part with an action, or use the action bar, to steer the ship or swap the cartridge. Parts are nodes, so states, flows, callouts, tooltips, cue marks, and all truthfulness checks apply. See [`docs/LEXICON.md`](docs/LEXICON.md#assembly-stage-and-parts).

### Custom worlds with `impeccable`

To match a project's design system, run the `impeccable` design skill to produce a project `DESIGN.md`. Pick the closest `design_language` preset. Map the `DESIGN.md` color tokens to the preset roles: `canvas`, `ink`, `accent-ok` (verified and observed), `accent-plan` (planned), and `accent-risk` (bottleneck and unmeasured). The viewer renders only the three presets today. Custom palettes are future work.

## Agent skills

The repository includes two portable skills:

| Skill | Use it to |
|---|---|
| [`skills/mockitup-plan`](skills/mockitup-plan/SKILL.md) | Convert coding-session notes into a validated plan, then preview it. |
| [`skills/mockitup-repo`](skills/mockitup-repo/SKILL.md) | Inspect an existing repository (read only) and write a plan that explains why it exists, how it works, and how to use it. |

### Install the skills

GitHub Copilot CLI:

```sh
mkdir -p ~/.copilot/skills
ln -s "$PWD/skills/mockitup-plan" ~/.copilot/skills/mockitup-plan
ln -s "$PWD/skills/mockitup-repo" ~/.copilot/skills/mockitup-repo
```

Claude Code:

```sh
mkdir -p ~/.claude/skills
ln -s "$PWD/skills/mockitup-plan" ~/.claude/skills/mockitup-plan
ln -s "$PWD/skills/mockitup-repo" ~/.claude/skills/mockitup-repo
```

Use `cp -R` instead of `ln -s` if you want a fixed copy.

Codex and other harnesses: point the harness at `skills/<name>/SKILL.md`, or paste the file into the project instructions (for example `AGENTS.md`). Keep the `references/` folder next to the skill so the agent can read the template and checklist.

### Example prompts

`mockitup-plan`:

> Use the mockitup-plan skill. Turn the design notes in `notes/cache-rework.md` into a mockitup plan at `docs/cache-rework/plan.md`. Ask me about any missing baseline evidence. Validate it and start `mockitup dev`.

`mockitup-repo`:

> Use the mockitup-repo skill. Inspect `~/src/my-service` read only. Write the plan to `examples/my-service/plan.md` in mockitup. Explain why the service exists, how a request moves through it, and what I can run today. Validate it.

## Repository layout

```text
src/core/        plan parser, validator, storyboard compiler, layout
src/dsl/         mockitup lexicon: lexer, parser, desugarer
src/exporters/   export targets: web, script, audio-manifest, slides, video
src/cli/         mockitup command-line interface
src/viewer/      Three.js viewer
skills/          portable agent skills and their references
examples/        example plans
docs/            design specification and lexicon reference
scripts/         development scripts
test/            tests
DESIGN.md        visual design system
```

## Development

```sh
npm test                 # build, then run the Vitest suite
npm run typecheck        # TypeScript check
npm run verify:browser   # browser check of the built viewer
```

During development you can run the CLI from source: `npx tsx src/cli/index.ts validate <plan.md>`.

## Design documents

- [docs/LEXICON.md](docs/LEXICON.md): the ```` ```mockitup ```` lexicon grammar.
- [DESIGN.md](DESIGN.md): colors and visual worlds, typography, 3D vocabulary, controls, and accessibility rules.
- [Design specification](docs/superpowers/specs/2026-12-13-mockitup-design.md): plan contract, validation rules, architecture, and decisions.
