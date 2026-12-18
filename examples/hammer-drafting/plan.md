---
mockitup: 1
title: "hammer: The Bitter Lesson Architecture"
subtitle: "A 1-tool inner loop and an evidence-gated AgentOpt outer loop"
overall_status: observed
visual_style: drafting
---

## Scope

This plan explains the architecture of `ridermw/hammer` as it exists in the repository today. All facts come from a read-only inspection of `README.md`, `docs/workflows.md`, `docs/citations.md`, `src/hammer/prompt.md`, and module names in `src/hammer/`.

The opening scene contrasts `hammer` with a conventional multi-tool agent harness. That contrast is an architectural thesis taken from the Freehand paper cited in `docs/citations.md`. It is not a measured benchmark. This plan does not claim token savings, speed gains, or pass-rate gains for `hammer`.

Non-goals:
- No benchmark of `hammer` against any other agent harness.
- No claims about Copilot model quality.
- No description of roadmap items that the repository does not ship.

```yaml mockitup-system
layers:
  - id: state
    label: "State and evidence on disk"
    order: 0
  - id: harness
    label: "Harness (what the model sees)"
    order: 1
  - id: model
    label: "Model session"
    order: 2
  - id: outer
    label: "AgentOpt outer loop"
    order: 3
  - id: operator
    label: "Operator"
    order: 4
nodes:
  - id: engineer
    label: "Engineer"
    layer: operator
    type: actor
    description: "Runs hammer from a terminal, an ACP client, or a headless job."
  - id: copilot-model
    label: "Copilot SDK session"
    layer: model
    type: compute
    description: "Continuous GitHub Copilot SDK model session that receives the prompt, tool results, and meter line."
  - id: conv-prompt
    label: "Long orchestration prompt"
    layer: harness
    type: service
    description: "Thesis element: a conventional harness encodes workflow policy in a long system prompt."
  - id: conv-tools
    label: "Multi-tool registry"
    layer: harness
    type: queue
    description: "Thesis element: a conventional harness exposes one tool schema per feature."
  - id: conv-mcp
    label: "Injected MCP schemas"
    layer: harness
    type: queue
    description: "Thesis element: MCP server tools added directly to the model tool list."
  - id: prompt-md
    label: "prompt.md (~200 words)"
    layer: harness
    type: service
    initial_state: absent
    description: "src/hammer/prompt.md, installed with mode=replace."
  - id: shell-tool
    label: "Shell tool (bash / powershell)"
    layer: harness
    type: compute
    initial_state: absent
    description: "The single tool. Process-tree timeouts, background_after_s, and output spilling to log/outputs/."
  - id: meter
    label: "1-line resource meter"
    layer: harness
    type: service
    initial_state: absent
    description: "src/hammer/meter.py. Appends turn number, context size, tokens, and elapsed time after each turn."
  - id: mcp-bridge
    label: "hammer mcp bridge"
    layer: harness
    type: service
    initial_state: absent
    description: "src/hammer/mcp_bridge.py. Calls configured MCP servers through the shell in default cli mode."
  - id: os-sandbox
    label: "OS sandbox (optional)"
    layer: harness
    type: service
    initial_state: absent
    description: "src/hammer/sandbox.py. --sandbox os uses sandbox-exec on macOS or bwrap on Linux. Default is off. Fails closed."
  - id: transcript
    label: "transcript.json"
    layer: state
    type: storage
    initial_state: absent
    description: "Model-owned editable context. The framework writes it after every turn."
  - id: output-archive
    label: "log/outputs/"
    layer: state
    type: storage
    initial_state: absent
    description: "Spilled shell output and pre-edit transcript snapshots (transcript-edit-NNN.json)."
  - id: provenance
    label: "*.meta.json + costs.csv"
    layer: state
    type: storage
    initial_state: absent
    description: "src/hammer/provenance.py. Config and input fingerprints plus an append-only cost log."
  - id: distill
    label: "distill (Resource2Skill)"
    layer: outer
    type: service
    initial_state: absent
    description: "hammer distill converts docs or source trees into a portable SKILL.md."
  - id: eval-bench
    label: "eval + bench (SkillLens)"
    layer: outer
    type: compute
    initial_state: absent
    description: "hammer eval runs task suites. hammer bench builds a models x skills transfer matrix and flags negative transfer."
  - id: mine-evalopt
    label: "mine + evalopt (EvalOpt)"
    layer: outer
    type: service
    initial_state: absent
    description: "Mines high-disagreement pairs and evolves a structured EvaluatorSpec judge."
  - id: envgen
    label: "envgen (EnvOpt)"
    layer: outer
    type: service
    initial_state: absent
    description: "Synthesizes and probes new tasks and verifiers from prior failure reports."
  - id: skillopt
    label: "optimize / sleep (SkillOpt)"
    layer: outer
    type: compute
    initial_state: absent
    description: "Text-space skill optimization with separate executor and optimizer models. sleep harvests secret-redacted sessions."
  - id: heldout-gate
    label: "Held-out dev gate"
    layer: outer
    type: service
    initial_state: absent
    description: "_passes_gate in src/hammer/skillopt.py. Rejects candidates with no dev gain or, with --no-regression, any regressed task."
  - id: skill-store
    label: "SKILL.md (adopted)"
    layer: outer
    type: storage
    initial_state: absent
    description: "Skill files attached to sessions with --skills or --skill-file. hammer adopt installs a staged proposal with a backup."
groups:
  - id: conventional-harness
    label: "Conventional harness (thesis)"
    members: [conv-prompt, conv-tools, conv-mcp]
  - id: inner-loop
    label: "Freehand inner loop"
    members: [prompt-md, shell-tool, meter, mcp-bridge, os-sandbox]
  - id: outer-loop
    label: "AgentOpt outer loop"
    members: [distill, eval-bench, mine-evalopt, envgen, skillopt, heldout-gate, skill-store]
flows:
  - id: f-task
    from: engineer
    to: copilot-model
    label: "Task prompt"
    kind: control
  - id: f-conv-prompt
    from: conv-prompt
    to: copilot-model
    label: "Long instructions"
    kind: data
  - id: f-conv-tools
    from: copilot-model
    to: conv-tools
    label: "Select among many tools"
    kind: control
  - id: f-conv-mcp
    from: conv-mcp
    to: copilot-model
    label: "Injected tool schemas"
    kind: data
  - id: f-prompt
    from: prompt-md
    to: copilot-model
    label: "System prompt (mode=replace)"
    kind: data
  - id: f-shell
    from: copilot-model
    to: shell-tool
    label: "One shell call"
    kind: control
  - id: f-meter
    from: meter
    to: copilot-model
    label: "Meter line per turn"
    kind: data
  - id: f-transcript-write
    from: copilot-model
    to: transcript
    label: "Edit transcript.json"
    kind: io
  - id: f-archive
    from: transcript
    to: output-archive
    label: "Pre-edit snapshot"
    kind: io
  - id: f-reload
    from: transcript
    to: copilot-model
    label: "import_conversation on edit"
    kind: data
  - id: f-spill
    from: shell-tool
    to: output-archive
    label: "Output spill"
    kind: io
  - id: f-mcp
    from: shell-tool
    to: mcp-bridge
    label: "hammer mcp call"
    kind: control
  - id: f-sandbox
    from: shell-tool
    to: os-sandbox
    label: "Optional confinement"
    kind: control
  - id: f-distill
    from: distill
    to: skill-store
    label: "Distilled SKILL.md"
    kind: data
  - id: f-skill-under-test
    from: skill-store
    to: eval-bench
    label: "Skill under test"
    kind: data
  - id: f-judge
    from: mine-evalopt
    to: eval-bench
    label: "Evolved EvaluatorSpec"
    kind: data
  - id: f-failures
    from: eval-bench
    to: envgen
    label: "Failure report"
    kind: event
  - id: f-new-tasks
    from: envgen
    to: eval-bench
    label: "Probed synthetic tasks"
    kind: data
  - id: f-scores
    from: eval-bench
    to: skillopt
    label: "Dev scores"
    kind: data
  - id: f-harvest
    from: transcript
    to: skillopt
    label: "sleep: redacted sessions"
    kind: data
  - id: f-candidate
    from: skillopt
    to: heldout-gate
    label: "Candidate skill"
    kind: control
  - id: f-adopt
    from: heldout-gate
    to: skill-store
    label: "adopt only if gate passes"
    kind: control
  - id: f-provenance
    from: eval-bench
    to: provenance
    label: "meta.json + costs.csv"
    kind: io
  - id: f-skills
    from: skill-store
    to: copilot-model
    label: "--skills / --skill-file"
    kind: data
```

