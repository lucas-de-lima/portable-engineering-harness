import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";

const sha256Pattern = /^[a-f0-9]{64}$/;
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export class H5IntegrationError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "H5IntegrationError";
    this.code = code;
  }
}

function fail(code: string): never {
  throw new H5IntegrationError(code, code);
}
function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}
function textArray(value: unknown, code: string, nonEmpty = false): string[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0) ||
    value.some((item) => typeof item !== "string" || !item.trim()) ||
    new Set(value).size !== value.length) fail(code);
  return [...value] as string[];
}

export function validateProviderManifest(value: unknown) {
  if (!value || typeof value !== "object") fail("h5_provider_manifest_invalid");
  const manifest = value as Record<string, unknown>;
  if (manifest.schema_version !== 1 || typeof manifest.manifest_id !== "string" ||
    manifest.provider_policy !== "opt-in-only" || !Array.isArray(manifest.providers)) {
    fail("h5_provider_manifest_invalid");
  }
  const ids = new Set<string>();
  for (const provider of manifest.providers as Array<Record<string, unknown>>) {
    if (!provider || typeof provider.provider_id !== "string" || !idPattern.test(provider.provider_id) ||
      ids.has(provider.provider_id) || typeof provider.kind !== "string" ||
      typeof provider.status !== "string" || typeof provider.source !== "string" ||
      !Array.isArray(provider.platforms) || !Array.isArray(provider.config_required) ||
      !Array.isArray(provider.removal)) fail("h5_provider_manifest_entry_invalid");
    ids.add(provider.provider_id);
  }
  const omniroute = (manifest.providers as Array<Record<string, unknown>>).find((item) => item.provider_id === "omniroute");
  if (!omniroute || (omniroute.status !== "unconfigured" && !(omniroute.status === "smoke_verified" && Array.isArray(omniroute.evidence_refs) && omniroute.evidence_refs.length > 0))) fail("h5_omniroute_must_be_unconfigured_without_smoke");
  return Object.freeze(manifest);
}

export function createProviderInstallReport({
  providerId,
  action,
  observedAt,
  result,
  evidenceRefs,
}: {
  providerId: string;
  action: "install" | "uninstall" | "verify";
  observedAt: string;
  result: "proposed" | "failed" | "smoke_verified" | "not_applicable";
  evidenceRefs: string[];
}) {
  if (!idPattern.test(providerId) || !["install", "uninstall", "verify"].includes(action) ||
    Number.isNaN(Date.parse(observedAt)) ||
    !["proposed", "failed", "smoke_verified", "not_applicable"].includes(result)) {
    fail("h5_install_report_invalid");
  }
  const evidence = textArray(evidenceRefs, "h5_install_evidence_invalid");
  const body = {
    schema_version: 1,
    provider_id: providerId,
    action,
    observed_at: observedAt,
    result,
    evidence_refs: evidence,
  };
  return Object.freeze({ ...body, report_sha256: hash(body) });
}

export function queryStructuralProvider({
  providerId,
  intent,
  manifest,
  revision,
}: {
  providerId: "codegraph" | "graphify";
  intent: string;
  manifest: Record<string, unknown>;
  revision: string;
}) {
  if (typeof intent !== "string" || !intent.trim() || typeof revision !== "string" || !revision.trim()) {
    fail("h5_structural_query_invalid");
  }
  validateProviderManifest(manifest);
  const providers = manifest.providers as Array<Record<string, unknown>>;
  const provider = providers.find((item) => item.provider_id === providerId);
  if (!provider) fail("h5_provider_unknown");
  if (provider.status !== "contract_only" && provider.status !== "smoke_verified") {
    return Object.freeze({
      provider_id: providerId,
      status: "unavailable" as const,
      reason: "provider_not_configured",
      intent,
      revision,
      evidence_refs: Object.freeze([]),
    });
  }
  if (provider.status === "contract_only") {
    return Object.freeze({
      provider_id: providerId,
      status: "contract_only" as const,
      reason: "no_live_smoke_evidence",
      intent,
      revision,
      evidence_refs: Object.freeze([]),
    });
  }
  if (provider.status === "smoke_verified") {
    const evidenceRefs = Array.isArray(provider.evidence_refs)
      ? provider.evidence_refs.filter((ref) => typeof ref === "string" && ref)
      : [];
    if (!evidenceRefs.length) fail("h5_smoke_verified_evidence_required");
    return Object.freeze({
      provider_id: providerId,
      status: "smoke_verified" as const,
      reason: "live_local_smoke_observed",
      intent,
      revision,
      evidence_refs: Object.freeze(evidenceRefs),
    });
  }
  return Object.freeze({
    provider_id: providerId,
    status: "unavailable" as const,
    reason: "provider_status_not_queryable",
    intent,
    revision,
    evidence_refs: Object.freeze([]),
  });
}

