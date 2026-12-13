---
mockitup: 1
title: "Follow One Command"
subtitle: "A cutaway of ridermw/hammer, from task intake to skill adoption review"
overall_status: observed
visual_style: anthropomorphic
---

## Scope

Follow a task into Hammer's Copilot SDK session, out through its shell, and back as a result. Show what Hammer keeps when the model edits context. Then follow separate evidence and candidate files through the outer lab. The lab benches are independent commands with their own inputs and outputs. A shell call does not start the lab.

The couriers are faceless scale figures. They pick up the labeled artifact at the source, walk the active passage, and hand it off at the destination. Keep idle passages still. Use the archive drawer, the parallel test lanes, and the stop line at adoption to separate evidence that is kept, evidence that is compared, and evidence that must be reviewed. Nodes hidden at first are later views of documented capabilities, not planned features.

This plan describes the checked-in implementation, not a recorded live run. It does not compare Copilot models as products, claim a skill gain, or depict the adoption gate as an automated control in `hammer adopt`. `README.md`, `docs/workflows.md`, and `src/hammer/prompt.md` describe the runtime and commands. `docs/citations.md` credits Freehand for the minimal loop and persistgym for the snapshot design, and lists the papers behind the outer-loop tools.

The archive and reload details come from `src/hammer/transcript.py` and `src/hammer/harness.py`. The transfer rule comes from `src/hammer/bench.py`. The held-out gate and staged file handling come from `src/hammer/skillopt.py`, `src/hammer/cli.py`, and `src/hammer/sleep.py`.

