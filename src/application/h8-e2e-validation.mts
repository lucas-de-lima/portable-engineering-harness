import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export class H8ValidationError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "H8ValidationError";
    this.code = code;
  }
}

function fail(code: string): never {
  throw new H8ValidationError(code, code);
}

function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function validRecord(value: unknown, requiredStatus: string): asserts value is Record<string, unknown> {
  if (!value || typeof value !== "object" || (value as Record<string, unknown>).status !== requiredStatus) {
    fail("h8_required_artifact_status");
  }
}

export function validateNewSystemE2E({
  fixtureId,
  reconciliation,
  proposal,
  baseline,
}: {
  fixtureId: string;
  reconciliation: Record<string, unknown>;
  proposal: Record<string, unknown>;
  baseline: Record<string, unknown>;
}) {
  if (!idPattern.test(fixtureId)) fail("h8_fixture_identity_invalid");
  validRecord(reconciliation, "already_installed");
  validRecord(proposal, "needs_lucas_approval");
  validRecord(baseline, "approved_baseline");
  const alternatives = proposal.alternatives;
  if (!Array.isArray(alternatives) || alternatives.length < 2) fail("h8_new_system_alternatives_missing");
  const body = {
    schema_version: 1,
    work_item: "H8-01",
    fixture_id: fixtureId,
    status: "passed",
    stages: ["installation", "ideation", "architecture", "approval"],
    reconciliation_status: reconciliation.status,
    alternatives_count: alternatives.length,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function validateLegacyFixture({
  fixtureId,
  baseline,
  mutationAttempt,
}: {
  fixtureId: string;
  baseline: Record<string, unknown>;
  mutationAttempt: boolean;
}) {
  if (!idPattern.test(fixtureId) || typeof mutationAttempt !== "boolean") fail("h8_legacy_fixture_invalid");
  if (baseline.mode !== "analysis_only" || baseline.mutations_allowed !== false ||
    baseline.status !== "waiting_for_request") fail("h8_legacy_baseline_not_analysis_only");
  if (mutationAttempt) fail("h8_legacy_mutation_not_allowed");
  const body = {
    schema_version: 1,
    work_item: "H8-02",
    fixture_id: fixtureId,
    status: "passed",
    mode: "analysis_only",
    waiting_for_request: true,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function validateFourPillarFixture({
  fixtureId,
  backlog,
  unit,
  qa,
  review,
  homologation,
  gmud,
}: {
  fixtureId: string;
  backlog: Record<string, unknown>;
  unit: Record<string, unknown>;
  qa: Record<string, unknown>;
  review: Record<string, unknown>;
  homologation: Record<string, unknown>;
  gmud: Record<string, unknown>;
}) {
  if (!idPattern.test(fixtureId)) fail("h8_four_pillar_identity_invalid");
  validRecord(qa, "passed");
  validRecord(review, "approved");
  validRecord(homologation, "approved");
  if (gmud.gmud_status !== "authorized_post_homologation") fail("h8_required_artifact_status");
  if (unit.status !== "implemented_and_tested" || !backlog.epic_id ||
    homologation.production_deployment_performed !== false ||
    gmud.production_deployment_performed !== false) fail("h8_four_pillar_gate_missing");
  const body = {
    schema_version: 1,
    work_item: "H8-03",
    fixture_id: fixtureId,
    status: "passed",
    backlog_ref: backlog.epic_id,
    unit_ref: unit.unit_id,
    qa_status: qa.status,
    review_status: review.status,
    homologation_status: homologation.status,
    gmud_status: gmud.gmud_status,
    production_deployment_performed: false,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function validateArchitectureReopen({
  fixtureId,
  baseline,
  unauthorizedProposal,
  reopened,
}: {
  fixtureId: string;
  baseline: Record<string, unknown>;
  unauthorizedProposal: Record<string, unknown>;
  reopened: Record<string, unknown>;
}) {
  if (!idPattern.test(fixtureId)) fail("h8_reopen_fixture_invalid");
  validRecord(baseline, "approved_baseline");
  validRecord(unauthorizedProposal, "review_required");
  validRecord(reopened, "approved_reopen");
  if (unauthorizedProposal.authorized_by !== null || reopened.authorized_by !== "lucas") {
    fail("h8_reopen_authority_missing");
  }
  const body = {
    schema_version: 1,
    work_item: "H8-04",
    fixture_id: fixtureId,
    status: "passed",
    baseline_status: baseline.status,
    reopen_status: reopened.status,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function validateGmudStopBoundary({
  fixtureId,
  homologation,
  gmud,
}: {
  fixtureId: string;
  homologation: Record<string, unknown>;
  gmud: Record<string, unknown>;
}) {
  if (!idPattern.test(fixtureId)) fail("h8_gmud_fixture_invalid");
  validRecord(homologation, "approved");
  if (gmud.gmud_status !== "authorized_post_homologation") fail("h8_required_artifact_status");
  if (gmud.production_deployment_performed !== false) fail("h8_preproduction_boundary_violation");
  const body = {
    schema_version: 1,
    work_item: "H8-05",
    fixture_id: fixtureId,
    status: "passed",
    post_homologation_only: true,
    production_deployment_performed: false,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function validatePipelineAuditFixture({
  fixtureId,
  snapshot,
  promotion,
  disposedDefinitionRevision,
}: {
  fixtureId: string;
  snapshot: Record<string, unknown>;
  promotion: Record<string, unknown>;
  disposedDefinitionRevision: boolean;
}) {
  if (!idPattern.test(fixtureId) || typeof disposedDefinitionRevision !== "boolean") fail("h8_pipeline_fixture_invalid");
  validRecord(promotion, "promoted");
  if (snapshot.status !== "composed" || !snapshot.snapshot_sha256 ||
    !disposedDefinitionRevision) fail("h8_pipeline_audit_lineage_missing");
  const body = {
    schema_version: 1,
    work_item: "H8-06",
    fixture_id: fixtureId,
    status: "passed",
    snapshot_lineage: true,
    temporary_definition_disposed: disposedDefinitionRevision,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function validateProviderCollaboration({
  fixtureId,
  providerStates,
  roleCollaborationPassed,
}: {
  fixtureId: string;
  providerStates: Array<{ providerId: string; status: string }>;
  roleCollaborationPassed: boolean;
}) {
  if (!idPattern.test(fixtureId) || !Array.isArray(providerStates) || !providerStates.length ||
    typeof roleCollaborationPassed !== "boolean") fail("h8_provider_fixture_invalid");
  if (!roleCollaborationPassed || providerStates.some((item) =>
    !item.providerId || !["contract_only", "unconfigured", "smoke_verified", "not_applicable", "failed"].includes(item.status))) {
    fail("h8_provider_collaboration_missing");
  }
  const body = {
    schema_version: 1,
    work_item: "H8-07",
    fixture_id: fixtureId,
    status: "passed",
    provider_states: providerStates,
    role_collaboration: "passed",
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createHarness2RegressionReport({
  fixtureId,
  regressionPassed,
  harness2DataScope,
  benchmarkRulesReferenced,
}: {
  fixtureId: string;
  regressionPassed: boolean;
  harness2DataScope: "synthetic";
  benchmarkRulesReferenced: boolean;
}) {
  if (!idPattern.test(fixtureId) || typeof regressionPassed !== "boolean" ||
    harness2DataScope !== "synthetic" || typeof benchmarkRulesReferenced !== "boolean") {
    fail("h8_harness2_report_invalid");
  }
  if (!regressionPassed) fail("h8_regression_failed");
  const body = {
    schema_version: 1,
    work_item: "H8-08",
    fixture_id: fixtureId,
    status: "passed",
    data_scope: harness2DataScope,
    benchmark_rules_referenced: benchmarkRulesReferenced,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createTraceabilityMatrix({
  fixtureId,
  requirements,
  tasks,
  evidence,
  results,
}: {
  fixtureId: string;
  requirements: string[];
  tasks: string[];
  evidence: string[];
  results: string[];
}) {
  if (!idPattern.test(fixtureId) || ![requirements, tasks, evidence, results].every(Array.isArray) ||
    requirements.length === 0 || requirements.length !== tasks.length ||
    requirements.length !== evidence.length || requirements.length !== results.length ||
    results.some((result) => result !== "passed")) fail("h8_traceability_incomplete");
  const rows = requirements.map((requirement, index) => ({
    requirement,
    task: tasks[index],
    evidence: evidence[index],
    result: results[index],
  }));
  const body = {
    schema_version: 1,
    work_item: "H8-09",
    fixture_id: fixtureId,
    status: "passed",
    rows,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function validateOperationalDocumentation({
  fixtureId,
  sections,
}: {
  fixtureId: string;
  sections: string[];
}) {
  if (!idPattern.test(fixtureId) || !Array.isArray(sections)) fail("h8_docs_fixture_invalid");
  const required = ["install", "verify", "update", "recover", "remove", "support-matrix"];
  if (required.some((section) => !sections.includes(section))) fail("h8_docs_incomplete");
  const body = {
    schema_version: 1,
    work_item: "H8-10",
    fixture_id: fixtureId,
    status: "passed",
    sections,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createReadinessReport({
  fixtureId,
  platformEvidence,
  integrationEvidence,
  unmetItems,
  residualRisks,
  limitationsAcceptedByOwner,
}: {
  fixtureId: string;
  platformEvidence: string[];
  integrationEvidence: string[];
  unmetItems: string[];
  residualRisks: string[];
  limitationsAcceptedByOwner: boolean;
}) {
  if (!idPattern.test(fixtureId) || ![platformEvidence, integrationEvidence, unmetItems, residualRisks].every(Array.isArray) ||
    typeof limitationsAcceptedByOwner !== "boolean") fail("h8_readiness_input_invalid");
  if (unmetItems.length > 0 && !limitationsAcceptedByOwner) fail("h8_unaccepted_unmet_items");
  const body = {
    schema_version: 1,
    work_item: "H8-11",
    fixture_id: fixtureId,
    status: "release_candidate",
    platform_evidence: platformEvidence,
    integration_evidence: integrationEvidence,
    unmet_items: unmetItems,
    residual_risks: residualRisks,
    limitations_accepted_by_owner: limitationsAcceptedByOwner,
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function recordReleaseDecision({
  fixtureId,
  actor,
  readiness,
  releaseVersion,
  releaseState = "release_candidate",
}: {
  fixtureId: string;
  actor: string;
  readiness: Record<string, unknown>;
  releaseVersion: string | null;
  releaseState?: "release_candidate" | "ready_for_target_use";
}) {
  if (!idPattern.test(fixtureId) || actor !== "lucas" || readiness.status !== "release_candidate" ||
    (releaseVersion !== null && typeof releaseVersion !== "string") ||
    !["release_candidate", "ready_for_target_use"].includes(releaseState)) fail("h8_release_decision_invalid");
  if (releaseState === "ready_for_target_use" && releaseVersion === null) {
    fail("h8_release_ready_requires_version");
  }
  if (releaseVersion === null) {
    const body = {
      schema_version: 1,
      work_item: "H8-12",
      fixture_id: fixtureId,
      state: releaseState,
      ready_for_target_use: releaseState === "ready_for_target_use",
      release_version: null,
      decided_by: "lucas",
    };
    return Object.freeze({ ...body, state_sha256: hash(body) });
  }
  if (!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?$/.test(releaseVersion)) fail("h8_release_version_invalid");
  const body = {
    schema_version: 1,
    work_item: "H8-12",
    fixture_id: fixtureId,
    state: releaseState,
    ready_for_target_use: releaseState === "ready_for_target_use",
    release_version: releaseVersion,
    decided_by: "lucas",
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}
