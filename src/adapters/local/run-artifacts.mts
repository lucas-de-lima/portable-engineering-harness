import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, stat } from "node:fs/promises";
import { resolve, relative, sep } from "node:path";
import { atomicWriteText } from "./project-storage.mts";

export class RunArtifactError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "RunArtifactError";
    this.code = code;
  }
}

const eventClasses = new Set(["synthetic", "public", "internal", "confidential", "regulated", "secret"]);
const evidenceKinds = new Set(["file", "command", "test", "review", "approval", "source"]);
const evidenceResults = new Set(["passed", "failed", "observed", "not_applicable", "unknown"]);
const provenanceKinds = new Set(["observed", "inferred", "proposed", "human_confirmed"]);
const checkpointStatuses = new Set(["running", "paused", "needs_input", "failed", "cancelled", "completed"]);
const safeRunId = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function assertRunId(runId: string): void {
  if (!safeRunId.test(runId)) throw new RunArtifactError("run_id_invalid", `run_id_invalid:${runId}`);
}

function isWithin(root: string, candidate: string): boolean {
  const relation = relative(root, candidate);
  return relation === "" || (!relation.startsWith(`..${sep}`) && relation !== ".." && !relation.includes(`..${sep}`));
}

function requiredString(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || value.trim() === "") throw new RunArtifactError("artifact_field_invalid", `${field}_required`);
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function assertNoExtraKeys(value: Record<string, unknown>, allowed: string[], kind: string): void {
  const extra = Object.keys(value).filter((key) => !allowed.includes(key));
  if (extra.length) throw new RunArtifactError(`${kind}_field_not_allowed`, `${kind}_field_not_allowed:${extra.join(",")}`);
}

function validateEvent(event: Record<string, unknown>, runId: string): void {
  assertNoExtraKeys(event, ["schema_version", "event_id", "event_type", "occurred_at", "actor", "run_id", "correlation_id", "payload_classification", "caused_by", "artifact_refs"], "event");
  if (event.schema_version !== 1) throw new RunArtifactError("event_schema_version_unsupported", "event_schema_version_unsupported");
  for (const field of ["event_id", "event_type", "actor", "run_id", "correlation_id", "payload_classification"]) requiredString(event[field], field);
  if (event.run_id !== runId) throw new RunArtifactError("event_run_id_mismatch", "event_run_id_mismatch");
  if (!validDate(event.occurred_at)) throw new RunArtifactError("event_timestamp_invalid", "event_timestamp_invalid");
  if (!eventClasses.has(event.payload_classification as string)) throw new RunArtifactError("event_classification_invalid", "event_classification_invalid");
  if (event.payload_classification === "secret") throw new RunArtifactError("event_secret_payload_prohibited", "event_secret_payload_prohibited");
  if (event.caused_by !== undefined && event.caused_by !== null && (typeof event.caused_by !== "string" || !event.caused_by)) {
    throw new RunArtifactError("event_cause_invalid", "event_cause_invalid");
  }
  if (event.artifact_refs !== undefined && (!Array.isArray(event.artifact_refs) || event.artifact_refs.some((ref) => typeof ref !== "string" || !ref))) {
    throw new RunArtifactError("event_artifact_refs_invalid", "event_artifact_refs_invalid");
  }
}

function validateEvidenceIndex(index: ReturnType<typeof createEvidenceIndex>, runId: string, rootDir: string): void {
  if (index.schema_version !== 1 || index.run_id !== runId || !Array.isArray(index.evidence)) {
    throw new RunArtifactError("evidence_index_invalid", "evidence_index_invalid");
  }
  const root = resolve(rootDir);
  const ids = new Set<string>();
  const locations = new Set<string>();
  for (const item of index.evidence) {
    if (!item || typeof item !== "object") throw new RunArtifactError("evidence_record_invalid", "evidence_record_invalid");
    const record = item as Record<string, unknown>;
    if (record.schema_version !== 1 || typeof record.evidence_id !== "string" || !record.evidence_id ||
      typeof record.location !== "string" || !record.location || !evidenceKinds.has(record.kind as string) ||
      !evidenceResults.has(record.result as string) || !validDate(record.observed_at) ||
      !/^[a-f0-9]{64}$/.test(record.sha256 as string)) {
      throw new RunArtifactError("evidence_record_invalid", `evidence_record_invalid:${String(record.evidence_id ?? "")}`);
    }
    const provenance = record.provenance as Record<string, unknown> | undefined;
    if (!provenance || !provenanceKinds.has(provenance.kind as string) || !Array.isArray(provenance.sources) ||
      provenance.sources.some((source) => typeof source !== "string" || !source)) {
      throw new RunArtifactError("evidence_provenance_invalid", `evidence_provenance_invalid:${record.evidence_id}`);
    }
    const location = resolve(root, record.location);
    if (!isWithin(root, location)) throw new RunArtifactError("artifact_outside_project_root", `artifact_outside_project_root:${record.location}`);
    if (ids.has(record.evidence_id) || locations.has(record.location)) {
      throw new RunArtifactError("evidence_reference_duplicate", `evidence_reference_duplicate:${record.evidence_id}:${record.location}`);
    }
    ids.add(record.evidence_id);
    locations.add(record.location);
  }
}

