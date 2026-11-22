import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  validateProviderManifest,
  createProviderInstallReport,
  queryStructuralProvider,
  routeStructuralQueries,
  createCanonicalMemoryHandoff,
  discoverSkills,
  mapSpecKitArtifacts,
  createHarness2EvaluationProposal,
  createPublicationIndex,
  getPhoenixAdapterState,
  verifyPlatformMatrix,
  emitLocalTrace,
  assembleFederatedContext,
  createCapabilityMatrix,
  H5IntegrationError,
} from "../src/application/h5-integrations.mts";

const manifest = validateProviderManifest(JSON.parse(await readFile("config/providers.v1.json", "utf8")));
assert.equal(manifest.provider_policy, "opt-in-only");
assert.equal(manifest.providers.length, 11);

const verify = createProviderInstallReport({
  providerId: "omniroute",
  action: "verify",
  observedAt: "2026-11-21T20:26:53.000Z",
  result: "not_applicable",
  evidenceRefs: ["docs/decisions/ADR-0002-provider-and-data-policy.md"],
});
assert.equal(verify.result, "not_applicable");

const codegraph = queryStructuralProvider({
  providerId: "codegraph",
  intent: "Find symbol relationships",
  manifest,
  revision: "fixture-revision",
});
assert.equal(codegraph.status, "smoke_verified");
const graphify = queryStructuralProvider({
  providerId: "graphify",
  intent: "Find document and SQL relationships",
  manifest,
  revision: "fixture-revision",
});
assert.equal(graphify.status, "smoke_verified");
const routing = routeStructuralQueries({
  intent: "Compare symbol and document graphs",
  revision: "fixture-revision",
  manifest,
});
assert.equal(routing.providers.length, 2);
assert.equal(routing.source_verification, "required");

const handoff = createCanonicalMemoryHandoff({
  handoffId: "handoff-h5",
  runId: "run-h5",
  completedRefs: ["harness-build.yaml"],
  remainingWork: ["H5-01"],
  nextAction: "Configure provider by explicit opt-in",
});
assert.equal(handoff.external_memory_status, "unconfigured");

const skills = discoverSkills({
  roleId: "architecture-specialist",
  query: "architecture alternatives",
  skills: [
    { skillId: "architecture-review", roleIds: ["architecture-specialist"], source: "harness-curated", ref: "skills/architecture-review.md" },
  ],
});
assert.equal(skills.status, "discovered");
assert.equal(skills.skills[0].skillId, "architecture-review");

const spec = mapSpecKitArtifacts({
  harnessArtifacts: ["backlog", "architecture", "tasks", "verification"],
});
assert.equal(spec.duplicate_status_authority, false);

const harness2 = createHarness2EvaluationProposal({
  proposalId: "harness2-evaluation",
  benchmarkLicenseRef: "licenses/harness2-benchmark.md",
  isolatedHost: true,
  dataScope: "synthetic",
});
assert.equal(harness2.status, "review_required");
assert.throws(() => createHarness2EvaluationProposal({
  proposalId: "harness2-unsafe",
  benchmarkLicenseRef: "licenses/harness2-benchmark.md",
  isolatedHost: false,
  dataScope: "public",
}), (error) => error instanceof H5IntegrationError && error.code === "h5_harness2_isolation_required");

const publications = createPublicationIndex({
  topics: ["agent-safety"],
  sources: [{ ref: "docs/anthropic/source.md", updatedAt: "2026-11-21T20:26:53.000Z", licenseScope: "lawfully-stored-summary-only" }],
});
assert.equal(publications.status, "unconfigured");

const phoenix = getPhoenixAdapterState(manifest);
assert.equal(phoenix.runtime_required, false);
assert.equal(phoenix.trace_backend, "local-fallback");

const platform = verifyPlatformMatrix(manifest);
assert.equal(platform.matrix["native-windows"].status, "primary-unconfigured-providers");
assert.equal(platform.matrix.wsl2.daemon_sharing, "prohibited");

const trace = emitLocalTrace({
  runId: "run-h5",
  correlationId: "correlation-h5",
  event: "provider.status",
  payloadClassification: "internal",
});
assert.equal(trace.exporter_status, "local-fallback");

const context = assembleFederatedContext({
  roleId: "architecture-specialist",
  query: "Architecture constraints",
  facts: ["Windows is primary"],
  inferred: ["Linux is pending evidence"],
  skillRefs: ["skills/architecture-review.md"],
  memoryRefs: ["build/runs/run-h5/handoff.md"],
  graphRefs: ["build/evidence/graph-unconfigured.txt"],
  sourceRefs: ["docs/decisions/ADR-0002-provider-and-data-policy.md"],
  tokenBudget: 500,
});
assert.equal(context.status, "within_budget");
assert.equal(context.refs.length, 4);

const matrix = createCapabilityMatrix({
  roles: [
    { roleId: "master" }, { roleId: "architecture-specialist" }, { roleId: "engineering-specialist" },
    { roleId: "backlog-specialist" }, { roleId: "development-specialist" }, { roleId: "test-specialist" },
    { roleId: "qa-specialist" }, { roleId: "review-specialist" }, { roleId: "release-readiness-specialist" },
  ],
  providerManifest: manifest,
});
assert.equal(matrix.matrix.length, 9);
assert.equal(matrix.status, "unconfigured_integrations_declared");

console.log("H5 provider manifest, adapters, memory, skills, traces, context and capability matrix tests passed.");
