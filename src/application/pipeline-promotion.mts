import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

export class PipelinePromotionError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelinePromotionError";
    this.code = code;
  }
}

export interface PipelinePromotionAuthorization {
  action: "promote_project_pipeline";
  approved_by: "lucas";
  review_id: string;
  question_id: string;
  assigned_scope_ref: string;
  evidence_sha256: string;
}

export interface PipelinePromotion {
  schema_version: 1;
  promotion_id: string;
  request_id: string;
  run_id: string;
  target_kind: "project" | "upstream";
  target_ref: string;
  status: "review_required" | "promoted" | "rejected";
  source: {
    composition_id: string;
    run_id: string;
    pipeline_id: string;
    snapshot_ref: string;
    snapshot_sha256: string;
  };
  generalization: {
    summary: string;
    run_specific_fields_removed: string[];
    reusable_inputs: string[];
    reusable_outputs: string[];
  };
  review: {
    status: "review_required" | "approved";
    evidence_ref: string;
    evidence_sha256: string;
  };
  authorization: PipelinePromotionAuthorization | null;
  provenance: {
    kind: "human_confirmed";
    sources: string[];
  };
  state_sha256: string;
}

function fail(code: string): never {
  throw new PipelinePromotionError(code, code);
}

function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function promotionIdentity(value: Record<string, unknown>): string {
  const review = value.review as Record<string, unknown>;
  return hash({
    schema_version: value.schema_version,
    request_id: value.request_id,
    run_id: value.run_id,
    target_kind: value.target_kind,
    target_ref: value.target_ref,
    source: value.source,
    generalization: value.generalization,
    review_evidence: {
      evidence_ref: review?.evidence_ref,
      evidence_sha256: review?.evidence_sha256,
    },
    provenance: value.provenance,
  });
}

function validProjectRef(value: unknown): value is string {
  return typeof value === "string" && value.trim() === value && value.length > 0 &&
    !value.startsWith("/") && !value.includes("\\") && !/^[A-Za-z]:/.test(value) &&
    !value.split("/").some((part) => part === "." || part === "..");
}

function validateStringArray(value: unknown, field: string, nonEmpty = false): string[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0) ||
    value.some((item) => typeof item !== "string" || !item.trim()) ||
    new Set(value).size !== value.length) fail(`${field}_invalid`);
  return [...value] as string[];
}

export function createPipelinePromotion({
  requestId,
  runId,
  targetKind,
  targetRef,
  composition,
  snapshotRef,
  snapshotSha256,
  generalization,
  reviewEvidenceRef,
  reviewEvidenceSha256,
}: {
  requestId: string;
  runId: string;
  targetKind: "project" | "upstream";
  targetRef: string;
  composition: Record<string, unknown>;
  snapshotRef: string;
  snapshotSha256: string;
  generalization: {
    summary: string;
    runSpecificFieldsRemoved: string[];
    reusableInputs: string[];
    reusableOutputs: string[];
  };
  reviewEvidenceRef: string;
  reviewEvidenceSha256: string;
}): PipelinePromotion {
  const pipeline = composition.pipeline as Record<string, unknown> | undefined;
  if (!idPattern.test(requestId) || !idPattern.test(runId) ||
    !["project", "upstream"].includes(targetKind) || !validProjectRef(targetRef) ||
    !pipeline || pipeline.kind !== "temporary" || typeof pipeline.pipeline_id !== "string" ||
    !idPattern.test(pipeline.pipeline_id) || composition.run_id !== runId ||
    typeof composition.composition_id !== "string" || !idPattern.test(composition.composition_id) ||
    composition.snapshotSha256 !== snapshotSha256 || composition.snapshotRef !== `sha256:${snapshotSha256}` ||
    snapshotRef !== `build/runs/${runId}/pipeline-snapshots/${snapshotSha256}.json` ||
    !sha256Pattern.test(snapshotSha256) || !validProjectRef(reviewEvidenceRef) ||
    !sha256Pattern.test(reviewEvidenceSha256)) {
    fail("pipeline_promotion_request_invalid");
  }
  if (!generalization || typeof generalization.summary !== "string" || !generalization.summary.trim()) {
    fail("pipeline_promotion_generalization_invalid");
  }
  const removed = validateStringArray(generalization.runSpecificFieldsRemoved, "run_specific_fields_removed");
  const inputs = validateStringArray(generalization.reusableInputs, "reusable_inputs", true);
  const outputs = validateStringArray(generalization.reusableOutputs, "reusable_outputs", true);
  const body = {
    schema_version: 1 as const,
    request_id: requestId,
    run_id: runId,
    target_kind: targetKind,
    target_ref: targetRef,
    status: "review_required" as const,
    source: {
      composition_id: composition.composition_id as string,
      run_id: runId,
      pipeline_id: pipeline.pipeline_id as string,
      snapshot_ref: snapshotRef,
      snapshot_sha256: snapshotSha256,
    },
    generalization: {
      summary: generalization.summary.trim(),
      run_specific_fields_removed: removed,
      reusable_inputs: inputs,
      reusable_outputs: outputs,
    },
    review: {
      status: "review_required" as const,
      evidence_ref: reviewEvidenceRef,
      evidence_sha256: reviewEvidenceSha256,
    },
    authorization: null,
    provenance: {
      kind: "human_confirmed" as const,
      sources: [`build/runs/${runId}/pipeline-snapshots/${snapshotSha256}.json`, reviewEvidenceRef],
    },
  };
  const promotionId = `promotion-${promotionIdentity(body).slice(0, 20)}`;
  return Object.freeze({ ...body, promotion_id: promotionId, state_sha256: hash({ ...body, promotion_id: promotionId }) });
}

