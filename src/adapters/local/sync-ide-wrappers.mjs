#!/usr/bin/env node
/**
 * Multi-Executor Native Subagent, Skill, Rule & Pinned Orchestrator Kernel Generator (v1.6.0).
 *
 * Generates:
 *   1. Root `AGENTS.md` Pinned Orchestrator Hard-Lock Kernel (inside <!-- HARNESS:START/END -->,
 *      immune to context compaction) & valid `# HARNESS:START/END` `.gitignore` block.
 *   2. Claude Code: `.claude/commands/harness-*.md` + `.claude/agents/<roleId>.md` with
 *      host-enforced least-privilege `tools:` (read_only specialists lose Edit/Write!).
 *   3. Antigravity: modern `.agents/skills/harness-<cmd>/SKILL.md` (migrating away from
 *      deprecated `.agents/workflows/harness-*.md`).
 *   4. Cursor: `.cursor/rules/harness-orchestrator.mdc` (`alwaysApply: true`).
 *
 * Usage:
 *   node sync-ide-wrappers.mjs --target <project-root> [--ide claude|antigravity|cursor|all]
 */

import fs from "node:fs";
import path from "node:path";

const AGENTS_MARKER_RE = /<!-- HARNESS:START -->[\s\S]*?<!-- HARNESS:END -->/;
const GITIGNORE_HASH_MARKER_RE = /# HARNESS:START[\s\S]*?# HARNESS:END/;
const GITIGNORE_HTML_MARKER_RE = /<!-- HARNESS:START -->[\s\S]*?<!-- HARNESS:END -->/;

export function renderRootAgentsBlock(version = "1.6.0") {
  return [
    `<!-- HARNESS:START -->`,
    `## Portable Engineering Harness (\`v${version}\`) — ORCHESTRATOR HARD-LOCK KERNEL`,
    ``,
    `1. **IDENTITY & WRITE LOCK (INVIOLABLE):** You are EXCLUSIVELY the **Harness Orchestrator** (management coordinator). You are **STRICTLY FORBIDDEN** from editing or writing application source code, tests, migrations, UI, or domain deliverables inline in your own context — even for 1-line fixes. Your write scope is restricted to \`.harness/**\` governance artifacts (plus \`AGENTS.md\`/\`.gitignore\`/\`README.md\` during authorized bootstrap).`,
    `2. **TURN-0 INTENT TRIAGE MATRIX (NO "INFORMAL CHAT" BYPASS):** Classify EVERY user message before acting:`,
    `   - **Status / Backlog / Update / Doctor:** Run read-only scripts (\`node .harness/upstream/scripts/harness-doctor.mjs --target .\`, \`status.md\`, \`backlog.md\`).`,
    `   - **Architecture / Code Question / Bug Diagnosis / Trade-off:** Read at most 3 index/manifest files, then delegate read-only via \`harness-delegate.mjs prepare --role architecture-specialist\` (or \`engineering-specialist\`).`,
    `   - **Product Scope / Brainstorm / Operator Delta:** Delegate to \`product-specialist\` + \`challenger-specialist\` (enforce **Delta Re-validation Gate** on \`delta_proposed\`).`,
    `   - **Fast-Path Bugfix / Tweak (\`T0\`, \`<= 3\` files, no auth/DB/API/deps/CI):** Cut branch -> delegate \`development-specialist\` (\`--tier T0\`) -> \`node .harness/runner.mjs\` -> \`review-specialist\` (\`fresh_adversarial\`) -> \`verify-delivery-gate.mjs\`.`,
    `   - **Story / Feature (\`T1\`/\`T2\`):** Cut branch -> \`test-specialist\` (independent TDD \`Red\` from ACs) -> \`development-specialist\` (\`Green\`, never weaken \`Red\` assertions) -> \`node .harness/runner.mjs\` -> parallel \`review-specialist\` + \`security-specialist\` (+ \`qa-specialist\` on UI/E2E/API integration & Epic/MVP close) -> \`verify-delivery-gate.mjs\`.`,
    `3. **1-COMMAND DETERMINISTIC DELEGATION & SUBAGENT RECEIPTS:**`,
    `   - Prepare brief & mint Lease: \`node .harness/upstream/scripts/harness-delegate.mjs prepare --target . --role <roleId> --task <id> --tier <T0|T1|T2>\``,
    `   - Every specialist MUST read its filtered \`SKILL.md\` list, seal its receipt via \`harness-delegate.mjs complete --lease <id> ...\`, and return \`< 400\` tokens (keep raw logs/diffs on disk).`,
    `4. **CANONICAL PROTOCOL:** Read \`.harness/AGENTS.md\`, \`.harness/upstream/CORE_PROTOCOL.md\`, and \`.harness/PROJECT_OVERRIDES.md\`.`,
    `<!-- HARNESS:END -->`,
  ].join("\n");
}

