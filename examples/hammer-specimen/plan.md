---
mockitup: 1
title: "Specimen on a Slab"
subtitle: "Observed cutaway of three hammer invariants"
overall_status: observed
visual_style: anthropomorphic
---

## Scope

This plan is a read-only cutaway of `ridermw/hammer` as documented in this checkout. Faceless couriers carry real artifacts along active flows. They do not invent transfers.

The slab isolates three observed holds:

- Archive rail: before the harness adopts an edit, the pre-edit snapshot is written to `log/outputs/transcript-edit-NNN.json`. The live `transcript.json` stays in frame.
- Empty tool rack and MCP hose: default `cli` mode calls MCP through the one shell tool. MCP schemas are not injected. The OS sandbox is a removable ring and is off unless requested.
- Held-out gate and reject shelf: candidate skills stop at the dev gate. Failures stay visible with `*.meta.json` and `costs.csv`. Only a passing staged proposal crosses to `hammer adopt`.

Non-goals: no edit to the hammer repository, no claim that this plan measured a live score matrix, no walkthrough of `--mcp-native` or `--view-media`, and no treatment of the reject shelf as a directory name in the repo.

```yaml mockitup-system
layers:
  - id: store
    label: "Session store"
    order: 0
  - id: inner
    label: "Inner loop"
    order: 1
  - id: boundary
    label: "Tool boundary"
    order: 2
  - id: outer
    label: "Outer loop"
    order: 3
nodes:
  - id: live-transcript
    label: "transcript.json"
    layer: store
    type: storage
    position: [-2, 0]
    description: "Model-owned session transcript. The harness adopts an on-disk edit only after it archives the pre-edit items."
  - id: archive-rail
    label: "Archive rail"
    layer: store
    type: storage
    position: [2, 0]
    description: "log/outputs/transcript-edit-NNN.json. NNN is a three-digit index. The file stays beside the live transcript."
  - id: skill-file
    label: "Target SKILL.md"
    layer: store
    type: storage
    position: [6, 0]
    description: "Skill file written by hammer adopt from a staged proposal, with a timestamped .bak copy kept beside it."
  - id: prompt-plate
    label: "Prompt plate"
    layer: inner
    type: compute
    position: [-4, 1]
    description: "src/hammer/prompt.md loaded with system_message mode replace. Ambient discovery is off."
  - id: sdk-session
    label: "SDK session"
    layer: inner
    type: service
    position: [0, 1]
    description: "Continuous Copilot SDK session. It reloads with import_conversation only when transcript.json was edited."
  - id: shell-socket
    label: "Shell socket"
    layer: inner
    type: compute
    position: [3, 1]
    description: "The single default tool. bash on POSIX. powershell on Windows."
  - id: meter
    label: "Turn meter"
    layer: inner
    type: compute
    position: [-2, 2]
    description: "One resource line appended after each turn."
  - id: empty-rack
    label: "Empty tool rack"
    layer: boundary
    type: queue
    position: [5, 2]
    description: "Extra tool slots. In default cli mode no MCP schema is placed here."
  - id: mcp-hose
    label: "MCP hose"
    layer: boundary
    type: service
    position: [8, 1]
    description: "hammer mcp list, tools, and call. Stdout returns to the shell for jq or Python."
  - id: sandbox-ring
    label: "OS sandbox ring"
    layer: boundary
    type: service
    position: [3, 3]
    description: "Optional confinement. Default off. macOS sandbox-exec or Linux bwrap. Missing backend fails closed."
  - id: distill
    label: "distill"
    layer: outer
    type: actor
    position: [-6, 1]
    description: "Writes a candidate SKILL.md to an output path. Does not call adopt."
  - id: bench
    label: "bench"
    layer: outer
    type: actor
    position: [-4, 2]
    description: "Models-by-skills transfer matrix. negative_transfer is true when delta_hard is below zero."
  - id: mine-evalopt
    label: "mine / evalopt"
    layer: outer
    type: actor
    position: [-2, 1]
    description: "Preference mining and judge evolution. Output feeds evaluation. It does not adopt a skill."
  - id: envgen
    label: "envgen"
    layer: outer
    type: actor
    position: [0, 2]
    description: "Builds probed tasks from prior failures. Tasks feed the suite. They are not an adopted skill."
  - id: optimize-sleep
    label: "optimize / sleep"
    layer: outer
    type: actor
    position: [2, 1]
    description: "Proposes a skill edit. Sleep stages a proposal only when the held-out gate improves."
  - id: held-out-gate
    label: "Held-out gate"
    layer: outer
    type: queue
    position: [4, 0]
    description: "Dev-split check. Pass needs higher mean_hard, or higher mean_soft when mean_hard is equal."
  - id: reject-shelf
    label: "Reject shelf"
    layer: outer
    type: storage
    position: [4, 3]
    description: "Visual hold for non-accepted optimize/sleep candidates and bench cells with negative_transfer. Not a repository directory."
  - id: provenance
    label: "Provenance stamp"
    layer: outer
    type: storage
    position: [6.5, 3]
    description: "*.meta.json fingerprints plus append-only costs.csv. Written beside eval, bench, and optimize output."
  - id: adopt-bay
    label: "Adopt bay"
    layer: outer
    type: service
    position: [6.5, 0]
    description: "hammer adopt applies a staged proposal and writes a timestamped .bak backup first."
groups:
  - id: archive-group
    label: "Archive rail"
    members: [live-transcript, archive-rail, sdk-session]
  - id: hose-group
    label: "Empty tool rack"
    members: [shell-socket, empty-rack, mcp-hose, sandbox-ring]
  - id: gate-group
    label: "Held-out gate"
    members: [held-out-gate, reject-shelf, provenance, adopt-bay]
flows:
  - id: prompt-bind
    from: prompt-plate
    to: sdk-session
    label: "mode=replace prompt"
    kind: control
  - id: shell-call
    from: sdk-session
    to: shell-socket
    label: "single shell tool"
    kind: control
  - id: meter-tick
    from: sdk-session
    to: meter
    label: "per-turn meter line"
    kind: event
  - id: write-transcript
    from: shell-socket
    to: live-transcript
    label: "edit transcript.json"
    kind: io
  - id: park-snapshot
    from: live-transcript
    to: archive-rail
    label: "pre-edit snapshot"
    kind: data
  - id: reload-history
    from: live-transcript
    to: sdk-session
    label: "import_conversation"
    kind: control
  - id: mcp-out
    from: shell-socket
    to: mcp-hose
    label: "hammer mcp"
    kind: io
  - id: mcp-back
    from: mcp-hose
    to: shell-socket
    label: "stdout to shell"
    kind: data
  - id: schema-block
    from: sdk-session
    to: empty-rack
    label: "MCP schema inject"
    kind: control
  - id: sandbox-wrap
    from: sandbox-ring
    to: shell-socket
    label: "optional OS sandbox"
    kind: control
  - id: distill-to-gate
    from: distill
    to: held-out-gate
    label: "candidate skill"
    kind: data
  - id: bench-to-gate
    from: bench
    to: held-out-gate
    label: "transfer matrix"
    kind: data
  - id: mine-to-gate
    from: mine-evalopt
    to: held-out-gate
    label: "judge spec"
    kind: data
  - id: envgen-to-gate
    from: envgen
    to: held-out-gate
    label: "probed tasks"
    kind: data
  - id: opt-to-gate
    from: optimize-sleep
    to: held-out-gate
    label: "skill edit"
    kind: data
  - id: gate-reject
    from: held-out-gate
    to: reject-shelf
    label: "failed candidate"
    kind: data
  - id: bench-reject
    from: bench
    to: reject-shelf
    label: "negative transfer"
    kind: data
  - id: shelf-stamp
    from: reject-shelf
    to: provenance
    label: "meta.json and costs.csv"
    kind: data
  - id: gate-adopt
    from: held-out-gate
    to: adopt-bay
    label: "gated winner"
    kind: control
  - id: adopt-write
    from: adopt-bay
    to: skill-file
    label: "apply with .bak"
    kind: io
```