```yaml mockitup-system
layers:
  - {id: run-deck, label: "Task and execution", order: 0}
  - {id: record-deck, label: "Session records", order: 1}
  - {id: lab-deck, label: "Outer lab", order: 2}
  - {id: review-deck, label: "Adoption review", order: 3}
nodes:
  - id: task-intake
    label: "Task intake"
    layer: run-deck
    type: actor
    position: [-8, 0]
    description: "Supplies the task to a new headless session with hammer -p."
  - id: inner-loop
    label: "Copilot SDK loop"
    layer: run-deck
    type: compute
    position: [-4, 0]
    description: "Uses a short replacement prompt and sends tool results and meter information back to the model."
  - id: shell
    label: "Shell tool"
    layer: run-deck
    type: service
    position: [0, 0]
    description: "Runs a command in Bash on POSIX or PowerShell on Windows by default."
  - id: mcp-bridge
    label: "hammer mcp"
    layer: run-deck
    type: service
    initial_state: absent
    position: [4, 0]
    description: "A CLI bridge called from the shell, rather than an added model tool in default bridge mode."
  - id: mcp-server
    label: "Configured docs MCP server"
    layer: run-deck
    type: service
    initial_state: absent
    position: [8, 0]
    description: "An illustrative configured server that receives a search call and returns its result."
  - id: live-transcript
    label: "transcript.json"
    layer: record-deck
    type: storage
    initial_state: absent
    position: [0, 0]
    description: "The editable session history. The runtime validates a changed file before adopting its contents."
  - id: snapshot-archive
    label: "Pre-edit archive"
    layer: record-deck
    type: storage
    initial_state: absent
    position: [-5, 0]
    description: "Stores the previous saved transcript at log/outputs/transcript-edit-NNN.json beside the live history in the same session directory."
  - id: lab-inputs
    label: "Independent input trays"
    layer: lab-deck
    type: storage
    initial_state: absent
    position: [-8, -3]
    description: "Separate trays for source material, comparison items and human answers, failure reports, and task suites and skills."
  - id: distill-desk
    label: "distill"
    layer: lab-deck
    type: compute
    initial_state: absent
    position: [-5, -3]
    description: "Turns selected documentation or code into a portable SKILL.md."
  - id: judge-desk
    label: "mine / evalopt"
    layer: lab-deck
    type: compute
    initial_state: absent
    position: [-2, -3]
    description: "Selects comparison pairs, ingests human preferences, and uses those preferences with a seed to revise an EvaluatorSpec."
  - id: envgen-desk
    label: "envgen"
    layer: lab-deck
    type: compute
    initial_state: absent
    position: [1, -3]
    description: "Uses failure evidence to synthesize and probe tasks and their verifiers."
  - id: lab-outputs
    label: "Independent output trays"
    layer: lab-deck
    type: storage
    initial_state: absent
    position: [5, -3]
    description: "Separate trays for skills, evaluator specs, and task suites. Nothing moves from tray to tray by default."
  - id: bench-desk
    label: "bench"
    layer: lab-deck
    type: compute
    initial_state: absent
    position: [-4, 1]
    description: "Runs each model on the same tasks without a skill and with the selected skill. Computes deltas against each model's own baseline."
  - id: model-a
    label: "Model A lane"
    layer: lab-deck
    type: compute
    initial_state: absent
    position: [0, 1]
    description: "Represents baseline and candidate runs for one model, not a measured improvement."
  - id: model-b
    label: "Model B lane"
    layer: lab-deck
    type: compute
    initial_state: absent
    position: [0, 4]
    description: "Represents baseline and candidate runs for another model, not a measured regression."
  - id: bench-report
    label: "Transfer matrix and provenance"
    layer: lab-deck
    type: storage
    initial_state: absent
    position: [5, 2]
    description: "Contains per-model deltas in the bench JSON, with run metadata in the sibling .meta.json and cost records in costs.csv."
  - id: optimize-desk
    label: "optimize"
    layer: lab-deck
    type: compute
    initial_state: absent
    position: [-8, 2]
    description: "Tests edits to a seed skill and exports the best skill selected by its held-out dev gate."
  - id: sleep-desk
    label: "sleep"
    layer: lab-deck
    type: compute
    initial_state: absent
    position: [-4, 5]
    description: "Harvests and redacts local session material, tests skill edits, and stages a proposal only if a candidate clears the held-out gate."
  - id: staged-proposal
    label: "Staged proposal"
    layer: review-deck
    type: storage
    initial_state: absent
    position: [-6, -1]
    description: "Sleep writes candidate_skill.md and proposal.json with the target path and held-out score summaries."
  - id: heldout-eval
    label: "Held-out comparison"
    layer: review-deck
    type: compute
    initial_state: absent
    position: [-6, 3]
    description: "Operator-run baseline and candidate evaluations on the intended model, using tasks kept out of candidate selection."
  - id: review-gate
    label: "Review before adoption"
    layer: review-deck
    type: actor
    initial_state: absent
    position: [-1, 1]
    description: "The operator checks per-model transfer, held-out results, and the staged target. This check is not inside the adopt command."
  - id: adopt-desk
    label: "adopt"
    layer: review-deck
    type: service
    initial_state: absent
    position: [3, 1]
    description: "Applies an explicitly selected staged proposal and backs up the existing target if present."
  - id: installed-skill
    label: "Target SKILL.md"
    layer: review-deck
    type: storage
    initial_state: absent
    position: [7, 1]
    description: "Keeps its current contents unless the operator runs adopt."
groups:
  - id: harness-boundary
    label: "Default agent harness"
    members: [inner-loop, shell]
  - id: mcp-boundary
    label: "Shell-bridged MCP"
    members: [mcp-bridge, mcp-server]
  - id: session-boundary
    label: "Session directory"
    members: [live-transcript, snapshot-archive]
  - id: independent-lab
    label: "Independent authoring workstations"
    members: [distill-desk, judge-desk, envgen-desk]
  - id: transfer-lanes
    label: "Compare within each model"
    members: [bench-desk, model-a, model-b, bench-report]
  - id: adoption-boundary
    label: "Operator-controlled adoption"
    members: [staged-proposal, heldout-eval, review-gate, adopt-desk, installed-skill]
flows:
  - {id: task-envelope, from: task-intake, to: inner-loop, label: "Task prompt", kind: data}
  - {id: reply-envelope, from: inner-loop, to: task-intake, label: "Final reply", kind: data}
  - {id: shell-command, from: inner-loop, to: shell, label: "Shell command", kind: control}
  - {id: bridge-command, from: shell, to: mcp-bridge, label: "hammer mcp call", kind: control}
  - {id: server-request, from: mcp-bridge, to: mcp-server, label: "Search arguments as JSON", kind: io}
  - {id: server-reply, from: mcp-server, to: mcp-bridge, label: "MCP tool result", kind: io}
  - {id: bridge-stdout, from: mcp-bridge, to: shell, label: "Bridge stdout", kind: io}
  - {id: shell-result, from: shell, to: inner-loop, label: "Shell result", kind: io}
  - {id: context-edit, from: shell, to: live-transcript, label: "Edited transcript.json", kind: io}
  - {id: saved-context-copy, from: inner-loop, to: snapshot-archive, label: "Previous saved history", kind: data}
  - {id: context-reload, from: live-transcript, to: inner-loop, label: "Edited history for SDK import", kind: data}
  - {id: docs-for-distill, from: lab-inputs, to: distill-desk, label: "Selected docs or code", kind: data}
  - {id: skill-output, from: distill-desk, to: lab-outputs, label: "Portable SKILL.md", kind: data}
  - {id: preferences-input, from: lab-inputs, to: judge-desk, label: "Comparison pool, human answers, seed judge", kind: data}
  - {id: evaluator-output, from: judge-desk, to: lab-outputs, label: "Revised EvaluatorSpec", kind: data}
  - {id: failures-input, from: lab-inputs, to: envgen-desk, label: "Prior failure report", kind: data}
  - {id: tasks-output, from: envgen-desk, to: lab-outputs, label: "Probed tasks and verifiers", kind: data}
  - {id: bench-input, from: lab-inputs, to: bench-desk, label: "Selected suite and candidate skill", kind: data}
  - {id: jobs-a, from: bench-desk, to: model-a, label: "Same task suite, baseline and candidate", kind: control}
  - {id: jobs-b, from: bench-desk, to: model-b, label: "Same task suite, baseline and candidate", kind: control}
  - {id: scores-a, from: model-a, to: bench-desk, label: "Model A verifier scores and token counts", kind: data}
  - {id: scores-b, from: model-b, to: bench-desk, label: "Model B verifier scores and token counts", kind: data}
  - {id: report-output, from: bench-desk, to: bench-report, label: "Matrix, .meta.json, costs.csv", kind: data}
  - {id: optimization-input, from: lab-inputs, to: optimize-desk, label: "Task suite and seed skill for optimize", kind: data}
  - {id: optimization-output, from: optimize-desk, to: lab-outputs, label: "best_skill.md", kind: data}
  - {id: harvest-input, from: live-transcript, to: sleep-desk, label: "Local session history for sleep", kind: data}
  - {id: stage-output, from: sleep-desk, to: staged-proposal, label: "Sleep candidate_skill.md and proposal.json", kind: data}
  - {id: holdout-tasks, from: lab-inputs, to: heldout-eval, label: "Reserved tasks and baseline condition", kind: data}
  - {id: staged-candidate, from: staged-proposal, to: heldout-eval, label: "Candidate skill under test", kind: data}
  - {id: proposal-review, from: staged-proposal, to: review-gate, label: "Proposal and target path", kind: data}
  - {id: transfer-review, from: bench-report, to: review-gate, label: "Per-model transfer evidence", kind: data}
  - {id: holdout-review, from: heldout-eval, to: review-gate, label: "Held-out baseline and candidate reports", kind: data}
  - {id: reviewed-proposal, from: review-gate, to: adopt-desk, label: "Hold until target-model validation passes", kind: control}
  - {id: install-skill, from: adopt-desk, to: installed-skill, label: "Apply staged skill, back up prior file", kind: io}
```

