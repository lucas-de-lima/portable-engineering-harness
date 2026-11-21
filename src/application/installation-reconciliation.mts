import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";
import { resolveWorkspace } from "./workspace-resolution.mjs";

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

export class InstallationReconciliationError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "InstallationReconciliationError";
    this.code = code;
  }
}

export interface InstallationEvidence {
  ref: string;
  sha256: string;
  modified_at: string;
}

export interface InstallationReconciliation {
  schema_version: 1;
  reconciliation_id: string;
  request_id: string;
  run_id: string;
  project_id: string;
  desired_enabled: boolean;
  status: "not_installed" | "already_installed" | "installation_required" | "needs_input";
  action: "none" | "request_install_consent" | "prepare_installation";
  reasons: string[];
  observed_at: string;
  workspace_resolution: Record<string, unknown>;
  evidence: Array<{ kind: string; ref: string; sha256: string; modified_at: string }>;
  state_sha256: string;
}

function fail(code: string): never {
  throw new InstallationReconciliationError(code, code);
}

function digest(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function validProjectRef(value: unknown): value is string {
  return typeof value === "string" && value.trim() === value && value.length > 0 &&
    !value.startsWith("/") && !value.includes("\\") && !/^[A-Za-z]:/.test(value) &&
    !value.split("/").some((part) => part === "." || part === "..");
}

function validateEvidence(value: unknown): InstallationEvidence {
  if (!value || typeof value !== "object") fail("installation_evidence_invalid");
  const evidence = value as Record<string, unknown>;
  if (!validProjectRef(evidence.ref) || !sha256Pattern.test(evidence.sha256 as string) ||
    !validDate(evidence.modified_at)) {
    fail("installation_evidence_invalid");
  }
  return {
    ref: evidence.ref,
    sha256: evidence.sha256 as string,
    modified_at: evidence.modified_at,
  };
}

function recordBody(value: unknown): Record<string, unknown> | null {
  if (value === null || value === undefined) return null;
  if (!value || typeof value !== "object") fail("installation_record_invalid");
  const record = value as Record<string, unknown>;
  if (record.schema_version !== 1 || record.record_type !== "harness_installation" ||
    typeof record.project_id !== "string" || typeof record.harness_version !== "string" ||
    !["started", "completed", "failed", "reconciled", "cancelled"].includes(record.status as string) ||
    !validDate(record.started_at) || !(record.finished_at === null || validDate(record.finished_at)) ||
    !Array.isArray(record.artifact_refs) ||
    record.artifact_refs.some((ref) => !validProjectRef(ref)) ||
    !record.provenance || typeof record.provenance !== "object" ||
    (record.provenance as Record<string, unknown>).source_workspace_kind !== "harness_source" ||
    typeof (record.provenance as Record<string, unknown>).source_revision !== "string") {
    fail("installation_record_invalid");
  }
  return record;
}

function withStateHash(value: Omit<InstallationReconciliation, "reconciliation_id" | "state_sha256">): InstallationReconciliation {
  const reconciliationId = `reconciliation-${digest({ run_id: value.run_id, request_id: value.request_id }).slice(0, 20)}`;
  const body = { ...value, reconciliation_id: reconciliationId };
  return { ...body, state_sha256: digest(body) };
}

export function validateInstallationReconciliation(value: unknown): asserts value is InstallationReconciliation {
  if (!value || typeof value !== "object") fail("installation_reconciliation_invalid");
  const record = value as Record<string, unknown>;
  if (record.schema_version !== 1 || typeof record.reconciliation_id !== "string" ||
    !/^reconciliation-[a-f0-9]{20}$/.test(record.reconciliation_id) ||
    typeof record.request_id !== "string" || !idPattern.test(record.request_id) ||
    typeof record.run_id !== "string" || !idPattern.test(record.run_id) ||
    typeof record.project_id !== "string" || !idPattern.test(record.project_id) ||
    typeof record.desired_enabled !== "boolean" ||
    !["not_installed", "already_installed", "installation_required", "needs_input"].includes(record.status as string) ||
    !["none", "request_install_consent", "prepare_installation"].includes(record.action as string) ||
    !Array.isArray(record.reasons) || record.reasons.some((reason) => typeof reason !== "string" || !reason) ||
    !validDate(record.observed_at) || !record.workspace_resolution ||
    typeof record.workspace_resolution !== "object" || !Array.isArray(record.evidence) ||
    !sha256Pattern.test(record.state_sha256 as string)) {
    fail("installation_reconciliation_invalid");
  }
  const evidence = record.evidence as Array<Record<string, unknown>>;
  if (evidence.some((item) => !item || typeof item !== "object" ||
    !["project_manifest", "installation_record", "installed_artifact", "operator_consent"].includes(item.kind as string) ||
    !validProjectRef(item.ref) ||
    !sha256Pattern.test(item.sha256 as string) || !validDate(item.modified_at))) {
    fail("installation_reconciliation_evidence_invalid");
  }
  const workspace = record.workspace_resolution as Record<string, unknown>;
  if (!["resolved", "reconcile", "needs_human_input"].includes(workspace.disposition as string) ||
    typeof workspace.code !== "string" || !Array.isArray(workspace.evidence) ||
    workspace.requestedMode !== "harness_installation" || workspace.effectiveWorkspaceKind !== "managed_target" ||
    !["harness_installation", "target_discovery", "target_delivery"].includes(workspace.effectiveWorkMode as string)) {
    fail("installation_reconciliation_workspace_resolution_invalid");
  }
  if ((["not_installed", "already_installed"].includes(record.status as string) && record.action !== "none") ||
    (record.status === "installation_required" && record.action !== "prepare_installation") ||
    (record.status === "needs_input" && !["none", "request_install_consent"].includes(record.action as string)) ||
    (record.action === "request_install_consent" && record.status !== "needs_input")) {
    fail("installation_reconciliation_status_action_mismatch");
  }
  const expectedId = `reconciliation-${digest({ run_id: record.run_id, request_id: record.request_id }).slice(0, 20)}`;
  if (record.reconciliation_id !== expectedId) {
    fail("installation_reconciliation_identity_mismatch");
  }
  const { state_sha256: _ignored, ...state } = record;
  if (record.state_sha256 !== digest(state)) fail("installation_reconciliation_hash_mismatch");
}

export function reconcileInstallation({
  requestId,
  runId,
  desiredEnabled,
  operatorConsent = null,
  sourceRevision,
  gitRootVerified,
  observedAt,
  manifestEvidence,
  manifest,
  installationRecordEvidence = null,
  installationRecord,
  artifactEvidence = [],
}: {
  requestId: string;
  runId: string;
  desiredEnabled: boolean;
  operatorConsent?: InstallationEvidence | null;
  sourceRevision: string;
  gitRootVerified: boolean;
  observedAt: string;
  manifestEvidence: InstallationEvidence;
  manifest: Record<string, unknown>;
  installationRecordEvidence?: InstallationEvidence | null;
  installationRecord?: unknown;
  artifactEvidence?: InstallationEvidence[];
}): InstallationReconciliation {
  const manifestRef = validateEvidence(manifestEvidence);
  const recordRef = installationRecordEvidence ? validateEvidence(installationRecordEvidence) : null;
  const consentRef = operatorConsent ? validateEvidence(operatorConsent) : null;
  const artifacts = artifactEvidence.map(validateEvidence);
  const record = recordBody(installationRecord);
  if (!idPattern.test(requestId) || !idPattern.test(runId) ||
    typeof desiredEnabled !== "boolean" || typeof sourceRevision !== "string" || !sourceRevision.trim() ||
    typeof gitRootVerified !== "boolean" || !validDate(observedAt) ||
    !manifest || typeof manifest !== "object" || manifest.schema_version !== 1 ||
    manifest.workspace_kind !== "managed_target" || typeof manifest.project_id !== "string" ||
    !idPattern.test(manifest.project_id) || typeof manifest.harness_version !== "string" ||
    !["not_installed", "installed", "analysis_in_progress", "needs_input", "failed", "removed"].includes(manifest.installation_state as string) ||
    !["target_discovery", "target_delivery"].includes(manifest.target_work_mode as string) ||
    !validDate(manifest.created_at) || !validDate(manifest.updated_at)) {
    fail("installation_reconciliation_input_invalid");
  }
  if (record && !recordRef) fail("installation_record_evidence_missing");
  if (recordRef && !record) fail("installation_record_content_missing");
  const evidence = [
    { kind: "project_manifest", ...manifestRef },
    ...(recordRef ? [{ kind: "installation_record", ...recordRef }] : []),
    ...artifacts.map((item) => ({ kind: "installed_artifact", ...item })),
    ...(consentRef ? [{ kind: "operator_consent", ...consentRef }] : []),
  ];
  const workspaceResolution = resolveWorkspace({
    requestedMode: "harness_installation",
    manifest,
    git: { root: gitRootVerified },
    timestamps: { manifestUpdatedAt: manifest.updated_at, observedAt },
  });
  const reasons: string[] = [];
  if (!gitRootVerified) reasons.push("git_root_unverified");
  if (Date.parse(manifest.updated_at) > Date.parse(observedAt) ||
    evidence.some((item) => Date.parse(item.modified_at) > Date.parse(observedAt))) {
    reasons.push("evidence_timestamp_in_future");
  }
  const explicitInstallResolution = workspaceResolution.disposition === "resolved" ||
    (workspaceResolution.disposition === "reconcile" && workspaceResolution.code === "work_mode_conflict");
  if (!explicitInstallResolution) reasons.push(`workspace_${workspaceResolution.code}`);
  const artifactsPresent = artifacts.length > 0;
  const installationSignals = record !== null || artifactsPresent || manifest.installation_state === "installed";
  let status: InstallationReconciliation["status"];
  let action: InstallationReconciliation["action"] = "none";

  if (reasons.length > 0) {
    status = "needs_input";
  } else if (!desiredEnabled && !installationSignals && manifest.installation_state === "not_installed") {
    status = "not_installed";
    reasons.push("installation_not_requested");
  } else if (!desiredEnabled && installationSignals) {
    status = "needs_input";
    reasons.push("toggle_conflicts_with_installation_evidence");
  } else if (!desiredEnabled) {
    status = "needs_input";
    reasons.push("manifest_installation_state_requires_reconciliation");
  } else if (!record && !artifactsPresent && manifest.installation_state === "not_installed") {
    if (!consentRef) {
      status = "needs_input";
      action = "request_install_consent";
      reasons.push("explicit_install_consent_required");
    } else {
      status = "installation_required";
      action = "prepare_installation";
      reasons.push("no_prior_installation_evidence");
    }
  } else if (record && record.status === "completed" &&
    manifest.installation_state === "installed" &&
    record.project_id === manifest.project_id &&
    record.harness_version === manifest.harness_version &&
    (record.provenance as Record<string, unknown>).source_revision === sourceRevision &&
    validDate(record.finished_at) &&
    Date.parse(record.started_at as string) <= Date.parse(record.finished_at as string) &&
    Date.parse(record.finished_at as string) <= Date.parse(recordRef?.modified_at as string) &&
    Date.parse(record.finished_at as string) <= Date.parse(manifest.updated_at as string) &&
    Date.parse(manifest.updated_at) <= Date.parse(observedAt) &&
    canonicalJson([...record.artifact_refs as string[]].sort()) === canonicalJson(artifacts.map((item) => item.ref).sort()) &&
    artifacts.every((item) => Date.parse(item.modified_at) <= Date.parse(record.finished_at as string))) {
    status = "already_installed";
    reasons.push("installation_record_and_artifacts_match");
  } else {
    status = "needs_input";
    reasons.push("installation_evidence_conflict_or_incomplete");
  }

  const result = withStateHash({
    schema_version: 1,
    request_id: requestId,
    run_id: runId,
    project_id: manifest.project_id,
    desired_enabled: desiredEnabled,
    status,
    action,
    reasons,
    observed_at: observedAt,
    workspace_resolution: {
      disposition: workspaceResolution.disposition,
      code: workspaceResolution.code,
      evidence: workspaceResolution.evidence,
      requestedMode: "harness_installation",
      effectiveWorkspaceKind: manifest.workspace_kind,
      effectiveWorkMode: workspaceResolution.disposition === "resolved"
        ? workspaceResolution.workMode
        : "harness_installation",
    },
    evidence,
  });
  validateInstallationReconciliation(result);
  return result;
}
