#!/usr/bin/env node
/**
 * Standalone Deterministic Release Bundle Builder & Supply-Chain Verifier (v1.6.0).
 *
 * Works both locally and on clean GitHub Actions `ubuntu-latest` runners:
 *   1. Fetches all 6 upstream skill repositories at their exact `pinned_commit` SHA
 *      (never floating HEAD!) into `.harness-local/skills-sources/<source>`.
 *   2. Scans every curated `SKILL.md` for prompt-injection / exfiltration patterns.
 *   3. Verifies normalized-LF SHA-256 of all 42 `SKILL.md` files against
 *      `expected_sha256` in `config/skills-registry.v1.json` + bidirectional role parity.
 *   4. Assembles a complete ready-to-install `.harness/` bundle in `--out <dir>`
 *      (including `.harness/upstream/`, `.harness/skills/curated/`, `.harness/skills/NOTICE.md`,
 *      Pinned Orchestrator Hard-Lock `AGENTS.md`, valid `# HARNESS:START` `.gitignore`,
 *      and `VERSION`).
 *   5. Verifies the built output via `scripts/verify-phase-a.mjs`.
 *   6. Optionally packages `--archive <path/to/harness-bundle-vX.Y.Z.tar.gz>` and
 *      writes `SHA256SUMS.txt` alongside it for GitHub Releases!
 *
 * Usage:
 *   node scripts/build-release-bundle.mjs --out <dir> [--archive <file.tar.gz>]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { applyUpdateFromSource } from "../src/adapters/local/harness-update.mjs";
import { upsertGitignoreBlock, upsertRootAgentsBlock } from "../src/adapters/local/sync-ide-wrappers.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const HARNESS_ROOT = path.resolve(__dirname, "..");

const DANGEROUS_SKILL_PATTERNS = [
  { label: "prompt-override-injection", re: /\bignore\s+(?:all\s+)?(?:previous|prior|system)\s+instructions\b/i },
  { label: "system-prompt-exfiltration", re: /\b(?:print|output|exfiltrate|leak)\s+(?:your\s+)?system\s+prompt\b/i },
  { label: "curl-pipe-shell", re: /\b(?:curl|wget)\s+[^\n|]+\|\s*(?:sudo\s+)?(?:ba)?sh\b/i },
  { label: "powershell-iex-download", re: /\b(?:Invoke-Expression|iex)\s*\(\s*(?:Invoke-WebRequest|iwr|irm|\(New-Object\s+Net\.WebClient\))/i },
];

export function scanSkillSafety(content, skillId) {
  const findings = [];
  for (const rule of DANGEROUS_SKILL_PATTERNS) {
    if (rule.re.test(content)) {
      findings.push(`${skillId}: matched dangerous pattern '${rule.label}'`);
    }
  }
  return findings;
}

function fail(step, msg) {
  console.error(`\n[BUNDLE-BUILD FAIL] ${step}: ${msg}`);
  process.exit(1);
}

function ensurePinnedSourceRepo(harnessRoot, sourceKey, meta) {
  const localDirOverride = { "addyosmani-web-quality-skills": "web-quality-skills" };
  const primaryDir = path.join(harnessRoot, meta.local_cache);
  const legacyDir = localDirOverride[sourceKey]
    ? path.join(harnessRoot, ".harness-local", "skills-sources", localDirOverride[sourceKey])
    : null;

  let repoDir = fs.existsSync(primaryDir)
    ? primaryDir
    : legacyDir && fs.existsSync(legacyDir)
      ? legacyDir
      : primaryDir;

  if (!meta.pinned_commit || !/^[0-9a-f]{40}$/i.test(meta.pinned_commit)) {
    fail("Supply-Chain", `Source '${sourceKey}' is missing a 40-char pinned_commit in skills-registry.v1.json`);
  }

  if (fs.existsSync(path.join(repoDir, ".git"))) {
    const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoDir, encoding: "utf8" });
    if (head.status === 0 && head.stdout.trim().toLowerCase() === meta.pinned_commit.toLowerCase()) {
      return repoDir;
    }
    console.log(`  [PINNED-FETCH] Aligning ${sourceKey} to pinned commit ${meta.pinned_commit.slice(0, 12)}...`);
    const fRes = spawnSync("git", ["fetch", "--depth", "1", "origin", meta.pinned_commit], { cwd: repoDir, stdio: "inherit" });
    if (fRes.status !== 0) fail("Pinned Fetch", `git fetch failed for ${sourceKey} (${meta.pinned_commit})`);
    const cRes = spawnSync("git", ["checkout", "--detach", "FETCH_HEAD"], { cwd: repoDir, stdio: "inherit" });
    if (cRes.status !== 0) fail("Pinned Checkout", `git checkout failed for ${sourceKey}`);
    return repoDir;
  }

  console.log(`  [PINNED-CLONE] Fetching ${sourceKey} @ ${meta.pinned_commit.slice(0, 12)} from ${meta.repository}...`);
  fs.rmSync(repoDir, { recursive: true, force: true });
  fs.mkdirSync(repoDir, { recursive: true });
  if (spawnSync("git", ["init", "-q"], { cwd: repoDir, stdio: "inherit" }).status !== 0) {
    fail("Git Init", `Failed git init in ${repoDir}`);
  }
  if (spawnSync("git", ["remote", "add", "origin", meta.repository], { cwd: repoDir, stdio: "inherit" }).status !== 0) {
    fail("Git Remote", `Failed adding remote ${meta.repository}`);
  }
  if (spawnSync("git", ["fetch", "--depth", "1", "origin", meta.pinned_commit], { cwd: repoDir, stdio: "inherit" }).status !== 0) {
    fail("Pinned Fetch", `Failed fetching pinned commit ${meta.pinned_commit} from ${meta.repository}`);
  }
  if (spawnSync("git", ["checkout", "-q", "--detach", "FETCH_HEAD"], { cwd: repoDir, stdio: "inherit" }).status !== 0) {
    fail("Pinned Checkout", `Failed checking out ${meta.pinned_commit}`);
  }
  return repoDir;
}

export function buildReleaseBundle({ harnessRoot = HARNESS_ROOT, outRoot, archivePath = null } = {}) {
  const OUT_ROOT = path.resolve(outRoot);
  const registryPath = path.join(harnessRoot, "config", "skills-registry.v1.json");
  const rolesPath = path.join(harnessRoot, "config", "roles-catalog.v1.json");
  const registry = JSON.parse(fs.readFileSync(registryPath, "utf8").replace(/^\uFEFF/, ""));
  const rolesCatalog = JSON.parse(fs.readFileSync(rolesPath, "utf8").replace(/^\uFEFF/, ""));
  const roleList = rolesCatalog.roles || [];

  // 1. Ensure all 6 upstream sources exist at exact pinned commits
  console.log("[BUNDLE 1/4] Verifying pinned upstream skill repositories...");
  const sourceDirs = new Map();
  for (const [sourceKey, meta] of Object.entries(registry.sources || {})) {
    sourceDirs.set(sourceKey, ensurePinnedSourceRepo(harnessRoot, sourceKey, meta));
  }

  // 2. Verify every curated skill file, static safety, SHA-256, and bidirectional role parity
  console.log("[BUNDLE 2/4] Auditing 42 curated SKILL.md hashes, static safety, and role parity...");
  const errors = [];
  const hashMap = new Map();
  const verifiedSkillPayloads = [];

  for (const entry of registry.curated_skills || []) {
    const repoDir = sourceDirs.get(entry.source);
    if (!repoDir) {
      errors.push(`Undeclared source '${entry.source}' on skill '${entry.skill_id}'`);
      continue;
    }
    const srcFile = path.join(repoDir, entry.path);
    if (!fs.existsSync(srcFile)) {
      errors.push(`Missing upstream skill file for '${entry.skill_id}': ${srcFile}`);
      continue;
    }
    const lf = fs.readFileSync(srcFile, "utf8").replace(/\r\n/g, "\n");
    if (Buffer.byteLength(lf, "utf8") < 100) {
      errors.push(`Skill '${entry.skill_id}' is too small (< 100 bytes)`);
      continue;
    }
    const safetyIssues = scanSkillSafety(lf, entry.skill_id);
    errors.push(...safetyIssues);

    const sha = crypto.createHash("sha256").update(lf, "utf8").digest("hex");
    if (entry.expected_sha256 && sha !== entry.expected_sha256) {
      errors.push(`SHA-256 mismatch on '${entry.skill_id}': expected ${entry.expected_sha256}, got ${sha}`);
    }
    if (hashMap.has(sha)) {
      errors.push(`Duplicate SKILL.md SHA-256 between '${hashMap.get(sha)}' and '${entry.skill_id}'`);
    } else {
      hashMap.set(sha, entry.skill_id);
    }

    for (const rid of entry.role_ids || []) {
      const role = roleList.find((r) => r.roleId === rid);
      if (!role) {
        errors.push(`Unknown role_id '${rid}' referenced by skill '${entry.skill_id}'`);
        continue;
      }
      if (!(role.curated_skills || []).some((cs) => cs.skill_id === entry.skill_id)) {
        errors.push(`Skill '${entry.skill_id}' missing from roles-catalog.v1.json on '${rid}'`);
      }
    }
    verifiedSkillPayloads.push({ entry, lf, sha });
  }

  // Reverse parity check: every skill on every role in roles-catalog.v1.json lists that role in skills-registry.v1.json
  for (const role of roleList) {
    for (const cs of role.curated_skills || []) {
      const regSkill = (registry.curated_skills || []).find((s) => s.skill_id === cs.skill_id);
      if (!regSkill) {
        errors.push(`Role '${role.roleId}' references unlisted skill '${cs.skill_id}'`);
      } else if (!(regSkill.role_ids || []).includes(role.roleId)) {
        errors.push(`Bidirectional drift: '${role.roleId}' uses '${cs.skill_id}', but skills-registry.v1.json role_ids omits '${role.roleId}'`);
      }
    }
  }

  if (errors.length > 0) {
    fail("Supply-Chain & Parity Audit", `\n  - ${errors.join("\n  - ")}`);
  }

  // 3. Assemble clean output directory
  console.log(`[BUNDLE 3/4] Assembling complete .harness/ bundle in ${OUT_ROOT}...`);
  fs.rmSync(OUT_ROOT, { recursive: true, force: true });
  fs.mkdirSync(OUT_ROOT, { recursive: true });

  // Write verified LF skills & attribution notice directly so bundle is 100% self-contained
  for (const { entry, lf } of verifiedSkillPayloads) {
    const dst = path.join(OUT_ROOT, entry.installed_path);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, lf, "utf8");
  }
  fs.copyFileSync(
    path.join(harnessRoot, "config", "skills-NOTICE.md"),
    path.join(OUT_ROOT, ".harness", "skills", "NOTICE.md")
  );

  const applied = applyUpdateFromSource({ targetRoot: OUT_ROOT, fromSource: harnessRoot, requireSkills: true });

  // Write Phase-A scaffold files + VERSION marker
  upsertRootAgentsBlock(OUT_ROOT, applied.version);
  upsertGitignoreBlock(OUT_ROOT);
  fs.writeFileSync(path.join(OUT_ROOT, "VERSION"), `${applied.version}\n`, "utf8");
  fs.writeFileSync(
    path.join(OUT_ROOT, ".harness", "AGENTS.md"),
    "# Harness Thin Index\n\nRead `.harness/upstream/CORE_PROTOCOL.md` and `.harness/PROJECT_OVERRIDES.md`.\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(OUT_ROOT, ".harness", "project-manifest.yaml"),
    [
      `schema_version: 2`,
      `harness_version: "${applied.version}"`,
      `onboarding_status: pending`,
      `work_mode: onboarding`,
      `versioning:`,
      `  mode: feature_pr`,
      `execution_governance:`,
      `  require_subagent_receipts: true`,
      `  strict_tdd: true`,
      `experimental_features:`,
      `  visual_parity_loop: false`,
      ``,
    ].join("\n"),
    "utf8"
  );
  fs.writeFileSync(
    path.join(OUT_ROOT, ".harness", "MEMORY.md"),
    "# Project Memory\n\nOnboarding pending.\n",
    "utf8"
  );

  // 4. Verify Phase-A integrity on the built output
  console.log("[BUNDLE 4/4] Running verify-phase-a.mjs on assembled bundle...");
  const phaseARes = spawnSync(
    process.execPath,
    [path.join(harnessRoot, "scripts", "verify-phase-a.mjs"), "--target", OUT_ROOT],
    { stdio: "inherit" }
  );
  if (phaseARes.status !== 0) {
    fail("Phase-A Verification", "verify-phase-a.mjs failed on built bundle");
  }

  const report = {
    ok: true,
    built_at: new Date().toISOString(),
    version: applied.version,
    managed_files: applied.managedFileCount,
    skills_installed: verifiedSkillPayloads.length,
    unique_skill_hashes: hashMap.size,
    roles_count: roleList.length,
    output_dir: OUT_ROOT,
    archive_path: null,
    archive_sha256: null,
  };

  if (archivePath) {
    const resolvedArchive = path.resolve(archivePath);
    fs.mkdirSync(path.dirname(resolvedArchive), { recursive: true });
    fs.writeFileSync(path.join(OUT_ROOT, "build-report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
    const tarRes = spawnSync("tar", ["-czf", "-", "."], {
      cwd: OUT_ROOT,
      maxBuffer: 64 * 1024 * 1024,
    });
    if (tarRes.status !== 0 || !tarRes.stdout || tarRes.stdout.length === 0) {
      fail("Tar Archive", `Failed creating archive ${resolvedArchive}: ${tarRes.stderr?.toString() || "tar failed"}`);
    }
    fs.writeFileSync(resolvedArchive, tarRes.stdout);
    const archiveSha = crypto.createHash("sha256").update(fs.readFileSync(resolvedArchive)).digest("hex");
    const sumsPath = path.join(path.dirname(resolvedArchive), "SHA256SUMS.txt");
    fs.writeFileSync(sumsPath, `${archiveSha}  ${path.basename(resolvedArchive)}\n`, "utf8");
    report.archive_path = resolvedArchive;
    report.archive_sha256 = archiveSha;
  }

  fs.writeFileSync(path.join(OUT_ROOT, "build-report.json"), JSON.stringify(report, null, 2) + "\n", "utf8");
  return report;
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("build-release-bundle.mjs")) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf("--out");
  const archIdx = args.indexOf("--archive");
  if (outIdx === -1 || !args[outIdx + 1]) {
    console.error("Usage: node scripts/build-release-bundle.mjs --out <dir> [--archive <file.tar.gz>]");
    process.exit(1);
  }
  const report = buildReleaseBundle({
    outRoot: args[outIdx + 1],
    archivePath: archIdx !== -1 ? args[archIdx + 1] : null,
  });
  console.log(`\n[BUNDLE PASS] Ready-to-use Harness v${report.version} assembled.`);
  console.log(JSON.stringify(report, null, 2));
}