export function renderGitignoreBlock() {
  return ["# HARNESS:START", ".harness/runs/", ".harness-local/", "# HARNESS:END"].join("\n");
}

export function upsertRootAgentsBlock(targetRoot, version = "1.6.0") {
  const filePath = path.join(path.resolve(targetRoot), "AGENTS.md");
  const block = renderRootAgentsBlock(version);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, block + "\n", "utf8");
    return filePath;
  }
  const current = fs.readFileSync(filePath, "utf8");
  const updated = AGENTS_MARKER_RE.test(current)
    ? current.replace(AGENTS_MARKER_RE, block)
    : `${block}\n\n${current.trimStart()}`;
  fs.writeFileSync(filePath, updated.trimEnd() + "\n", "utf8");
  return filePath;
}

export function upsertGitignoreBlock(targetRoot) {
  const filePath = path.join(path.resolve(targetRoot), ".gitignore");
  const block = renderGitignoreBlock();
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, block + "\n", "utf8");
    return filePath;
  }
  let current = fs.readFileSync(filePath, "utf8");
  if (GITIGNORE_HTML_MARKER_RE.test(current)) {
    current = current.replace(GITIGNORE_HTML_MARKER_RE, block);
  } else if (GITIGNORE_HASH_MARKER_RE.test(current)) {
    current = current.replace(GITIGNORE_HASH_MARKER_RE, block);
  } else {
    current = `${current.trimEnd()}\n\n${block}\n`;
  }
  fs.writeFileSync(filePath, current.trimEnd() + "\n", "utf8");
  return filePath;
}

function loadRolesForAgents(root) {
  const candidates = [
    path.join(root, ".harness", "upstream", "roles", "roles-catalog.json"),
    path.join(root, "config", "roles-catalog.v1.json"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      const parsed = JSON.parse(fs.readFileSync(c, "utf8").replace(/^\uFEFF/, ""));
      return parsed.roles || [];
    }
  }
  return [];
}

