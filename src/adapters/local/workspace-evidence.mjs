import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Reads a deliberately small YAML identity subset: top-level scalar fields only. */
export function parseIdentityYaml(text) {
  const manifest = {};
  for (const line of text.split(/\r?\n/)) {
    if (/^\s|^#|^$/.test(line)) continue;
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*?)\s*$/);
    if (!match) continue;
    const [, key, raw] = match;
    manifest[key] = raw.replace(/^['"]|['"]$/g, "");
  }
  return manifest;
}

export async function collectWorkspaceEvidence(rootDir, manifestPath = "harness-build.yaml") {
  const root = resolve(rootDir);
  const manifestFile = resolve(root, manifestPath);
  let manifest = null;
  let manifestUpdatedAt = null;
  try {
    const [text, metadata] = await Promise.all([readFile(manifestFile, "utf8"), stat(manifestFile)]);
    manifest = parseIdentityYaml(text);
    manifestUpdatedAt = metadata.mtime.toISOString();
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  let gitRoot = false;
  try {
    const { stdout } = await execFileAsync("git", ["-C", root, "rev-parse", "--show-toplevel"], { windowsHide: true });
    gitRoot = resolve(stdout.trim()) === root;
  } catch { gitRoot = false; }
  return { root, manifest, git: { root: gitRoot }, timestamps: { manifestUpdatedAt, observedAt: new Date().toISOString() } };
}
