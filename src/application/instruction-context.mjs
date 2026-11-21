import { ContextArtifactError, readContextArtifact } from "../adapters/local/context-artifacts.mjs";

const INITIAL_SOURCE_ARTIFACTS = ["AGENTS.md", "MEMORY.md", "LOG.md", "harness-build.yaml"];

function scalar(text, key) {
  const match = text.match(new RegExp(`^${key}:\\s*(.*?)\\s*$`, "m"));
  return match?.[1]?.replace(/^['"]|['"]$/g, "") ?? null;
}

function matchingPlanRow(plan, workItemId) {
  const row = plan.split(/\r?\n/).find((line) => line.startsWith(`| ${workItemId} |`));
  if (!row) throw new ContextArtifactError("build_plan_item_missing", `The active build plan does not define ${workItemId}.`);
  return row;
}

/**
 * Builds the mandatory first-run context from durable artifacts. It deliberately
 * does not accept chat history and fails if the persisted next work item differs.
 */
export async function loadInitialInstructionContext({ sourceRoot, blueprintRoot, workItemId, handoffPath, buildPlanPath = "24_PLANO_MESTRE_DE_CONSTRUCAO_DO_HARNESS.md" } = {}) {
  if (!sourceRoot || !blueprintRoot || !workItemId || !handoffPath) {
    throw new ContextArtifactError("instruction_context_arguments_invalid", "sourceRoot, blueprintRoot, workItemId, and handoffPath are required.");
  }
  const sourceArtifacts = await Promise.all(INITIAL_SOURCE_ARTIFACTS.map((path) => readContextArtifact(sourceRoot, path)));
  const byPath = Object.fromEntries(sourceArtifacts.map((artifact) => [artifact.path, artifact]));
  const nextReadyItem = scalar(byPath["harness-build.yaml"].content, "next_ready_item");
  if (nextReadyItem !== workItemId) {
    throw new ContextArtifactError("work_item_not_ready", `Requested ${workItemId}; persisted next_ready_item is ${nextReadyItem ?? "unset"}.`);
  }
  const [plan, handoff] = await Promise.all([
    readContextArtifact(blueprintRoot, buildPlanPath),
    readContextArtifact(sourceRoot, handoffPath),
  ]);
  const planItem = matchingPlanRow(plan.content, workItemId);
  return {
    kind: "initial_instruction_context",
    workItemId,
    readOrder: [...INITIAL_SOURCE_ARTIFACTS, `${buildPlanPath}#${workItemId}`, handoffPath],
    artifacts: {
      agents: byPath["AGENTS.md"],
      memory: byPath["MEMORY.md"],
      log: byPath["LOG.md"],
      buildState: byPath["harness-build.yaml"],
      plan: { ...plan, selectedItem: planItem },
      handoff,
    },
  };
}

/** Later reads are intentionally explicit and do not rehydrate an entire transcript or repository. */
export async function loadTaskArtifacts({ sourceRoot, references } = {}) {
  if (!sourceRoot || !Array.isArray(references) || references.length === 0) {
    throw new ContextArtifactError("task_artifact_references_required", "Task context requires one or more explicit artifact references.");
  }
  const artifacts = await Promise.all(references.map((path) => readContextArtifact(sourceRoot, path)));
  return { kind: "task_artifact_context", artifacts, requestedReferences: [...references] };
}
