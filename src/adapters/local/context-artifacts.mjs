import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";

export class ContextArtifactError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function pathWithin(root, candidate) {
  const relation = relative(root, candidate);
  return relation === "" || (!relation.startsWith(`..${sep}`) && relation !== ".." && !relation.includes(`..${sep}`));
}

/** Read one UTF-8 artifact, enforcing a declared root and retaining provenance. */
export async function readContextArtifact(rootDir, relativePath, { maxBytes = 256 * 1024 } = {}) {
  if (!relativePath || typeof relativePath !== "string") {
    throw new ContextArtifactError("instruction_artifact_path_invalid", "An explicit relative artifact path is required.");
  }
  const root = resolve(rootDir);
  const file = resolve(root, relativePath);
  if (!pathWithin(root, file)) {
    throw new ContextArtifactError("instruction_artifact_outside_root", `Artifact is outside its approved root: ${relativePath}`);
  }
  let metadata;
  try {
    metadata = await stat(file);
  } catch (error) {
    if (error?.code === "ENOENT") throw new ContextArtifactError("instruction_artifact_missing", `Required artifact is missing: ${relativePath}`);
    throw error;
  }
  if (!metadata.isFile()) throw new ContextArtifactError("instruction_artifact_not_file", `Artifact is not a file: ${relativePath}`);
  if (metadata.size > maxBytes) throw new ContextArtifactError("instruction_artifact_too_large", `Artifact exceeds ${maxBytes} bytes: ${relativePath}`);
  const bytes = await readFile(file);
  return {
    path: relativePath.replaceAll("\\", "/"),
    bytes: metadata.size,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    modifiedAt: metadata.mtime.toISOString(),
    content: bytes.toString("utf8"),
  };
}