## Before

The baseline is an architectural thesis, not a measured system. The Freehand paper, cited in `docs/citations.md` as "Freehand: The Bitter Lesson Comes to Agent Harnesses", argues that harness designers add structure that general models do not need. In a conventional harness, each new feature adds a tool schema, more prompt policy, and more injected MCP schemas. The model must read and select from this surface on every turn.

This plan does not measure a conventional harness. Its tool count, prompt length, and schema token cost stay `[UNMEASURED]`. The problem statement is the thesis that `hammer` is built to test: keep the inner loop small, and move knowledge and improvement into a separate loop that must show evidence.

```yaml mockitup-metrics
- label: "Tool schemas exposed by a conventional harness"
  value: "[UNMEASURED]"
  status: unmeasured
- label: "Conventional system prompt length"
  value: "[UNMEASURED]"
  unit: "words"
  status: unmeasured
- label: "Context tokens spent on tool schemas per turn"
  value: "[UNMEASURED]"
  unit: "tokens"
  status: unmeasured
```

## Sequence

### Scene 1: The Conventional Harness Thesis

```yaml mockitup-scene
id: conventional-thesis
phase: before
claim_status: observed
duration_sec: 40
camera:
  preset: focus
  focus_nodes: [conv-tools, conv-mcp, conv-prompt, copilot-model]
node_states:
  copilot-model: active
  conv-prompt: active
  conv-tools: bottleneck
  conv-mcp: bottleneck
flow_states:
  f-task: active
  f-conv-prompt: active
  f-conv-tools: bottleneck
  f-conv-mcp: bottleneck
callouts:
  - target: conventional-harness
    text: "Thesis from Freehand paper, not a benchmark"
    severity: info
  - target: conv-tools
    text: "Each feature adds a tool schema"
    severity: warning
  - target: conv-mcp
    text: "MCP tools added to the tool list"
    severity: warning
  - target: conv-prompt
    text: "Workflow policy lives in the prompt"
    severity: info
metrics:
  - label: "Tool schemas exposed by a conventional harness"
    value: "[UNMEASURED]"
    status: unmeasured
  - label: "Context tokens spent on tool schemas per turn"
    value: "[UNMEASURED]"
    unit: "tokens"
    status: unmeasured
user_surface:
  kind: output
  title: "Conventional harness (thesis, not measured)"
  lines:
    - "Task: inspect this repo and summarize the test suite"
    - "Prompt: long orchestration prompt with workflow policy"
    - "Tool schemas in the tool list: [UNMEASURED]"
    - "MCP tool schemas in the tool list: [UNMEASURED]"
    - "Context tokens on tool schemas per turn: [UNMEASURED]"
    - "Source: Freehand paper thesis. No hammer run."
```

