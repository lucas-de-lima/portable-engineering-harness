import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";
import { validatePipelineGraph } from "./pipeline-graph.mts";

const runTransitions: Record<string, string[]> = {
  planned: ["running", "cancelled"],
  running: ["paused", "needs_input", "failed", "cancelled", "completed"],
  paused: ["running", "cancelled"],
  needs_input: ["running", "cancelled"],
  failed: [],
  cancelled: [],
  completed: [],
};
const runStatuses = new Set(["planned", "running", "paused", "needs_input", "failed", "cancelled", "completed"]);
const stageStatuses = new Set(["pending", "running", "succeeded", "failed", "blocked", "skipped", "cancelled"]);
const exceptionRoutes = new Set(["needs_input", "fail_run", "cancel_run"]);
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

export class PipelineLifecycleError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelineLifecycleError";
    this.code = code;
  }
}

export interface StageArtifactRef {
  name: string;
  ref: string;
  sha256: string;
}

export interface PipelineStageInstance {
  stage_id: string;
  status: string;
  depends_on: string[];
  required_inputs: string[];
  required_outputs: string[];
  attempt: number;
  max_attempts: number;
  on_exhausted: string;
  skippable: boolean;
  blocked_by?: string;
  attempts: Array<Record<string, unknown>>;
  output_refs: StageArtifactRef[];
  gate_evidence_refs: string[];
  failure_ref: string | null;
}

export interface PipelineInstance {
  schema_version: 1;
  pipeline_instance_id: string;
  pipeline_ref: string;
  composition_id: string;
  run_id: string;
  status: string;
  pipeline_snapshot_ref: string;
  pipeline_snapshot_sha256: string;
  required_pipeline_outputs: string[];
  revision: number;
  created_at: string;
  updated_at: string;
  stages: PipelineStageInstance[];
  exception_route: Record<string, unknown> | null;
  transitions: Array<Record<string, unknown>>;
  state_sha256?: string;
}

function fail(code: string, detail = code): never {
  throw new PipelineLifecycleError(code, detail);
}

function requireText(value: unknown, code: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) fail(code);
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function findStage(instance: PipelineInstance, stageId: string): PipelineStageInstance {
  const stage = instance.stages.find((candidate) => candidate.stage_id === stageId);
  if (!stage) fail("stage_unknown", `stage_unknown:${stageId}`);
  return stage;
}

function findPriorOperation(
  instance: PipelineInstance,
  operationId: string,
  action: string,
  entityId: string,
  commandHash: string,
): PipelineInstance | null {
  const prior = instance.transitions.find((transition) => transition.operation_id === operationId);
  if (!prior) return null;
  if (prior.action !== action || prior.entity_id !== entityId || prior.command_sha256 !== commandHash) {
    fail("operation_id_conflict", `operation_id_conflict:${operationId}`);
  }
  return instance;
}

function assertCommand(input: { operationId: string; actor: string; occurredAt?: string }): string {
  if (!idPattern.test(input.operationId)) fail("operation_id_invalid");
  requireText(input.actor, "actor_required");
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  if (!validDate(occurredAt)) fail("transition_timestamp_invalid");
  return occurredAt;
}

function recordTransition({
  instance,
  operationId,
  actor,
  occurredAt,
  action,
  entityId,
  from,
  to,
  evidenceRefs,
  command,
  apply,
}: {
  instance: PipelineInstance;
  operationId: string;
  actor: string;
  occurredAt: string;
  action: string;
  entityId: string;
  from: string;
  to: string;
  evidenceRefs: string[];
  command: Record<string, unknown>;
  apply: (next: PipelineInstance) => void;
}): PipelineInstance {
  const commandSha256 = hash({ action, entityId, actor, command });
  const prior = findPriorOperation(instance, operationId, action, entityId, commandSha256);
  if (prior) return prior;
  const next = clone(instance);
  delete next.state_sha256;
  apply(next);
  next.revision += 1;
  next.updated_at = occurredAt;
  next.transitions.push({
    sequence: next.transitions.length + 1,
    operation_id: operationId,
    action,
    entity_id: entityId,
    from,
    to,
    actor,
    occurred_at: occurredAt,
    evidence_refs: [...evidenceRefs],
    command_sha256: commandSha256,
  });
  return next;
}