export function routeStructuralQueries({
  intent,
  revision,
  manifest,
}: {
  intent: string;
  revision: string;
  manifest: Record<string, unknown>;
}) {
  const codegraph = queryStructuralProvider({ providerId: "codegraph", intent, manifest, revision });
  const graphify = queryStructuralProvider({ providerId: "graphify", intent, manifest, revision });
  const body = {
    schema_version: 1,
    intent,
    revision,
    providers: [codegraph, graphify],
    overlap: "comparison_requires_live_results",
    source_verification: "required",
  };
  return Object.freeze({ ...body, route_sha256: hash(body) });
}

export function createCanonicalMemoryHandoff({
  handoffId,
  runId,
  completedRefs,
  remainingWork,
  nextAction,
}: {
  handoffId: string;
  runId: string;
  completedRefs: string[];
  remainingWork: string[];
  nextAction: string;
}) {
  if (!idPattern.test(handoffId) || !idPattern.test(runId) ||
    typeof nextAction !== "string" || !nextAction.trim()) fail("h5_handoff_invalid");
  const completed = textArray(completedRefs, "h5_handoff_completed_invalid");
  const remaining = textArray(remainingWork, "h5_handoff_remaining_invalid");
  const body = {
    schema_version: 1,
    handoff_id: handoffId,
    run_id: runId,
    scope: "project-canonical",
    completed_refs: completed,
    remaining_work: remaining,
    next_action: nextAction.trim(),
    external_memory_status: "unconfigured",
  };
  return Object.freeze({ ...body, handoff_sha256: hash(body) });
}

export function discoverSkills({
  roleId,
  query,
  skills,
  limit = 5,
}: {
  roleId: string;
  query: string;
  skills: Array<{ skillId: string; roleIds: string[]; source: "ecc" | "matt-pocock" | "harness-curated"; ref: string }>;
  limit?: number;
}) {
  if (!idPattern.test(roleId) || typeof query !== "string" || !query.trim() ||
    !Number.isInteger(limit) || limit < 1 || limit > 50 || !Array.isArray(skills)) {
    fail("h5_skill_discovery_invalid");
  }
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = skills
    .filter((skill) => skill.roleIds.includes(roleId) &&
      terms.some((term) => `${skill.skillId} ${skill.ref}`.toLowerCase().includes(term)))
    .map((skill) => ({ skillId: skill.skillId, ref: skill.ref, source: skill.source }))
    .slice(0, limit);
  return Object.freeze({
    role_id: roleId,
    status: matches.length ? "discovered" : "no_matching_skill",
    skills: Object.freeze(matches),
  });
}

export function mapSpecKitArtifacts({
  harnessArtifacts,
}: {
  harnessArtifacts: string[];
}) {
  const artifacts = textArray(harnessArtifacts, "h5_speckit_artifacts_invalid");
  const mapping = Object.freeze({
    architecture: "backlog/architecture/",
    implementation_plan: "engineering/",
    tasks: "backlog/tasks/",
    verification: "qa/",
    decisions: "decisions/",
  });
  return Object.freeze({
    schema_version: 1,
    harness_artifacts: Object.freeze([...artifacts]),
    mapping,
    duplicate_status_authority: false,
  });
}

export function createHarness2EvaluationProposal({
  proposalId,
  benchmarkLicenseRef,
  isolatedHost,
  dataScope,
}: {
  proposalId: string;
  benchmarkLicenseRef: string;
  isolatedHost: boolean;
  dataScope: "synthetic" | "public";
}) {
  if (!idPattern.test(proposalId) || typeof benchmarkLicenseRef !== "string" ||
    !benchmarkLicenseRef.trim() || typeof isolatedHost !== "boolean" ||
    !["synthetic", "public"].includes(dataScope)) fail("h5_harness2_proposal_invalid");
  if (!isolatedHost) fail("h5_harness2_isolation_required");
  const body = {
    schema_version: 1,
    proposal_id: proposalId,
    status: "review_required",
    benchmark_license_ref: benchmarkLicenseRef,
    isolated_host: isolatedHost,
    data_scope: dataScope,
    credentials: "segregated",
  };
  return Object.freeze({ ...body, state_sha256: hash(body) });
}

export function createPublicationIndex({
  topics,
  sources,
}: {
  topics: string[];
  sources: Array<{ ref: string; updatedAt: string; licenseScope: string }>;
}) {
  const topicList = textArray(topics, "h5_publication_topics_invalid", true);
  if (!Array.isArray(sources) || sources.length === 0 ||
    sources.some((source) => typeof source.ref !== "string" || !source.ref ||
      Number.isNaN(Date.parse(source.updatedAt)) ||
      typeof source.licenseScope !== "string" || !source.licenseScope)) {
    fail("h5_publication_sources_invalid");
  }
  const body = {
    schema_version: 1,
    status: "unconfigured",
    topics: topicList,
    sources,
  };
  return Object.freeze({ ...body, index_sha256: hash(body) });
}

