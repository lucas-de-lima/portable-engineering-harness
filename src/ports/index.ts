import type { CapabilityResult, DataClassification, DelegationRequest, DelegationStatus, ProviderStatus } from "../domain/contracts.js";

export interface ArtifactStore { read(ref: string): Promise<CapabilityResult<unknown>>; write(artifact: unknown): Promise<CapabilityResult<{ ref: string }>>; appendEvent(event: unknown): Promise<CapabilityResult<{ eventId: string }>>; checkpoint(runId: string): Promise<CapabilityResult<{ ref: string }>>; }
export interface AgentExecutorAdapter { capabilities(): Promise<CapabilityResult<Record<string, boolean | string>>>; dispatch(request: DelegationRequest): Promise<CapabilityResult<{ executorSessionId: string }>>; wait(delegationId: string): Promise<CapabilityResult<{ status: DelegationStatus; resultRefs: readonly string[] }>>; cancel(delegationId: string): Promise<CapabilityResult<void>>; }
export interface ModelGateway { complete(request: { profile: string; classification: DataClassification; contextRefs: readonly string[]; tokenBudget: number }): Promise<CapabilityResult<{ provider: string; model: string; outputRef: string; usage?: Record<string, number> }>>; }
export interface CapabilityProvider { status(): Promise<CapabilityResult<{ providerId: string; status: ProviderStatus; capabilities: readonly string[] }>>; }
export interface SkillCatalog { find(query: string): Promise<CapabilityResult<readonly { ref: string; version: string }[]>>; }
export interface MemoryProvider { recall(query: string): Promise<CapabilityResult<readonly string[]>>; record(ref: string): Promise<CapabilityResult<void>>; }
export interface StructuralKnowledgeProvider { query(query: string): Promise<CapabilityResult<unknown>>; }
export interface TraceExporter { emit(event: unknown): Promise<CapabilityResult<void>>; }