function validateRefs(value: unknown, names: string[], field: string): StageArtifactRef[] {
  if (!Array.isArray(value)) fail(`${field}_invalid`);
  const refs = value as StageArtifactRef[];
  if (refs.length !== names.length) fail(`${field}_contract_mismatch`);
  const seen = new Set<string>();
  for (const ref of refs) {
    if (!ref || typeof ref !== "object" || typeof ref.name !== "string" || !ref.name ||
      typeof ref.ref !== "string" || !ref.ref || !sha256Pattern.test(ref.sha256 ?? "") || seen.has(ref.name)) {
      fail(`${field}_invalid`);
    }
    seen.add(ref.name);
  }
  if (names.some((name) => !seen.has(name))) fail(`${field}_contract_mismatch`);
  return clone(refs);
}

function validateStringRefs(value: unknown, field: string, { nonEmpty = false } = {}): string[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0) ||
    value.some((ref) => typeof ref !== "string" || !ref.trim()) || new Set(value).size !== value.length) {
    fail(`${field}_invalid`);
  }
  return [...value] as string[];
}

export function createPipelineInstance({
  composition,
  snapshotRef,
  snapshotSha256,
  requiredPipelineOutputs,
  registry,
  controls = [],
  createdAt = new Date().toISOString(),
}: {
  composition: Record<string, unknown>;
  snapshotRef: string;
  snapshotSha256: string;
  requiredPipelineOutputs: string[];
  registry: { get(roleId: string): Record<string, unknown> | null };
  controls?: Array<{ stageId: string; maxAttempts?: number; onExhausted?: string; skippable?: boolean }>;
  createdAt?: string;
}): PipelineInstance {
  const runId = composition?.run_id;
  const pipeline = composition?.pipeline;
  const compositionId = composition?.composition_id;
  if (typeof runId !== "string" || !idPattern.test(runId) || typeof compositionId !== "string" ||
    !idPattern.test(compositionId) || !pipeline || typeof pipeline !== "object") {
    fail("pipeline_composition_invalid");
  }
  if (!validDate(createdAt)) fail("instance_timestamp_invalid");
  if (!sha256Pattern.test(snapshotSha256) || composition.snapshotSha256 !== snapshotSha256 ||
    composition.snapshotRef !== `sha256:${snapshotSha256}` ||
    snapshotRef !== `build/runs/${runId}/pipeline-snapshots/${snapshotSha256}.json`) {
    fail("pipeline_snapshot_invalid");
  }
  const { snapshotRef: _snapshotRef, snapshotSha256: _snapshotSha256, ...snapshot } = composition;
  if (hash(snapshot) !== snapshotSha256) fail("pipeline_snapshot_hash_mismatch");
  const graph = validatePipelineGraph({ pipeline: pipeline as Record<string, unknown>, registry });
  const requiredOutputs = validateStringRefs(requiredPipelineOutputs, "required_pipeline_outputs");
  if (requiredOutputs.some((output) => !graph.outputs.includes(output))) {
    fail("pipeline_required_output_unprovided");
  }
  if (!Array.isArray(composition.execution_order) ||
    canonicalJson(composition.execution_order) !== canonicalJson(graph.order)) {
    fail("pipeline_execution_order_invalid");
  }

  const controlMap = new Map<string, { maxAttempts: number; onExhausted: string; skippable: boolean }>();
  for (const control of controls) {
    if (!control || typeof control.stageId !== "string" || controlMap.has(control.stageId)) fail("stage_control_invalid");
    const maxAttempts = control.maxAttempts ?? 1;
    const onExhausted = control.onExhausted ?? "fail_run";
    if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || !exceptionRoutes.has(onExhausted)) fail("stage_control_invalid");
    controlMap.set(control.stageId, { maxAttempts, onExhausted, skippable: control.skippable ?? false });
  }
  const stageIds = new Set(graph.stages.map((stage) => stage.stage_id as string));
  if ([...controlMap.keys()].some((stageId) => !stageIds.has(stageId))) fail("stage_control_unknown");
  const dependents = new Set(graph.stages.flatMap((stage) => stage.depends_on as string[]));
  for (const [stageId, control] of controlMap) {
    if (control.skippable && dependents.has(stageId)) fail("dependent_stage_cannot_be_skippable", stageId);
  }

  const stages = graph.order.map((stageId) => {
    const definition = graph.stages.find((stage) => stage.stage_id === stageId)!;
    const control = controlMap.get(stageId) ?? { maxAttempts: 1, onExhausted: "fail_run", skippable: false };
    return {
      stage_id: stageId,
      status: "pending",
      depends_on: [...(definition.depends_on as string[] ?? [])],
      required_inputs: [...(definition.inputs as string[])],
      required_outputs: [...(definition.outputs as string[])],
      attempt: 0,
      max_attempts: control.maxAttempts,
      on_exhausted: control.onExhausted,
      skippable: control.skippable,
      attempts: [],
      output_refs: [],
      gate_evidence_refs: [],
      failure_ref: null,
    };
  });
  return {
    schema_version: 1,
    pipeline_instance_id: `instance-${runId}`,
    pipeline_ref: graph.pipelineId,
    composition_id: compositionId,
    run_id: runId,
    status: "planned",
    pipeline_snapshot_ref: snapshotRef,
    pipeline_snapshot_sha256: snapshotSha256,
    required_pipeline_outputs: requiredOutputs,
    revision: 0,
    created_at: createdAt,
    updated_at: createdAt,
    stages,
    exception_route: null,
    transitions: [],
  };
}

