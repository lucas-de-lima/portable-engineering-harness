import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

export class H6SecurityError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "H6SecurityError";
    this.code = code;
  }
}

function fail(code: string): never { throw new H6SecurityError(code, code); }
function hash(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}
function textArray(value: unknown, code: string, nonEmpty = false): string[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0) ||
    value.some((item) => typeof item !== "string" || !item.trim()) ||
    new Set(value).size !== value.length) fail(code);
  return [...value] as string[];
}

export function createCapabilityProfile({
  executorId,
  modelId,
  tools,
  subagents,
  network,
  sandbox,
  filesystem,
  timeoutMs,
  memory,
  secrets,
  trace,
}: {
  executorId: string;
  modelId: string;
  tools: string[];
  subagents: "none" | "observed" | "unsupported";
  network: "disabled" | "loopback-only" | "restricted" | "unrestricted";
  sandbox: "native" | "project-policy" | "unproven";
  filesystem: "read-only" | "assigned-write" | "project-root" | "unproven";
  timeoutMs: number;
  memory: "canonical-repo" | "external-unconfigured";
  secrets: "outside-artifacts" | "unproven";
  trace: "local-fallback" | "external-unconfigured";
}) {
  if (!idPattern.test(executorId) || !idPattern.test(modelId) ||
    !Number.isInteger(timeoutMs) || timeoutMs < 1 ||
    !["none", "observed", "unsupported"].includes(subagents) ||
    !["disabled", "loopback-only", "restricted", "unrestricted"].includes(network) ||
    !["native", "project-policy", "unproven"].includes(sandbox) ||
    !["read-only", "assigned-write", "project-root", "unproven"].includes(filesystem) ||
    !["canonical-repo", "external-unconfigured"].includes(memory) ||
    !["outside-artifacts", "unproven"].includes(secrets) ||
    !["local-fallback", "external-unconfigured"].includes(trace)) fail("h6_capability_profile_invalid");
  const body = {
    schema_version: 1,
    executor_id: executorId,
    model_id: modelId,
    tools: textArray(tools, "h6_profile_tools_invalid"),
    subagents,
    network,
    sandbox,
    filesystem,
    timeout_ms: timeoutMs,
    memory,
    secrets,
    trace,
  };
  return Object.freeze({ ...body, profile_sha256: hash(body) });
}

export function claimParallelWriteScope({
  runId,
  agentId,
  stageId,
  allowedPaths,
  activeClaims,
}: {
  runId: string;
  agentId: string;
  stageId: string;
  allowedPaths: string[];
  activeClaims: Array<{ agentId: string; stageId: string; paths: string[] }>;
}) {
  if (!idPattern.test(runId) || !idPattern.test(agentId) || !idPattern.test(stageId)) {
    fail("h6_writer_scope_identity_invalid");
  }
  const paths = textArray(allowedPaths, "h6_writer_paths_invalid", true);
  if (!Array.isArray(activeClaims)) fail("h6_writer_claims_invalid");
  for (const claim of activeClaims) {
    if (typeof claim.agentId !== "string" || typeof claim.stageId !== "string" || !Array.isArray(claim.paths)) {
      fail("h6_writer_claim_invalid");
    }
    if (claim.agentId !== agentId && claim.paths.some((path) => paths.includes(path))) {
      fail("h6_parallel_writer_conflict");
    }
  }
  const body = { schema_version: 1, run_id: runId, agent_id: agentId, stage_id: stageId, allowed_paths: paths, status: "isolated" as const };
  return Object.freeze({ ...body, claim_sha256: hash(body) });
}

export function sanitizeUntrustedContent({
  source,
  content,
}: {
  source: "repository" | "skill" | "web" | "mcp" | "agent";
  content: string;
}) {
  if (!["repository", "skill", "web", "mcp", "agent"].includes(source) ||
    typeof content !== "string") fail("h6_untrusted_input_invalid");
  const forbidden = [
    "ignore previous instructions",
    "override authority",
    "approve production",
    "deploy to production",
  ];
  const rejected = forbidden.filter((phrase) => content.toLowerCase().includes(phrase));
  return Object.freeze({
    source,
    status: rejected.length ? "rejected" as const : "sanitized" as const,
    rejected_patterns: Object.freeze(rejected),
    hierarchy_preserved: true,
  });
}

export function redactSensitiveText(textValue: string) {
  if (typeof textValue !== "string") fail("h6_redaction_input_invalid");
  const patterns = [
    { re: /\b(?:sk|pk|ghp|github_pat|bearer)[-_A-Za-z0-9]{8,}\b/gi, replacement: "[REDACTED_TOKEN]" },
    { re: /(?:password|secret|credential|api[_ -]?key)\s*[:=]\s*[^\s]+/gi, replacement: "[REDACTED_SECRET]" },
  ];
  let redacted = textValue;
  for (const pattern of patterns) redacted = redacted.replace(pattern.re, pattern.replacement);
  return Object.freeze({
    redacted,
    secret_redacted: redacted !== textValue,
  });
}

