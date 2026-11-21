# Handoff — H2-03

H2-03 is complete. `bootstrap-cli.mjs resolve` combines explicit prompt intent,
top-level manifest identity, Git-root verification, and observed manifest
timestamps. It resolves only agreement; missing/stale evidence returns
`reconcile`, while source-versus-target intent conflicts return
`needs_human_input`.

The local YAML reader intentionally handles identity scalars only. It is not a
general YAML parser or substitute for schema validation. No resolver operation
writes a workspace.

Next ready item: **H2-04 — contextual instruction and artifact loading.**
