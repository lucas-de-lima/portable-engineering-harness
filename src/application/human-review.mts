import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";

export const RELEASE_1_AUTHORITY_POLICY_SHA256 = "2850ff30aaaf7c9f0c6441e8533835f96c80f861d848cbf015b270ffa6914d2b";

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const sha256Pattern = /^[a-f0-9]{64}$/;
const verifiedPolicies = new WeakSet<object>();

export class HumanReviewError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "HumanReviewError";
    this.code = code;
  }
}

function validProjectRef(value: string): boolean {
  return value.trim() === value && value.length > 0 && !value.includes("\\") &&
    !value.startsWith("/") && !/^[A-Za-z]:/.test(value) &&
    !value.split("/").some((part) => part === "." || part === "..");
}

export interface AuthorityPolicy {
  schema_version: 1;
  policy_id: string;
  actors: string[];
  rules: Array<{
    action: string;
    allowed: string[];
    requires_evidence?: boolean;
    requires_assigned_scope?: boolean;
  }>;
  enforcement: {
    policy_engine: string;
    prompt_is_not_enforcement: boolean;
    denial_code: string;
  };
}

export interface VerifiedAuthorityPolicy {
  policy: AuthorityPolicy;
  sha256: string;
}

export interface HumanReviewEvidenceRef {
  name: string;
  ref: string;
  sha256: string;
}

export type HumanReviewQuestionStatus =
  | "pending"
  | "needs_input"
  | "escalated"
  | "approved"
  | "rejected"
  | "timed_out";

export interface HumanReviewQuestion {
  question_id: string;
  action: string;
  prompt: string;
  context_refs: string[];
  evidence_refs: HumanReviewEvidenceRef[];
  eligible_deciders: string[];
  requires_evidence: boolean;
  requires_assigned_scope: boolean;
  assigned_scope_ref: string | null;
  response_deadline: string;
  status: HumanReviewQuestionStatus;
  escalated_to: string | null;
}

export interface HumanReviewTransition {
  operation_id: string;
  question_id: string;
  event_type: "decision" | "escalation" | "timeout";
  actor: string;
  occurred_at: string;
  decision: "approve" | "reject" | "request_info" | null;
  reason: string;
  evidence_refs: HumanReviewEvidenceRef[];
  target_actor: string | null;
  command_sha256: string;
}

export interface HumanReviewRecord {
  schema_version: 1;
  review_id: string;
  run_id: string;
  created_by: string;
  authority_policy_id: string;
  authority_policy_sha256: string;
  status: "open" | "completed";
  revision: number;
  created_at: string;
  updated_at: string;
  questions: HumanReviewQuestion[];
  history: HumanReviewTransition[];
  state_sha256: string;
}

function fail(code: string): never {
  throw new HumanReviewError(code, code);
}