This scene shows a thesis. It is not a measurement. The Freehand paper, which `hammer` cites, describes a common harness pattern.

The engineer sends a task. The harness gives the model a long orchestration prompt. It also gives the model one tool schema for each feature and the schemas of every connected MCP server. The model must read this surface and select a tool on every turn.

We did not measure the cost of this pattern. The tool count and the token cost stay unmeasured. The next scenes show what `hammer` keeps and what it removes.

### Scene 2: One Prompt, One Shell Tool, One Meter

```yaml mockitup-scene
id: one-tool-inner-loop
phase: transition
claim_status: observed
duration_sec: 40
camera:
  preset: focus
  focus_nodes: [prompt-md, shell-tool, meter, copilot-model]
node_states:
  conv-prompt: removed
  conv-tools: removed
  conv-mcp: removed
  prompt-md: added
  shell-tool: added
  meter: added
  copilot-model: active
flow_states:
  f-conv-prompt: hidden
  f-conv-tools: hidden
  f-conv-mcp: hidden
  f-task: active
  f-prompt: active
  f-shell: active
  f-meter: active
callouts:
  - target: prompt-md
    text: "211 words incl. placeholders, mode=replace"
    severity: change
  - target: shell-tool
    text: "Only tool: bash on POSIX, powershell on Windows"
    severity: change
  - target: meter
    text: "1 line per turn: turn, context, tokens, time"
    severity: change
metrics:
  - label: "System prompt length"
    value: 211
    unit: "words"
    status: observed
    source: "src/hammer/prompt.md (wc -w, includes {shell_tool} and {image_part} placeholders); README.md states ~200 words"
  - label: "Tools exposed to the model in the default loop"
    value: 1
    unit: "tool"
    status: observed
    source: "README.md (Architecture: one shell tool); src/hammer/prompt.md (Tool: {shell_tool})"
  - label: "Meter lines appended per turn"
    value: 1
    unit: "line"
    status: observed
    source: "src/hammer/prompt.md; src/hammer/meter.py"
user_surface:
  kind: terminal
  title: "Terminal: hammer"
  lines:
    - "$ hammer -p \"inspect this repo and summarize the test suite\""
    - "[model answer]"
    - "[meter] turn [UNMEASURED] | context [UNMEASURED] tok | total in=[UNMEASURED] (cached [UNMEASURED]%) out=[UNMEASURED] | elapsed [UNMEASURED]s | session <id>"
```

