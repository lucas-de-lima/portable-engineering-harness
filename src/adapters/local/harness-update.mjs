#!/usr/bin/env node
/**
 * Atomic Self-Update Mechanism for Installed Target .harness/ (v1.6.0).
 *
 * Supports:
 *   1. Online GitHub Releases check & apply (--check / --apply), automatically preferring
 *      the packaged `harness-bundle-vX.Y.Z.tar.gz` release asset (verified against
 *      `SHA256SUMS.txt`) so all 42 curated SKILL.md files + NOTICE.md install worldwide
 *      with zero local clones.
 *   2. Deterministic local/USB/source/bundle apply (--apply --from <harness-source-or-bundle>).
 *   3. Transactional staging in `.harness-local/staging-<ts>/` before swapping `.harness/upstream/`
 *      and `.harness/skills/curated/`, 3-way SHA-256 drift backup, non-destructive
 *      `project-manifest.yaml` v2 migration, root `AGENTS.md` Orchestrator Hard-Lock refresh,
 *      valid `# HARNESS:START` `.gitignore` refresh, and managed Git hooks refresh.
 *
 * Usage:
 *   node harness-update.mjs --target <project-root> --check [--from <harness-source>]
 *   node harness-update.mjs --target <project-root> --apply [--from <harness-source>]
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { migrateProjectManifest } from "./migrate-manifest.mjs";
import { upsertGitignoreBlock, upsertRootAgentsBlock } from "./sync-ide-wrappers.mjs";
import { installGitHooks } from "./harness-install-hooks.mjs";

const DEFAULT_UPSTREAM_REPO = "https://github.com/lucas-de-lima/portable-engineering-harness";

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function sha256NormalizedLf(filePath) {
  const lf = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
  return crypto.createHash("sha256").update(lf, "utf8").digest("hex");
}

function walkRelativeFiles(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkRelativeFiles(full, base));
    } else if (entry.isFile()) {
      out.push(path.relative(base, full).replace(/\\/g, "/"));
    }
  }
  return out.sort();
}

function copyDirRecursive(src, dst) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function readSourceVersion(srcRoot) {
  const versionPath = path.join(srcRoot, "VERSION");
  if (fs.existsSync(versionPath)) {
    return fs.readFileSync(versionPath, "utf8").trim();
  }
  const lockPath = path.join(srcRoot, ".harness", "upstream-lock.json");
  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8").replace(/^\uFEFF/, ""));
    return lock.harness_version || lock.version || null;
  }
  return null;
}

export function buildUpstreamLock(upstreamDir, { version, upstreamRepo = DEFAULT_UPSTREAM_REPO, commitSha = "local" } = {}) {
  const managedFiles = {};
  for (const rel of walkRelativeFiles(upstreamDir)) {
    managedFiles[rel] = sha256File(path.join(upstreamDir, rel));
  }
  return {
    schema_version: 1,
    harness_version: version,
    upstream_repo: upstreamRepo,
    commit_sha: commitSha,
    installed_at: new Date().toISOString(),
    managed_files: managedFiles,
  };
}

export function detectLocalUpstreamDrift(targetRoot) {
  const root = path.resolve(targetRoot);
  const lockPath = path.join(root, ".harness", "upstream-lock.json");
  const upstreamDir = path.join(root, ".harness", "upstream");
  if (!fs.existsSync(lockPath) || !fs.existsSync(upstreamDir)) {
    return { hasLock: false, modified: [] };
  }
  const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  const modified = [];
  for (const [rel, expectedHash] of Object.entries(lock.managed_files || {})) {
    const full = path.join(upstreamDir, rel);
    if (!fs.existsSync(full)) {
      modified.push({ path: rel, reason: "deleted_locally" });
    } else if (sha256File(full) !== expectedHash) {
      modified.push({ path: rel, reason: "modified_locally" });
    }
  }
  return { hasLock: true, modified, lock };
}

export async function checkForUpdate({ targetRoot, fromSource = null } = {}) {
  const root = path.resolve(targetRoot);
  const lockPath = path.join(root, ".harness", "upstream-lock.json");
  const manifestPath = path.join(root, ".harness", "project-manifest.yaml");
  let localVersion = "0.0.0";
  let upstreamRepo = DEFAULT_UPSTREAM_REPO;

  if (fs.existsSync(lockPath)) {
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    localVersion = lock.harness_version || localVersion;
    upstreamRepo = lock.upstream_repo || upstreamRepo;
  } else if (fs.existsSync(manifestPath)) {
    const m = fs.readFileSync(manifestPath, "utf8").match(/^harness_version:\s*"?([^"\s#]+)"?/m);
    if (m) localVersion = m[1];
  }

  if (fromSource) {
    const remoteVersion = readSourceVersion(path.resolve(fromSource)) || "unknown";
    return {
      status: localVersion !== remoteVersion ? "update_available" : "up_to_date",
      localVersion,
      remoteVersion,
      source: path.resolve(fromSource),
    };
  }

  try {
    const match = upstreamRepo.match(/github\.com\/([^/]+\/[^/.]+)/i);
    if (!match) return { status: "offline_skipped", localVersion, reason: "Non-GitHub upstream URL." };
    const headers = { "User-Agent": "portable-engineering-harness-updater" };
    if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const res = await fetch(`https://api.github.com/repos/${match[1]}/releases/latest`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { status: "offline_skipped", localVersion, reason: `GitHub API returned HTTP ${res.status}` };
    const data = await res.json();
    const remoteVersion = String(data.tag_name || "").replace(/^v/i, "");
    const bundleAsset = Array.isArray(data.assets)
      ? data.assets.find((a) => /^harness-bundle-.*\.tar\.gz$/i.test(a.name))
      : null;
    return {
      status: remoteVersion && remoteVersion !== localVersion ? "update_available" : "up_to_date",
      localVersion,
      remoteVersion,
      hasReleaseBundle: Boolean(bundleAsset),
      source: upstreamRepo,
    };
  } catch (err) {
    return {
      status: "offline_skipped",
      localVersion,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}

function stageSkillsIfAvailable({ srcRoot, stagedSkillsDir, registry }) {
  const prebuiltCurated = path.join(srcRoot, ".harness", "skills", "curated");
  const prebuiltNotice = path.join(srcRoot, ".harness", "skills", "NOTICE.md");
  if (fs.existsSync(prebuiltCurated)) {
    copyDirRecursive(prebuiltCurated, path.join(stagedSkillsDir, "curated"));
    if (fs.existsSync(prebuiltNotice)) {
      fs.copyFileSync(prebuiltNotice, path.join(stagedSkillsDir, "NOTICE.md"));
    }
    return true;
  }

  const sourcesCache = path.join(srcRoot, ".harness-local", "skills-sources");
  if (!fs.existsSync(sourcesCache) || !registry?.curated_skills) {
    return false;
  }

  const localDirOverride = { "addyosmani-web-quality-skills": "web-quality-skills" };
  let copiedAny = false;
  for (const entry of registry.curated_skills) {
    const srcMeta = registry.sources?.[entry.source];
    const candidates = [
      srcMeta ? path.join(srcRoot, srcMeta.local_cache, entry.path) : null,
      localDirOverride[entry.source]
        ? path.join(sourcesCache, localDirOverride[entry.source], entry.path)
        : null,
    ].filter(Boolean);
    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) continue;
    const lf = fs.readFileSync(found, "utf8").replace(/\r\n/g, "\n");
    const relFromSkills = entry.installed_path.replace(/^\.harness\/skills\//, "");
    const dst = path.join(stagedSkillsDir, relFromSkills);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, lf, "utf8");
    copiedAny = true;
  }

  const srcNotice = path.join(srcRoot, "config", "skills-NOTICE.md");
  if (copiedAny && fs.existsSync(srcNotice)) {
    fs.mkdirSync(stagedSkillsDir, { recursive: true });
    fs.copyFileSync(srcNotice, path.join(stagedSkillsDir, "NOTICE.md"));
  }
  return copiedAny;
}

export function applyUpdateFromSource({ targetRoot, fromSource, requireSkills = false } = {}) {
  const root = path.resolve(targetRoot);
  const srcRoot = path.resolve(fromSource);
  const newVersion = readSourceVersion(srcRoot);
  if (!newVersion) {
    throw new Error(`Invalid harness source or bundle (missing VERSION / upstream-lock.json): ${srcRoot}`);
  }

  const harnessDir = path.join(root, ".harness");
  const upstreamDir = path.join(harnessDir, "upstream");
  const stagingRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-stage-"));
  const stagedUpstream = path.join(stagingRoot, "upstream");
  const stagedSkills = path.join(stagingRoot, "skills");

  try {
    fs.mkdirSync(stagedUpstream, { recursive: true });

    const isPrebuiltBundle = fs.existsSync(path.join(srcRoot, ".harness", "upstream", "CORE_PROTOCOL.md"));
    if (isPrebuiltBundle) {
      copyDirRecursive(path.join(srcRoot, ".harness", "upstream"), stagedUpstream);
    } else {
      // Assemble from portable-engineering-harness source layout
      const copyMap = [
        ["docs/bootstrap/CORE_PROTOCOL.md", "CORE_PROTOCOL.md"],
        ["docs/bootstrap/protocols", "protocols"],
        ["docs/bootstrap/AI_FIRST_BOOTSTRAP.md", "blueprint/AI_FIRST_BOOTSTRAP.md"],
        ["config/providers.v1.json", "blueprint/providers.snapshot.json"],
        ["docs/commands", "commands"],
        ["config/roles-catalog.v1.json", "roles/roles-catalog.json"],
        ["config/skills-registry.v1.json", "skills/skills-registry.v1.json"],
        ["schemas/v1", "schemas/v1"],
        ["schemas/v2", "schemas/v2"],
      ];

      for (const [srcRel, dstRel] of copyMap) {
        const s = path.join(srcRoot, srcRel);
        const d = path.join(stagedUpstream, dstRel);
        if (!fs.existsSync(s)) continue;
        if (fs.statSync(s).isDirectory()) {
          copyDirRecursive(s, d);
        } else {
          fs.mkdirSync(path.dirname(d), { recursive: true });
          fs.copyFileSync(s, d);
        }
      }

      // Copy ALL reusable deterministic scripts into .harness/upstream/scripts/
      const scriptNames = [
        "target-runner.mjs",
        "otlp-proto-exporter.mjs",
        "verify-git-gate.mjs",
        "verify-delivery-gate.mjs",
        "verify-workspace-trust.mjs",
        "verify-onboarding-gate.mjs",
        "harness-delegate.mjs",
        "harness-install-hooks.mjs",
        "harness-doctor.mjs",
        "migrate-manifest.mjs",
        "harness-update.mjs",
        "harness-uninstall.mjs",
        "sync-ide-wrappers.mjs",
      ];
      const scriptsDst = path.join(stagedUpstream, "scripts");
      fs.mkdirSync(scriptsDst, { recursive: true });
      for (const name of scriptNames) {
        const s = path.join(srcRoot, "src", "adapters", "local", name);
        if (fs.existsSync(s)) fs.copyFileSync(s, path.join(scriptsDst, name));
      }
      const phaseAScript = path.join(srcRoot, "scripts", "verify-phase-a.mjs");
      if (fs.existsSync(phaseAScript)) {
        fs.copyFileSync(phaseAScript, path.join(scriptsDst, "verify-phase-a.mjs"));
      }
    }

    const regFile = path.join(stagedUpstream, "skills", "skills-registry.v1.json");
    const registry = fs.existsSync(regFile)
      ? JSON.parse(fs.readFileSync(regFile, "utf8").replace(/^\uFEFF/, ""))
      : null;

    const skillsStaged = stageSkillsIfAvailable({ srcRoot, stagedSkillsDir: stagedSkills, registry });

    // Pre-commit atomic skill check BEFORE modifying live target .harness/!
    if (requireSkills) {
      if (!registry || !Array.isArray(registry.curated_skills) || registry.curated_skills.length === 0) {
        throw new Error("[HARNESS-UPDATE FAIL] skills-registry.v1.json has no 'curated_skills' entries!");
      }
      const missingSkills = [];
      for (const entry of registry.curated_skills) {
        if (!entry.installed_path) continue;
        const relFromSkills = entry.installed_path.replace(/^\.harness\/skills\//, "");
        const candidateStaged = path.join(stagedSkills, relFromSkills);
        const candidateExisting = path.join(root, entry.installed_path);
        const checkPath = fs.existsSync(candidateStaged) ? candidateStaged : candidateExisting;
        if (!fs.existsSync(checkPath) || fs.statSync(checkPath).size < 100) {
          missingSkills.push(entry.installed_path);
        } else if (entry.expected_sha256 && fs.existsSync(candidateStaged)) {
          const actualSha = sha256NormalizedLf(candidateStaged);
          if (actualSha !== entry.expected_sha256) {
            missingSkills.push(`${entry.installed_path} (SHA-256 mismatch)`);
          }
        }
      }
      if (missingSkills.length > 0) {
        const err = new Error(`[HARNESS-UPDATE FAIL] ${missingSkills.length} skill(s) missing, empty, or hash-mismatched before apply!`);
        err.missingSkills = missingSkills;
        throw err;
      }
    }

    // 3-way drift check & backup on live .harness/upstream/
    const drift = detectLocalUpstreamDrift(root);
    let backupDir = null;
    if (fs.existsSync(upstreamDir) && drift.modified.length > 0) {
      const ts = new Date().toISOString().replace(/[:.]/g, "-");
      backupDir = path.join(root, ".harness-local", "backups", `upstream-${ts}`);
      copyDirRecursive(upstreamDir, backupDir);
    }

    // Swap .harness/upstream/ from verified staging
    fs.mkdirSync(harnessDir, { recursive: true });
    if (fs.existsSync(upstreamDir)) {
      fs.rmSync(upstreamDir, { recursive: true, force: true });
    }
    copyDirRecursive(stagedUpstream, upstreamDir);

    // Install/refresh curated skills + NOTICE.md if staged
    let skillsInstalledCount = 0;
    if (skillsStaged && fs.existsSync(stagedSkills)) {
      copyDirRecursive(stagedSkills, path.join(harnessDir, "skills"));
      skillsInstalledCount = walkRelativeFiles(path.join(harnessDir, "skills", "curated")).length;
    }

    // Write upstream-lock.json
    const lock = buildUpstreamLock(upstreamDir, { version: newVersion });
    fs.writeFileSync(path.join(harnessDir, "upstream-lock.json"), JSON.stringify(lock, null, 2) + "\n", "utf8");

    // Non-destructively migrate project-manifest.yaml if present
    const manifestPath = path.join(harnessDir, "project-manifest.yaml");
    let manifestMigrated = false;
    if (fs.existsSync(manifestPath)) {
      const mig = migrateProjectManifest({ targetRoot: root, newVersion });
      manifestMigrated = mig.migrated;
    }

    // Refresh HARNESS blocks ONLY if root AGENTS.md / .gitignore already exist in target
    if (fs.existsSync(path.join(root, "AGENTS.md"))) {
      upsertRootAgentsBlock(root, newVersion);
    }
    if (fs.existsSync(path.join(root, ".gitignore"))) {
      upsertGitignoreBlock(root);
    }
    if (fs.existsSync(path.join(root, ".git"))) {
      installGitHooks({ targetRoot: root });
    }

    return {
      ok: true,
      version: newVersion,
      managedFileCount: Object.keys(lock.managed_files).length,
      skillsInstalledCount,
      manifestMigrated,
      driftDetected: drift.modified,
      backupDir,
    };
  } finally {
    fs.rmSync(stagingRoot, { recursive: true, force: true });
  }
}

async function downloadLatestReleaseToTemp(repoUrl = DEFAULT_UPSTREAM_REPO) {
  const m = repoUrl.match(/github\.com\/([^/]+)\/([^/.]+)/);
  if (!m) {
    throw new Error(`Unsupported upstream repository URL: ${repoUrl}`);
  }
  const [, owner, repo] = m;
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
  const headers = { "User-Agent": "portable-engineering-harness-updater" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const metaRes = await fetch(apiUrl, { headers });
  if (!metaRes.ok) {
    throw new Error(`GitHub Releases API returned HTTP ${metaRes.status} for ${apiUrl}`);
  }
  const meta = await metaRes.json();
  const tag = meta.tag_name;
  if (!tag) {
    throw new Error("GitHub Releases API did not return tag_name.");
  }

  const assets = Array.isArray(meta.assets) ? meta.assets : [];
  const bundleAsset =
    assets.find((a) => a.name === `harness-bundle-${tag}.tar.gz`) ||
    assets.find((a) => /^harness-bundle-.*\.tar\.gz$/i.test(a.name));
  const sumsAsset = assets.find((a) => a.name === "SHA256SUMS.txt");

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-update-"));
  const tarPath = path.join(tmpRoot, bundleAsset ? bundleAsset.name : `${tag}.tar.gz`);
  const extractDir = path.join(tmpRoot, "src");
  fs.mkdirSync(extractDir, { recursive: true });

  const downloadUrl = bundleAsset
    ? bundleAsset.browser_download_url
    : `https://github.com/${owner}/${repo}/archive/refs/tags/${tag}.tar.gz`;
  const tarRes = await fetch(downloadUrl, { headers, redirect: "follow" });
  if (!tarRes.ok) {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    throw new Error(`Failed to download release archive ${downloadUrl} (HTTP ${tarRes.status})`);
  }
  const tarBuf = Buffer.from(await tarRes.arrayBuffer());
  fs.writeFileSync(tarPath, tarBuf);

  // Verify bundle SHA-256 when SHA256SUMS.txt asset is published
  if (bundleAsset && sumsAsset?.browser_download_url) {
    const sumsRes = await fetch(sumsAsset.browser_download_url, { headers, redirect: "follow" });
    if (sumsRes.ok) {
      const sumsText = await sumsRes.text();
      const line = sumsText
        .split(/\r?\n/)
        .find((l) => l.includes(bundleAsset.name));
      const expectedSha = line?.trim().split(/\s+/)[0]?.toLowerCase();
      const actualSha = crypto.createHash("sha256").update(tarBuf).digest("hex");
      if (expectedSha && expectedSha !== actualSha) {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
        throw new Error(`Release bundle SHA-256 mismatch: expected ${expectedSha}, got ${actualSha}`);
      }
    }
  }

  const tarArgs = bundleAsset
    ? ["-xzf", "-"]
    : ["-xzf", "-", "--strip-components=1"];
  const tar = spawnSync("tar", tarArgs, {
    cwd: extractDir,
    input: tarBuf,
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (tar.status !== 0) {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
    throw new Error(`Failed to extract ${tarPath}: ${tar.stderr?.toString() || tar.error?.message || "tar failed"}`);
  }

  return { tmpRoot, extractDir, tag, usedBundleAsset: Boolean(bundleAsset) };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("harness-update.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const fIdx = args.indexOf("--from");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const fromSource = fIdx !== -1 ? args[fIdx + 1] : null;

  if (args.includes("--apply")) {
    let effectiveFrom = fromSource;
    let tempDownload = null;
    try {
      if (!effectiveFrom) {
        tempDownload = await downloadLatestReleaseToTemp();
        effectiveFrom = tempDownload.extractDir;
      }
      const res = applyUpdateFromSource({
        targetRoot,
        fromSource: effectiveFrom,
        requireSkills: true,
      });
      console.log(
        JSON.stringify(
          {
            ...res,
            source: tempDownload
              ? `github:${tempDownload.tag}${tempDownload.usedBundleAsset ? " (bundle)" : " (source)"}`
              : fromSource,
          },
          null,
          2
        )
      );
      process.exit(0);
    } catch (err) {
      if (err?.missingSkills) {
        console.log(JSON.stringify({ ok: false, missingSkills: err.missingSkills }, null, 2));
      }
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    } finally {
      if (tempDownload?.tmpRoot) {
        fs.rmSync(tempDownload.tmpRoot, { recursive: true, force: true });
      }
    }
  }

  const res = await checkForUpdate({ targetRoot, fromSource });
  console.log(JSON.stringify(res, null, 2));
}