function digest(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

function validatePolicy(value: unknown): asserts value is AuthorityPolicy {
  if (!value || typeof value !== "object") fail("authority_policy_invalid");
  const policy = value as Record<string, unknown>;
  if (policy.schema_version !== 1 || policy.policy_id !== "release-1-authority-policy" ||
    !Array.isArray(policy.actors) || policy.actors.length === 0 ||
    policy.actors.some((actor) => typeof actor !== "string" || !idPattern.test(actor)) ||
    new Set(policy.actors).size !== policy.actors.length ||
    !Array.isArray(policy.rules) || !policy.enforcement || typeof policy.enforcement !== "object") {
    fail("authority_policy_invalid");
  }
  const actions = new Set<string>();
  for (const rule of policy.rules as Array<Record<string, unknown>>) {
    if (typeof rule.action !== "string" || !idPattern.test(rule.action) || actions.has(rule.action) ||
      !Array.isArray(rule.allowed) || rule.allowed.some((actor) => !policy.actors.includes(actor)) ||
      new Set(rule.allowed).size !== rule.allowed.length ||
      (rule.requires_evidence !== undefined && typeof rule.requires_evidence !== "boolean") ||
      (rule.requires_assigned_scope !== undefined && typeof rule.requires_assigned_scope !== "boolean")) {
      fail("authority_policy_invalid");
    }
    actions.add(rule.action);
  }
  const ruleFor = (action: string) => (policy.rules as Array<Record<string, unknown>>).find((rule) => rule.action === action);
  if ((ruleFor("approve_architecture_baseline")?.allowed as string[] | undefined)?.join() !== "lucas" ||
    (ruleFor("record_homologation")?.allowed as string[] | undefined)?.join() !== "external_approver" ||
    (ruleFor("record_gmud_authorization")?.allowed as string[] | undefined)?.join() !== "external_approver" ||
    (ruleFor("deploy_production")?.allowed as string[] | undefined)?.length !== 0) {
    fail("authority_policy_invariant_violation");
  }
}

export function parseVerifiedAuthorityPolicy(bytes: Uint8Array): VerifiedAuthorityPolicy {
  const actualHash = createHash("sha256").update(bytes).digest("hex");
  if (actualHash !== RELEASE_1_AUTHORITY_POLICY_SHA256) fail("authority_policy_hash_mismatch");
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    fail("authority_policy_invalid_json");
  }
  validatePolicy(parsed);
  const verified = Object.freeze({
    policy: deepFreeze(parsed),
    sha256: actualHash,
  }) as VerifiedAuthorityPolicy;
  verifiedPolicies.add(verified);
  return verified;
}

function requireVerifiedPolicy(policy: VerifiedAuthorityPolicy): AuthorityPolicy {
  if (!policy || !verifiedPolicies.has(policy) || policy.sha256 !== RELEASE_1_AUTHORITY_POLICY_SHA256) {
    fail("authority_policy_unverified");
  }
  return policy.policy;
}

function authorityRule(policy: AuthorityPolicy, action: string) {
  const rule = policy.rules.find((candidate) => candidate.action === action);
  if (!rule) fail("authority_action_unknown");
  if (rule.allowed.length === 0) fail("authority_denied");
  return rule;
}

function validateEvidenceRefs(value: unknown): HumanReviewEvidenceRef[] {
  if (!Array.isArray(value)) fail("human_review_evidence_invalid");
  const refs = value as Array<Record<string, unknown>>;
  if (refs.some((ref) => !ref || typeof ref.name !== "string" || !ref.name.trim() ||
    typeof ref.ref !== "string" || !validProjectRef(ref.ref) || !sha256Pattern.test(ref.sha256 as string)) ||
    new Set(refs.map((ref) => ref.ref)).size !== refs.length) {
    fail("human_review_evidence_invalid");
  }
  return refs.map((ref) => ({ name: ref.name as string, ref: ref.ref as string, sha256: ref.sha256 as string }));
}

function withStateHash(value: Omit<HumanReviewRecord, "state_sha256"> | HumanReviewRecord): HumanReviewRecord {
  const { state_sha256: _priorHash, ...body } = value as HumanReviewRecord;
  return { ...body, state_sha256: digest(body) };
}

function reviewStatus(questions: HumanReviewQuestion[]): HumanReviewRecord["status"] {
  return questions.every((question) => ["approved", "rejected", "timed_out"].includes(question.status))
    ? "completed"
    : "open";
}

