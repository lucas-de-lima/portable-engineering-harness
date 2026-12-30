#!/usr/bin/env node
/**
 * Deterministic Git Branching & Configurable Versioning Mode Gate (v1.6.0).
 *
 * Fail-closed work_mode normalization:
 *   Only explicit onboarding/maintenance modes ('onboarding', 'target_discovery',
 *   'harness_installation', 'maintenance') exempt main/master protection once
 *   .harness/project-manifest.yaml exists. Legacy aliases ('ready', 'target_delivery')
 *   are enforced as 'delivery'.
 *
 * Configurable project versioning.mode:
 *   - feature_pr (default agile): blocks direct commits on main/master; allows feat/*,
 *     fix/*, hotfix/*, chore/*, release/*, homolog, develop, gmud/*; allows main merge
 *     when an active verified promotion or approved GMUD exists.
 *   - homolog_stage: blocks direct commits on main/master; stories merge into homolog;
 *     main promotion requires an operator-approved .harness/gmuds/<id>.yaml.
 *   - enterprise_gmud_cherrypick: strict enterprise release train (feat/* from main ->
 *     homolog -> operator-approved gmud/<id>-<slug> cherry-pick onto main).
 *   - single_branch_snapshot: opt-in for non-code/solo creative/notes workspaces where
 *     the operator explicitly configures single-branch snapshots.
 *
 * Usage:
 *   node verify-git-gate.mjs --target <project-root> [--branch <override-branch>]
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseManifestSummary } from "./migrate-manifest.mjs";

const ALLOWED_BRANCH_PATTERNS = [
  /^feat\/[a-z0-9._/-]+$/i,
  /^fix\/[a-z0-9._/-]+$/i,
  /^hotfix\/[a-z0-9._/-]+$/i,
  /^chore\/[a-z0-9._/-]+$/i,
  /^release\/[a-z0-9._/-]+$/i,
  /^homolog$/,
  /^develop$/,
  /^gmud\/[a-z0-9._/-]+$/i,
];

const EXEMPT_WORK_MODES = new Set([
  "onboarding",
  "target_discovery",
  "harness_installation",
  "installation_analysis",
  "maintenance",
]);

function findApprovedGmud(root) {
  const gmudsDir = path.join(root, ".harness", "gmuds");
  if (!fs.existsSync(gmudsDir)) return null;
  const files = fs.readdirSync(gmudsDir).filter((f) => /\.ya?ml$/i.test(f)).sort();
  for (const f of files) {
    const content = fs.readFileSync(path.join(gmudsDir, f), "utf8");
    if (/^operator_approved:\s*true\b/m.test(content) && /^status:\s*active_promotion\b/m.test(content)) {
      return `.harness/gmuds/${f}`;
    }
  }
  return null;
}

function findVerifiedPrMergeAuthorization(root) {
  const promoFile = path.join(root, ".harness-local", "promotions", "active-main-merge.json");
  if (!fs.existsSync(promoFile)) return null;
  try {
    const promo = JSON.parse(fs.readFileSync(promoFile, "utf8"));
    if (promo?.verified === true && promo?.operator_approved === true && typeof promo?.source_branch === "string") {
      return `.harness-local/promotions/active-main-merge.json (${promo.source_branch})`;
    }
  } catch {
    return null;
  }
  return null;
}

export function evaluateGitGate({ targetRoot, branchOverride = null } = {}) {
  const root = path.resolve(targetRoot);
  const manifestPath = path.join(root, ".harness", "project-manifest.yaml");
  const hasManifest = fs.existsSync(manifestPath);
  const manifestText = hasManifest ? fs.readFileSync(manifestPath, "utf8") : "";
  const summary = parseManifestSummary(manifestText);
  const workMode = hasManifest ? summary.workMode : "uninitialized";
  const versioningMode = summary.versioningMode || "feature_pr";

  let branch = branchOverride;
  if (!branch) {
    try {
      branch = execFileSync("git", ["branch", "--show-current"], {
        cwd: root,
        encoding: "utf8",
        windowsHide: true,
      }).trim();
    } catch {
      return { ok: false, branch: null, workMode, versioningMode, reason: "Unable to determine active Git branch." };
    }
  }

  if (!hasManifest || EXEMPT_WORK_MODES.has(summary.rawWorkMode) || EXEMPT_WORK_MODES.has(workMode)) {
    return {
      ok: true,
      branch,
      workMode,
      versioningMode,
      reason: `Non-delivery mode (${summary.rawWorkMode || workMode}); main protection not enforced.`,
    };
  }

  if (versioningMode === "single_branch_snapshot") {
    return {
      ok: true,
      branch,
      workMode,
      versioningMode,
      reason: `Project explicitly configured with versioning.mode=single_branch_snapshot on '${branch}'.`,
    };
  }

  if (branch === "main" || branch === "master") {
    const approvedGmud = findApprovedGmud(root);
    if (approvedGmud) {
      return {
        ok: true,
        branch,
        workMode,
        versioningMode,
        reason: `Authorized active GMUD promotion found in ${approvedGmud}.`,
      };
    }
    if (versioningMode === "feature_pr") {
      const verifiedMerge = findVerifiedPrMergeAuthorization(root);
      if (verifiedMerge) {
        return {
          ok: true,
          branch,
          workMode,
          versioningMode,
          reason: `Authorized feature_pr merge promotion found in ${verifiedMerge}.`,
        };
      }
      return {
        ok: false,
        branch,
        workMode,
        versioningMode,
        reason:
          "BLOCKED (versioning.mode=feature_pr): Direct commits/pushes to 'main' are forbidden during delivery. Work on 'feat/<slug>' (or fix/*, hotfix/*, chore/*) and merge via verified PR or authorized promotion.",
      };
    }

    const modeHint =
      versioningMode === "homolog_stage"
        ? "Merge stories to 'homolog' after Shift-Right and promote to 'main' only with an operator-approved .harness/gmuds/<id>.yaml."
        : "Create 'feat/us-XX-<slug>' from main, merge to 'homolog' after Shift-Right, and promote only via an operator-approved 'gmud/<id>-<slug>' cherry-pick.";

    return {
      ok: false,
      branch,
      workMode,
      versioningMode,
      reason: `BLOCKED (versioning.mode=${versioningMode}): Direct commits/pushes to '${branch}' are forbidden during delivery. ${modeHint}`,
    };
  }

  const validName = ALLOWED_BRANCH_PATTERNS.some((re) => re.test(branch));
  if (!validName) {
    return {
      ok: false,
      branch,
      workMode,
      versioningMode,
      reason: `BLOCKED: Branch '${branch}' does not match allowed delivery conventions (feat/*, fix/*, hotfix/*, chore/*, release/*, homolog, develop, gmud/*).`,
    };
  }

  return {
    ok: true,
    branch,
    workMode,
    versioningMode,
    reason: `Branch '${branch}' is valid for work_mode=${workMode} (versioning.mode=${versioningMode}).`,
  };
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