export function validatePipelineInstance(value: unknown): asserts value is PipelineInstance {
  if (!value || typeof value !== "object") fail("pipeline_instance_invalid");
  const instance = value as Record<string, unknown>;
  const { state_sha256: stateSha256, ...stateWithoutHash } = instance;
  if (!instance || instance.schema_version !== 1 || typeof instance.pipeline_instance_id !== "string" ||
    !idPattern.test(instance.pipeline_instance_id) || typeof instance.pipeline_ref !== "string" ||
    typeof instance.composition_id !== "string" || typeof instance.run_id !== "string" || !idPattern.test(instance.run_id) ||
    !runStatuses.has(instance.status as string) || typeof instance.pipeline_snapshot_ref !== "string" ||
    !sha256Pattern.test(instance.pipeline_snapshot_sha256 as string) ||
    !Array.isArray(instance.required_pipeline_outputs) || !Number.isSafeInteger(instance.revision) ||
    (instance.revision as number) < 0 || !validDate(instance.created_at) || !validDate(instance.updated_at) ||
    !Array.isArray(instance.stages) || !Array.isArray(instance.transitions)) {
    fail("pipeline_instance_invalid");
  }
  if (instance.pipeline_instance_id !== `instance-${instance.run_id}` ||
    instance.pipeline_snapshot_ref !== `build/runs/${instance.run_id}/pipeline-snapshots/${instance.pipeline_snapshot_sha256}.json` ||
    (stateSha256 !== undefined && (!sha256Pattern.test(stateSha256 as string) || stateSha256 !== hash(stateWithoutHash)))) {
    fail("pipeline_instance_identity_invalid");
  }
  validateStringRefs(instance.required_pipeline_outputs, "required_pipeline_outputs");
  const ids = new Set<string>();
  for (const value of instance.stages) {
    const stage = value as Record<string, unknown>;
    if (!stage || typeof stage.stage_id !== "string" || ids.has(stage.stage_id) ||
      !stageStatuses.has(stage.status as string) || !Array.isArray(stage.depends_on) ||
      !Array.isArray(stage.required_inputs) || !Array.isArray(stage.required_outputs) || !Number.isSafeInteger(stage.attempt) ||
      !Number.isSafeInteger(stage.max_attempts) || (stage.attempt as number) < 0 ||
      (stage.max_attempts as number) < 1 || !exceptionRoutes.has(stage.on_exhausted as string) ||
      typeof stage.skippable !== "boolean" || !Array.isArray(stage.attempts) ||
      !Array.isArray(stage.output_refs) || !Array.isArray(stage.gate_evidence_refs)) {
      fail("pipeline_instance_stage_invalid");
    }
    for (const field of ["depends_on", "required_inputs", "required_outputs", "gate_evidence_refs"]) {
      const entries = stage[field] as unknown[];
      if (entries.some((entry) => typeof entry !== "string" || !entry.trim()) || new Set(entries).size !== entries.length) {
        fail("pipeline_instance_stage_invalid", `${field}_invalid:${stage.stage_id}`);
      }
    }
    if ((stage.attempt as number) !== stage.attempts.length || (stage.attempt as number) > (stage.max_attempts as number) ||
      (stage.status === "running" && (stage.attempt as number) === 0) ||
      (stage.status === "succeeded" && (stage.output_refs as StageArtifactRef[]).length === 0) ||
      (stage.status === "succeeded" && (stage.gate_evidence_refs as string[]).length === 0) ||
      (stage.status === "skipped" && stage.skippable !== true) ||
      (stage.status === "blocked" && typeof stage.blocked_by !== "string")) {
      fail("pipeline_instance_stage_state_invalid", `pipeline_instance_stage_state_invalid:${stage.stage_id}`);
    }
    for (const [index, attemptValue] of (stage.attempts as Array<Record<string, unknown>>).entries()) {
      const attempt = attemptValue as Record<string, unknown>;
      if (!attempt || attempt.attempt !== index + 1 || typeof attempt.operation_id !== "string" ||
        !idPattern.test(attempt.operation_id) || !validDate(attempt.started_at) ||
        !["running", "succeeded", "failed", "cancelled"].includes(attempt.status as string) ||
        !Array.isArray(attempt.input_refs) || !Array.isArray(attempt.retry_evidence_refs) ||
        !Array.isArray(attempt.output_refs) || !Array.isArray(attempt.gate_evidence_refs)) {
        fail("pipeline_instance_attempt_invalid", `pipeline_instance_attempt_invalid:${stage.stage_id}`);
      }
      validateRefs(attempt.input_refs, stage.required_inputs as string[], "pipeline_instance_attempt_inputs");
      validateStringRefs(attempt.retry_evidence_refs, "pipeline_instance_retry_evidence_refs");
      validateRefs(attempt.output_refs, attempt.status === "succeeded" ? stage.required_outputs as string[] : [], "pipeline_instance_attempt_outputs");
      validateStringRefs(attempt.gate_evidence_refs, "pipeline_instance_attempt_gate_evidence_refs");
      if (attempt.status === "succeeded" && (attempt.gate_evidence_refs as string[]).length === 0) {
        fail("pipeline_instance_attempt_state_invalid", `pipeline_instance_attempt_state_invalid:${stage.stage_id}`);
      }
      if ((attempt.status === "running" && index !== (stage.attempts as unknown[]).length - 1) ||
        (attempt.status !== "running" && !validDate(attempt.completed_at))) {
        fail("pipeline_instance_attempt_state_invalid", `pipeline_instance_attempt_state_invalid:${stage.stage_id}`);
      }
    }
    if (stage.status === "running" && (stage.attempts as Array<Record<string, unknown>>).at(-1)?.status !== "running" ||
      stage.status === "succeeded" && (stage.attempts as Array<Record<string, unknown>>).at(-1)?.status !== "succeeded" ||
      stage.status === "failed" && (stage.attempts as Array<Record<string, unknown>>).at(-1)?.status !== "failed") {
      fail("pipeline_instance_attempt_state_invalid", `pipeline_instance_attempt_state_invalid:${stage.stage_id}`);
    }
    ids.add(stage.stage_id);
  }
  for (const value of instance.stages) {
    const stage = value as Record<string, unknown>;
    if ((stage.depends_on as string[]).some((dependency) => !ids.has(dependency)) ||
      (typeof stage.blocked_by === "string" && !ids.has(stage.blocked_by))) {
      fail("pipeline_instance_dependency_unknown", `pipeline_instance_dependency_unknown:${stage.stage_id}`);
    }
  }
  if ((instance.revision as number) !== instance.transitions.length) fail("pipeline_instance_revision_invalid");
  const operationIds = new Set<string>();
  for (const value of instance.transitions) {
    const transition = value as Record<string, unknown>;
    if (!Number.isSafeInteger(transition.sequence) || transition.sequence !== operationIds.size + 1 ||
      typeof transition.operation_id !== "string" || operationIds.has(transition.operation_id) ||
      !idPattern.test(transition.operation_id) || typeof transition.action !== "string" ||
      typeof transition.entity_id !== "string" || typeof transition.actor !== "string" || !transition.actor ||
      typeof transition.from !== "string" || typeof transition.to !== "string" ||
      !validDate(transition.occurred_at) || typeof transition.command_sha256 !== "string" ||
      !sha256Pattern.test(transition.command_sha256) || !Array.isArray(transition.evidence_refs)) {
      fail("pipeline_instance_transition_invalid");
    }
    if ((transition.evidence_refs as unknown[]).some((ref) => typeof ref !== "string" || !ref)) {
      fail("pipeline_instance_transition_invalid");
    }
    operationIds.add(transition.operation_id);
  }
  if (instance.exception_route !== null) {
    const route = instance.exception_route as Record<string, unknown>;
    if (!route || typeof route.stage_id !== "string" || !ids.has(route.stage_id) ||
      !exceptionRoutes.has(route.on_exhausted as string) ||
      !["open", "retry_authorized", "retry_in_progress", "resolved"].includes(route.status as string) ||
      typeof route.failure_ref !== "string" || !route.failure_ref || !Array.isArray(route.resolution_refs) ||
      (route.resolution_refs as unknown[]).some((ref) => typeof ref !== "string" || !ref)) {
      fail("pipeline_instance_exception_route_invalid");
    }
    const routeStage = instance.stages.find((stage) => (stage as Record<string, unknown>).stage_id === route.stage_id) as Record<string, unknown>;
    if (routeStage.status !== "failed" && route.status !== "resolved" &&
      !(route.status === "retry_in_progress" && routeStage.status === "running")) {
      fail("pipeline_instance_exception_route_invalid");
    }
    if ((route.status === "open" && instance.status !== route.on_exhausted) ||
      (["retry_authorized", "retry_in_progress"].includes(route.status as string) && instance.status !== "running")) {
      fail("pipeline_instance_exception_route_invalid");
    }
  }
}