`hammer` removes the orchestration prompt and the tool registry. The model sees three things.

First, the prompt in `src/hammer/prompt.md`. It has about 200 words and replaces the default system prompt. It tells the model to manage its own approach and its own context.

Second, one shell tool. It is `bash` on POSIX and `powershell` on Windows. It has process-tree timeouts and can move long commands to the background.

Third, a resource meter. After each turn, the framework appends one line with the turn number, context size, tokens, and elapsed time.

### Scene 3: Editable Context With a Pre-Edit Archive

```yaml mockitup-scene
id: editable-transcript
phase: transition
claim_status: observed
duration_sec: 40
camera:
  preset: focus
  focus_nodes: [transcript, output-archive, copilot-model]
node_states:
  transcript: added
  output-archive: added
  copilot-model: active
flow_states:
  f-transcript-write: active
  f-archive: active
  f-reload: active
  f-spill: active
callouts:
  - target: transcript
    text: "Model edits its own context file"
    severity: change
  - target: output-archive
    text: "Pre-edit copy: transcript-edit-NNN.json"
    severity: change
  - target: f-reload
    text: "Reload only when the file changes"
    severity: info
metrics:
  - label: "Pre-edit snapshot file pattern"
    value: "log/outputs/transcript-edit-NNN.json"
    status: observed
    source: "README.md (Architecture); src/hammer/transcript.py"
  - label: "Context reduction from transcript edits"
    value: "[UNMEASURED]"
    unit: "tokens"
    status: unmeasured
user_surface:
  kind: terminal
  title: "hammer REPL"
  lines:
    - "> /transcript"
    - "<session dir>/transcript.json"
    - "# After the model edits transcript.json, the pre-edit copy is:"
    - "<session dir>/log/outputs/transcript-edit-NNN.json"
```

The framework writes the session to `transcript.json` after every turn. The model can edit this file with the shell tool. It can remove, shorten, or reorder old content.

