import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { atomicWriteText } from "./project-storage.mts";
import { canonicalJson } from "../../domain/canonical-json.mts";
import { PipelineLifecycleError, validatePipelineInstance, type PipelineInstance } from "../../application/pipeline-lifecycle.mts";

export class PipelineInstanceStorageError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "PipelineInstanceStorageError";
    this.code = code;
  }
}

function stateDigest(value: Record<string, unknown>): string {
  const { state_sha256: _stateSha256, ...state } = value;
  return createHash("sha256").update(canonicalJson(state)).digest("hex");
}

function instanceFile(rootDir: string, instance: PipelineInstance): { relativePath: string; absolutePath: string } {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(instance.run_id) ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(instance.pipeline_instance_id)) {
    throw new PipelineInstanceStorageError("pipeline_instance_identity_invalid", "pipeline_instance_identity_invalid");
  }
  const relativePath = `build/runs/${instance.run_id}/pipeline-instances/${instance.pipeline_instance_id}.json`;
  const root = resolve(rootDir);
  const absolutePath = resolve(root, relativePath);
  const relation = relative(root, absolutePath);
  if (relation === ".." || relation.startsWith(`..${sep}`)) {
    throw new PipelineInstanceStorageError("pipeline_instance_outside_project_root", "pipeline_instance_outside_project_root");
  }
  return { relativePath, absolutePath };
}

function validatePersisted(value: Record<string, unknown>): PipelineInstance {
  try {
    validatePipelineInstance(value);
  } catch (error) {
    if (error instanceof PipelineLifecycleError) {
      throw new PipelineInstanceStorageError(error.code, error.message);
    }
    throw error;
  }
  if (typeof value.state_sha256 !== "string" || value.state_sha256 !== stateDigest(value)) {
    throw new PipelineInstanceStorageError("pipeline_instance_hash_mismatch", "pipeline_instance_hash_mismatch");
  }
  return value as PipelineInstance;
}

export async function persistPipelineInstance(rootDir: string, instance: PipelineInstance) {
  try {
    validatePipelineInstance(instance);
  } catch (error) {
    if (error instanceof PipelineLifecycleError) {
      throw new PipelineInstanceStorageError(error.code, error.message);
    }
    throw error;
  }
  const { relativePath, absolutePath } = instanceFile(rootDir, instance);
  const { state_sha256: _priorHash, ...state } = instance;
  const existingText = await readFile(absolutePath, "utf8").catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  });
  if (existingText !== null) {
    const existing = validatePersisted(JSON.parse(existingText) as Record<string, unknown>);
    const { state_sha256: _existingHash, ...existingState } = existing;
    if (existing.pipeline_snapshot_sha256 !== instance.pipeline_snapshot_sha256 ||
      existing.pipeline_instance_id !== instance.pipeline_instance_id) {
      throw new PipelineInstanceStorageError("pipeline_instance_identity_conflict", "pipeline_instance_identity_conflict");
    }
    const commonTransitions = Math.min(existing.transitions.length, instance.transitions.length);
    for (let index = 0; index < commonTransitions; index += 1) {
      if (canonicalJson(existing.transitions[index]) !== canonicalJson(instance.transitions[index])) {
        throw new PipelineInstanceStorageError("pipeline_instance_history_conflict", "pipeline_instance_history_conflict");
      }
    }
    if (instance.transitions.length < existing.transitions.length ||
      (instance.transitions.length === existing.transitions.length &&
        canonicalJson(existingState) !== canonicalJson(state))) {
      throw new PipelineInstanceStorageError("pipeline_instance_history_regressed", "pipeline_instance_history_regressed");
    }
    if (instance.transitions.length > existing.transitions.length &&
      instance.revision !== existing.revision + (instance.transitions.length - existing.transitions.length)) {
      throw new PipelineInstanceStorageError("pipeline_instance_revision_conflict", "pipeline_instance_revision_conflict");
    }
  }
  const digest = stateDigest(state);
  const persisted = { ...state, state_sha256: digest };
  await atomicWriteText(resolve(rootDir), relativePath, `${JSON.stringify(persisted, null, 2)}\n`, {
    validate: (text) => {
      try {
        validatePersisted(JSON.parse(text) as Record<string, unknown>);
        return true;
      } catch (error) {
        return error instanceof PipelineInstanceStorageError ? error.code : "pipeline_instance_invalid_json";
      }
    },
  });
  return Object.freeze({ ref: relativePath, sha256: digest, instance: persisted as PipelineInstance });
}

export async function readPipelineInstance(rootDir: string, runId: string, pipelineInstanceId: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(runId) || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pipelineInstanceId)) {
    throw new PipelineInstanceStorageError("pipeline_instance_identity_invalid", "pipeline_instance_identity_invalid");
  }
  const root = resolve(rootDir);
  const ref = `build/runs/${runId}/pipeline-instances/${pipelineInstanceId}.json`;
  const path = resolve(root, ref);
  const relation = relative(root, path);
  if (relation === ".." || relation.startsWith(`..${sep}`)) {
    throw new PipelineInstanceStorageError("pipeline_instance_outside_project_root", "pipeline_instance_outside_project_root");
  }
  const value = validatePersisted(JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>);
  if (value.run_id !== runId || value.pipeline_instance_id !== pipelineInstanceId) {
    throw new PipelineInstanceStorageError("pipeline_instance_identity_conflict", "pipeline_instance_identity_conflict");
  }
  return Object.freeze({ ref, sha256: value.state_sha256!, instance: value });
}
