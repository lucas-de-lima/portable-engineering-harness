# Command: Harness Self-Update

1. Run `node .harness/upstream/scripts/harness-update.mjs --target . --check` (or pass `--from <local-or-usb-harness-path>` when offline).
2. Report `localVersion` vs. `remoteVersion` and whether any local edits exist inside `.harness/upstream/`.
3. If an update is available, ask explicit operator approval before running `--apply`.
4. After `--apply`, run `node .harness/upstream/scripts/verify-phase-a.mjs --target .` and report what changed (confirming all project artifacts were preserved untouched).
