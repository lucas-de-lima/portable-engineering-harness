export type DataClassification = "synthetic" | "public" | "internal" | "confidential" | "regulated" | "secret";
export type ProviderStatus = "planned" | "unconfigured" | "configured" | "connected" | "smoke_verified" | "degraded" | "failed" | "removed";
export type DelegationStatus = "queued" | "running" | "succeeded" | "needs_input" | "failed" | "timed_out" | "cancelled" | "rejected";

export interface CapabilityResult<T> {
  readonly status: "ok" | "unconfigured" | "unavailable" | "degraded" | "failed";
  readonly value?: T;
  readonly limitations: readonly string[];
  readonly sources: readonly string[];
  readonly observedAt: string;
}

export interface DelegationRequest {
  readonly delegationId: string;
  readonly runId: string;
  readonly stageId: string;
  readonly agentRoleId: string;
  readonly objective: string;
  readonly contextRefs: readonly string[];
  readonly writeScope: "read_only" | "assigned_write" | "isolated_workspace";
  readonly attempt: number;
}
