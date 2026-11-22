import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  BuildRecoveryError,
  parseBuildPlan,
  parseHarnessBuildState,
  recoverHarnessBuildState,
  selectReadyBuildItem,
} from "../src/application/build-state-recovery.mts";

const sourceRoot = resolve(import.meta.dirname, "..");
const actual = await recoverHarnessBuildState(sourceRoot);
assert.equal(actual.workspaceKind, "harness_source");
assert.equal(actual.workMode, "harness_build");
assert.ok(["resume_active", "start_ready", "maintenance_complete"].includes(actual.decision));
if (actual.decision === "maintenance_complete") {
  assert.equal(actual.workItem, null);
  assert.equal(actual.runId, null);
} else {
  assert.match(actual.workItem.id, /^H\d+-\d+$/);
}
if (actual.decision === "resume_active") assert.ok(actual.runId);

const temporaryRoot = await mkdtemp(join(tmpdir(), "harness-build-recovery-h3-04-"));
try {
  const blueprintRoot = join(temporaryRoot, "blueprint");
  await mkdir(join(temporaryRoot, "build", "runs", "active-run"), { recursive: true });
  await mkdir(blueprintRoot);
  const plan = [
    "| ID | Trabalho | Depende de | Entrega |",
    "|---|---|---|---|",
    "| H0-08 | Freeze baseline | — | Frozen state |",
    "| H2-06 | Role registry | — | Registry |",
    "| H1-03 | Execution contracts | — | Schemas |",
    "| H1-06 | Logging policy | — | Event contract |",
    "| H3-01 | Storage layout | H1-06 | Storage layout |",
    "| H3-02 | Canonical memory | H3-01 | Memory index |",
    "| H3-03 | Run artifacts | H3-02/H1-06 | Persist run artifacts |",
    "| H3-04 | Recover state | H3-03/H0-08 | Resume by evidence |",
    "| H3-05 | Pipeline validator | H1-03/H2-06 | Validate graph |",
  ].join("\n");
  await writeFile(join(blueprintRoot, "24_PLANO_MESTRE_DE_CONSTRUCAO_DO_HARNESS.md"), plan);
  const stateText = [
    "workspace_kind: harness_source",
    "product_id: portable-engineering-harness",
    "work_mode_default: harness_build",
    "blueprint:",
    `  canonical_path: ${blueprintRoot}`,
    "active_run_id: active-run",
    "active_work_item: H3-03",
    "work_items:",
    "  H0-08:",
    "    status: done",
    "  H2-06:",
    "    status: done",
    "  H1-03:",
    "    status: done",
    "  H1-06:",
    "    status: done",
    "  H3-01:",
    "    status: done",
    "  H3-02:",
    "    status: done",
    "  H3-03:",
    "    status: in_progress",
    "  H3-04:",
    "    status: not_started",
    "  H3-05:",
    "    status: not_started",
    "next_ready_item: H3-03",
  ].join("\n");
  await writeFile(join(temporaryRoot, "harness-build.yaml"), stateText);
  await writeFile(join(temporaryRoot, "build", "runs", "active-run", "run.yaml"), "work_item_id: H3-03\nstatus: in_progress\n");
  const recoveredState = parseHarnessBuildState(stateText, temporaryRoot);
  const planItems = parseBuildPlan(plan);
  assert.deepEqual(planItems.find((item) => item.id === "H3-04")?.dependsOn, ["H3-03", "H0-08"]);
  const resumed = selectReadyBuildItem(recoveredState, planItems);
  assert.equal(resumed.decision, "resume_active");
  assert.equal(resumed.runId, "active-run");
  assert.equal(resumed.workItem.id, "H3-03");
  assert.throws(
    () => selectReadyBuildItem(parseHarnessBuildState(stateText.replace("next_ready_item: H3-03", "next_ready_item: H3-02"), temporaryRoot), planItems),
    (error) => error instanceof BuildRecoveryError && error.code === "next_ready_item_conflict",
  );

  const noActiveText = stateText
    .replace("active_run_id: active-run", "active_run_id: null")
    .replace("active_work_item: H3-03", "active_work_item: null")
    .replace("status: in_progress", "status: done")
    .replace("next_ready_item: H3-03", "next_ready_item: H3-04");
  const next = selectReadyBuildItem(parseHarnessBuildState(noActiveText, temporaryRoot), planItems);
  assert.equal(next.decision, "start_ready");
  assert.equal(next.workItem.id, "H3-04");
  const afterH304 = noActiveText.replace("  H3-04:\n    status: not_started", "  H3-04:\n    status: done")
    .replace("next_ready_item: H3-04", "next_ready_item: H3-05");
  assert.equal(selectReadyBuildItem(parseHarnessBuildState(afterH304, temporaryRoot), planItems).workItem.id, "H3-05");

  assert.throws(
    () => selectReadyBuildItem(parseHarnessBuildState(noActiveText.replace("next_ready_item: H3-04", "next_ready_item: H3-03"), temporaryRoot), planItems),
    (error) => error instanceof BuildRecoveryError && error.code === "next_ready_item_conflict",
  );
  assert.throws(
    () => parseHarnessBuildState(stateText.replace("workspace_kind: harness_source", "workspace_kind: managed_target"), temporaryRoot),
    (error) => error instanceof BuildRecoveryError && error.code === "build_identity_invalid",
  );
  assert.throws(
    () => parseHarnessBuildState(`${stateText}\nactive_work_item: H1-06`, temporaryRoot),
    (error) => error instanceof BuildRecoveryError && error.code === "build_state_field_duplicate",
  );
  assert.throws(
    () => parseBuildPlan("| H3-04 | Recover state | H9-99 | Output |"),
    (error) => error instanceof BuildRecoveryError && error.code === "build_plan_dependency_unknown",
  );
  const rangePlan = [
    "| H9-01 | First | — | Output |",
    "| H9-02 | Second | H9-01 | Output |",
    "| H9-03 | Third | H9-02 | Output |",
    "| H9-04 | Range consumer | H9-01–H9-03 | Output |",
  ].join("\n");
  assert.deepEqual(parseBuildPlan(rangePlan).find((item) => item.id === "H9-04")?.dependsOn, ["H9-01", "H9-02", "H9-03"]);
  assert.throws(
    () => parseHarnessBuildState(`${stateText}\nactive_work_item: H1-06`, temporaryRoot),
    (error) => error instanceof BuildRecoveryError && error.code === "build_state_field_duplicate",
  );
  await assert.rejects(
    recoverHarnessBuildState(join(temporaryRoot, "missing-root")),
    (error) => error instanceof BuildRecoveryError && error.code === "build_state_missing",
  );
  console.log("H3-04 build-state recovery and ready work-item selection tests passed.");
} finally {
  await rm(temporaryRoot, { recursive: true, force: true });
}