export function transitionPipelineRun(
  instance: PipelineInstance,
  input: { operationId: string; actor: string; to: string; evidenceRefs?: string[]; occurredAt?: string },
): PipelineInstance {
  validatePipelineInstance(instance);
  if (!runStatuses.has(input.to)) fail("run_status_invalid");
  const occurredAt = assertCommand(input);
  const evidenceRefs = validateStringRefs(input.evidenceRefs ?? [], "run_evidence_refs");
  const action = `run.${input.to}`;
  const command = { to: input.to, evidenceRefs };
  const commandHash = hash({ action, entityId: "run", actor: input.actor, command });
  const prior = findPriorOperation(instance, input.operationId, action, "run", commandHash);
  if (prior) return prior;
  if (input.to !== instance.status && !runTransitions[instance.status]?.includes(input.to)) {
    fail("run_transition_invalid", `run_transition_invalid:${instance.status}:${input.to}`);
  }
  if (input.to === "completed" && instance.stages.some((stage) => !["succeeded", "skipped"].includes(stage.status))) {
    fail("run_completion_gate_blocked");
  }
  if (input.to === "completed") {
    const outputs = new Set(instance.stages.filter((stage) => stage.status === "succeeded").flatMap((stage) => stage.output_refs.map((ref) => ref.name)));
    if (instance.required_pipeline_outputs.some((output) => !outputs.has(output))) fail("run_required_output_missing");
  }
  if (input.to === "needs_input") fail("needs_input_requires_stage_exception_route");
  if (instance.status === "needs_input" && input.to === "running") {
    if (evidenceRefs.length === 0 || !instance.exception_route || instance.exception_route.on_exhausted !== "needs_input") {
      fail("exception_resolution_required");
    }
    const previousResolutions = new Set(instance.transitions
      .filter((transition) => transition.action === "run.running")
      .flatMap((transition) => transition.evidence_refs as string[]));
    if (evidenceRefs.every((ref) => previousResolutions.has(ref))) fail("exception_resolution_requires_new_evidence");
  }
  return recordTransition({
    instance, operationId: input.operationId, actor: input.actor, occurredAt, action, entityId: "run",
    from: instance.status, to: input.to, evidenceRefs, command,
    apply: (next) => {
      const priorStatus = next.status;
      next.status = input.to;
      if (priorStatus === "needs_input" && input.to === "running" && next.exception_route) {
        const route = next.exception_route;
        const stage = findStage(next, route.stage_id as string);
        stage.max_attempts += 1;
        route.status = "retry_authorized";
        route.resolution_refs = [...evidenceRefs];
      }
      if (input.to === "cancelled") {
        for (const stage of next.stages) {
          if (["pending", "running", "blocked"].includes(stage.status)) {
            stage.status = "cancelled";
            if (stage.attempts.length && stage.attempts[stage.attempts.length - 1].status === "running") {
              stage.attempts[stage.attempts.length - 1].status = "cancelled";
              stage.attempts[stage.attempts.length - 1].completed_at = occurredAt;
            }
          }
        }
      }
    },
  });
}

