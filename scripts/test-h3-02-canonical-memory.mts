import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CanonicalMemoryError, createCanonicalMemoryIndex, indexCanonicalArtifact } from "../src/adapters/local/canonical-memory.mts";

const root = await mkdtemp(join(tmpdir(), "harness-memory-h3-02-"));
try {
  await mkdir(join(root, "decisions"), { recursive: true });
  await mkdir(join(root, "engineering"), { recursive: true });
  await writeFile(join(root, "decisions", "ADR-0001.md"), "accepted\n");
  await writeFile(join(root, "engineering", "design.md"), "contract-v1\n");

  let index = createCanonicalMemoryIndex({ projectId: "fixture-project", harnessVersion: "0.1.0-dev" });
  assert.equal(index.domains.length, 6);
  index = await indexCanonicalArtifact(root, index, {
    artifactId: "adr-0001",
    path: "decisions/ADR-0001.md",
    domain: "decisions",
    source: "architecture-review",
  });
  index = await indexCanonicalArtifact(root, index, {
    artifactId: "engineering-design",
    path: "engineering/design.md",
    domain: "engineering",
    source: "implementation-run",
  });
  assert.equal(index.artifacts.length, 2);
  assert.equal(index.artifacts[0].sha256.length, 64);
  await assert.rejects(
    indexCanonicalArtifact(root, index, { artifactId: "adr-0001", path: "decisions/ADR-0001.md", domain: "decisions", source: "duplicate" }),
    (error) => error instanceof CanonicalMemoryError && error.code === "artifact_reference_duplicate",
  );
  await assert.rejects(
    indexCanonicalArtifact(root, index, { artifactId: "outside", path: "../outside.md", domain: "decisions", source: "invalid" }),
    (error) => error instanceof CanonicalMemoryError && error.code === "artifact_outside_project_root",
  );
  await assert.rejects(
    indexCanonicalArtifact(root, index, { artifactId: "missing", path: "decisions/missing.md", domain: "decisions", source: "invalid" }),
    (error) => error instanceof CanonicalMemoryError && error.code === "artifact_missing",
  );
  await assert.rejects(
    indexCanonicalArtifact(root, index, { artifactId: "mismatch", path: "engineering/design.md", domain: "decisions", source: "invalid" }),
    (error) => error instanceof CanonicalMemoryError && error.code === "artifact_domain_mismatch",
  );
  console.log("H3-02 canonical memory and artifact index tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
