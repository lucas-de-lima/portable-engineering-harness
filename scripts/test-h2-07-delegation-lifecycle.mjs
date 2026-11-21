import assert from "node:assert/strict";
import { createDelegationLifecycle, DelegationLifecycleError } from "../src/application/delegation-lifecycle.mjs";

let tick = 0;
const clock = () => new Date(Date.UTC(2026, 10, 21, 0, 0, tick++));
const base = { delegationId: "architecture-attempt-1", runId: "run-lifecycle", stageId: "architecture.discover", agentRoleId: "architecture-specialist", objective: "Review supplied evidence.", contextRefs: ["docs/evidence.md"], writeScope: "read_only", attempt: 1, outputContract: ["architecture_evidence"], capabilityBoundary: ["artifact.read"] };
const executor = {
  async dispatch(request) { return { status: "ok", value: { executorSessionId: `session-${request.delegationId}` }, limitations: [] }; },
  async wait(delegationId) { return { status: "ok", value: { status: "failed", resultRefs: [`runs/${delegationId}/failure.md`] }, limitations: [] }; },
  async cancel() { return { status: "ok", limitations: [] }; },
};
const lifecycle = createDelegationLifecycle({ executor, clock });
lifecycle.register(base);
assert.equal((await lifecycle.dispatch(base.delegationId)).status, "running");
assert.equal((await lifecycle.wait(base.delegationId)).status, "failed");
const retry = lifecycle.prepareRetry(base.delegationId, "architecture-attempt-2");
assert.equal(retry.retryOf, base.delegationId);
assert.equal(retry.delegation.attempt, 2);
assert.equal(lifecycle.getAttempt(base.delegationId).status, "failed");
assert.equal((await lifecycle.dispatch(retry.delegation.delegationId)).status, "running");
assert.equal((await lifecycle.cancel(retry.delegation.delegationId)).status, "cancelled");
assert.deepEqual(lifecycle.listAttempts().map((item) => item.status), ["failed", "cancelled"]);

const timeout = createDelegationLifecycle({ executor: { ...executor, async wait() { return new Promise(() => {}); } }, clock });
timeout.register({ ...base, delegationId: "timeout-attempt" });
await timeout.dispatch("timeout-attempt");
assert.equal((await timeout.wait("timeout-attempt", { timeoutMs: 1 })).status, "timed_out");
assert.throws(() => timeout.prepareRetry("timeout-attempt", ""), (error) => error instanceof DelegationLifecycleError && error.code === "delegation_retry_id_invalid");

const rejected = createDelegationLifecycle({ executor: { ...executor, async dispatch() { return { status: "unavailable", limitations: ["host bridge unavailable"] }; } }, clock });
rejected.register({ ...base, delegationId: "rejected-attempt" });
const rejectedRecord = await rejected.dispatch("rejected-attempt");
assert.equal(rejectedRecord.status, "rejected");
assert.equal(rejectedRecord.failure.code, "executor_dispatch_unavailable");
console.log("H2-07 delegation lifecycle tests passed.");
