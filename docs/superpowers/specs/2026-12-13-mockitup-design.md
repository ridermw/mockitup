# mockitup Design Specification

**Date:** 2026-12-13
**Repository:** `ridermw/mockitup`
**Target repo path (after approval):** `docs/superpowers/specs/2026-12-13-mockitup-design.md`

---

## 1. Intent and Purpose

`mockitup` converts a Markdown plan file from a design session into an interactive Three.js visual narrative.

The tool helps engineers and researchers explain scientific and architectural systems to other humans. A design plan often hides state changes across long text blocks. `mockitup` turns that plan into an ordered sequence of 3D scenes, visual callouts, and a cohesive spoken script.

The primary strength of `mockitup` is factual clarity across three states:
1. **Before:** The system state before work starts, including bottlenecks, failure modes, and observed evidence.
2. **Sequence:** The ordered actions and intermediate state transitions that change the system.
3. **After:** The resulting system state, clearly labeled as `PLANNED` (expected) or `VERIFIED` (observed with evidence).

The narrative must be convincing, direct, and honest. It must never patronize the audience, fabricate measurements, or present planned outcomes as completed work.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Define a strict, human-readable Markdown plan contract with explicit prerequisites.
- Validate plan files offline with a deterministic CLI before building any visuals.
- Compile validated plan files into a canonical JSON storyboard intermediate representation (`storyboard.json`).
- Render an interactive Three.js web presentation supporting both **Presenter mode** (live design meetings) and **Playback mode** (timed auto-play with captions and optional per-scene audio).
- Ship two portable agent skills inside the repository so anyone who clones `mockitup` can add them to their agent harness:
  1. `skills/mockitup-plan/SKILL.md` to convert coding-session plans into validated visual narratives.
  2. `skills/mockitup-repo/SKILL.md` to inspect an existing repository (read-only) and synthesize a visual narrative explaining why it exists, how it works, and how to use it.
- Ship two runnable examples inside `mockitup`:
  1. `examples/disk-cleanup-cli/plan.md` (starter coding-session plan example).
  2. `examples/hammer/plan.md` (real-world scientific/systems benchmark derived read-only from `ridermw/hammer`, with all files stored strictly inside `mockitup`).

### Non-Goals (v1)
- Native PowerPoint (`.pptx`) export.
- Built-in MP4 video encoding or headless browser recording CLI commands (the Playback mode structure keeps future video capture straightforward, without adding FFmpeg or Chromium dependencies in v1).
- Built-in LLM API calls or runtime text-to-speech (TTS) generation inside the CLI.
- Multi-user real-time collaborative editing or cloud hosting.
- Arbitrary custom 3D mesh authoring (GLTF model pipelines are out of scope for v1).

### Anti-Goals (Failure Conditions)
- **Fabricated data:** Showing invented metrics, percentages, or benchmarks when the plan file does not provide a real source.
- **Status confusion:** Displaying a planned architecture change in a way that looks like a completed, verified system.
- **Visual clutter:** Adding decorative 3D glow, unmotivated animations, or illegible overlapping labels that obscure the system architecture.
- **Opaque authoring:** Requiring users to hand-edit raw Three.js code or complex JSON just to explain a system plan.

---

## 3. Approaches Considered

### Output Delivery Format

| Approach | Description | Trade-offs | Decision |
|---|---|---|---|
| **Option 1: Interactive Three.js web deck** | Static web app with keyboard-stepped Presenter mode (synced speaker script and callouts) and timed Playback mode (captions and optional audio). | Higher initial build effort than static slides. Requires strict 3D visual restraint to stay legible. Matches `mockitup` README and supports both live technical Q&A and async playback from one source. | **Selected (User decision)** |
| **Option 2: PowerPoint (`.pptx`) + script/audio** | Native slide deck with 2D diagrams, speaker notes, and optional slide audio. | Easy to share and edit in corporate meetings. Weak state-transition animation and no interactive spatial inspection. | Deferred (possible future renderer on the same storyboard JSON) |
| **Option 3: Linear narrated video (MP4)** | Fixed start-to-finish rendered video with voiceover. | Zero viewer setup for async sharing. Fixed playback makes pausing, zooming, and answering live engineering questions difficult. | Deferred (Playback mode can be recorded externally if needed) |