export function createHumanReviewRequest({
  policy: verifiedPolicy,
  requestId,
  runId,
  createdBy,
  questions,
  createdAt = new Date().toISOString(),
}: {
  policy: VerifiedAuthorityPolicy;
  requestId: string;
  runId: string;
  createdBy: string;
  questions: Array<{
    questionId: string;
    action: string;
    prompt: string;
    contextRefs?: string[];
    evidenceRefs?: HumanReviewEvidenceRef[];
    assignedScopeRef?: string;
    responseDeadline: string;
  }>;
  createdAt?: string;
}): HumanReviewRecord {
  const policy = requireVerifiedPolicy(verifiedPolicy);
  if (typeof requestId !== "string" || !idPattern.test(requestId) ||
    typeof runId !== "string" || !idPattern.test(runId) ||
    typeof createdBy !== "string" || !policy.actors.includes(createdBy) ||
    !validDate(createdAt) || !Array.isArray(questions) || questions.length === 0) {
    fail("human_review_request_invalid");
  }
  const questionIds = new Set<string>();
  const normalizedQuestions = questions.map((input): HumanReviewQuestion => {
    const rule = authorityRule(policy, input.action);
    const evidenceRefs = validateEvidenceRefs(input.evidenceRefs ?? []);
    const contextRefs = input.contextRefs ?? [];
    if (typeof input.questionId !== "string" || !idPattern.test(input.questionId) || questionIds.has(input.questionId) ||
      typeof input.prompt !== "string" || !input.prompt.trim() ||
      !Array.isArray(contextRefs) || contextRefs.some((ref) => typeof ref !== "string" || !ref.trim()) ||
      !validDate(input.responseDeadline) || Date.parse(input.responseDeadline) <= Date.parse(createdAt) ||
      (input.assignedScopeRef !== undefined && (typeof input.assignedScopeRef !== "string" || !validProjectRef(input.assignedScopeRef))) ||
      (rule.requires_evidence === true && evidenceRefs.length === 0) ||
      (rule.requires_assigned_scope === true && !input.assignedScopeRef?.trim())) {
      fail("human_review_question_invalid");
    }
    questionIds.add(input.questionId);
    return {
      question_id: input.questionId,
      action: input.action,
      prompt: input.prompt.trim(),
      context_refs: [...new Set(contextRefs)],
      evidence_refs: evidenceRefs,
      eligible_deciders: [...rule.allowed],
      requires_evidence: rule.requires_evidence === true,
      requires_assigned_scope: rule.requires_assigned_scope === true,
      assigned_scope_ref: input.assignedScopeRef?.trim() ?? null,
      response_deadline: input.responseDeadline,
      status: "pending",
      escalated_to: null,
    };
  });
  const record = withStateHash({
    schema_version: 1,
    review_id: `review-${requestId}`,
    run_id: runId,
    created_by: createdBy,
    authority_policy_id: policy.policy_id,
    authority_policy_sha256: verifiedPolicy.sha256,
    status: "open",
    revision: 0,
    created_at: createdAt,
    updated_at: createdAt,
    questions: normalizedQuestions,
    history: [],
  });
  validateHumanReview(record, verifiedPolicy);
  return record;
}

