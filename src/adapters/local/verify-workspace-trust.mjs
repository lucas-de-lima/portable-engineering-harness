#!/usr/bin/env node
/**
 * Workspace Trust Gate (Doc 27 §5.3).
 * Prevents untrusted / newly cloned repos from silently loading local .harness/ overrides or scripts.
 *
 * Usage:
 *   node verify-workspace-trust.mjs --target <project-root> [--trust] [--store <custom-json>]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function defaultStorePath() {
  return path.join(os.homedir(), ".harness", "trusted-workspaces.json");
}

function normalizeRoot(dir) {
  const resolved = path.resolve(dir);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

export function checkWorkspaceTrust({ targetRoot, storePath = defaultStorePath() } = {}) {
  const normalized = normalizeRoot(targetRoot);
  if (!fs.existsSync(storePath)) {
    return { trusted: false, target: normalized, storePath };
  }
  const data = JSON.parse(fs.readFileSync(storePath, "utf8"));
  const list = Array.isArray(data.trusted_roots) ? data.trusted_roots : [];
  return { trusted: list.includes(normalized), target: normalized, storePath };
}

export function trustWorkspace({ targetRoot, storePath = defaultStorePath() } = {}) {
  const normalized = normalizeRoot(targetRoot);
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  let data = { schema_version: 1, trusted_roots: [] };
  if (fs.existsSync(storePath)) {
    data = JSON.parse(fs.readFileSync(storePath, "utf8"));
    if (!Array.isArray(data.trusted_roots)) data.trusted_roots = [];
  }
  if (!data.trusted_roots.includes(normalized)) {
    data.trusted_roots.push(normalized);
  }
  data.updated_at = new Date().toISOString();
  fs.writeFileSync(storePath, JSON.stringify(data, null, 2) + "\n", "utf8");
  return { trusted: true, target: normalized, storePath };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("verify-workspace-trust.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const sIdx = args.indexOf("--store");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const storePath = sIdx !== -1 ? args[sIdx + 1] : defaultStorePath();
  if (args.includes("--trust")) {
    const res = trustWorkspace({ targetRoot, storePath });
    console.log(`[TRUST GRANTED] ${res.target}`);
    process.exit(0);
  }
  const res = checkWorkspaceTrust({ targetRoot, storePath });
  if (!res.trusted) {
    console.error(`[TRUST REQUIRED] Workspace '${res.target}' is not in ${res.storePath}. Ask operator confirmation before loading local .harness/ overrides or scripts.`);
    process.exit(1);
  }
  console.log(`[TRUSTED] ${res.target}`);
}
