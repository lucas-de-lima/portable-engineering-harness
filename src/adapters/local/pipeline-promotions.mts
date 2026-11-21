import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import {
  PipelinePromotionError,
  approvePipelinePromotion,
  rejectPipelinePromotion,
  validatePipelinePromotion,
  type PipelinePromotion,
  type PipelinePromotionAuthorization,
} from "../../application/pipeline-promotion.mts";
import { appendRunEvent, readRunEvents } from "./run-artifacts.mts";
import { atomicWriteText } from "./project-storage.mts";
import { getHumanReviewAuthorization } from "./human-review.mts";

export class PipelinePromotionStorageError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelinePromotionStorageError";
    this.code = code;
  }
}

function promotionPath(rootDir: string, runId: string, promotionId: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(runId) || !/^promotion-[a-f0-9]{20}$/.test(promotionId)) {
    throw new PipelinePromotionStorageError("pipeline_promotion_identity_invalid", "pipeline_promotion_identity_invalid");
  }
  const root = resolve(rootDir);
  const ref = `build/runs/${runId}/pipeline-promotions/${promotionId}.json`;
  const path = resolve(root, ref);
  const relation = relative(root, path);
  if (relation === ".." || relation.startsWith(`..${sep}`)) {
    throw new PipelinePromotionStorageError("pipeline_promotion_outside_project_root", "pipeline_promotion_outside_project_root");
  }
  return { root, ref, path };
}

async function verifyPromotionEvidence(rootDir: string, record: PipelinePromotion): Promise<void> {
  const root = resolve(rootDir);
  const evidencePath = resolve(root, record.review.evidence_ref);
  const relation = relative(root, evidencePath);
  if (relation === ".." || relation.startsWith(`..${sep}`) || relation === "") {
    throw new PipelinePromotionStorageError("pipeline_promotion_evidence_outside_project_root", "pipeline_promotion_evidence_outside_project_root");
  }
  const content = await readFile(evidencePath).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new PipelinePromotionStorageError("pipeline_promotion_evidence_missing", `pipeline_promotion_evidence_missing:${record.review.evidence_ref}`);
    }
    throw error;
  });
  if (createHash("sha256").update(content).digest("hex") !== record.review.evidence_sha256) {
    throw new PipelinePromotionStorageError("pipeline_promotion_evidence_hash_mismatch", "pipeline_promotion_evidence_hash_mismatch");
  }
}

function validateStored(rootDir: string, record: PipelinePromotion): PipelinePromotion {
  try {
    validatePipelinePromotion(record);
  } catch (error) {
    if (error instanceof PipelinePromotionError) throw new PipelinePromotionStorageError(error.code, error.message);
    throw error;
  }
  return record;
}

