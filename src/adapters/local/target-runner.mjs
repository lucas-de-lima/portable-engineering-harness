import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { encodeExportTraceServiceRequest, exportOtlpProtoTraces } from "./otlp-proto-exporter.mjs";

const execFileAsync = promisify(execFile);

function sha256Hex(content) {
  return createHash("sha256").update(content).digest("hex");
}

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /\b(?:sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g,
  /\b([a-z][a-z0-9+.-]*:\/\/[^:\s/@]+:)([^@\s/]+)(@)/gi,
  /\b([A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|TOKEN|API_KEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*\s*[=:]\s*)([^\s"']+|"[^"]*"|'[^']*')/gi,
];

/**
 * Deterministic Pre-LLM Secret Redaction (Doc 27 §5.3).
 * Scrubs known credential formats before stdout/stderr reaches artifacts or model context.
 */
export function redactSecrets(input) {
  if (typeof input !== "string" || input.length === 0) return input ?? "";
  let out = input;
  out = out.replace(SECRET_PATTERNS[0], "[REDACTED_PRIVATE_KEY]");
  out = out.replace(SECRET_PATTERNS[1], "Bearer [REDACTED]");
  out = out.replace(SECRET_PATTERNS[2], "[REDACTED_JWT]");
  out = out.replace(SECRET_PATTERNS[3], "[REDACTED_TOKEN]");
  out = out.replace(SECRET_PATTERNS[4], "$1[REDACTED]$3");
  out = out.replace(SECRET_PATTERNS[5], "$1[REDACTED]");
  return out;
}

async function safeExec(cmd, args, cwd) {
  try {
    const { stdout, stderr } = await execFileAsync(cmd, args, { cwd, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
    return { ok: true, exitCode: 0, stdout, stderr };
  } catch (error) {
    return {
      ok: false,
      exitCode: typeof error?.code === "number" ? error.code : 1,
      stdout: error?.stdout ?? "",
      stderr: error?.stderr ?? (error instanceof Error ? error.message : String(error)),
    };
  }
}

async function collectGitInfo(rootDir) {
  const commit = await safeExec("git", ["rev-parse", "HEAD"], rootDir);
  const branch = await safeExec("git", ["branch", "--show-current"], rootDir);
  const dirty = await safeExec("git", ["status", "--short"], rootDir);
  return {
    commit: commit.ok ? commit.stdout.trim() : null,
    branch: branch.ok ? branch.stdout.trim() : null,
    dirty: dirty.ok ? dirty.stdout.trim().length > 0 : null,
  };
}

function makeEvent({ id, type, ts, runId, causedBy = null, artifactRefs = [] }) {
  return {
    schema_version: 1,
    event_id: id,
    event_type: type,
    occurred_at: ts,
    actor: "target-runner",
    run_id: runId,
    correlation_id: runId,
    payload_classification: "internal",
    caused_by: causedBy,
    artifact_refs: artifactRefs,
  };
}

function makeEvidence({ id, kind, location, observedAt, result, sources, sha256 }) {
  return {
    schema_version: 1,
    evidence_id: id,
    kind,
    location,
    observed_at: observedAt,
    result,
    provenance: { kind: "observed", sources },
    sha256,
  };
}

/**
 * Stack-agnostic deterministic target runner aligned with schemas/v1/run-artifacts.schema.json.
 */
export async function runTargetChecks({
  rootDir,
  objective = "Run approved project checks",
  workMode = "validation",
  checks = [],
  toolVersionProbes = [],
  otlpEndpoint = "http://127.0.0.1:6006/v1/traces",
  serviceName = "managed-target",
} = {}) {
  const root = resolve(rootDir);
  const startedAt = new Date();
  const runId = `run-${startedAt.toISOString().replace(/[:.]/g, "-")}`;
  const runDir = resolve(root, ".harness", "runs", runId);
  const artifactsDir = resolve(runDir, "artifacts");
  await mkdir(artifactsDir, { recursive: true });

  const git = await collectGitInfo(root);
  const tools = { node: { available: true, version: process.version } };
  for (const probe of toolVersionProbes) {
    const res = await safeExec(probe.cmd, probe.args ?? ["--version"], root);
    tools[probe.id] = { available: res.ok, version: res.ok ? res.stdout.trim().split(/\r?\n/)[0] : null };
  }

  const events = [makeEvent({ id: `${runId}-start`, type: "run_started", ts: startedAt.toISOString(), runId })];
  const evidence = [];
  const checkResults = [];
  const spans = [];
  const rootSpanId = randomBytes(8).toString("hex");
  const runStartNs = BigInt(startedAt.getTime()) * 1_000_000n;

  for (const check of checks) {
    const cStart = new Date();
    const res = await safeExec(check.cmd, check.args ?? [], root);
    const cEnd = new Date();
    const status = res.ok ? "passed" : "failed";
    const cmdLine = [check.cmd, ...(check.args ?? [])].join(" ");
    const checkArtifactRefs = [];

    for (const [kind, rawText] of [["stdout", res.stdout], ["stderr", res.stderr]]) {
      const text = redactSecrets(rawText);
      const rel = `artifacts/${check.id}.${kind}.txt`;
      await writeFile(resolve(runDir, rel), text, "utf8");
      checkArtifactRefs.push(rel);
      evidence.push(makeEvidence({
        id: `${check.id}-${kind}`,
        kind: "command",
        location: rel,
        observedAt: cEnd.toISOString(),
        result: status,
        sources: [cmdLine],
        sha256: sha256Hex(text),
      }));
    }

    checkResults.push({
      id: check.id,
      command: cmdLine,
      exit_code: res.exitCode,
      status,
      started_at: cStart.toISOString(),
      finished_at: cEnd.toISOString(),
    });
    events.push(makeEvent({
      id: `${runId}-${check.id}`,
      type: "check_finished",
      ts: cEnd.toISOString(),
      runId,
      causedBy: `${runId}-start`,
      artifactRefs: checkArtifactRefs,
    }));
    spans.push({
      spanId: randomBytes(8).toString("hex"),
      parentSpanId: rootSpanId,
      name: `check.${check.id}`,
      startUnixNano: BigInt(cStart.getTime()) * 1_000_000n,
      endUnixNano: BigInt(cEnd.getTime()) * 1_000_000n,
      status: res.ok ? "ok" : "error",
      attributes: { "harness.run_id": runId, "check.id": check.id, "check.exit_code": res.exitCode },
    });
  }

  const finishedAt = new Date();
  const overallStatus = checkResults.some((c) => c.status === "failed") ? "failed" : "completed";
  spans.unshift({
    spanId: rootSpanId,
    name: "harness.target_run",
    startUnixNano: runStartNs,
    endUnixNano: BigInt(finishedAt.getTime()) * 1_000_000n,
    status: overallStatus === "completed" ? "ok" : "error",
    attributes: { "harness.run_id": runId, "harness.work_mode": workMode, "harness.status": overallStatus },
  });

  const { traceId, payload } = encodeExportTraceServiceRequest({
    serviceName,
    resourceAttributes: { "harness.run_id": runId, "vcs.branch": git.branch ?? "unknown" },
    spans,
  });
  const otelResult = otlpEndpoint
    ? await exportOtlpProtoTraces({ endpoint: otlpEndpoint, payload })
    : { endpoint: null, ok: false, status: null, body: "otlpEndpoint disabled", contentType: "application/x-protobuf", fallback: true };

  const traceJson = JSON.stringify({ traceId, serviceName, spans: spans.map((s) => ({ ...s, startUnixNano: s.startUnixNano.toString(), endUnixNano: s.endUnixNano.toString() })) }, null, 2);
  const otelResultJson = JSON.stringify(otelResult, null, 2);
  await writeFile(resolve(artifactsDir, "otel-trace.json"), traceJson, "utf8");
  await writeFile(resolve(artifactsDir, "otel-export-result.json"), otelResultJson, "utf8");
  evidence.push(makeEvidence({ id: "otel-trace", kind: "file", location: "artifacts/otel-trace.json", observedAt: finishedAt.toISOString(), result: "observed", sources: ["otlp-proto-exporter"], sha256: sha256Hex(traceJson) }));
  evidence.push(makeEvidence({ id: "otel-export-result", kind: "file", location: "artifacts/otel-export-result.json", observedAt: finishedAt.toISOString(), result: otelResult.ok ? "passed" : "observed", sources: ["otlp-proto-exporter"], sha256: sha256Hex(otelResultJson) }));

  const runJsonText = JSON.stringify({ schema_version: 1, run_id: runId, workspace: root, work_mode: workMode, objective, git, tools, checks: checkResults, status: overallStatus, finished_at: finishedAt.toISOString() }, null, 2);
  await writeFile(resolve(runDir, "run.json"), runJsonText, "utf8");
  evidence.push(makeEvidence({ id: "run-json", kind: "file", location: "run.json", observedAt: finishedAt.toISOString(), result: overallStatus === "completed" ? "passed" : "failed", sources: ["target-runner"], sha256: sha256Hex(runJsonText) }));

  await writeFile(resolve(runDir, "events.jsonl"), events.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");
  await writeFile(resolve(runDir, "evidence-index.json"), JSON.stringify({ schema_version: 1, run_id: runId, evidence }, null, 2), "utf8");

  const evidenceRefs = evidence.map((e) => e.location);
  await writeFile(resolve(runDir, "checkpoint.json"), JSON.stringify({
    schema_version: 1,
    checkpoint_id: `${runId}-final`,
    run_id: runId,
    created_at: finishedAt.toISOString(),
    status: overallStatus,
    summary: `${objective} (${overallStatus})`,
    completed_refs: checkResults.map((c) => c.id),
    remaining_work: overallStatus === "completed" ? [] : checkResults.filter((c) => c.status === "failed").map((c) => `Fix failing check: ${c.id}`),
    next_action: overallStatus === "completed" ? "Review handoff and proceed" : "Inspect failing check stderr",
    build_state_ref: null,
    evidence_refs: evidenceRefs,
  }, null, 2), "utf8");
  await writeFile(resolve(runDir, "handoff.md"), `# Run Handoff — ${runId}\n\n- Status: \`${overallStatus}\`\n- OTel Export: \`${otelResult.ok ? `HTTP ${otelResult.status}` : "fallback"}\`\n`, "utf8");

  return { runId, runDir, status: overallStatus, otelResult, checks: checkResults };
}