## Before

Hammer already runs as a small inner loop plus an evidence-gated outer loop. The bottleneck to keep in view is loss of evidence, not a missing command. A crowded tool list hides the task. A transcript edit can drop facts if no pre-edit copy remains. A skill that helps one model can hurt another if nobody checks the held-out cell before adopt. This cutaway shows how the current code refuses those three moves. It does not report a new benchmark.

```yaml mockitup-metrics
- label: "Documented runtime prompt length"
  value: "~200"
  unit: "words"
  status: observed
  source: "README.md"
- label: "Default inner-loop shell tools"
  value: "1"
  unit: "tools"
  status: observed
  source: "README.md"
- label: "Minimum Python"
  value: "3.11"
  unit: "version"
  status: observed
  source: "README.md"
- label: "POSIX session directory mode"
  value: "0700"
  unit: "mode"
  status: observed
  source: "README.md"
- label: "Starter suite task count"
  value: "4"
  unit: "tasks"
  status: observed
  source: "docs/workflows.md"
- label: "Live held-out score delta"
  value: "[UNMEASURED]"
  status: unmeasured
```

## Sequence

### Scene 1: Specimen at rest

```yaml mockitup-scene
id: specimen-at-rest
phase: before
claim_status: observed
duration_sec: 42
camera:
  preset: overview
  focus_nodes: [prompt-plate, shell-socket, empty-rack, live-transcript]
node_states:
  prompt-plate: active
  sdk-session: normal
  shell-socket: active
  meter: normal
  live-transcript: active
  archive-rail: normal
  skill-file: muted
  empty-rack: active
  mcp-hose: muted
  sandbox-ring: muted
  distill: muted
  bench: muted
  mine-evalopt: muted
  envgen: muted
  optimize-sleep: muted
  held-out-gate: muted
  reject-shelf: muted
  provenance: muted
  adopt-bay: muted
flow_states:
  prompt-bind: idle
  shell-call: idle
  meter-tick: idle
  write-transcript: idle
  park-snapshot: idle
  reload-history: idle
  mcp-out: idle
  mcp-back: idle
  schema-block: blocked
  sandbox-wrap: idle
  distill-to-gate: idle
  bench-to-gate: idle
  mine-to-gate: idle
  envgen-to-gate: idle
  opt-to-gate: idle
  gate-reject: idle
  bench-reject: idle
  shelf-stamp: idle
  gate-adopt: idle
  adopt-write: idle
callouts:
  - target: prompt-plate
    text: "mode=replace prompt"
    severity: info
  - target: shell-socket
    text: "one shell tool"
    severity: info
  - target: empty-rack
    text: "no MCP schema in cli mode"
    severity: warning
  - target: schema-block
    text: "schema path stays blocked"
    severity: warning
user_surface:
  kind: terminal
  title: "hammer REPL"
  lines:
    - "$ hammer"
    - "> /status"
    - "[meter] turn [UNMEASURED] | context [UNMEASURED] tok | total in=[UNMEASURED] (cached [UNMEASURED]%) out=[UNMEASURED] | elapsed [UNMEASURED]s"
    - "model: <model>  effort: <effort>  permissions: <mode>  thinking: <on|off>  bg_jobs: [UNMEASURED]  session: <session dir>"
```

