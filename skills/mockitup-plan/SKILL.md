---
name: mockitup-plan
description: Use this skill when a user wants to turn coding-session design notes or a rough plan into a validated mockitup plan.md that renders as a Before, Sequence, and After Three.js visual narrative.
---

# mockitup-plan

This skill converts design notes into a `plan.md` file that `mockitup` validates and renders. The output explains a system change in three states: Before, Sequence, and After.

Write the plan in the mockitup lexicon: one ```` ```mockitup ```` block, similar to a Mermaid diagram. The starter file is `references/plan-template-dsl.md`. It validates with 0 errors. Start from it. The full grammar is in `docs/LEXICON.md` in the mockitup repository.

The YAML format in `references/plan-template.md` is also supported. Both formats compile to the same storyboard and pass the same validator. Use YAML only when the user already has a YAML plan.

## Rules that do not change

1. Do not invent data. A number without a real source is a fabrication.
2. Do not show planned work as done. A planned result keeps the label `planned` until someone measures it.
3. Ask the user when a fact is missing. If the user does not know, write `[UNMEASURED]`.
4. Write in short, direct technical sentences. Use active voice. Do not use marketing words. Do not use em dashes.

## Workflow

### Step 1: Interview and gap check

Read the user's notes, plan file, or session transcript. Then check for these five prerequisites:

| Prerequisite | Question to ask if it is missing |
|---|---|
| Scope | What is inside the system boundary? What is explicitly out of scope? |
| Before | What is the current state? What fails, or what is slow? What evidence shows it? |
| Sequence | In what order do the changes happen? What appears, changes, or goes away at each step? |
| After | What is the expected end state? Which concrete check confirms it? |
| Constraints | Which risks, assumptions, trade-offs, and open questions apply? |

Ask targeted questions. Ask a few at a time. Do not guess an answer to fill a gap. If the user cannot answer a metric question, record the metric as `[UNMEASURED]`.

### Step 2: Enforce truthfulness

Assign each claim one status:

- `observed`: someone saw it in the current system. Use for Before facts.
- `planned`: the work is designed but not built or not measured.
- `verified`: the work is built and a check confirmed the result.

Apply these rules to every metric in `## Before` and in every scene:

- A metric with a concrete value needs a non-empty `source`. A good source names the tool, the machine or dataset, and the date. Example: `source: "df -h on dev laptop, 2026-12-10"`.
- A metric without a real source uses `value: "[UNMEASURED]"` and `status: unmeasured`. Do not add a `source` that you cannot name.
- Prefer `[UNMEASURED]` to an estimate. Do not round, extrapolate, or copy a number from an unrelated system.
- Set `overall_status: verified` only when the After status is `verified`, no `after` scene is `planned`, and no metric is `[UNMEASURED]`. The validator enforces this.

### Step 3: Author the plan

Copy `references/plan-template-dsl.md` to the destination, or run `mockitup init <path> --lexicon`. Then fill each part of the block. The YAML field names below are in parentheses.

Lexicon quick reference:

```text
world "Title"            status planned|observed|verified      theme paper-drafting|cyanotype-blueprint|studio-slate
layer <id> "Label"                                         (first layer = top tier)
<type> <id> "Label" @ <layer> [absent] : "Description"     (type: actor service compute storage queue)
group <id> "Label" { a, b }
<from> --> <to> : "Label" data|control|io|event
before: / after planned: / constraints:                   (verify "...", constraint "...", metric ...)
metric "Label" = 420 "ms" (observed, source: "where it was measured")
scene <id> "Title"
  phase before|transition|after
  claim observed|planned|verified
  camera focus a, b          animate explode, xray        state a=active b=added
  flow a->b active           callout a "Short text" change cue write
  tooltip a "Scene-specific detail"
  surface terminal "Title"
    | $ exact command
  say:
    Spoken script, 120 words or fewer. <mark:write/>A cue mark starts here.
```

