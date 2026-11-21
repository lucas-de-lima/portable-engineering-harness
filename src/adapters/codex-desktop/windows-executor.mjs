import { createCodexDesktopWindowsCapabilityReport } from "../../application/executor-capability-report.mjs";

const terminalStatuses = new Set(["succeeded", "needs_input", "failed", "timed_out", "cancelled", "rejected"]);
const writeScopes = new Set(["read_only", "assigned_write", "isolated_workspace"]);

export class ExecutorAdapterError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ExecutorAdapterError";
    this.code = code;
  }
}

function capabilityResult(status, value, limitations = [], sources = []) {
  return { status, ...(value === undefined ? {} : { value }), limitations, sources, observedAt: new Date().toISOString() };
}

function assertRequest(request) {
  for (const key of ["delegationId", "runId", "stageId", "agentRoleId", "objective"]) {
    if (typeof request?.[key] !== "string" || request[key].trim() === "") throw new ExecutorAdapterError("delegation_request_invalid", `delegation_request_${key}_required`);
  }
  if (!Array.isArray(request.contextRefs) || !writeScopes.has(request.writeScope) || !Number.isInteger(request.attempt) || request.attempt < 1) {
    throw new ExecutorAdapterError("delegation_request_invalid", "delegation_request_contract_invalid");
  }
}

function assertBridge(bridge, operation) {
  if (!bridge || typeof bridge[operation] !== "function") throw new ExecutorAdapterError("executor_host_bridge_unavailable", `executor_host_bridge_${operation}_unavailable`);
}

/**
 * Adapter for a Codex Desktop host bridge. The bridge is deliberately injected:
 * this repository's Node runtime has no authority to synthesize a collaboration
 * agent or turn a local promise into a separate model context.
 */
export function createCodexDesktopWindowsExecutorAdapter({ bridge } = {}) {
  const report = () => createCodexDesktopWindowsCapabilityReport({ hostBridgeAttached: Boolean(bridge) });
  return {
    async capabilities() {
      const value = report();
      return capabilityResult(bridge ? "degraded" : "unavailable", value, value.limitations, value.evidence.map((item) => item.evidence));
    },
    async dispatch(request) {
      try {
        assertRequest(request);
        assertBridge(bridge, "dispatch");
        const receipt = await bridge.dispatch({
          delegationId: request.delegationId,
          runId: request.runId,
          stageId: request.stageId,
          agentRoleId: request.agentRoleId,
          objective: request.objective,
          contextRefs: [...request.contextRefs],
          writeScope: request.writeScope,
          attempt: request.attempt,
          outputContract: Array.isArray(request.outputContract) ? [...request.outputContract] : [],
          capabilityBoundary: Array.isArray(request.capabilityBoundary) ? [...request.capabilityBoundary] : [],
          escalationPolicy: typeof request.escalationPolicy === "string" ? request.escalationPolicy : null,
          separateContextRequired: true,
        });
        if (receipt?.delegationId !== request.delegationId || receipt?.separateContext !== true || typeof receipt?.executorSessionId !== "string" || receipt.executorSessionId === "") {
          throw new ExecutorAdapterError("executor_dispatch_identity_unverified", "executor_dispatch_requires_matching_separate_context_receipt");
        }
        return capabilityResult("ok", { executorSessionId: receipt.executorSessionId }, [], ["build/runs/build-20261119-h0-executor-probe/executor-report.md"]);
      } catch (error) {
        return capabilityResult(error.code === "executor_host_bridge_unavailable" ? "unavailable" : "failed", undefined, [error.message], []);
      }
    },
    async wait(delegationId) {
      try {
        if (typeof delegationId !== "string" || delegationId.trim() === "") throw new ExecutorAdapterError("delegation_id_invalid", "delegation_id_required");
        assertBridge(bridge, "wait");
        const outcome = await bridge.wait({ delegationId });
        if (outcome?.delegationId !== delegationId || !terminalStatuses.has(outcome?.status) || !Array.isArray(outcome?.resultRefs)) {
          throw new ExecutorAdapterError("executor_terminal_outcome_invalid", "executor_terminal_outcome_must_match_delegation_and_be_explicit");
        }
        return capabilityResult("ok", { status: outcome.status, resultRefs: [...outcome.resultRefs] }, [], ["build/runs/build-20261119-h0-executor-probe/executor-report.md"]);
      } catch (error) {
        return capabilityResult(error.code === "executor_host_bridge_unavailable" ? "unavailable" : "failed", undefined, [error.message], []);
      }
    },
    async cancel(delegationId) {
      try {
        if (typeof delegationId !== "string" || delegationId.trim() === "") throw new ExecutorAdapterError("delegation_id_invalid", "delegation_id_required");
        assertBridge(bridge, "cancel");
        const outcome = await bridge.cancel({ delegationId });
        if (outcome?.delegationId !== delegationId || outcome?.status !== "cancelled") throw new ExecutorAdapterError("executor_cancel_outcome_invalid", "executor_cancel_requires_matching_cancelled_outcome");
        return capabilityResult("ok", undefined, [], ["build/runs/build-20261119-h0-executor-probe/executor-report.md"]);
      } catch (error) {
        return capabilityResult(error.code === "executor_host_bridge_unavailable" ? "unavailable" : "failed", undefined, [error.message], []);
      }
    },
  };
}