The slab shows the hammer inner loop as built. The prompt plate is src/hammer/prompt.md. The harness loads that file with mode replace and turns ambient discovery off. One shell socket is open. The tool is bash on POSIX and powershell on Windows. The extra tool rack holds no MCP schema. The live file is transcript.json. The model may edit that file. A meter line is written after each turn. The archive rail, the MCP hose, and the held-out gate sit on the slab. No courier moves. The failures to refuse are a crowded tool list, a lost pre-edit transcript, and a skill write with no held-out check.

### Scene 2: Archive rail transfer

```yaml mockitup-scene
id: archive-rail-transfer
phase: transition
claim_status: observed
duration_sec: 46
camera:
  preset: focus
  focus_nodes: [live-transcript, archive-rail, sdk-session]
node_states:
  prompt-plate: muted
  shell-socket: active
  meter: muted
  live-transcript: active
  archive-rail: active
  sdk-session: active
  empty-rack: muted
flow_states:
  prompt-bind: idle
  shell-call: idle
  meter-tick: idle
  write-transcript: active
  park-snapshot: active
  reload-history: active
  mcp-out: idle
  mcp-back: idle
  schema-block: blocked
  sandbox-wrap: idle
  distill-to-gate: idle
  bench-to-gate: idle
  mine-to-gate: idle
  envgen-to-gate: idle
  opt-to-gate: idle
  gate-reject: idle
  bench-reject: idle
  shelf-stamp: idle
  gate-adopt: idle
  adopt-write: idle
callouts:
  - target: archive-rail
    text: "log/outputs/transcript-edit-NNN.json"
    severity: change
  - target: park-snapshot
    text: "pre-edit items before adopt"
    severity: change
  - target: live-transcript
    text: "live file stays in frame"
    severity: info
  - target: reload-history
    text: "import_conversation after archive"
    severity: info
metrics:
  - label: "Archive name minimum width"
    value: "3"
    unit: "digits"
    status: observed
    source: "src/hammer/transcript.py"
user_surface:
  kind: output
  title: "Session files after one transcript edit"
  lines:
    - "transcript.json  (live file)"
    - "log/outputs/transcript-edit-NNN.json  (pre-edit snapshot, NNN is 3 digits)"
```

