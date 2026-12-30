#!/usr/bin/env node
/**
 * Managed Git Hook Installer for Target Projects (v1.6.0).
 * Installs non-destructive `pre-commit` and `pre-push` hooks in `<target>/.git/hooks/`
 * enforcing `verify-git-gate.mjs` and blocking silent un-delegated commits in delivery mode.
 *
 * Usage:
 *   node harness-install-hooks.mjs --target <project-root> [--remove]
 */

import fs from "node:fs";
import path from "node:path";

const HOOK_MARKER = "# HARNESS-MANAGED-HOOK";

function buildPreCommitScript() {
  return [
    `#!/bin/sh`,
    HOOK_MARKER,
    `if [ -f ".git/hooks/pre-commit.user-backup" ]; then`,
    `  sh ".git/hooks/pre-commit.user-backup" "$@" || exit $?`,
    `fi`,
    `if [ -f ".harness/upstream/scripts/verify-git-gate.mjs" ]; then`,
    `  node ".harness/upstream/scripts/verify-git-gate.mjs" --target . || exit $?`,
    `fi`,
    `exit 0`,
    ``,
  ].join("\n");
}

function buildPrePushScript() {
  return [
    `#!/bin/sh`,
    HOOK_MARKER,
    `if [ -f ".git/hooks/pre-push.user-backup" ]; then`,
    `  sh ".git/hooks/pre-push.user-backup" "$@" || exit $?`,
    `fi`,
    `if [ -f ".harness/upstream/scripts/verify-git-gate.mjs" ]; then`,
    `  node ".harness/upstream/scripts/verify-git-gate.mjs" --target . || exit $?`,
    `fi`,
    `BRANCH=$(git branch --show-current 2>/dev/null || echo "")`,
    `if [ "$BRANCH" = "homolog" ] || echo "$BRANCH" | grep -Eq '^(gmud|release)/'; then`,
    `  if [ -f ".harness/upstream/scripts/verify-delivery-gate.mjs" ]; then`,
    `    node ".harness/upstream/scripts/verify-delivery-gate.mjs" --target . || exit $?`,
    `  fi`,
    `fi`,
    `exit 0`,
    ``,
  ].join("\n");
}

export function installGitHooks({ targetRoot } = {}) {
  const root = path.resolve(targetRoot);
  const gitDir = path.join(root, ".git");
  if (!fs.existsSync(gitDir) || !fs.statSync(gitDir).isDirectory()) {
    return { ok: true, installed: [], skipped: true, reason: "No .git directory present yet." };
  }
  const hooksDir = path.join(gitDir, "hooks");
  fs.mkdirSync(hooksDir, { recursive: true });
  const installed = [];

  for (const [name, content] of [
    ["pre-commit", buildPreCommitScript()],
    ["pre-push", buildPrePushScript()],
  ]) {
    const hookPath = path.join(hooksDir, name);
    const backupPath = path.join(hooksDir, `${name}.user-backup`);
    if (fs.existsSync(hookPath)) {
      const existing = fs.readFileSync(hookPath, "utf8");
      if (!existing.includes(HOOK_MARKER) && !fs.existsSync(backupPath)) {
        fs.copyFileSync(hookPath, backupPath);
      }
    }
    fs.writeFileSync(hookPath, content, { encoding: "utf8", mode: 0o755 });
    try {
      fs.chmodSync(hookPath, 0o755);
    } catch {
      // Windows NTFS ignores POSIX mode bits; Git for Windows invokes /bin/sh via shebang.
    }
    installed.push(`.git/hooks/${name}`);
  }

  return { ok: true, installed, skipped: false };
}

export function removeGitHooks({ targetRoot } = {}) {
  const root = path.resolve(targetRoot);
  const hooksDir = path.join(root, ".git", "hooks");
  if (!fs.existsSync(hooksDir)) return { ok: true, removed: [] };
  const removed = [];
  for (const name of ["pre-commit", "pre-push"]) {
    const hookPath = path.join(hooksDir, name);
    const backupPath = path.join(hooksDir, `${name}.user-backup`);
    if (fs.existsSync(hookPath) && fs.readFileSync(hookPath, "utf8").includes(HOOK_MARKER)) {
      fs.unlinkSync(hookPath);
      removed.push(`.git/hooks/${name}`);
      if (fs.existsSync(backupPath)) {
        fs.renameSync(backupPath, hookPath);
      }
    }
  }
  return { ok: true, removed };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("harness-install-hooks.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const res = args.includes("--remove") ? removeGitHooks({ targetRoot }) : installGitHooks({ targetRoot });
  console.log(JSON.stringify(res, null, 2));
}
