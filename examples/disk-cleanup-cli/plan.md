---
mockitup: 1
title: "Disk Cleanup CLI"
subtitle: "Safe local disk reclamation workflow"
overall_status: planned
visual_style: drafting
---

## Scope

This plan describes a command-line tool that frees space on one local disk. The tool scans the disk, applies cleanup rules, and shows a dry-run report. It moves files to a quarantine folder only after the user confirms. It writes every move to an audit log.

The boundary is one local machine and one user account. Network drives, cloud storage, and other users' files are outside the boundary.

Non-goals:
- Permanent deletion. The tool moves files to quarantine. The user empties quarantine with a separate command.
- Automatic scheduled runs. Every run starts from a user command.
- Cleanup of system directories that the operating system manages.

```yaml mockitup-system
layers:
  - { id: operator, label: "Operator", order: 2 }
  - { id: engine, label: "Cleanup engine", order: 1 }
  - { id: disk, label: "Local disk", order: 0 }
nodes:
  - { id: user, label: "Developer", layer: operator, type: actor, description: "Person who needs free disk space" }
  - { id: manual-rm, label: "Manual rm workflow", layer: operator, type: service, description: "Current practice: du to find large folders, rm -rf to delete them" }
  - { id: cli, label: "cleanup CLI", layer: operator, type: service, initial_state: absent, description: "Planned entry point: cleanup scan, cleanup apply, cleanup restore" }
  - { id: report, label: "Dry-run report", layer: operator, type: service, initial_state: absent, description: "Planned list of candidate files, sizes, and the rule that matched each one" }
  - { id: scanner, label: "Scanner", layer: engine, type: compute, initial_state: absent, description: "Planned read-only walk of file metadata" }
  - { id: rules, label: "Rule set", layer: engine, type: service, initial_state: absent, description: "Planned match rules, for example build caches and old package archives" }
  - { id: filesystem, label: "File system", layer: disk, type: storage, description: "The user's local disk" }
  - { id: quarantine, label: "Quarantine", layer: disk, type: storage, initial_state: absent, description: "Planned trash folder that keeps moved files until the user empties it" }
  - { id: audit-log, label: "Audit log", layer: disk, type: storage, initial_state: absent, description: "Planned append-only record of every move and restore" }
groups:
  - { id: cleanup-engine, label: "Cleanup engine", members: [scanner, rules] }
  - { id: safety-net, label: "Safety net", members: [quarantine, audit-log] }
flows:
  - { id: user-manual, from: user, to: manual-rm, label: "types du and rm -rf", kind: control }
  - { id: manual-delete, from: manual-rm, to: filesystem, label: "direct delete", kind: io }
  - { id: user-cli, from: user, to: cli, label: "command and confirmation", kind: control }
  - { id: cli-scanner, from: cli, to: scanner, label: "start scan", kind: control }
  - { id: scanner-read, from: scanner, to: filesystem, label: "read metadata only", kind: io }
  - { id: scanner-rules, from: scanner, to: rules, label: "file candidates", kind: data }
  - { id: rules-report, from: rules, to: report, label: "matched files and reasons", kind: data }
  - { id: report-user, from: report, to: user, label: "dry-run list", kind: data }
  - { id: move-quarantine, from: filesystem, to: quarantine, label: "move, not delete", kind: io }
  - { id: cli-audit, from: cli, to: audit-log, label: "append record", kind: event }
```

## Before

Today the developer frees space by hand. The developer runs `du` to find large folders and then runs `rm -rf` on them. This path has three failure modes. The developer can delete the wrong folder. The deletion has no undo. No record shows what was deleted or why.

We have not measured how much space the manual path frees or how often it deletes the wrong file. The metrics below stay unmeasured until we record them.

```yaml mockitup-metrics
- { label: "Undo path after rm -rf", value: "none", status: observed, source: "rm(1) manual page: rm unlinks files and does not move them to a trash folder" }
- { label: "Free space on the developer disk", value: "[UNMEASURED]", status: unmeasured }
- { label: "Space freed by one manual cleanup", value: "[UNMEASURED]", status: unmeasured }
- { label: "Wrong deletions per month", value: "[UNMEASURED]", status: unmeasured }
```