The model writes transcript.json through the shell socket. The harness reads the new file hash. Before it adopts that edit, a courier places the pre-edit snapshot on the archive rail. The rail file is log/outputs/transcript-edit-NNN.json. The index is padded to three digits. Live transcript.json stays in the frame. The archive file stays in the frame. Facts cut from the live file remain readable on the rail. The session then reloads the adopted transcript through import_conversation. If the API rejects the edit, the harness can restore the last accepted snapshot. Only this archive transfer moves.

### Scene 3: Empty rack and MCP hose

```yaml mockitup-scene
id: empty-rack-hose
phase: transition
claim_status: observed
duration_sec: 48
camera:
  preset: focus
  focus_nodes: [shell-socket, empty-rack, mcp-hose, sandbox-ring]
node_states:
  live-transcript: normal
  archive-rail: normal
  sdk-session: normal
  shell-socket: active
  empty-rack: active
  mcp-hose: active
  sandbox-ring: active
flow_states:
  prompt-bind: idle
  shell-call: active
  meter-tick: idle
  write-transcript: idle
  park-snapshot: idle
  reload-history: idle
  mcp-out: active
  mcp-back: active
  schema-block: blocked
  sandbox-wrap: idle
  distill-to-gate: idle
  bench-to-gate: idle
  mine-to-gate: idle
  envgen-to-gate: idle
  opt-to-gate: idle
  gate-reject: idle
  bench-reject: idle
  shelf-stamp: idle
  gate-adopt: idle
  adopt-write: idle
callouts:
  - target: mcp-hose
    text: "hammer mcp through the shell"
    severity: info
  - target: empty-rack
    text: "rack stays empty"
    severity: warning
  - target: schema-block
    text: "schema inject stays blocked"
    severity: warning
  - target: sandbox-ring
    text: "optional ring, default off"
    severity: info
metrics:
  - label: "MCP schemas injected in cli mode"
    value: "0"
    unit: "schemas"
    status: observed
    source: "docs/workflows.md"
user_surface:
  kind: terminal
  title: "Terminal: hammer mcp through the shell"
  lines:
    - "$ hammer mcp list --json"
    - "$ hammer mcp tools docs --json"
    - "$ hammer mcp call docs search '{\"query\": \"retry\"}' | jq ."
    - "# Sandbox ring off. Opt in with --sandbox os."
```

