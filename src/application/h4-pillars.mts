import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";
import { composePipeline } from "./pipeline-composer.mts";

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

export class H4PillarError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "H4PillarError";
    this.code = code;
  }
}

function fail(code: string): never {
  throw new H4PillarError(code, code);
}
function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}
function text(value: unknown, code: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) fail(code);
}
function stringArray(value: unknown, code: string, nonEmpty = false): string[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0) ||
    value.some((item) => typeof item !== "string" || !item.trim()) ||
    new Set(value).size !== value.length) fail(code);
  return [...value] as string[];
}

export function validateH4SpecialistCatalog(registry: { list(): Array<Record<string, unknown>> }) {
  if (!registry || typeof registry.list !== "function") fail("h4_catalog_registry_invalid");
  const expected = [
    "master", "architecture-specialist", "engineering-specialist", "backlog-specialist",
    "development-specialist", "test-specialist", "qa-specialist", "review-specialist",
    "release-readiness-specialist",
  ];
  const roles = registry.list();
  const ids = roles.map((role) => role.roleId as string);
  if (expected.some((id) => !ids.includes(id)) || new Set(ids).size !== ids.length) {
    fail("h4_catalog_incomplete");
  }
  for (const role of roles) {
    if (!role.mission || !Array.isArray(role.allowedCapabilities) || role.allowedCapabilities.length === 0 ||
      !Array.isArray(role.outputContract) || role.outputContract.length === 0 ||
      !role.escalationPolicy || !role.writeScope) fail("h4_role_contract_invalid");
  }
  return Object.freeze({ schema_version: 1, role_ids: Object.freeze([...ids]), state: "catalog_complete" as const });
}

