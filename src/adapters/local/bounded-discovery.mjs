import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";

const MAX_INSPECT_BYTES = 128 * 1024;
const KNOWN_MANIFESTS = new Set(["package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "pyproject.toml", "requirements.txt", "go.mod", "Cargo.toml", "pom.xml", "build.gradle", "build.gradle.kts", "README.md", "AGENTS.md", "CLAUDE.md"]);
const KNOWN_DIRECTORIES = new Set([".git", ".github", ".harness", ".agents", ".claude", "src", "test", "tests"]);
const observedFact = (key, value, evidence) => ({ key, value, status: "OBSERVED", confidence: "high", evidence });
const unknownFact = (key, reason) => ({ key, value: null, status: "UNKNOWN", confidence: "none", evidence: [], reason });

function safeRelativePath(rootDir, requestedPath) {
  if (typeof requestedPath !== "string" || requestedPath.length === 0 || isAbsolute(requestedPath)) throw new Error("discovery_path_invalid");
  const root = resolve(rootDir);
  const candidate = resolve(root, requestedPath);
  const pathFromRoot = relative(root, candidate);
  if (pathFromRoot === "" || pathFromRoot === ".." || pathFromRoot.startsWith(`..${sep}`) || isAbsolute(pathFromRoot)) throw new Error("discovery_path_outside_root");
  return { candidate, normalized: pathFromRoot.split(sep).join("/") };
}

/** Lists exactly one directory level. It makes no stack or architecture claim. */
export async function orientRepository(rootDir) {
  const entries = await readdir(resolve(rootDir), { withFileTypes: true });
  const candidates = entries.filter((entry) => KNOWN_MANIFESTS.has(entry.name) || KNOWN_DIRECTORIES.has(entry.name)).map((entry) => ({ path: entry.name, kind: entry.isDirectory() ? "directory" : "file" })).sort((left, right) => left.path.localeCompare(right.path));
  return {
    operation: "orient", scope: { root: ".", recursion: "none", writes: false, network: false },
    facts: [
      observedFact("orientation.candidates", candidates, [{ kind: "directory_listing", path: ".", note: "Single-level listing; candidate names are not conclusions." }]),
      unknownFact("project.stack", "No manifest was read during orientation."),
      unknownFact("architecture", "Directory names are not architecture evidence."),
    ],
    nextStep: "The agent chooses whether a candidate file warrants an explicit inspect request.",
  };
}

/** Inspects only supplied paths; it never walks source trees or writes files. */
export async function inspectExplicitPaths(rootDir, requestedPaths) {
  if (!Array.isArray(requestedPaths) || requestedPaths.length === 0) throw new Error("discovery_paths_required");
  const facts = [];
  for (const requestedPath of requestedPaths) {
    const { candidate, normalized } = safeRelativePath(rootDir, requestedPath);
    let info;
    try { info = await lstat(candidate); } catch (error) {
      if (error?.code === "ENOENT") { facts.push(unknownFact(`file:${normalized}`, "Requested path does not exist.")); continue; }
      throw error;
    }
    if (!info.isFile()) { facts.push(unknownFact(`file:${normalized}`, "Requested path is not a regular file.")); continue; }
    if (info.size > MAX_INSPECT_BYTES) { facts.push(unknownFact(`file:${normalized}`, `Requested file exceeds ${MAX_INSPECT_BYTES} byte helper limit.`)); continue; }
    const bytes = await readFile(candidate);
    const evidence = [{ kind: "explicit_file_read", path: normalized, sha256: createHash("sha256").update(bytes).digest("hex") }];
    facts.push(observedFact(`file:${normalized}`, { bytes: info.size, basename: basename(normalized) }, evidence));
    if (basename(normalized) === "package.json") {
      try {
        const manifest = JSON.parse(bytes.toString("utf8"));
        facts.push(observedFact("package.metadata", { name: typeof manifest.name === "string" ? manifest.name : null, packageManager: typeof manifest.packageManager === "string" ? manifest.packageManager : null, scripts: Object.keys(manifest.scripts ?? {}).sort() }, evidence));
      } catch { facts.push(unknownFact("package.metadata", "package.json could not be parsed as JSON.")); }
    }
  }
  return { operation: "inspect", scope: { paths: [...requestedPaths], recursion: "none", writes: false, network: false }, facts, nextStep: "The agent interprets these facts and chooses the next bounded action or asks the operator." };
}