export function startPipelineStage(
  instance: PipelineInstance,
  stageId: string,
  input: {
    operationId: string;
    actor: string;
    inputRefs: StageArtifactRef[];
    retryEvidenceRefs?: string[];
    occurredAt?: string;
  },
): PipelineInstance {
  validatePipelineInstance(instance);
  const stage = findStage(instance, stageId);
  const occurredAt = assertCommand(input);
  const inputRefs = validateRefs(input.inputRefs, stage.required_inputs, "stage_input_refs");
  const retryEvidenceRefs = validateStringRefs(input.retryEvidenceRefs ?? [], "retry_evidence_refs");
  const action = "stage.start";
  const command = { inputRefs, retryEvidenceRefs };
  const commandHash = hash({ action, entityId: stageId, actor: input.actor, command });
  const prior = findPriorOperation(instance, input.operationId, action, stageId, commandHash);
  if (prior) return prior;
  if (instance.status !== "running") fail("run_not_running", `run_not_running:${instance.status}`);
  if (stage.status === "pending") {
    if (stage.depends_on.some((dependency) => findStage(instance, dependency).status !== "succeeded")) {
      fail("stage_gate_blocked", `stage_gate_blocked:${stageId}`);
    }
  } else if (stage.status === "failed") {
    if (stage.attempt >= stage.max_attempts) fail("stage_retries_exhausted", `stage_retries_exhausted:${stageId}`);
    if (retryEvidenceRefs.length === 0) fail("retry_evidence_required");
    const previousRetryRefs = new Set(stage.attempts.flatMap((attempt) => (attempt.retry_evidence_refs as string[] | undefined) ?? []));
    if (retryEvidenceRefs.every((ref) => previousRetryRefs.has(ref))) fail("retry_requires_new_evidence");
  } else {
    fail("stage_not_startable", `stage_not_startable:${stageId}:${stage.status}`);
  }
  return recordTransition({
    instance, operationId: input.operationId, actor: input.actor, occurredAt, action, entityId: stageId,
    from: stage.status, to: "running", evidenceRefs: retryEvidenceRefs, command,
    apply: (next) => {
      const target = findStage(next, stageId);
      target.attempt += 1;
      target.status = "running";
      target.failure_ref = null;
      target.attempts.push({
        attempt: target.attempt,
        operation_id: input.operationId,
        started_at: occurredAt,
        input_refs: inputRefs,
        retry_evidence_refs: retryEvidenceRefs,
        output_refs: [],
        gate_evidence_refs: [],
        status: "running",
      });
      if (next.exception_route?.stage_id === stageId && next.exception_route.status === "retry_authorized") {
        next.exception_route.status = "retry_in_progress";
      }
    },
  });
}

