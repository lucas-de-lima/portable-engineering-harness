# Command: Harness Status

1. Read `.harness/project-manifest.yaml`, `.harness/upstream-lock.json`, `.harness/MEMORY.md`, and `.harness/TECH-DEBT.md` (if present).
2. Check active Git branch and worktree status (`git status --short`, `git branch --show-current`).
3. Report concisely in the operator's language:
   - Project name, Harness version, `work_mode`, `network_mode`, and active branch.
   - Confirmed baselines (`PRODUCT-BRIEF`, `PROFILE`, `ARCHITECTURE`, `SECURITY-BASELINE`).
   - Open `TECH-DEBT.md` count vs. `low_debt_cap` (default 10).
   - Latest verified run status and recommended next action.