When the file changes, `hammer` reloads the session with `import_conversation`. Before it uses the edited file, it copies the old version to `log/outputs/transcript-edit-NNN.json`. An edit never destroys the previous context.

Long shell output also goes to `log/outputs/`. We did not measure how many tokens these edits save. That value stays unmeasured.

### Scene 4: MCP and Sandbox Without New Tools

```yaml mockitup-scene
id: mcp-and-sandbox
phase: transition
claim_status: observed
duration_sec: 40
camera:
  preset: focus
  focus_nodes: [shell-tool, mcp-bridge, os-sandbox]
node_states:
  copilot-model: normal
  mcp-bridge: added
  os-sandbox: added
  shell-tool: active
flow_states:
  f-shell: active
  f-mcp: active
  f-sandbox: active
callouts:
  - target: mcp-bridge
    text: "cli mode: zero MCP schemas in tool list"
    severity: change
  - target: os-sandbox
    text: "Opt-in: sandbox-exec or bwrap, fails closed"
    severity: change
  - target: f-mcp
    text: "Output pipes into jq or Python"
    severity: info
metrics:
  - label: "MCP schemas injected into the model tool list (default cli mode)"
    value: 0
    unit: "schemas"
    status: observed
    source: "docs/workflows.md (MCP Configuration: cli bridge)"
  - label: "OS sandbox backends"
    value: 2
    unit: "backends"
    status: observed
    source: "README.md (Native OS sandbox); src/hammer/sandbox.py"
  - label: "Token savings of cli mode versus --mcp-native"
    value: "[UNMEASURED]"
    unit: "tokens"
    status: unmeasured
user_surface:
  kind: terminal
  title: "Terminal: hammer mcp and --sandbox os"
  lines:
    - "$ hammer mcp list"
    - "[configured servers]"
    - "$ hammer mcp tools docs"
    - "$ hammer mcp call docs search '{\"query\": \"retry\"}' | jq ."
    - "$ hammer --sandbox os -p \"<task>\""
    - "# If no backend is found on macOS, hammer refuses to run:"
    - "OS sandbox (--sandbox os) requires /usr/bin/sandbox-exec on macOS, but it was not found."
```

New capabilities do not add new tools. In the default `cli` mode, `hammer` puts zero MCP schemas in the tool list. The prompt gets one line that names the configured servers. The model calls them through the shell with `hammer mcp list`, `hammer mcp tools`, and `hammer mcp call`.

The optional OS sandbox also works under the same shell tool. With `--sandbox os`, it uses `sandbox-exec` on macOS or `bwrap` on Linux. The default is off. If no backend is available, it fails closed. We did not measure token savings against `--mcp-native`.

### Scene 5: The Evidence-Gated Outer Loop