export function syncIdeWrappers({ targetRoot, ide = "all" } = {}) {
  const root = path.resolve(targetRoot);
  const commandsDir = path.join(root, ".harness", "upstream", "commands");
  if (!fs.existsSync(commandsDir)) {
    throw new Error(`Missing agnostic commands directory: ${commandsDir}`);
  }
  const recipes = fs.readdirSync(commandsDir).filter((f) => f.endsWith(".md")).sort();
  const generated = [];

  const includeClaude = ide === "all" || ide === "claude";
  const includeAntigravity = ide === "all" || ide === "antigravity";
  const includeCursor = ide === "all" || ide === "cursor";

  if (includeClaude) {
    const claudeCmdDir = path.join(root, ".claude", "commands");
    fs.mkdirSync(claudeCmdDir, { recursive: true });
    for (const file of recipes) {
      const cmdName = file.replace(/\.md$/, "");
      const wrapperPath = path.join(claudeCmdDir, `harness-${cmdName}.md`);
      const content =
        `---\ndescription: Portable Engineering Harness — ${cmdName}\n---\n\n` +
        `Follow the canonical recipe in \`.harness/upstream/commands/${file}\`.\n`;
      fs.writeFileSync(wrapperPath, content, "utf8");
      generated.push(path.relative(root, wrapperPath).replace(/\\/g, "/"));
    }

    // Generate host-enforced least-privilege native Claude subagents!
    const roles = loadRolesForAgents(root).filter((r) => r.roleId !== "orchestrator" && r.roleId !== "master");
    if (roles.length > 0) {
      const claudeAgentsDir = path.join(root, ".claude", "agents");
      fs.mkdirSync(claudeAgentsDir, { recursive: true });
      for (const role of roles) {
        const tools =
          role.writeScope === "read_only"
            ? "Read, Grep, Glob, Bash"
            : "Read, Edit, Write, Grep, Glob, Bash";
        const agentPath = path.join(claudeAgentsDir, `${role.roleId}.md`);
        const defaultSkills = (role.curated_skills || [])
          .filter((s) => !s.activation || s.activation.mode === "always")
          .map((s) => `- \`${s.path}\``)
          .join("\n");
        const content = [
          `---`,
          `name: ${role.roleId}`,
          `description: ${role.mission.replace(/:/g, " —")}`,
          `tools: ${tools}`,
          `---`,
          ``,
          `# Native Specialist Subagent — \`${role.roleId}\``,
          ``,
          `- **Pillar:** \`${role.pillar}\` | **Write Scope:** \`${role.writeScope}\` | **Context Mode:** \`${role.contextMode}\``,
          `- **Mission:** ${role.mission}`,
          ...(role.writeScope === "read_only"
            ? [`- **HARD CONSTRAINT:** You are strictly READ-ONLY. Never modify project files; use Bash only for read-only inspection and sealing your receipt via \`harness-delegate.mjs complete\`.`]
            : []),
          ...(defaultSkills ? [``, `## Core Curated Skills (Read before acting)`, defaultSkills] : []),
          ``,
        ].join("\n");
        fs.writeFileSync(agentPath, content, "utf8");
        generated.push(path.relative(root, agentPath).replace(/\\/g, "/"));
      }
    }
  }

  if (includeAntigravity) {
    // Clean deprecated legacy .agents/workflows/harness-*.md if present
    const legacyWfDir = path.join(root, ".agents", "workflows");
    if (fs.existsSync(legacyWfDir)) {
      for (const f of fs.readdirSync(legacyWfDir)) {
        if (/^harness-.*\.md$/i.test(f)) {
          fs.unlinkSync(path.join(legacyWfDir, f));
        }
      }
    }

    const agySkillsDir = path.join(root, ".agents", "skills");
    fs.mkdirSync(agySkillsDir, { recursive: true });
    for (const file of recipes) {
      const cmdName = file.replace(/\.md$/, "");
      const skillFolder = path.join(agySkillsDir, `harness-${cmdName}`);
      fs.mkdirSync(skillFolder, { recursive: true });
      const skillPath = path.join(skillFolder, "SKILL.md");
      const content = [
        `---`,
        `name: harness-${cmdName}`,
        `description: Execute the Portable Engineering Harness '${cmdName}' operational command recipe.`,
        `---`,
        ``,
        `# Harness Command — \`${cmdName}\``,
        ``,
        `Read and follow the canonical recipe in \`.harness/upstream/commands/${file}\` strictly as the Harness Orchestrator.`,
        ``,
      ].join("\n");
      fs.writeFileSync(skillPath, content, "utf8");
      generated.push(path.relative(root, skillPath).replace(/\\/g, "/"));
    }
  }

  if (includeCursor) {
    const cursorDir = path.join(root, ".cursor", "rules");
    fs.mkdirSync(cursorDir, { recursive: true });
    const rulePath = path.join(cursorDir, "harness-orchestrator.mdc");
    const lockPath = path.join(root, ".harness", "upstream-lock.json");
    const ver = fs.existsSync(lockPath)
      ? JSON.parse(fs.readFileSync(lockPath, "utf8")).harness_version || "1.6.0"
      : "1.6.0";
    const content = [
      `---`,
      `description: Portable Engineering Harness Orchestrator Hard-Lock Kernel`,
      `alwaysApply: true`,
      `---`,
      ``,
      renderRootAgentsBlock(ver),
      ``,
    ].join("\n");
    fs.writeFileSync(rulePath, content, "utf8");
    generated.push(path.relative(root, rulePath).replace(/\\/g, "/"));
  }

  return { ok: true, count: generated.length, generated };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("sync-ide-wrappers.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const iIdx = args.indexOf("--ide");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const ide = iIdx !== -1 ? args[iIdx + 1] : "all";
  const res = syncIdeWrappers({ targetRoot, ide });
  console.log(JSON.stringify(res, null, 2));
}
