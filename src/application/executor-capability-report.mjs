const capabilityEvidence = Object.freeze([
  { capability: "distinct_specialist_delegation", status: "observed", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "result_association_and_wait", status: "observed", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "controlled_failure_preservation", status: "observed", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "artifact_reference_sharing", status: "observed", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "interruption", status: "observed", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "artifact_only_resume", status: "observed", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "tool_inventory", status: "partial_observed", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "host_enforced_filesystem_isolation", status: "not_proven", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "nested_delegation", status: "not_tested", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
  { capability: "parallelism", status: "not_tested", evidence: "build/runs/build-20261119-h0-executor-probe/executor-report.md" },
]);

export function createCodexDesktopWindowsCapabilityReport({ observedAt = new Date().toISOString(), hostBridgeAttached = false } = {}) {
  return {
    schema_version: 1,
    executor_id: "codex-desktop-windows",
    adapter_status: hostBridgeAttached ? "host_bridge_attached" : "host_bridge_unavailable",
    observed_at: observedAt,
    evidence: capabilityEvidence,
    limitations: [
      "A Node process cannot create Codex collaboration agents without a host bridge.",
      "A bridge attachment is not a new smoke verification; it must preserve separate contexts and durable evidence.",
      "Host-enforced filesystem isolation, nested delegation, and parallelism remain unproven.",
    ],
  };
}
