import assert from "node:assert/strict";
import { appendFile, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  RunArtifactError,
  addRunEvidence,
  appendRunEvent,
  createEvidenceIndex,
  createRunCheckpoint,
  createRunHandoff,
  persistEvidenceIndex,
  persistRunCheckpoint,
  persistRunHandoff,
  readEvidenceIndex,
  readRunCheckpoint,
  readRunEvents,
  readRunHandoff,
} from "../src/adapters/local/run-artifacts.mts";

const root = await mkdtemp(join(tmpdir(), "harness-run-artifacts-h3-03-"));
const runId = "test-run-h3-03";
try {
  const firstEvent = {
    schema_version: 1,
    event_id: "event-001",
    event_type: "run.started",
    occurred_at: "2026-11-21T11:24:41-03:00",
    actor: "master",
    run_id: runId,
    correlation_id: "corr-001",
    payload_classification: "synthetic",
    artifact_refs: ["harness-build.yaml"],
  };
  await appendRunEvent(root, runId, firstEvent);
  await appendRunEvent(root, runId, {
    ...firstEvent,
    event_id: "event-002",
    event_type: "evidence.recorded",
    caused_by: "event-001",
  });
  assert.deepEqual((await readRunEvents(root, runId)).map((event) => event.event_id), ["event-001", "event-002"]);
  await assert.rejects(appendRunEvent(root, runId, firstEvent), (error) => error instanceof RunArtifactError && error.code === "event_id_duplicate");
  await assert.rejects(
    appendRunEvent(root, runId, { ...firstEvent, event_id: "event-secret", payload_classification: "secret" }),
    (error) => error instanceof RunArtifactError && error.code === "event_secret_payload_prohibited",
  );
  await assert.rejects(
    appendRunEvent(root, runId, { ...firstEvent, event_id: "event-payload", payload: "raw sensitive content" }),
    (error) => error instanceof RunArtifactError && error.code === "event_field_not_allowed",
  );
  assert.equal((await readRunEvents(root, runId)).length, 2);

  await mkdir(join(root, "build", "evidence"), { recursive: true });
  await writeFile(join(root, "build", "evidence", "test-report.txt"), "passed: 14 checks\n");
  let evidenceIndex = createEvidenceIndex(runId);
  evidenceIndex = await addRunEvidence(root, evidenceIndex, {
    evidenceId: "test-report",
    kind: "test",
    location: "build/evidence/test-report.txt",
    observedAt: "2026-11-21T11:25:00-03:00",
    result: "passed",
    provenance: { kind: "observed", sources: ["node scripts/test-h3-03-run-artifacts.mts"] },
  });
  assert.equal(evidenceIndex.evidence[0].sha256.length, 64);
  await persistEvidenceIndex(root, evidenceIndex);
  assert.deepEqual(await readEvidenceIndex(root, runId), evidenceIndex);
  await assert.rejects(
    addRunEvidence(root, evidenceIndex, {
      evidenceId: "outside",
      kind: "file",
      location: "../outside.txt",
      result: "observed",
      provenance: { kind: "observed", sources: [] },
    }),
    (error) => error instanceof RunArtifactError && error.code === "artifact_outside_project_root",
  );
  await writeFile(join(root, "build", "runs", runId, "evidence-index.json"), JSON.stringify({
    schema_version: 1,
    run_id: runId,
    evidence: [{ ...evidenceIndex.evidence[0], location: "../outside.txt" }],
  }));
  await assert.rejects(readEvidenceIndex(root, runId), (error) => error instanceof RunArtifactError && error.code === "artifact_outside_project_root");

  const checkpoint = createRunCheckpoint({
    checkpointId: "checkpoint-001",
    runId,
    status: "paused",
    summary: "Events and evidence index persisted.",
    completedRefs: ["build/runs/test-run-h3-03/events.jsonl"],
    remainingWork: ["Resume from this checkpoint."],
    nextAction: "Load checkpoint and evidence index.",
    evidenceRefs: ["test-report"],
  });
  await persistRunCheckpoint(root, checkpoint);
  await assert.rejects(
    persistRunCheckpoint(root, { ...checkpoint, status: "unknown" }),
    (error) => error instanceof RunArtifactError && error.code === "checkpoint_invalid",
  );
  assert.deepEqual(await readRunCheckpoint(root, runId), checkpoint);

  const handoff = createRunHandoff({
    handoffId: "handoff-001",
    runId,
    status: "paused",
    completedRefs: ["build/evidence/test-report.txt"],
    remainingWork: ["Continue the run."],
    nextAction: "Read checkpoint.json before dispatch.",
    evidenceRefs: ["test-report"],
  });
  await persistRunHandoff(root, handoff);
  await assert.rejects(
    persistRunHandoff(root, { ...handoff, next_action: "" }),
    (error) => error instanceof RunArtifactError && error.code === "handoff_invalid",
  );
  assert.deepEqual(await readRunHandoff(root, runId), handoff);
  assert.match(await readFile(join(root, "build", "runs", runId, "handoff.json"), "utf8"), /handoff-001/);

  await appendFile(join(root, "build", "runs", runId, "events.jsonl"), "{broken json\n");
  await assert.rejects(readRunEvents(root, runId), (error) => error instanceof RunArtifactError && error.code === "event_log_corrupt");
  console.log("H3-03 run events, evidence index, checkpoint and handoff tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