## Before

The task is ready at intake. There is no tool result for this task and no evidence yet that a candidate skill helps. Tool catalogs and untrimmed history can add context, but a narrow tool interface alone cannot show whether a skill transfers to a different model. Hammer uses a replace-mode prompt, an editable transcript, and a meter in the inner loop. It keeps comparisons and changes to skills outside that loop.

```yaml mockitup-metrics
- label: "Model-facing tools in the default inner loop"
  value: 1
  unit: "shell tool"
  status: observed
  source: "README.md"
- label: "Baseline token use on the comparison task"
  value: "[UNMEASURED]"
  unit: "tokens"
  status: unmeasured
```

## Sequence

### Scene 1: Put a task on the bench

```yaml mockitup-scene
id: put-task-on-bench
phase: before
claim_status: observed
duration_sec: 34
camera: {preset: focus, focus_nodes: [task-intake, inner-loop]}
node_states:
  task-intake: active
  inner-loop: active
flow_states:
  task-envelope: active
callouts:
  - {target: task-envelope, text: "Headless task: hammer -p", severity: info}
  - {target: inner-loop, text: "Short replacement prompt", severity: info}
  - {target: shell, text: "Default model tool: shell", severity: info}
user_surface:
  kind: terminal
  title: "Terminal: hammer"
  lines:
    - "$ hammer -p \"<task: find retry guidance in the docs service>\""
    - "# No tool result yet. The model chooses its own commands."
```