export function approvePipelinePromotion(
  proposal: PipelinePromotion,
  authorization: PipelinePromotionAuthorization,
): PipelinePromotion {
  validatePipelinePromotion(proposal);
  if (proposal.status !== "review_required" || proposal.review.status !== "review_required") {
    fail("pipeline_promotion_not_reviewable");
  }
  if (!authorization || authorization.action !== "promote_project_pipeline" ||
    authorization.approved_by !== "lucas" ||
    !idPattern.test(authorization.review_id) || !idPattern.test(authorization.question_id) ||
    authorization.assigned_scope_ref !== proposal.target_ref ||
    !sha256Pattern.test(authorization.evidence_sha256)) {
    fail("pipeline_promotion_authority_denied");
  }
  const body = {
    ...proposal,
    status: "promoted" as const,
    review: { ...proposal.review, status: "approved" as const },
    authorization,
  };
  const { state_sha256: _priorHash, promotion_id: promotionId, ...bodyWithoutHash } = body;
  return Object.freeze({ ...bodyWithoutHash, promotion_id: promotionId, state_sha256: hash({ ...bodyWithoutHash, promotion_id: promotionId }) });
}

export function rejectPipelinePromotion(proposal: PipelinePromotion, reason: string): PipelinePromotion {
  validatePipelinePromotion(proposal);
  if (proposal.status !== "review_required" || typeof reason !== "string" || !reason.trim()) {
    fail("pipeline_promotion_rejection_invalid");
  }
  const body = { ...proposal, status: "rejected" as const, authorization: null };
  const { state_sha256: _priorHash, promotion_id: promotionId, ...bodyWithoutHash } = body;
  return Object.freeze({ ...bodyWithoutHash, promotion_id: promotionId, state_sha256: hash({ ...bodyWithoutHash, promotion_id: promotionId }) });
}

export function validatePipelinePromotion(value: unknown): asserts value is PipelinePromotion {
  if (!value || typeof value !== "object") fail("pipeline_promotion_invalid");
  const record = value as Record<string, unknown>;
  if (record.schema_version !== 1 || typeof record.promotion_id !== "string" ||
    !/^promotion-[a-f0-9]{20}$/.test(record.promotion_id) ||
    typeof record.request_id !== "string" || !idPattern.test(record.request_id) ||
    typeof record.run_id !== "string" || !idPattern.test(record.run_id) ||
    !["project", "upstream"].includes(record.target_kind as string) || !validProjectRef(record.target_ref) ||
    !["review_required", "promoted", "rejected"].includes(record.status as string) ||
    !sha256Pattern.test(record.state_sha256 as string)) fail("pipeline_promotion_invalid");
  const source = record.source as Record<string, unknown> | undefined;
  const generalization = record.generalization as Record<string, unknown> | undefined;
  const review = record.review as Record<string, unknown> | undefined;
  if (!source || typeof source.composition_id !== "string" || source.run_id !== record.run_id ||
    typeof source.pipeline_id !== "string" || typeof source.snapshot_ref !== "string" ||
    !sha256Pattern.test(source.snapshot_sha256 as string) ||
    source.snapshot_ref !== `build/runs/${record.run_id}/pipeline-snapshots/${source.snapshot_sha256}.json`) {
    fail("pipeline_promotion_source_invalid");
  }
  if (!generalization || typeof generalization.summary !== "string" || !generalization.summary.trim() ||
    !Array.isArray(generalization.run_specific_fields_removed) ||
    !Array.isArray(generalization.reusable_inputs) || !Array.isArray(generalization.reusable_outputs) ||
    generalization.reusable_inputs.length === 0 || generalization.reusable_outputs.length === 0) {
    fail("pipeline_promotion_generalization_invalid");
  }
  if (!review || !validProjectRef(review.evidence_ref) || !sha256Pattern.test(review.evidence_sha256 as string)) {
    fail("pipeline_promotion_review_invalid");
  }
  if (record.status === "promoted" && (review.status !== "approved" || !record.authorization)) {
    fail("pipeline_promotion_status_authority_mismatch");
  }
  if (record.status !== "promoted" && record.authorization !== null) {
    fail("pipeline_promotion_authorization_mismatch");
  }
  const { promotion_id: promotionId, state_sha256: stateHash, ...body } = record;
  if (stateHash !== hash({ ...body, promotion_id: promotionId })) {
    fail("pipeline_promotion_hash_mismatch");
  }
  if (promotionId !== `promotion-${promotionIdentity(record).slice(0, 20)}`) {
    fail("pipeline_promotion_identity_mismatch");
  }
}