1. **Layers.** Use two to four layers. In the lexicon, declare them top to bottom. In YAML, order them bottom to top (`order: 0` is the bottom). Examples: interface, services, data.
2. **Nodes.** Give each node a `type`: `compute`, `storage`, `service`, `queue`, or `actor`. Use one node for each real component. Write a one-line `description`.
3. **Future components.** Mark the node `absent` (YAML: `initial_state: absent`) on each node that does not exist yet. Absent nodes do not render in `before` scenes. Add them with `added` in a `transition` scene.
4. **Groups.** Use a group to frame related nodes, for example a subsystem. Keep members in one layer or in adjacent layers.
5. **Flows.** Add a flow for each real path of data, control, I/O, or events. Use `kind`: `data`, `control`, `io`, or `event`.
6. **Scenes.** Write at least one `before` scene and one `after` scene. Put `transition` scenes between them. Show one main change per scene.
7. **Callouts.** Use at most 4 callouts per scene. Keep each callout short, about 3 to 7 words.
8. **User surface.** Add a `user_surface` block to each scene. It shows what the end user sees in that scene: the exact command they type, the terminal output, a file or report, or UI text. See "User surfaces" below.
9. **Script.** Write the spoken script as prose below each scene block. Use at most 120 words per scene. Each paragraph becomes one caption in Playback mode.
10. **After.** Write the `mockitup-after` block. Its `status` must match the `claim_status` of every `after` scene. List concrete checks in `verification_criteria`: a command, an input, and an expected result.
11. **Constraints.** Write one bullet for each risk, assumption, trade-off, and unknown.
12. **Tooltips and camera beats.** Optional. Use `tooltip <node> "text"` to add a scene-specific detail to a node tooltip. Use `animate explode`, `xray`, or `couriers` to open a scene with a cutaway. The presenter can still change the view.
13. **Cue marks.** Optional. Put `<mark:name/>` in the script before the word where a visual beat starts. Link a callout to it with `cue name` (YAML: `cue: name`), or name the mark after the callout target id. In Playback mode, Narration highlights the callout when the voice reaches the mark. Captions and the script do not show the mark. The `audio-manifest` export writes it as an SSML `<mark name="name"/>` tag.
14. **Design language.** Optional. Set `design_language` in the frontmatter to pick the visual world. See "Design language" below.

### Step 4: Validate and fix

Run:

```sh
mockitup validate <plan.md>
```

If `mockitup` is not on the PATH, run `node <mockitup-repo>/dist/cli.js validate <plan.md>`.

Read each error. Fix it with the table below. Run validate again. Repeat until the result shows 0 errors. Do not remove `[UNMEASURED]` warnings by inventing values. These warnings are expected during design work.

Use `mockitup validate <plan.md> --json` when you need machine-readable output.

### Step 5: Launch the viewer

Run:

```sh
mockitup dev <plan.md>
```

The viewer opens on port 4173 by default. Use `--port <n>` to change it. The viewer reloads when the plan or an audio file changes. If an edit adds a validation error, the browser shows an error overlay and the server keeps running.

### Step 6: Iterate with the user

Ask the user to step through the scenes. Ask these questions:

- Does each scene show one change?
- Does any planned item look finished?
- Does each User View card show the real command or output for that scene?
- Is any number missing a source?
- Do the callouts overlap or hide a node?

Edit the plan, validate, and check the viewer again. When the user is satisfied, run `mockitup build <plan.md> --out <dir>` to write a static bundle.

### Step 7: Export media (optional)

Run `mockitup export <plan.md> --format <format> --out <dir>`:

- `web`: the static site.
- `script`: a presenter cue sheet (`script.md`, `script.json`).
- `audio-manifest`: per-scene SSML for a text-to-speech engine.
- `slides`: `deck.pptx` with speaker notes.
- `video`: a video plan. Add `--render-frames` to capture scene PNGs. Run the generated `assemble.sh` with `ffmpeg` to make an mp4.
- `all`: every target.

## User surfaces

A `user_surface` shows the end-user experience for one scene. The viewer shows it in a docked User View card. The card stays visible when the user explodes the 3D layers. Press `U` to show or hide it.

```yaml
user_surface:
  kind: output                   # terminal | output | ui
  title: "Dry-run report (planned)"
  lines:                         # 1 to 12 strings
    - "path | size | rule"
    - "[path] | [UNMEASURED] | [rule name]"
```

Pick `kind` honestly:

- `terminal`: a command that the user types, and its output.
- `output`: the content of a file, a log record, or a report.
- `ui`: text that a graphical interface shows.

Rules for truthful surfaces:

1. The surface must match what the scene narrates. A scene about a quarantine step shows the quarantine command, not the scan command.
2. Use only commands, flags, file paths, and output formats that a cited source states: the plan text, the README, the docs, or the source code. Do not invent a flag or an output format.
3. Write `[UNMEASURED]` for each runtime value that nobody measured: counts, sizes, tokens, context size, and times.
4. Use a placeholder such as `[path]` or `<session dir>` for values that change per run. Do not fill them with sample values that look real.
5. For a planned tool, label the surface as planned, for example `title: "Terminal: cleanup apply (planned)"`. If the plan does not fix a prompt or message text, write `[confirmation prompt: text not final]`.
6. Use a `#` comment line to explain a step. Keep comments short.

