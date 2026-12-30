#!/usr/bin/env node
/**
 * Clean Harness Uninstaller (v1.6.0).
 * Removes ONLY managed Harness directories/files (.harness/upstream/, .harness/upstream-lock.json,
 * .harness/skills/curated/, .harness/skills/NOTICE.md, .harness-local/, managed Git hooks,
 * generated IDE wrappers/subagents) and HARNESS:START..HARNESS:END blocks in root AGENTS.md & .gitignore.
 * Preserves 100% of user code and project-owned engineering artifacts (PROJECT_OVERRIDES.md, ARCHITECTURE.md, etc.).
 *
 * Usage:
 *   node harness-uninstall.mjs --target <project-root>
 */

import fs from "node:fs";
import path from "node:path";
import { removeGitHooks } from "./harness-install-hooks.mjs";

const HTML_MARKER_REGEX = /\r?\n?<!-- HARNESS:START -->[\s\S]*?<!-- HARNESS:END -->\r?\n?/g;
const HASH_MARKER_REGEX = /\r?\n?# HARNESS:START[\s\S]*?# HARNESS:END\r?\n?/g;

function stripMarkedBlock(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const original = fs.readFileSync(filePath, "utf8");
  const cleaned = original
    .replace(HTML_MARKER_REGEX, "\n")
    .replace(HASH_MARKER_REGEX, "\n")
    .trim();
  if (cleaned === original.trim()) return false;
  if (cleaned.length === 0) {
    fs.unlinkSync(filePath);
  } else {
    fs.writeFileSync(filePath, cleaned + "\n", "utf8");
  }
  return true;
}

function removeMatchingChildren(dirPath, predicate) {
  const out = [];
  if (!fs.existsSync(dirPath)) return out;
  for (const ent of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (predicate(ent.name)) {
      const full = path.join(dirPath, ent.name);
      fs.rmSync(full, { recursive: true, force: true });
      out.push(full);
    }
  }
  return out;
}

export function uninstallHarness({ targetRoot } = {}) {
  const root = path.resolve(targetRoot);
  const removed = [];

  for (const rel of [
    ".harness/upstream",
    ".harness/upstream-lock.json",
    ".harness/skills/curated",
    ".harness/skills/NOTICE.md",
    ".harness-local",
    ".cursor/rules/harness-orchestrator.mdc",
  ]) {
    const full = path.join(root, rel);
    if (fs.existsSync(full)) {
      fs.rmSync(full, { recursive: true, force: true });
      removed.push(rel);
    }
  }

  for (const p of removeMatchingChildren(path.join(root, ".claude", "commands"), (n) => /^harness-.*\.md$/i.test(n))) {
    removed.push(path.relative(root, p).replace(/\\/g, "/"));
  }
  for (const p of removeMatchingChildren(path.join(root, ".claude", "agents"), (n) => /-specialist\.md$/i.test(n))) {
    removed.push(path.relative(root, p).replace(/\\/g, "/"));
  }
  for (const p of removeMatchingChildren(path.join(root, ".agents", "skills"), (n) => /^harness-/i.test(n))) {
    removed.push(path.relative(root, p).replace(/\\/g, "/"));
  }
  for (const p of removeMatchingChildren(path.join(root, ".agents", "workflows"), (n) => /^harness-.*\.md$/i.test(n))) {
    removed.push(path.relative(root, p).replace(/\\/g, "/"));
  }

  const hookRemoval = removeGitHooks({ targetRoot: root });
  removed.push(...hookRemoval.removed);

  const stripped = [];
  for (const rel of ["AGENTS.md", ".gitignore"]) {
    if (stripMarkedBlock(path.join(root, rel))) {
      stripped.push(rel);
    }
  }

  return { ok: true, removed, stripped };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("harness-uninstall.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const res = uninstallHarness({ targetRoot });
  console.log(JSON.stringify(res, null, 2));
}