export function completePipelineStage(
  instance: PipelineInstance,
  stageId: string,
  input: { operationId: string; actor: string; outputRefs: StageArtifactRef[]; gateEvidenceRefs: string[]; occurredAt?: string },
): PipelineInstance {
  validatePipelineInstance(instance);
  const stage = findStage(instance, stageId);
  const occurredAt = assertCommand(input);
  const outputRefs = validateRefs(input.outputRefs, stage.required_outputs, "stage_output_refs");
  const gateEvidenceRefs = validateStringRefs(input.gateEvidenceRefs, "gate_evidence_refs", { nonEmpty: true });
  const action = "stage.complete";
  const command = { outputRefs, gateEvidenceRefs };
  const commandHash = hash({ action, entityId: stageId, actor: input.actor, command });
  const prior = findPriorOperation(instance, input.operationId, action, stageId, commandHash);
  if (prior) return prior;
  if (instance.status !== "running" || stage.status !== "running") fail("stage_not_running", `stage_not_running:${stageId}`);
  return recordTransition({
    instance, operationId: input.operationId, actor: input.actor, occurredAt, action, entityId: stageId,
    from: "running", to: "succeeded", evidenceRefs: gateEvidenceRefs, command,
    apply: (next) => {
      const target = findStage(next, stageId);
      target.status = "succeeded";
      target.output_refs = outputRefs;
      target.gate_evidence_refs = gateEvidenceRefs;
      const attempt = target.attempts[target.attempts.length - 1];
      attempt.status = "succeeded";
      attempt.completed_at = occurredAt;
      attempt.output_refs = outputRefs;
      attempt.gate_evidence_refs = gateEvidenceRefs;
      for (const dependent of next.stages) {
        if (dependent.status === "blocked" && dependent.blocked_by === stageId) {
          dependent.status = "pending";
          delete dependent.blocked_by;
        }
      }
      if (next.exception_route?.stage_id === stageId && next.exception_route.status === "retry_in_progress") {
        next.exception_route.status = "resolved";
        next.exception_route.resolved_at = occurredAt;
      }
    },
  });
}

