import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composePipeline } from "../src/application/pipeline-composer.mts";
import { persistPipelineSnapshot } from "../src/adapters/local/pipeline-snapshots.mts";
import { PipelineRevisionStorageError, persistPipelineRevisionReview, readPipelineRevisionReview } from "../src/adapters/local/pipeline-revisions.mts";
import { createPipelineInstance, PipelineLifecycleError, transitionPipelineRun } from "../src/application/pipeline-lifecycle.mts";
import { createPipelineRevisionReview, PipelineRevisionError } from "../src/application/pipeline-revisions.mts";
import { createRoleRegistry } from "../src/application/role-registry.mjs";

const registry = createRoleRegistry();
const stage = (stageId: string, inputs: string[], outputs: string[], dependsOn: string[] = []) => ({
  schema_version: 1,
  stage_id: stageId,
  version: "1.0.0",
  pillar: "development",
  purpose: `${stageId} revision test`,
  executor_kind: "agent",
  agent_roles: ["development-specialist"],
  depends_on: dependsOn,
  inputs,
  outputs,
  completion_policy: "review and verify all declared outputs",
  failure_policy: "stop and report",
  retry_policy: "retry with new evidence",
});
const stages = [
  stage("implement", ["request"], ["implementation"]),
  stage("verify", ["implementation"], ["verification"], ["implement"]),
];
const request = {
  requestId: "revision-request",
  runId: "run-h3-07-revision",
  objective: "Review a proposed pipeline definition change.",
  requiredStageIds: ["verify"],
  inputs: ["request"],
  requiredOutputs: ["verification"],
  terminalConditions: ["verification passed"],
  provenanceSources: ["fixture:h3-07-revision"],
};
const root = await mkdtemp(join(tmpdir(), "harness-pipeline-revision-h3-07-"));
try {
  const sourceComposition = composePipeline({ request, registry, stageCatalog: stages });
  const sourceSnapshot = await persistPipelineSnapshot(root, request.runId, sourceComposition);
  let instance = createPipelineInstance({
    composition: sourceComposition,
    snapshotRef: sourceSnapshot.snapshotRef,
    snapshotSha256: sourceSnapshot.sha256,
    requiredPipelineOutputs: request.requiredOutputs,
    registry,
  });
  instance = transitionPipelineRun(instance, { operationId: "revision-run-start", actor: "master", to: "running" });
  instance = transitionPipelineRun(instance, { operationId: "revision-run-pause", actor: "master", to: "paused" });

  const changedRequest = { ...request, requiredStageIds: ["implement"], requiredOutputs: ["implementation"] };
  const proposedComposition = composePipeline({ request: changedRequest, registry, stageCatalog: stages });
  const proposedSnapshot = await persistPipelineSnapshot(root, request.runId, proposedComposition);
  await mkdir(join(root, "build", "evidence"), { recursive: true });
  const reviewBytes = Buffer.from("independent pipeline definition review: passed\n");
  const reviewRef = "build/evidence/pipeline-change-review.md";
  await writeFile(join(root, reviewRef), reviewBytes);
  const reviewEvidence = {
    name: "independent-review",
    ref: reviewRef,
    sha256: createHash("sha256").update(reviewBytes).digest("hex"),
  };
  const proposal = createPipelineRevisionReview({
    instance,
    proposedComposition,
    proposedSnapshotRef: proposedSnapshot.snapshotRef,
    proposedSnapshotSha256: proposedSnapshot.sha256,
    reviewEvidence,
    changeSummary: "Remove the verification stage from the proposed scope.",
    registry,
    createdAt: "2026-11-21T16:00:00.000Z",
  });
  assert.equal(proposal.status, "review_required");
  assert.equal(proposal.source.snapshot_sha256, sourceSnapshot.sha256);
  assert.equal(proposal.proposed.snapshot_sha256, proposedSnapshot.sha256);
  assert.equal(instance.status, "paused");
  assert.equal(instance.pipeline_snapshot_sha256, sourceSnapshot.sha256);

  const saved = await persistPipelineRevisionReview(root, proposal);
  assert.equal((await persistPipelineRevisionReview(root, proposal)).sha256, saved.sha256);
  const loaded = await readPipelineRevisionReview(root, request.runId, proposal.revision_review_id);
  assert.equal(loaded.sha256, saved.sha256);
  assert.equal(loaded.proposal.status, "review_required");
  assert.equal(loaded.proposal.source.snapshot_ref, sourceSnapshot.snapshotRef);
  const missingEvidenceProposal = createPipelineRevisionReview({
    instance,
    proposedComposition,
    proposedSnapshotRef: proposedSnapshot.snapshotRef,
    proposedSnapshotSha256: proposedSnapshot.sha256,
    reviewEvidence: { ...reviewEvidence, ref: "build/evidence/missing-review.md" },
    changeSummary: "Reject missing review evidence.",
    registry,
  });
  await assert.rejects(
    persistPipelineRevisionReview(root, missingEvidenceProposal),
    (error) => error instanceof PipelineRevisionStorageError && error.code === "review_evidence_missing",
  );
  const outsideEvidenceProposal = createPipelineRevisionReview({
    instance,
    proposedComposition,
    proposedSnapshotRef: proposedSnapshot.snapshotRef,
    proposedSnapshotSha256: proposedSnapshot.sha256,
    reviewEvidence: { ...reviewEvidence, ref: "../outside-review.md" },
    changeSummary: "Reject review evidence outside the project root.",
    registry,
  });
  await assert.rejects(
    persistPipelineRevisionReview(root, outsideEvidenceProposal),
    (error) => error instanceof PipelineRevisionStorageError && error.code === "review_evidence_outside_project_root",
  );
  await writeFile(join(root, reviewRef), "changed after review\n");
  await assert.rejects(
    readPipelineRevisionReview(root, request.runId, proposal.revision_review_id),
    (error) => error instanceof PipelineRevisionStorageError && error.code === "review_evidence_hash_mismatch",
  );
  await writeFile(join(root, reviewRef), reviewBytes);
  await writeFile(join(root, saved.ref), "{\"tampered\":true}\n");
  await assert.rejects(
    readPipelineRevisionReview(root, request.runId, proposal.revision_review_id),
    (error) => error instanceof PipelineRevisionError || error instanceof PipelineRevisionStorageError,
  );

  let active = transitionPipelineRun(createPipelineInstance({
    composition: sourceComposition,
    snapshotRef: sourceSnapshot.snapshotRef,
    snapshotSha256: sourceSnapshot.sha256,
    requiredPipelineOutputs: request.requiredOutputs,
    registry,
  }), { operationId: "active-run-start", actor: "master", to: "running" });
  assert.throws(() => createPipelineRevisionReview({
    instance: active,
    proposedComposition,
    proposedSnapshotRef: proposedSnapshot.snapshotRef,
    proposedSnapshotSha256: proposedSnapshot.sha256,
    reviewEvidence,
    changeSummary: "Cannot change a running definition.",
    registry,
  }), (error) => error instanceof PipelineRevisionError && error.code === "pipeline_revision_requires_quiescent_run");
  assert.throws(() => transitionPipelineRun(active, {
    operationId: "resume-needs-human",
    actor: "master",
    to: "needs_input",
  }), (error) => error instanceof PipelineLifecycleError && error.code === "needs_input_requires_stage_exception_route");
  active = transitionPipelineRun(active, { operationId: "active-run-pause", actor: "master", to: "paused" });
  await assert.rejects(
    persistPipelineRevisionReview(root, { ...proposal, status: "approved" } as typeof proposal),
    (error) => error instanceof PipelineRevisionStorageError && error.code === "pipeline_revision_review_invalid",
  );
  console.log("H3-07 review-linked, immutable pipeline revision proposal tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