export function validateHumanReview(value: unknown, verifiedPolicy: VerifiedAuthorityPolicy): asserts value is HumanReviewRecord {
  const policy = requireVerifiedPolicy(verifiedPolicy);
  if (!value || typeof value !== "object") fail("human_review_record_invalid");
  const record = value as Record<string, unknown>;
  if (record.schema_version !== 1 || typeof record.review_id !== "string" ||
    !/^review-[A-Za-z0-9][A-Za-z0-9._-]*$/.test(record.review_id) ||
    typeof record.run_id !== "string" || !idPattern.test(record.run_id) ||
    typeof record.created_by !== "string" || !policy.actors.includes(record.created_by) ||
    record.authority_policy_id !== policy.policy_id || record.authority_policy_sha256 !== verifiedPolicy.sha256 ||
    !["open", "completed"].includes(record.status as string) ||
    !Number.isInteger(record.revision) || !validDate(record.created_at) || !validDate(record.updated_at) ||
    !Array.isArray(record.questions) || record.questions.length === 0 || !Array.isArray(record.history) ||
    record.revision !== record.history.length || !sha256Pattern.test(record.state_sha256 as string)) {
    fail("human_review_record_invalid");
  }
  const questions = record.questions as Array<Record<string, unknown>>;
  const ids = questions.map((question) => question.question_id);
  if (new Set(ids).size !== ids.length) fail("human_review_question_duplicate");
  for (const question of questions) {
    const rule = authorityRule(policy, question.action as string);
    if (typeof question.question_id !== "string" || !idPattern.test(question.question_id) ||
      typeof question.prompt !== "string" || !question.prompt.trim() ||
      !Array.isArray(question.context_refs) || question.context_refs.some((ref) => typeof ref !== "string" || !validProjectRef(ref)) ||
      !Array.isArray(question.evidence_refs) ||
      !Array.isArray(question.eligible_deciders) || canonicalJson(question.eligible_deciders) !== canonicalJson(rule.allowed) ||
      question.requires_evidence !== (rule.requires_evidence === true) ||
      (question.requires_evidence && question.evidence_refs.length === 0) ||
      question.requires_assigned_scope !== (rule.requires_assigned_scope === true) ||
      (question.requires_assigned_scope && (typeof question.assigned_scope_ref !== "string" || !validProjectRef(question.assigned_scope_ref))) ||
      !validDate(question.response_deadline) ||
      !["pending", "needs_input", "escalated", "approved", "rejected", "timed_out"].includes(question.status as string) ||
      !(question.escalated_to === null || (typeof question.escalated_to === "string" && rule.allowed.includes(question.escalated_to)))) {
      fail("human_review_question_invalid");
    }
    validateEvidenceRefs(question.evidence_refs);
  }
  const history = record.history as Array<Record<string, unknown>>;
  const operationIds = new Set<string>();
  const statusByQuestion = new Map<string, HumanReviewQuestionStatus>();
  const escalationByQuestion = new Map<string, string | null>();
  let priorTimestamp = Date.parse(record.created_at as string);
  for (const entry of history) {
    if (typeof entry.operation_id !== "string" || !idPattern.test(entry.operation_id) ||
      operationIds.has(entry.operation_id) || !ids.includes(entry.question_id) ||
      !["decision", "escalation", "timeout"].includes(entry.event_type as string) ||
      typeof entry.actor !== "string" || !policy.actors.includes(entry.actor) ||
      !validDate(entry.occurred_at) || typeof entry.reason !== "string" ||
      !Array.isArray(entry.evidence_refs) || !sha256Pattern.test(entry.command_sha256 as string) ||
      !(entry.target_actor === null || (typeof entry.target_actor === "string" && policy.actors.includes(entry.target_actor))) ||
      !(entry.decision === null || ["approve", "reject", "request_info"].includes(entry.decision as string))) {
      fail("human_review_history_invalid");
    }
    const question = questions.find((item) => item.question_id === entry.question_id)!;
    const rule = authorityRule(policy, question.action as string);
    const currentStatus = statusByQuestion.get(entry.question_id as string) ?? "pending";
    if (["approved", "rejected", "timed_out"].includes(currentStatus)) {
      fail("human_review_history_after_terminal");
    }
    const commandHash = digest({
      question_id: entry.question_id,
      event_type: entry.event_type,
      actor: entry.actor,
      decision: entry.decision,
      reason: entry.reason,
      evidence_refs: entry.evidence_refs,
      target_actor: entry.target_actor,
    });
    if (entry.command_sha256 !== commandHash || !entry.reason.trim() ||
      Date.parse(entry.occurred_at as string) < priorTimestamp) {
      fail("human_review_history_invalid");
    }
    if (entry.event_type === "decision" &&
      (!rule.allowed.includes(entry.actor as string) || entry.target_actor !== null ||
        !["approve", "reject", "request_info"].includes(entry.decision as string) ||
        (question.requires_evidence && entry.decision === "approve" && entry.evidence_refs.length === 0) ||
        Date.parse(entry.occurred_at as string) >= Date.parse(question.response_deadline as string) ||
        (escalationByQuestion.get(entry.question_id as string) &&
          escalationByQuestion.get(entry.question_id as string) !== entry.actor))) {
      fail("authority_denied");
    }
    if (entry.event_type === "escalation" &&
      (entry.decision !== null || typeof entry.target_actor !== "string" ||
        !rule.allowed.includes(entry.target_actor) || entry.evidence_refs.length === 0 ||
        Date.parse(entry.occurred_at as string) >= Date.parse(question.response_deadline as string))) {
      fail("human_review_history_invalid");
    }
    if (entry.event_type === "timeout" &&
      (entry.actor !== "deterministic_helper" || entry.decision !== null || entry.target_actor !== null ||
        entry.evidence_refs.length !== 0 || entry.reason !== "response_deadline_elapsed" ||
        Date.parse(entry.occurred_at as string) < Date.parse(question.response_deadline as string))) {
      fail("human_review_history_invalid");
    }
    validateEvidenceRefs(entry.evidence_refs);
    operationIds.add(entry.operation_id as string);
    const nextStatus: HumanReviewQuestionStatus = entry.event_type === "timeout" ? "timed_out"
      : entry.event_type === "escalation" ? "escalated"
        : entry.decision === "approve" ? "approved"
          : entry.decision === "reject" ? "rejected" : "needs_input";
    statusByQuestion.set(entry.question_id as string, nextStatus);
    escalationByQuestion.set(entry.question_id as string,
      entry.event_type === "escalation" ? entry.target_actor as string : null);
    priorTimestamp = Date.parse(entry.occurred_at as string);
  }
  for (const question of questions) {
    const expectedStatus = statusByQuestion.get(question.question_id as string) ?? "pending";
    const expectedEscalation = escalationByQuestion.get(question.question_id as string) ?? null;
    if (question.status !== expectedStatus || question.escalated_to !== expectedEscalation) {
      fail("human_review_history_state_conflict");
    }
  }
  const expectedUpdatedAt = history.length ? history[history.length - 1].occurred_at : record.created_at;
  if (record.updated_at !== expectedUpdatedAt) fail("human_review_timestamp_conflict");
  const { state_sha256: _stateHash, ...state } = record;
  if (record.state_sha256 !== digest(state) || record.status !== reviewStatus(questions as unknown as HumanReviewQuestion[])) {
    fail("human_review_state_hash_mismatch");
  }
}