## Assembly stage (product reproduction)

Use `stage assembly` when the user wants to reproduce a physical or visual product, such as a handheld console, and not explain a system. Declare layers front to back. Declare each visible piece with `part <id> "Label" @ <layer> shape <shape> size w,h,d at x,y,z`. Add `screen <preset>` for a live pixel screen on the part face. Add `action <cmd>` to make the part clickable. Use `screen_preset` in a scene to swap the cartridge, and the `front`, `back`, `hero`, and `cutaway` camera presets. See `docs/LEXICON.md` and `examples/pocket-arcade-decompile/plan.md`.

Truthfulness still applies. State in the scope and the constraints that the plan is a visual reproduction. Name what it does not copy, for example a game emulator. Write `[UNMEASURED]` for runtime values that nobody measured.

## Design language

The optional frontmatter key `design_language` picks the visual world. The default is `paper-drafting`.

| Value | Look |
|---|---|
| `paper-drafting` | Warm paper canvas, charcoal ink, emerald, cobalt, and rust accents. |
| `cyanotype-blueprint` | Deep blue blueprint canvas with drafted grid lines, white ink, ice-cyan, amber, and mint accents. |
| `studio-slate` | Neutral slate canvas, sharp contact shadows, vermilion, verdigris, and indigo accents. |

The viewer key `W` cycles the worlds at run time. The key does not change the plan file.

### Custom visual worlds with `impeccable`

To match a project's own design system, pair `mockitup` with the `impeccable` design skill:

1. Run `impeccable` on the project to produce a `DESIGN.md` for that project.
2. Pick the preset in `design_language` that is closest to that `DESIGN.md`.
3. Map the `DESIGN.md` color tokens to the preset roles: `canvas`, `ink`, `accent-ok` (verified and observed), `accent-plan` (planned), and `accent-risk` (bottleneck and unmeasured).
4. Record the mapping in the plan's `## Constraints` or in the project `DESIGN.md`.

Today the viewer renders only the three presets. Custom palettes beyond the presets are future work. The mapping documents intent. It does not change the rendered colors.

## Narrative guidance

- **Before** states the current system and its problem. Use evidence. Use `claim_status: observed` for facts that someone saw.
- **Sequence** shows the changes in order. Each `transition` scene adds, changes, or removes a part of the system. Use `claim_status: planned` for work that is not built.
- **After** shows the resulting state. Label it `planned` until a check confirms it. Then label it `verified` and add sources for the metrics.
- Say "we plan to", "the design adds", or "this is expected" for planned work. Do not say "now runs" or "is faster" for planned work.
- Do not talk down to the audience. State facts and reasons.

## Quick schema reference (YAML format)

This section describes the YAML format. Each lexicon statement maps to one YAML field.

### Frontmatter

```yaml
---
mockitup: 1                      # required, must be 1
title: "System name"             # required
subtitle: "One line"             # optional
overall_status: planned          # observed | planned | verified
visual_style: drafting           # optional: drafting (default) | anthropomorphic
design_language: paper-drafting  # optional: paper-drafting (default) | cyanotype-blueprint | studio-slate
audio_base_path: ./audio         # optional, relative to plan.md
---
```

### Required sections (H2, in this order)

`## Scope`, `## Before`, `## Sequence`, `## After`, `## Constraints`.

### `## Scope`: one ```` ```yaml mockitup-system ```` block

```yaml
layers:  [{ id, label, order }]              # order: integer, 0 is the bottom
nodes:   [{ id, label, layer, type, initial_state?, position?, description? }]
groups:  [{ id, label, members: [node-id, ...] }]    # optional
flows:   [{ id, from, to, label, kind }]
```

- `type`: `compute | storage | service | queue | actor`
- `initial_state`: `normal` (default) or `absent`
- `position`: optional `[x, z]` in world units. Auto layout uses about 3.4 units between nodes. Keep explicit positions at least 2.2 units apart in one layer.
- `kind`: `data | control | io | event`
- A prose line that contains "Non-goals" starts a bullet list that the viewer shows as non-goals.

### `## Before`: optional ```` ```yaml mockitup-metrics ```` block

The block is a plain YAML list. Do not wrap it in a `metrics:` key.

```yaml
- { label: "Free disk space", value: "[UNMEASURED]", status: unmeasured }
- { label: "Build time", value: 42, unit: "s", status: observed, source: "CI run 1234, 2026-12-01" }
```

### `## Sequence`: one H3 per scene

