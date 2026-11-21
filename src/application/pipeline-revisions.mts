import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";
import { validatePipelineInstance, type PipelineInstance, type StageArtifactRef } from "./pipeline-lifecycle.mts";
import { validatePipelineGraph } from "./pipeline-graph.mts";

const sha256Pattern = /^[a-f0-9]{64}$/;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export class PipelineRevisionError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelineRevisionError";
    this.code = code;
  }
}

export interface PipelineRevisionReview {
  schema_version: 1;
  revision_review_id: string;
  run_id: string;
  status: "review_required";
  created_at: string;
  change_summary: string;
  source: {
    pipeline_instance_id: string;
    composition_id: string;
    pipeline_ref: string;
    snapshot_ref: string;
    snapshot_sha256: string;
  };
  proposed: {
    composition_id: string;
    pipeline_ref: string;
    snapshot_ref: string;
    snapshot_sha256: string;
  };
  review_evidence: { ref: string; sha256: string };
  review_sha256?: string;
}

function fail(code: string): never {
  throw new PipelineRevisionError(code, code);
}

function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function validateCompositionSnapshot(composition: Record<string, unknown>, snapshotRef: string, snapshotSha256: string): string {
  const runId = composition.run_id;
  const pipeline = composition.pipeline;
  const compositionId = composition.composition_id;
  if (typeof runId !== "string" || !idPattern.test(runId) || typeof compositionId !== "string" ||
    !idPattern.test(compositionId) || !pipeline || typeof pipeline !== "object" ||
    composition.snapshotSha256 !== snapshotSha256 || composition.snapshotRef !== `sha256:${snapshotSha256}` ||
    snapshotRef !== `build/runs/${runId}/pipeline-snapshots/${snapshotSha256}.json` ||
    !sha256Pattern.test(snapshotSha256)) {
    fail("pipeline_revision_snapshot_invalid");
  }
  const pipelineRecord = pipeline as Record<string, unknown>;
  if (typeof pipelineRecord.pipeline_id !== "string") fail("pipeline_revision_pipeline_invalid");
  const { snapshotRef: _snapshotReference, snapshotSha256: _snapshotDigest, ...snapshot } = composition;
  if (hash(snapshot) !== snapshotSha256) fail("pipeline_revision_snapshot_hash_mismatch");
  return pipelineRecord.pipeline_id;
}

export function createPipelineRevisionReview({
  instance,
  proposedComposition,
  proposedSnapshotRef,
  proposedSnapshotSha256,
  reviewEvidence,
  changeSummary,
  registry,
  createdAt = new Date().toISOString(),
}: {
  instance: PipelineInstance;
  proposedComposition: Record<string, unknown>;
  proposedSnapshotRef: string;
  proposedSnapshotSha256: string;
  reviewEvidence: StageArtifactRef;
  changeSummary: string;
  registry: { get(roleId: string): Record<string, unknown> | null };
  createdAt?: string;
}): PipelineRevisionReview {
  validatePipelineInstance(instance);
  if (!["paused", "needs_input"].includes(instance.status) ||
    instance.stages.some((stage) => stage.status === "running")) {
    fail("pipeline_revision_requires_quiescent_run");
  }
  if (!validDate(createdAt) || typeof changeSummary !== "string" || !changeSummary.trim()) {
    fail("pipeline_revision_request_invalid");
  }
  if (!reviewEvidence || typeof reviewEvidence.name !== "string" || !reviewEvidence.name.trim() ||
    typeof reviewEvidence.ref !== "string" || !reviewEvidence.ref.trim() ||
    !sha256Pattern.test(reviewEvidence.sha256 ?? "")) {
    fail("pipeline_revision_review_evidence_invalid");
  }
  if (proposedComposition.run_id !== instance.run_id ||
    proposedComposition.snapshotSha256 === instance.pipeline_snapshot_sha256) {
    fail("pipeline_revision_link_invalid");
  }
  const proposedPipelineRef = validateCompositionSnapshot(proposedComposition, proposedSnapshotRef, proposedSnapshotSha256);
  const graph = validatePipelineGraph({ pipeline: proposedComposition.pipeline as Record<string, unknown>, registry });
  if (!Array.isArray(proposedComposition.execution_order) ||
    canonicalJson(proposedComposition.execution_order) !== canonicalJson(graph.order)) {
    fail("pipeline_revision_graph_invalid");
  }
  const proposalBase = {
    schema_version: 1 as const,
    run_id: instance.run_id,
    status: "review_required" as const,
    created_at: createdAt,
    change_summary: changeSummary.trim(),
    source: {
      pipeline_instance_id: instance.pipeline_instance_id,
      composition_id: instance.composition_id,
      pipeline_ref: instance.pipeline_ref,
      snapshot_ref: instance.pipeline_snapshot_ref,
      snapshot_sha256: instance.pipeline_snapshot_sha256,
    },
    proposed: {
      composition_id: proposedComposition.composition_id as string,
      pipeline_ref: proposedPipelineRef,
      snapshot_ref: proposedSnapshotRef,
      snapshot_sha256: proposedSnapshotSha256,
    },
    review_evidence: { ref: reviewEvidence.ref, sha256: reviewEvidence.sha256 },
  };
  const digest = hash(proposalBase);
  return {
    ...proposalBase,
    revision_review_id: `review-${digest.slice(0, 20)}`,
  };
}

