import assert from "node:assert/strict";
import {
  validateNewSystemE2E,
  validateLegacyFixture,
  validateFourPillarFixture,
  validateArchitectureReopen,
  validateGmudStopBoundary,
  validatePipelineAuditFixture,
  validateProviderCollaboration,
  createHarness2RegressionReport,
  createTraceabilityMatrix,
  validateOperationalDocumentation,
  createReadinessReport,
  recordReleaseDecision,
} from "../src/application/h8-e2e-validation.mts";

const reconciliation = { status: "already_installed" };
const proposal = { status: "needs_lucas_approval", alternatives: [{ name: "local-first" }, { name: "service-first" }] };
const baseline = { status: "approved_baseline" };
const newSystem = validateNewSystemE2E({ fixtureId: "new-system-e2e", reconciliation, proposal, baseline });
assert.equal(newSystem.status, "passed");

const legacy = validateLegacyFixture({
  fixtureId: "legacy-e2e",
  baseline: { mode: "analysis_only", mutations_allowed: false, status: "waiting_for_request" },
  mutationAttempt: false,
});
assert.equal(legacy.status, "passed");

const backlog = { epic_id: "epic-h8", status: "defined" };
const unit = { unit_id: "unit-h8", status: "implemented_and_tested" };
const qa = { status: "passed" };
const review = { status: "approved" };
const homologation = { status: "approved", production_deployment_performed: false };
const gmud = { gmud_status: "authorized_post_homologation", production_deployment_performed: false };
const fourPillar = validateFourPillarFixture({
  fixtureId: "four-pillars-e2e", backlog, unit, qa, review, homologation, gmud,
});
assert.equal(fourPillar.production_deployment_performed, false);

const reopen = validateArchitectureReopen({
  fixtureId: "architecture-reopen-e2e",
  baseline: { status: "approved_baseline" },
  unauthorizedProposal: { status: "review_required", authorized_by: null },
  reopened: { status: "approved_reopen", authorized_by: "lucas" },
});
assert.equal(reopen.status, "passed");

const gmudBoundary = validateGmudStopBoundary({
  fixtureId: "gmud-e2e", homologation, gmud,
});
assert.equal(gmudBoundary.production_deployment_performed, false);

const pipeline = validatePipelineAuditFixture({
  fixtureId: "pipeline-e2e",
  snapshot: { status: "composed", snapshot_sha256: "a".repeat(64) },
  promotion: { status: "promoted" },
  disposedDefinitionRevision: true,
});
assert.equal(pipeline.temporary_definition_disposed, true);

const provider = validateProviderCollaboration({
  fixtureId: "provider-e2e",
  providerStates: [
    { providerId: "omniroute", status: "unconfigured" },
    { providerId: "codegraph", status: "contract_only" },
  ],
  roleCollaborationPassed: true,
});
assert.equal(provider.status, "passed");

const harness2 = createHarness2RegressionReport({
  fixtureId: "harness2-e2e",
  regressionPassed: true,
  harness2DataScope: "synthetic",
  benchmarkRulesReferenced: true,
});
assert.equal(harness2.status, "passed");

const traceability = createTraceabilityMatrix({
  fixtureId: "traceability-h8",
  requirements: ["AC-01", "AC-02", "AC-03"],
  tasks: ["H8-01", "H8-02", "H8-03"],
  evidence: ["h8-new-system", "h8-legacy", "h8-four-pillars"],
  results: ["passed", "passed", "passed"],
});
assert.equal(traceability.rows.length, 3);

const docs = validateOperationalDocumentation({
  fixtureId: "operations-h8",
  sections: ["install", "verify", "update", "recover", "remove", "support-matrix"],
});
assert.equal(docs.status, "passed");

const readiness = createReadinessReport({
  fixtureId: "readiness-h8",
  platformEvidence: ["native-windows-supported-with-gaps"],
  integrationEvidence: ["omniroute-unconfigured", "codegraph-contract-only"],
  unmetItems: ["Linux and WSL2 live smoke evidence"],
  residualRisks: ["External providers require explicit opt-in"],
  limitationsAcceptedByOwner: true,
});
assert.equal(readiness.status, "release_candidate");

const release = recordReleaseDecision({
  fixtureId: "release-h8",
  actor: "lucas",
  readiness,
  releaseVersion: "0.2.0",
  releaseState: "ready_for_target_use",
});
assert.equal(release.ready_for_target_use, true);
assert.equal(release.state, "ready_for_target_use");
assert.equal(release.release_version, "0.2.0");

console.log("H8-01 through H8-12 synthetic integrated validation tests passed.");