function validateCheckpoint(checkpoint: Record<string, unknown>, runId: string): void {
  if (checkpoint.schema_version !== 1 || checkpoint.run_id !== runId || typeof checkpoint.checkpoint_id !== "string" ||
    !checkpoint.checkpoint_id || !checkpointStatuses.has(checkpoint.status as string) || !validDate(checkpoint.created_at) ||
    typeof checkpoint.summary !== "string" || !checkpoint.summary || typeof checkpoint.next_action !== "string" ||
    !checkpoint.next_action || !Array.isArray(checkpoint.completed_refs) ||
    checkpoint.completed_refs.some((ref) => typeof ref !== "string" || !ref) || !Array.isArray(checkpoint.remaining_work) ||
    checkpoint.remaining_work.some((item) => typeof item !== "string" || !item) ||
    !Array.isArray(checkpoint.evidence_refs) || checkpoint.evidence_refs.some((ref) => typeof ref !== "string" || !ref) ||
    (checkpoint.build_state_ref !== null && typeof checkpoint.build_state_ref !== "string")) {
    throw new RunArtifactError("checkpoint_invalid", "checkpoint_invalid");
  }
}

function validateHandoff(handoff: Record<string, unknown>, runId: string): void {
  if (handoff.schema_version !== 1 || handoff.run_id !== runId || typeof handoff.handoff_id !== "string" ||
    !handoff.handoff_id || typeof handoff.status !== "string" || !handoff.status ||
    !validDate(handoff.created_at) || typeof handoff.next_action !== "string" || !handoff.next_action ||
    !Array.isArray(handoff.completed_refs) || handoff.completed_refs.some((ref) => typeof ref !== "string" || !ref) ||
    !Array.isArray(handoff.remaining_work) || handoff.remaining_work.some((item) => typeof item !== "string") ||
    (handoff.evidence_refs !== undefined && (!Array.isArray(handoff.evidence_refs) || handoff.evidence_refs.some((ref) => typeof ref !== "string" || !ref)))) {
    throw new RunArtifactError("handoff_invalid", "handoff_invalid");
  }
}

function runDirectory(rootDir: string, runId: string): string {
  assertRunId(runId);
  return resolve(rootDir, "build", "runs", runId);
}

