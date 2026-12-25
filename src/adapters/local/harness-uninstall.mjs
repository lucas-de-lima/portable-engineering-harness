#!/usr/bin/env node
/**
 * Clean Harness Uninstaller (Doc 27 §4.3).
 * Removes ONLY .harness/upstream/, .harness/upstream-lock.json, .harness-local/,
 * and <!-- HARNESS:START --> ... <!-- HARNESS:END --> blocks in root AGENTS.md and .gitignore.
 * Preserves all user content and project-owned engineering artifacts (ARCHITECTURE.md, decisions/, etc.).
 *
 * Usage:
 *   node harness-uninstall.mjs --target <project-root>
 */

import fs from "node:fs";
import path from "node:path";

const MARKER_REGEX = /\r?\n?<!-- HARNESS:START -->[\s\S]*?<!-- HARNESS:END -->\r?\n?/g;

function stripMarkedBlock(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const original = fs.readFileSync(filePath, "utf8");
  const cleaned = original.replace(MARKER_REGEX, "\n").trim();
  if (cleaned === original.trim()) return false;
  if (cleaned.length === 0) {
    fs.unlinkSync(filePath);
  } else {
    fs.writeFileSync(filePath, cleaned + "\n", "utf8");
  }
  return true;
}

export function uninstallHarness({ targetRoot } = {}) {
  const root = path.resolve(targetRoot);
  const removed = [];

  for (const rel of [".harness/upstream", ".harness/upstream-lock.json", ".harness-local"]) {
    const full = path.join(root, rel);
    if (fs.existsSync(full)) {
      fs.rmSync(full, { recursive: true, force: true });
      removed.push(rel);
    }
  }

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
