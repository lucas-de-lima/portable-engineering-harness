import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createHumanReviewRequest,
  escalateHumanReviewQuestion,
  expireHumanReviewQuestion,
  HumanReviewError,
  recordHumanReviewDecision,
} from "../src/application/human-review.mts";
import {
  HumanReviewStorageError,
  getHumanReviewAuthorization,
  loadHumanReviewAuthorityPolicy,
  persistHumanReview,
  readHumanReview,
} from "../src/adapters/local/human-review.mts";

const sourceRoot = process.cwd();
const root = await mkdtemp(join(tmpdir(), "harness-human-review-h3-08-"));
const runId = "run-h3-08-review";
const createdAt = "2026-11-21T17:00:00.000Z";
const responseDeadline = "2026-11-21T18:00:00.000Z";
const hash = (content: Uint8Array) => createHash("sha256").update(content).digest("hex");
const artifact = (name: string, ref: string, bytes: Uint8Array) => ({ name, ref, sha256: hash(bytes) });
try {
  await mkdir(join(root, "schemas", "v1"), { recursive: true });
  const policyBytes = await readFile(join(sourceRoot, "schemas", "v1", "authority-policy.json"));
  await writeFile(join(root, "schemas", "v1", "authority-policy.json"), policyBytes);
  const policy = await loadHumanReviewAuthorityPolicy(root);
  await mkdir(join(root, "build", "evidence"), { recursive: true });
  const decisionBytes = Buffer.from("architecture decision evidence\n");
  const escalationBytes = Buffer.from("escalation context and evidence\n");
  const homologationBytes = Buffer.from("homologation evidence\n");
  const gmudBytes = Buffer.from("GMUD authorization evidence\n");
  await writeFile(join(root, "build", "evidence", "architecture.md"), decisionBytes);
  await writeFile(join(root, "build", "evidence", "escalation.md"), escalationBytes);
  await writeFile(join(root, "build", "evidence", "homologation.md"), homologationBytes);
  await writeFile(join(root, "build", "evidence", "gmud.md"), gmudBytes);

  const decisionEvidence = artifact("architecture", "build/evidence/architecture.md", decisionBytes);
  const escalationEvidence = artifact("escalation", "build/evidence/escalation.md", escalationBytes);
  const homologationEvidence = artifact("homologation", "build/evidence/homologation.md", homologationBytes);
  const gmudEvidence = artifact("gmud", "build/evidence/gmud.md", gmudBytes);
  const questions = [
    {
      questionId: "approve-architecture",
      action: "approve_architecture_baseline",
      prompt: "Approve the proposed architecture baseline?",
      contextRefs: ["decisions/architecture.md"],
      evidenceRefs: [decisionEvidence],
      responseDeadline,
    },
    {
      questionId: "record-homologation",
      action: "record_homologation",
      prompt: "Record the external homologation result?",
      contextRefs: ["qa/homologation.md"],
      evidenceRefs: [homologationEvidence],
      responseDeadline,
    },
    {
      questionId: "record-gmud",
      action: "record_gmud_authorization",
      prompt: "Record the external GMUD authorization?",
      contextRefs: ["governance/gmud.md"],
      evidenceRefs: [gmudEvidence],
      responseDeadline,
    },
    {
      questionId: "approval-times-out",
      action: "approve_architecture_baseline",
      prompt: "This question will expire without an answer.",
      contextRefs: ["decisions/architecture.md"],
      evidenceRefs: [decisionEvidence],
      responseDeadline,
    },
  ];
  assert.throws(() => createHumanReviewRequest({
    policy,
    requestId: "production-action",
    runId,
    createdBy: "master",
    createdAt,
    questions: [{
      questionId: "deploy",
      action: "deploy_production",
      prompt: "Deploy production?",
      evidenceRefs: [decisionEvidence],
      responseDeadline,
    }],
  }), (error) => error instanceof HumanReviewError && error.code === "authority_denied");

  let review = createHumanReviewRequest({
    policy,
    requestId: "grouped-approvals",
    runId,
    createdBy: "master",
    questions,
    createdAt,
  });
  const initialReview = review;
  assert.equal(review.questions.length, 4);
  assert.equal(review.questions[0].status, "pending");
  await assert.rejects(getHumanReviewAuthorization(root, runId, review.review_id, "approve-architecture"),
    (error) => error instanceof HumanReviewStorageError && error.code === "human_review_missing");
  const missingEvidenceReview = createHumanReviewRequest({
    policy,
    requestId: "missing-evidence",
    runId,
    createdBy: "master",
    createdAt,
    questions: [{
      questionId: "missing",
      action: "approve_architecture_baseline",
      prompt: "This evidence file does not exist.",
      evidenceRefs: [{ ...decisionEvidence, ref: "build/evidence/missing.md" }],
      responseDeadline,
    }],
  });
  await assert.rejects(persistHumanReview(root, missingEvidenceReview),
    (error) => error instanceof HumanReviewStorageError && error.code === "human_review_evidence_missing");
  assert.throws(() => createHumanReviewRequest({
    policy,
    requestId: "outside-evidence",
    runId,
    createdBy: "master",
    createdAt,
    questions: [{
      questionId: "outside",
      action: "approve_architecture_baseline",
      prompt: "This evidence path escapes the project root.",
      evidenceRefs: [{ ...decisionEvidence, ref: "../outside.md" }],
      responseDeadline,
    }],
  }), (error) => error instanceof HumanReviewError && error.code === "human_review_evidence_invalid");
  await persistHumanReview(root, review);
  assert.equal((await readHumanReview(root, runId, review.review_id)).record.status, "open");
  await assert.rejects(getHumanReviewAuthorization(root, runId, review.review_id, "approve-architecture"),
    (error) => error instanceof HumanReviewStorageError && error.code === "human_review_approval_not_recorded");

  assert.throws(() => recordHumanReviewDecision(review, "approve-architecture", {
    policy,
    operationId: "unauthorized-architecture-approval",
    actor: "master",
    decision: "approve",
    reason: "Not authorized.",
    evidenceRefs: [decisionEvidence],
    occurredAt: "2026-11-21T17:10:00.000Z",
  }), (error) => error instanceof HumanReviewError && error.code === "authority_denied");
  assert.throws(() => recordHumanReviewDecision(review, "approve-architecture", {
    policy,
    operationId: "missing-approval-evidence",
    actor: "lucas",
    decision: "approve",
    reason: "Evidence is required.",
    occurredAt: "2026-11-21T17:10:00.000Z",
  }), (error) => error instanceof HumanReviewError && error.code === "human_review_approval_evidence_required");

  assert.throws(() => escalateHumanReviewQuestion(review, "record-homologation", {
    policy,
    operationId: "unauthorized-escalation-target",
    actor: "master",
    targetActor: "lucas",
    reason: "Wrong policy recipient.",
    evidenceRefs: [escalationEvidence],
    occurredAt: "2026-11-21T17:12:00.000Z",
  }), (error) => error instanceof HumanReviewError && error.code === "human_review_escalation_target_unauthorized");
  review = escalateHumanReviewQuestion(review, "record-homologation", {
    policy,
    operationId: "escalate-homologation",
    actor: "master",
    targetActor: "external_approver",
    reason: "External approval is required.",
    evidenceRefs: [escalationEvidence],
    occurredAt: "2026-11-21T17:12:00.000Z",
  });
  await persistHumanReview(root, review);
  assert.equal(review.questions[1].status, "escalated");
  assert.throws(() => recordHumanReviewDecision(review, "record-homologation", {
    policy,
    operationId: "wrong-escalation-recipient",
    actor: "lucas",
    decision: "approve",
    reason: "Wrong recipient.",
    evidenceRefs: [homologationEvidence],
    occurredAt: "2026-11-21T17:15:00.000Z",
  }), (error) => error instanceof HumanReviewError && error.code === "authority_denied");
  review = recordHumanReviewDecision(review, "record-homologation", {
    policy,
    operationId: "homologation-approved",
    actor: "external_approver",
    decision: "approve",
    reason: "Homologation passed.",
    evidenceRefs: [homologationEvidence],
    occurredAt: "2026-11-21T17:16:00.000Z",
  });

  review = recordHumanReviewDecision(review, "approve-architecture", {
    policy,
    operationId: "architecture-approved",
    actor: "lucas",
    decision: "approve",
    reason: "Architecture accepted.",
    evidenceRefs: [decisionEvidence],
    occurredAt: "2026-11-21T17:20:00.000Z",
  });
  await persistHumanReview(root, review);
  assert.equal((await getHumanReviewAuthorization(root, runId, review.review_id, "approve-architecture")).approved_by, "lucas");
  const idempotent = recordHumanReviewDecision(review, "approve-architecture", {
    policy,
    operationId: "architecture-approved",
    actor: "lucas",
    decision: "approve",
    reason: "Architecture accepted.",
    evidenceRefs: [decisionEvidence],
    occurredAt: "2026-11-21T17:20:00.000Z",
  });
  assert.equal(idempotent.state_sha256, review.state_sha256);
  assert.throws(() => recordHumanReviewDecision(review, "approve-architecture", {
    policy,
    operationId: "architecture-approved",
    actor: "lucas",
    decision: "reject",
    reason: "Conflicting operation.",
    evidenceRefs: [decisionEvidence],
    occurredAt: "2026-11-21T17:21:00.000Z",
  }), (error) => error instanceof HumanReviewError && error.code === "human_review_operation_id_conflict");

  review = recordHumanReviewDecision(review, "record-gmud", {
    policy,
    operationId: "gmud-request-info",
    actor: "external_approver",
    decision: "request_info",
    reason: "Attach the final change assessment.",
    occurredAt: "2026-11-21T17:25:00.000Z",
  });
  assert.equal(review.questions[2].status, "needs_input");
  review = recordHumanReviewDecision(review, "record-gmud", {
    policy,
    operationId: "gmud-approved",
    actor: "external_approver",
    decision: "approve",
    reason: "Change authorization recorded.",
    evidenceRefs: [gmudEvidence],
    occurredAt: "2026-11-21T17:30:00.000Z",
  });

  assert.throws(() => expireHumanReviewQuestion(review, "approval-times-out", {
    policy,
    operationId: "timeout-too-early",
    occurredAt: "2026-11-21T17:59:59.000Z",
  }), (error) => error instanceof HumanReviewError && error.code === "human_review_timeout_not_elapsed");
  review = expireHumanReviewQuestion(review, "approval-times-out", {
    policy,
    operationId: "architecture-timeout",
    occurredAt: responseDeadline,
  });
  await persistHumanReview(root, review);
  assert.equal(review.questions[3].status, "timed_out");
  assert.throws(() => recordHumanReviewDecision(review, "approval-times-out", {
    policy,
    operationId: "approve-after-timeout",
    actor: "lucas",
    decision: "approve",
    reason: "Too late.",
    evidenceRefs: [decisionEvidence],
    occurredAt: "2026-11-21T18:01:00.000Z",
  }), (error) => error instanceof HumanReviewError && error.code === "human_review_question_terminal");
  await assert.rejects(getHumanReviewAuthorization(root, runId, review.review_id, "approval-times-out"),
    (error) => error instanceof HumanReviewStorageError && error.code === "human_review_approval_not_recorded");
  assert.equal(review.status, "completed");
  const lateResponseReview = createHumanReviewRequest({
    policy,
    requestId: "late-response",
    runId,
    createdBy: "master",
    createdAt,
    questions: [questions[0]],
  });
  assert.throws(() => recordHumanReviewDecision(lateResponseReview, "approve-architecture", {
    policy,
    operationId: "late-approval-without-timeout",
    actor: "lucas",
    decision: "approve",
    reason: "A late response cannot approve.",
    evidenceRefs: [decisionEvidence],
    occurredAt: "2026-11-21T18:01:00.000Z",
  }), (error) => error instanceof HumanReviewError && error.code === "human_review_response_deadline_elapsed");
  assert.throws(() => createHumanReviewRequest({
    policy,
    requestId: "missing-assigned-scope",
    runId,
    createdBy: "master",
    createdAt,
    questions: [{
      questionId: "write-artifact",
      action: "write_assigned_artifact",
      prompt: "Write only the assigned artifact.",
      responseDeadline,
    }],
  }), (error) => error instanceof HumanReviewError && error.code === "human_review_question_invalid");
  let scopedReview = createHumanReviewRequest({
    policy,
    requestId: "assigned-scope",
    runId,
    createdBy: "master",
    createdAt,
    questions: [{
      questionId: "write-artifact",
      action: "write_assigned_artifact",
      prompt: "Write only the assigned artifact.",
      assignedScopeRef: "engineering/task-1",
      responseDeadline,
    }],
  });
  scopedReview = recordHumanReviewDecision(scopedReview, "write-artifact", {
    policy,
    operationId: "approve-assigned-write",
    actor: "master",
    decision: "approve",
    reason: "The assigned artifact scope is explicit.",
    occurredAt: "2026-11-21T17:40:00.000Z",
  });
  await persistHumanReview(root, scopedReview);
  assert.equal((await getHumanReviewAuthorization(root, runId, scopedReview.review_id, "write-artifact")).assigned_scope_ref,
    "engineering/task-1");
  await persistHumanReview(root, review);
  await assert.rejects(persistHumanReview(root, initialReview),
    (error) => error instanceof HumanReviewStorageError && error.code === "human_review_history_regressed");

  const saved = await readHumanReview(root, runId, review.review_id);
  const originalEvidence = await readFile(join(root, "build", "evidence", "architecture.md"));
  await writeFile(join(root, "build", "evidence", "architecture.md"), "tampered evidence\n");
  await assert.rejects(readHumanReview(root, runId, review.review_id),
    (error) => error instanceof HumanReviewStorageError && error.code === "human_review_evidence_hash_mismatch");
  await writeFile(join(root, "build", "evidence", "architecture.md"), originalEvidence);
  await writeFile(join(root, saved.ref), "{\"tampered\":true}\n");
  await assert.rejects(readHumanReview(root, runId, review.review_id),
    (error) => error instanceof HumanReviewError || error instanceof HumanReviewStorageError);

  const badPolicyRoot = join(root, "bad-policy");
  await mkdir(join(badPolicyRoot, "schemas", "v1"), { recursive: true });
  await writeFile(join(badPolicyRoot, "schemas", "v1", "authority-policy.json"), `${policyBytes.toString("utf8")} `);
  await assert.rejects(loadHumanReviewAuthorityPolicy(badPolicyRoot),
    (error) => error instanceof HumanReviewStorageError && error.code === "authority_policy_hash_mismatch");
  console.log("H3-08 grouped human review, authority, escalation, timeout, and persistence tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
