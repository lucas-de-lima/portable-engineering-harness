# Codex Desktop/native Windows capability report

The executable adapter is `src/adapters/codex-desktop/windows-executor.mjs`.
It takes a host bridge rather than pretending that Node.js can create Codex
collaboration agents. A dispatch succeeds only when that bridge returns the
same delegation ID, a host session ID, and `separateContext: true`.

The capability-report command is intentionally honest when no bridge has been
attached:

```powershell
node src/composition/executor-cli.mjs capability-report
```

`host_bridge_unavailable` means this process cannot dispatch live work. It is
not a failed agent run and it does not retract the H0-03 host observation. The
observed, partial, unproven, and untested capabilities are each grounded in
`build/runs/build-20261119-h0-executor-probe/executor-report.md`.

## Host-bridge contract

The composition layer that owns the Codex collaboration API supplies three
async methods: `dispatch(envelope)`, `wait({ delegationId })`, and
`cancel({ delegationId })`. Dispatch receives the role, objective, context
references, write scope, attempt, and `separateContextRequired: true`.

Every receipt/outcome must echo the delegation ID. `wait` may return only an
explicit terminal status and result references. The adapter rejects mismatched
identity, missing separate-context proof, or implicit outcomes; it never turns
those conditions into a successful delegation.
