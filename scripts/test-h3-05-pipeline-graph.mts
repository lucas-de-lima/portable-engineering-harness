import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { PipelineGraphError, validatePipelineGraph } from "../src/application/pipeline-graph.mts";
import { createRoleRegistry } from "../src/application/role-registry.mjs";

const registry = createRoleRegistry();
const stage = (stageId: string, overrides: Record<string, unknown> = {}) => ({
  schema_version: 1,
  stage_id: stageId,
  version: "1.0.0",
  pillar: "development",
  purpose: `${stageId} purpose`,
  executor_kind: "agent",
  agent_roles: ["development-specialist"],
  depends_on: [],
  inputs: [],
  outputs: [`${stageId}.result`],
  completion_policy: "all required outputs produced",
  failure_policy: "stop and report",
  retry_policy: "new linked attempt",
  ...overrides,
});
const pipeline = (stages: Record<string, unknown>[], overrides: Record<string, unknown> = {}) => ({
  schema_version: 1,
  pipeline_id: "fixture-pipeline",
  version: "1.0.0",
  purpose: "Validate a small pipeline.",
  kind: "temporary",
  inputs: ["request"],
  stages,
  terminal_conditions: ["qa passed"],
  provenance: { kind: "proposed", sources: ["request-001"] },
  ...overrides,
});

const valid = pipeline([
  stage("implement", { inputs: ["request"] }),
  stage("verify", { depends_on: ["implement"], inputs: ["implement.result"], outputs: ["test.report"] }),
  stage("review", { depends_on: ["verify"], inputs: ["test.report"], outputs: ["review.result"] }),
]);
const result = validatePipelineGraph({ pipeline: valid, registry });
assert.deepEqual(result.order, ["implement", "verify", "review"]);
assert.deepEqual(result.outputs, ["implement.result", "test.report", "review.result"]);

const rejected = (candidate: Record<string, unknown>, code: string) => {
  assert.throws(() => validatePipelineGraph({ pipeline: candidate, registry }), (error) => error instanceof PipelineGraphError && error.code === code);
};
rejected(pipeline([stage("a"), stage("a")]), "stage_id_duplicate");
rejected(pipeline([stage("a", { depends_on: ["missing"] })]), "stage_dependency_unknown");
rejected(pipeline([stage("a", { depends_on: ["b"] }), stage("b", { depends_on: ["a"] })]), "pipeline_cycle_detected");
rejected(pipeline([stage("a", { inputs: ["unprovided"] })]), "stage_input_unprovided");
rejected(pipeline([stage("a", { agent_roles: ["unregistered-specialist"] })]), "stage_role_unknown");
rejected(pipeline([stage("a", { outputs: [] })]), "stage_outputs_invalid");
rejected(pipeline([stage("a"), stage("b", { inputs: ["a.result"] })]), "stage_input_dependency_missing");
rejected(pipeline([stage("a", { executor_kind: "deterministic_tool", agent_roles: [] })], { inputs: ["a.result"] }), "pipeline_input_output_collision");
const validFixture = JSON.parse(await readFile(resolve(import.meta.dirname, "../fixtures/schema-contract/v1/valid-pipeline-graph.json"), "utf8")) as Record<string, unknown>;
const invalidFixture = JSON.parse(await readFile(resolve(import.meta.dirname, "../fixtures/schema-contract/v1/invalid-pipeline-graph.json"), "utf8")) as Record<string, unknown>;
assert.deepEqual(validatePipelineGraph({ pipeline: validFixture, registry }).order, ["implement", "verify"]);
assert.throws(
  () => validatePipelineGraph({ pipeline: invalidFixture, registry }),
  (error) => error instanceof PipelineGraphError && error.code === "stage_role_unknown",
);
console.log("H3-05 pipeline graph schema and validation tests passed.");
