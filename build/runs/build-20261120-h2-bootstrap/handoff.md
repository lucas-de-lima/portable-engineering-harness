# Handoff — H2-02

H2-02 is complete. The source now includes an executor-neutral, AI-first
bootstrap protocol and a small offline helper. The agent starts with a
progressive-discovery brief, chooses whether to call helpers, and keeps
interpretation and approval decisions outside deterministic code.

The helper can either list one project-root directory level or inspect only
explicit root-relative files. It never recurses, writes, installs packages,
contacts a service, runs project code, or claims architecture. Every direct
file read reports a hash; absent/unsuitable files remain `UNKNOWN`.

Next ready item: **H2-03 — workspace/work-mode resolver and reconciliation.**
