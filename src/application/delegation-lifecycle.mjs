const terminalStatuses = new Set(["succeeded", "needs_input", "failed", "timed_out", "cancelled", "rejected"]);
const retryableStatuses = new Set(["failed", "timed_out", "cancelled", "rejected"]);

export class DelegationLifecycleError extends Error {
  constructor(code, message) { super(message); this.name = "DelegationLifecycleError"; this.code = code; }
}

function nowIso(clock) { return clock().toISOString(); }

function freezeAttempt(attempt) {
  return Object.freeze({
    ...attempt,
    delegation: Object.freeze({ ...attempt.delegation, contextRefs: Object.freeze([...attempt.delegation.contextRefs]), outputContract: Object.freeze([...(attempt.delegation.outputContract ?? [])]), capabilityBoundary: Object.freeze([...(attempt.delegation.capabilityBoundary ?? [])]) }),
    resultRefs: Object.freeze([...attempt.resultRefs]),
  });
}

function terminalFromAdapterFailure(operation, response) {
  return {
    status: operation === "dispatch" ? "rejected" : "failed",
    resultRefs: [],
    failure: { code: `executor_${operation}_${response.status}`, limitations: [...(response.limitations ?? [])] },
  };
}

function assertDelegation(delegation) {
  if (!delegation?.delegationId || !delegation?.runId || !delegation?.stageId || !Number.isInteger(delegation?.attempt)) {
    throw new DelegationLifecycleError("delegation_contract_invalid", "delegation_requires_id_run_stage_and_attempt");
  }
}

/**
 * Keeps an immutable, in-process audit trail for each executor attempt. H3 will
 * persist the exported records as canonical run artifacts; this component never
 * discards an earlier terminal attempt when a retry is created.
 */
export function createDelegationLifecycle({ executor, clock = () => new Date() } = {}) {
  if (!executor || typeof executor.dispatch !== "function" || typeof executor.wait !== "function" || typeof executor.cancel !== "function") {
    throw new DelegationLifecycleError("executor_lifecycle_contract_invalid", "executor_requires_dispatch_wait_and_cancel");
  }
  const attempts = new Map();

  function get(delegationId) {
    const record = attempts.get(delegationId);
    if (!record) throw new DelegationLifecycleError("delegation_not_found", `delegation_not_found:${delegationId}`);
    return record;
  }

  function replace(delegationId, patch) {
    const current = get(delegationId);
    if (terminalStatuses.has(current.status)) throw new DelegationLifecycleError("delegation_already_terminal", `delegation_already_terminal:${delegationId}`);
    const next = freezeAttempt({ ...current, ...patch, updatedAt: nowIso(clock) });
    attempts.set(delegationId, next);
    return next;
  }

  function register(delegation, { retryOf = null } = {}) {
    assertDelegation(delegation);
    if (attempts.has(delegation.delegationId)) throw new DelegationLifecycleError("delegation_duplicate", `delegation_already_registered:${delegation.delegationId}`);
    if (retryOf) {
      const prior = get(retryOf);
      if (!retryableStatuses.has(prior.status) || delegation.attempt !== prior.delegation.attempt + 1) {
        throw new DelegationLifecycleError("delegation_retry_invalid", "retry_requires_a_retryable_prior_attempt_and_incremented_attempt_number");
      }
    }
    const createdAt = nowIso(clock);
    const record = freezeAttempt({ delegation, status: "queued", retryOf, executorSessionId: null, resultRefs: [], failure: null, createdAt, updatedAt: createdAt, finishedAt: null });
    attempts.set(delegation.delegationId, record);
    return record;
  }

  async function dispatch(delegationId) {
    const current = get(delegationId);
    if (current.status !== "queued") throw new DelegationLifecycleError("delegation_dispatch_invalid_state", `delegation_not_queued:${delegationId}`);
    const response = await executor.dispatch(current.delegation);
    if (response.status !== "ok") return replace(delegationId, { ...terminalFromAdapterFailure("dispatch", response), finishedAt: nowIso(clock) });
    return replace(delegationId, { status: "running", executorSessionId: response.value.executorSessionId });
  }

  async function wait(delegationId, { timeoutMs } = {}) {
    const current = get(delegationId);
    if (current.status !== "running") throw new DelegationLifecycleError("delegation_wait_invalid_state", `delegation_not_running:${delegationId}`);
    if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs <= 0)) throw new DelegationLifecycleError("delegation_timeout_invalid", "timeout_ms_must_be_positive_when_provided");
    let timer;
    const outcome = await Promise.race([
      executor.wait(delegationId).then((response) => ({ type: "response", response })),
      ...(timeoutMs === undefined ? [] : [new Promise((resolve) => { timer = setTimeout(() => resolve({ type: "timeout" }), timeoutMs); })]),
    ]);
    if (timer) clearTimeout(timer);
    if (outcome.type === "timeout") return replace(delegationId, { status: "timed_out", resultRefs: [], failure: { code: "executor_wait_timeout", limitations: [`timeout_ms:${timeoutMs}`] }, finishedAt: nowIso(clock) });
    if (outcome.response.status !== "ok") return replace(delegationId, { ...terminalFromAdapterFailure("wait", outcome.response), finishedAt: nowIso(clock) });
    return replace(delegationId, { status: outcome.response.value.status, resultRefs: outcome.response.value.resultRefs, finishedAt: nowIso(clock) });
  }

  async function cancel(delegationId) {
    const current = get(delegationId);
    if (current.status !== "queued" && current.status !== "running") throw new DelegationLifecycleError("delegation_cancel_invalid_state", `delegation_not_cancellable:${delegationId}`);
    const response = await executor.cancel(delegationId);
    if (response.status !== "ok") return replace(delegationId, { ...terminalFromAdapterFailure("cancel", response), finishedAt: nowIso(clock) });
    return replace(delegationId, { status: "cancelled", resultRefs: [], finishedAt: nowIso(clock) });
  }

  function prepareRetry(previousDelegationId, nextDelegationId) {
    const prior = get(previousDelegationId);
    if (!retryableStatuses.has(prior.status)) throw new DelegationLifecycleError("delegation_retry_invalid", `delegation_not_retryable:${previousDelegationId}`);
    if (typeof nextDelegationId !== "string" || nextDelegationId.trim() === "") throw new DelegationLifecycleError("delegation_retry_id_invalid", "retry_delegation_id_required");
    return register({ ...prior.delegation, delegationId: nextDelegationId, attempt: prior.delegation.attempt + 1 }, { retryOf: previousDelegationId });
  }

  return Object.freeze({
    register,
    dispatch,
    wait,
    cancel,
    prepareRetry,
    getAttempt(delegationId) { return get(delegationId); },
    listAttempts() { return [...attempts.values()]; },
  });
}
