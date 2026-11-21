# Execution contract map — v1

`schemas/v1/execution-contracts.schema.json` is the canonical contract source. This map makes its boundaries readable without duplicating the schema.

| Contract | Producer | Consumer | Invariant |
|---|---|---|---|
| Agent manifest | agent registry | executor adapter / Master | role, capability and write scope are explicit |
| Stage definition | pipeline author/composer | pipeline validator | output, failure and retry policy are mandatory |
| Pipeline definition | template/project/Master | pipeline validator | declared stages, terminal conditions and provenance |
| Pipeline instance | application layer | resume/checkpoint | immutable snapshot reference for the exact execution |
| Delegation | Master before dispatch | executor adapter / result collector | attempt and terminal status preserve every outcome |
| Run | orchestration lifecycle | event/evidence/handoff stores | correlation ID links every child record |
| Event | any component | append-only event store | no secret payload; classification is mandatory |
| Handoff | Master/stage owner | later session/agent | next action and remaining work are explicit |
| Evidence | tool/agent/reviewer | gate evaluator | location, outcome and provenance are preserved |
| Provider status | provider adapter | capability catalog / context assembler | configured never implies verified; status is observed |

No contract may carry raw credentials. References replace copied content when possible. The full JSON-Schema validator added with the executable scaffold must validate these contracts before persistence or execution.
