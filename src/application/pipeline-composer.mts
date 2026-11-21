import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";
import { validatePipelineGraph } from "./pipeline-graph.mts";

export class PipelineCompositionError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelineCompositionError";
    this.code = code;
  }
}

type Pipeline = Record<string, unknown>;
type RoleRegistry = { get(roleId: string): Record<string, unknown> | null };
type ReusablePipeline = { ref: string; pipeline: Pipeline };

function requiredStrings(value: unknown, field: string, { nonEmpty = false } = {}): string[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0) || value.some((entry) => typeof entry !== "string" || !entry.trim())) {
    throw new PipelineCompositionError("composition_request_invalid", `${field}_invalid`);
  }
  return [...new Set(value)];
}

function dependencyClosure(stageIds: string[], stages: Map<string, Record<string, unknown>>): Set<string> {
  const included = new Set<string>();
  const visiting = new Set<string>();
  const visit = (stageId: string): void => {
    if (included.has(stageId)) return;
    if (visiting.has(stageId)) throw new PipelineCompositionError("composition_stage_cycle", `composition_stage_cycle:${stageId}`);
    const stage = stages.get(stageId);
    if (!stage) throw new PipelineCompositionError("composition_stage_unknown", `composition_stage_unknown:${stageId}`);
    visiting.add(stageId);
    const dependencies = stage.depends_on ?? [];
    if (!Array.isArray(dependencies) || dependencies.some((dependency) => typeof dependency !== "string")) {
      throw new PipelineCompositionError("composition_stage_dependencies_invalid", `composition_stage_dependencies_invalid:${stageId}`);
    }
    for (const dependency of dependencies as string[]) visit(dependency);
    visiting.delete(stageId);
    included.add(stageId);
  };
  for (const id of stageIds) visit(id);
  return included;
}

function clonePipeline(pipeline: Pipeline): Pipeline {
  return JSON.parse(JSON.stringify(pipeline)) as Pipeline;
}

