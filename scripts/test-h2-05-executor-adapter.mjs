import assert from "node:assert/strict";
import { createCodexDesktopWindowsExecutorAdapter } from "../src/adapters/codex-desktop/windows-executor.mjs";
import { createCodexDesktopWindowsCapabilityReport } from "../src/application/executor-capability-report.mjs";

const request = { delegationId: "delegation-test-1", runId: "run-test", stageId: "stage-test", agentRoleId: "architecture-reader", objective: "Read only the supplied evidence.", contextRefs: ["fixtures/evidence.md"], writeScope: "read_only", attempt: 1 };
const calls = [];
const bridge = {
  async dispatch(envelope) { calls.push(envelope); return { delegationId: envelope.delegationId, executorSessionId: "host-session-1", separateContext: true }; },
  async wait({ delegationId }) { return { delegationId, status: "failed", resultRefs: ["build/runs/test/delegations/delegation-test-1.md"] }; },
  async cancel({ delegationId }) { return { delegationId, status: "cancelled" }; },
};
const adapter = createCodexDesktopWindowsExecutorAdapter({ bridge });
const dispatched = await adapter.dispatch(request);
assert.deepEqual(dispatched.value, { executorSessionId: "host-session-1" });
assert.equal(calls[0].separateContextRequired, true);
assert.deepEqual(calls[0].contextRefs, request.contextRefs);
assert.equal((await adapter.wait(request.delegationId)).value.status, "failed");
assert.equal((await adapter.cancel(request.delegationId)).status, "ok");
assert.equal((await createCodexDesktopWindowsExecutorAdapter().dispatch(request)).status, "unavailable");
const badIdentity = createCodexDesktopWindowsExecutorAdapter({ bridge: { ...bridge, async dispatch() { return { delegationId: "wrong", executorSessionId: "host-session-1", separateContext: true }; } } });
assert.equal((await badIdentity.dispatch(request)).status, "failed");
const report = createCodexDesktopWindowsCapabilityReport({ observedAt: "2026-11-20T00:00:00.000Z" });
assert.equal(report.adapter_status, "host_bridge_unavailable");
assert.equal(report.evidence.find((item) => item.capability === "parallelism").status, "not_tested");
console.log("H2-05 Codex executor adapter tests passed.");
