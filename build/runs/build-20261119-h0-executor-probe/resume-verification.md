# Resume verification — build-20261119-h0-executor-probe

A fresh coordinator (`/root/resume_probe`) was launched without the previous conversation context. It read only `run.yaml`, `events.jsonl`, and the delegation records.

It reconstructed both successful evidence-reader delegations and the controlled failure. It identified the failure as preserved because its delegation record and the event log record `failed`, exit code `1`, the diagnostic summary, and `recovery_attempted: false`.

The fresh coordinator recommended advancing only after recording the acceptance transition. This proves artifact-based reconstruction, not automatic approval.