```yaml mockitup-scene
id: evidence-gated-outer-loop
phase: transition
claim_status: observed
duration_sec: 45
camera:
  preset: overview
node_states:
  prompt-md: muted
  meter: muted
  mcp-bridge: muted
  os-sandbox: muted
  shell-tool: muted
  output-archive: muted
  distill: added
  eval-bench: active
  mine-evalopt: added
  envgen: added
  skillopt: added
  heldout-gate: active
  skill-store: added
  provenance: added
flow_states:
  f-shell: idle
  f-mcp: idle
  f-sandbox: idle
  f-distill: active
  f-skill-under-test: active
  f-judge: active
  f-failures: active
  f-new-tasks: active
  f-scores: active
  f-harvest: active
  f-candidate: active
  f-adopt: active
  f-provenance: active
callouts:
  - target: outer-loop
    text: "6 papers mapped to subcommands"
    severity: info
  - target: eval-bench
    text: "bench flags negative transfer: delta_hard < 0"
    severity: warning
  - target: heldout-gate
    text: "No dev gain or a regression: candidate rejected"
    severity: change
  - target: provenance
    text: "Every run: meta.json + append-only costs.csv"
    severity: info
metrics:
  - label: "AgentOpt papers mapped to hammer subcommands"
    value: 6
    unit: "papers"
    status: observed
    source: "docs/workflows.md (AgentOpt Outer-Loop Workflows table)"
  - label: "Negative-transfer rule"
    value: "delta_hard < 0"
    status: observed
    source: "src/hammer/bench.py (negative_transfer field)"
  - label: "Cross-model pass-rate delta from adopted skills"
    value: "[UNMEASURED]"
    status: unmeasured
user_surface:
  kind: terminal
  title: "Terminal: hammer outer loop"
  lines:
    - "$ hammer eval --suite examples/tasks.jsonl --skills examples/skills --workers 2 --out report.json"
    - "$ hammer bench --suite examples/tasks.jsonl --models <model-a>,<model-b> --skill-file examples/skills/concise-coder/SKILL.md --split dev --workers 2 --out bench.json"
    - "$ hammer optimize --suite examples/tasks.jsonl --skill examples/skills/concise-coder/SKILL.md --no-regression --out runs/opt"
    - "Epoch | Mode | Train | Dev Before | Dev After | Gate | Reason"
    - "[n] | [mode] | [UNMEASURED] | [UNMEASURED] | [UNMEASURED] | REJECT | no dev gain (hard [UNMEASURED] -> [UNMEASURED], soft [UNMEASURED] -> [UNMEASURED])"
```

Domain knowledge and improvement live outside the inner loop. `hammer distill` turns docs into a `SKILL.md`. `hammer eval` scores the skill on a task suite. `hammer bench` runs a models by skills matrix and flags negative transfer when a skill makes a model worse.

`hammer mine` and `hammer evalopt` evolve the judge. `hammer envgen` builds new tasks from failures. `hammer optimize` and `hammer sleep` propose skill edits. A held-out dev gate rejects any candidate with no gain. Each run writes `*.meta.json` and `costs.csv`. We did not measure cross-model pass-rate deltas.

### Scene 6: Adopt With a Clear Truth Boundary

```yaml mockitup-scene
id: adopt-truth-boundary
phase: after
claim_status: observed
duration_sec: 45
camera:
  preset: isometric
node_states:
  engineer: active
  prompt-md: normal
  meter: normal
  mcp-bridge: normal
  os-sandbox: normal
  shell-tool: normal
  output-archive: normal
  eval-bench: normal
  heldout-gate: normal
  skill-store: active
flow_states:
  f-task: active
  f-shell: active
  f-candidate: active
  f-adopt: active
  f-skills: active
callouts:
  - target: engineer
    text: "Start: hammer login, then hammer check"
    severity: info
  - target: inner-loop
    text: "Observed: 1 shell tool, editable transcript"
    severity: info
  - target: skill-store
    text: "Attach only skills that passed the gate"
    severity: change
  - target: eval-bench
    text: "Your repo: unmeasured until hammer bench runs"
    severity: warning
metrics:
  - label: "Starter tasks in examples/tasks.jsonl"
    value: 4
    unit: "tasks"
    status: observed
    source: "docs/workflows.md (Starter Kit table); examples/tasks.jsonl"
  - label: "Pass-rate change after adopt on your repository"
    value: "[UNMEASURED]"
    status: unmeasured
  - label: "Token cost difference versus a conventional harness"
    value: "[UNMEASURED]"
    unit: "tokens"
    status: unmeasured
user_surface:
  kind: terminal
  title: "Terminal: hammer start and adopt"
  lines:
    - "$ hammer login"
    - "$ hammer check"
    - "$ hammer sleep --project . --skill ./skills/local/SKILL.md"
    - "Sleep cycle finished: no candidate improved the held-out gate; nothing staged."
    - "$ hammer adopt"
    - "No staged skill proposals found under ~/.hammer/staged/."
```

This is the system you can use today. Install it with `uv tool install --python 3.12 .`. Run `hammer login`, then `hammer check`. Run `hammer -p` with a task for a headless job.

