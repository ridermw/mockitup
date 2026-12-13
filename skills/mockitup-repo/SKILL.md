---
name: mockitup-repo
description: Use this skill when a user wants a read-only inspection of an existing repository turned into a validated mockitup plan.md that explains why the repository exists, how it works, and what a user can do with it today.
---

# mockitup-repo

This skill reads an existing repository and writes a `mockitup` plan that explains it. The plan answers three questions:

1. **Before:** Why does this repository exist? What problem or research gap caused it?
2. **Sequence:** How do its real modules, data paths, and control loops solve that problem?
3. **After:** What can a user do with it today? What is only on the roadmap?

Use `references/repo-audit-checklist.md` during the inspection. Write the plan in the mockitup lexicon (one ```` ```mockitup ```` block). Start from `references/plan-template-dsl.md` in the `mockitup-plan` skill, or run `mockitup init <path> --lexicon`. For the grammar, see `docs/LEXICON.md`. For error codes and fixes, use the `mockitup-plan` skill. `examples/hammer-dsl/plan.md` is a complete repository audit in the lexicon.

## Rules that do not change

1. **Read only.** Do not create, edit, move, or delete any file in the target repository. Do not run commands that write to it: no installs, builds, formatters, git commits, branch changes, or generated caches. Read files and list directories only.
2. **Write the plan outside the target.** The default destination is `examples/<repo-name>/plan.md` inside the `mockitup` checkout. Use another path only if the user names one. Write into the target repository only if the user asks for it explicitly.
3. **Every fact needs evidence.** Record a `file:line` reference for each fact. If you cannot point at a line, the fact is not observed.
4. **Do not invent numbers.** Use a number only if a file in the repository states it. Put that file in the metric `source`. Otherwise use `"[UNMEASURED]"` with `status: unmeasured`.
5. **Separate today from the roadmap.** A feature in the code is `observed`. A feature in a roadmap, TODO, issue, or "future work" note is `planned`.
6. Write in short, direct technical sentences. Do not use marketing words. Do not use em dashes.

## Workflow

### Step 1: Confirm the target and the destination

Ask the user for the repository path or checkout. Confirm the output path. If the user gives no path, use `examples/<repo-name>/plan.md` in the `mockitup` checkout.

### Step 2: Inspect the repository (read only)

Follow `references/repo-audit-checklist.md`. Read the files in the order it lists. Record each fact with its `file:line` evidence and a status (`observed` or `planned`). Keep the notes in your working context or in a scratch file outside the target repository.

Stop when you can answer these questions with evidence:

- Which problem does the repository solve, and for whom?
- What are the entry points (CLI commands, APIs, scripts)?
- What are the main modules, and what does each one own?
- Which data and control paths connect the modules?
- Which loops exist (request loop, agent loop, build loop, evaluation loop)?
- What files or state does the system write?
- What can a user run today, and how do they check that it worked?
- What is planned but not built?

### Step 3: Map the repository to the plan

1. **Layers.** Map architectural tiers to layers. Examples: user and CLI at the top, runtime in the middle, storage at the bottom.
2. **Nodes.** Map each real module, store, or external actor to one node. Use the module name in the label. Put the file path in the description (the text after `:`). The viewer shows it in the node tooltip.
3. **Flows.** Map each real call, file write, or event to one flow. Use only paths that the code shows.
4. **Groups.** Frame modules that form one subsystem.
5. **Roadmap components.** The `## After` status must match every `after` scene. An After block that describes the code today is `observed`, so it cannot also show planned nodes as part of the end state. Leave roadmap components out of the topology, and list them in the After prose and in `## Constraints`. Add them as `absent` nodes only if the user wants a planned narrative with `status: planned`.

### Step 4: Write the narrative

- **Before scenes** (`phase: before`, `claim_status: observed`): state the problem the repository addresses. Ground it in the README, docs, or citations.
- **Transition scenes** (`phase: transition`, `claim_status: observed`): walk through the real modules and loops in the order a request or task moves through them. One main path per scene.
- **After scenes** (`phase: after`): state what a user can do today. Give the entry commands. Give a verification step for each command, for example the expected output or file. Use `claim_status: observed` for capabilities in the code. Keep roadmap items in the After prose and in `## Constraints`, labeled as planned.
- **`## After` block:** use `status: observed` when the after scenes describe the code as it is. List verification criteria that a new user can run.
- **`## Constraints`:** list known limits, roadmap items, open questions, and claims that you could not verify.

Keep each scene script at 120 words or fewer. Use at most 4 callouts per scene.

Add a `tooltip <node> "text"` line when a scene needs a detail that the node description does not give, for example the function that enforces a gate.

### Step 4b: Add a user surface to each scene

Add a `surface` statement (YAML: `user_surface`) to each scene. It shows what a user of the repository types and sees in that scene. Follow the surface rules in the `mockitup-plan` skill. For a repository audit, also apply these rules:

1. Derive each line from a command example in the repository's README or docs. Record the `file:line` for each command in your notes.
2. Copy commands, flags, and file paths exactly. Never invent a flag, a subcommand, or an option value.
3. Prefer documented output. If the docs do not show the output, you may read the source code for the exact message format, for example a `print` or format string. Record that `file:line` too.
4. Write `[UNMEASURED]` for each runtime value that no cited source measures: tokens, context size, counts, sizes, and times.
5. Use placeholders such as `<session dir>` or `[path]` for values that change per run.
6. Match the surface to the scene. A scene about an archive shows the archive path. A scene about a gate shows the gate command and its documented refusal message.
7. Pick `terminal` for a typed command and its output, `output` for file or report content, and `ui` for interface text.

### Step 5: Validate and fix

Run:

```sh
mockitup validate <plan.md>
```

Fix each error with the error table in the `mockitup-plan` skill. Repeat until 0 errors. Keep `[UNMEASURED]` warnings. Do not replace them with guesses.

### Step 6: Preview and refine

Run:

```sh
mockitup dev <plan.md>
```

Step through the scenes with the user. Check that no roadmap item looks finished and that every number has a source. Edit, validate, and preview again. When the user is satisfied, run `mockitup build <plan.md> --out <dir>`. To share the walkthrough as a deck, a script, or a video, run `mockitup export <plan.md> --format all --out <dir>`. To time visual beats to the voiceover, add `<mark:name/>` cue marks to the scene scripts and link callouts with `cue name`. The `audio-manifest` and `video` exports write SSML marks and `captions.vtt`. The viewer Narration toggle reads the walkthrough aloud in Playback mode. If the target is a product with a physical or visual form, use `stage assembly` and `part` primitives to reproduce it. See `examples/pocket-arcade-decompile/plan.md`, which reproduces the Pocket Arcade handheld with a live screen and clickable controls.

### Step 7: Confirm isolation

Before you finish, confirm that the target repository has no changes. If it is a git repository, run `git -C <target> status --porcelain` and check that the output is empty, or that it matches the state before you started.

## Report to the user

When you finish, report:

- The plan path.
- The validate result: errors and warnings.
- The facts you could not verify, and how the plan marks them.
- The source `file:line` for each `user_surface` command and output format.
- Confirmation that the target repository has no changes.
