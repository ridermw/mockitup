# Template plan in the mockitup lexicon

This file is the starter plan in the mockitup lexicon. It compiles to the same storyboard as `plan-template.md`. See `docs/LEXICON.md` in the mockitup repository for the grammar.

```mockitup
world "Replace Me: System Name"
subtitle "One line that states what changes"
status planned
style drafting
theme paper-drafting

scope:
  "State the system boundary in two or three sentences. Name what is inside the boundary and what is outside it."
  nongoal "Name one thing this work does not change."

layer interface "Interface"
layer services "Services"
layer data "Data"

actor   user   "User"   @ interface : "Person who starts the workflow"
service api    "API"    @ services  : "Receives requests"
compute worker "Worker" @ services absent : "Planned background worker"
storage store  "Store"  @ data      : "Persistent records"

group backend "Backend" { api, worker }

user   --> api    : "request"     control
api    --> store  : "sync write"  data
api    --> worker : "job"         event
worker --> store  : "batch write" data

before:
  "Describe the baseline. Name the bottleneck or failure mode and the evidence for it."
  metric "Request latency p95" = [UNMEASURED] (unmeasured)

scene baseline "Baseline"
  phase before
  claim observed
  duration 10
  state api=bottleneck
  flow user->api active
  flow api->store bottleneck
  callout api "Writes block the request path" warning
  surface terminal "Terminal: client"
    | $ replace-me request
    | [response arrives after the store write]
    | Latency: [UNMEASURED]
  say:
    The API writes to the store before it answers the user. Every request waits for that write.

scene add-worker "Add the worker"
  phase transition
  claim planned
  duration 10
  state api=active worker=added
  flow user->api active
  flow api->worker active
  callout worker "New: background worker" change
  surface terminal "Terminal: client (planned)"
    | $ replace-me request
    | [planned: response before the worker writes]
  say "We add a worker. The API hands the write to the worker as a job and answers the user at once."

scene end-state "Expected end state"
  phase after
  claim planned
  duration 10
  state api=normal
  flow user->api active
  flow api->worker active
  flow worker->store active
  callout backend "Writes leave the request path" change
  metric "Request latency p95" = [UNMEASURED] (unmeasured)
  surface output "Load test report (planned)"
    | Request latency p95: [UNMEASURED]
  say:
    The request path no longer waits for the store. This result is planned. We confirm it with the checks in the After section.

after planned:
  verify "Measure request latency p95 before and after the change with the same load test"
  "Describe the end state and the next action. Keep planned and verified results separate."

constraints:
  "Assumption: state each assumption as one bullet."
  "Risk: state each risk and its effect."
  "Unknown: state each open question."
```
