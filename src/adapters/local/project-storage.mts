import { createHash } from "node:crypto";
import { mkdir, rename, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, relative, resolve, sep } from "node:path";

export class ProjectStorageError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ProjectStorageError";
    this.code = code;
  }
}

function pathWithin(root, candidate) {
  const relation = relative(root, candidate);
  return relation === "" || (!relation.startsWith(`..${sep}`) && relation !== ".." && !relation.includes(`..${sep}`));
}

export function createProjectStorageManifest({ projectId, harnessVersion, workspaceKind = "managed_target" } = {}) {
  if (!projectId || typeof projectId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(projectId)) {
    throw new ProjectStorageError("project_id_invalid", "project_id_invalid");
  }
  if (!harnessVersion || typeof harnessVersion !== "string") {
    throw new ProjectStorageError("harness_version_required", "harness_version_required");
  }
  return Object.freeze({
    schema_version: 1,
    project_id: projectId,
    harness_version: harnessVersion,
    workspace_kind: workspaceKind,
    canonical: Object.freeze(["project-manifest.yaml", "MEMORY.md", "LOG.md", "build/runs/", "build/evidence/", "decisions/", "backlog/", "engineering/", "qa/", "governance/"]),
    local: Object.freeze([".harness-local/", "build/cache/", "build/backups/", "build/tmp/"]),
    external: Object.freeze(["episodic-memory/", "trace-backend/", "model-provider/"]),
    regenerable: Object.freeze(["build/cache/", "build/tmp/", "indexes/", "generated/"]),
    configured_external_services: Object.freeze([]),
  });
}

export function classifyProjectArtifact(rootDir, relativePath, manifest = createProjectStorageManifest({ projectId: "placeholder", harnessVersion: "0.0.0" })) {
  if (!relativePath || typeof relativePath !== "string") throw new ProjectStorageError("artifact_path_required", "artifact_path_required");
  const root = resolve(rootDir);
  const candidate = resolve(root, relativePath);
  if (!pathWithin(root, candidate)) throw new ProjectStorageError("artifact_outside_project_root", `artifact_outside_project_root:${relativePath}`);
  const normalized = relativePath.replaceAll("\\", "/");
  if (manifest.local.some((prefix) => normalized.startsWith(prefix))) return "local";
  if (manifest.regenerable.some((prefix) => normalized.startsWith(prefix))) return "regenerable";
  if (manifest.external.some((prefix) => normalized.startsWith(prefix))) return "external";
  if (manifest.canonical.some((prefix) => normalized === prefix.replace(/\/$/, "") || normalized.startsWith(prefix))) return "canonical";
  return "unclassified";
}

export async function createProjectStorageLayout(rootDir, manifest) {
  const root = resolve(rootDir);
  await mkdir(root, { recursive: true });
  for (const relativeDir of [...manifest.canonical, ...manifest.local]) {
    if (relativeDir.endsWith("/")) await mkdir(resolve(root, relativeDir), { recursive: true });
  }
  return Object.freeze({ root, manifest });
}

export async function atomicWriteText(rootDir, relativePath, content, { validate } = {}) {
  if (typeof content !== "string") throw new ProjectStorageError("artifact_content_invalid", "artifact_content_invalid");
  const root = resolve(rootDir);
  const destination = resolve(root, relativePath);
  if (!pathWithin(root, destination)) throw new ProjectStorageError("artifact_outside_project_root", `artifact_outside_project_root:${relativePath}`);
  if (validate) {
    const validation = validate(content);
    if (validation !== true) {
      throw new ProjectStorageError("artifact_validation_failed", typeof validation === "string" ? validation : "artifact_validation_failed");
    }
  }
  await mkdir(dirname(destination), { recursive: true });
  const temp = resolve(dirname(destination), `.${basename(destination)}.${process.pid}.${Date.now()}.tmp`);
  try {
    await writeFile(temp, content, { encoding: "utf8", flag: "wx" });
    const handle = await stat(temp);
    await rename(temp, destination);
    return Object.freeze({
      path: destination,
      bytes: Buffer.byteLength(content),
      sha256: createHash("sha256").update(content).digest("hex"),
      previous: handle.isFile(),
    });
  } catch (error) {
    await unlink(temp).catch(() => {});
    throw error;
  }
}

export async function readCanonicalArtifact(rootDir, relativePath) {
  const root = resolve(rootDir);
  const candidate = resolve(root, relativePath);
  if (!pathWithin(root, candidate)) throw new ProjectStorageError("artifact_outside_project_root", `artifact_outside_project_root:${relativePath}`);
  const bytes = await readFile(candidate);
  return Object.freeze({
    path: relativePath.replaceAll("\\", "/"),
    sha256: createHash("sha256").update(bytes).digest("hex"),
    content: bytes.toString("utf8"),
  });
}
