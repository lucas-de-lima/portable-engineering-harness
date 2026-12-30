#!/usr/bin/env node
/**
 * Deterministic Onboarding Exit Gate Verifier (v1.6.0).
 * Prevents premature transition to `onboarding_status: completed` / `work_mode: delivery`
 * when mandatory Phase B invariants are still unresolved.
 *
 * Usage:
 *   node verify-onboarding-gate.mjs --target <project-root>
 */

import fs from "node:fs";
import path from "node:path";
import { parseManifestSummary } from "./migrate-manifest.mjs";

function existsAny(root, relPaths) {
  return relPaths.some((rel) => fs.existsSync(path.join(root, rel)));
}

export function evaluateOnboardingGate({ targetRoot } = {}) {
  const root = path.resolve(targetRoot);
  const errors = [];

  const manifestPath = path.join(root, ".harness", "project-manifest.yaml");
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, errors: ["Missing .harness/project-manifest.yaml"] };
  }
  const manifestText = fs.readFileSync(manifestPath, "utf8");
  const summary = parseManifestSummary(manifestText);

  if (summary.schemaVersion < 2) {
    errors.push(`project-manifest.yaml schema_version is ${summary.schemaVersion} (expected 2).`);
  }
  if (summary.onboardingStatus !== "completed") {
    errors.push(`onboarding_status is '${summary.onboardingStatus}' (expected 'completed').`);
  }
  if (summary.workMode !== "delivery") {
    errors.push(`work_mode is '${summary.rawWorkMode}' (expected 'delivery').`);
  }
  if (summary.projectNameStatus === "provisional") {
    errors.push("project_name_status is still 'provisional' — confirm the official project name before completing onboarding.");
  }
  if (!summary.projectName && !summary.projectSlug) {
    errors.push("Missing confirmed 'project_name' and 'project_slug' in .harness/project-manifest.yaml.");
  }
  if (/[A-Z]:\\+Projetos\\/i.test(manifestText)) {
    errors.push("project-manifest.yaml contains machine-specific absolute Windows paths.");
  }

  // Root AGENTS.md must contain Pinned Orchestrator Kernel
  const rootAgents = path.join(root, "AGENTS.md");
  if (!fs.existsSync(rootAgents)) {
    errors.push("Missing root AGENTS.md.");
  } else {
    const aText = fs.readFileSync(rootAgents, "utf8");
    if (!/ORCHESTRATOR HARD-LOCK KERNEL|HARNESS:START/i.test(aText)) {
      errors.push("Root AGENTS.md is missing the HARNESS:START Orchestrator block.");
    }
  }

  // .gitignore must exclude runtime paths without HTML comments
  const gitignorePath = path.join(root, ".gitignore");
  if (!fs.existsSync(gitignorePath)) {
    errors.push("Missing root .gitignore.");
  } else {
    const gi = fs.readFileSync(gitignorePath, "utf8");
    if (gi.includes("<!-- HARNESS:START -->")) {
      errors.push(".gitignore contains invalid HTML comment markers ('<!-- HARNESS:START -->'); use '# HARNESS:START'.");
    }
    for (const entry of [".harness/runs/", ".harness-local/"]) {
      if (!gi.includes(entry)) errors.push(`Missing '${entry}' in .gitignore.`);
    }
  }

  // Canonical confirmed baselines
  if (!existsAny(root, ["PRODUCT-BRIEF.md", ".harness/PRODUCT-BRIEF.md"])) {
    errors.push("Missing confirmed PRODUCT-BRIEF.md.");
  }
  if (!existsAny(root, ["ARCHITECTURE.md", ".harness/ARCHITECTURE.md"])) {
    errors.push("Missing confirmed ARCHITECTURE.md.");
  }
  if (!existsAny(root, ["PROFILE.md", ".harness/PROFILE.md"])) {
    errors.push("Missing confirmed PROFILE.md.");
  }
  if (!existsAny(root, [".harness/SECURITY-BASELINE.md", "SECURITY-BASELINE.md"])) {
    errors.push("Missing confirmed .harness/SECURITY-BASELINE.md.");
  }
  if (!existsAny(root, ["BACKLOG.md", ".harness/BACKLOG.md"])) {
    errors.push("Missing confirmed BACKLOG.md.");
  }

  // Git repository + managed hooks
  if (fs.existsSync(path.join(root, ".git"))) {
    const preCommit = path.join(root, ".git", "hooks", "pre-commit");
    if (!fs.existsSync(preCommit)) {
      errors.push("Missing .git/hooks/pre-commit (run harness-install-hooks.mjs --target .).");
    }
  }

  return { ok: errors.length === 0, errors, summary };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("verify-onboarding-gate.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const res = evaluateOnboardingGate({ targetRoot });
  if (!res.ok) {
    console.error(`[ONBOARDING-GATE FAIL] ${res.errors.length} issue(s):`);
    for (const err of res.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log("[ONBOARDING-GATE PASS] All Phase B onboarding exit criteria verified.");
}
