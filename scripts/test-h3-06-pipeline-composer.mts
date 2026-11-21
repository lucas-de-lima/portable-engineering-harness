import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composePipeline, PipelineCompositionError } from "../src/application/pipeline-composer.mts";
import { readPipelineSnapshot, PipelineSnapshotError, persistPipelineSnapshot } from "../src/adapters/local/pipeline-snapshots.mts";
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
const request = {
  requestId: "request-001",
  runId: "run-h3-06",
  objective: "Implement, verify and review a small change.",
  requiredStageIds: ["review"],
  inputs: ["request"],
  requiredOutputs: ["review.result"],
  terminalConditions: ["review passed"],
  provenanceSources: ["backlog/story-001"],
};
const stages = [
  stage("implement", { inputs: ["request"] }),
  stage("verify", { depends_on: ["implement"], inputs: ["implement.result"], outputs: ["test.report"] }),
  stage("review", { depends_on: ["verify"], inputs: ["test.report"] }),
  stage("release", { depends_on: ["review"], inputs: ["review.result"] }),
];
const reusable = {
  schema_version: 1,
  pipeline_id: "small-delivery",
  version: "1.2.0",
  purpose: "Implement, verify and review a small change.",
  kind: "project",
  inputs: ["request"],
  stages: stages.slice(0, 3),
  terminal_conditions: ["review passed"],
  provenance: { kind: "human_confirmed", sources: ["decisions/pipeline-choice.md"] },
};

const reused = composePipeline({
  request,
  registry,
  stageCatalog: stages,
  reusablePipelines: [
    { ref: "pipelines/z-small-delivery.json", pipeline: reusable },
    { ref: "pipelines/a-small-delivery.json", pipeline: reusable },
  ],
});
assert.equal(reused.decision, "reused");
assert.equal(reused.selected_pipeline_ref, "pipelines/a-small-delivery.json");
assert.match(reused.snapshotRef, /^sha256:[a-f0-9]{64}$/);

const composed = composePipeline({ request, registry, stageCatalog: stages });
const composedAgain = composePipeline({ request, registry, stageCatalog: stages });
assert.equal(composed.decision, "composed");
assert.deepEqual(composed.execution_order, ["implement", "verify", "review"]);
assert.equal(composed.pipeline.kind, "temporary");
assert.equal(composed.snapshotSha256, composedAgain.snapshotSha256);

const tooLargeTemplate = { ...reusable, pipeline_id: "too-large", stages };
const fallback = composePipeline({
  request,
  registry,
  stageCatalog: stages,
  reusablePipelines: [{ ref: "pipelines/too-large.json", pipeline: tooLargeTemplate }],
});
assert.equal(fallback.decision, "composed");
assert.equal(fallback.rejected_candidates[0].reason, "not_proportional_to_request");

assert.throws(
  () => composePipeline({ request: { ...request, requiredStageIds: ["missing"] }, registry, stageCatalog: stages }),
  (error) => error instanceof PipelineCompositionError && error.code === "composition_stage_unknown",
);
assert.throws(
  () => composePipeline({ request: { ...request, requiredOutputs: ["missing.output"] }, registry, stageCatalog: stages }),
  (error) => error instanceof PipelineCompositionError && error.code === "composition_output_unprovided",
);
assert.throws(
  () => composePipeline({
    request: { ...request, inputs: [] },
    registry,
    stageCatalog: stages,
  }),
  (error) => error instanceof PipelineCompositionError && error.code === "composition_input_unprovided",
);

const root = await mkdtemp(join(tmpdir(), "harness-pipeline-snapshot-h3-06-"));
try {
  const persisted = await persistPipelineSnapshot(root, request.runId, composed);
  assert.equal(persisted.sha256, composed.snapshotSha256);
  const loaded = await readPipelineSnapshot(root, request.runId, persisted.snapshotRef);
  assert.equal(loaded.sha256, composed.snapshotSha256);
  assert.deepEqual(loaded.snapshot.pipeline, composed.pipeline);
  await assert.rejects(
    persistPipelineSnapshot(root, "other-run", composed),
    (error) => error instanceof PipelineSnapshotError && error.code === "pipeline_composition_invalid",
  );
  await writeFile(join(root, persisted.snapshotRef), "{\"tampered\":true}\n");
  await assert.rejects(
    readPipelineSnapshot(root, request.runId, persisted.snapshotRef),
    (error) => error instanceof PipelineSnapshotError && error.code === "snapshot_content_invalid",
  );
  console.log("H3-06 proportional pipeline composition and immutable snapshot tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