A courier takes the task envelope from intake to the Copilot SDK session. The task is to find retry guidance in a configured documentation service. At this point the bench has no tool result and no evidence that a skill would help. Hammer supplies a short replacement prompt and a shell tool. The model chooses its own commands. The outer lab stays out of the run, so no evaluator or skill optimizer handles this envelope.

### Scene 2: Walk the command through the shell

```yaml mockitup-scene
id: walk-command-through-shell
phase: transition
claim_status: observed
duration_sec: 41
camera: {preset: isometric, focus_nodes: [inner-loop, shell, mcp-bridge, mcp-server]}
node_states:
  task-intake: muted
  shell: active
  mcp-bridge: active
  mcp-server: active
flow_states:
  shell-command: active
  bridge-command: active
  server-request: active
  server-reply: active
  bridge-stdout: active
  shell-result: active
callouts:
  - {target: mcp-bridge, text: "A shell command, not another model tool", severity: info}
  - {target: server-request, text: "JSON search arguments", severity: info}
  - {target: bridge-stdout, text: "Result returns on stdout", severity: info}
user_surface:
  kind: terminal
  title: "Shell command run by the model"
  lines:
    - "$ hammer mcp call docs search '{\"query\":\"retry\"}'"
    - "[tool result on stdout]"
    - "[meter] turn [UNMEASURED] | context [UNMEASURED] tok | total in=[UNMEASURED] (cached [UNMEASURED]%) out=[UNMEASURED] | elapsed [UNMEASURED]s"
```

Follow the command envelope to the shell. If a server named `docs` provides a `search` tool, the shell can run `hammer mcp call docs search '{"query":"retry"}'`. The bridge sends the arguments to the server. A return courier brings the tool result to the bridge, which writes to stdout. The shell hands its result back to the loop, and Hammer appends the meter. In bridge mode, the model can use the server without adding its tools to the model's tool list.

### Scene 3: Keep the history before the edit

