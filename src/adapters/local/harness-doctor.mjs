#!/usr/bin/env node
/**
 * Unified Target Harness Doctor & Pillar ROI Telemetry Reporter (v1.6.0).
 *
 * Audits in < 1 second:
 *   1. Workspace Trust status
 *   2. Upstream lock & local drift check
 *   3. Physical & SHA-256 verification of all 42 curated SKILL.md files + NOTICE.md
 *   4. Project manifest v2 summary (work_mode, versioning.mode, governance flags)
 *   5. Git hooks installation status (pre-commit / pre-push)
 *   6. Open TECH-DEBT.md LOW count vs low_debt_cap
 *   7. Subagent telemetry & Pillar ROI summary from .harness-local/metrics.jsonl
 *
 * Usage:
 *   node harness-doctor.mjs --target <project-root> [--strict]
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { checkWorkspaceTrust } from "./verify-workspace-trust.mjs";
import { detectLocalUpstreamDrift } from "./harness-update.mjs";
import { parseManifestSummary } from "./migrate-manifest.mjs";

export function runHarnessDoctor({ targetRoot, trustStorePath = undefined } = {}) {
  const root = path.resolve(targetRoot);
  const warnings = [];
  const errors = [];

  const trust = checkWorkspaceTrust({ targetRoot: root, ...(trustStorePath ? { storePath: trustStorePath } : {}) });
  if (!trust.trusted) warnings.push("Workspace is not yet marked trusted in trusted-workspaces.json.");

  const drift = detectLocalUpstreamDrift(root);
  if (!drift.hasLock) {
    errors.push("Missing .harness/upstream-lock.json.");
  } else if (drift.modified.length > 0) {
    warnings.push(`.harness/upstream/ has ${drift.modified.length} locally modified file(s).`);
  }

  const manifestPath = path.join(root, ".harness", "project-manifest.yaml");
  const manifest = fs.existsSync(manifestPath)
    ? parseManifestSummary(fs.readFileSync(manifestPath, "utf8"))
    : null;
  if (!manifest) errors.push("Missing .harness/project-manifest.yaml.");

  // Check curated skills physical presence + expected_sha256
  const regPath = path.join(root, ".harness", "upstream", "skills", "skills-registry.v1.json");
  let skillsVerified = 0;
  let skillsTotal = 0;
  if (!fs.existsSync(regPath)) {
    errors.push("Missing .harness/upstream/skills/skills-registry.v1.json.");
  } else {
    const reg = JSON.parse(fs.readFileSync(regPath, "utf8").replace(/^\uFEFF/, ""));
    const entries = reg.curated_skills || [];
    skillsTotal = entries.length;
    for (const s of entries) {
      const full = path.join(root, s.installed_path);
      if (!fs.existsSync(full) || fs.statSync(full).size < 100) {
        errors.push(`Missing or empty skill: ${s.installed_path}`);
        continue;
      }
      if (s.expected_sha256) {
        const lf = fs.readFileSync(full, "utf8").replace(/\r\n/g, "\n");
        const actual = crypto.createHash("sha256").update(lf, "utf8").digest("hex");
        if (actual !== s.expected_sha256) {
          warnings.push(`Skill SHA-256 drift on '${s.skill_id}'.`);
          continue;
        }
      }
      skillsVerified++;
    }
  }

  if (!fs.existsSync(path.join(root, ".harness", "skills", "NOTICE.md"))) {
    warnings.push("Missing .harness/skills/NOTICE.md attribution file.");
  }

  const hasGit = fs.existsSync(path.join(root, ".git"));
  const hooks = {
    preCommit: hasGit ? fs.existsSync(path.join(root, ".git", "hooks", "pre-commit")) : null,
    prePush: hasGit ? fs.existsSync(path.join(root, ".git", "hooks", "pre-push")) : null,
  };
  if (hasGit && (!hooks.preCommit || !hooks.prePush)) {
    warnings.push("Managed Git hooks (.git/hooks/pre-commit or pre-push) are not installed.");
  }

  // Tech debt summary
  let openLowDebt = 0;
  let lowDebtCap = 10;
  const tdPath = path.join(root, ".harness", "TECH-DEBT.md");
  if (fs.existsSync(tdPath)) {
    const td = fs.readFileSync(tdPath, "utf8");
    openLowDebt = (td.match(/severity:\s*LOW[^\n]*open|\|\s*LOW\s*\|[^\n]*open/gi) || []).length;
    const cm = td.match(/low_debt_cap:\s*(\d+)/i);
    if (cm) lowDebtCap = Number(cm[1]);
  }

  // Telemetry & Pillar ROI summary
  const metricsPath = path.join(root, ".harness-local", "metrics.jsonl");
  const telemetry = { totalLeases: 0, totalReceipts: 0, blockingFindingsCaught: 0, byRole: {} };
  if (fs.existsSync(metricsPath)) {
    const lines = fs.readFileSync(metricsPath, "utf8").split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      try {
        const ev = JSON.parse(line);
        if (ev.event === "lease_prepared") telemetry.totalLeases++;
        if (ev.event === "receipt_recorded") {
          telemetry.totalReceipts++;
          telemetry.blockingFindingsCaught += Number(ev.blocking_findings) || 0;
          const r = ev.role_id || "unknown";
          if (!telemetry.byRole[r]) telemetry.byRole[r] = { calls: 0, blockedOrChanges: 0, findings: 0 };
          telemetry.byRole[r].calls++;
          if (["blocked", "changes_requested"].includes(ev.verdict)) telemetry.byRole[r].blockedOrChanges++;
          telemetry.byRole[r].findings += Number(ev.blocking_findings) || 0;
        }
      } catch {
        // ignore malformed line
      }
    }
  }

  return {
    ok: errors.length === 0,
    trusted: trust.trusted,
    harnessVersion: drift.lock?.harness_version || manifest?.harnessVersion || "unknown",
    workMode: manifest?.workMode || "unknown",
    versioningMode: manifest?.versioningMode || "unknown",
    skills: { verified: skillsVerified, total: skillsTotal },
    gitHooks: hooks,
    techDebt: { openLow: openLowDebt, cap: lowDebtCap },
    telemetry,
    warnings,
    errors,
  };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("harness-doctor.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const strict = args.includes("--strict");
  const report = runHarnessDoctor({ targetRoot });
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok || (strict && report.warnings.length > 0)) {
    process.exit(1);
  }
}
