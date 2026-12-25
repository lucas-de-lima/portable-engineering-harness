#!/usr/bin/env node
/**
 * Deterministic Git Branching & GMUD Gate (Doc 27 §2.3).
 * Blocks direct commits/pushes to main/master during work_mode=delivery
 * unless an operator-approved .harness/gmuds/<id>.yaml authorizes the GMUD.
 *
 * Usage:
 *   node verify-git-gate.mjs --target <project-root> [--branch <override-branch>]
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ALLOWED_BRANCH_PATTERNS = [
  /^feat\/[a-z0-9._/-]+$/i,
  /^fix\/[a-z0-9._/-]+$/i,
  /^hotfix\/[a-z0-9._/-]+$/i,
  /^chore\/[a-z0-9._/-]+$/i,
  /^homolog$/,
  /^develop$/,
  /^gmud\/[a-z0-9._/-]+$/i,
];

export function evaluateGitGate({ targetRoot, branchOverride = null } = {}) {
  const root = path.resolve(targetRoot);
  const manifestPath = path.join(root, ".harness", "project-manifest.yaml");
  const manifestText = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, "utf8") : "";
  const workModeMatch = manifestText.match(/^work_mode:\s*([^\s#]+)/m);
  const workMode = workModeMatch ? workModeMatch[1].trim() : "unknown";

  let branch = branchOverride;
  if (!branch) {
    try {
      branch = execFileSync("git", ["branch", "--show-current"], {
        cwd: root,
        encoding: "utf8",
        windowsHide: true,
      }).trim();
    } catch {
      return { ok: false, branch: null, workMode, reason: "Unable to determine active Git branch." };
    }
  }

  if (workMode !== "delivery") {
    return { ok: true, branch, workMode, reason: `Non-delivery mode (${workMode}); main protection not enforced.` };
  }

  if (branch === "main" || branch === "master") {
    const gmudsDir = path.join(root, ".harness", "gmuds");
    if (fs.existsSync(gmudsDir)) {
      const files = fs.readdirSync(gmudsDir).filter((f) => /\.ya?ml$/i.test(f));
      for (const f of files) {
        const content = fs.readFileSync(path.join(gmudsDir, f), "utf8");
        if (/^operator_approved:\s*true\b/m.test(content) && /^status:\s*active_promotion\b/m.test(content)) {
          return {
            ok: true,
            branch,
            workMode,
            reason: `Authorized active GMUD promotion found in .harness/gmuds/${f}.`,
          };
        }
      }
    }
    return {
      ok: false,
      branch,
      workMode,
      reason:
        "BLOCKED: Direct commits/pushes to 'main' are forbidden during work_mode=delivery. Create 'feat/us-XX-<slug>' from main, merge to 'homolog' after Shift-Right, and promote only via an operator-approved 'gmud/<id>-<slug>' cherry-pick.",
    };
  }

  const validName = ALLOWED_BRANCH_PATTERNS.some((re) => re.test(branch));
  if (!validName) {
    return {
      ok: false,
      branch,
      workMode,
      reason: `BLOCKED: Branch '${branch}' does not match allowed delivery conventions (feat/*, fix/*, hotfix/*, chore/*, homolog, develop, gmud/*).`,
    };
  }

  return { ok: true, branch, workMode, reason: `Branch '${branch}' is valid for work_mode=delivery.` };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("verify-git-gate.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const bIdx = args.indexOf("--branch");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const branchOverride = bIdx !== -1 ? args[bIdx + 1] : null;
  const result = evaluateGitGate({ targetRoot, branchOverride });
  if (!result.ok) {
    console.error(`[GIT-GATE FAIL] ${result.reason}`);
    process.exit(1);
  }
  console.log(`[GIT-GATE PASS] ${result.reason}`);
}