The heading must use the form `### Scene N: Title`. Each scene has one ```` ```yaml mockitup-scene ```` block and prose below it.

```yaml
id: kebab-case-id                    # unique across scenes
phase: before                        # before | transition | after
claim_status: observed               # observed | planned | verified
duration_sec: 10                     # optional, default 10
audio: scene-01.mp3                  # optional
camera: { preset: overview, focus_nodes: [node-id] }   # preset: overview (default) | focus | isometric | top
node_states: { node-id: active }     # absent | normal | active | bottleneck | added | removed | muted
flow_states: { flow-id: active }     # hidden | idle | active | bottleneck | blocked
callouts:
  - { target: node-or-flow-or-group-id, text: "Short label", severity: info, cue: mark-name }   # severity: info (default) | warning | change; cue: optional
metrics:
  - { label: "...", value: "[UNMEASURED]", status: unmeasured }
user_surface:                        # optional
  kind: terminal                     # terminal | output | ui
  title: "Terminal: tool"
  lines: ["$ tool run", "Time: [UNMEASURED]"]   # 1 to 12 strings
```

### `## After`: one ```` ```yaml mockitup-after ```` block

```yaml
status: planned                      # observed | planned | verified
verification_criteria:
  - "Concrete check with an expected result"
```

### `## Constraints`

A bullet list. Each bullet is one risk, assumption, trade-off, or unknown.

### State rules

- **Node states are cumulative.** Scene 1 starts from each node's `initial_state`. Each later scene starts from the previous scene's states and applies its own `node_states`. An `added` node becomes `normal` in the next scene. A `removed` node becomes `absent` in the next scene. Set the state again to keep it.
- **Flow states are per scene.** Each flow is `idle` in each scene unless the scene sets it. A flow is `hidden` when one of its endpoints is `absent`. A state set on a hidden flow has no effect.
- **Callout targets** can be node, flow, or group ids. The target must be visible in that scene: not an absent node, not a hidden flow, not a group whose members are all absent.
- **Ids share one namespace.** A node, a flow, and a group cannot use the same id. Ids are lowercase kebab-case, for example `disk-scanner`.
- **Phases are ordered.** All `before` scenes come first, then `transition`, then `after`.
- **Objects are strict.** An unknown key is an error. Check spelling.

### YAML tips

- Quote strings that contain `:`, `#`, `[`, `{`, or a leading `*`.
- Quote values with leading zeros, for example `"0700"`. Quote `"[UNMEASURED]"`.
- Use two-space indentation. Do not use tabs.

## Error codes and fixes