Default cli mode adds no MCP schema to the tool list. The prompt gains one line that names the configured servers. The model calls hammer mcp through the one shell socket. The hose can list servers, list tools, or call one tool. Stdout returns to the shell. The operator can pipe that stdout to jq or Python. The extra rack stays empty. The schema path into the rack stays blocked. The OS sandbox is a separate ring. It is off unless you set --sandbox os. macOS uses sandbox-exec. Linux uses bwrap. A missing backend fails closed. The ring can be removed. This scene leaves the ring off.

### Scene 4: Candidates stop at the gate

```yaml mockitup-scene
id: candidates-at-gate
phase: transition
claim_status: observed
duration_sec: 50
camera:
  preset: isometric
  focus_nodes: [distill, bench, optimize-sleep, held-out-gate]
node_states:
  shell-socket: muted
  empty-rack: muted
  mcp-hose: muted
  sandbox-ring: muted
  distill: active
  bench: active
  mine-evalopt: active
  envgen: active
  optimize-sleep: active
  held-out-gate: active
  reject-shelf: normal
  adopt-bay: muted
flow_states:
  prompt-bind: idle
  shell-call: idle
  meter-tick: idle
  write-transcript: idle
  park-snapshot: idle
  reload-history: idle
  mcp-out: idle
  mcp-back: idle
  schema-block: blocked
  sandbox-wrap: idle
  distill-to-gate: active
  bench-to-gate: active
  mine-to-gate: active
  envgen-to-gate: active
  opt-to-gate: active
  gate-reject: idle
  bench-reject: idle
  shelf-stamp: idle
  gate-adopt: blocked
  adopt-write: idle
callouts:
  - target: held-out-gate
    text: "dev split holds candidates"
    severity: warning
  - target: gate-adopt
    text: "adopt path blocked"
    severity: warning
  - target: bench
    text: "flags delta_hard below zero"
    severity: info
  - target: optimize-sleep
    text: "edit stops at the gate"
    severity: info
user_surface:
  kind: terminal
  title: "Terminal: hammer optimize"
  lines:
    - "$ hammer optimize --suite examples/tasks.jsonl --skill examples/skills/concise-coder/SKILL.md --no-regression --out runs/opt"
    - "Epoch | Mode | Train | Dev Before | Dev After | Gate | Reason"
    - "[n] | [mode] | [UNMEASURED] | [UNMEASURED] | [UNMEASURED] | REJECT | no dev gain (hard [UNMEASURED] -> [UNMEASURED], soft [UNMEASURED] -> [UNMEASURED])"
    - "[n] | [mode] | [UNMEASURED] | [UNMEASURED] | [UNMEASURED] | REJECT | blocked by no-regression gate: regressed tasks [ids]"
```

Distill, bench, mine, evalopt, envgen, optimize, and sleep can make candidate work. None of them is hammer adopt. Distill may write a candidate SKILL.md to an output path. Bench scores skills across models and flags negative transfer when delta_hard is below zero. Mine and evalopt evolve a judge spec. Envgen builds probed tasks from prior failures. Optimize and sleep carry a skill edit to the held-out dev gate. Those couriers stop at the gate. They do not enter adopt. A pass needs higher dev mean_hard, or higher mean_soft when mean_hard is equal. The flag --no-regression can also block a drop on a passing dev task. The adopt path stays blocked.

### Scene 5: Reject shelf hold