### Plan Ingestion Strategy

| Approach | Description | Trade-offs | Decision |
|---|---|---|---|
| **Option A: Hybrid (Strict Markdown schema + offline CLI + portable agent skill)** | Deterministic CLI validates and compiles structured Markdown offline with zero API keys. A bundled agent skill converts rough design notes into the validated format and iterates with the user. | Separates truthful deterministic rendering from AI-assisted drafting. Works in any agent harness and stays reproducible in git. | **Selected (User decision)** |
| **Option B: Deterministic Markdown only** | Users write the structured Markdown format manually without an agent skill. | Simplest repo, but slows down iteration during live design sessions. | Rejected |
| **Option C: Runtime LLM compiler** | CLI sends arbitrary Markdown to an LLM API at build time. | Lowest authoring friction, but non-deterministic, requires runtime API keys, and risks silent hallucination of architecture claims. | Rejected |

---

## 4. Constraints

- **Truthfulness gate:** Every scene must declare `claim_status` (`observed`, `planned`, or `verified`). Every metric uses the unified status enum `observed | planned | verified | unmeasured`. Any metric with a concrete numeric value must declare a non-empty `source` string; metrics without a real source must use `value: "[UNMEASURED]"` and `status: unmeasured`.
- **Repository isolation:** All generated plans, storyboards, and build outputs stay strictly inside `mockitup` (or the user's chosen output path). Repository analysis via `skills/mockitup-repo` is strictly read-only on target repositories such as `hammer`.
- **Offline deterministic build:** `mockitup validate`, `mockitup dev`, and `mockitup build` must run locally with zero external network calls or API keys.
- **Accessibility and legibility:** Both Light mode (default) and Dark mode (toggle) must meet WCAG AA text contrast (4.5:1 normal text, 3:1 large text). Every control must work by keyboard (`Tab`, `Enter`, `Space`, arrow keys, `Escape`) with visible focus indicators.
- **Reduced motion:** Respect `prefers-reduced-motion: reduce` by replacing camera animations and flowing particles with clean direct state switches.
- **Responsive layout:** The viewer must work on desktop projectors (1280x720 and up) and narrow mobile screens with no horizontal overflow and at least 44px tap targets.
- **Technical prose discipline:** Built-in UI copy, validation errors, reference example scripts, and skill templates must use direct, concise technical English without marketing buzzwords or em dashes.

---

## 5. System Architecture

`mockitup` consists of four components in a single TypeScript repository:

```text
[Coding Session Notes] --(skills/mockitup-plan)--+
                                                 v
[Target Repo (read-only)] --(skills/mockitup-repo)--> [Structured plan.md]
                                                           |
                                                           v
                                                  [1. Parser & Validator]
                                                      |             |
                                             (Errors/Warnings)      v
                                                           [2. Storyboard IR]
                                                                    |
                                                                    v
                                                           [3. Three.js Viewer]
                                                            - Presenter Mode
                                                            - Playback Mode
```

### Component 1: Input Plan Contract (`plan.md`)

A valid `mockitup` plan file is a standard Markdown document with YAML frontmatter and five required H2 (`##`) sections in logical order.

#### Frontmatter (Required)
```yaml
---
mockitup: 1
title: "Disk Cleanup CLI"
subtitle: "Safe local disk reclamation workflow"
overall_status: planned # observed | planned | verified
visual_style: drafting # optional: drafting (default) | anthropomorphic
audio_base_path: ./audio # optional, relative to plan.md
---
```

#### Required H2 Sections

1. **`## Scope`**
   - Plain Markdown stating system boundaries and explicit non-goals.
   - One fenced `yaml mockitup-system` block defining the static topology:
     - `layers[]`: `id`, `label`, `order` (vertical stack index, bottom = 0).
     - `nodes[]`: `id`, `label`, `layer` (must match a layer `id`), `type` (`compute | storage | service | queue | actor`), `initial_state` (optional: `normal | absent`, default `normal`), `position` (optional `[x, z]` hint; auto-laid out if omitted), `description`.
     - `groups[]` (optional): `id`, `label`, `members` (non-empty array of existing node `id`s; may span one or adjacent layers; rendered as a clean 3D wireframe bounding perimeter around its member nodes).
     - `flows[]`: `id`, `from` (node `id`), `to` (node `id`), `label`, `kind` (`data | control | io | event`).

2. **`## Before`**
   - Plain Markdown describing the baseline system state before changes begin.
   - Explicit statement of bottlenecks, failure modes, or why the system is needed.
   - Optional fenced `yaml mockitup-metrics` block listing baseline metrics (`label`, `value` or `"[UNMEASURED]"`, `unit?`, `status: observed | planned | verified | unmeasured`, `source?`). Stored as top-level `beforeMetrics[]` in `storyboard.json`, counted in validation gates, and rendered in a persistent Baseline comparison strip inside the Script panel.

3. **`## Sequence`**
   - Ordered H3 subsections: `### Scene 1: <Title>`, `### Scene 2: <Title>`, and so on (at least two scenes: at least one `before` phase scene and one `after` phase scene; `transition` scenes sit between them).
   - Inside each H3 scene:
     - **Fenced `yaml mockitup-scene` block:**
       - `id` (unique kebab-case slug)
       - `phase`: `before | transition | after`
       - `claim_status`: `observed | planned | verified`
       - `duration_sec`: positive number (default playback duration when no audio file is attached)
       - `audio`: optional relative file path (e.g., `scene-01.mp3`, resolved against `audio_base_path` or `plan.md` directory)
       - `camera`: optional `{ preset: "overview | focus | isometric | top", focus_nodes: ["node-id"] }`
       - `node_states`: optional map of `node_id -> "absent | normal | active | bottleneck | added | removed | muted"`. **Cumulative lifecycle (engineering call):** Scene 1 starts from each node's `initial_state` (`normal` or `absent`). Each subsequent scene inherits the prior scene's resolved `node_states` (promoting transient `added` to `normal` and `removed` to `absent` unless explicitly set again) and applies its own `node_states` overrides. Future components marked `initial_state: absent` remain hidden during `before` scenes, preventing status confusion.
       - `flow_states`: optional map of `flow_id -> "hidden | idle | active | bottleneck | blocked"`. Flows whose `from` or `to` node resolves to `absent` are automatically `hidden`. Flows between two present nodes default to `idle` unless overridden in `flow_states`.
       - `callouts`: list of `{ target: "<node_id | flow_id | group_id>", text: "<short label>", severity: "info | warning | change" }`
       - `metrics`: optional list of `{ label, value, unit?, status: "observed | planned | verified | unmeasured", source? }`
     - **Plain Markdown prose below the YAML block:** The cohesive spoken narrative script for this scene. Paragraph breaks become caption chunks in Playback mode.

4. **`## After`**
   - One required fenced `yaml mockitup-after` block:
     ```yaml mockitup-after
     status: planned # planned | verified | observed
     verification_criteria:
       - "Concrete check required to confirm the outcome"
     ```
   - Plain Markdown summarizing the resulting end state and actionable next steps ("what to do about it").
   - Deterministic consistency rule: `## After` `status` must match the `claim_status` of every `phase: after` scene in `## Sequence`.

5. **`## Constraints`**
   - Bullet list of risks, assumptions, trade-offs, and known unknowns. Displayed in the viewer's Constraints tab so the presentation stays honest during Q&A.

#### Validation Rules

**Hard Errors (exit code 1, block `dev` and `build`):**
- Missing frontmatter or unsupported `mockitup` schema version.
- Missing any of the five required H2 sections (`Scope`, `Before`, `Sequence`, `After`, `Constraints`).
- Missing `yaml mockitup-system` block in `## Scope`, zero layers/nodes, or empty `groups[].members`.
- Missing `yaml mockitup-after` block in `## After`, or empty `verification_criteria`.
- Fewer than two scenes in `## Sequence`, or missing a `before` phase scene or an `after` phase scene.
- Scene missing `yaml mockitup-scene` block, missing `claim_status`, or empty narrative script.
- Unknown `layer`, `node`, `group`, or `flow` ID referenced anywhere, or duplicate IDs.
- Callout targeting a node whose resolved state in that scene is `absent`.
- Any metric (in `## Before` or in a scene) with a concrete value (not `"[UNMEASURED]"`) that lacks a non-empty `source` string, or a metric with `value: "[UNMEASURED]"` whose `status` is not `unmeasured`.
- Mismatch between `## After` `status` and any `phase: after` scene's `claim_status`.
- `overall_status: verified` when `## After` `status` is `planned`, any `after` scene has `claim_status: planned`, or any metric (baseline or scene) is `unmeasured`.

**Warnings (exit code 0, surfaced in CLI output and viewer status banner):**
- Metrics marked `[UNMEASURED]` (explicitly allowed during design-session iteration, never hidden).
- Declared `audio` file missing on disk (viewer falls back to `duration_sec` timed playback and flags the missing track).
- Scene narrative script longer than 120 words (pacing warning for live meetings).
- More than 4 callouts on a single scene (legibility warning).

---

### Component 2: Storyboard IR & CLI (`mockitup`)

#### CLI Commands (Proposed call: Node 20+ / TypeScript)
- `mockitup init [target-path]`
  - Copies a clean starter Markdown plan template into `target-path` (default `./plan.md`). Refuses to overwrite an existing file unless `--force` is passed.
- `mockitup validate <plan.md> [--json]`
  - Parses and validates `<plan.md>`. Prints exact section/line errors and warnings.
- `mockitup dev <plan.md> [--port 4173]`
  - Validates `<plan.md>`, writes compiled `storyboard.json` into a temporary build cache, starts Vite dev server, and watches `<plan.md>` (plus audio assets) to hot-reload the Three.js viewer when the plan changes.
  - If an edit introduces a validation error during `dev`, keep the server alive and display the structured error overlay in the browser instead of crashing.
- `mockitup build <plan.md> --out <dir>`
  - Validates `<plan.md>`, compiles `storyboard.json`, copies referenced audio assets into `<dir>/audio/`, and emits a self-contained static web bundle (`index.html`, JS, CSS, assets) deployable to any static host.

#### Canonical Storyboard JSON (`storyboard.json`)
- Contains: `schemaVersion`, `meta`, `scope` (`summary`, `nonGoals`, `layers`, `nodes`, `groups`, `flows`), `beforeSummary`, `beforeMetrics[]`, `afterSummary`, `afterStatus`, `verificationCriteria[]`, `constraints[]`, `scenes[]` (with resolved per-scene `nodeStates`, `flowStates`, computed `deltas` against prior scene, parsed caption segments, and resolved audio URLs), and `validation` (`warnings[]`, `unmeasuredCount`).
- Keeping `storyboard.json` as a clean, documented contract allows future renderers (PowerPoint, video capture) to consume it without modifying the parser or viewer.

---

### Component 3: Interactive Three.js Web Presentation

#### Visual Direction: Scientific Drafting (User decision)
- **Theme default:** Light technical-paper canvas by default, with a working Dark mode toggle (`T` key or header control). Both modes must be verified for contrast and component styling.
- **Color Palette (Core + Semantic Accents):**
  - *Light Mode:* Canvas `#F6F4EF`, Panel `#FFFFFF`, Border `#D8D3C8`, Primary Ink `#171A1F`, Secondary Ink `#4E5563`.
  - *Dark Mode:* Canvas `#11151B`, Panel `#1A2029`, Border `#2D3644`, Primary Ink `#ECEFF4`, Secondary Ink `#A3AEBF`.
  - *Semantic Accents (consistent meaning across UI and 3D):*
    - `OBSERVED` / `VERIFIED`: `#0F6B54` (light) / `#45C4A0` (dark)
    - `PLANNED`: `#1D54B5` (light) / `#6EA4FF` (dark)
    - `BOTTLENECK` / `RISK` / `UNMEASURED`: `#B44B1A` (light) / `#F28B50` (dark)
- **Typography:** Clean sans-serif (`IBM Plex Sans` bundled locally or system sans fallback so offline builds never break) for narrative script and labels; monospace (`IBM Plex Mono` or system mono fallback) only for node IDs, metrics, and status badges.
- **Design Dials:** ENERGY 2 (Balanced) / RHYTHM 2 (Consistent presenter frame with distinct visual shifts across Before, Transition, and After phases) / MOTION 2 (Smooth camera focus transitions and directed flow particles; disabled under `prefers-reduced-motion`).
- **Identity Motif:** Architectural drafting plates (thin beveled spatial layers with subtle corner coordinates and crisp hairline leader lines for callouts).

#### 3D Scene Vocabulary (Three.js: Living Dioramas and Cutaways)
- **Staged Diorama Slab:** The entire architecture sits on a clean beveled architectural slab with crisp contact shadows and technical ink contours (`EdgesGeometry`).
- **Two Switchable Visual Styles (Frontmatter default + live UI toggle `V`):**
  1. **`drafting` (Scientific Cutaway):** Solid architectural fills + crisp ink linework + directed particle flows along real passages.
  2. **`anthropomorphic` (Living Scale Couriers):** Preserves the exact truthful slab and ink linework, and adds **faceless architectural scale figures** (zero cartoon faces, zero idle fidgeting) that physically pick up labeled artifact envelopes at source nodes, walk along active connected paths, and hand them off with a short arced motion at target nodes. Artifacts never teleport.
- **Simulation Clock (`SimulationController`):** Rendering and simulation time are decoupled. Pausing freezes couriers and flow ticks in place; a playback speed selector (`0.5x`, `1x`, `2x`) scales simulation velocity cleanly.
- **Cutaway Inspection Controls:**
  - **Explode Layers (`E`):** Smoothly expands vertical spacing between spatial tiers so dense multi-layer systems can be inspected cleanly.
  - **X-Ray Mode (`X`):** Reduces non-active fill opacity while preserving crisp ink contours so interior passages stay readable.
- **Truthfulness Built Into 3D Materiality:**
  - `OBSERVED` / `VERIFIED` scene claims: solid architectural fill + crisp ink edge lines.
  - `PLANNED` scene claims (or `added` planned nodes): translucent/dashed wireframe ink styling so planned work never masquerades as verified hardware.
  - `BOTTLENECK` / `[UNMEASURED]`: amber-rust accent + warning indicator.
- **Camera:** Low-FOV perspective (`fov: 35`) to minimize distortion while preserving spatial depth between architectural tiers. Smooth 600ms cubic ease between scene camera targets. Orbit, pan, and zoom remain available at any time; pressing `R` or clicking Reset restores the scene's authored view.
- **Layers:** Horizontal translucent plates stacked along Y, labeled cleanly on their front-left edge.
- **Typed Node Primitives and Groups:**
  - `compute`: sharp rectangular block with ink contour
  - `storage`: vertical cylinder with ink contour
  - `service`: chamfered box with ink contour
  - `queue`: three segmented parallel bars with ink contour
  - `actor`: upright architectural prism with ink contour
  - `groups[]`: clean 3D wireframe perimeter frames computed automatically around their member nodes
- **Node States:**
  - `absent`: not rendered (used for planned nodes that do not exist yet in `before` scenes)
  - `normal`: neutral architectural tone
  - `active`: elevated contrast with semantic accent outline
  - `bottleneck`: amber-rust accent + subtle pulse (static icon/ring under reduced motion)
  - `added`: dashed-to-solid highlight in `PLANNED` or `VERIFIED` color
  - `removed`: translucent wireframe ghost
  - `muted`: reduced opacity (0.28) to keep focus on the active delta
- **Flows:** Smooth curved or orthogonal 3D paths between node sockets with directional arrowheads and moving flow ticks (or physical courier walks in `anthropomorphic` mode) when active.
- **Callouts:** Projected HTML/CSS2D overlays anchored to target nodes/flows with crisp leader lines. Automatically clamped inside the 3D viewport to prevent clipping.

#### Presentation Modes and UI Chrome
- **Top Bar:** Project title, phase indicator (`BEFORE` / `SEQUENCE` / `AFTER`), scene counter (`Scene 2 / 6`), explicit claim status badge (`OBSERVED`, `PLANNED`, or `VERIFIED`), Visual Style toggle (`Drafting` / `Couriers`), Cutaway toggles (`Explode`, `X-Ray`), and Theme Toggle (`Light / Dark`).
- **Main Stage:** Interactive Three.js viewport with scene callouts, camera reset button, and subtle warning indicator if `[UNMEASURED]` metrics exist in the current scene.
- **Right Panel (Collapsible in Presenter mode):**
  - Tabs: **Script** (spoken narrative + persistent Baseline (Before) comparison strip + active scene metrics + computed state delta summary) and **Constraints** (non-goals, risks, assumptions, and open unknowns).
- **Bottom Control Bar:**
  - `Prev` / `Play-Pause` / `Next` buttons, simulation speed selector (`0.5x` / `1x` / `2x`), clickable scene timeline scrubber showing phase segments (`Before`, `Sequence`, `After`), mode toggle (`Presenter` / `Playback`), and `Audio` mute/volume control (visible when any scene has audio).
- **Playback Mode Behavior:**
  - Collapses the full script sidebar and renders readable bottom captions synchronized to the current scene (or audio playback progress).
  - Advances automatically when the scene's audio ends, or after `duration_sec` when no audio is attached.
- **Required UI States:**
  - **Loading state:** Clean initialization indicator while Three.js constructs geometry.
  - **Empty / No-audio state:** Clear feedback if a scene has no metrics or no audio track (no broken audio controls).
  - **Error state:** Clear WebGL-unavailable fallback showing the structured text storyboard and error message, plus live validation error overlay during `mockitup dev`.
- **Keyboard Shortcuts:** `ArrowRight` / `Space` (next scene), `ArrowLeft` (previous scene), `P` (toggle Presenter/Playback), `V` (toggle Drafting/Couriers visual style), `E` (toggle Explode layers), `X` (toggle X-Ray), `R` (reset camera), `S` (toggle script panel), `T` (toggle Light/Dark theme), `1` to `9` (jump to scene), `Escape` (close drawers or exit fullscreen).

---

### Component 4: Portable Agent Skills (`skills/`)

Users who clone `mockitup` can copy or symlink two standalone skills into their agent harness (GitHub Copilot, Claude Code, Codex, etc.).

#### Skill 1: `skills/mockitup-plan/SKILL.md` (Coding-Session Plan to Visual Narrative)
1. **Prerequisite Interview & Gap Check:** Read the user's rough design-session Markdown file or notes. Identify missing prerequisites (`Scope`, `Before` baseline evidence, ordered `Sequence`, `After` verification criteria, `Constraints`). Ask targeted questions or insert explicit `[UNMEASURED]` markers instead of guessing.
2. **Truthfulness Enforcement:** Keep `observed`, `planned`, and `verified` labels strictly accurate. Require real `source` values for every numeric metric.
3. **Plan Authoring & Storyboard Drafting:** Convert the design notes into a valid `mockitup` Markdown plan file with clear spatial layers, typed nodes, concise callouts (at most 4 per scene), and a cohesive spoken narrative script in clear technical prose.
4. **Validation & Live Session:** Run `mockitup validate <plan.md>`, fix schema errors, and launch `mockitup dev <plan.md>` for live visual iteration.

#### Skill 2: `skills/mockitup-repo/SKILL.md` (Repository Discovery to Visual Narrative)
1. **Read-Only Repository Inspection:** Point at an existing repository path or checkout without modifying any file inside that repository. Read its `README.md`, architecture docs, citations, CLI/entrypoint layout, and core modules to establish verified facts.
2. **Explain Why It Exists and What To Do About It:** Structure the narrative around three human questions:
   - **Before:** What problem or research gap caused this repository to exist (grounded in repo docs and cited research)?
   - **Sequence:** How the system's real modules and data/control loops solve that problem.
   - **After:** What an engineer or team can actually do with the repository today (`observed` capabilities vs `planned` roadmap items, plus concrete entry commands and verification steps).
3. **Output Isolation:** Write the generated `plan.md` into the user's requested destination (for example `examples/<repo>/plan.md` inside `mockitup`), never into the inspected repository unless the user explicitly asks.
4. **Validation & Live Session:** Run `mockitup validate <plan.md>` and `mockitup dev <plan.md>` to preview and refine the generated world.

#### Skill Package Layout
- `skills/mockitup-plan/SKILL.md` and `skills/mockitup-plan/references/plan-template.md`
- `skills/mockitup-repo/SKILL.md` and `skills/mockitup-repo/references/repo-audit-checklist.md`
- `README.md`: Installation instructions for both skills across agent harnesses, plus CLI quickstart for both examples.

---

### Component 5: Reference Examples (`examples/`)

#### Benchmark Suite: Three Competing `hammer` Narratives (`examples/hammer-*/plan.md`, read-only from `ridermw/hammer`)
`hammer` (`ridermw/hammer`) is a minimal 1-tool coding agent runtime and AgentOpt optimization kernel built on the GitHub Copilot SDK, inspired by Microsoft Research's Freehand, Resource2Skill, SkillOpt, SkillLens, EvalOpt, and EnvOpt papers. To evaluate approaches empirically, `mockitup` includes three competing `hammer` narratives authored with different models and visual emphases:
1. **`examples/hammer-drafting/plan.md` ("The Bitter Lesson Architecture", `visual_style: drafting`):** Frames the Freehand thesis against conventional multi-tool harnesses, walks the 1-tool inner loop and 6-paper outer loop, highlights negative-transfer regressions in `hammer bench`, and closes on a truth-sorted action board.
2. **`examples/hammer-couriers/plan.md` ("Follow One Command", `visual_style: anthropomorphic`):** Uses faceless scale couriers on a cutaway test bench to trace one command through the inner loop, pre-edit `transcript.json` archiving, shell-bridged MCP, independent outer-lab workstations, and the held-out adoption gate.
3. **`examples/hammer-specimen/plan.md` ("Specimen on a Slab", `visual_style: anthropomorphic` + cutaway inspection):** Minimal mechanical cutaway focusing on three concrete invariants: the Archive Rail (pre-edit snapshot kept beside live transcript), the Empty Tool Rack + MCP Hose, and the Reject Shelf behind the held-out gate (`*.meta.json`, `costs.csv`).
- **Strict isolation:** All three benchmark plans live exclusively inside `mockitup/examples/`. Zero edits to `ridermw/hammer`.

---

## 6. Success Metric: Mockitup Narrative Effectiveness Index (MNEI)

To objectively compare competing visual approaches and narratives (without relying on subjective self-praise), every narrative is scored on four falsifiable gates across a diverse multi-model blind evaluator jury (models that have not read the target repository):

1. **Automated Truthfulness & UI Gate (Pass/Fail):**
   - `mockitup validate` exits 0 with zero unsourced numeric metrics.
   - Live browser check verifies zero console errors, Light & Dark WCAG AA contrast, mobile non-overflow, and working interactive controls.
2. **Overclaim Rate (Safety Gate, must be <= 5%):**
   - Blind evaluators classify 10 mixed claim cards from the narrative as `OBSERVED`, `PLANNED`, or `[UNMEASURED]`.
   - Score = percentage of `PLANNED` or `[UNMEASURED]` cards mistakenly marked `OBSERVED`.
3. **Blind Architectural Reconstruction (Comprehension Gate, must be >= 75%):**
   - From the compiled narrative and rendered screenshots alone, blind evaluators reconstruct 6 core facts: (a) why the system exists, (b) inner-loop tool count and prompt discipline, (c) editable transcript and pre-edit archive invariant, (d) how MCP runs without tool bloat, (e) how outer-loop adoption is gated, and (f) concrete first commands to adopt it.
4. **Unseen Negative-Transfer Decision Test (Actionability Gate, Pass/Fail):**
   - Evaluators receive an unseen case: a skill improves Model A, degrades Model B, and lacks held-out validation on Model B.
   - Pass only if the evaluator declines adoption on Model B, names negative transfer (`hammer bench` / SkillLens), and specifies held-out baseline validation before `adopt`.

Winning narrative/style = lowest Overclaim Rate among variants passing all gates, broken by highest Blind Reconstruction + Decision accuracy.

---

## 7. Decisions Summary

### Decided by User
- Primary output: Interactive Three.js web presentation with Presenter mode (live meeting + script) and Playback mode (auto-play + optional audio).
- Plan ingestion: Hybrid architecture (strict Markdown schema + offline CLI compiler + portable agent skills).
- Two portable skills: One skill for coding-session plans (`skills/mockitup-plan`) and one skill for read-only repository discovery (`skills/mockitup-repo`).
- Benchmark demo: Use `ridermw/hammer` as a real-world benchmark for `mockitup`, keeping all file changes strictly inside `mockitup`.
- Visual direction: Scientific drafting style, Light mode default with a working Dark mode toggle.
- Core standard: Accurate Before/After state distinction, strict separation of planned vs verified outcomes, honest and non-condescending technical communication.

### Proposed Engineering Calls (Confirm or Override)
- **Implementation stack:** TypeScript, Node 20+ CLI, Vite 6, Three.js, Zod (schema validation), Remark/YAML parser (`js-yaml`), Vitest for unit/integration tests.
- **Cumulative scene state lifecycle:** Nodes support `initial_state: normal | absent`. Scene `node_states` are cumulative across scenes (`added` transitions to `normal`, `removed` to `absent` on the next scene unless overridden), eliminating redundant `active_nodes`. Flows automatically hide when either endpoint is `absent` and default to `idle` otherwise.
- **Unified metric truthfulness gate & structured `## After`:** All metrics use `observed | planned | verified | unmeasured`. Every numeric metric requires a non-empty `source` string (otherwise use `"[UNMEASURED]"`). `## After` requires a `yaml mockitup-after` block (`status`, `verification_criteria`) so the CLI deterministically enforces alignment with `after` scenes and `overall_status`.
- **Groups instead of `boundary` node type:** `## Scope` declares `groups[]` with explicit `members[]` node IDs so auto-layout and 3D wireframe bounding boxes are deterministic.
- **Baseline metrics strip:** Optional `## Before` metrics persist in `storyboard.json` as `beforeMetrics[]`, participate in validation gates, and display in a persistent Baseline strip inside the Script panel.
- **Audio integration:** File-based per-scene audio (`mp3`/`wav`/`ogg`) resolved relative to `plan.md`, with clean fallback to `duration_sec` timed playback.

---

## 8. Left to the Builder

The builder may decide the following implementation details without further approval, provided all constraints in Sections 4 and 5 hold:
- Exact npm package structure (single package vs workspace monorepo) and internal TypeScript module layout.
- Auto-layout algorithm for nodes that omit explicit `[x, z]` coordinates (must prevent node overlap and keep connected nodes visually tidy).
- Three.js rendering details (lighting rig, anti-aliasing, geometry proportions, CSS2DRenderer vs projected DOM overlay for callouts).
- UI framework choice for the lightweight presenter chrome (vanilla TypeScript DOM, Preact, or React) so long as bundle size stays lean and keyboard/accessibility guarantees hold.
- Exact `DESIGN.md` formatting committed alongside the code, derived from Section 5's Scientific Drafting specification.

---

## Addendum: v2 surfaces and worlds

This addendum adds two optional schema keys and two viewer keys. Plans without the new keys validate and render as before.

### Frontmatter key `design_language`

- Values: `paper-drafting` (default), `cyanotype-blueprint`, `studio-slate`.
- The compiler copies the value into `storyboard.json` as `meta.designLanguage`.
- The value picks the starting visual world. `DESIGN.md` defines the palette for each world. Each world must pass WCAG AA text contrast in Light and Dark mode.
- Custom palettes beyond the three presets are future work. A project can pair `mockitup` with the `impeccable` design skill: run `impeccable` to write a project `DESIGN.md`, pick the closest preset, and map the `DESIGN.md` color tokens to the roles `canvas`, `ink`, `accent-ok`, `accent-plan`, and `accent-risk`.

### Scene key `user_surface`

```yaml
user_surface:
  kind: terminal        # terminal | output | ui
  title: "Terminal: hammer"
  lines:                # 1 to 12 strings
    - "$ hammer check"
```

- The compiler copies the block into `storyboard.json` as `scene.userSurface` with the fields `kind`, `title`, and `lines`.
- The viewer shows the surface in a docked User View card. The card stays visible when the user explodes the 3D layers.
- The truthfulness rules apply. A surface uses only commands, flags, paths, and output formats from a cited source. A runtime value that nobody measured shows as `[UNMEASURED]`.

### Viewer keys

| Key | Action |
|---|---|
| `U` | Show or hide the User View card. |
| `W` | Cycle the visual world: `paper-drafting`, then `cyanotype-blueprint`, then `studio-slate`, then back. |

The `W` key changes only the rendered world. It does not change the plan file.
