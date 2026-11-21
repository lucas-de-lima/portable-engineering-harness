import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";
import { atomicWriteText } from "./project-storage.mts";
import { canonicalJson } from "../../domain/canonical-json.mts";

export class PipelineSnapshotError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelineSnapshotError";
    this.code = code;
  }
}

function validRunId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
}

function snapshotForRun(composition: Record<string, unknown>, runId: string): Record<string, unknown> {
  if (!validRunId(runId)) throw new PipelineSnapshotError("snapshot_run_id_invalid", "snapshot_run_id_invalid");
  if (composition.schema_version !== 1 || composition.run_id !== runId || typeof composition.composition_id !== "string" ||
    !composition.pipeline || typeof composition.snapshotSha256 !== "string") {
    throw new PipelineSnapshotError("pipeline_composition_invalid", "pipeline_composition_invalid");
  }
  const { snapshotRef: _snapshotRef, snapshotSha256, ...snapshot } = composition;
  const digest = createHash("sha256").update(canonicalJson(snapshot)).digest("hex");
  if (digest !== snapshotSha256) throw new PipelineSnapshotError("snapshot_hash_mismatch", "snapshot_hash_mismatch");
  return snapshot;
}

export async function persistPipelineSnapshot(rootDir: string, runId: string, composition: Record<string, unknown>) {
  const snapshot = snapshotForRun(composition, runId);
  const digest = createHash("sha256").update(canonicalJson(snapshot)).digest("hex");
  const relativePath = `build/runs/${runId}/pipeline-snapshots/${digest}.json`;
  const content = `${canonicalJson(snapshot)}\n`;
  const path = resolve(rootDir, relativePath);
  const root = resolve(rootDir);
  const relation = relative(root, path);
  if (relation === ".." || relation.startsWith(`..${sep}`)) throw new PipelineSnapshotError("snapshot_outside_project_root", "snapshot_outside_project_root");
  await atomicWriteText(root, relativePath, content, {
    validate: (text) => {
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        return parsed.schema_version === 1 && parsed.run_id === runId &&
          createHash("sha256").update(canonicalJson(parsed)).digest("hex") === digest ? true : "snapshot_content_invalid";
      } catch {
        return "snapshot_content_invalid";
      }
    },
  });
  return Object.freeze({ snapshotRef: relativePath, sha256: digest });
}

export async function readPipelineSnapshot(rootDir: string, runId: string, snapshotRef: string) {
  if (!validRunId(runId) || typeof snapshotRef !== "string" ||
    !snapshotRef.startsWith(`build/runs/${runId}/pipeline-snapshots/`) || !snapshotRef.endsWith(".json")) {
    throw new PipelineSnapshotError("snapshot_ref_invalid", "snapshot_ref_invalid");
  }
  const path = resolve(rootDir, snapshotRef);
  const root = resolve(rootDir);
  const relation = relative(root, path);
  if (relation === ".." || relation.startsWith(`..${sep}`)) throw new PipelineSnapshotError("snapshot_outside_project_root", "snapshot_outside_project_root");
  const parsed = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
  if (parsed.schema_version !== 1 || parsed.run_id !== runId) throw new PipelineSnapshotError("snapshot_content_invalid", "snapshot_content_invalid");
  const digest = createHash("sha256").update(canonicalJson(parsed)).digest("hex");
  const expected = snapshotRef.split("/").at(-1)?.replace(/\.json$/, "");
  if (digest !== expected) throw new PipelineSnapshotError("snapshot_hash_mismatch", "snapshot_hash_mismatch");
  return Object.freeze({ snapshot: parsed, sha256: digest });
}
