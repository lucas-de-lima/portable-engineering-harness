const pillars = new Set(["architecture", "engineering", "backlog", "development", "cross_cutting"]);
const pipelineKinds = new Set(["upstream", "project", "temporary", "derived"]);
const executors = new Set(["agent", "deterministic_tool", "hybrid"]);
const provenanceKinds = new Set(["observed", "inferred", "proposed", "human_confirmed"]);

export class PipelineGraphError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelineGraphError";
    this.code = code;
  }
}

function requireText(value: unknown, code: string, field: string): asserts value is string {
  if (typeof value !== "string" || !value.trim()) throw new PipelineGraphError(code, `${field}_required`);
}

function stringArray(value: unknown, code: string, field: string, { nonEmpty = false } = {}): string[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0) || value.some((entry) => typeof entry !== "string" || !entry.trim())) {
    throw new PipelineGraphError(code, `${field}_invalid`);
  }
  const duplicates = value.filter((entry, index) => value.indexOf(entry) !== index);
  if (duplicates.length) throw new PipelineGraphError(`${field}_duplicate`, `${field}_duplicate:${duplicates[0]}`);
  return value;
}

export function validatePipelineGraph({ pipeline, registry } : { pipeline: Record<string, unknown>; registry: { get(roleId: string): Record<string, unknown> | null } }) {
  if (!pipeline || typeof pipeline !== "object") throw new PipelineGraphError("pipeline_required", "pipeline_required");
  if (!registry || typeof registry.get !== "function") throw new PipelineGraphError("role_registry_required", "role_registry_required");
  if (pipeline.schema_version !== 1) throw new PipelineGraphError("pipeline_schema_version_unsupported", "pipeline_schema_version_unsupported");
  requireText(pipeline.pipeline_id, "pipeline_id_invalid", "pipeline_id");
  if (!/^[a-z][a-z0-9._-]*$/.test(pipeline.pipeline_id)) throw new PipelineGraphError("pipeline_id_invalid", `pipeline_id_invalid:${pipeline.pipeline_id}`);
  requireText(pipeline.version, "pipeline_version_required", "version");
  requireText(pipeline.purpose, "pipeline_purpose_required", "purpose");
  if (!pipelineKinds.has(pipeline.kind as string)) throw new PipelineGraphError("pipeline_kind_invalid", `pipeline_kind_invalid:${String(pipeline.kind)}`);
  const pipelineInputs = stringArray(pipeline.inputs, "pipeline_inputs_invalid", "pipeline.inputs");
  stringArray(pipeline.terminal_conditions, "pipeline_terminal_conditions_invalid", "pipeline.terminal_conditions", { nonEmpty: true });
  const provenance = pipeline.provenance as Record<string, unknown> | undefined;
  if (!provenance || !provenanceKinds.has(provenance.kind as string)) throw new PipelineGraphError("pipeline_provenance_invalid", "pipeline_provenance_invalid");
  stringArray(provenance.sources, "pipeline_provenance_invalid", "pipeline.provenance.sources");
  if (!Array.isArray(pipeline.stages) || pipeline.stages.length === 0) throw new PipelineGraphError("pipeline_stages_required", "pipeline_stages_required");

  const stages = pipeline.stages as Array<Record<string, unknown>>;
  const stageMap = new Map<string, Record<string, unknown>>();
  for (const stage of stages) {
    if (!stage || typeof stage !== "object" || stage.schema_version !== 1) throw new PipelineGraphError("stage_contract_invalid", "stage_contract_invalid");
    requireText(stage.stage_id, "stage_id_invalid", "stage_id");
    if (!/^[a-z][a-z0-9._-]*$/.test(stage.stage_id)) throw new PipelineGraphError("stage_id_invalid", `stage_id_invalid:${stage.stage_id}`);
    if (stageMap.has(stage.stage_id)) throw new PipelineGraphError("stage_id_duplicate", `stage_id_duplicate:${stage.stage_id}`);
    stageMap.set(stage.stage_id, stage);
    requireText(stage.version, "stage_version_required", `stage:${stage.stage_id}.version`);
    requireText(stage.purpose, "stage_purpose_required", `stage:${stage.stage_id}.purpose`);
    if (!pillars.has(stage.pillar as string)) throw new PipelineGraphError("stage_pillar_invalid", `stage_pillar_invalid:${stage.stage_id}`);
    if (!executors.has(stage.executor_kind as string)) throw new PipelineGraphError("stage_executor_invalid", `stage_executor_invalid:${stage.stage_id}`);
    stringArray(stage.inputs, "stage_inputs_invalid", `stage:${stage.stage_id}.inputs`);
    stringArray(stage.outputs, "stage_outputs_invalid", `stage:${stage.stage_id}.outputs`, { nonEmpty: true });
    stringArray(stage.depends_on ?? [], "stage_dependencies_invalid", `stage:${stage.stage_id}.depends_on`);
    const roles = stringArray(stage.agent_roles ?? [], "stage_roles_invalid", `stage:${stage.stage_id}.agent_roles`);
    if ((stage.executor_kind === "agent" || stage.executor_kind === "hybrid") && roles.length === 0) {
      throw new PipelineGraphError("stage_role_required", `stage_role_required:${stage.stage_id}`);
    }
    if (stage.executor_kind === "deterministic_tool" && roles.length > 0) {
      throw new PipelineGraphError("deterministic_stage_has_agent", `deterministic_stage_has_agent:${stage.stage_id}`);
    }
    for (const roleId of roles) {
      const role = registry.get(roleId);
      if (!role) throw new PipelineGraphError("stage_role_unknown", `stage_role_unknown:${stage.stage_id}:${roleId}`);
      if (roleId !== "master" && role.pillar !== stage.pillar) {
        throw new PipelineGraphError("stage_role_pillar_mismatch", `stage_role_pillar_mismatch:${stage.stage_id}:${roleId}`);
      }
    }
    for (const field of ["completion_policy", "failure_policy", "retry_policy"]) {
      requireText(stage[field], "stage_policy_required", `stage:${stage.stage_id}.${field}`);
    }
  }

  const dependencies = new Map<string, string[]>();
  for (const [stageId, stage] of stageMap) {
    const refs = (stage.depends_on as string[] | undefined) ?? [];
    for (const dependency of refs) {
      if (!stageMap.has(dependency)) throw new PipelineGraphError("stage_dependency_unknown", `stage_dependency_unknown:${stageId}:${dependency}`);
      if (dependency === stageId) throw new PipelineGraphError("stage_dependency_self", `stage_dependency_self:${stageId}`);
    }
    dependencies.set(stageId, refs);
  }
  const order: string[] = [];
  const remaining = new Set(stageMap.keys());
  while (remaining.size) {
    const ready = stages.find((stage) => remaining.has(stage.stage_id as string) && dependencies.get(stage.stage_id as string)!.every((dependency) => !remaining.has(dependency)));
    if (!ready) throw new PipelineGraphError("pipeline_cycle_detected", `pipeline_cycle_detected:${[...remaining].join(",")}`);
    order.push(ready.stage_id as string);
    remaining.delete(ready.stage_id as string);
  }

  const transitiveDependencies = new Map<string, Set<string>>();
  for (const stageId of order) {
    const ancestors = new Set<string>();
    for (const dependency of dependencies.get(stageId) ?? []) {
      ancestors.add(dependency);
      for (const ancestor of transitiveDependencies.get(dependency) ?? []) ancestors.add(ancestor);
    }
    transitiveDependencies.set(stageId, ancestors);
  }
  const producers = new Map<string, string>();
  for (const [stageId, stage] of stageMap) {
    for (const output of stage.outputs as string[]) {
      if (pipelineInputs.includes(output)) throw new PipelineGraphError("pipeline_input_output_collision", `pipeline_input_output_collision:${output}`);
      if (producers.has(output)) throw new PipelineGraphError("pipeline_output_ambiguous", `pipeline_output_ambiguous:${output}:${producers.get(output)}:${stageId}`);
      producers.set(output, stageId);
    }
  }
  for (const [stageId, stage] of stageMap) {
    for (const input of stage.inputs as string[]) {
      const producer = producers.get(input);
      if (!producer && !pipelineInputs.includes(input)) throw new PipelineGraphError("stage_input_unprovided", `stage_input_unprovided:${stageId}:${input}`);
      if (producer && !transitiveDependencies.get(stageId)?.has(producer)) {
        throw new PipelineGraphError("stage_input_dependency_missing", `stage_input_dependency_missing:${stageId}:${input}:${producer}`);
      }
    }
  }
  return Object.freeze({ pipelineId: pipeline.pipeline_id, order: Object.freeze(order), stages: Object.freeze(stages), outputs: Object.freeze([...producers.keys()]) });
}
