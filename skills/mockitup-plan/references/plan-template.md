---
mockitup: 1
title: "Replace Me: System Name"
subtitle: "One line that states what changes"
overall_status: planned # observed | planned | verified
visual_style: drafting # drafting | anthropomorphic
design_language: paper-drafting # paper-drafting | cyanotype-blueprint | studio-slate
# audio_base_path: ./audio # optional, relative to this file
---

## Scope

State the system boundary in two or three sentences. Name what is inside the boundary and what is outside it.

Non-goals:
- Name one thing this work does not change.

```yaml mockitup-system
layers:
  - { id: interface, label: "Interface", order: 2 }
  - { id: services, label: "Services", order: 1 }
  - { id: data, label: "Data", order: 0 }
nodes:
  - { id: user, label: "User", layer: interface, type: actor, description: "Person who starts the workflow" }
  - { id: api, label: "API", layer: services, type: service, description: "Receives requests" }
  - { id: worker, label: "Worker", layer: services, type: compute, initial_state: absent, description: "Planned background worker" }
  - { id: store, label: "Store", layer: data, type: storage, description: "Persistent records" }
groups:
  - { id: backend, label: "Backend", members: [api, worker] }
flows:
  - { id: user-api, from: user, to: api, label: "request", kind: control }
  - { id: api-store, from: api, to: store, label: "sync write", kind: data }
  - { id: api-worker, from: api, to: worker, label: "job", kind: event }
  - { id: worker-store, from: worker, to: store, label: "batch write", kind: data }
```

## Before

Describe the baseline. Name the bottleneck or failure mode and the evidence for it.

```yaml mockitup-metrics
- { label: "Request latency p95", value: "[UNMEASURED]", status: unmeasured }
```

## Sequence

### Scene 1: Baseline

```yaml mockitup-scene
id: baseline
phase: before
claim_status: observed
duration_sec: 10
node_states: { api: bottleneck }
flow_states: { user-api: active, api-store: bottleneck }
callouts:
  - { target: api, text: "Writes block the request path", severity: warning }
user_surface: # optional: what the end user sees in this scene
  kind: terminal # terminal | output | ui
  title: "Terminal: client"
  lines:
    - "$ replace-me request"
    - "[response arrives after the store write]"
    - "Latency: [UNMEASURED]"
```

The API writes to the store before it answers the user. Every request waits for that write.

### Scene 2: Add the worker

```yaml mockitup-scene
id: add-worker
phase: transition
claim_status: planned
duration_sec: 10
node_states: { api: active, worker: added }
flow_states: { user-api: active, api-worker: active }
callouts:
  - { target: worker, text: "New: background worker", severity: change }
user_surface:
  kind: terminal
  title: "Terminal: client (planned)"
  lines:
    - "$ replace-me request"
    - "[planned: response before the worker writes]"
```

We add a worker. The API hands the write to the worker as a job and answers the user at once.

### Scene 3: Expected end state

```yaml mockitup-scene
id: end-state
phase: after
claim_status: planned
duration_sec: 10
node_states: { api: normal }
flow_states: { user-api: active, api-worker: active, worker-store: active }
callouts:
  - { target: backend, text: "Writes leave the request path", severity: change }
metrics:
  - { label: "Request latency p95", value: "[UNMEASURED]", status: unmeasured }
user_surface:
  kind: output
  title: "Load test report (planned)"
  lines:
    - "Request latency p95: [UNMEASURED]"
```

The request path no longer waits for the store. This result is planned. We confirm it with the checks in the After section.

## After

```yaml mockitup-after
status: planned # must match every phase: after scene
verification_criteria:
  - "Measure request latency p95 before and after the change with the same load test"
```

Describe the end state and the next action. Keep planned and verified results separate.

## Constraints

- Assumption: state each assumption as one bullet.
- Risk: state each risk and its effect.
- Unknown: state each open question.
