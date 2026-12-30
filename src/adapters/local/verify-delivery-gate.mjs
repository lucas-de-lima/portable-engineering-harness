#!/usr/bin/env node
/**
 * Deterministic Story Delivery Hard-Gate Verifier v2 (v1.6.0).
 *
 * Eliminates Orchestrator self-attestation bypasses:
 *   1. Git branch passes verify-git-gate.mjs (respecting project versioning.mode)
 *   2. Deliverable/Diff-scoped surface check (code/deps/UI diffs fail-close into
 *      runner + security + QA gates; pure docs deliverables in non-code workspaces
 *      validate via Universal Floor without software-slop; manifest tampering blocked)
 *   3. Reads ONLY the latest .harness/log/*.md entry (or last `## ` section of
 *      legacy .harness/LOG.md — NEVER concatenating old US-01 logs onto new stories!)
 *   4. Mechanical SHA / diff-hash lock (--strict-sha ON by default in CLI when Git exists)
 *   5. Cryptographic Subagent Receipt verification (.harness-local/receipts/*.json)
 *      enforcing development-specialist (+ test-specialist Red-before-Green in strict TDD
 *      T1/T2), review-specialist, security-specialist, and qa-specialist (on E2E/web_ui/MVP-close)
 *   6. Mechanical TECH-DEBT.md low_debt_cap enforcement
 *
 * Usage:
 *   node verify-delivery-gate.mjs --target <project-root> [--branch <override>] [--task <taskId>] [--tier T0|T1|T2] [--mvp-close | --epic-close] [--strict-sha] [--require-receipts] [--legacy-no-receipts]
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { evaluateGitGate } from "./verify-git-gate.mjs";
import { parseManifestSummary } from "./migrate-manifest.mjs";
import {
  computeGitHeadSha,
  computeWorkspaceDiffHash,
  detectTouchedSurfaces,
  listDelegationState,
} from "./harness-delegate.mjs";

export { computeGitHeadSha };

export function computeWorkingTreeDiffHash(root) {
  return computeWorkspaceDiffHash(root);
}

function readLatestLogSection(root) {
  const logDir = path.join(root, ".harness", "log");
  if (fs.existsSync(logDir)) {
    const entries = fs.readdirSync(logDir).filter((f) => f.endsWith(".md")).sort();
    if (entries.length > 0) {
      return fs.readFileSync(path.join(logDir, entries[entries.length - 1]), "utf8");
    }
  }
  const monoLog = path.join(root, ".harness", "LOG.md");
  if (fs.existsSync(monoLog)) {
    const full = fs.readFileSync(monoLog, "utf8");
    const sections = full.split(/^##\s+/m);
    return sections.length > 1 ? `## ${sections[sections.length - 1]}` : full;
  }
  return "";
}

function checkManifestTampering(root, logText) {
  const diff = spawnSync("git", ["diff", "HEAD~1", "--", ".harness/project-manifest.yaml"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  const wtDiff = spawnSync("git", ["diff", "--", ".harness/project-manifest.yaml"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  const combined = `${diff.status === 0 ? diff.stdout : ""}\n${wtDiff.status === 0 ? wtDiff.stdout : ""}`;
  if (!combined.trim()) return null;
  if (/^[+-]\s*(?:has_executable_code|has_code_dependencies|has_web_ui|has_external_mcps_or_ops|mode|require_subagent_receipts|strict_tdd):/m.test(combined)) {
    if (!/operator_approved_manifest_change:\s*true\b/i.test(logText)) {
      return "GATE_TAMPERING_DETECTED: .harness/project-manifest.yaml governance/surfaces/versioning changed in diff without 'operator_approved_manifest_change: true' in delivery log.";
    }
  }
  return null;
}

export function evaluateDeliveryGate({
  targetRoot,
  branchOverride = null,
  taskId = null,
  tier = null,
  mvpClose = false,
  strictSha = false,
  requireReceipts = null,
} = {}) {
  const root = path.resolve(targetRoot);
  const errors = [];

  const gitCheck = evaluateGitGate({ targetRoot: root, branchOverride });
  if (!gitCheck.ok) {
    errors.push(gitCheck.reason);
  }

  const manifestPath = path.join(root, ".harness", "project-manifest.yaml");
  const manifestSummary = fs.existsSync(manifestPath)
    ? parseManifestSummary(fs.readFileSync(manifestPath, "utf8"))
    : parseManifestSummary("");

  const logText = readLatestLogSection(root);
  const tamperErr = checkManifestTampering(root, logText);
  if (tamperErr) errors.push(tamperErr);

  const surfaceInfo = detectTouchedSurfaces(root);
  const surfaceSet = new Set(surfaceInfo.surfaces);
  const requiresExecutableRunner =
    surfaceSet.has("code") ||
    surfaceSet.has("web_ui") ||
    (!surfaceInfo.docsOnly && manifestSummary.surfaces.hasExecutableCode !== false);

  // Check latest run in .harness/runs/ when executable surface applies
  if (requiresExecutableRunner) {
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
  }

  // Mandatory proof in latest delivery log entry ONLY (no historical bleed!)
  if (!/dev_agent:\s*development-specialist\b/i.test(logText)) {
    errors.push("Missing mandatory proof 'dev_agent: development-specialist' in latest delivery log.");
  }
  if (!/review_gate:\s*approved\b/i.test(logText)) {
    errors.push("Missing mandatory proof 'review_gate: approved' in latest delivery log.");
  }

  const highRiskSurfaceTouched = ["deps", "ci", "infra", "mcp"].some((s) => surfaceSet.has(s));
  const securitySkipped = /security_gate:\s*skipped\s*\([^)]+\)/i.test(logText);
  const securityApproved = /security_gate:\s*approved\b/i.test(logText);
  if (highRiskSurfaceTouched && securitySkipped && !securityApproved) {
    errors.push(
      `Security gate cannot be skipped when dependency/CI/infra/MCP surfaces are touched (${surfaceInfo.surfaces.join(", ")}).`
    );
  } else if (!securityApproved && !securitySkipped) {
    errors.push("Missing mandatory proof 'security_gate: approved' (or justified 'skipped (...)') in latest delivery log.");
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

  // Mechanical SHA / diff-hash lock (uses LAST match in latest log section)
  const headMatches = [...logText.matchAll(/audited_head_sha:\s*([0-9a-f]{7,40})\b/gi)];
  const diffMatches = [...logText.matchAll(/audited_diff_hash:\s*([0-9a-f]{12,64})\b/gi)];
  const headMatch = headMatches.length > 0 ? headMatches[headMatches.length - 1] : null;
  const diffMatch = diffMatches.length > 0 ? diffMatches[diffMatches.length - 1] : null;
  const currentHead = computeGitHeadSha(root);
  const currentDiffHash = computeWorkspaceDiffHash(root);

  if (strictSha || headMatch || diffMatch) {
    if (strictSha && currentHead && !headMatch && !diffMatch) {
      errors.push("Strict SHA lock enabled: latest delivery log must record 'audited_head_sha:' or 'audited_diff_hash:'.");
    }
    if (headMatch && currentHead && !currentHead.startsWith(headMatch[1].toLowerCase())) {
      errors.push(`Stale audit SHA: log audited '${headMatch[1]}' but current HEAD is '${currentHead.slice(0, 12)}'. Re-run Shift-Right.`);
    }
    if (diffMatch && currentDiffHash && !currentDiffHash.startsWith(diffMatch[1].toLowerCase())) {
      errors.push(`Stale audit diff hash: log audited '${diffMatch[1]}' but working tree changed ('${currentDiffHash.slice(0, 12)}'). Re-run Shift-Right.`);
    }
  }

  // Cryptographic Subagent Receipt Enforcement (Orchestrator Hard-Lock)
  const hasLocalDelegationDir =
    fs.existsSync(path.join(root, ".harness-local", "leases")) ||
    fs.existsSync(path.join(root, ".harness-local", "receipts"));
  const effectiveRequireReceipts =
    requireReceipts !== null
      ? Boolean(requireReceipts)
      : manifestSummary.requireSubagentReceipts === true || hasLocalDelegationDir;

  if (effectiveRequireReceipts) {
    const { receipts } = listDelegationState({ targetRoot: root, taskId });
    const latestByRole = new Map();
    for (const r of receipts) {
      const prev = latestByRole.get(r.role_id);
      if (!prev || r.completed_at >= prev.completed_at) {
        latestByRole.set(r.role_id, r);
      }
    }

    const detectedTier =
      tier ||
      (logText.match(/tier:\s*(T0|T1|T2)\b/i)?.[1]?.toUpperCase() ?? "T1");

    const devReceipt = latestByRole.get("development-specialist");
    if (!devReceipt || !["succeeded", "approved"].includes(devReceipt.verdict)) {
      errors.push("Missing verified Subagent Receipt for 'development-specialist' (use harness-delegate.mjs).");
    }

    // Independent test-specialist Red-before-Green check on T1/T2 executable code when strict_tdd is enabled
    if (
      requiresExecutableRunner &&
      detectedTier !== "T0" &&
      manifestSummary.strictTdd !== false
    ) {
      const testReceipt = latestByRole.get("test-specialist");
      if (!testReceipt || !["succeeded", "approved"].includes(testReceipt.verdict)) {
        errors.push(
          `Missing verified Subagent Receipt for 'test-specialist' (required in ${detectedTier} strict_tdd before development-specialist).`
        );
      } else if (devReceipt && testReceipt.completed_at > devReceipt.completed_at) {
        errors.push(
          "TDD order violation: 'test-specialist' (Red) receipt must complete BEFORE 'development-specialist' (Green) receipt."
        );
      }
    }

    const revReceipt = latestByRole.get("review-specialist");
    if (!revReceipt || revReceipt.verdict !== "approved") {
      errors.push("Missing verified Subagent Receipt with verdict='approved' for 'review-specialist'.");
    } else if (
      currentDiffHash &&
      revReceipt.audited_diff_hash &&
      revReceipt.audited_diff_hash !== currentDiffHash
    ) {
      errors.push("Stale 'review-specialist' receipt: workspace files changed after review receipt was sealed.");
    }

    if (!securitySkipped || highRiskSurfaceTouched) {
      const secReceipt = latestByRole.get("security-specialist");
      if (!secReceipt || secReceipt.verdict !== "approved") {
        errors.push("Missing verified Subagent Receipt with verdict='approved' for 'security-specialist'.");
      } else if (
        currentDiffHash &&
        secReceipt.audited_diff_hash &&
        secReceipt.audited_diff_hash !== currentDiffHash
      ) {
        errors.push("Stale 'security-specialist' receipt: workspace files changed after security receipt was sealed.");
      }
    }

    // Independent qa-specialist verification on web_ui/e2e surfaces (T1/T2) or MVP/Epic close with e2e_tests: pass
    const e2ePassedInLog = /e2e_tests:\s*pass\b/i.test(logText);
    const requiresQaReceipt =
      (mvpClose && e2ePassedInLog) ||
      (detectedTier !== "T0" && surfaceSet.has("web_ui"));
    if (requiresQaReceipt) {
      const qaReceipt = latestByRole.get("qa-specialist");
      if (!qaReceipt || qaReceipt.verdict !== "approved") {
        errors.push(
          "Missing verified Subagent Receipt with verdict='approved' for 'qa-specialist' (required for UI/E2E delivery and MVP/Epic close)."
        );
      }
    }
  }

  // Mechanical TECH-DEBT.md LOW cap check
  const techDebtPath = path.join(root, ".harness", "TECH-DEBT.md");
  if (fs.existsSync(techDebtPath)) {
    const tdText = fs.readFileSync(techDebtPath, "utf8");
    const openLowMatches = tdText.match(/severity:\s*LOW[^\n]*open|\|\s*LOW\s*\|[^\n]*open/gi) || [];
    const capMatch = tdText.match(/low_debt_cap:\s*(\d+)/i);
    const cap = capMatch ? Number(capMatch[1]) : 10;
    if (openLowMatches.length >= cap) {
      errors.push(`TECH-DEBT.md open LOW count (${openLowMatches.length}) reached low_debt_cap (${cap}). Run chore/tech-debt-sweep.`);
    }
  }

  return { ok: errors.length === 0, errors, surfaces: surfaceInfo.surfaces };
}

function getArg(args, flag, fallback = null) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith("--") ? args[idx + 1] : fallback;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("verify-delivery-gate.mjs")) {
  const args = process.argv.slice(2);
  const targetRoot = getArg(args, "--target", process.cwd());
  const branchOverride = getArg(args, "--branch", null);
  const taskId = getArg(args, "--task", null);
  const tier = getArg(args, "--tier", null);
  const mvpClose = args.includes("--mvp-close") || args.includes("--epic-close");
  const isGitRepo = Boolean(computeGitHeadSha(path.resolve(targetRoot)));
  const strictSha = args.includes("--allow-unpinned-sha") ? false : (args.includes("--strict-sha") || isGitRepo);
  const requireReceipts = args.includes("--legacy-no-receipts")
    ? false
    : args.includes("--require-receipts")
      ? true
      : null;

  const result = evaluateDeliveryGate({
    targetRoot,
    branchOverride,
    taskId,
    tier,
    mvpClose,
    strictSha,
    requireReceipts,
  });
  if (!result.ok) {
    console.error(`[DELIVERY-GATE FAIL] ${result.errors.length} issue(s):`);
    for (const err of result.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log("[DELIVERY-GATE PASS] Branch, runner evidence, SHA lock, and Shift-Right proof verified.");
}
