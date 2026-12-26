#!/usr/bin/env node
/**
 * Self-Update Mechanism for Installed Target .harness/ (Doc 27 §4.2).
 * Supports online GitHub Releases check (--check) and deterministic local/USB/source apply (--apply --from <harness-source>).
 * Performs 3-way SHA-256 check against .harness/upstream-lock.json, backs up local edits in .harness-local/backups/,
 * replaces ONLY .harness/upstream/ (preserving all project-owned files), and updates upstream-lock.json + project-manifest.yaml.
 *
 * Usage:
 *   node harness-update.mjs --target <project-root> --check [--from <harness-source>]
 *   node harness-update.mjs --target <project-root> --apply --from <harness-source>
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { spawnSync } from "node:child_process";

const DEFAULT_UPSTREAM_REPO = "https://github.com/lucas-de-lima/portable-engineering-harness";

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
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
    const versionFile = path.join(path.resolve(fromSource), "VERSION");
    const remoteVersion = fs.existsSync(versionFile) ? fs.readFileSync(versionFile, "utf8").trim() : "unknown";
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
    const res = await fetch(`https://api.github.com/repos/${match[1]}/releases/latest`, {
      headers: { "User-Agent": "portable-engineering-harness-updater" },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return { status: "offline_skipped", localVersion, reason: `GitHub API returned HTTP ${res.status}` };
    const data = await res.json();
    const remoteVersion = String(data.tag_name || "").replace(/^v/i, "");
    return {
      status: remoteVersion && remoteVersion !== localVersion ? "update_available" : "up_to_date",
      localVersion,
      remoteVersion,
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

export function applyUpdateFromSource({ targetRoot, fromSource } = {}) {
  const root = path.resolve(targetRoot);
  const srcRoot = path.resolve(fromSource);
  const versionPath = path.join(srcRoot, "VERSION");
  if (!fs.existsSync(versionPath)) {
    throw new Error(`Invalid harness source (missing VERSION file): ${srcRoot}`);
  }
  const newVersion = fs.readFileSync(versionPath, "utf8").trim();
  const harnessDir = path.join(root, ".harness");
  const upstreamDir = path.join(harnessDir, "upstream");

  // 3-way drift check & backup
  const drift = detectLocalUpstreamDrift(root);
  let backupDir = null;
  if (fs.existsSync(upstreamDir) && drift.modified.length > 0) {
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    backupDir = path.join(root, ".harness-local", "backups", `upstream-${ts}`);
    copyDirRecursive(upstreamDir, backupDir);
  }

  // Replace ONLY .harness/upstream/
  if (fs.existsSync(upstreamDir)) {
    fs.rmSync(upstreamDir, { recursive: true, force: true });
  }
  fs.mkdirSync(upstreamDir, { recursive: true });

  // Copy immutable upstream payload
  const copyMap = [
    ["docs/bootstrap/CORE_PROTOCOL.md", "CORE_PROTOCOL.md"],
    ["docs/bootstrap/AI_FIRST_BOOTSTRAP.md", "blueprint/AI_FIRST_BOOTSTRAP.md"],
    ["docs/commands", "commands"],
    ["config/roles-catalog.v1.json", "roles/roles-catalog.json"],
    ["config/skills-registry.v1.json", "skills/skills-registry.v1.json"],
    ["schemas/v1", "schemas/v1"],
  ];

  for (const [srcRel, dstRel] of copyMap) {
    const s = path.join(srcRoot, srcRel);
    const d = path.join(upstreamDir, dstRel);
    if (!fs.existsSync(s)) continue;
    if (fs.statSync(s).isDirectory()) {
      copyDirRecursive(s, d);
    } else {
      fs.mkdirSync(path.dirname(d), { recursive: true });
      fs.copyFileSync(s, d);
    }
  }

  // Copy reusable deterministic scripts into .harness/upstream/scripts/
  const scriptNames = [
    "target-runner.mjs",
    "otlp-proto-exporter.mjs",
    "verify-git-gate.mjs",
    "verify-delivery-gate.mjs",
    "verify-workspace-trust.mjs",
    "harness-update.mjs",
    "harness-uninstall.mjs",
    "sync-ide-wrappers.mjs",
  ];
  const scriptsDst = path.join(upstreamDir, "scripts");
  fs.mkdirSync(scriptsDst, { recursive: true });
  for (const name of scriptNames) {
    const s = path.join(srcRoot, "src", "adapters", "local", name);
    if (fs.existsSync(s)) fs.copyFileSync(s, path.join(scriptsDst, name));
  }
  const phaseAScript = path.join(srcRoot, "scripts", "verify-phase-a.mjs");
  if (fs.existsSync(phaseAScript)) {
    fs.copyFileSync(phaseAScript, path.join(scriptsDst, "verify-phase-a.mjs"));
  }

  // Write upstream-lock.json
  const lock = buildUpstreamLock(upstreamDir, { version: newVersion });
  fs.writeFileSync(path.join(harnessDir, "upstream-lock.json"), JSON.stringify(lock, null, 2) + "\n", "utf8");

  // Update harness_version in project-manifest.yaml without touching other project fields
  const manifestPath = path.join(harnessDir, "project-manifest.yaml");
  if (fs.existsSync(manifestPath)) {
    let text = fs.readFileSync(manifestPath, "utf8");
    if (/^harness_version:/m.test(text)) {
      text = text.replace(/^harness_version:.*$/m, `harness_version: "${newVersion}"`);
    } else {
      text += `\nharness_version: "${newVersion}"\n`;
    }
    fs.writeFileSync(manifestPath, text, "utf8");
  }

  return {
    ok: true,
    version: newVersion,
    managedFileCount: Object.keys(lock.managed_files).length,
    driftDetected: drift.modified,
    backupDir,
  };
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

  const tarUrl = `https://github.com/${owner}/${repo}/archive/refs/tags/${tag}.tar.gz`;
  const tarRes = await fetch(tarUrl, { headers, redirect: "follow" });
  if (!tarRes.ok) {
    throw new Error(`Failed to download release archive ${tarUrl} (HTTP ${tarRes.status})`);
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-update-"));
  const tarPath = path.join(tmpRoot, `${tag}.tar.gz`);
  const extractDir = path.join(tmpRoot, "src");
  fs.mkdirSync(extractDir, { recursive: true });
  fs.writeFileSync(tarPath, Buffer.from(await tarRes.arrayBuffer()));

  const tar = spawnSync("tar", ["-xzf", tarPath, "-C", extractDir, "--strip-components=1"], {
    stdio: "pipe",
  });
  if (tar.status !== 0) {
    throw new Error(`Failed to extract ${tarPath}: ${tar.stderr?.toString() || tar.error?.message || "tar failed"}`);
  }

  return { tmpRoot, extractDir, tag };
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
      const res = applyUpdateFromSource({ targetRoot, fromSource: effectiveFrom });
      // Hard local gate: verify every skill in skills-registry.v1.json is physically installed & non-empty
      const registryPath = path.join(path.resolve(effectiveFrom), "config", "skills-registry.v1.json");
      const missingSkills = [];
      if (fs.existsSync(registryPath)) {
        const registry = JSON.parse(fs.readFileSync(registryPath, "utf8").replace(/^\uFEFF/, ""));
        const skillEntries = registry.curated_skills;
        if (!Array.isArray(skillEntries) || skillEntries.length === 0) {
          console.error("[HARNESS-UPDATE FAIL] skills-registry.v1.json has no 'curated_skills' entries!");
          process.exit(1);
        }
        for (const entry of skillEntries) {
          if (!entry.installed_path) continue;
          const full = path.join(path.resolve(targetRoot), entry.installed_path);
          if (!fs.existsSync(full) || fs.statSync(full).size < 100) {
            missingSkills.push(entry.installed_path);
          }
        }
      }
      if (missingSkills.length > 0) {
        console.log(JSON.stringify({ ...res, ok: false, missingSkills }, null, 2));
        console.error(`[HARNESS-UPDATE FAIL] ${missingSkills.length} skill(s) missing or empty in target!`);
        process.exit(1);
      }
      console.log(JSON.stringify({ ...res, source: tempDownload ? `github:${tempDownload.tag}` : fromSource }, null, 2));
      process.exit(0);
    } finally {
      if (tempDownload?.tmpRoot) {
        fs.rmSync(tempDownload.tmpRoot, { recursive: true, force: true });
      }
    }
  }

  const res = await checkForUpdate({ targetRoot, fromSource });
  console.log(JSON.stringify(res, null, 2));
}