async function loadEventLines(path: string): Promise<Array<Record<string, unknown>>> {
  let content: string;
  try {
    content = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  if (!content) return [];
  const records: Array<Record<string, unknown>> = [];
  for (const [index, line] of content.split(/\r?\n/).entries()) {
    if (!line && index === content.split(/\r?\n/).length - 1) continue;
    if (!line.trim()) throw new RunArtifactError("event_log_blank_line", `event_log_blank_line:${index + 1}`);
    try {
      const event = JSON.parse(line) as Record<string, unknown>;
      records.push(event);
    } catch (error) {
      throw new RunArtifactError("event_log_corrupt", `event_log_corrupt:${index + 1}:${(error as Error).message}`);
    }
  }
  return records;
}

export async function readRunEvents(rootDir: string, runId: string): Promise<ReadonlyArray<Record<string, unknown>>> {
  const file = resolve(runDirectory(rootDir, runId), "events.jsonl");
  const records = await loadEventLines(file);
  const ids = new Set<string>();
  for (const event of records) {
    validateEvent(event, runId);
    const id = event.event_id as string;
    if (ids.has(id)) throw new RunArtifactError("event_id_duplicate", `event_id_duplicate:${id}`);
    ids.add(id);
  }
  return Object.freeze(records);
}

export async function appendRunEvent(rootDir: string, runId: string, event: Record<string, unknown>): Promise<void> {
  validateEvent(event, runId);
  const directory = runDirectory(rootDir, runId);
  const file = resolve(directory, "events.jsonl");
  const existing = await loadEventLines(file);
  const ids = new Set<string>();
  for (const prior of existing) {
    validateEvent(prior, runId);
    const id = prior.event_id as string;
    if (ids.has(id)) throw new RunArtifactError("event_id_duplicate", `event_id_duplicate:${id}`);
    ids.add(id);
  }
  if (ids.has(event.event_id as string)) throw new RunArtifactError("event_id_duplicate", `event_id_duplicate:${event.event_id}`);
  const root = resolve(rootDir);
  if (!isWithin(root, file)) throw new RunArtifactError("artifact_outside_project_root", "artifact_outside_project_root");
  await mkdir(directory, { recursive: true });
  const priorText = existing.length ? await readFile(file, "utf8") : "";
  const separator = existing.length && !priorText.endsWith("\n") ? "\n" : "";
  const handle = await open(file, "a");
  try {
    await handle.writeFile(`${separator}${JSON.stringify(event)}\n`, { encoding: "utf8" });
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export function createEvidenceIndex(runId: string): { schema_version: 1; run_id: string; evidence: Array<Record<string, unknown>> } {
  assertRunId(runId);
  return { schema_version: 1, run_id: runId, evidence: [] };
}

export async function addRunEvidence(
  rootDir: string,
  index: ReturnType<typeof createEvidenceIndex>,
  input: {
    evidenceId?: string;
    kind: string;
    location: string;
    observedAt?: string;
    result: string;
    provenance: { kind: string; sources: string[] };
  },
): Promise<ReturnType<typeof createEvidenceIndex>> {
  assertRunId(index.run_id);
  requiredString(input.kind, "kind");
  requiredString(input.location, "location");
  requiredString(input.result, "result");
  if (!evidenceKinds.has(input.kind)) throw new RunArtifactError("evidence_kind_invalid", `evidence_kind_invalid:${input.kind}`);
  if (!evidenceResults.has(input.result)) throw new RunArtifactError("evidence_result_invalid", `evidence_result_invalid:${input.result}`);
  if (!input.provenance || !provenanceKinds.has(input.provenance.kind) || !Array.isArray(input.provenance.sources) || input.provenance.sources.some((source) => typeof source !== "string" || !source)) {
    throw new RunArtifactError("evidence_provenance_invalid", "evidence_provenance_invalid");
  }
  const root = resolve(rootDir);
  const file = resolve(root, input.location);
  if (!isWithin(root, file)) throw new RunArtifactError("artifact_outside_project_root", `artifact_outside_project_root:${input.location}`);
  const metadata = await stat(file).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new RunArtifactError("evidence_file_missing", `evidence_file_missing:${input.location}`);
    throw error;
  });
  if (!metadata.isFile()) throw new RunArtifactError("evidence_not_file", `evidence_not_file:${input.location}`);
  const evidenceId = input.evidenceId ?? randomUUID();
  requiredString(evidenceId, "evidence_id");
  if (index.evidence.some((item) => item.evidence_id === evidenceId || item.location === input.location)) {
    throw new RunArtifactError("evidence_reference_duplicate", `evidence_reference_duplicate:${evidenceId}:${input.location}`);
  }
  const bytes = await readFile(file);
  const evidence = Object.freeze({
    schema_version: 1,
    evidence_id: evidenceId,
    kind: input.kind,
    location: input.location.replaceAll("\\", "/"),
    observed_at: input.observedAt ?? new Date().toISOString(),
    result: input.result,
    provenance: Object.freeze({ kind: input.provenance.kind, sources: Object.freeze([...input.provenance.sources]) }),
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  if (!validDate(evidence.observed_at)) throw new RunArtifactError("evidence_timestamp_invalid", "evidence_timestamp_invalid");
  return { ...index, evidence: [...index.evidence, evidence] };
}

export async function persistEvidenceIndex(rootDir: string, index: ReturnType<typeof createEvidenceIndex>): Promise<void> {
  assertRunId(index.run_id);
  validateEvidenceIndex(index, index.run_id, rootDir);
  const file = `build/runs/${index.run_id}/evidence-index.json`;
  const content = `${JSON.stringify(index, null, 2)}\n`;
  await atomicWriteText(rootDir, file, content, {
    validate: (text) => {
      try {
        const parsed = JSON.parse(text) as ReturnType<typeof createEvidenceIndex>;
        validateEvidenceIndex(parsed, index.run_id, rootDir);
        return true;
      } catch (error) {
        return error instanceof RunArtifactError ? error.code : "evidence_index_invalid_json";
      }
    },
  });
}

export async function readEvidenceIndex(rootDir: string, runId: string): Promise<ReturnType<typeof createEvidenceIndex>> {
  assertRunId(runId);
  const file = resolve(runDirectory(rootDir, runId), "evidence-index.json");
  try {
    const index = JSON.parse(await readFile(file, "utf8")) as ReturnType<typeof createEvidenceIndex>;
    validateEvidenceIndex(index, runId, rootDir);
    return index;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new RunArtifactError("evidence_index_missing", `evidence_index_missing:${runId}`);
    throw error;
  }
}

export function createRunCheckpoint(input: {
  checkpointId?: string;
  runId: string;
  status: string;
  summary: string;
  completedRefs?: string[];
  remainingWork: string[];
  nextAction: string;
  buildStateRef?: string | null;
  evidenceRefs?: string[];
  createdAt?: string;
}): Record<string, unknown> {
  assertRunId(input.runId);
  if (!checkpointStatuses.has(input.status)) throw new RunArtifactError("checkpoint_status_invalid", `checkpoint_status_invalid:${input.status}`);
  requiredString(input.summary, "summary");
  requiredString(input.nextAction, "next_action");
  if (!Array.isArray(input.remainingWork) || input.remainingWork.some((item) => typeof item !== "string" || !item)) throw new RunArtifactError("checkpoint_remaining_work_invalid", "checkpoint_remaining_work_invalid");
  return {
    schema_version: 1,
    checkpoint_id: input.checkpointId ?? randomUUID(),
    run_id: input.runId,
    created_at: input.createdAt ?? new Date().toISOString(),
    status: input.status,
    summary: input.summary,
    completed_refs: input.completedRefs ?? [],
    remaining_work: [...input.remainingWork],
    next_action: input.nextAction,
    build_state_ref: input.buildStateRef ?? null,
    evidence_refs: input.evidenceRefs ?? [],
  };
}

export async function persistRunCheckpoint(rootDir: string, checkpoint: Record<string, unknown>): Promise<void> {
  const runId = checkpoint.run_id;
  if (typeof runId !== "string") throw new RunArtifactError("checkpoint_run_id_required", "checkpoint_run_id_required");
  assertRunId(runId);
  validateCheckpoint(checkpoint, runId);
  const file = `build/runs/${runId}/checkpoint.json`;
  await atomicWriteText(rootDir, file, `${JSON.stringify(checkpoint, null, 2)}\n`, {
    validate: (text) => {
      try {
        const value = JSON.parse(text) as Record<string, unknown>;
        validateCheckpoint(value, runId);
        return true;
      } catch {
        return "checkpoint_invalid_json";
      }
    },
  });
}

export async function readRunCheckpoint(rootDir: string, runId: string): Promise<Record<string, unknown>> {
  assertRunId(runId);
  try {
    const value = JSON.parse(await readFile(resolve(runDirectory(rootDir, runId), "checkpoint.json"), "utf8")) as Record<string, unknown>;
    validateCheckpoint(value, runId);
    return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new RunArtifactError("checkpoint_missing", `checkpoint_missing:${runId}`);
    throw error;
  }
}

export function createRunHandoff(input: {
  handoffId?: string;
  runId: string;
  status: string;
  completedRefs?: string[];
  remainingWork: string[];
  nextAction: string;
  evidenceRefs?: string[];
  createdAt?: string;
}): Record<string, unknown> {
  assertRunId(input.runId);
  requiredString(input.status, "status");
  requiredString(input.nextAction, "next_action");
  if (!Array.isArray(input.remainingWork) || input.remainingWork.some((item) => typeof item !== "string" || !item)) throw new RunArtifactError("handoff_remaining_work_invalid", "handoff_remaining_work_invalid");
  return {
    schema_version: 1,
    handoff_id: input.handoffId ?? randomUUID(),
    run_id: input.runId,
    status: input.status,
    completed_refs: input.completedRefs ?? [],
    remaining_work: [...input.remainingWork],
    next_action: input.nextAction,
    created_at: input.createdAt ?? new Date().toISOString(),
    evidence_refs: input.evidenceRefs ?? [],
  };
}

export async function persistRunHandoff(rootDir: string, handoff: Record<string, unknown>): Promise<void> {
  const runId = handoff.run_id;
  if (typeof runId !== "string") throw new RunArtifactError("handoff_run_id_required", "handoff_run_id_required");
  assertRunId(runId);
  validateHandoff(handoff, runId);
  const file = `build/runs/${runId}/handoff.json`;
  await atomicWriteText(rootDir, file, `${JSON.stringify(handoff, null, 2)}\n`, {
    validate: (text) => {
      try {
        const value = JSON.parse(text) as Record<string, unknown>;
        validateHandoff(value, runId);
        return true;
      } catch {
        return "handoff_invalid_json";
      }
    },
  });
}

export async function readRunHandoff(rootDir: string, runId: string): Promise<Record<string, unknown>> {
  assertRunId(runId);
  try {
    const value = JSON.parse(await readFile(resolve(runDirectory(rootDir, runId), "handoff.json"), "utf8")) as Record<string, unknown>;
    validateHandoff(value, runId);
    return value;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new RunArtifactError("handoff_missing", `handoff_missing:${runId}`);
    throw error;
  }
}
