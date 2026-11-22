import { readFile } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";

export class BuildRecoveryError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "BuildRecoveryError";
    this.code = code;
  }
}

type WorkItemStatus = "done" | "in_progress" | "ready" | "not_started" | "blocked" | "needs_decision";

interface PlanItem {
  id: string;
  title: string;
  dependsOn: string[];
}

interface BuildState {
  workspaceKind: string;
  productId: string;
  workMode: string;
  blueprintRoot: string;
  activeRunId: string | null;
  activeWorkItem: string | null;
  nextReadyItem: string | null;
  statuses: Map<string, WorkItemStatus>;
}

function scalar(document: string, name: string): string | null {
  const found = [...document.matchAll(new RegExp(`^${name}:\\s*(.*?)\\s*$`, "gm"))];
  if (found.length > 1) throw new BuildRecoveryError("build_state_field_duplicate", `build_state_field_duplicate:${name}`);
  if (!found.length) return null;
  const value = found[0][1].replace(/^["']|["']$/g, "");
  return value === "null" || value === "" ? null : value;
}

function nestedScalar(document: string, section: string, name: string): string | null {
  const lines = document.split(/\r?\n/);
  const sections = lines.reduce<number[]>((matches, line, index) => {
    if (line === `${section}:`) matches.push(index);
    return matches;
  }, []);
  if (sections.length > 1) throw new BuildRecoveryError("build_state_field_duplicate", `build_state_field_duplicate:${section}`);
  const start = sections[0] ?? -1;
  if (start < 0) return null;
  const sectionLines: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line && !/^\s/.test(line)) break;
    sectionLines.push(line);
  }
  const sectionContent = sectionLines.join("\n");
  const found = [...sectionContent.matchAll(new RegExp(`^\\s{2}${name}:\\s*(.*?)\\s*$`, "gm"))];
  if (found.length > 1) throw new BuildRecoveryError("build_state_field_duplicate", `build_state_field_duplicate:${section}.${name}`);
  if (!found.length) return null;
  const value = found[0][1].replace(/^["']|["']$/g, "");
  return value === "null" || value === "" ? null : value;
}

export function parseHarnessBuildState(document: string, sourceRoot: string): BuildState {
  const workspaceKind = scalar(document, "workspace_kind");
  const productId = scalar(document, "product_id");
  const workMode = scalar(document, "work_mode_default");
  const blueprintRoot = nestedScalar(document, "blueprint", "canonical_path");
  if (workspaceKind !== "harness_source" || productId !== "portable-engineering-harness" || workMode !== "harness_build") {
    throw new BuildRecoveryError("build_identity_invalid", "build_identity_invalid");
  }
  if (!blueprintRoot) throw new BuildRecoveryError("blueprint_path_missing", "blueprint_path_missing");
  const resolvedBlueprint = isAbsolute(blueprintRoot) ? resolve(blueprintRoot) : resolve(sourceRoot, blueprintRoot);
  const statuses = new Map<string, WorkItemStatus>();
  const seenItems = new Set<string>();
  let currentItem: string | null = null;
  for (const line of document.split(/\r?\n/)) {
    const item = line.match(/^  (H\d+-\d+):\s*$/);
    if (item) {
      if (seenItems.has(item[1])) throw new BuildRecoveryError("build_state_work_item_duplicate", `build_state_work_item_duplicate:${item[1]}`);
      seenItems.add(item[1]);
      currentItem = item[1];
      continue;
    }
    const status = line.match(/^\s{4}status:\s*([a-z_]+)\s*$/);
    if (status && currentItem) {
      if (!["done", "in_progress", "ready", "not_started", "blocked", "needs_decision"].includes(status[1])) {
        throw new BuildRecoveryError("build_state_status_invalid", `build_state_status_invalid:${currentItem}:${status[1]}`);
      }
      statuses.set(currentItem, status[1] as WorkItemStatus);
    }
    if (/^\S/.test(line) && !line.startsWith("work_items:")) currentItem = null;
  }
  return {
    workspaceKind,
    productId,
    workMode,
    blueprintRoot: resolvedBlueprint,
    activeRunId: scalar(document, "active_run_id"),
    activeWorkItem: scalar(document, "active_work_item"),
    nextReadyItem: scalar(document, "next_ready_item"),
    statuses,
  };
}

export function parseBuildPlan(document: string): PlanItem[] {
  const items: PlanItem[] = [];
  for (const line of document.split(/\r?\n/)) {
    const match = line.match(/^\|\s*(H\d+-\d+)\s*\|(.+)\|$/);
    if (!match) continue;
    const columns = match[2].split("|").map((cell) => cell.trim());
    if (columns.length < 3) throw new BuildRecoveryError("build_plan_row_invalid", `build_plan_row_invalid:${match[1]}`);
    const dependencyCell = columns[1];
    const ranges = [...dependencyCell.matchAll(/(H\d+)-(\d+)\s*–\s*(H\d+)-(\d+)/g)];
    let remaining = dependencyCell;
    const dependencies: string[] = [];
    for (const range of ranges) {
      const start = Number(range[2]);
      const end = Number(range[4]);
      if (range[1] !== range[3] || start > end || end - start > 100) {
        throw new BuildRecoveryError("build_plan_dependency_range_invalid", `build_plan_dependency_range_invalid:${range[0]}`);
      }
      for (let number = start; number <= end; number += 1) dependencies.push(`${range[1]}-${String(number).padStart(2, "0")}`);
      remaining = remaining.replace(range[0], "");
    }
    dependencies.push(...(remaining.match(/H\d+-\d+/g) ?? []));
    const dependsOn = [...new Set(dependencies)];
    items.push({ id: match[1], title: columns[0], dependsOn });
  }
  if (!items.length) throw new BuildRecoveryError("build_plan_items_missing", "build_plan_items_missing");
  const ids = new Set(items.map((item) => item.id));
  if (ids.size !== items.length) throw new BuildRecoveryError("build_plan_item_duplicate", "build_plan_item_duplicate");
  for (const item of items) {
    const unknown = item.dependsOn.filter((id) => !ids.has(id));
    if (unknown.length) throw new BuildRecoveryError("build_plan_dependency_unknown", `build_plan_dependency_unknown:${item.id}:${unknown.join(",")}`);
  }
  return items;
}

function assertKnownItem(itemId: string, plan: PlanItem[]): PlanItem {
  const item = plan.find((candidate) => candidate.id === itemId);
  if (!item) throw new BuildRecoveryError("build_item_unknown", `build_item_unknown:${itemId}`);
  return item;
}

export function selectReadyBuildItem(state: BuildState, plan: PlanItem[]) {
  if (state.activeWorkItem) {
    const active = assertKnownItem(state.activeWorkItem, plan);
    const status = state.statuses.get(active.id);
    if (status !== "in_progress") {
      throw new BuildRecoveryError("active_work_item_state_conflict", `active_work_item_state_conflict:${active.id}:${status ?? "missing"}`);
    }
    if (state.nextReadyItem !== active.id) {
      throw new BuildRecoveryError("next_ready_item_conflict", `next_ready_item_conflict:${state.nextReadyItem ?? "null"}:${active.id}`);
    }
    if (!state.activeRunId) throw new BuildRecoveryError("active_run_missing", `active_run_missing:${active.id}`);
    return Object.freeze({ decision: "resume_active" as const, workItem: Object.freeze({ ...active, status }), runId: state.activeRunId });
  }
  if (state.activeRunId) throw new BuildRecoveryError("active_work_item_missing", `active_work_item_missing:${state.activeRunId}`);
  const candidate = plan.find((item) => {
    const status = state.statuses.get(item.id) ?? "not_started";
    return (status === "ready" || status === "not_started") && item.dependsOn.every((dependency) => state.statuses.get(dependency) === "done");
  });
  if (!candidate) {
    if (state.nextReadyItem === null && plan.length > 0 &&
      plan.every((item) => state.statuses.get(item.id) === "done")) {
      return Object.freeze({
        decision: "maintenance_complete" as const,
        workItem: null,
        runId: null,
      });
    }
    throw new BuildRecoveryError("no_ready_work_item", "no_ready_work_item");
  }
  if (state.nextReadyItem !== candidate.id) {
    throw new BuildRecoveryError("next_ready_item_conflict", `next_ready_item_conflict:${state.nextReadyItem ?? "null"}:${candidate.id}`);
  }
  return Object.freeze({ decision: "start_ready" as const, workItem: Object.freeze({ ...candidate, status: state.statuses.get(candidate.id) ?? "not_started" }) });
}

export async function recoverHarnessBuildState(sourceRoot: string) {
  const root = resolve(sourceRoot);
  let stateDocument: string;
  try {
    stateDocument = await readFile(resolve(root, "harness-build.yaml"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new BuildRecoveryError("build_state_missing", "build_state_missing");
    throw error;
  }
  const state = parseHarnessBuildState(stateDocument, root);
  let planDocument: string;
  try {
    planDocument = await readFile(resolve(state.blueprintRoot, "24_PLANO_MESTRE_DE_CONSTRUCAO_DO_HARNESS.md"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new BuildRecoveryError("build_plan_missing", `build_plan_missing:${state.blueprintRoot}`);
    throw error;
  }
  const plan = parseBuildPlan(planDocument);
  if (state.activeRunId) {
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(state.activeRunId)) throw new BuildRecoveryError("active_run_id_invalid", "active_run_id_invalid");
    let runDocument: string;
    try {
      runDocument = await readFile(resolve(root, "build", "runs", state.activeRunId, "run.yaml"), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new BuildRecoveryError("active_run_record_missing", `active_run_record_missing:${state.activeRunId}`);
      throw error;
    }
    if (scalar(runDocument, "work_item_id") !== state.activeWorkItem) throw new BuildRecoveryError("active_run_work_item_mismatch", "active_run_work_item_mismatch");
    if (scalar(runDocument, "status") !== "in_progress") throw new BuildRecoveryError("active_run_status_conflict", `active_run_status_conflict:${scalar(runDocument, "status") ?? "missing"}`);
  }
  const selection = selectReadyBuildItem(state, plan);
  return Object.freeze({
    workspaceKind: state.workspaceKind,
    productId: state.productId,
    workMode: state.workMode,
    buildStateRef: "harness-build.yaml",
    planRef: resolve(state.blueprintRoot, "24_PLANO_MESTRE_DE_CONSTRUCAO_DO_HARNESS.md"),
    ...selection,
  });
}
