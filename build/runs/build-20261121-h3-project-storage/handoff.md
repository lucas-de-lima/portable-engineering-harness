# Handoff — H3-01

H3-01 is complete. A versioned storage-layout manifest now distinguishes
canonical, local, external and regenerable artifacts. The local adapter creates
the declared layout, rejects project-root escapes, validates optional write
content, writes a sibling temporary file, and atomically renames it where the
platform supports it.

Verified:

- H3-01 storage and atomic-persistence unit suite
- H2-02 through H2-09 regression suites
- H1 schema/state/policy validation
- `git diff --check`

Limitations remain explicit: external providers are not configured, and H3-01
does not add cross-process locking.

Next ready item: **H3-02 — canonical memory and artifact index.**
