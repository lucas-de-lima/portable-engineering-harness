import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { encodeExportTraceServiceRequest } from "../src/adapters/local/otlp-proto-exporter.mjs";
import { runTargetChecks } from "../src/adapters/local/target-runner.mjs";

// 1. Verify OTLP protobuf encoding & secret redaction
const { traceId, payload } = encodeExportTraceServiceRequest({
  serviceName: "test-svc",
  resourceAttributes: { api_key: "super-secret-token", env: "test" },
  spans: [{ name: "test.span", status: "ok", attributes: { auth_token: "abc123", check: "ok" } }],
});
assert.equal(traceId.length, 32);
assert.ok(payload instanceof Uint8Array && payload.length > 20);
const decodedText = Buffer.from(payload).toString("utf8");
assert.ok(!decodedText.includes("super-secret-token"));
assert.ok(!decodedText.includes("abc123"));
assert.ok(decodedText.includes("[REDACTED]"));

// 2. Verify reusable target runner against schemas/v1/run-artifacts.schema.json fields
const tempRoot = await mkdtemp(join(tmpdir(), "harness-target-runner-"));
try {
  const result = await runTargetChecks({
    rootDir: tempRoot,
    objective: "Verify reusable target runner",
    checks: [{ id: "node-ok", cmd: process.execPath, args: ["-e", "console.log('ok')"] }],
    otlpEndpoint: null,
  });
  assert.equal(result.status, "completed");

  const runJson = JSON.parse(await readFile(join(result.runDir, "run.json"), "utf8"));
  const evidenceIndex = JSON.parse(await readFile(join(result.runDir, "evidence-index.json"), "utf8"));
  const checkpoint = JSON.parse(await readFile(join(result.runDir, "checkpoint.json"), "utf8"));
  const events = (await readFile(join(result.runDir, "events.jsonl"), "utf8")).trim().split("\n").map((l) => JSON.parse(l));

  assert.equal(runJson.status, "completed");
  assert.equal(evidenceIndex.schema_version, 1);
  assert.ok(Array.isArray(evidenceIndex.evidence));
  assert.ok(evidenceIndex.evidence.some((e) => e.evidence_id === "otel-trace" && /^[a-f0-9]{64}$/.test(e.sha256)));
  assert.ok(evidenceIndex.evidence.some((e) => e.evidence_id === "node-ok-stdout" && e.provenance.kind === "observed"));
  assert.equal(checkpoint.checkpoint_id, `${result.runId}-final`);
  assert.ok(Array.isArray(checkpoint.completed_refs) && checkpoint.completed_refs.includes("node-ok"));
  assert.ok(events.every((ev) => ev.schema_version === 1 && ev.actor === "target-runner" && ev.payload_classification === "internal"));
} finally {
  await rm(tempRoot, { recursive: true, force: true });
}

console.log("Target runner & OTLP protobuf tests passed.");