```yaml mockitup-scene
id: keep-history-before-edit
phase: transition
claim_status: observed
duration_sec: 44
camera: {preset: focus, focus_nodes: [inner-loop, live-transcript, snapshot-archive]}
node_states:
  live-transcript: active
  snapshot-archive: added
  mcp-bridge: muted
  mcp-server: muted
flow_states:
  shell-command: active
  context-edit: active
  shell-result: active
  saved-context-copy: active
  context-reload: active
callouts:
  - {target: live-transcript, text: "Editable session history", severity: info}
  - {target: snapshot-archive, text: "log/outputs/transcript-edit-NNN.json", severity: change}
  - {target: context-reload, text: "Keep the current-turn tail", severity: info}
user_surface:
  kind: output
  title: "Session files after one transcript edit"
  lines:
    - "transcript.json  (edited history)"
    - "log/outputs/transcript-edit-NNN.json  (previous saved history)"
    - "# Reload: import_conversation keeps the current-turn tail"
```

The next shell command can edit `transcript.json`, for example to remove a long tool result after recording its useful facts. Hammer checks that the edited history can be converted for SDK import. Before it takes the edit into use, a courier puts a copy of the previous saved history in `log/outputs/transcript-edit-NNN.json`. A different courier brings the edited history back to the loop. Hammer keeps the new items from the current turn and reloads the SDK conversation with `import_conversation`. An invalid edit does not replace the previous history.

### Scene 4: Visit independent workstations

```yaml mockitup-scene
id: visit-independent-workstations
phase: transition
claim_status: observed
duration_sec: 45
camera: {preset: top, focus_nodes: [lab-inputs, distill-desk, judge-desk, envgen-desk, lab-outputs]}
node_states:
  task-intake: normal
  inner-loop: muted
  shell: muted
  live-transcript: normal
  lab-inputs: active
  distill-desk: active
  judge-desk: active
  envgen-desk: active
  lab-outputs: active
flow_states:
  reply-envelope: active
  docs-for-distill: active
  skill-output: active
  preferences-input: active
  evaluator-output: active
  failures-input: active
  tasks-output: active
callouts:
  - {target: independent-lab, text: "Choose a workstation; no required order", severity: info}
  - {target: skill-output, text: "Reusable SKILL.md", severity: info}
  - {target: evaluator-output, text: "Judge revision from human preferences", severity: info}
  - {target: tasks-output, text: "Synthetic tasks with probed verifiers", severity: info}
user_surface:
  kind: terminal
  title: "Terminal: outer lab workstations"
  lines:
    - "$ hammer distill --from README.md --from docs/ --name release-runbook --goal \"cut and verify a release\" --out skills/release-runbook --model auto"
    - "$ hammer mine select --pool pool.json --out runs/mine --max-pairs 20 --anchor-ratio 0.2"
    - "$ hammer mine ingest --mining-dir runs/mine --answers answers.jsonl --out pairs.jsonl"
    - "$ hammer evalopt --seed examples/seed_evaluator.json --pairs pairs.jsonl --out runs/evalopt --steps 4"
    - "$ hammer envgen --from-report report.json --out runs/envgen/tasks.jsonl --count 6"
```

The reply goes back to the requester. In the outer lab, each courier starts at a different input tray. `distill` takes selected docs or code and writes a `SKILL.md`. At the judge bench, `mine` selects comparison pairs and ingests human answers. `evalopt` uses the resulting preferences and a seed evaluator to revise an `EvaluatorSpec`. At another bench, `envgen` uses failure reports to generate tasks and probe their verifiers. An operator can run any workstation with the required inputs. The session archive does not feed them automatically.

### Scene 5: Check for negative transfer