## Sequence

### Scene 1: Manual cleanup today

```yaml mockitup-scene
id: manual-cleanup
phase: before
claim_status: observed
duration_sec: 12
camera: { preset: overview }
node_states: { manual-rm: bottleneck, filesystem: active }
flow_states: { user-manual: active, manual-delete: bottleneck }
callouts:
  - { target: manual-delete, text: "rm -rf has no undo", severity: warning }
  - { target: user, text: "Decides by folder size alone", severity: warning }
metrics:
  - { label: "Undo path after rm -rf", value: "none", status: observed, source: "rm(1) manual page" }
user_surface:
  kind: terminal
  title: "Terminal: manual cleanup today"
  lines:
    - "$ du [folder]"
    - "[UNMEASURED]  [folder]"
    - "$ rm -rf [folder]"
    - "# No undo. rm unlinks files and keeps no copy."
```

This is the current path. The developer runs du, finds a large folder, and runs rm -rf on it.

The delete goes straight to the file system. Nothing checks the folder first. Nothing keeps a copy. If the folder was wrong, the data is gone.

### Scene 2: Add a read-only scanner

```yaml mockitup-scene
id: read-only-scan
phase: transition
claim_status: planned
duration_sec: 12
camera: { preset: focus, focus_nodes: [scanner, rules] }
node_states: { manual-rm: muted, filesystem: normal, cli: added, scanner: added, rules: added }
flow_states: { user-cli: active, cli-scanner: active, scanner-read: active, scanner-rules: active }
callouts:
  - { target: scanner-read, text: "Reads metadata. Writes nothing.", severity: change }
  - { target: rules, text: "Each match records its rule", severity: change }
user_surface:
  kind: terminal
  title: "Terminal: cleanup scan (planned)"
  lines:
    - "$ cleanup scan"
    - "# Planned: reads file metadata only. Writes nothing."
    - "# Planned: each match keeps the name of its rule."
```

We plan a cleanup CLI. The first command is cleanup scan.

The scanner walks the disk and reads file metadata only. It does not open, move, or delete a file. The rule set compares each file with named rules, for example build caches. Each match keeps the name of the rule that matched it.

### Scene 3: Show a dry-run report

```yaml mockitup-scene
id: dry-run-report
phase: transition
claim_status: planned
duration_sec: 12
camera: { preset: focus, focus_nodes: [report, user] }
node_states: { report: added }
flow_states: { rules-report: active, report-user: active }
callouts:
  - { target: report, text: "Dry run is the default", severity: change }
  - { target: report-user, text: "Path, size, and rule per file", severity: info }
metrics:
  - { label: "Files changed by a dry run", value: "[UNMEASURED]", status: unmeasured }
user_surface:
  kind: output
  title: "Dry-run report (planned)"
  lines:
    - "path | size | rule"
    - "[path] | [UNMEASURED] | [rule name]"
    - "Mode: dry run (default)"
    - "Files changed by this run: [UNMEASURED]"
```

The rule set sends its matches to a dry-run report. The report lists each file, its size, and the rule that matched it.

Dry run is the default mode. A scan with no extra flag changes no file. We must test this claim before we call it verified.

### Scene 4: Confirm, then quarantine

```yaml mockitup-scene
id: confirm-quarantine
phase: transition
claim_status: planned
duration_sec: 12
camera: { preset: focus, focus_nodes: [filesystem, quarantine] }
node_states: { quarantine: added, filesystem: active }
flow_states: { user-cli: active, move-quarantine: active }
callouts:
  - { target: user-cli, text: "Explicit confirmation per run", severity: change }
  - { target: move-quarantine, text: "Move, not delete", severity: change }
user_surface:
  kind: terminal
  title: "Terminal: cleanup apply (planned)"
  lines:
    - "$ cleanup apply"
    - "[confirmation prompt: text not final]"
    - "# Planned: after confirmation, move each file to quarantine. No delete."
    - "$ cleanup restore [path]"
    - "# Planned: move the file back to its original path."
```

The developer reads the report and runs cleanup apply. The CLI asks for confirmation before it moves any file.

