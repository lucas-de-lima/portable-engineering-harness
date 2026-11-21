import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";

export class CanonicalMemoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "CanonicalMemoryError";
    this.code = code;
  }
}

const domains = new Set(["baseline", "backlog", "decisions", "engineering", "qa", "governance"]);

function pathWithin(root, candidate) {
  const relation = relative(root, candidate);
  return relation === "" || (!relation.startsWith(`..${sep}`) && relation !== ".." && !relation.includes(`..${sep}`));
}

export function createCanonicalMemoryIndex({ projectId, harnessVersion } = {}) {
  if (!projectId || typeof projectId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(projectId)) {
    throw new CanonicalMemoryError("project_id_invalid", "project_id_invalid");
  }
  if (!harnessVersion || typeof harnessVersion !== "string") {
    throw new CanonicalMemoryError("harness_version_required", "harness_version_required");
  }
  const domainDefinitions = [
    ["baseline", "architecture-specialist", ["architecture-baseline/", "project-manifest.yaml"]],
    ["backlog", "backlog-specialist", ["backlog/", "build/runs/"]],
    ["decisions", "master", ["decisions/", "MEMORY.md"]],
    ["engineering", "engineering-specialist", ["engineering/", "build/evidence/"]],
    ["qa", "qa-specialist", ["qa/", "test-results/"]],
    ["governance", "release-readiness-specialist", ["governance/", "homologation/"]],
  ];
  return Object.freeze({
    schema_version: 1,
    project_id: projectId,
    harness_version: harnessVersion,
    domains: Object.freeze(domainDefinitions.map(([domain, owner, paths]) => Object.freeze({ domain, owner, paths: Object.freeze([...paths]) }))),
    artifacts: Object.freeze([]),
  });
}

export async function indexCanonicalArtifact(rootDir, index, { artifactId, path, domain, source } = {}) {
  if (!domains.has(domain)) throw new CanonicalMemoryError("canonical_domain_invalid", `canonical_domain_invalid:${domain}`);
  if (!artifactId || typeof artifactId !== "string") throw new CanonicalMemoryError("artifact_id_required", "artifact_id_required");
  if (!path || typeof path !== "string") throw new CanonicalMemoryError("artifact_path_required", "artifact_path_required");
  if (!source || typeof source !== "string") throw new CanonicalMemoryError("artifact_source_required", "artifact_source_required");
  const root = resolve(rootDir);
  const candidate = resolve(root, path);
  if (!pathWithin(root, candidate)) throw new CanonicalMemoryError("artifact_outside_project_root", `artifact_outside_project_root:${path}`);
  const metadata = await stat(candidate).catch((error) => {
    if (error?.code === "ENOENT") throw new CanonicalMemoryError("artifact_missing", `artifact_missing:${path}`);
    throw error;
  });
  if (!metadata.isFile()) throw new CanonicalMemoryError("artifact_not_file", `artifact_not_file:${path}`);
  const domainDefinition = index.domains.find((item) => item.domain === domain);
  if (!domainDefinition) throw new CanonicalMemoryError("domain_not_indexed", `domain_not_indexed:${domain}`);
  if (!domainDefinition.paths.some((prefix) => path.replaceAll("\\", "/").startsWith(prefix.replace(/\/$/, "")))) {
    throw new CanonicalMemoryError("artifact_domain_mismatch", `artifact_domain_mismatch:${domain}:${path}`);
  }
  if (index.artifacts.some((item) => item.artifactId === artifactId || item.path === path)) {
    throw new CanonicalMemoryError("artifact_reference_duplicate", `artifact_reference_duplicate:${artifactId}:${path}`);
  }
  const bytes = await readFile(candidate);
  const artifact = Object.freeze({
    artifactId,
    path: path.replaceAll("\\", "/"),
    domain,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    source,
  });
  return Object.freeze({
    ...index,
    domains: index.domains,
    artifacts: Object.freeze([...index.artifacts, artifact]),
  });
}
