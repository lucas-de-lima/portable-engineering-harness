import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ProjectStorageError,
  atomicWriteText,
  classifyProjectArtifact,
  createProjectStorageManifest,
  createProjectStorageLayout,
  readCanonicalArtifact,
} from "../src/adapters/local/project-storage.mts";

const root = await mkdtemp(join(tmpdir(), "harness-storage-h3-01-"));
try {
  const manifest = createProjectStorageManifest({ projectId: "fixture-project", harnessVersion: "0.1.0-dev", workspaceKind: "managed_target" });
  await createProjectStorageLayout(root, manifest);
  assert.equal(classifyProjectArtifact(root, "MEMORY.md", manifest), "canonical");
  assert.equal(classifyProjectArtifact(root, "build/cache/index.bin", manifest), "local");
  assert.equal(classifyProjectArtifact(root, "decisions/ADR-1.md", manifest), "canonical");
  assert.equal(classifyProjectArtifact(root, "unknown.txt", manifest), "unclassified");
  assert.throws(() => classifyProjectArtifact(root, "../outside.txt", manifest), (error) => error instanceof ProjectStorageError && error.code === "artifact_outside_project_root");

  await atomicWriteText(root, "MEMORY.md", "valid-v1\n");
  assert.equal(await readFile(join(root, "MEMORY.md"), "utf8"), "valid-v1\n");
  await assert.rejects(
    atomicWriteText(root, "MEMORY.md", "invalid", { validate: (text) => text.startsWith("valid-") }),
    (error) => error instanceof ProjectStorageError && error.code === "artifact_validation_failed",
  );
  assert.equal(await readFile(join(root, "MEMORY.md"), "utf8"), "valid-v1\n");
  const evidence = await atomicWriteText(root, "build/evidence/result.txt", "evidence-v1\n");
  assert.equal(evidence.sha256.length, 64);
  assert.equal((await readCanonicalArtifact(root, "build/evidence/result.txt")).content, "evidence-v1\n");
  assert.equal(classifyProjectArtifact(root, "build/evidence/result.txt", manifest), "canonical");
  console.log("H3-01 project storage layout and atomic persistence tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