export function createArchitectureProposal({
  proposalId,
  problem,
  criteria,
  alternatives,
  evidenceRefs,
}: {
  proposalId: string;
  problem: string;
  criteria: string[];
  alternatives: Array<{ name: string; pros: string[]; cons: string[]; risks: string[] }>;
  evidenceRefs: string[];
}) {
  if (!idPattern.test(proposalId)) fail("h4_architecture_identity_invalid");
  text(problem, "h4_architecture_problem_required");
  stringArray(criteria, "h4_architecture_criteria_invalid", true);
  stringArray(evidenceRefs, "h4_architecture_evidence_invalid", true);
  if (!Array.isArray(alternatives) || alternatives.length < 2) fail("h4_architecture_alternatives_insufficient");
  for (const alternative of alternatives) {
    if (!alternative || typeof alternative.name !== "string" || !alternative.name.trim()) fail("h4_architecture_alternative_invalid");
    stringArray(alternative.pros, "h4_architecture_pros_invalid");
    stringArray(alternative.cons, "h4_architecture_cons_invalid");
    stringArray(alternative.risks, "h4_architecture_risks_invalid");
  }
  const body = {
    schema_version: 1,
    proposal_id: proposalId,
    status: "needs_lucas_approval" as const,
    problem: problem.trim(),
    criteria: [...criteria],
    alternatives,
    evidence_refs: [...evidenceRefs],
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function approveArchitectureBaseline(proposal: Record<string, unknown>, actor: string) {
  if (actor !== "lucas") fail("h4_architecture_authority_denied");
  if (!proposal || proposal.status !== "needs_lucas_approval") fail("h4_architecture_not_approvable");
  const body = { ...proposal, status: "approved_baseline", approved_by: "lucas" };
  delete (body as Record<string, unknown>).state_sha256;
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createArchitecturePipeline({
  requestId,
  runId,
  registry,
}: {
  requestId: string;
  runId: string;
  registry: { get(roleId: string): Record<string, unknown> | null };
}) {
  if (!idPattern.test(requestId) || !idPattern.test(runId)) fail("h4_architecture_pipeline_identity_invalid");
  const stageCatalog = [
    {
      schema_version: 1, stage_id: "architecture.discover", version: "1.0.0", pillar: "architecture",
      purpose: "Discover problem constraints and evidence", executor_kind: "agent",
      agent_roles: ["architecture-specialist"], depends_on: [], inputs: ["problem"],
      outputs: ["architecture_evidence"], completion_policy: "Evidence and unknowns are explicit",
      failure_policy: "Stop and report", retry_policy: "Retry with new evidence",
    },
    {
      schema_version: 1, stage_id: "architecture.propose", version: "1.0.0", pillar: "architecture",
      purpose: "Compare proportional alternatives", executor_kind: "agent",
      agent_roles: ["architecture-specialist"], depends_on: ["architecture.discover"], inputs: ["architecture_evidence"],
      outputs: ["architecture_proposal"], completion_policy: "Alternatives and risks are explicit",
      failure_policy: "Stop and report", retry_policy: "Retry with new evidence",
    },
    {
      schema_version: 1, stage_id: "architecture.approve", version: "1.0.0", pillar: "architecture",
      purpose: "Request Lucas approval of the architecture baseline", executor_kind: "agent",
      agent_roles: ["master"], depends_on: ["architecture.propose"], inputs: ["architecture_proposal"],
      outputs: ["approved_architecture_baseline"], completion_policy: "Only Lucas approval can complete",
      failure_policy: "Keep baseline pending", retry_policy: "Wait for human response",
    },
  ];
  return composePipeline({
    request: {
      requestId,
      runId,
      objective: "Discover, propose, and obtain approval for an architecture baseline.",
      requiredStageIds: ["architecture.approve"],
      inputs: ["problem"],
      requiredOutputs: ["approved_architecture_baseline"],
      terminalConditions: ["Lucas approves or the request remains pending"],
      provenanceSources: ["h4-02:architecture-pipeline"],
    },
    registry,
    stageCatalog,
  });
}

export function createAsIsBaseline({
  baselineId,
  observedArchitecture,
  limitations,
  evidenceRefs,
}: {
  baselineId: string;
  observedArchitecture: string;
  limitations: string[];
  evidenceRefs: string[];
}) {
  if (!idPattern.test(baselineId)) fail("h4_asis_identity_invalid");
  text(observedArchitecture, "h4_asis_architecture_required");
  stringArray(limitations, "h4_asis_limitations_invalid");
  stringArray(evidenceRefs, "h4_asis_evidence_invalid", true);
  const body = {
    schema_version: 1,
    baseline_id: baselineId,
    mode: "analysis_only",
    observed_architecture: observedArchitecture.trim(),
    limitations: [...limitations],
    evidence_refs: [...evidenceRefs],
    mutations_allowed: false,
    status: "waiting_for_request",
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function checkEngineeringCompatibility({
  baseline,
  proposedContracts,
  conflicts,
}: {
  baseline: Record<string, unknown>;
  proposedContracts: string[];
  conflicts: string[];
}) {
  if (!baseline || baseline.status !== "approved_baseline") fail("h4_engineering_requires_approved_baseline");
  const contracts = stringArray(proposedContracts, "h4_engineering_contracts_invalid", true);
  const conflictList = stringArray(conflicts, "h4_engineering_conflicts_invalid");
  const body = {
    schema_version: 1,
    status: conflictList.length ? "needs_architectural_resolution" : "compatible",
    proposed_contracts: contracts,
    conflicts: conflictList,
    escalation: conflictList.length ? ["development-specialist", "engineering-specialist", "architecture-specialist"] : [],
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function proposeArchitectureReopen({
  proposalId,
  severeProblem,
  proof,
  attempts,
  solution,
  evidenceRefs,
}: {
  proposalId: string;
  severeProblem: string;
  proof: string;
  attempts: string[];
  solution: string;
  evidenceRefs: string[];
}) {
  if (!idPattern.test(proposalId)) fail("h4_reopen_identity_invalid");
  text(severeProblem, "h4_reopen_problem_required");
  text(proof, "h4_reopen_proof_required");
  text(solution, "h4_reopen_solution_required");
  stringArray(attempts, "h4_reopen_attempts_invalid", true);
  stringArray(evidenceRefs, "h4_reopen_evidence_invalid", true);
  const body = {
    schema_version: 1,
    proposal_id: proposalId,
    severe_problem: severeProblem.trim(),
    proof: proof.trim(),
    attempts: [...attempts],
    solution: solution.trim(),
    evidence_refs: [...evidenceRefs],
    status: "review_required",
    authorized_by: null,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function authorizeArchitectureReopen(proposal: Record<string, unknown>, actor: string) {
  if (actor !== "lucas") fail("h4_reopen_authority_denied");
  if (!proposal || proposal.status !== "review_required") fail("h4_reopen_not_reviewable");
  const body = { ...proposal, status: "approved_reopen", authorized_by: "lucas" };
  delete (body as Record<string, unknown>).state_sha256;
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createBacklogHierarchy({
  epicId,
  title,
  need,
  architectureBaselineRef,
  acceptance,
  features,
}: {
  epicId: string;
  title: string;
  need: string;
  architectureBaselineRef: string;
  acceptance: string[];
  features: Array<{ featureId: string; stories: Array<{ storyId: string; tasks: string[] }> }>;
}) {
  if (!idPattern.test(epicId) || typeof title !== "string" || !title.trim() ||
    typeof need !== "string" || !need.trim() || typeof architectureBaselineRef !== "string" || !architectureBaselineRef.trim()) {
    fail("h4_backlog_identity_invalid");
  }
  stringArray(acceptance, "h4_backlog_acceptance_invalid", true);
  if (!Array.isArray(features) || features.length === 0) fail("h4_backlog_features_invalid");
  for (const feature of features) {
    if (!feature || !idPattern.test(feature.featureId) || !Array.isArray(feature.stories) || feature.stories.length === 0) fail("h4_backlog_feature_invalid");
    for (const story of feature.stories) {
      if (!story || !idPattern.test(story.storyId) || !Array.isArray(story.tasks) || story.tasks.length === 0 ||
        story.tasks.some((task) => typeof task !== "string" || !task.trim())) fail("h4_backlog_story_invalid");
    }
  }
  const body = {
    schema_version: 1,
    epic_id: epicId,
    title: title.trim(),
    need: need.trim(),
    architecture_baseline_ref: architectureBaselineRef,
    acceptance: [...acceptance],
    features,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createTDDUnit({
  unitId,
  backlogRef,
  failingTestRefs,
  implementationRefs,
  testRefs,
}: {
  unitId: string;
  backlogRef: string;
  failingTestRefs: string[];
  implementationRefs: string[];
  testRefs: string[];
}) {
  if (!idPattern.test(unitId) || typeof backlogRef !== "string" || !backlogRef.trim()) fail("h4_tdd_identity_invalid");
  const failing = stringArray(failingTestRefs, "h4_tdd_failing_tests_invalid", true);
  const implementation = stringArray(implementationRefs, "h4_tdd_implementation_invalid");
  const tests = stringArray(testRefs, "h4_tdd_tests_invalid");
  const body = {
    schema_version: 1,
    unit_id: unitId,
    backlog_ref: backlogRef,
    failing_test_first: true,
    failing_test_refs: failing,
    implementation_refs: implementation,
    test_refs: tests,
    status: implementation.length && tests.length ? "implemented_and_tested" : "test_red",
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createIndependentReview({
  reviewId,
  implementerRole,
  reviewRole,
  changeRefs,
  evidenceRefs,
  blockingFindings,
}: {
  reviewId: string;
  implementerRole: string;
  reviewRole: string;
  changeRefs: string[];
  evidenceRefs: string[];
  blockingFindings: string[];
}) {
  if (!idPattern.test(reviewId) || implementerRole !== "development-specialist" || reviewRole !== "review-specialist") {
    fail("h4_review_identity_invalid");
  }
  stringArray(changeRefs, "h4_review_changes_invalid", true);
  stringArray(evidenceRefs, "h4_review_evidence_invalid", true);
  const findings = stringArray(blockingFindings, "h4_review_findings_invalid");
  const body = {
    schema_version: 1,
    review_id: reviewId,
    implementer_role: implementerRole,
    review_role: reviewRole,
    change_refs: [...changeRefs],
    evidence_refs: [...evidenceRefs],
    blocking_findings: findings,
    status: findings.length ? "changes_required" : "approved",
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createIndependentQA({
  qaId,
  implementerRole,
  qaRole,
  unitId,
  evidenceRefs,
  integrationPassed,
  e2ePassed,
  blockingFindings,
}: {
  qaId: string;
  implementerRole: string;
  qaRole: string;
  unitId: string;
  evidenceRefs: string[];
  integrationPassed: boolean;
  e2ePassed: boolean;
  blockingFindings: string[];
}) {
  if (!idPattern.test(qaId) || !idPattern.test(unitId) ||
    implementerRole !== "development-specialist" || qaRole !== "qa-specialist") {
    fail("h4_qa_identity_invalid");
  }
  stringArray(evidenceRefs, "h4_qa_evidence_invalid", true);
  const findings = stringArray(blockingFindings, "h4_qa_findings_invalid");
  if (typeof integrationPassed !== "boolean" || typeof e2ePassed !== "boolean") fail("h4_qa_status_invalid");
  const body = {
    schema_version: 1,
    qa_id: qaId,
    unit_id: unitId,
    implementer_role: implementerRole,
    qa_role: qaRole,
    evidence_refs: [...evidenceRefs],
    integration_passed: integrationPassed,
    e2e_passed: e2ePassed,
    blocking_findings: findings,
    status: findings.length || !integrationPassed || !e2ePassed ? "retest_required" : "passed",
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createHomologationPackage({
  packageId,
  unitId,
  evidenceRefs,
  commits,
}: {
  packageId: string;
  unitId: string;
  evidenceRefs: string[];
  commits: string[];
}) {
  if (!idPattern.test(packageId) || !idPattern.test(unitId)) fail("h4_homologation_identity_invalid");
  stringArray(evidenceRefs, "h4_homologation_evidence_invalid", true);
  stringArray(commits, "h4_homologation_commits_invalid", true);
  const body = {
    schema_version: 1,
    package_id: packageId,
    unit_id: unitId,
    evidence_refs: [...evidenceRefs],
    commits: [...commits],
    status: "ready",
    gmud_status: "not_requested",
    production_deployment_performed: false,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function recordHomologationApproval(
  packageRecord: Record<string, unknown>,
  actor: string,
) {
  if (actor !== "external_approver") fail("h4_homologation_authority_denied");
  if (!packageRecord || packageRecord.status !== "ready") fail("h4_homologation_not_ready");
  const body = { ...packageRecord, status: "approved", homologated_by: actor };
  delete (body as Record<string, unknown>).state_sha256;
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function recordGMUDAuthorization(
  packageRecord: Record<string, unknown>,
  actor: string,
) {
  if (actor !== "external_approver") fail("h4_gmud_authority_denied");
  if (!packageRecord || packageRecord.status !== "approved") fail("h4_gmud_requires_homologation");
  const body = { ...packageRecord, gmud_status: "authorized_post_homologation", gmud_authorized_by: actor };
  delete (body as Record<string, unknown>).state_sha256;
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function selectNextScope({
  unit,
  backlog,
  candidates,
  actor,
}: {
  unit: Record<string, unknown>;
  backlog: Record<string, unknown>;
  candidates: string[];
  actor: string;
}) {
  if (actor !== "lucas") fail("h4_next_scope_authority_denied");
  if (!unit || unit.status !== "implemented_and_tested") fail("h4_next_scope_unit_not_closed");
  if (!backlog || typeof backlog.epic_id !== "string") fail("h4_next_scope_backlog_invalid");
  const choices = stringArray(candidates, "h4_next_scope_candidates_invalid", true);
  const body = {
    schema_version: 1,
    status: "waiting_for_lucas_selection",
    completed_unit_id: unit.unit_id,
    epic_id: backlog.epic_id,
    candidates: choices,
    selected_scope: null,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}