export function validatePipelineRevisionReview(value: unknown): asserts value is PipelineRevisionReview {
  if (!value || typeof value !== "object") fail("pipeline_revision_review_invalid");
  const proposal = value as Record<string, unknown>;
  const source = proposal.source as Record<string, unknown> | undefined;
  const proposed = proposal.proposed as Record<string, unknown> | undefined;
  const reviewEvidence = proposal.review_evidence as Record<string, unknown> | undefined;
  if (proposal.schema_version !== 1 || typeof proposal.revision_review_id !== "string" ||
    !idPattern.test(proposal.revision_review_id) || typeof proposal.run_id !== "string" ||
    !idPattern.test(proposal.run_id) || proposal.status !== "review_required" ||
    !validDate(proposal.created_at) || typeof proposal.change_summary !== "string" ||
    !proposal.change_summary.trim() || !source || !proposed || !reviewEvidence) {
    fail("pipeline_revision_review_invalid");
  }
  if (typeof source.pipeline_instance_id !== "string" || !idPattern.test(source.pipeline_instance_id) ||
    typeof source.composition_id !== "string" || !source.composition_id ||
    typeof source.pipeline_ref !== "string" || !source.pipeline_ref ||
    typeof source.snapshot_ref !== "string" || !sha256Pattern.test(source.snapshot_sha256 as string) ||
    typeof proposed.composition_id !== "string" || !proposed.composition_id ||
    typeof proposed.pipeline_ref !== "string" || !proposed.pipeline_ref ||
    typeof proposed.snapshot_ref !== "string" || !sha256Pattern.test(proposed.snapshot_sha256 as string) ||
    source.snapshot_sha256 === proposed.snapshot_sha256 ||
    source.snapshot_ref !== `build/runs/${proposal.run_id}/pipeline-snapshots/${source.snapshot_sha256}.json` ||
    proposed.snapshot_ref !== `build/runs/${proposal.run_id}/pipeline-snapshots/${proposed.snapshot_sha256}.json` ||
    typeof reviewEvidence.ref !== "string" || !reviewEvidence.ref ||
    !sha256Pattern.test(reviewEvidence.sha256 as string)) {
    fail("pipeline_revision_review_link_invalid");
  }
  if (proposal.review_sha256 !== undefined && !sha256Pattern.test(proposal.review_sha256 as string)) {
    fail("pipeline_revision_review_hash_invalid");
  }
  const { revision_review_id: _revisionReviewId, review_sha256: _reviewHash, ...proposalBody } = proposal;
  if (proposal.revision_review_id !== `review-${hash(proposalBody).slice(0, 20)}`) {
    fail("pipeline_revision_review_identity_mismatch");
  }
}
