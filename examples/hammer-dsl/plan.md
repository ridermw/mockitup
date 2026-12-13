# hammer in the mockitup lexicon

This plan is the `examples/hammer-drafting` plan written in the compact mockitup lexicon (see `docs/LEXICON.md`). The `mockitup` compiler desugars this block to the same canonical storyboard IR and runs the same truthfulness rules. The lexicon form adds per-scene node tooltips and authored `animate` beats (explode, X-ray, assemble).

All facts come from a read-only inspection of `ridermw/hammer`. Runtime values that were not measured stay `[UNMEASURED]`.

```mockitup
%% hammer: the Bitter Lesson architecture, from thesis to shipped system.

world "hammer: The Bitter Lesson Architecture"
subtitle "A 1-tool inner loop and an evidence-gated AgentOpt outer loop"
status observed
style drafting
theme paper-drafting

scope:
  This plan explains the architecture of `ridermw/hammer` as it exists in the repository today. All facts come from a read-only inspection of `README.md`, `docs/workflows.md`, `docs/citations.md`, `src/hammer/prompt.md`, and module names in `src/hammer/`.

  The opening scene contrasts `hammer` with a conventional multi-tool agent harness. That contrast is an architectural thesis taken from the Freehand paper cited in `docs/citations.md`. It is not a measured benchmark. This plan does not claim token savings, speed gains, or pass-rate gains for `hammer`.

  nongoal "No benchmark of `hammer` against any other agent harness."
  nongoal "No claims about Copilot model quality."
  nongoal "No description of roadmap items that the repository does not ship."

layer operator "Operator"
layer outer "AgentOpt outer loop"
layer model "Model session"
layer harness "Harness (what the model sees)"
layer state "State and evidence on disk"

%% Operator
actor   engineer       "Engineer"                       @ operator : "Runs hammer from a terminal, an ACP client, or a headless job."
%% AgentOpt outer loop
service distill        "distill (Resource2Skill)"       @ outer absent : "hammer distill converts docs or source trees into a portable SKILL.md."
compute eval-bench     "eval + bench (SkillLens)"       @ outer absent : "hammer eval runs task suites. hammer bench builds a models x skills transfer matrix and flags negative transfer."
service mine-evalopt   "mine + evalopt (EvalOpt)"       @ outer absent : "Mines high-disagreement pairs and evolves a structured EvaluatorSpec judge."
service envgen         "envgen (EnvOpt)"                @ outer absent : "Synthesizes and probes new tasks and verifiers from prior failure reports."
compute skillopt       "optimize / sleep (SkillOpt)"    @ outer absent : "Text-space skill optimization with separate executor and optimizer models. sleep harvests secret-redacted sessions."
service heldout-gate   "Held-out dev gate"              @ outer absent : "_passes_gate in src/hammer/skillopt.py. Rejects candidates with no dev gain or, with --no-regression, any regressed task."
storage skill-store    "SKILL.md (adopted)"             @ outer absent : "Skill files attached to sessions with --skills or --skill-file. hammer adopt installs a staged proposal with a backup."
%% Model session
compute copilot-model  "Copilot SDK session"            @ model : "Continuous GitHub Copilot SDK model session that receives the prompt, tool results, and meter line."
%% Harness (what the model sees)
service conv-prompt    "Long orchestration prompt"      @ harness : "Thesis element: a conventional harness encodes workflow policy in a long system prompt."
queue   conv-tools     "Multi-tool registry"            @ harness : "Thesis element: a conventional harness exposes one tool schema per feature."
queue   conv-mcp       "Injected MCP schemas"           @ harness : "Thesis element: MCP server tools added directly to the model tool list."
service prompt-md      "prompt.md (~200 words)"         @ harness absent : "src/hammer/prompt.md, installed with mode=replace."
compute shell-tool     "Shell tool (bash / powershell)" @ harness absent : "The single tool. Process-tree timeouts, background_after_s, and output spilling to log/outputs/."
service meter          "1-line resource meter"          @ harness absent : "src/hammer/meter.py. Appends turn number, context size, tokens, and elapsed time after each turn."
service mcp-bridge     "hammer mcp bridge"              @ harness absent : "src/hammer/mcp_bridge.py. Calls configured MCP servers through the shell in default cli mode."
service os-sandbox     "OS sandbox (optional)"          @ harness absent : "src/hammer/sandbox.py. --sandbox os uses sandbox-exec on macOS or bwrap on Linux. Default is off. Fails closed."
%% State and evidence on disk
storage transcript     "transcript.json"                @ state absent : "Model-owned editable context. The framework writes it after every turn."
storage output-archive "log/outputs/"                   @ state absent : "Spilled shell output and pre-edit transcript snapshots (transcript-edit-NNN.json)."
storage provenance     "*.meta.json + costs.csv"        @ state absent : "src/hammer/provenance.py. Config and input fingerprints plus an append-only cost log."

group conventional-harness "Conventional harness (thesis)" { conv-prompt, conv-tools, conv-mcp }
group inner-loop "Freehand inner loop" { prompt-md, shell-tool, meter, mcp-bridge, os-sandbox }
group outer-loop "AgentOpt outer loop" { distill, eval-bench, mine-evalopt, envgen, skillopt, heldout-gate, skill-store }

engineer      --> copilot-model  : "Task prompt" control
conv-prompt   --> copilot-model  : "Long instructions" data
copilot-model --> conv-tools     : "Select among many tools" control
conv-mcp      --> copilot-model  : "Injected tool schemas" data
prompt-md     --> copilot-model  : "System prompt (mode=replace)" data
copilot-model --> shell-tool     : "One shell call" control
meter         --> copilot-model  : "Meter line per turn" data
copilot-model --> transcript     : "Edit transcript.json" io
transcript    --> output-archive : "Pre-edit snapshot" io
transcript    --> copilot-model  : "import_conversation on edit" data
shell-tool    --> output-archive : "Output spill" io
shell-tool    --> mcp-bridge     : "hammer mcp call" control
shell-tool    --> os-sandbox     : "Optional confinement" control
distill       --> skill-store    : "Distilled SKILL.md" data
skill-store   --> eval-bench     : "Skill under test" data
mine-evalopt  --> eval-bench     : "Evolved EvaluatorSpec" data
eval-bench    --> envgen         : "Failure report" event
envgen        --> eval-bench     : "Probed synthetic tasks" data
eval-bench    --> skillopt       : "Dev scores" data
transcript    --> skillopt       : "sleep: redacted sessions" data
skillopt      --> heldout-gate   : "Candidate skill" control
heldout-gate  --> skill-store    : "adopt only if gate passes" control
eval-bench    --> provenance     : "meta.json + costs.csv" io
skill-store   --> copilot-model  : "--skills / --skill-file" data

before:
  The baseline is an architectural thesis, not a measured system. The Freehand paper, cited in `docs/citations.md` as "Freehand: The Bitter Lesson Comes to Agent Harnesses", argues that harness designers add structure that general models do not need. In a conventional harness, each new feature adds a tool schema, more prompt policy, and more injected MCP schemas. The model must read and select from this surface on every turn.

  This plan does not measure a conventional harness. Its tool count, prompt length, and schema token cost stay `[UNMEASURED]`. The problem statement is the thesis that `hammer` is built to test: keep the inner loop small, and move knowledge and improvement into a separate loop that must show evidence.

  metric "Tool schemas exposed by a conventional harness" = [UNMEASURED] (unmeasured)
  metric "Conventional system prompt length" = [UNMEASURED] "words" (unmeasured)
  metric "Context tokens spent on tool schemas per turn" = [UNMEASURED] "tokens" (unmeasured)

scene conventional-thesis "The Conventional Harness Thesis"
  phase before
  claim observed
  duration 40
  camera focus conv-tools, conv-mcp, conv-prompt, copilot-model
  state copilot-model=active conv-prompt=active conv-tools=bottleneck conv-mcp=bottleneck
  flow engineer->copilot-model active
  flow conv-prompt->copilot-model active
  flow copilot-model->conv-tools bottleneck
  flow conv-mcp->copilot-model bottleneck
  callout conventional-harness "Thesis from Freehand paper, not a benchmark" info
  callout conv-tools "Each feature adds a tool schema" warning
  callout conv-mcp "MCP tools added to the tool list" warning
  callout conv-prompt "Workflow policy lives in the prompt" info
  metric "Tool schemas exposed by a conventional harness" = [UNMEASURED] (unmeasured)
  metric "Context tokens spent on tool schemas per turn" = [UNMEASURED] "tokens" (unmeasured)
  surface output "Conventional harness (thesis, not measured)"
    | Task: inspect this repo and summarize the test suite
    | Prompt: long orchestration prompt with workflow policy
    | Tool schemas in the tool list: [UNMEASURED]
    | MCP tool schemas in the tool list: [UNMEASURED]
    | Context tokens on tool schemas per turn: [UNMEASURED]
    | Source: Freehand paper thesis. No hammer run.
  say:
    This scene shows a thesis. It is not a measurement. The Freehand paper, which `hammer` cites, describes a common harness pattern.

    The engineer sends a task. The harness gives the model a long orchestration prompt. It also gives the model one tool schema for each feature and the schemas of every connected MCP server. The model must read this surface and select a tool on every turn.

    We did not measure the cost of this pattern. The tool count and the token cost stay unmeasured. The next scenes show what `hammer` keeps and what it removes.

scene one-tool-inner-loop "One Prompt, One Shell Tool, One Meter"
  phase transition
  claim observed
  duration 40
  camera focus prompt-md, shell-tool, meter, copilot-model
  tooltip shell-tool "The only tool in the default loop. It runs bash on POSIX and powershell on Windows."
  tooltip meter "Appends one line per turn: turn, context size, tokens, elapsed time."
  state conv-prompt=removed conv-tools=removed conv-mcp=removed prompt-md=added shell-tool=added meter=added copilot-model=active
  flow conv-prompt->copilot-model hidden
  flow copilot-model->conv-tools hidden
  flow conv-mcp->copilot-model hidden
  flow engineer->copilot-model active
  flow prompt-md->copilot-model active
  flow copilot-model->shell-tool active
  flow meter->copilot-model active
  callout prompt-md "211 words incl. placeholders, mode=replace" change
  callout shell-tool "Only tool: bash on POSIX, powershell on Windows" change
  callout meter "1 line per turn: turn, context, tokens, time" change
  metric "System prompt length" = 211 "words" (observed, source: "src/hammer/prompt.md (wc -w, includes {shell_tool} and {image_part} placeholders); README.md states ~200 words")
  metric "Tools exposed to the model in the default loop" = 1 "tool" (observed, source: "README.md (Architecture: one shell tool); src/hammer/prompt.md (Tool: {shell_tool})")
  metric "Meter lines appended per turn" = 1 "line" (observed, source: "src/hammer/prompt.md; src/hammer/meter.py")
  surface terminal "Terminal: hammer"
    | $ hammer -p "inspect this repo and summarize the test suite"
    | [model answer]
    | [meter] turn [UNMEASURED] | context [UNMEASURED] tok | total in=[UNMEASURED] (cached [UNMEASURED]%) out=[UNMEASURED] | elapsed [UNMEASURED]s | session <id>
  say:
    `hammer` removes the orchestration prompt and the tool registry. The model sees three things.

    First, the prompt in `src/hammer/prompt.md`. It has about 200 words and replaces the default system prompt. It tells the model to manage its own approach and its own context.

    Second, one shell tool. It is `bash` on POSIX and `powershell` on Windows. It has process-tree timeouts and can move long commands to the background.

    Third, a resource meter. After each turn, the framework appends one line with the turn number, context size, tokens, and elapsed time.

scene editable-transcript "Editable Context With a Pre-Edit Archive"
  phase transition
  claim observed
  duration 40
  camera focus transcript, output-archive, copilot-model
  tooltip transcript "The model can edit this file. hammer reloads it with import_conversation when it changes."
  state transcript=added output-archive=added copilot-model=active
  flow copilot-model->transcript active
  flow transcript->output-archive active
  flow transcript->copilot-model active
  flow shell-tool->output-archive active
  callout transcript "Model edits its own context file" change
  callout output-archive "Pre-edit copy: transcript-edit-NNN.json" change
  callout transcript->copilot-model "Reload only when the file changes" info
  metric "Pre-edit snapshot file pattern" = "log/outputs/transcript-edit-NNN.json" (observed, source: "README.md (Architecture); src/hammer/transcript.py")
  metric "Context reduction from transcript edits" = [UNMEASURED] "tokens" (unmeasured)
  surface terminal "hammer REPL"
    | > /transcript
    | <session dir>/transcript.json
    | # After the model edits transcript.json, the pre-edit copy is:
    | <session dir>/log/outputs/transcript-edit-NNN.json
  say:
    The framework writes the session to `transcript.json` after every turn. The model can edit this file with the shell tool. It can remove, shorten, or reorder old content.

    When the file changes, `hammer` reloads the session with `import_conversation`. Before it uses the edited file, it copies the old version to `log/outputs/transcript-edit-NNN.json`. An edit never destroys the previous context.

    Long shell output also goes to `log/outputs/`. We did not measure how many tokens these edits save. That value stays unmeasured.

scene mcp-and-sandbox "MCP and Sandbox Without New Tools"
  phase transition
  claim observed
  duration 40
  camera focus shell-tool, mcp-bridge, os-sandbox
  animate explode
  tooltip mcp-bridge "Default cli mode: MCP servers are called through the shell. Zero MCP schemas reach the tool list."
  tooltip os-sandbox "Off by default. --sandbox os uses sandbox-exec (macOS) or bwrap (Linux) and fails closed."
  state copilot-model=normal mcp-bridge=added os-sandbox=added shell-tool=active
  flow copilot-model->shell-tool active
  flow shell-tool->mcp-bridge active
  flow shell-tool->os-sandbox active
  callout mcp-bridge "cli mode: zero MCP schemas in tool list" change
  callout os-sandbox "Opt-in: sandbox-exec or bwrap, fails closed" change
  callout shell-tool->mcp-bridge "Output pipes into jq or Python" info
  metric "MCP schemas injected into the model tool list (default cli mode)" = 0 "schemas" (observed, source: "docs/workflows.md (MCP Configuration: cli bridge)")
  metric "OS sandbox backends" = 2 "backends" (observed, source: "README.md (Native OS sandbox); src/hammer/sandbox.py")
  metric "Token savings of cli mode versus --mcp-native" = [UNMEASURED] "tokens" (unmeasured)
  surface terminal "Terminal: hammer mcp and --sandbox os"
    | $ hammer mcp list
    | [configured servers]
    | $ hammer mcp tools docs
    | $ hammer mcp call docs search '{"query": "retry"}' | jq .
    | $ hammer --sandbox os -p "<task>"
    | # If no backend is found on macOS, hammer refuses to run:
    | OS sandbox (--sandbox os) requires /usr/bin/sandbox-exec on macOS, but it was not found.
  say:
    New capabilities do not add new tools. In the default `cli` mode, `hammer` puts zero MCP schemas in the tool list. The prompt gets one line that names the configured servers. The model calls them through the shell with `hammer mcp list`, `hammer mcp tools`, and `hammer mcp call`.

    The optional OS sandbox also works under the same shell tool. With `--sandbox os`, it uses `sandbox-exec` on macOS or `bwrap` on Linux. The default is off. If no backend is available, it fails closed. We did not measure token savings against `--mcp-native`.

scene evidence-gated-outer-loop "The Evidence-Gated Outer Loop"
  phase transition
  claim observed
  duration 45
  camera overview
  animate explode, xray
  tooltip heldout-gate "_passes_gate in src/hammer/skillopt.py. No dev gain, or a regression with --no-regression, rejects the candidate."
  state prompt-md=muted meter=muted mcp-bridge=muted os-sandbox=muted shell-tool=muted output-archive=muted distill=added eval-bench=active mine-evalopt=added envgen=added skillopt=added heldout-gate=active skill-store=added provenance=added
  flow copilot-model->shell-tool idle
  flow shell-tool->mcp-bridge idle
  flow shell-tool->os-sandbox idle
  flow distill->skill-store active
  flow skill-store->eval-bench active
  flow mine-evalopt->eval-bench active
  flow eval-bench->envgen active
  flow envgen->eval-bench active
  flow eval-bench->skillopt active
  flow transcript->skillopt active
  flow skillopt->heldout-gate active
  flow heldout-gate->skill-store active
  flow eval-bench->provenance active
  callout outer-loop "6 papers mapped to subcommands" info
  callout eval-bench "bench flags negative transfer: delta_hard < 0" warning
  callout heldout-gate "No dev gain or a regression: candidate rejected" change
  callout provenance "Every run: meta.json + append-only costs.csv" info
  metric "AgentOpt papers mapped to hammer subcommands" = 6 "papers" (observed, source: "docs/workflows.md (AgentOpt Outer-Loop Workflows table)")
  metric "Negative-transfer rule" = "delta_hard < 0" (observed, source: "src/hammer/bench.py (negative_transfer field)")
  metric "Cross-model pass-rate delta from adopted skills" = [UNMEASURED] (unmeasured)
  surface terminal "Terminal: hammer outer loop"
    | $ hammer eval --suite examples/tasks.jsonl --skills examples/skills --workers 2 --out report.json
    | $ hammer bench --suite examples/tasks.jsonl --models <model-a>,<model-b> --skill-file examples/skills/concise-coder/SKILL.md --split dev --workers 2 --out bench.json
    | $ hammer optimize --suite examples/tasks.jsonl --skill examples/skills/concise-coder/SKILL.md --no-regression --out runs/opt
    | Epoch | Mode | Train | Dev Before | Dev After | Gate | Reason
    | [n] | [mode] | [UNMEASURED] | [UNMEASURED] | [UNMEASURED] | REJECT | no dev gain (hard [UNMEASURED] -> [UNMEASURED], soft [UNMEASURED] -> [UNMEASURED])
  say:
    Domain knowledge and improvement live outside the inner loop. `hammer distill` turns docs into a `SKILL.md`. `hammer eval` scores the skill on a task suite. `hammer bench` runs a models by skills matrix and flags negative transfer when a skill makes a model worse.

    `hammer mine` and `hammer evalopt` evolve the judge. `hammer envgen` builds new tasks from failures. `hammer optimize` and `hammer sleep` propose skill edits. A held-out dev gate rejects any candidate with no gain. Each run writes `*.meta.json` and `costs.csv`. We did not measure cross-model pass-rate deltas.

scene adopt-truth-boundary "Adopt With a Clear Truth Boundary"
  phase after
  claim observed
  duration 45
  camera isometric
  animate assemble, solid
  tooltip skill-store "Attach only skills that passed the held-out gate. hammer adopt keeps a backup."
  state engineer=active prompt-md=normal meter=normal mcp-bridge=normal os-sandbox=normal shell-tool=normal output-archive=normal eval-bench=normal heldout-gate=normal skill-store=active
  flow engineer->copilot-model active
  flow copilot-model->shell-tool active
  flow skillopt->heldout-gate active
  flow heldout-gate->skill-store active
  flow skill-store->copilot-model active
  callout engineer "Start: hammer login, then hammer check" info
  callout inner-loop "Observed: 1 shell tool, editable transcript" info
  callout skill-store "Attach only skills that passed the gate" change
  callout eval-bench "Your repo: unmeasured until hammer bench runs" warning
  metric "Starter tasks in examples/tasks.jsonl" = 4 "tasks" (observed, source: "docs/workflows.md (Starter Kit table); examples/tasks.jsonl")
  metric "Pass-rate change after adopt on your repository" = [UNMEASURED] (unmeasured)
  metric "Token cost difference versus a conventional harness" = [UNMEASURED] "tokens" (unmeasured)
  surface terminal "Terminal: hammer start and adopt"
    | $ hammer login
    | $ hammer check
    | $ hammer sleep --project . --skill ./skills/local/SKILL.md
    | Sleep cycle finished: no candidate improved the held-out gate; nothing staged.
    | $ hammer adopt
    | No staged skill proposals found under ~/.hammer/staged/.
  say:
    This is the system you can use today. Install it with `uv tool install --python 3.12 .`. Run `hammer login`, then `hammer check`. Run `hammer -p` with a task for a headless job.

    To improve a skill, run `hammer eval` on `examples/tasks.jsonl`. Then run `hammer bench` across the models you use. Run `hammer optimize` with `--no-regression`, or run `hammer sleep`. Run `hammer adopt` only after the gate passes.

    The architecture is observed in the repository. Its gains on your work are not measured. Measure them before you claim them.

after observed:
  verify "`hammer check` exits successfully and reports live auth, models, the shell tool, and the meter."
  verify "`src/hammer/prompt.md` contains about 200 words and names exactly one tool (`{shell_tool}`)."
  verify "After the model edits `transcript.json`, a file `log/outputs/transcript-edit-NNN.json` holds the pre-edit content."
  verify "In default `cli` mode, the session tool list contains no MCP schemas, and `hammer mcp list` prints the configured servers."
  verify "`hammer bench --suite examples/tasks.jsonl --models <A>,<B> --skill-file <SKILL.md> --out bench.json` writes `bench.json` with a `negative_transfer` value for each model and skill cell, plus `*.meta.json` and a `costs.csv` row."
  verify "`hammer optimize ... --no-regression --out runs/opt` rejects any candidate that regresses a passing dev task, and `hammer sleep` stages nothing when no candidate passes the held-out gate."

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

constraints:
  constraint "The conventional multi-tool harness in Scene 1 is an architectural thesis from the Freehand paper. This plan did not build or measure it."
  constraint "No metric in this plan reports performance. All performance and improvement values are `[UNMEASURED]`."
  constraint "The prompt word count (211) comes from `wc -w` on `src/hammer/prompt.md` and includes template placeholders. The README states \"~200 words\"."
  constraint "`--view-media` adds a second tool (`view_media`). It is opt-in. The 1-tool claim applies to the default loop."
  constraint "`--mcp-native` forwards MCP servers to the Copilot SDK and adds `mcp:*` tools. The zero-schema claim applies only to the default `cli` mode."
  constraint "`hammer acp` runs shell commands with automatic permission approval. Use it only with trusted clients and workspaces."
  constraint "The OS sandbox is off by default and requires `sandbox-exec` (macOS) or `bwrap` (Linux). It fails closed when no backend is available."
  constraint "The held-out gate compares dev scores on the supplied suite. A small suite (the starter kit has 4 tasks) gives weak evidence."
  constraint "Negative transfer is model-specific. A skill that helps one model can hurt another. Validate each model before `hammer adopt`."
  constraint "`hammer` requires Python 3.11+ and a GitHub Copilot subscription. It is not affiliated with Microsoft."
  constraint "This plan was authored from a read-only inspection. No file in `ridermw/hammer` was changed."
```