```yaml mockitup-scene
id: check-negative-transfer
phase: transition
claim_status: observed
duration_sec: 43
camera: {preset: isometric, focus_nodes: [bench-desk, model-a, model-b, bench-report]}
node_states:
  distill-desk: muted
  judge-desk: muted
  envgen-desk: muted
  lab-outputs: muted
  bench-desk: active
  model-a: active
  model-b: active
  bench-report: active
flow_states:
  bench-input: active
  jobs-a: active
  jobs-b: active
  scores-a: active
  scores-b: active
  report-output: active
callouts:
  - {target: transfer-lanes, text: "Run with and without the skill for each model", severity: info}
  - {target: bench-desk, text: "Negative hard-score delta flags negative transfer", severity: warning}
  - {target: bench-report, text: "Inspect the matrix and run provenance", severity: info}
metrics:
  - {label: "Model A hard-score delta versus its baseline", value: "[UNMEASURED]", status: unmeasured}
  - {label: "Model B hard-score delta versus its baseline", value: "[UNMEASURED]", status: unmeasured}
user_surface:
  kind: terminal
  title: "Terminal: hammer bench"
  lines:
    - "$ hammer bench --suite examples/tasks.jsonl --models <model-a>,<model-b> --skill-file examples/skills/concise-coder/SKILL.md --split dev --workers 2 --out bench.json"
    - "# bench.json: negative_transfer is true when delta_hard < 0"
    - "Model A delta_hard: [UNMEASURED]"
    - "Model B delta_hard: [UNMEASURED]"
```

At `hammer bench`, couriers take the same task suite down two model lanes. Each lane runs without the skill and with the candidate. The couriers bring back scores and token counts. The bench subtracts each model's own baseline from its candidate score. A skill could help Model A and lower Model B's hard score. The drop on Model B is negative transfer, even if the average improves. No scores have been measured for this example. Check the matrix before carrying any proposal to adoption review.

### Scene 6: Hold the proposal at the gate

```yaml mockitup-scene
id: hold-proposal-at-gate
phase: after
claim_status: observed
duration_sec: 45
camera: {preset: focus, focus_nodes: [staged-proposal, heldout-eval, review-gate, adopt-desk]}
node_states:
  bench-desk: muted
  model-a: muted
  model-b: muted
  bench-report: normal
  lab-outputs: normal
  optimize-desk: active
  sleep-desk: active
  staged-proposal: active
  heldout-eval: active
  review-gate: active
  adopt-desk: muted
  installed-skill: normal
flow_states:
  optimization-input: active
  optimization-output: active
  harvest-input: active
  stage-output: active
  holdout-tasks: active
  staged-candidate: active
  proposal-review: active
  transfer-review: active
  holdout-review: active
  reviewed-proposal: blocked
  install-skill: hidden
callouts:
  - {target: staged-proposal, text: "Sleep stages; it does not install", severity: info}
  - {target: heldout-eval, text: "Compare on reserved tasks for the target model", severity: info}
  - {target: reviewed-proposal, text: "Stop on regression or missing evidence", severity: warning}
  - {target: adopt-desk, text: "Apply the reviewed proposal only", severity: info}
metrics:
  - {label: "Held-out hard-score delta on the intended model", value: "[UNMEASURED]", status: unmeasured}
user_surface:
  kind: terminal
  title: "Terminal: hammer sleep (no adopt)"
  lines:
    - "$ hammer sleep --project . --skill ./skills/local/SKILL.md"
    - "Staged skill proposal at: <proposal dir>"
    - "Review <candidate SKILL.md> and run `hammer adopt` to apply."
    - "# Operator gate: stop if Model B regressed or lacks held-out evidence."
    - "# hammer adopt is not run in this walkthrough."
```

`optimize` tests skill edits on held-out dev tasks and exports `best_skill.md`. Separately, `sleep` redacts local session records and can stage a candidate that clears its gate. Couriers bring the proposal, transfer matrix, and reports from tasks reserved for adoption review. If Model B regressed or lacks held-out evidence, stop here for Model B. The operator controls this gate. `hammer adopt` applies the staged file and backs up an existing target, but does not run the comparison. No adoption occurs in this walkthrough.

## After