export async function persistPipelinePromotion(rootDir: string, record: PipelinePromotion) {
  validateStored(rootDir, record);
  await verifyPromotionEvidence(rootDir, record);
  const { root, ref, path } = promotionPath(rootDir, record.run_id, record.promotion_id);
  const priorText = await readFile(path, "utf8").catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  });
  if (priorText !== null) {
    const prior = validateStored(rootDir, JSON.parse(priorText) as PipelinePromotion);
    if (prior.promotion_id !== record.promotion_id) {
      throw new PipelinePromotionStorageError("pipeline_promotion_conflict", "pipeline_promotion_conflict");
    }
    if (prior.status === record.status && prior.state_sha256 !== record.state_sha256) {
      throw new PipelinePromotionStorageError("pipeline_promotion_conflict", "pipeline_promotion_conflict");
    }
    if (prior.status !== "review_required" && prior.status !== record.status) {
      throw new PipelinePromotionStorageError("pipeline_promotion_conflict", "pipeline_promotion_conflict");
    }
    if (prior.status === "review_required" && prior.status !== record.status &&
      !["promoted", "rejected"].includes(record.status)) {
      throw new PipelinePromotionStorageError("pipeline_promotion_conflict", "pipeline_promotion_conflict");
    }
    if (prior.status === "promoted" && record.status !== "promoted") {
      throw new PipelinePromotionStorageError("pipeline_promotion_conflict", "pipeline_promotion_conflict");
    }
    if (prior.status === "rejected" && record.status !== "rejected") {
      throw new PipelinePromotionStorageError("pipeline_promotion_conflict", "pipeline_promotion_conflict");
    }
  }
  await atomicWriteText(root, ref, `${JSON.stringify(record, null, 2)}\n`, {
    validate: (text) => {
      try {
        validateStored(root, JSON.parse(text) as PipelinePromotion);
        return true;
      } catch (error) {
        return error instanceof PipelinePromotionStorageError ? error.code : "pipeline_promotion_invalid_json";
      }
    },
  });
  const eventId = `${record.promotion_id}-${record.status}`;
  const priorEvents = await readRunEvents(root, record.run_id);
  if (!priorEvents.some((event) => event.event_id === eventId)) {
    await appendRunEvent(root, record.run_id, {
    schema_version: 1,
    event_id: eventId,
    event_type: record.status === "promoted" ? "pipeline.promotion.approved"
      : record.status === "rejected" ? "pipeline.promotion.rejected"
      : "pipeline.promotion.review_required",
    occurred_at: new Date().toISOString(),
    actor: record.authorization?.approved_by ?? "master",
    run_id: record.run_id,
    correlation_id: record.request_id,
    payload_classification: "internal",
    caused_by: null,
    artifact_refs: [ref, record.source.snapshot_ref, record.review.evidence_ref],
    });
  }
  return Object.freeze({ ref, sha256: record.state_sha256, record });
}

export async function approvePipelinePromotionFromHumanReview(
  rootDir: string,
  record: PipelinePromotion,
  reviewId: string,
  questionId: string,
) {
  const authorization = await getHumanReviewAuthorization(rootDir, record.run_id, reviewId, questionId);
  if (authorization.action !== "promote_project_pipeline" || authorization.approved_by !== "lucas" ||
    authorization.assigned_scope_ref !== record.target_ref) {
    throw new PipelinePromotionStorageError("pipeline_promotion_authority_denied", "pipeline_promotion_authority_denied");
  }
  const typed: PipelinePromotionAuthorization = {
    action: "promote_project_pipeline",
    approved_by: "lucas",
    review_id: reviewId,
    question_id: questionId,
    assigned_scope_ref: authorization.assigned_scope_ref ?? record.target_ref,
    evidence_sha256: record.review.evidence_sha256,
  };
  let promoted: PipelinePromotion;
  try {
    promoted = approvePipelinePromotion(record, typed);
  } catch (error) {
    if (error instanceof PipelinePromotionError) throw new PipelinePromotionStorageError(error.code, error.message);
    throw error;
  }
  return persistPipelinePromotion(rootDir, promoted);
}

export async function rejectPipelinePromotionFromReview(rootDir: string, record: PipelinePromotion, reason: string) {
  let rejected: PipelinePromotion;
  try {
    rejected = rejectPipelinePromotion(record, reason);
  } catch (error) {
    if (error instanceof PipelinePromotionError) throw new PipelinePromotionStorageError(error.code, error.message);
    throw error;
  }
  return persistPipelinePromotion(rootDir, rejected);
}

export async function readPipelinePromotion(rootDir: string, runId: string, promotionId: string) {
  const { root, ref, path } = promotionPath(rootDir, runId, promotionId);
  let record: PipelinePromotion;
  try {
    record = JSON.parse(await readFile(path, "utf8")) as PipelinePromotion;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new PipelinePromotionStorageError("pipeline_promotion_missing", "pipeline_promotion_missing");
    }
    throw error;
  }
  validateStored(root, record);
  if (record.run_id !== runId || record.promotion_id !== promotionId) {
    throw new PipelinePromotionStorageError("pipeline_promotion_identity_conflict", "pipeline_promotion_identity_conflict");
  }
  await verifyPromotionEvidence(root, record);
  return Object.freeze({ ref, sha256: record.state_sha256, record });
}