```yaml mockitup-scene
id: reject-shelf-hold
phase: transition
claim_status: observed
duration_sec: 46
camera:
  preset: focus
  focus_nodes: [held-out-gate, reject-shelf, provenance, bench]
node_states:
  distill: muted
  mine-evalopt: muted
  envgen: muted
  optimize-sleep: active
  bench: active
  held-out-gate: active
  reject-shelf: active
  provenance: active
  adopt-bay: muted
flow_states:
  prompt-bind: idle
  shell-call: idle
  meter-tick: idle
  write-transcript: idle
  park-snapshot: idle
  reload-history: idle
  mcp-out: idle
  mcp-back: idle
  schema-block: blocked
  sandbox-wrap: idle
  distill-to-gate: idle
  bench-to-gate: idle
  mine-to-gate: idle
  envgen-to-gate: idle
  opt-to-gate: idle
  gate-reject: active
  bench-reject: active
  shelf-stamp: active
  gate-adopt: blocked
  adopt-write: idle
callouts:
  - target: reject-shelf
    text: "failed items stay visible"
    severity: warning
  - target: provenance
    text: "*.meta.json and costs.csv"
    severity: info
  - target: bench-reject
    text: "negative transfer hold"
    severity: warning
  - target: adopt-bay
    text: "bay stays shut"
    severity: info
user_surface:
  kind: terminal
  title: "Terminal: hammer sleep and adopt"
  lines:
    - "$ hammer sleep --project . --skill ./skills/local/SKILL.md"
    - "Sleep cycle finished: no candidate improved the held-out gate; nothing staged."
    - "$ hammer adopt"
    - "No staged skill proposals found under ~/.hammer/staged/."
    - "# Run stamp: *.meta.json and append-only costs.csv"
```

A candidate that misses the gate does not cross. A courier sets it on the reject shelf. Bench also marks a cell for this hold when a skill lowers hard score on a model. The shelf is a hold in this cutaway. It is not a directory name in the repository. The failed item stays visible. A second courier sets the run stamp beside it. The stamp is *.meta.json plus append-only costs.csv. Those files store config fingerprints, input fingerprints, and cost rows. The adopt bay stays shut. If sleep finds no held-out gain, it stages nothing. A shelf item is not a skill to install.

### Scene 6: Gated adopt

```yaml mockitup-scene
id: gated-adopt
phase: after
claim_status: observed
duration_sec: 44
camera:
  preset: overview
  focus_nodes: [archive-rail, empty-rack, held-out-gate, adopt-bay]
node_states:
  bench: muted
  optimize-sleep: muted
  held-out-gate: active
  reject-shelf: normal
  provenance: normal
  adopt-bay: active
  skill-file: active
  archive-rail: normal
  empty-rack: normal
  live-transcript: normal
  mcp-hose: normal
  shell-socket: normal
  sandbox-ring: muted
flow_states:
  prompt-bind: idle
  shell-call: idle
  meter-tick: idle
  write-transcript: idle
  park-snapshot: idle
  reload-history: idle
  mcp-out: idle
  mcp-back: idle
  schema-block: blocked
  sandbox-wrap: idle
  distill-to-gate: idle
  bench-to-gate: idle
  mine-to-gate: idle
  envgen-to-gate: idle
  opt-to-gate: idle
  gate-reject: idle
  bench-reject: idle
  shelf-stamp: idle
  gate-adopt: active
  adopt-write: active
callouts:
  - target: adopt-bay
    text: "hammer adopt with .bak"
    severity: change
  - target: skill-file
    text: "gated SKILL.md only"
    severity: change
  - target: empty-rack
    text: "rack still empty"
    severity: info
  - target: archive-rail
    text: "pre-edit rail remains"
    severity: info
metrics:
  - label: "Live held-out score delta"
    value: "[UNMEASURED]"
    status: unmeasured
user_surface:
  kind: terminal
  title: "Terminal: hammer adopt"
  lines:
    - "$ hammer adopt"
    - "Adopted staged skill into <target SKILL.md>"
    - "Backed up previous skill to <target SKILL.md>.bak-YYYYMMDD-HHMMSS"
    - "Live held-out score delta: [UNMEASURED]"
```