function applyOperation(
  record: HumanReviewRecord,
  policy: VerifiedAuthorityPolicy,
  operation: Omit<HumanReviewTransition, "command_sha256" | "occurred_at"> & { occurredAt?: string },
  nextStatus: HumanReviewQuestionStatus,
): HumanReviewRecord {
  validateHumanReview(record, policy);
  const question = record.questions.find((item) => item.question_id === operation.question_id);
  if (!question) fail("human_review_question_unknown");
  const command = {
    question_id: operation.question_id,
    event_type: operation.event_type,
    actor: operation.actor,
    decision: operation.decision,
    reason: operation.reason,
    evidence_refs: operation.evidence_refs,
    target_actor: operation.target_actor,
  };
  const commandHash = digest(command);
  const prior = record.history.find((entry) => entry.operation_id === operation.operation_id);
  if (prior) {
    if (prior.command_sha256 !== commandHash) fail("human_review_operation_id_conflict");
    return record;
  }
  const operationAt = operation.occurredAt ?? new Date().toISOString();
  if (typeof operation.operation_id !== "string" || !idPattern.test(operation.operation_id) ||
    !policy.policy.actors.includes(operation.actor) || !validDate(operationAt)) {
    fail("human_review_operation_invalid");
  }
  if (["approved", "rejected", "timed_out"].includes(question.status)) fail("human_review_question_terminal");
  if (operation.event_type !== "timeout" && Date.parse(operationAt) >= Date.parse(question.response_deadline)) {
    fail("human_review_response_deadline_elapsed");
  }
  const rule = authorityRule(policy.policy, question.action);
  if (operation.event_type === "decision" && !rule.allowed.includes(operation.actor)) fail("authority_denied");
  if (question.escalated_to && operation.event_type === "decision" && operation.actor !== question.escalated_to) {
    fail("human_review_escalation_recipient_required");
  }
  const historyEntry: HumanReviewTransition = {
    ...operation,
    occurred_at: operationAt,
    command_sha256: commandHash,
  };
  delete (historyEntry as HumanReviewTransition & { occurredAt?: string }).occurredAt;
  const questions = record.questions.map((item) => item.question_id === question.question_id
    ? { ...item, status: nextStatus, escalated_to: operation.event_type === "escalation" ? operation.target_actor : null }
    : item);
  return withStateHash({
    ...record,
    status: reviewStatus(questions),
    revision: record.revision + 1,
    updated_at: historyEntry.occurred_at,
    questions,
    history: [...record.history, historyEntry],
  });
}