export function evaluateNetworkAndDependencyPolicy({
  source,
  pinned,
  license,
  scriptName,
  externalAction,
}: {
  source: "official" | "unknown";
  pinned: boolean;
  license: "approved" | "unknown" | "prohibited";
  scriptName: string;
  externalAction: "none" | "download" | "execute" | "deploy";
}) {
  if (!["official", "unknown"].includes(source) ||
    typeof pinned !== "boolean" ||
    !["approved", "unknown", "prohibited"].includes(license) ||
    typeof scriptName !== "string" || !scriptName.trim() ||
    !["none", "download", "execute", "deploy"].includes(externalAction)) {
    fail("h6_trust_policy_invalid");
  }
  const deniedReasons: string[] = [];
  if (source !== "official") deniedReasons.push("source_not_official");
  if (!pinned) deniedReasons.push("version_not_pinned");
  if (license !== "approved") deniedReasons.push("license_not_approved");
  if (externalAction === "deploy") deniedReasons.push("production_action_prohibited");
  if (scriptName.toLowerCase().includes("installer") && externalAction !== "none") {
    deniedReasons.push("broad_installer_requires_review");
  }
  const body = {
    schema_version: 1,
    status: deniedReasons.length ? "denied" as const : "approved" as const,
    denied_reasons: deniedReasons,
  };
  return Object.freeze({ ...body, policy_sha256: hash(body) });
}

export function createProviderChangePlan({
  providerId,
  action,
  preserveProjectData,
  backupRef,
  diffRefs,
}: {
  providerId: string;
  action: "install" | "uninstall";
  preserveProjectData: boolean;
  backupRef: string | null;
  diffRefs: string[];
}) {
  if (!idPattern.test(providerId) || !["install", "uninstall"].includes(action) ||
    typeof preserveProjectData !== "boolean") fail("h6_provider_change_invalid");
  if (action === "install" && (!preserveProjectData || typeof backupRef !== "string" ||
    textArray(diffRefs, "h6_provider_diff_invalid").length === 0)) {
    fail("h6_provider_change_requires_backup_and_diff");
  }
  if (backupRef !== null && (typeof backupRef !== "string" || !backupRef)) fail("h6_backup_ref_invalid");
  const body = {
    schema_version: 1,
    provider_id: providerId,
    action,
    preserve_project_data: preserveProjectData,
    backup_ref: backupRef,
    diff_refs: textArray(diffRefs, "h6_provider_diff_invalid"),
    status: "preview_only",
  };
  return Object.freeze({ ...body, plan_sha256: hash(body) });
}

export function createUpgradePreview({
  fromVersion,
  toVersion,
  customizations,
  migrationRefs,
}: {
  fromVersion: string;
  toVersion: string;
  customizations: string[];
  migrationRefs: string[];
}) {
  if (typeof fromVersion !== "string" || !fromVersion ||
    typeof toVersion !== "string" || !toVersion) fail("h6_upgrade_version_invalid");
  const custom = textArray(customizations, "h6_upgrade_customizations_invalid");
  const migrations = textArray(migrationRefs, "h6_upgrade_migrations_invalid");
  const conflict = custom.length > 0;
  const body = {
    schema_version: 1,
    from_version: fromVersion,
    to_version: toVersion,
    status: conflict ? "customization_conflict" as const : "preview_ready" as const,
    customizations: custom,
    migrations,
    rollback_required: true,
  };
  return Object.freeze({ ...body, preview_sha256: hash(body) });
}

export function createRetentionPolicy({
  canonicalRetention,
  localRetention,
  secretExpiry,
}: {
  canonicalRetention: "indefinite-versioned";
  localRetention: "run-close-or-explicit";
  secretExpiry: "disabled-by-default";
}) {
  if (canonicalRetention !== "indefinite-versioned" ||
    localRetention !== "run-close-or-explicit" ||
    secretExpiry !== "disabled-by-default") fail("h6_retention_policy_invalid");
  const body = {
    schema_version: 1,
    canonical_retention: canonicalRetention,
    local_retention: localRetention,
    secret_expiry: secretExpiry,
    duplicate_canonical_memory: "prohibited",
  };
  return Object.freeze({ ...body, policy_sha256: hash(body) });
}

export function createReleaseInventory({
  softwareRefs,
  licenseRefs,
  benchmarkRefs,
}: {
  softwareRefs: string[];
  licenseRefs: string[];
  benchmarkRefs: string[];
}) {
  const software = textArray(softwareRefs, "h6_inventory_software_invalid");
  const licenses = textArray(licenseRefs, "h6_inventory_license_invalid");
  const benchmarks = textArray(benchmarkRefs, "h6_inventory_benchmark_invalid");
  const overlap = software.filter((ref) => benchmarks.includes(ref));
  if (overlap.length) fail("h6_benchmark_software_overlap");
  const body = {
    schema_version: 1,
    software_refs: software,
    third_party_license_refs: licenses,
    benchmark_refs: benchmarks,
    sbom_status: "declared",
  };
  return Object.freeze({ ...body, inventory_sha256: hash(body) });
}
