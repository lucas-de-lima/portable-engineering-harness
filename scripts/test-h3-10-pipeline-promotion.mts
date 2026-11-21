import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composePipeline } from "../src/application/pipeline-composer.mts";
import { createPipelinePromotion, approvePipelinePromotion, rejectPipelinePromotion, PipelinePromotionError } from "../src/application/pipeline-promotion.mts";
import { persistPipelineSnapshot } from "../src/adapters/local/pipeline-snapshots.mts";
import { persistPipelinePromotion, PipelinePromotionStorageError, readPipelinePromotion } from "../src/adapters/local/pipeline-promotions.mts";
import { createRoleRegistry } from "../src/application/role-registry.mjs";
import { readRunEvents } from "../src/adapters/local/run-artifacts.mts";

const registry = createRoleRegistry();
const stage = (stageId: string, inputs: string[], outputs: string[], dependsOn: string[] = []) => ({
  schema_version: 1,
  stage_id: stageId,
  version: "1.0.0",
  pillar: "development",
  purpose: "Reusable development stage",
  executor_kind: "agent",
  agent_roles: ["development-specialist"],
  depends_on: dependsOn,
  inputs,
  outputs,
  completion_policy: "verified outputs",
  failure_policy: "stop",
  retry_policy: "bounded retry",
});
const root = await mkdtemp(join(tmpdir(), "harness-pipeline-promotion-h3-10-"));
const runId = "run-h3-10-promotion";
try {
  const stages = [
    stage("implement", ["request"], ["implementation"]),
    stage("verify", ["implementation"], ["verification"], ["implement"]),
  ];
  const request = {
    requestId: "promotion-request",
    runId,
    objective: "Implement and verify a scoped change.",
    requiredStageIds: ["verify"],
    inputs: ["request"],
    requiredOutputs: ["verification"],
    terminalConditions: ["verification passed"],
    provenanceSources: ["fixture:h3-10"],
  };
  const composition = composePipeline({ request, registry, stageCatalog: stages });
  assert.equal(composition.pipeline.kind, "temporary");
  const snapshot = await persistPipelineSnapshot(root, runId, composition);
  await mkdir(join(root, "build", "evidence"), { recursive: true });
  const reviewRef = "build/evidence/pipeline-promotion-review.md";
  await writeFile(join(root, reviewRef), "independent review: generalization passed\n");
  const reviewBytes = await import("node:fs/promises").then(({ readFile }) => readFile(join(root, reviewRef)));
  const proposal = createPipelinePromotion({
    requestId: "promotion-request",
    runId,
    targetKind: "project",
    targetRef: "pipelines/reusable/implementation-verify",
    composition,
    snapshotRef: snapshot.snapshotRef,
    snapshotSha256: snapshot.sha256,
    generalization: {
      summary: "Generalize run-scoped request into reusable implementation and verification stages.",
      runSpecificFieldsRemoved: ["run-h3-10-promotion", "promotion-request"],
      reusableInputs: ["request"],
      reusableOutputs: ["verification"],
    },
    reviewEvidenceRef: reviewRef,
    reviewEvidenceSha256: createHash("sha256").update(reviewBytes).digest("hex"),
  });
  assert.equal(proposal.status, "review_required");
  assert.equal(proposal.authorization, null);
  assert.equal(proposal.source.pipeline_id, "temporary-promotion-request");

  const saved = await persistPipelinePromotion(root, proposal);
  assert.equal((await persistPipelinePromotion(root, proposal)).sha256, saved.sha256);
  assert.equal((await readPipelinePromotion(root, runId, proposal.promotion_id)).record.status, "review_required");
  const events = await readRunEvents(root, runId);
  assert.equal(events.filter((event) => (event.event_id as string).startsWith(proposal.promotion_id)).length, 1);

  const unauthorized = {
    action: "promote_project_pipeline",
    approved_by: "specialist",
    review_id: "review-123",
    question_id: "question-123",
    assigned_scope_ref: proposal.target_ref,
    evidence_sha256: proposal.review.evidence_sha256,
  } as unknown as Parameters<typeof approvePipelinePromotion>[1];
  assert.throws(() => approvePipelinePromotion(proposal, unauthorized),
    (error) => error instanceof PipelinePromotionError && error.code === "pipeline_promotion_authority_denied");

  const scopeMismatch = {
    action: "promote_project_pipeline",
    approved_by: "lucas",
    review_id: "review-123",
    question_id: "question-123",
    assigned_scope_ref: "other/path",
    evidence_sha256: proposal.review.evidence_sha256,
  } as Parameters<typeof approvePipelinePromotion>[1];
  assert.throws(() => approvePipelinePromotion(proposal, scopeMismatch),
    (error) => error instanceof PipelinePromotionError && error.code === "pipeline_promotion_authority_denied");

  const promoted = approvePipelinePromotion(proposal, {
    action: "promote_project_pipeline",
    approved_by: "lucas",
    review_id: "review-123",
    question_id: "question-123",
    assigned_scope_ref: proposal.target_ref,
    evidence_sha256: proposal.review.evidence_sha256,
  });
  assert.equal(promoted.status, "promoted");
  assert.equal(promoted.review.status, "approved");
  assert.equal(promoted.authorization?.approved_by, "lucas");
  await persistPipelinePromotion(root, promoted);
  assert.equal((await readPipelinePromotion(root, runId, promoted.promotion_id)).record.status, "promoted");

  const rejected = rejectPipelinePromotion(proposal, "independent review requested changes");
  assert.equal(rejected.status, "rejected");

  assert.throws(() => createPipelinePromotion({
    requestId: "promotion-request",
    runId,
    targetKind: "project",
    targetRef: "pipelines/reusable/non-temporary",
    composition: { ...composition, pipeline: { ...composition.pipeline, kind: "reusable" } },
    snapshotRef: snapshot.snapshotRef,
    snapshotSha256: snapshot.sha256,
    generalization: {
      summary: "Must not promote a reusable source as temporary.",
      runSpecificFieldsRemoved: [],
      reusableInputs: ["request"],
      reusableOutputs: ["verification"],
    },
    reviewEvidenceRef: reviewRef,
    reviewEvidenceSha256: proposal.review.evidence_sha256,
  }), (error) => error instanceof PipelinePromotionError && error.code === "pipeline_promotion_request_invalid");

  await writeFile(join(root, reviewRef), "changed evidence\n");
  await assert.rejects(readPipelinePromotion(root, runId, proposal.promotion_id),
    (error) => error instanceof PipelinePromotionStorageError && error.code === "pipeline_promotion_evidence_hash_mismatch");

  console.log("H3-10 explicit pipeline promotion, provenance, review, authority, and rejection tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
