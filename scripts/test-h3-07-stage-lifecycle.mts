import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { composePipeline } from "../src/application/pipeline-composer.mts";
import {
  completePipelineStage,
  createPipelineInstance,
  failPipelineStage,
  PipelineLifecycleError,
  skipPipelineStage,
  startPipelineStage,
  transitionPipelineRun,
} from "../src/application/pipeline-lifecycle.mts";
import {
  PipelineInstanceStorageError,
  persistPipelineInstance,
  readPipelineInstance,
} from "../src/adapters/local/pipeline-instances.mts";
import { persistPipelineSnapshot } from "../src/adapters/local/pipeline-snapshots.mts";
import { createRoleRegistry } from "../src/application/role-registry.mjs";

const registry = createRoleRegistry();
const stage = (stageId: string, inputs: string[], outputs: string[], dependsOn: string[] = []) => ({
  schema_version: 1,
  stage_id: stageId,
  version: "1.0.0",
  pillar: "development",
  purpose: `${stageId} lifecycle test`,
  executor_kind: "agent",
  agent_roles: ["development-specialist"],
  depends_on: dependsOn,
  inputs,
  outputs,
  completion_policy: "all outputs and gate evidence recorded",
  failure_policy: "route after bounded attempts",
  retry_policy: "retry only with new evidence",
});
const request = {
  requestId: "lifecycle-request",
  runId: "run-h3-07",
  objective: "Verify stage gates and recovery.",
  requiredStageIds: ["review"],
  inputs: ["request"],
  requiredOutputs: ["review.result"],
  terminalConditions: ["review passed"],
  provenanceSources: ["fixture:h3-07"],
};
const composed = composePipeline({
  request,
  registry,
  stageCatalog: [
    stage("implement", ["request"], ["implement.result"]),
    stage("verify", ["implement.result"], ["verify.report"], ["implement"]),
    stage("review", ["verify.report"], ["review.result"], ["verify"]),
  ],
});
const root = await mkdtemp(join(tmpdir(), "harness-pipeline-lifecycle-h3-07-"));
const sha = "a".repeat(64);
const artifact = (name: string, ref: string) => ({ name, ref, sha256: sha });
try {
  const persistedSnapshot = await persistPipelineSnapshot(root, request.runId, composed);
  let instance = createPipelineInstance({
    composition: composed,
    snapshotRef: persistedSnapshot.snapshotRef,
    snapshotSha256: persistedSnapshot.sha256,
    requiredPipelineOutputs: request.requiredOutputs,
    registry,
    controls: [
      { stageId: "verify", maxAttempts: 2, onExhausted: "needs_input" },
      { stageId: "review", skippable: true },
    ],
    createdAt: "2026-11-21T15:00:00.000Z",
  });
  assert.equal(instance.pipeline_snapshot_sha256, composed.snapshotSha256);
  instance = transitionPipelineRun(instance, { operationId: "run-start", actor: "master", to: "running" });
  assert.throws(() => skipPipelineStage(instance, "review", {
    operationId: "skip-required-review", actor: "master", authorizationRef: "approvals/skip-review",
  }), (error) => error instanceof PipelineLifecycleError && error.code === "stage_skip_required_output");
  assert.throws(() => startPipelineStage(instance, "review", {
    operationId: "early-review", actor: "master",
    inputRefs: [artifact("verify.report", "evidence/verify.json")],
  }), (error) => error instanceof PipelineLifecycleError && error.code === "stage_gate_blocked");
  assert.throws(() => startPipelineStage(instance, "implement", {
    operationId: "missing-input-hash", actor: "master", inputRefs: [{ name: "request", ref: "requests/1", sha256: "bad" }],
  }), (error) => error instanceof PipelineLifecycleError && error.code === "stage_input_refs_invalid");

  const implementationInputs = [artifact("request", "requests/request-1")];
  instance = startPipelineStage(instance, "implement", {
    operationId: "implement-start", actor: "master", inputRefs: implementationInputs,
  });
  const firstRevision = instance.revision;
  const duplicateStart = startPipelineStage(instance, "implement", {
    operationId: "implement-start", actor: "master", inputRefs: implementationInputs,
  });
  assert.equal(duplicateStart.revision, firstRevision);
  instance = transitionPipelineRun(instance, { operationId: "run-pause-active", actor: "master", to: "paused" });
  assert.throws(() => startPipelineStage(instance, "implement", {
    operationId: "implement-while-paused", actor: "master", inputRefs: implementationInputs,
  }), (error) => error instanceof PipelineLifecycleError && error.code === "run_not_running");
  instance = transitionPipelineRun(instance, { operationId: "run-resume-active", actor: "master", to: "running" });
  assert.equal(instance.stages.find((item) => item.stage_id === "implement")?.status, "running");
  assert.throws(() => startPipelineStage(instance, "implement", {
    operationId: "implement-duplicate-after-resume", actor: "master", inputRefs: implementationInputs,
  }), (error) => error instanceof PipelineLifecycleError && error.code === "stage_not_startable");
  assert.throws(() => startPipelineStage(instance, "implement", {
    operationId: "implement-start", actor: "master", inputRefs: [artifact("request", "requests/other")],
  }), (error) => error instanceof PipelineLifecycleError && error.code === "operation_id_conflict");

  assert.throws(() => completePipelineStage(instance, "implement", {
    operationId: "implement-without-gate", actor: "master",
    outputRefs: [artifact("implement.result", "outputs/implementation.json")], gateEvidenceRefs: [],
  }), (error) => error instanceof PipelineLifecycleError && error.code === "gate_evidence_refs_invalid");
  instance = completePipelineStage(instance, "implement", {
    operationId: "implement-complete", actor: "master",
    outputRefs: [artifact("implement.result", "outputs/implementation.json")],
    gateEvidenceRefs: ["evidence/implementation-check"],
  });
  instance = startPipelineStage(instance, "verify", {
    operationId: "verify-attempt-1", actor: "master",
    inputRefs: [artifact("implement.result", "outputs/implementation.json")],
  });
  instance = failPipelineStage(instance, "verify", {
    operationId: "verify-fail-1", actor: "master", failureRef: "evidence/verify-failure-1",
  });
  assert.equal(instance.status, "running");
  instance = startPipelineStage(instance, "verify", {
    operationId: "verify-attempt-2", actor: "master",
    inputRefs: [artifact("implement.result", "outputs/implementation.json")],
    retryEvidenceRefs: ["evidence/new-diagnosis"],
  });
  instance = failPipelineStage(instance, "verify", {
    operationId: "verify-fail-2", actor: "master", failureRef: "evidence/verify-failure-2",
  });
  assert.equal(instance.status, "needs_input");
  assert.equal(instance.exception_route?.on_exhausted, "needs_input");
  assert.equal(instance.stages.find((item) => item.stage_id === "review")?.status, "blocked");
  assert.throws(() => transitionPipelineRun(instance, {
    operationId: "resume-without-resolution", actor: "master", to: "running",
  }), (error) => error instanceof PipelineLifecycleError && error.code === "exception_resolution_required");
  instance = transitionPipelineRun(instance, {
    operationId: "resume-with-resolution", actor: "master", to: "running",
    evidenceRefs: ["approvals/additional-attempt"],
  });
  instance = startPipelineStage(instance, "verify", {
    operationId: "verify-attempt-3", actor: "master",
    inputRefs: [artifact("implement.result", "outputs/implementation.json")],
    retryEvidenceRefs: ["evidence/approved-new-diagnosis"],
  });
  instance = completePipelineStage(instance, "verify", {
    operationId: "verify-complete", actor: "master",
    outputRefs: [artifact("verify.report", "outputs/verification.json")],
    gateEvidenceRefs: ["evidence/verification-passed"],
  });
  assert.equal(instance.exception_route?.status, "resolved");
  assert.equal(instance.stages.find((item) => item.stage_id === "review")?.status, "pending");
  instance = startPipelineStage(instance, "review", {
    operationId: "review-start", actor: "master",
    inputRefs: [artifact("verify.report", "outputs/verification.json")],
  });
  instance = completePipelineStage(instance, "review", {
    operationId: "review-complete", actor: "master",
    outputRefs: [artifact("review.result", "outputs/review.json")],
    gateEvidenceRefs: ["evidence/review-passed"],
  });
  instance = transitionPipelineRun(instance, { operationId: "run-complete", actor: "master", to: "completed" });
  assert.equal(instance.status, "completed");
  assert.throws(() => startPipelineStage(instance, "review", {
    operationId: "restart-complete-review", actor: "master",
    inputRefs: [artifact("verify.report", "outputs/verification.json")],
  }), (error) => error instanceof PipelineLifecycleError && error.code === "run_not_running");

  const saved = await persistPipelineInstance(root, instance);
  const savedAgain = await persistPipelineInstance(root, instance);
  assert.equal(savedAgain.sha256, saved.sha256);
  const loaded = await readPipelineInstance(root, request.runId, instance.pipeline_instance_id);
  assert.equal(loaded.sha256, saved.sha256);
  assert.deepEqual(loaded.instance.transitions, instance.transitions);
  const stale = createPipelineInstance({
    composition: composed,
    snapshotRef: persistedSnapshot.snapshotRef,
    snapshotSha256: persistedSnapshot.sha256,
    requiredPipelineOutputs: request.requiredOutputs,
    registry,
  });
  await assert.rejects(
    persistPipelineInstance(root, stale),
    (error) => error instanceof PipelineInstanceStorageError && error.code === "pipeline_instance_history_regressed",
  );
  await writeFile(join(root, saved.ref), "{\"tampered\":true}\n");
  await assert.rejects(
    readPipelineInstance(root, request.runId, instance.pipeline_instance_id),
    (error) => error instanceof PipelineLifecycleError || error instanceof PipelineInstanceStorageError,
  );
  console.log("H3-07 stage lifecycle, gates, pause/resume, bounded retries, exception routing and instance persistence tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