export function failPipelineStage(
  instance: PipelineInstance,
  stageId: string,
  input: { operationId: string; actor: string; failureRef: string; occurredAt?: string },
): PipelineInstance {
  validatePipelineInstance(instance);
  const stage = findStage(instance, stageId);
  const occurredAt = assertCommand(input);
  requireText(input.failureRef, "failure_ref_required");
  const action = "stage.fail";
  const command = { failureRef: input.failureRef };
  const commandHash = hash({ action, entityId: stageId, actor: input.actor, command });
  const prior = findPriorOperation(instance, input.operationId, action, stageId, commandHash);
  if (prior) return prior;
  if (instance.status !== "running" || stage.status !== "running") fail("stage_not_running", `stage_not_running:${stageId}`);
  const exhausted = stage.attempt >= stage.max_attempts;
  const route = exhausted ? stage.on_exhausted : null;
  const runStatusOnExhaustion = route === "needs_input" ? "needs_input" : route === "cancel_run" ? "cancelled" : "failed";
  return recordTransition({
    instance, operationId: input.operationId, actor: input.actor, occurredAt, action, entityId: stageId,
    from: "running", to: "failed", evidenceRefs: [input.failureRef], command,
    apply: (next) => {
      const target = findStage(next, stageId);
      target.status = "failed";
      target.failure_ref = input.failureRef;
      const attempt = target.attempts[target.attempts.length - 1];
      attempt.status = "failed";
      attempt.completed_at = occurredAt;
      attempt.failure_ref = input.failureRef;
      if (!exhausted) return;
      next.exception_route = {
        stage_id: stageId,
        on_exhausted: route,
        status: "open",
        failure_ref: input.failureRef,
        resolution_refs: [],
      };
      next.status = runStatusOnExhaustion;
      const descendants = new Set<string>([stageId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const candidate of next.stages) {
          if (!descendants.has(candidate.stage_id) && candidate.depends_on.some((dependency) => descendants.has(dependency))) {
            descendants.add(candidate.stage_id);
            changed = true;
          }
        }
      }
      for (const candidate of next.stages) {
        if (candidate.stage_id !== stageId && descendants.has(candidate.stage_id) && candidate.status === "pending") {
          candidate.status = "blocked";
          candidate.blocked_by = stageId;
        }
        if (runStatusOnExhaustion === "cancelled" && ["pending", "running", "blocked"].includes(candidate.status)) {
          candidate.status = "cancelled";
          if (candidate.attempts.length && candidate.attempts[candidate.attempts.length - 1].status === "running") {
            candidate.attempts[candidate.attempts.length - 1].status = "cancelled";
            candidate.attempts[candidate.attempts.length - 1].completed_at = occurredAt;
          }
        }
      }
    },
  });
}

export function skipPipelineStage(
  instance: PipelineInstance,
  stageId: string,
  input: { operationId: string; actor: string; authorizationRef: string; occurredAt?: string },
): PipelineInstance {
  validatePipelineInstance(instance);
  const stage = findStage(instance, stageId);
  const occurredAt = assertCommand(input);
  requireText(input.authorizationRef, "skip_authorization_required");
  const action = "stage.skip";
  const command = { authorizationRef: input.authorizationRef };
  const commandHash = hash({ action, entityId: stageId, actor: input.actor, command });
  const prior = findPriorOperation(instance, input.operationId, action, stageId, commandHash);
  if (prior) return prior;
  if (instance.status !== "running" || stage.status !== "pending" || !stage.skippable) fail("stage_skip_not_allowed");
  if (stage.required_outputs.some((output) => instance.required_pipeline_outputs.includes(output))) {
    fail("stage_skip_required_output", `stage_skip_required_output:${stageId}`);
  }
  if (stage.depends_on.some((dependency) => findStage(instance, dependency).status !== "succeeded")) {
    fail("stage_gate_blocked", `stage_gate_blocked:${stageId}`);
  }
  return recordTransition({
    instance, operationId: input.operationId, actor: input.actor, occurredAt, action, entityId: stageId,
    from: "pending", to: "skipped", evidenceRefs: [input.authorizationRef], command,
    apply: (next) => { findStage(next, stageId).status = "skipped"; },
  });
}
