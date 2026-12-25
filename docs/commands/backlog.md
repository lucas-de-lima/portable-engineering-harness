# Command: Harness Backlog

1. Read `BACKLOG.md` (or `.harness/BACKLOG.md`), `.harness/MEMORY.md`, and `.harness/TECH-DEBT.md` (if present).
2. List the next ready stories (`US-*`), their dependencies, security acceptance criteria (`AC-SEC-*`), and recommended complexity tier (`T0` / `T1` / `T2`).
3. If open `LOW` items in `.harness/TECH-DEBT.md` reached `low_debt_cap`, flag `chore/tech-debt-sweep` first.
4. Ask which story the operator wants to start next (never start coding without explicit selection).
