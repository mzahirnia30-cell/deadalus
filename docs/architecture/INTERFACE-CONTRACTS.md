# Interface Contracts

- **Contract status:** Proposed 0.1.0
- **Rule:** Interfaces describe behavior, not Python classes or transport.

## Common rules

Every call receives a `ContractContext` containing `run_id`, `correlation_id`, deadline, caller identity when available, and requested contract version. Results are explicit success/failure values; expected operational failures are not hidden exceptions. Unknown fields and unsupported major versions are rejected.

| Error | Meaning |
|---|---|
| `INVALID_INPUT` | Envelope or adapter payload failed schema/semantic validation |
| `UNSUPPORTED_VERSION` | Contract major version is unsupported |
| `CAPABILITY_NOT_FOUND` | Requested capability/action is unavailable |
| `UNAUTHORIZED` | Policy denied the action |
| `DEADLINE_EXCEEDED` | Deadline elapsed; cancellation attempted |
| `DEPENDENCY_UNAVAILABLE` | Tool/model/storage executable or service unavailable |
| `EXECUTION_FAILED` | Adapter ran but action failed |
| `OBSERVATION_FAILED` | State could not be observed |
| `VALIDATION_FAILED` | Observed state did not meet criteria |
| `CONFLICT` | State/version/idempotency conflict |
| `INTERNAL_ERROR` | Unexpected defect; correlation evidence required |

## Planner

- **Responsibility:** Validate Goal and produce a deterministic, acyclic Plan within known capabilities.
- **Input:** Goal, capability descriptors, optional read-only knowledge context.
- **Output:** Plan or typed error; no side effects.
- **Errors:** invalid goal, unsupported capability, unsatisfied dependency, planning failure.
- **Versioning:** `PlannerPort` SemVer; Plan schema has independent `schema_version`.

## Executor

- **Responsibility:** Execute ready Actions according to Task Graph, authorization, deadline, and cancellation policy.
- **Input:** Plan, Tool Adapter registry, execution policy/context.
- **Output:** ordered Execution Results and terminal run state.
- **Errors:** dependency unavailable, unauthorized, timeout, cancellation, adapter failure.
- **Versioning:** port SemVer; never infer compatibility across major versions.

## Observer

- **Responsibility:** Request adapter-observed state after an action; never copy expected state as observation.
- **Input:** observation request, action/result references, Tool Adapter.
- **Output:** Observation with provenance and freshness metadata.
- **Errors:** unsupported observation, stale/unavailable state, adapter failure.
- **Versioning:** port SemVer plus adapter observation schema URI/version.

## Validator

- **Responsibility:** Evaluate explicit criteria against Observations and produce checks/evidence.
- **Input:** criteria, Observations, relevant Action/Result references.
- **Output:** Validation Report; pure where practical.
- **Errors:** invalid criterion, missing/incompatible observation, evaluation error.
- **Versioning:** port SemVer; criterion language must be versioned separately.

## Memory

- **Responsibility:** Store/retrieve immutable run records and derived memories under retention/provenance policy.
- **Input:** validated record or typed query plus context.
- **Output:** receipt or versioned records.
- **Errors:** unauthorized, retention violation, conflict, unavailable storage.
- **Versioning:** port SemVer and record schema version.
- **Status:** Deferred; no Sprint-1 implementation or persistence model approved.

## Tool Adapter

- **Responsibility:** Declare capabilities; validate adapter payloads; execute Actions; observe tool state; report health/version.
- **Input:** Action or observation request plus context.
- **Output:** capability descriptor, Execution Result, or Observation.
- **Errors:** unsupported version/capability, invalid payload, unauthorized, timeout, tool unavailable/failure.
- **Versioning:** adapter contract SemVer, capability ID, action schema URI, observation schema URI. Registration fails on incompatible major version.

## Model Adapter

- **Responsibility:** Optional structured inference behind declared input/output schemas; it never owns orchestration or tool execution.
- **Input:** model request, schema constraints, deadline, policy.
- **Output:** structured model response plus provider/model/version/usage provenance.
- **Errors:** unsupported feature, policy denial, timeout, provider failure, invalid structured output.
- **Versioning:** port SemVer; provider/model version is evidence, not contract version.
- **Status:** Deferred; Sprint-1 planning is deterministic and model-free.

## Event Bus

- **Responsibility:** Publish immutable lifecycle events and subscribe handlers without coupling publishers to consumers.
- **Sprint-1 behavior:** synchronous, in-process, at-most-once; handler failure is observable and cannot alter completed domain state.
- **External form:** CloudEvents 1.0-compatible envelope is proposed; payload remains a DAEDALUS schema.
- **Future transport:** requires separate delivery, ordering, replay, security, and operations requirements.