To improve a skill, run `hammer eval` on `examples/tasks.jsonl`. Then run `hammer bench` across the models you use. Run `hammer optimize` with `--no-regression`, or run `hammer sleep`. Run `hammer adopt` only after the gate passes.

The architecture is observed in the repository. Its gains on your work are not measured. Measure them before you claim them.

## After

```yaml mockitup-after
status: observed
verification_criteria:
  - "`hammer check` exits successfully and reports live auth, models, the shell tool, and the meter."
  - "`src/hammer/prompt.md` contains about 200 words and names exactly one tool (`{shell_tool}`)."
  - "After the model edits `transcript.json`, a file `log/outputs/transcript-edit-NNN.json` holds the pre-edit content."
  - "In default `cli` mode, the session tool list contains no MCP schemas, and `hammer mcp list` prints the configured servers."
  - "`hammer bench --suite examples/tasks.jsonl --models <A>,<B> --skill-file <SKILL.md> --out bench.json` writes `bench.json` with a `negative_transfer` value for each model and skill cell, plus `*.meta.json` and a `costs.csv` row."
  - "`hammer optimize ... --no-regression --out runs/opt` rejects any candidate that regresses a passing dev task, and `hammer sleep` stages nothing when no candidate passes the held-out gate."
```

The end state is the `hammer` architecture as the repository ships it. The inner loop has a prompt of about 200 words, one shell tool, an editable `transcript.json` with pre-edit snapshots in `log/outputs/`, and a 1-line meter. MCP runs through `hammer mcp` with no new tools. The OS sandbox is optional. The outer loop distills, evaluates, benchmarks, evolves judges, synthesizes tasks, and optimizes skills behind a held-out gate, with `*.meta.json` and `costs.csv` provenance.

What to do about it:
1. Install: `git clone https://github.com/ridermw/hammer.git && cd hammer && uv tool install --python 3.12 .`
2. Verify: `hammer login`, then `hammer check`.
3. Run one task: `hammer -p "inspect this repo and summarize the test suite"`.
4. Measure on your own suite: `hammer eval --suite examples/tasks.jsonl --out report.json`, then `hammer bench` across your models.
5. Improve with a gate: `hammer optimize ... --no-regression`, or `hammer sleep --project . --skill <SKILL.md>`, then `hammer adopt`.
6. Before you adopt a skill for a model, check that model's `bench.json` cell. If `negative_transfer` is true, do not adopt it for that model.

Truth boundary:
- Observed: the module layout, the prompt, the single shell tool, the transcript archive, the MCP bridge, the sandbox options, the outer-loop commands, the gate logic, and the provenance files.
- Unmeasured: token savings, speed, pass-rate gains, and any comparison with a conventional harness.

## Constraints

- The conventional multi-tool harness in Scene 1 is an architectural thesis from the Freehand paper. This plan did not build or measure it.
- No metric in this plan reports performance. All performance and improvement values are `[UNMEASURED]`.
- The prompt word count (211) comes from `wc -w` on `src/hammer/prompt.md` and includes template placeholders. The README states "~200 words".
- `--view-media` adds a second tool (`view_media`). It is opt-in. The 1-tool claim applies to the default loop.
- `--mcp-native` forwards MCP servers to the Copilot SDK and adds `mcp:*` tools. The zero-schema claim applies only to the default `cli` mode.
- `hammer acp` runs shell commands with automatic permission approval. Use it only with trusted clients and workspaces.
- The OS sandbox is off by default and requires `sandbox-exec` (macOS) or `bwrap` (Linux). It fails closed when no backend is available.
- The held-out gate compares dev scores on the supplied suite. A small suite (the starter kit has 4 tasks) gives weak evidence.
- Negative transfer is model-specific. A skill that helps one model can hurt another. Validate each model before `hammer adopt`.
- `hammer` requires Python 3.11+ and a GitHub Copilot subscription. It is not affiliated with Microsoft.
- This plan was authored from a read-only inspection. No file in `ridermw/hammer` was changed.
