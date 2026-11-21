import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { atomicWriteText } from "./project-storage.mts";
import { canonicalJson } from "../../domain/canonical-json.mts";
import {
  PipelineRevisionError,
  validatePipelineRevisionReview,
  type PipelineRevisionReview,
} from "../../application/pipeline-revisions.mts";

export class PipelineRevisionStorageError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelineRevisionStorageError";
    this.code = code;
  }
}

function digest(value: Record<string, unknown>): string {
  const { review_sha256: _reviewHash, ...proposal } = value;
  return createHash("sha256").update(canonicalJson(proposal)).digest("hex");
}

function validateStored(value: Record<string, unknown>): PipelineRevisionReview {
  try {
    validatePipelineRevisionReview(value);
  } catch (error) {
    if (error instanceof PipelineRevisionError) throw new PipelineRevisionStorageError(error.code, error.message);
    throw error;
  }
  if (value.review_sha256 !== digest(value)) {
    throw new PipelineRevisionStorageError("pipeline_revision_hash_mismatch", "pipeline_revision_hash_mismatch");
  }
  return value as PipelineRevisionReview;
}

function resolveProposalPath(rootDir: string, runId: string, revisionReviewId: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(runId) ||
    !/^review-[a-f0-9]{20}$/.test(revisionReviewId)) {
    throw new PipelineRevisionStorageError("pipeline_revision_identity_invalid", "pipeline_revision_identity_invalid");
  }
  const root = resolve(rootDir);
  const ref = `build/runs/${runId}/pipeline-revisions/${revisionReviewId}.json`;
  const path = resolve(root, ref);
  const relation = relative(root, path);
  if (relation === ".." || relation.startsWith(`..${sep}`)) {
    throw new PipelineRevisionStorageError("pipeline_revision_outside_project_root", "pipeline_revision_outside_project_root");
  }
  return { root, ref, path };
}

async function verifyReviewEvidence(rootDir: string, proposal: PipelineRevisionReview): Promise<void> {
  const root = resolve(rootDir);
  const evidencePath = resolve(root, proposal.review_evidence.ref);
  const relation = relative(root, evidencePath);
  if (relation === ".." || relation.startsWith(`..${sep}`) || relation === "") {
    throw new PipelineRevisionStorageError("review_evidence_outside_project_root", "review_evidence_outside_project_root");
  }
  const content = await readFile(evidencePath).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new PipelineRevisionStorageError("review_evidence_missing", `review_evidence_missing:${proposal.review_evidence.ref}`);
    }
    throw error;
  });
  const actualHash = createHash("sha256").update(content).digest("hex");
  if (actualHash !== proposal.review_evidence.sha256) {
    throw new PipelineRevisionStorageError("review_evidence_hash_mismatch", "review_evidence_hash_mismatch");
  }
}

export async function persistPipelineRevisionReview(rootDir: string, proposal: PipelineRevisionReview) {
  try {
    validatePipelineRevisionReview(proposal);
  } catch (error) {
    if (error instanceof PipelineRevisionError) throw new PipelineRevisionStorageError(error.code, error.message);
    throw error;
  }
  const { root, ref, path } = resolveProposalPath(rootDir, proposal.run_id, proposal.revision_review_id);
  await verifyReviewEvidence(root, proposal);
  const { review_sha256: _priorHash, ...body } = proposal;
  const reviewHash = digest(body);
  const persisted = { ...body, review_sha256: reviewHash };
  const priorText = await readFile(path, "utf8").catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  });
  if (priorText !== null) {
    const prior = validateStored(JSON.parse(priorText) as Record<string, unknown>);
    if (canonicalJson(prior) !== canonicalJson(persisted)) {
      throw new PipelineRevisionStorageError("pipeline_revision_conflict", "pipeline_revision_conflict");
    }
  }
  await atomicWriteText(root, ref, `${JSON.stringify(persisted, null, 2)}\n`, {
    validate: (text) => {
      try {
        validateStored(JSON.parse(text) as Record<string, unknown>);
        return true;
      } catch (error) {
        return error instanceof PipelineRevisionStorageError ? error.code : "pipeline_revision_invalid_json";
      }
    },
  });
  return Object.freeze({ ref, sha256: reviewHash, proposal: persisted as PipelineRevisionReview });
}

export async function readPipelineRevisionReview(rootDir: string, runId: string, revisionReviewId: string) {
  const { ref, path } = resolveProposalPath(rootDir, runId, revisionReviewId);
  const proposal = validateStored(JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>);
  if (proposal.run_id !== runId || proposal.revision_review_id !== revisionReviewId) {
    throw new PipelineRevisionStorageError("pipeline_revision_identity_conflict", "pipeline_revision_identity_conflict");
  }
  await verifyReviewEvidence(rootDir, proposal);
  return Object.freeze({ ref, sha256: proposal.review_sha256!, proposal });
}
