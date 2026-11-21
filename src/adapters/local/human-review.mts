import { createHash } from "node:crypto";
import { mkdir, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { HumanReviewError, parseVerifiedAuthorityPolicy, validateHumanReview, type HumanReviewEvidenceRef, type HumanReviewRecord } from "../../application/human-review.mts";
import { canonicalJson } from "../../domain/canonical-json.mts";
import { atomicWriteText } from "./project-storage.mts";

export class HumanReviewStorageError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "HumanReviewStorageError";
    this.code = code;
  }
}

export async function loadHumanReviewAuthorityPolicy(rootDir: string) {
  const policyPath = resolve(rootDir, "schemas/v1/authority-policy.json");
  let bytes: Buffer;
  try {
    bytes = await readFile(policyPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new HumanReviewStorageError("authority_policy_missing", "authority_policy_missing");
    }
    throw error;
  }
  try {
    return parseVerifiedAuthorityPolicy(bytes);
  } catch (error) {
    if (error instanceof HumanReviewError) throw new HumanReviewStorageError(error.code, error.message);
    throw error;
  }
}

function requestPath(rootDir: string, runId: string, reviewId: string): { root: string; ref: string; path: string } {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(runId) ||
    !/^review-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(reviewId)) {
    throw new HumanReviewStorageError("human_review_identity_invalid", "human_review_identity_invalid");
  }
  const root = resolve(rootDir);
  const ref = `build/runs/${runId}/human-reviews/${reviewId}.json`;
  const path = resolve(root, ref);
  const relation = relative(root, path);
  if (relation === ".." || relation.startsWith(`..${sep}`)) {
    throw new HumanReviewStorageError("human_review_outside_project_root", "human_review_outside_project_root");
  }
  return { root, ref, path };
}

function outsideRoot(rootPath: string, targetPath: string): boolean {
  const relation = relative(rootPath, targetPath);
  return relation === ".." || relation.startsWith(`..${sep}`);
}

async function verifyReviewLocation(rootPath: string, filePath: string, createParent: boolean): Promise<void> {
  if (createParent) await mkdir(dirname(filePath), { recursive: true });
  const rootRealPath = await realpath(rootPath);
  let parentRealPath: string;
  try {
    parentRealPath = await realpath(dirname(filePath));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new HumanReviewStorageError("human_review_missing", "human_review_missing");
    }
    throw error;
  }
  if (outsideRoot(rootRealPath, parentRealPath)) {
    throw new HumanReviewStorageError("human_review_outside_project_root", "human_review_outside_project_root");
  }
  try {
    const fileRealPath = await realpath(filePath);
    if (outsideRoot(rootRealPath, fileRealPath)) {
      throw new HumanReviewStorageError("human_review_outside_project_root", "human_review_outside_project_root");
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function verifyEvidence(rootDir: string, evidence: HumanReviewEvidenceRef): Promise<void> {
  if (isAbsolute(evidence.ref) || evidence.ref.includes("\\")) {
    throw new HumanReviewStorageError("human_review_evidence_path_invalid", "human_review_evidence_path_invalid");
  }
  const root = resolve(rootDir);
  const rootRealPath = await realpath(root);
  const evidencePath = resolve(root, evidence.ref);
  const relation = relative(root, evidencePath);
  if (outsideRoot(root, evidencePath) || relation === "") {
    throw new HumanReviewStorageError("human_review_evidence_outside_project_root", "human_review_evidence_outside_project_root");
  }
  let content: Buffer;
  try {
    content = await readFile(evidencePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new HumanReviewStorageError("human_review_evidence_missing", `human_review_evidence_missing:${evidence.ref}`);
    }
    throw error;
  }
  const evidenceRealPath = await realpath(evidencePath);
  const realRelation = relative(rootRealPath, evidenceRealPath);
  if (outsideRoot(rootRealPath, evidenceRealPath)) {
    throw new HumanReviewStorageError("human_review_evidence_outside_project_root", "human_review_evidence_outside_project_root");
  }
  if (createHash("sha256").update(content).digest("hex") !== evidence.sha256) {
    throw new HumanReviewStorageError("human_review_evidence_hash_mismatch", `human_review_evidence_hash_mismatch:${evidence.ref}`);
  }
}

async function verifyAllEvidence(rootDir: string, record: HumanReviewRecord): Promise<void> {
  const refs = [
    ...record.questions.flatMap((question) => question.evidence_refs),
    ...record.history.flatMap((transition) => transition.evidence_refs),
  ];
  for (const evidence of refs) await verifyEvidence(rootDir, evidence);
}

function validateRecord(value: Record<string, unknown>, policy: Awaited<ReturnType<typeof loadHumanReviewAuthorityPolicy>>): HumanReviewRecord {
  try {
    validateHumanReview(value, policy);
  } catch (error) {
    if (error instanceof HumanReviewError) throw new HumanReviewStorageError(error.code, error.message);
    throw error;
  }
  const { state_sha256: _stateHash, ...body } = value;
  const stateHash = createHash("sha256").update(canonicalJson(body)).digest("hex");
  if (value.state_sha256 !== stateHash) {
    throw new HumanReviewStorageError("human_review_hash_mismatch", "human_review_hash_mismatch");
  }
  return value as HumanReviewRecord;
}

export async function persistHumanReview(rootDir: string, record: HumanReviewRecord) {
  const policy = await loadHumanReviewAuthorityPolicy(rootDir);
  validateRecord(record, policy);
  const { root, ref, path } = requestPath(rootDir, record.run_id, record.review_id);
  await verifyReviewLocation(root, path, true);
  await verifyAllEvidence(root, record);
  const existingText = await readFile(path, "utf8").catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  });
  if (existingText !== null) {
    const existing = validateRecord(JSON.parse(existingText) as Record<string, unknown>, policy);
    if (existing.run_id !== record.run_id || existing.review_id !== record.review_id) {
      throw new HumanReviewStorageError("human_review_identity_conflict", "human_review_identity_conflict");
    }
    const commonHistory = Math.min(existing.history.length, record.history.length);
    for (let index = 0; index < commonHistory; index += 1) {
      if (canonicalJson(existing.history[index]) !== canonicalJson(record.history[index])) {
        throw new HumanReviewStorageError("human_review_history_conflict", "human_review_history_conflict");
      }
    }
    if (record.history.length < existing.history.length ||
      (record.history.length === existing.history.length && canonicalJson(existing) !== canonicalJson(record))) {
      throw new HumanReviewStorageError("human_review_history_regressed", "human_review_history_regressed");
    }
  }
  const text = `${JSON.stringify(record, null, 2)}\n`;
  await atomicWriteText(root, ref, text, {
    validate: (candidate) => {
      try {
        validateRecord(JSON.parse(candidate) as Record<string, unknown>, policy);
        return true;
      } catch (error) {
        return error instanceof HumanReviewStorageError ? error.code : "human_review_invalid_json";
      }
    },
  });
  return Object.freeze({ ref, sha256: record.state_sha256, record });
}

