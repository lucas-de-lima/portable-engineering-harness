#!/usr/bin/env node
/**
 * Deterministic Specialist Delegation Packager, Lease Manager & Subagent Receipt Verifier (v1.6.0).
 *
 * Inverts Orchestrator friction:
 *   1. `prepare` resolves role contract from roles-catalog.json, auto-detects touched surfaces,
 *      filters curated_skills to ONLY relevant active skills (2-5 instead of 12), attaches
 *      disk pointers for requiredContextRefs / Audit Bundle, mints a Lease in
 *      .harness-local/leases/<leaseId>.json with pre-delegation Git state, logs ROI telemetry,
 *      and prints a ready-to-send subagent brief.
 *   2. `complete` validates that assigned skills were read, enforces physical read_only scope
 *      (failing closed if a read_only specialist mutated working-tree files!), writes a
 *      SHA-256-sealed Subagent Receipt in .harness-local/receipts/<leaseId>.json, and logs
 *      duration/findings telemetry to .harness-local/metrics.jsonl.
 *   3. `status` lists active leases and verified receipts for the workspace/task.
 *
 * Usage:
 *   node harness-delegate.mjs prepare --target . --role <roleId> --task <taskId> [--tier T0|T1|T2] [--phase delivery|shift_left|shift_right|gmud|onboarding] [--surfaces code,web_ui] [--objective "..."] [--json]
 *   node harness-delegate.mjs complete --target . --lease <leaseId> --verdict <approved|succeeded|changes_requested|blocked|needs_input> --skills-read <s1,s2> [--blocking-findings 0] [--summary "..."]
 *   node harness-delegate.mjs status --target . [--task <taskId>]
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { parseManifestSummary } from "./migrate-manifest.mjs";

const VALID_VERDICTS = new Set(["approved", "succeeded", "changes_requested", "blocked", "needs_input"]);

const CODE_EXT_RE = /\.(?:[cm]?[jt]sx?|py|go|rs|cs|java|kt|rb|php|c|cpp|h|hpp|swift|lua|sh|ps1|sql)$/i;
const WEB_UI_RE = /(?:\.(?:tsx|jsx|vue|svelte|html|css|scss)$|(?:^|\/)(?:playwright|cypress)\.config\.|^\.harness\/design-refs\/)/i;
const API_RE = /(?:\.(?:proto|graphql|gql)$|(?:^|\/)(?:openapi|swagger)\.(?:ya?ml|json)$|(?:^|\/)(?:api|routes|controllers|handlers)\/)/i;
const DEPS_RE = /(?:^|\/)(?:package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|go\.(?:mod|sum)|Cargo\.(?:toml|lock)|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|[^/]+\.csproj|packages\.lock\.json|Gemfile(?:\.lock)?|composer\.(?:json|lock))$/i;
const CI_RE = /^(?:\.github\/workflows\/|\.gitlab-ci\.yml$|Jenkinsfile$|azure-pipelines\.yml$)/i;
const INFRA_RE = /(?:^|\/)(?:Dockerfile[^/]*|docker-compose[^/]*\.ya?ml|compose\.ya?ml|[^/]+\.tf)$/i;
const MCP_RE = /(?:^|\/)\.?mcp[^/]*\.json$/i;
const TEST_FILE_RE = /(?:(?:^|\/)(?:tests?|__tests__|e2e|specs?|fixtures)\/|(?:[._-](?:test|spec)|Test|Tests)\.[A-Za-z0-9]+$)/i;

export function computeGitHeadSha(root) {
  const res = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", windowsHide: true });
  return res.status === 0 ? res.stdout.trim() : null;
}

export function listWorkingTreeChangedFiles(root) {
  const files = new Set();
  const status = spawnSync("git", ["status", "--porcelain", "-uall"], { cwd: root, encoding: "utf8", windowsHide: true });
  if (status.status === 0 && status.stdout) {
    for (const line of status.stdout.split(/\r?\n/)) {
      if (line.length < 4) continue;
      const raw = line.slice(3).trim();
      const target = raw.includes(" -> ") ? raw.split(" -> ").pop().trim() : raw;
      const clean = target.replace(/^"|"$/g, "").replace(/\\/g, "/");
      if (clean && !clean.startsWith(".harness-local/") && !clean.startsWith(".harness/runs/")) {
        files.add(clean);
      }
    }
  }
  const branchDiff = spawnSync("git", ["diff", "--name-only", "HEAD~1..HEAD"], { cwd: root, encoding: "utf8", windowsHide: true });
  if ( files.size === 0 && branchDiff.status === 0 && branchDiff.stdout ) {
    for (const line of branchDiff.stdout.split(/\r?\n/)) {
      const clean = line.trim().replace(/\\/g, "/");
      if (clean && !clean.startsWith(".harness-local/") && !clean.startsWith(".harness/runs/")) {
        files.add(clean);
      }
    }
  }
  return [...files].sort();
}

export function computeWorkspaceDiffHash(root) {
  const diff = spawnSync("git", ["diff", "HEAD", "--", ".", ":(exclude).harness-local", ":(exclude).harness/runs"], {
    cwd: root,
    encoding: "utf8",
    windowsHide: true,
  });
  if (diff.status !== 0) return null;
  const status = spawnSync("git", ["status", "--porcelain", "-uall"], { cwd: root, encoding: "utf8", windowsHide: true });
  const statusLines = (status.status === 0 ? status.stdout : "")
    .split(/\r?\n/)
    .filter((l) => l && !l.includes(".harness-local") && !l.includes(".harness/runs"));

  // Include SHA-256 content digests of untracked files so pre-commit Shift-Right audits lock untracked files too!
  const untrackedDigests = [];
  for (const line of statusLines) {
    if (!line.startsWith("?? ")) continue;
    const rel = line.slice(3).trim().replace(/^"|"$/g, "");
    const full = path.join(root, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      const fileSha = crypto.createHash("sha256").update(fs.readFileSync(full)).digest("hex");
      untrackedDigests.push(`${rel}:${fileSha}`);
    }
  }

  return crypto
    .createHash("sha256")
    .update(`${diff.stdout}\n${statusLines.join("\n")}\n${untrackedDigests.sort().join("\n")}`, "utf8")
    .digest("hex");
}

export function classifyFileSurfaces(files = []) {
  const surfaces = new Set();
  const nonHarnessFiles = files.filter((f) => !f.startsWith(".harness/") && f !== "AGENTS.md" && f !== ".gitignore");
  for (const f of nonHarnessFiles) {
    if (CODE_EXT_RE.test(f)) surfaces.add("code");
    if (WEB_UI_RE.test(f)) {
      surfaces.add("web_ui");
      surfaces.add("code");
    }
    if (API_RE.test(f)) surfaces.add("api");
    if (DEPS_RE.test(f)) surfaces.add("deps");
    if (CI_RE.test(f)) surfaces.add("ci");
    if (INFRA_RE.test(f)) surfaces.add("infra");
    if (MCP_RE.test(f)) surfaces.add("mcp");
    if (TEST_FILE_RE.test(f)) surfaces.add("e2e");
  }
  const hasTechnicalSurface = ["code", "web_ui", "api", "deps", "ci", "infra", "mcp"].some((s) => surfaces.has(s));
  const docsOnly = nonHarnessFiles.length > 0 && !hasTechnicalSurface;
  if (docsOnly) surfaces.add("docs_only");
  return { surfaces: [...surfaces].sort(), docsOnly, nonHarnessFiles };
}

export function detectTouchedSurfaces(targetRoot) {
  const root = path.resolve(targetRoot);
  const changed = listWorkingTreeChangedFiles(root);
  const fromDiff = classifyFileSurfaces(changed);

  const manifestPath = path.join(root, ".harness", "project-manifest.yaml");
  if (fromDiff.surfaces.length === 0 && fs.existsSync(manifestPath)) {
    const summary = parseManifestSummary(fs.readFileSync(manifestPath, "utf8"));
    const fallback = new Set();
    if (summary.surfaces.hasExecutableCode !== false) fallback.add("code");
    if (summary.surfaces.hasWebUi === true) fallback.add("web_ui");
    if (summary.surfaces.hasCodeDependencies === true) fallback.add("deps");
    if (summary.surfaces.hasExternalMcpsOrOps === true) fallback.add("mcp");
    return { surfaces: [...fallback].sort(), docsOnly: false, changedFiles: changed };
  }

  return { ...fromDiff, changedFiles: changed };
}

export function selectRoleSkills(role, { surfaces = [], phase = "delivery" } = {}) {
  const surfaceSet = new Set(surfaces);
  const allSkills = role.curated_skills || [];
  const selected = [];

  for (const skill of allSkills) {
    const act = skill.activation;
    if (!act || act.mode === "always") {
      selected.push(skill);
      continue;
    }
    const surfaceMatch = Array.isArray(act.surfaces) && act.surfaces.some((s) => surfaceSet.has(s));
    const phaseMatch = Array.isArray(act.phases) && act.phases.includes(phase);
    if (surfaceMatch || phaseMatch) {
      selected.push(skill);
    }
  }

  // Fallback for phase-driven roles (e.g. security-specialist) so >= 1 core skill is always loaded
  if (selected.length === 0 && allSkills.length > 0) {
    const fallbackPhase = phase === "onboarding" ? "shift_left" : "shift_right";
    for (const skill of allSkills) {
      if (skill.activation?.phases?.includes(fallbackPhase)) {
        selected.push(skill);
      }
    }
    if (selected.length === 0) selected.push(allSkills[0]);
  }

  return selected;
}

function loadRolesCatalog(root) {
  const candidates = [
    path.join(root, ".harness", "upstream", "roles", "roles-catalog.json"),
    path.join(root, ".harness", "roles", "roles-catalog.json"),
    path.join(root, "config", "roles-catalog.v1.json"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return JSON.parse(fs.readFileSync(c, "utf8").replace(/^\uFEFF/, ""));
    }
  }
  throw new Error(`Unable to locate roles-catalog.json under ${root}`);
}

function appendMetric(root, event) {
  const dir = path.join(root, ".harness-local");
  fs.mkdirSync(dir, { recursive: true });
  const line = JSON.stringify({ ts: new Date().toISOString(), ...event }) + "\n";
  fs.appendFileSync(path.join(dir, "metrics.jsonl"), line, "utf8");
}

function computeReceiptDigest(payload) {
  const clone = { ...payload };
  delete clone.receipt_sha256;
  const canonical = JSON.stringify(clone, Object.keys(clone).sort());
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function verifyReceiptIntegrity(receipt) {
  if (!receipt || typeof receipt !== "object" || typeof receipt.receipt_sha256 !== "string") return false;
  return computeReceiptDigest(receipt) === receipt.receipt_sha256;
}

function resolveLatestRunPath(root) {
  const runsDir = path.join(root, ".harness", "runs");
  if (!fs.existsSync(runsDir)) return null;
  const dirs = fs.readdirSync(runsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  if (dirs.length === 0) return null;
  return `.harness/runs/${dirs[dirs.length - 1]}/run.json`;
}

export function prepareDelegation({
  targetRoot,
  roleId,
  taskId = "ad-hoc",
  tier = "T1",
  phase = "delivery",
  surfaces = null,
  objective = "Execute assigned specialist responsibility",
  previousDecisionRef = null,
  operatorDelta = null,
} = {}) {
  const root = path.resolve(targetRoot);
  if (!roleId || roleId === "orchestrator" || roleId === "master") {
    throw new Error("Invalid delegation target: Orchestrator cannot delegate to itself.");
  }
  const catalog = loadRolesCatalog(root);
  const role = (catalog.roles || []).find((r) => r.roleId === roleId);
  if (!role) {
    throw new Error(`Unknown specialist role '${roleId}'.`);
  }

  const manifestPath = path.join(root, ".harness", "project-manifest.yaml");
  const manifestSummary = fs.existsSync(manifestPath)
    ? parseManifestSummary(fs.readFileSync(manifestPath, "utf8"))
    : parseManifestSummary("");

  const detected = detectTouchedSurfaces(root);
  const activeSurfaces = Array.isArray(surfaces) && surfaces.length > 0 ? surfaces : detected.surfaces;
  const selectedSkills = selectRoleSkills(role, { surfaces: activeSurfaces, phase });

  const leaseId = `lease-${Date.now()}-${roleId}-${crypto.randomBytes(3).toString("hex")}`;
  const preHeadSha = computeGitHeadSha(root);
  const preDiffHash = computeWorkspaceDiffHash(root);
  const preChangedFiles = listWorkingTreeChangedFiles(root);

  const existingRefs = (role.requiredContextRefs || []).filter((ref) => fs.existsSync(path.join(root, ref)));
  const latestRun = resolveLatestRunPath(root);

  const auditBundleRefs =
    role.contextMode === "fresh_adversarial"
      ? [
          "PRODUCT-BRIEF.md",
          "BACKLOG.md",
          ".harness/TECH-DEBT.md",
          ".harness/SECURITY-BASELINE.md",
          ...(latestRun ? [latestRun] : []),
        ].filter((ref) => fs.existsSync(path.join(root, ref)))
      : [];

  const contextRefs = [...new Set([...existingRefs, ...auditBundleRefs])];
  const isDelta = Boolean(previousDecisionRef && operatorDelta);

  const lease = {
    schema_version: 1,
    lease_id: leaseId,
    task_id: taskId,
    tier,
    phase,
    role_id: roleId,
    pillar: role.pillar,
    write_scope: role.writeScope,
    allowed_write_globs: role.allowedWriteGlobs || null,
    context_mode: role.contextMode || "continuity",
    isolate_author_reasoning: role.contextMode === "fresh_adversarial",
    decision_type: isDelta ? "delta_revalidated" : "option_selected",
    previous_decision_ref: previousDecisionRef,
    operator_delta: operatorDelta,
    active_surfaces: activeSurfaces,
    assigned_skills: selectedSkills.map((s) => ({ skill_id: s.skill_id, path: s.path })),
    context_refs: contextRefs,
    objective,
    pre_head_sha: preHeadSha,
    pre_diff_hash: preDiffHash,
    pre_changed_files: preChangedFiles,
    created_at: new Date().toISOString(),
    status: "active",
  };

  const leasesDir = path.join(root, ".harness-local", "leases");
  fs.mkdirSync(leasesDir, { recursive: true });
  fs.writeFileSync(path.join(leasesDir, `${leaseId}.json`), JSON.stringify(lease, null, 2) + "\n", "utf8");
  appendMetric(root, {
    event: "lease_prepared",
    lease_id: leaseId,
    task_id: taskId,
    tier,
    phase,
    role_id: roleId,
    skills_count: selectedSkills.length,
    surfaces: activeSurfaces,
  });

  const skillIdsCsv = selectedSkills.map((s) => s.skill_id).join(",");
  const skillBullets = selectedSkills.map((s) => `- \`${s.path}\` (\`${s.skill_id}\`)`).join("\n");
  const refBullets = contextRefs.length > 0 ? contextRefs.map((r) => `- \`${r}\``).join("\n") : "- *(inspect target files directly as needed)*";

  const prompt = [
    `# Specialist Delegation Brief — \`${roleId}\` (Lease: \`${leaseId}\`)`,
    ``,
    `- **Task / Scope:** \`${taskId}\` (Tier: \`${tier}\`, Phase: \`${phase}\`)`,
    `- **Objective:** ${objective}`,
    `- **Write Scope:** \`${role.writeScope}\`${role.writeScope === "read_only" ? " (STRICTLY READ-ONLY — modifying project files fails closed)" : ""}`,
    `- **Context Mode:** \`${lease.context_mode}\`${lease.isolate_author_reasoning ? " (FRESH ADVERSARIAL — evaluate artifacts and git diff independently without author bias)" : ""}`,
    `- **Languages:** Docs=\`${manifestSummary.docsLanguage}\`, Code=\`${manifestSummary.codeLanguage}\``,
    ...(isDelta ? [`- **Delta Re-validation:** Compare \`${previousDecisionRef}\` against Operator Delta: "${operatorDelta}"`] : []),
    ``,
    `## 1. Mandatory Curated Skills (Read FIRST before acting)`,
    skillBullets,
    ``,
    `## 2. Canonical Artifact & Audit Bundle Pointers (Read from disk; do not rely on summaries)`,
    refBullets,
    ...(lease.isolate_author_reasoning ? [`- Inspect live diff directly via \`git status --short\` and \`git diff HEAD\` (or branch diff).`] : []),
    ``,
    `## 3. Mission & Roundtable Duty`,
    `${role.mission}`,
    `- Challenge narrow/biased framing, cite exact \`file:line\` evidence, and return \`blocked\` if prerequisites, ACs, or TECH-DEBT auto-logging are violated.`,
    ``,
    `## 4. Mandatory Completion Receipt & Compact Return (< 400 tokens)`,
    `Before returning to the Orchestrator, record your cryptographic execution receipt:`,
    `\`\`\`bash`,
    `node .harness/upstream/scripts/harness-delegate.mjs complete --target . --lease ${leaseId} --verdict <approved|succeeded|changes_requested|blocked|needs_input> --skills-read ${skillIdsCsv} --blocking-findings <count>`,
    `\`\`\``,
    `Return ONLY a compact executive summary (< 400 tokens) citing \`lease_id: ${leaseId}\`, verdict, and exact \`file:line\` findings.`,
  ].join("\n");

  return { ok: true, lease, prompt };
}

export function completeDelegation({
  targetRoot,
  leaseId,
  verdict,
  skillsRead = [],
  blockingFindings = 0,
  summary = "",
} = {}) {
  const root = path.resolve(targetRoot);
  if (!VALID_VERDICTS.has(verdict)) {
    throw new Error(`Invalid verdict '${verdict}'. Expected one of: ${[...VALID_VERDICTS].join(", ")}`);
  }
  const leasePath = path.join(root, ".harness-local", "leases", `${leaseId}.json`);
  if (!fs.existsSync(leasePath)) {
    throw new Error(`Delegation lease not found: ${leaseId}`);
  }
  const lease = JSON.parse(fs.readFileSync(leasePath, "utf8"));
  if (lease.status !== "active") {
    throw new Error(`Delegation lease '${leaseId}' is already '${lease.status}'.`);
  }

  const normalizedRead = new Set(
    (Array.isArray(skillsRead) ? skillsRead : String(skillsRead).split(","))
      .map((s) => s.trim())
      .filter(Boolean)
  );
  const missingSkills = [];
  for (const assigned of lease.assigned_skills || []) {
    const full = path.join(root, assigned.path);
    if (!normalizedRead.has(assigned.skill_id) || !fs.existsSync(full) || fs.statSync(full).size < 100) {
      missingSkills.push(assigned.skill_id);
    }
  }
  if (missingSkills.length > 0) {
    throw new Error(`Mandatory assigned skills not confirmed read or missing on disk: ${missingSkills.join(", ")}`);
  }

  const postHeadSha = computeGitHeadSha(root);
  const postDiffHash = computeWorkspaceDiffHash(root);
  const postChangedFiles = listWorkingTreeChangedFiles(root);

  // Enforce physical read_only boundary!
  if (lease.write_scope === "read_only") {
    const headMoved = lease.pre_head_sha !== postHeadSha;
    const diffMoved = lease.pre_diff_hash !== postDiffHash;
    if (headMoved || diffMoved) {
      throw new Error(
        `READ_ONLY_SCOPE_VIOLATION: Role '${lease.role_id}' is strictly read_only, but workspace Git state changed during lease '${leaseId}'.`
      );
    }
  }

  // Enforce test-specialist boundary (cannot modify non-test production source files)
  const preSet = new Set(lease.pre_changed_files || []);
  const newlyTouched = postChangedFiles.filter((f) => !preSet.has(f));
  if (lease.role_id === "test-specialist") {
    const illegalProdEdits = newlyTouched.filter(
      (f) => CODE_EXT_RE.test(f) && !TEST_FILE_RE.test(f) && !f.startsWith(".harness/")
    );
    if (illegalProdEdits.length > 0) {
      throw new Error(
        `TEST_SPECIALIST_SCOPE_VIOLATION: test-specialist may only author tests/fixtures, but modified production file(s): ${illegalProdEdits.join(", ")}`
      );
    }
  }

  const completedAt = new Date().toISOString();
  const durationMs = Math.max(0, Date.parse(completedAt) - Date.parse(lease.created_at));

  const receiptBody = {
    schema_version: 1,
    lease_id: leaseId,
    task_id: lease.task_id,
    tier: lease.tier,
    phase: lease.phase,
    role_id: lease.role_id,
    write_scope: lease.write_scope,
    context_mode: lease.context_mode,
    decision_type: lease.decision_type,
    verdict,
    blocking_findings: Number(blockingFindings) || 0,
    skills_read: [...normalizedRead].sort(),
    newly_touched_files: newlyTouched,
    pre_head_sha: lease.pre_head_sha,
    post_head_sha: postHeadSha,
    audited_head_sha: postHeadSha,
    pre_diff_hash: lease.pre_diff_hash,
    post_diff_hash: postDiffHash,
    audited_diff_hash: postDiffHash,
    summary: String(summary || "").slice(0, 1000),
    created_at: lease.created_at,
    completed_at: completedAt,
    duration_ms: durationMs,
  };
  const receipt = {
    ...receiptBody,
    receipt_sha256: computeReceiptDigest(receiptBody),
  };

  const receiptsDir = path.join(root, ".harness-local", "receipts");
  fs.mkdirSync(receiptsDir, { recursive: true });
  fs.writeFileSync(path.join(receiptsDir, `${leaseId}.json`), JSON.stringify(receipt, null, 2) + "\n", "utf8");

  lease.status = "completed";
  lease.completed_at = completedAt;
  fs.writeFileSync(leasePath, JSON.stringify(lease, null, 2) + "\n", "utf8");

  appendMetric(root, {
    event: "receipt_recorded",
    lease_id: leaseId,
    task_id: lease.task_id,
    tier: lease.tier,
    role_id: lease.role_id,
    verdict,
    blocking_findings: receipt.blocking_findings,
    duration_ms: durationMs,
  });

  return { ok: true, receipt };
}

export function listDelegationState({ targetRoot, taskId = null } = {}) {
  const root = path.resolve(targetRoot);
  const leasesDir = path.join(root, ".harness-local", "leases");
  const receiptsDir = path.join(root, ".harness-local", "receipts");

  const readAll = (dir) => {
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))
      .filter((item) => !taskId || item.task_id === taskId);
  };

  const leases = readAll(leasesDir);
  const receipts = readAll(receiptsDir).filter((r) => verifyReceiptIntegrity(r));
  return { leases, receipts };
}

function getArg(args, flag, fallback = null) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] && !args[idx + 1].startsWith("--") ? args[idx + 1] : fallback;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("harness-delegate.mjs")) {
  const args = process.argv.slice(2);
  const sub = args[0];
  const targetRoot = getArg(args, "--target", process.cwd());
  const asJson = args.includes("--json");

  try {
    if (sub === "prepare") {
      const roleId = getArg(args, "--role");
      const taskId = getArg(args, "--task", getArg(args, "--story", "ad-hoc"));
      const tier = getArg(args, "--tier", "T1");
      const phase = getArg(args, "--phase", "delivery");
      const surfacesRaw = getArg(args, "--surfaces");
      const surfaces = surfacesRaw ? surfacesRaw.split(",").map((s) => s.trim()).filter(Boolean) : null;
      const objective = getArg(args, "--objective", `Execute ${roleId} responsibilities for ${taskId}`);
      const previousDecisionRef = getArg(args, "--previous-decision");
      const operatorDelta = getArg(args, "--operator-delta");
      const res = prepareDelegation({
        targetRoot,
        roleId,
        taskId,
        tier,
        phase,
        surfaces,
        objective,
        previousDecisionRef,
        operatorDelta,
      });
      if (asJson) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(res.prompt);
      }
      process.exit(0);
    }

    if (sub === "complete") {
      const leaseId = getArg(args, "--lease");
      const verdict = getArg(args, "--verdict");
      const skillsRaw = getArg(args, "--skills-read", "");
      const blockingFindings = Number(getArg(args, "--blocking-findings", "0"));
      const summary = getArg(args, "--summary", "");
      const res = completeDelegation({
        targetRoot,
        leaseId,
        verdict,
        skillsRead: skillsRaw.split(",").map((s) => s.trim()).filter(Boolean),
        blockingFindings,
        summary,
      });
      console.log(JSON.stringify({ ok: true, lease_id: res.receipt.lease_id, role_id: res.receipt.role_id, verdict: res.receipt.verdict, receipt_sha256: res.receipt.receipt_sha256 }, null, 2));
      process.exit(0);
    }

    if (sub === "status") {
      const taskId = getArg(args, "--task");
      console.log(JSON.stringify(listDelegationState({ targetRoot, taskId }), null, 2));
      process.exit(0);
    }

    console.error("Usage: node harness-delegate.mjs <prepare|complete|status> [options]");
    process.exit(1);
  } catch (err) {
    console.error(`[HARNESS-DELEGATE FAIL] ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
