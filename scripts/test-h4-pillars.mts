import assert from "node:assert/strict";
import { createRoleRegistry } from "../src/application/role-registry.mjs";
import {
  validateH4SpecialistCatalog,
  createArchitecturePipeline,
  createArchitectureProposal,
  approveArchitectureBaseline,
  createAsIsBaseline,
  checkEngineeringCompatibility,
  proposeArchitectureReopen,
  authorizeArchitectureReopen,
  createBacklogHierarchy,
  createTDDUnit,
  createIndependentQA,
  createIndependentReview,
  createHomologationPackage,
  recordHomologationApproval,
  recordGMUDAuthorization,
  selectNextScope,
  H4PillarError,
} from "../src/application/h4-pillars.mts";

const registry = createRoleRegistry();
const catalog = validateH4SpecialistCatalog(registry);
assert.equal(catalog.role_ids.length, 12);
const architecturePipeline = createArchitecturePipeline({
  requestId: "h4-architecture-request",
  runId: "run-h4-architecture",
  registry,
});
assert.equal(architecturePipeline.pipeline.kind, "temporary");
assert.deepEqual(architecturePipeline.execution_order,
  ["architecture.discover", "architecture.propose", "architecture.approve"]);

const proposal = createArchitectureProposal({
  proposalId: "architecture-option",
  problem: "Choose the first reference architecture.",
  criteria: ["portability", "auditability", "simplicity"],
  alternatives: [
    { name: "local-first", pros: ["portable"], cons: ["less hosted automation"], risks: ["host drift"] },
    { name: "server-first", pros: ["central automation"], cons: ["vendor coupling"], risks: ["network dependency"] },
  ],
  evidenceRefs: ["docs/architecture/reference-architecture.md"],
});
assert.equal(proposal.status, "needs_lucas_approval");
assert.throws(() => approveArchitectureBaseline(proposal, "master"),
  (error) => error instanceof H4PillarError && error.code === "h4_architecture_authority_denied");
const baseline = approveArchitectureBaseline(proposal, "lucas");
assert.equal(baseline.status, "approved_baseline");

const asIs = createAsIsBaseline({
  baselineId: "legacy-analysis",
  observedArchitecture: "A legacy module graph observed from explicit evidence.",
  limitations: ["No runtime tracing", "Unknown deployment ownership"],
  evidenceRefs: ["docs/evidence/legacy-as-is.md"],
});
assert.equal(asIs.mode, "analysis_only");
assert.equal(asIs.mutations_allowed, false);

const engineering = checkEngineeringCompatibility({
  baseline,
  proposedContracts: ["pipeline.graph.v1", "run.artifacts.v1"],
  conflicts: [],
});
assert.equal(engineering.status, "compatible");
const conflict = checkEngineeringCompatibility({
  baseline,
  proposedContracts: ["pipeline.graph.v1"],
  conflicts: ["unapproved database boundary"],
});
assert.equal(conflict.status, "needs_architectural_resolution");

const reopen = proposeArchitectureReopen({
  proposalId: "baseline-reopen",
  severeProblem: "A verified constraint invalidates the approved baseline.",
  proof: "Independent evidence proves the boundary is impossible.",
  attempts: ["Compatibility adapter", "Contract isolation"],
  solution: "Introduce a bounded adapter and new baseline version.",
  evidenceRefs: ["docs/evidence/reopen.md"],
});
assert.equal(reopen.status, "review_required");
assert.throws(() => authorizeArchitectureReopen(reopen, "master"),
  (error) => error instanceof H4PillarError && error.code === "h4_reopen_authority_denied");
const reopened = authorizeArchitectureReopen(reopen, "lucas");
assert.equal(reopened.status, "approved_reopen");

const backlog = createBacklogHierarchy({
  epicId: "epic-specialists",
  title: "Complete specialist execution",
  need: "Deliver a verifiable end-to-end unit",
  architectureBaselineRef: "baseline:architecture-option",
  acceptance: ["Unit is traced", "Independent review passes"],
  features: [{
    featureId: "feature-development",
    stories: [{
      storyId: "story-tdd",
      tasks: ["Write failing test", "Implement change", "Run regression"],
    }],
  }],
});
assert.equal(backlog.features[0].stories[0].tasks.length, 3);

const tdd = createTDDUnit({
  unitId: "unit-specialist-e2e",
  backlogRef: "story-tdd",
  failingTestRefs: ["test-failure.txt"],
  implementationRefs: ["src/application/h4-pillars.mts"],
  testRefs: ["scripts/test-h4-pillars.mts"],
});
assert.equal(tdd.failing_test_first, true);
assert.equal(tdd.status, "implemented_and_tested");

const qa = createIndependentQA({
  qaId: "qa-specialist-e2e",
  implementerRole: "development-specialist",
  qaRole: "qa-specialist",
  unitId: "unit-specialist-e2e",
  evidenceRefs: ["build/evidence/h4-validation.txt"],
  integrationPassed: true,
  e2ePassed: true,
  blockingFindings: [],
});
assert.equal(qa.status, "passed");
const qaRetest = createIndependentQA({
  qaId: "qa-specialist-retest",
  implementerRole: "development-specialist",
  qaRole: "qa-specialist",
  unitId: "unit-specialist-e2e",
  evidenceRefs: ["build/evidence/h4-failure.txt"],
  integrationPassed: false,
  e2ePassed: false,
  blockingFindings: ["Integration regression"],
});
assert.equal(qaRetest.status, "retest_required");
const review = createIndependentReview({
  reviewId: "review-independent",
  implementerRole: "development-specialist",
  reviewRole: "review-specialist",
  changeRefs: ["src/application/h4-pillars.mts"],
  evidenceRefs: ["scripts/test-h4-pillars.mts"],
  blockingFindings: [],
});
assert.equal(review.status, "approved");

const homologation = createHomologationPackage({
  packageId: "homologation-specialists",
  unitId: "unit-specialist-e2e",
  evidenceRefs: ["build/evidence/h4-validation.txt"],
  commits: ["source-commit-placeholder"],
});
assert.equal(homologation.status, "ready");
assert.equal(homologation.production_deployment_performed, false);
assert.throws(() => recordHomologationApproval(homologation, "lucas"),
  (error) => error instanceof H4PillarError && error.code === "h4_homologation_authority_denied");
const homologated = recordHomologationApproval(homologation, "external_approver");
assert.equal(homologated.status, "approved");
assert.throws(() => recordGMUDAuthorization(homologation, "external_approver"),
  (error) => error instanceof H4PillarError && error.code === "h4_gmud_requires_homologation");
const gmud = recordGMUDAuthorization(homologated, "external_approver");
assert.equal(gmud.gmud_status, "authorized_post_homologation");
assert.equal(gmud.production_deployment_performed, false);

assert.throws(() => selectNextScope({
  unit: { status: "test_red", unit_id: "unit-specialist-e2e" },
  backlog,
  candidates: ["Next feature"],
  actor: "lucas",
}), (error) => error instanceof H4PillarError && error.code === "h4_next_scope_unit_not_closed");
const nextScope = selectNextScope({
  unit: tdd,
  backlog,
  candidates: ["Provider adapters", "Pipeline fixture"],
  actor: "lucas",
});
assert.equal(nextScope.status, "waiting_for_lucas_selection");
assert.equal(nextScope.selected_scope, null);

console.log("H4 specialist catalog and four-pillar end-to-end synthetic tests passed.");