| Code | Meaning | Fix |
|---|---|---|
| `E_FRONTMATTER_MISSING` | No `---` YAML block at the top. | Add frontmatter with `mockitup: 1`. |
| `E_SCHEMA_VERSION` | `mockitup` is missing or not 1. | Set `mockitup: 1`. |
| `E_FRONTMATTER_INVALID` | A frontmatter field is wrong or unknown. | Check `title`, `overall_status`, `visual_style`, `design_language`. Remove unknown keys. |
| `E_YAML_PARSE` | A YAML block does not parse. | Fix indentation and quoting on the reported line. |
| `E_SECTION_MISSING` | A required H2 section is missing. | Add the section with the exact title. |
| `E_SECTION_DUPLICATE` | An H2 section appears twice. | Merge them into one. |
| `E_SYSTEM_MISSING` | `## Scope` has no `mockitup-system` block. | Add a ```` ```yaml mockitup-system ```` block. |
| `E_SYSTEM_INVALID` | A field in the system block is wrong or unknown. | Check the field name and enum value on the reported line. |
| `E_SYSTEM_EMPTY` | `layers` or `nodes` is empty or missing. | Declare at least one layer and one node. |
| `E_GROUP_EMPTY` | A group has no members. | List at least one node id, or remove the group. |
| `E_BLOCK_DUPLICATE` | A section has two blocks of the same tag. | Keep one block. |
| `E_DUPLICATE_ID` | Two items use the same id. | Rename one. Node, flow, and group ids share one namespace. Scene ids must be unique. |
| `E_UNKNOWN_REF` | An id refers to nothing. | Fix the spelling, or declare the layer, node, flow, or group. |
| `E_METRICS_INVALID` | The Before metrics block is not a list of metrics. | Write a plain YAML list. Do not use a `metrics:` key. |
| `E_METRIC_SOURCE` | A concrete metric value has no source. | Add a real `source`, or use `"[UNMEASURED]"` with `status: unmeasured`. |
| `E_METRIC_UNMEASURED_STATUS` | `[UNMEASURED]` and `unmeasured` do not match. | Use both together, or neither. |
| `E_SCENE_HEADING` | An H3 in `## Sequence` is not `Scene N: Title`. | Rename the heading. |
| `E_SCENE_BLOCK_MISSING` | A scene has no `mockitup-scene` block. | Add the block. |
| `E_SCENE_INVALID` | A scene field is wrong or unknown. | Check the field name and enum value on the reported line. A `user_surface` needs `kind`, `title`, and 1 to 12 `lines`. |
| `E_SCENE_CLAIM_MISSING` | A scene has no `claim_status`. | Add `claim_status`. |
| `E_SCENE_CLAIM_INVALID` | `claim_status` is not a valid value. | Use `observed`, `planned`, or `verified`. |
| `E_SCENE_SCRIPT_EMPTY` | A scene has no prose script. | Write the spoken script below the block. |
| `E_SCENES_TOO_FEW` | Fewer than two scenes. | Add scenes. |
| `E_SCENE_PHASE_MISSING_BEFORE` | No `before` scene. | Add a `phase: before` scene first. |
| `E_SCENE_PHASE_MISSING_AFTER` | No `after` scene. | Add a `phase: after` scene last. |
| `E_SCENE_PHASE_ORDER` | Phases are out of order. | Order scenes as before, then transition, then after. |
| `E_CALLOUT_ABSENT` | A callout or tooltip targets an absent node, a hidden flow, or a group with no visible members. | Target a visible item, or make the target visible in that scene. |
| `E_CUE_SYNTAX` | A `<mark` tag in the script does not match `<mark:name/>`. | Use `<mark:name/>`. A name starts with a letter or digit and contains only letters, digits, `_`, `.`, and `-`. |
| `E_CUE_DUPLICATE` | Two marks in one scene have the same name. | Rename one mark. |
| `E_CUE_UNKNOWN` | A callout `cue` names a mark that is not in the scene script. | Add the mark or remove the `cue`. |
| `E_DSL_SYNTAX` | A lexicon line does not match the grammar, or the block has no closing fence. | Read the message. It names the expected token. Check `docs/LEXICON.md`. |
| `E_DSL_DUPLICATE` | The file has more than one ```` ```mockitup ```` block. | Keep one block per plan. |
| `E_AFTER_MISSING` | `## After` has no `mockitup-after` block. | Add the block. |
| `E_AFTER_INVALID` | A field in the After block is wrong or unknown. | Check `status` and `verification_criteria`. |
| `E_AFTER_CRITERIA_EMPTY` | `verification_criteria` is empty or missing. | List at least one concrete check. |
| `E_AFTER_STATUS_MISMATCH` | An `after` scene's `claim_status` differs from the After `status`. | Make them match. Do not upgrade to `verified` without evidence. |
| `E_OVERALL_VERIFIED` | `overall_status: verified` while some result is planned or unmeasured. | Set `overall_status: planned`, or verify and measure every result. |
| `E_PART_SPEC` | A `part` node has no part block, or a part block is on another node type. | Give each `part` a shape, a size, and a position. Use `type: part` for nodes with a part block. |
| `E_PART_STAGE` | A `part` or a `screen_preset` is in a plan without `stage: assembly`. | Add `stage assembly` (lexicon) or `stage: assembly` (frontmatter). |
| `E_PART_SCREEN_MIXED` | Two screen parts use different `screen` presets. | Use one preset on every screen part. Switch presets per scene with `screen_preset`. |
| `E_FILE_NOT_FOUND` | The CLI cannot find the plan file. | Check the path. |

| Warning | Meaning | Action |
|---|---|---|
| `W_UNMEASURED` | A metric is `[UNMEASURED]`. | Expected during design. Measure it before you claim a result. |
| `W_SCRIPT_LONG` | A scene script has more than 120 words. | Shorten it or split the scene. |
| `W_CALLOUTS_MANY` | A scene has more than 4 callouts. | Remove or merge callouts. |
| `W_AUDIO_MISSING` | A scene audio file is not on disk. | Add the file or remove `audio`. Playback uses `duration_sec`. |
| `W_FLOW_OVERRIDE_IGNORED` | A state is set on a flow whose endpoint is absent. | Remove the override or make both endpoints visible. |
| `W_GROUP_LAYERS` | A group spans non-adjacent layers. | Split the group or move members. |
| `W_SCENE_NUMBER` | A heading number does not match the scene position. | Renumber the headings. |
| `W_CONSTRAINTS_EMPTY` | `## Constraints` has no bullets. | Add bullets. |
| `W_POSITION_OVERLAP` | Two explicit positions in one layer are too close. | Move them at least 2.2 units apart, or remove `position`. |