```yaml mockitup-after
status: observed
verification_criteria:
  - "On a controlled valid transcript edit, compare log/outputs/transcript-edit-NNN.json with the saved history before the edit. Confirm the SDK imports the edited history with current-turn items retained."
  - "Confirm baseline.json and candidate.json each report only fizzbuzz-script and the sibling .meta.json files name the same model. Check the logged shared arguments for matching task selection, isolation, and limits. Only the candidate command pins a skill."
  - "For a cross-model decision, inspect each model's hard-score delta against its own no-skill baseline in bench.json. Do not adopt for a model that regresses or lacks held-out evidence."
  - "Before invoking adopt, check proposal.json for the intended target and compare the staged candidate with the intended baseline on reserved tasks for that model. Require the candidate to retain previously passing hard checks."
  - "If adoption is approved, use the reviewed staged directory explicitly. Confirm that the target matches candidate_skill.md and that the backup, when a prior file existed, matches the prior target."
```

`observed` describes the implementation. This plan records no benchmark results and no adopted skill.

Start with the repository's `fizzbuzz-script` task. It is the only `dev` task in `examples/tasks.jsonl` at the inspected revision. Its bundled verifier checks the line count and last line. Treat it as a smoke test; the public example does not qualify as held-out adoption evidence. To review adoption separately, reserve tasks before developing the candidate, rerun the paired evaluation with those tasks and the intended model, and review the proposal's target before using `hammer adopt --staged /path/to/reviewed-proposal`.

Run the comparison in Bash from a fresh, trusted directory outside the Hammer checkout. Hammer, Python, and `jq` must be installed. The commands use a fixed model ID from `hammer models`, a shared empty MCP config, the same per-prompt budgets, and separate isolated workdirs. The OS sandbox flags need a supported macOS or Linux backend. Adjust `repo` to point to the inspected Hammer checkout.

```bash
hammer login
hammer check
hammer models
read -r -p 'Model ID for both runs: ' model
: "${model:?Choose a concrete model ID from hammer models}"
repo="$HOME/git/hammer"
mkdir -p "$PWD/eval-work"
export TMPDIR="$PWD/eval-work"
printf '%s\n' '{"mcpServers":{}}' > mcp-empty.json

common=(--suite "$repo/examples/tasks.jsonl" --split dev --model "$model"
        --max-turns 8 --max-tokens 8000 --turn-timeout 180
        --workers 1 --rollouts-k 1 --shell bash --mcp-config "$PWD/mcp-empty.json"
        --sandbox os --sandbox-no-network)
printf 'Shared eval arguments:'
printf ' %q' "${common[@]}"
printf '\n'

baseline_rc=0
hammer eval "${common[@]}" --out baseline.json || baseline_rc=$?
candidate_rc=0
hammer eval "${common[@]}" \
  --skill-file "$repo/examples/skills/concise-coder/SKILL.md" \
  --out candidate.json || candidate_rc=$?
printf 'Baseline exit: %s; candidate exit: %s\n' "$baseline_rc" "$candidate_rc"
jq '{task: .outcomes[0].task_id, passed, mean_hard, total_input_tokens,
     total_output_tokens, total_turns, errors: .outcomes[0].errors}' \
   baseline.json candidate.json
```

## Constraints

- Inspect the source read-only. Run any comparison in a separate trusted directory. `hammer eval` approves tool calls automatically; use trusted tasks and skill files.
- The MCP search is illustrative. It requires a configured `docs` server with the stated tool. Native MCP and optional vision change the model-facing tool set and are outside this cutaway.
- The archive preserves the previous saved history when Hammer detects a valid edit. If the SDK rejects the reload, Hammer can restore the last good copy. The archive is not an automatic training feed, and session material may need review before reuse or sharing.
- Shared limits are not shared token consumption. Compare scores first, then compare usage and check for verifier, runtime, or allowance failures. One rollout on one task cannot establish general transfer.
- Model A and Model B are comparison roles, not measured outcomes. Keep their benchmark deltas and the held-out gain marked `[UNMEASURED]` until reports exist.