export function composePipeline({
  request,
  registry,
  stageCatalog,
  reusablePipelines = [],
}: {
  request: {
    requestId: string;
    runId: string;
    objective: string;
    requiredStageIds: string[];
    inputs: string[];
    requiredOutputs?: string[];
    terminalConditions: string[];
    provenanceSources: string[];
  };
  registry: RoleRegistry;
  stageCatalog: Array<Record<string, unknown>>;
  reusablePipelines?: ReusablePipeline[];
}) {
  if (!request || !/^[a-z][a-z0-9._-]*$/.test(request.requestId) ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(request.runId) || !request.objective?.trim()) {
    throw new PipelineCompositionError("composition_request_invalid", "composition_request_identity_invalid");
  }
  const requiredStageIds = requiredStrings(request.requiredStageIds, "required_stage_ids", { nonEmpty: true });
  const inputs = requiredStrings(request.inputs, "inputs");
  const requiredOutputs = requiredStrings(request.requiredOutputs ?? [], "required_outputs");
  const terminalConditions = requiredStrings(request.terminalConditions, "terminal_conditions", { nonEmpty: true });
  const provenanceSources = requiredStrings(request.provenanceSources, "provenance_sources");
  if (!registry || typeof registry.get !== "function") throw new PipelineCompositionError("role_registry_required", "role_registry_required");
  if (!Array.isArray(stageCatalog)) throw new PipelineCompositionError("stage_catalog_invalid", "stage_catalog_invalid");

  const catalog = new Map<string, Record<string, unknown>>();
  for (const stage of stageCatalog) {
    const stageId = stage?.stage_id;
    if (typeof stageId !== "string" || !stageId) throw new PipelineCompositionError("stage_catalog_invalid", "stage_catalog_entry_invalid");
    if (catalog.has(stageId)) throw new PipelineCompositionError("stage_catalog_duplicate", `stage_catalog_duplicate:${stageId}`);
    catalog.set(stageId, stage);
  }
  const catalogClosure = dependencyClosure(requiredStageIds, catalog);

  const rejectedCandidates: Array<{ ref: string; reason: string }> = [];
  const eligible: Array<{ ref: string; pipeline: Pipeline; size: number }> = [];
  for (const candidate of reusablePipelines) {
    if (!candidate || typeof candidate.ref !== "string" || !candidate.ref) {
      throw new PipelineCompositionError("reusable_pipeline_ref_invalid", "reusable_pipeline_ref_invalid");
    }
    try {
      const validated = validatePipelineGraph({ pipeline: candidate.pipeline, registry });
      const candidateStages = new Map((candidate.pipeline.stages as Array<Record<string, unknown>>).map((stage) => [stage.stage_id as string, stage]));
      const requiredClosure = dependencyClosure(requiredStageIds, candidateStages);
      if (requiredClosure.size !== candidateStages.size ||
        !inputs.every((input) => (candidate.pipeline.inputs as string[]).includes(input)) ||
        !(candidate.pipeline.inputs as string[]).every((input) => inputs.includes(input)) ||
        !terminalConditions.every((condition) => (candidate.pipeline.terminal_conditions as string[]).includes(condition)) ||
        !requiredOutputs.every((output) => validated.outputs.includes(output))) {
        rejectedCandidates.push({ ref: candidate.ref, reason: "not_proportional_to_request" });
        continue;
      }
      eligible.push({ ref: candidate.ref, pipeline: candidate.pipeline, size: validated.order.length });
    } catch (error) {
      rejectedCandidates.push({ ref: candidate.ref, reason: error instanceof Error ? error.message : String(error) });
    }
  }

  eligible.sort((left, right) => left.size - right.size || left.ref.localeCompare(right.ref));
  const selected = eligible[0];
  let pipeline: Pipeline;
  let decision: "reused" | "composed";
  let selectedRef: string | null;
  let rationale: string;
  let executionOrder: string[];
  if (selected) {
    pipeline = clonePipeline(selected.pipeline);
    decision = "reused";
    selectedRef = selected.ref;
    executionOrder = validatePipelineGraph({ pipeline, registry }).order;
    rationale = `Reused the smallest valid pipeline covering the requested stages and contracts (${selected.ref}).`;
  } else {
    const stages = stageCatalog.filter((stage) => catalogClosure.has(stage.stage_id as string)).map(clonePipeline);
    const produced = new Set(stages.flatMap((stage) => stage.outputs as string[]));
    const externalInputs = [...new Set(stages.flatMap((stage) => stage.inputs as string[]).filter((input) => !produced.has(input)))];
    const missingInputs = externalInputs.filter((input) => !inputs.includes(input));
    if (missingInputs.length) {
      throw new PipelineCompositionError("composition_input_unprovided", `composition_input_unprovided:${missingInputs.join(",")}`);
    }
    const pipelineId = `temporary-${request.requestId}`;
    pipeline = {
      schema_version: 1,
      pipeline_id: pipelineId,
      version: "1.0.0",
      purpose: request.objective,
      kind: "temporary",
      inputs,
      stages,
      terminal_conditions: terminalConditions,
      provenance: { kind: "proposed", sources: [...new Set([`request:${request.requestId}`, ...provenanceSources])] },
    };
    const validated = validatePipelineGraph({ pipeline, registry });
    if (!requiredOutputs.every((output) => validated.outputs.includes(output))) {
      throw new PipelineCompositionError("composition_output_unprovided", `composition_output_unprovided:${requiredOutputs.filter((output) => !validated.outputs.includes(output)).join(",")}`);
    }
    decision = "composed";
    selectedRef = null;
    executionOrder = [...validated.order];
    rationale = eligible.length === 0
      ? `Composed the minimal dependency closure for the ${requiredStageIds.join(", ")} request; no proportional reusable pipeline was eligible.`
      : `Composed the minimal dependency closure for the ${requiredStageIds.join(", ")} request.`;
  }

  rejectedCandidates.sort((left, right) => left.ref.localeCompare(right.ref));
  const composition = {
    schema_version: 1,
    composition_id: `composition-${request.requestId}`,
    request_id: request.requestId,
    run_id: request.runId,
    decision,
    selected_pipeline_ref: selectedRef,
    rationale,
    rejected_candidates: rejectedCandidates,
    execution_order: executionOrder,
    provenance: { kind: "proposed", sources: [...new Set([`request:${request.requestId}`, ...provenanceSources, ...(selectedRef ? [selectedRef] : [])])] },
    pipeline,
  };
  const snapshotSha256 = createHash("sha256").update(canonicalJson(composition)).digest("hex");
  return Object.freeze({
    ...composition,
    snapshotRef: `sha256:${snapshotSha256}`,
    snapshotSha256,
  });
}