export function recordHumanReviewDecision(
  record: HumanReviewRecord,
  questionId: string,
  {
    policy,
    operationId,
    actor,
    decision,
    reason,
    evidenceRefs = [],
    occurredAt,
  }: {
    policy: VerifiedAuthorityPolicy;
    operationId: string;
    actor: string;
    decision: "approve" | "reject" | "request_info";
    reason: string;
    evidenceRefs?: HumanReviewEvidenceRef[];
    occurredAt?: string;
  },
): HumanReviewRecord {
  const question = record.questions.find((item) => item.question_id === questionId);
  if (!question) fail("human_review_question_unknown");
  if (typeof reason !== "string" || !reason.trim()) fail("human_review_reason_required");
  const refs = validateEvidenceRefs(evidenceRefs);
  if (decision === "approve" && question.requires_evidence && refs.length === 0) fail("human_review_approval_evidence_required");
  if (!["approve", "reject", "request_info"].includes(decision)) fail("human_review_decision_invalid");
  return applyOperation(record, policy, {
    operation_id: operationId,
    question_id: questionId,
    event_type: "decision",
    actor,
    decision,
    reason: reason.trim(),
    evidence_refs: refs,
    target_actor: null,
    occurredAt,
  }, decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "needs_input");
}

export function escalateHumanReviewQuestion(
  record: HumanReviewRecord,
  questionId: string,
  {
    policy,
    operationId,
    actor,
    targetActor,
    reason,
    evidenceRefs,
    occurredAt,
  }: {
    policy: VerifiedAuthorityPolicy;
    operationId: string;
    actor: string;
    targetActor: string;
    reason: string;
    evidenceRefs: HumanReviewEvidenceRef[];
    occurredAt?: string;
  },
): HumanReviewRecord {
  const question = record.questions.find((item) => item.question_id === questionId);
  if (!question) fail("human_review_question_unknown");
  if (!question.eligible_deciders.includes(targetActor)) fail("human_review_escalation_target_unauthorized");
  const refs = validateEvidenceRefs(evidenceRefs);
  if (typeof reason !== "string" || !reason.trim() || refs.length === 0) fail("human_review_escalation_evidence_required");
  return applyOperation(record, policy, {
    operation_id: operationId,
    question_id: questionId,
    event_type: "escalation",
    actor,
    decision: null,
    reason: reason.trim(),
    evidence_refs: refs,
    target_actor: targetActor,
    occurredAt,
  }, "escalated");
}

export function expireHumanReviewQuestion(
  record: HumanReviewRecord,
  questionId: string,
  {
    policy,
    operationId,
    occurredAt = new Date().toISOString(),
  }: {
    policy: VerifiedAuthorityPolicy;
    operationId: string;
    occurredAt?: string;
  },
): HumanReviewRecord {
  const question = record.questions.find((item) => item.question_id === questionId);
  if (!question) fail("human_review_question_unknown");
  if (!validDate(occurredAt) || Date.parse(occurredAt) < Date.parse(question.response_deadline)) {
    fail("human_review_timeout_not_elapsed");
  }
  return applyOperation(record, policy, {
    operation_id: operationId,
    question_id: questionId,
    event_type: "timeout",
    actor: "deterministic_helper",
    decision: null,
    reason: "response_deadline_elapsed",
    evidence_refs: [],
    target_actor: null,
    occurredAt,
  }, "timed_out");
}
