#!/usr/bin/env node
/**
 * Deterministic Story Delivery Hard-Gate Verifier (Doc 27 §5.1).
 * Verifies before closing any US-*:
 *   1. Git branch passes verify-git-gate.mjs (never direct on main in delivery)
 *   2. Latest runner.mjs run in .harness/runs/ finished with status completed/passed
 *   3. Delivery log (.harness/log/*.md or .harness/LOG.md) contains mandatory proof:
 *      dev_agent: development-specialist, review_gate: approved, security_gate: approved|skipped(...)
 *
 * Usage:
 *   node verify-delivery-gate.mjs --target <project-root> [--branch <override>] [--mvp-close | --epic-close]
 */

import fs from "node:fs";
import path from "node:path";
import { evaluateGitGate } from "./verify-git-gate.mjs";

export function evaluateDeliveryGate({ targetRoot, branchOverride = null, mvpClose = false } = {}) {
  const root = path.resolve(targetRoot);
  const errors = [];

  const gitCheck = evaluateGitGate({ targetRoot: root, branchOverride });
  if (!gitCheck.ok) {
    errors.push(gitCheck.reason);
  }

  // Check latest run in .harness/runs/
  const runsDir = path.join(root, ".harness", "runs");
  if (!fs.existsSync(runsDir)) {
    errors.push("Missing .harness/runs/ directory (runner.mjs has not been executed).");
  } else {
    const runFolders = fs
      .readdirSync(runsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    if (runFolders.length === 0) {
      errors.push("No run directories found in .harness/runs/.");
    } else {
      const latestRunFile = path.join(runsDir, runFolders[runFolders.length - 1], "run.json");
      if (!fs.existsSync(latestRunFile)) {
        errors.push(`Latest run is missing run.json: ${latestRunFile}`);
      } else {
        const runData = JSON.parse(fs.readFileSync(latestRunFile, "utf8"));
        if (!["completed", "passed"].includes(runData.status)) {
          errors.push(`Latest run status is '${runData.status}' (expected 'completed' or 'passed').`);
        }
      }
    }
  }

  // Check delivery proof in .harness/log/*.md (preferred multi-dev) or .harness/LOG.md
  let logText = "";
  const logDir = path.join(root, ".harness", "log");
  if (fs.existsSync(logDir)) {
    const entries = fs.readdirSync(logDir).filter((f) => f.endsWith(".md")).sort();
    if (entries.length > 0) {
      logText = fs.readFileSync(path.join(logDir, entries[entries.length - 1]), "utf8");
    }
  }
  const monoLog = path.join(root, ".harness", "LOG.md");
  if (fs.existsSync(monoLog)) {
    logText += "\n" + fs.readFileSync(monoLog, "utf8");
  }

  if (!/dev_agent:\s*development-specialist\b/i.test(logText)) {
    errors.push("Missing mandatory proof 'dev_agent: development-specialist' in delivery log.");
  }
  if (!/review_gate:\s*approved\b/i.test(logText)) {
    errors.push("Missing mandatory proof 'review_gate: approved' in delivery log.");
  }
  if (!/security_gate:\s*(?:approved\b|skipped\s*\([^)]+\))/i.test(logText)) {
    errors.push("Missing mandatory proof 'security_gate: approved' (or justified 'skipped (...)') in delivery log.");
  }

  if (mvpClose) {
    if (!/local_runtime_mode:\s*(?:full_local|partial_local|external_sandbox|not_feasible)\b/i.test(logText)) {
      errors.push("MVP/Epic close requires 'local_runtime_mode: full_local|partial_local|external_sandbox|not_feasible' in delivery log.");
    }
    if (!/integration_tests:\s*(?:pass\b|(?:not_applicable|deferred_by_operator)\s*\([^)]+\))/i.test(logText)) {
      errors.push("MVP/Epic close requires 'integration_tests: pass' (or justified not_applicable/deferred_by_operator) in delivery log.");
    }
    if (!/e2e_tests:\s*(?:pass\b|(?:not_applicable|deferred_by_operator)\s*\([^)]+\))/i.test(logText)) {
      errors.push("MVP/Epic close requires 'e2e_tests: pass' (or justified not_applicable/deferred_by_operator) in delivery log.");
    }
    if (!/operator_handoff:\s*(?:provided\b|not_applicable\s*\([^)]+\))/i.test(logText)) {
      errors.push("MVP/Epic close requires 'operator_handoff: provided' (or justified not_applicable) in delivery log.");
    }
  }

  return { ok: errors.length === 0, errors };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("verify-delivery-gate.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const bIdx = args.indexOf("--branch");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const branchOverride = bIdx !== -1 ? args[bIdx + 1] : null;
  const mvpClose = args.includes("--mvp-close") || args.includes("--epic-close");
  const result = evaluateDeliveryGate({ targetRoot, branchOverride, mvpClose });
  if (!result.ok) {
    console.error(`[DELIVERY-GATE FAIL] ${result.errors.length} issue(s):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log("[DELIVERY-GATE PASS] Branch, runner evidence, and Shift-Right proof verified.");
}
