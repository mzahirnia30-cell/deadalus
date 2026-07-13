# Dependency Rules

## Allowed direct dependencies

| From | May depend on |
|---|---|
| Orchestrator/core | core contracts and ports; Planner, Executor, Observer, Validator ports; Event Bus port |
| Planner | core contracts; capability descriptors; optional Knowledge/Model ports |
| Task Graph | Goal/Task/Plan contracts only |
| Execution Engine | core contracts; Tool Adapter registry; authorization/cancellation policy; Event Bus port |
| Observation Engine | core contracts; Tool Adapter port; Event Bus port |
| Validation Engine | contracts and criterion evaluators; Event Bus port |
| Tool adapters | adapter contracts, tool SDK/protocol, adapter-specific schemas |
| Model adapters | model port, provider SDK/protocol, provider-specific translation |
| Memory/Knowledge adapters | corresponding port, storage protocol, policy |

## Forbidden dependencies

- `core`, planner, execution, observation, validation → Blender/FreeCAD/Unreal/browser/robotics SDKs.
- `core` → model provider SDK or prompt format.
- Adapter A → Adapter B.
- Tool adapters → orchestrator internal state or memory implementation.
- Planner → direct tool execution.
- Event subscribers → synchronous mutation of authoritative run state.
- Validation → executor assertions as a substitute for observation.
- Generic Action payload → arbitrary executable source.
- Domain contracts → transport framework or database types.

## Enforcement

Import-lint/static rules, contract tests, architecture tests, adapter registration checks, and code review must enforce boundaries. Runtime adapters are selected by capability ID, not imported by core conditionals.