export function getPhoenixAdapterState(manifest: Record<string, unknown>) {
  validateProviderManifest(manifest);
  const provider = (manifest.providers as Array<Record<string, unknown>>)
    .find((item) => item.provider_id === "phoenix");
  return Object.freeze({
    provider_id: "phoenix",
    status: provider?.status ?? "optional-unconfigured",
    runtime_required: false,
    trace_backend: "local-fallback",
  });
}

export function verifyPlatformMatrix(manifest: Record<string, unknown>) {
  validateProviderManifest(manifest);
  const providers = manifest.providers as Array<Record<string, unknown>>;
  const platforms = ["native-windows", "linux", "wsl2"];
  const matrix = Object.fromEntries(platforms.map((platform) => [
    platform,
    {
      status: platform === "native-windows" ? "primary-unconfigured-providers" : "unsupported-pending-evidence",
      cache_policy: "separate-by-runtime",
      daemon_sharing: "prohibited",
    },
  ]));
  return Object.freeze({
    schema_version: 1,
    matrix,
    providers: Object.freeze(providers.map((provider) => provider.provider_id)),
  });
}

export function emitLocalTrace({
  runId,
  correlationId,
  event,
  payloadClassification,
}: {
  runId: string;
  correlationId: string;
  event: string;
  payloadClassification: "synthetic" | "public" | "internal" | "confidential";
}) {
  if (!idPattern.test(runId) || !idPattern.test(correlationId) ||
    typeof event !== "string" || !event.trim() ||
    !["synthetic", "public", "internal", "confidential"].includes(payloadClassification)) {
    fail("h5_trace_record_invalid");
  }
  const body = {
    schema_version: 1,
    run_id: runId,
    correlation_id: correlationId,
    event: event.trim(),
    payload_classification: payloadClassification,
    exporter_status: "local-fallback",
    redacted: payloadClassification === "confidential",
  };
  return Object.freeze({ ...body, trace_sha256: hash(body) });
}

export function assembleFederatedContext({
  roleId,
  query,
  facts,
  inferred,
  skillRefs,
  memoryRefs,
  graphRefs,
  sourceRefs,
  tokenBudget,
}: {
  roleId: string;
  query: string;
  facts: string[];
  inferred: string[];
  skillRefs: string[];
  memoryRefs: string[];
  graphRefs: string[];
  sourceRefs: string[];
  tokenBudget: number;
}) {
  if (!idPattern.test(roleId) || typeof query !== "string" || !query.trim() ||
    !Number.isInteger(tokenBudget) || tokenBudget < 1) fail("h5_context_request_invalid");
  const uniqueRefs = [...new Set([...skillRefs, ...memoryRefs, ...graphRefs, ...sourceRefs])];
  const payload = {
    query,
    facts: textArray(facts, "h5_context_facts_invalid"),
    inferred: textArray(inferred, "h5_context_inferred_invalid"),
  };
  const estimator = `${payload.query} ${payload.facts.join(" ")} ${payload.inferred.join(" ")}`.length;
  const status = estimator <= tokenBudget ? "within_budget" : "truncated";
  const maxChars = Math.max(1, tokenBudget);
  return Object.freeze({
    schema_version: 1,
    role_id: roleId,
    status,
    facts: Object.freeze([...payload.facts]),
    inferred: Object.freeze([...payload.inferred]),
    refs: Object.freeze(uniqueRefs),
    budget: tokenBudget,
    text: status === "within_budget"
      ? `${payload.query} facts:${payload.facts.join("|")} inferred:${payload.inferred.join("|")}`
      : `${payload.query} `.slice(0, maxChars),
  });
}

export function createCapabilityMatrix({
  roles,
  providerManifest,
}: {
  roles: Array<{ roleId: string }>;
  providerManifest: Record<string, unknown>;
}) {
  validateProviderManifest(providerManifest);
  if (!Array.isArray(roles) || roles.length === 0) fail("h5_capability_roles_invalid");
  const providers = (providerManifest.providers as Array<Record<string, unknown>>);
  const matrix = roles.map((role) => {
    const providerStatuses = Object.fromEntries(providers.map((provider) => [
      provider.provider_id,
      provider.status === "smoke_verified" ? "available" :
        ["unconfigured", "optional-unconfigured", "not_configured", "contract_only"].includes(provider.status as string)
          ? "unavailable" : "denied",
    ]));
    return Object.freeze({
      role_id: role.roleId,
      providers: Object.freeze(providerStatuses),
      canonical_memory: "available",
      pipeline_context: "available",
      executor: "available-with-gaps",
    });
  });
  return Object.freeze({
    schema_version: 1,
    status: "unconfigured_integrations_declared",
    matrix: Object.freeze(matrix),
  });
}
