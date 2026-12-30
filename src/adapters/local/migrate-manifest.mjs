#!/usr/bin/env node
/**
 * Non-destructive Project Manifest v1 -> v2 Migrator & Parser (zero dependencies).
 * Normalizes legacy work_mode / target_work_mode enums, bumps schema_version to 2,
 * and appends missing governance/versioning blocks without overwriting project settings.
 *
 * Usage:
 *   node migrate-manifest.mjs --target <project-root> [--version <X.Y.Z>] [--dry-run]
 */

import fs from "node:fs";
import path from "node:path";

const WORK_MODE_MAP = {
  onboarding: "onboarding",
  target_discovery: "onboarding",
  harness_installation: "onboarding",
  installation_analysis: "onboarding",
  delivery: "delivery",
  ready: "delivery",
  target_delivery: "delivery",
  project_request: "delivery",
  maintenance: "maintenance",
};

export function parseManifestSummary(text = "") {
  const getScalar = (key) => {
    const m = text.match(new RegExp(`^\\s*${key}:\\s*"?([^"\\r\\n#]+)"?`, "m"));
    return m ? m[1].trim() : null;
  };
  const parseBool = (val, fallback = null) => {
    if (val === "true") return true;
    if (val === "false") return false;
    return fallback;
  };

  const rawWorkMode = getScalar("work_mode") || getScalar("target_work_mode") || "unknown";
  const normalizedWorkMode = WORK_MODE_MAP[rawWorkMode] || rawWorkMode;

  // Read nested versioning.mode safely
  let versioningMode = null;
  const verBlock = text.match(/^versioning:\s*\r?\n((?:[ \t]+.+\r?\n?)*)/m);
  if (verBlock) {
    const mm = verBlock[1].match(/^\s*mode:\s*"?([^"\r\n#]+)"?/m);
    if (mm) versioningMode = mm[1].trim();
  }

  return {
    schemaVersion: Number(getScalar("schema_version") || 1),
    harnessVersion: getScalar("harness_version"),
    onboardingStatus: getScalar("onboarding_status") || getScalar("installation_state") || "unknown",
    rawWorkMode,
    workMode: normalizedWorkMode,
    projectName: getScalar("project_name"),
    workingTitle: getScalar("working_title"),
    projectSlug: getScalar("project_slug"),
    projectNameStatus: getScalar("project_name_status"),
    localRuntimeMode: getScalar("local_runtime_mode"),
    docsLanguage: getScalar("docs_language") || "en",
    codeLanguage: getScalar("code_language") || "en",
    versioningMode: versioningMode || "feature_pr",
    requireSubagentReceipts: parseBool(getScalar("require_subagent_receipts"), null),
    strictTdd: parseBool(getScalar("strict_tdd"), true),
    visualParityLoop: parseBool(getScalar("visual_parity_loop"), false),
    surfaces: {
      hasExecutableCode: parseBool(getScalar("has_executable_code"), null),
      hasCodeDependencies: parseBool(getScalar("has_code_dependencies"), null),
      hasWebUi: parseBool(getScalar("has_web_ui"), null),
      hasExternalMcpsOrOps: parseBool(getScalar("has_external_mcps_or_ops"), null),
    },
  };
}

export function migrateManifestText(text, { newVersion = null } = {}) {
  let out = text.replace(/\r\n/g, "\n");
  const changes = [];

  if (/^schema_version:\s*1\b/m.test(out)) {
    out = out.replace(/^schema_version:\s*1\b/m, "schema_version: 2");
    changes.push("schema_version: 1 -> 2");
  } else if (!/^schema_version:/m.test(out)) {
    out = `schema_version: 2\n${out}`;
    changes.push("added schema_version: 2");
  }

  if (newVersion) {
    if (/^harness_version:/m.test(out)) {
      out = out.replace(/^harness_version:.*$/m, `harness_version: "${newVersion}"`);
    } else {
      out += `\nharness_version: "${newVersion}"\n`;
    }
  }

  // Normalize legacy target_work_mode or work_mode: ready
  if (/^target_work_mode:\s*([^\s#]+)/m.test(out) && !/^work_mode:/m.test(out)) {
    const raw = out.match(/^target_work_mode:\s*([^\s#]+)/m)[1].trim();
    const mapped = WORK_MODE_MAP[raw] || "delivery";
    out = out.replace(/^target_work_mode:.*$/m, `work_mode: ${mapped}`);
    changes.push(`target_work_mode (${raw}) -> work_mode: ${mapped}`);
  } else if (/^work_mode:\s*([^\s#]+)/m.test(out)) {
    const raw = out.match(/^work_mode:\s*([^\s#]+)/m)[1].trim();
    const mapped = WORK_MODE_MAP[raw];
    if (mapped && mapped !== raw) {
      out = out.replace(/^work_mode:.*$/m, `work_mode: ${mapped}`);
      changes.push(`work_mode: ${raw} -> ${mapped}`);
    }
  }

  if (!/^onboarding_status:/m.test(out)) {
    const isCompleted = /installation_state:\s*installed\b/m.test(out);
    out += `\nonboarding_status: ${isCompleted ? "completed" : "pending"}\n`;
    changes.push("added onboarding_status");
  }

  if (!/^versioning:/m.test(out)) {
    out = out.trimEnd() + "\nversioning:\n  mode: feature_pr\n";
    changes.push("added versioning.mode: feature_pr");
  }

  if (!/^execution_governance:/m.test(out)) {
    out = out.trimEnd() + "\nexecution_governance:\n  require_subagent_receipts: true\n  strict_tdd: true\n";
    changes.push("added execution_governance defaults");
  }

  if (!/^experimental_features:/m.test(out)) {
    out = out.trimEnd() + "\nexperimental_features:\n  visual_parity_loop: false\n";
    changes.push("added experimental_features defaults");
  }

  return { text: out.trimEnd() + "\n", changes };
}

export function migrateProjectManifest({ targetRoot, newVersion = null, dryRun = false } = {}) {
  const manifestPath = path.join(path.resolve(targetRoot), ".harness", "project-manifest.yaml");
  if (!fs.existsSync(manifestPath)) {
    return { ok: false, migrated: false, reason: "project-manifest.yaml not found" };
  }
  const current = fs.readFileSync(manifestPath, "utf8");
  const { text, changes } = migrateManifestText(current, { newVersion });
  if (!dryRun && text !== current.replace(/\r\n/g, "\n")) {
    fs.writeFileSync(manifestPath, text, "utf8");
  }
  return {
    ok: true,
    migrated: changes.length > 0,
    changes,
    summary: parseManifestSummary(text),
  };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("migrate-manifest.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const vIdx = args.indexOf("--version");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const newVersion = vIdx !== -1 ? args[vIdx + 1] : null;
  const dryRun = args.includes("--dry-run");
  const res = migrateProjectManifest({ targetRoot, newVersion, dryRun });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