Sleep stages a proposal only after a gate pass. The courier carries that staged winner to hammer adopt. Adopt writes the staged proposal onto the target SKILL.md and keeps a timestamped .bak copy. The reject shelf stays in frame with failed items, meta.json, and costs.csv. The archive rail stays beside live transcript.json. The extra tool rack stays empty. The MCP hose still enters only through the shell socket. These three holds are observed behavior in this repository. They are not a planned redesign. This plan states no live score delta. Run the After checks before you adopt a skill on an ungated model.

## After

```yaml mockitup-after
status: observed
verification_criteria:
  - "Edit transcript.json in a live session and confirm log/outputs/transcript-edit-NNN.json exists before import_conversation, while transcript.json remains."
  - "Run hammer with default cli MCP mode and confirm the tool list is the one shell tool. Call the server with hammer mcp through that shell, not with injected schemas."
  - "Run hammer bench --suite examples/tasks.jsonl --models <two-or-more> --skill-file examples/skills/concise-coder/SKILL.md --split dev --out bench.json and confirm negative_transfer cells have delta_hard below zero. Do not adopt those cells."
  - "Run hammer optimize --suite examples/tasks.jsonl --skill examples/skills/concise-coder/SKILL.md --executor auto --optimizer <model> --epochs 3 --edit-budget 4 --out runs/opt and confirm a candidate with no dev mean_hard gain, and no mean_soft gain at equal hard, is not adopted."
  - "Re-run optimize with --no-regression and confirm a drop on a previously passing dev task is blocked. Run hammer sleep and confirm a no-gain cycle stages nothing."
  - "On a staged gain, run hammer adopt and confirm the target SKILL.md changes only after a timestamped .bak copy is written. Confirm *.meta.json and append-only costs.csv sit with the run output."
```

The end state is the same machine after the three transfers. Pre-edit snapshots sit on the archive rail beside transcript.json. MCP calls travel through hammer mcp and the single shell tool. The extra rack has no schema. Candidates stop at the dev gate. Failures remain on the reject shelf with provenance files. Only a passing staged proposal is applied by hammer adopt, and a .bak backup is kept.

First commands on a local checkout: `hammer login`, `hammer check`, then `hammer -p "inspect this repo and summarize the test suite"`. Use `hammer mcp list` when a server is configured. Run `hammer bench` before you trust a skill on a second model. Run `hammer adopt` only for a proposal that already passed the held-out gate. Do not treat the unmeasured score delta as a pass.

## Constraints

- Default `mcp_mode` is `cli`. `--mcp-native` forwards servers to the SDK and adds `mcp:*` to `available_tools`. That path is outside this cutaway. The schema path stays blocked here on purpose.
- `--view-media` adds a second tool, `view_media`. The default inner loop in this specimen is one shell tool.
- `--sandbox os` is opt-in and default off. It uses `sandbox-exec` on macOS or `bwrap` on Linux, and fails closed if the backend is missing. This repository does not document a Seatbelt or bwrap ring for Windows PowerShell.
- `hammer distill --out` writes a candidate file. It does not call `_passes_gate` and it does not call `hammer adopt`. The courier stop at the gate means the file is not an adopted skill.
- The default optimize gate compares dev `mean_hard`, then `mean_soft` at equal hard. `--no-regression` is optional. It is not on unless the operator passes it.
- `hammer bench` reports `negative_transfer` when `delta_hard` is below zero. It does not delete a skill and it does not block `hammer adopt` by itself. The reject shelf is a visual hold for that report plus non-accepted optimize and sleep candidates.
- `hammer sleep` redacts secrets before it stages a proposal. This cutaway does not open the redaction rules.
- No live models-by-skills score was measured for this plan. Those cells stay `[UNMEASURED]`. The starter file `examples/tasks.jsonl` has 4 tasks. That count is not a quality score.
- Archive files use a three-digit index under `log/outputs/`. The rail does not replace `transcript.json`. Both remain. An API rejection can restore the last accepted snapshot. That rollback is separate from the numbered rail.
- Model names in the documented bench and optimize examples are invocation samples from `docs/workflows.md`. They are not results from a run of this plan.
