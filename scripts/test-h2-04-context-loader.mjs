import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ContextArtifactError, readContextArtifact } from "../src/adapters/local/context-artifacts.mjs";
import { loadInitialInstructionContext, loadTaskArtifacts } from "../src/application/instruction-context.mjs";

const temp = await mkdtemp(join(tmpdir(), "harness-h2-04-"));
const source = join(temp, "source");
const blueprint = join(temp, "blueprint");
await Promise.all([mkdir(source), mkdir(blueprint)]);
await Promise.all([
  writeFile(join(source, "AGENTS.md"), "# source instructions\n"),
  writeFile(join(source, "MEMORY.md"), "# durable memory\n"),
  writeFile(join(source, "LOG.md"), "# durable log\n"),
  writeFile(join(source, "harness-build.yaml"), "next_ready_item: H2-04\n"),
  writeFile(join(source, "handoff.md"), "# previous handoff\n"),
  writeFile(join(source, "task.md"), "only requested task artifact\n"),
  writeFile(join(blueprint, "24_PLANO_MESTRE_DE_CONSTRUCAO_DO_HARNESS.md"), "| H2-04 | Context loader | H2-01/H2-03 | Durable context |\n"),
]);
const initial = await loadInitialInstructionContext({ sourceRoot: source, blueprintRoot: blueprint, workItemId: "H2-04", handoffPath: "handoff.md" });
assert.deepEqual(initial.readOrder, ["AGENTS.md", "MEMORY.md", "LOG.md", "harness-build.yaml", "24_PLANO_MESTRE_DE_CONSTRUCAO_DO_HARNESS.md#H2-04", "handoff.md"]);
assert.match(initial.artifacts.plan.selectedItem, /H2-04/);
assert.match(initial.artifacts.agents.sha256, /^[a-f0-9]{64}$/);
assert.equal((await loadTaskArtifacts({ sourceRoot: source, references: ["task.md"] })).artifacts[0].path, "task.md");
await assert.rejects(() => loadInitialInstructionContext({ sourceRoot: source, blueprintRoot: blueprint, workItemId: "H2-05", handoffPath: "handoff.md" }), (error) => error.code === "work_item_not_ready");
await assert.rejects(() => readContextArtifact(source, "../outside.md"), (error) => error.code === "instruction_artifact_outside_root");
await assert.rejects(() => loadTaskArtifacts({ sourceRoot: source, references: [] }), (error) => error.code === "task_artifact_references_required");
assert.ok(ContextArtifactError);
console.log("H2-04 contextual instruction loader tests passed.");