After confirmation, the tool moves each file to the quarantine folder. It does not delete the file. The command cleanup restore moves a file back to its original path.

### Scene 5: Record every move

```yaml mockitup-scene
id: audit-record
phase: transition
claim_status: planned
duration_sec: 10
camera: { preset: focus, focus_nodes: [cli, audit-log] }
node_states: { audit-log: added, filesystem: normal }
flow_states: { user-cli: active, cli-audit: active }
callouts:
  - { target: audit-log, text: "Append-only record", severity: change }
  - { target: safety-net, text: "Quarantine plus log allow restore", severity: info }
user_surface:
  kind: output
  title: "Audit log record (planned fields)"
  lines:
    - "original path: [path]"
    - "quarantine path: [path]"
    - "size: [UNMEASURED]"
    - "rule: [rule name]"
    - "time: [timestamp]"
    - "# Append-only. cleanup restore reads this log."
```

Each move writes one record to the audit log. The record holds the original path, the quarantine path, the size, the matched rule, and the time.

The log is append-only. The restore command reads it to find where each file came from.

### Scene 6: Planned end state

```yaml mockitup-scene
id: planned-end-state
phase: after
claim_status: planned
duration_sec: 14
camera: { preset: isometric }
node_states: { manual-rm: removed }
flow_states: { user-cli: active, report-user: active, move-quarantine: active, cli-audit: active }
callouts:
  - { target: cleanup-engine, text: "Read-only until confirmation", severity: change }
  - { target: safety-net, text: "Every move can be restored", severity: change }
metrics:
  - { label: "Space freed per cleanup run", value: "[UNMEASURED]", status: unmeasured }
  - { label: "Wrong moves per month", value: "[UNMEASURED]", status: unmeasured }
  - { label: "Time to restore one file", value: "[UNMEASURED]", status: unmeasured }
user_surface:
  kind: terminal
  title: "Terminal: cleanup workflow (planned)"
  lines:
    - "$ cleanup scan"
    - "# Dry-run report: path, size, rule"
    - "$ cleanup apply"
    - "[confirmation prompt: text not final]"
    - "$ cleanup restore [path]"
    - "Space freed per run: [UNMEASURED]"
    - "Time to restore one file: [UNMEASURED]"
```

This is the planned end state. The manual rm path is no longer part of the cleanup workflow.

The developer scans, reads a dry-run report, confirms, and moves files to quarantine. Every move is in the audit log. Every move can be undone.

This result is planned. No metric is measured yet. The After section lists the checks that will confirm it.

## After

```yaml mockitup-after
status: planned
verification_criteria:
  - "Run cleanup scan on a test directory tree. Compare sha256 checksums and modification times of every file before and after. Expect zero changes."
  - "Run cleanup apply and decline the confirmation prompt. Expect zero moved files and zero new audit records."
  - "Run cleanup apply and confirm. Expect one audit log record for each moved file."
  - "Run cleanup restore on one quarantined file. Expect the file at its original path with an identical sha256 checksum."
  - "Run df -h before and after one confirmed run on the same machine. Record the result with its date and machine as the metric source."
```

The planned end state replaces manual deletion with a scan, a dry-run report, a confirmation step, a quarantine move, and an audit record. No step deletes data permanently.

Next steps:
1. Build cleanup scan and the dry-run report first. Test that a scan changes no file.
2. Add cleanup apply with confirmation and quarantine.
3. Add the audit log and cleanup restore.
4. Measure free space and restore time with the checks above. Replace each [UNMEASURED] value only when a source exists.

## Constraints

- Assumption: the quarantine folder is on the same disk as the source files, so a move does not copy data. If it is on a different disk, a move copies data and needs free space first.
- Risk: quarantine does not free space until the user empties it. The report must show this clearly.
- Risk: a rule that is too broad can match files the user needs. Dry run and confirmation reduce this risk. They do not remove it.
- Risk: file permissions can block a move. The tool must report each failed move and must not stop the audit record.
- Unknown: the rule set for the first release is not final.
- Unknown: no metric in this plan is measured yet. Every metric stays [UNMEASURED] until a real source exists.