export async function readHumanReview(rootDir: string, runId: string, reviewId: string) {
  const policy = await loadHumanReviewAuthorityPolicy(rootDir);
  const { root, ref, path } = requestPath(rootDir, runId, reviewId);
  await verifyReviewLocation(root, path, false);
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new HumanReviewStorageError("human_review_missing", "human_review_missing");
    }
    throw error;
  }
  const record = validateRecord(JSON.parse(text) as Record<string, unknown>, policy);
  if (record.run_id !== runId || record.review_id !== reviewId) {
    throw new HumanReviewStorageError("human_review_identity_conflict", "human_review_identity_conflict");
  }
  await verifyAllEvidence(root, record);
  return Object.freeze({ ref, sha256: record.state_sha256, record });
}

export async function getHumanReviewAuthorization(
  rootDir: string,
  runId: string,
  reviewId: string,
  questionId: string,
) {
  const { record } = await readHumanReview(rootDir, runId, reviewId);
  const question = record.questions.find((item) => item.question_id === questionId);
  if (!question) {
    throw new HumanReviewStorageError("human_review_question_unknown", "human_review_question_unknown");
  }
  if (question.status !== "approved") {
    throw new HumanReviewStorageError("human_review_approval_not_recorded", "human_review_approval_not_recorded");
  }
  const approval = [...record.history].reverse().find((entry) =>
    entry.question_id === questionId && entry.decision === "approve");
  if (!approval || !question.eligible_deciders.includes(approval.actor)) {
    throw new HumanReviewStorageError("authority_denied", "authority_denied");
  }
  return Object.freeze({
    review_id: record.review_id,
    question_id: question.question_id,
    action: question.action,
    approved_by: approval.actor,
    assigned_scope_ref: question.assigned_scope_ref,
    evidence_refs: Object.freeze([...approval.evidence_refs]),
    authority_policy_id: record.authority_policy_id,
    authority_policy_sha256: record.authority_policy_sha256,
  });
}
