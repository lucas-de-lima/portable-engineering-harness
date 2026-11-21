# Authority, event and compatibility policy — v1

The machine-readable policies are `schemas/v1/authority-policy.json`, `logging-policy.json` and `compatibility-policy.json`.

The deterministic policy engine checks authority before it invokes an effectful adapter. Prompts or agent claims never grant permission. Lucas is the sole authority for architecture baseline approval/reopening and pipeline promotion in release 1; external approvers record homologation/GMUD; no actor is allowed to deploy production.

Events are append-only JSONL records. They carry a run and correlation ID, actor, event type, timestamp and payload classification. Corrections are separate rectifying events. Raw secret payloads are rejected; credentials/authentication material are removed; sensitive content is represented by a reference or minimal redacted summary.

The product uses semantic versions. Schema v1 readers reject unknown major versions. Every migration requires compatibility evaluation, a local backup and an upgrade report; a failed migration preserves the original artifact.
