import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { InstallationReconciliationError, reconcileInstallation, validateInstallationReconciliation, type InstallationEvidence, type InstallationReconciliation } from "../../application/installation-reconciliation.mts";
import { canonicalJson } from "../../domain/canonical-json.mts";
import { appendRunEvent, readRunEvents } from "./run-artifacts.mts";
import { atomicWriteText } from "./project-storage.mts";
import { parseIdentityYaml } from "./workspace-evidence.mjs";

export class InstallationReconciliationStorageError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "InstallationReconciliationStorageError";
    this.code = code;
  }
}

function isWithin(root: string, candidate: string): boolean {
  const relation = relative(root, candidate);
  return relation === "" || (!relation.startsWith(`..${sep}`) && relation !== "..");
}

function safeRef(value: string): boolean {
  return typeof value === "string" && value.trim() === value && value.length > 0 &&
    !isAbsolute(value) && !value.includes("\\") && !/^[A-Za-z]:/.test(value) &&
    value.split("/").every((part) => part.length > 0 && part !== "." && part !== "..");
}

async function readEvidence(rootDir: string, ref: string): Promise<{ evidence: InstallationEvidence; bytes: Buffer }> {
  if (!safeRef(ref)) {
    throw new InstallationReconciliationStorageError("installation_evidence_path_invalid", "installation_evidence_path_invalid");
  }
  const root = resolve(rootDir);
  const rootRealPath = await realpath(root);
  const filePath = resolve(root, ref);
  if (!isWithin(root, filePath) || filePath === root) {
    throw new InstallationReconciliationStorageError("installation_evidence_outside_project_root", "installation_evidence_outside_project_root");
  }
  let bytes: Buffer;
  let info;
  try {
    [bytes, info] = await Promise.all([readFile(filePath), stat(filePath)]);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new InstallationReconciliationStorageError("installation_evidence_missing", `installation_evidence_missing:${ref}`);
    }
    throw error;
  }
  const actualPath = await realpath(filePath);
  if (!isWithin(rootRealPath, actualPath)) {
    throw new InstallationReconciliationStorageError("installation_evidence_outside_project_root", "installation_evidence_outside_project_root");
  }
  if (!info.isFile()) {
    throw new InstallationReconciliationStorageError("installation_evidence_not_file", `installation_evidence_not_file:${ref}`);
  }
  return {
    evidence: {
      ref,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      modified_at: new Date(Math.trunc(info.mtimeMs)).toISOString(),
    },
    bytes,
  };
}

async function verifyEvidence(rootDir: string, evidence: InstallationEvidence): Promise<void> {
  const current = await readEvidence(rootDir, evidence.ref);
  if (current.evidence.sha256 !== evidence.sha256 || current.evidence.modified_at !== evidence.modified_at) {
    throw new InstallationReconciliationStorageError("installation_evidence_changed", `installation_evidence_changed:${evidence.ref}`);
  }
}

function parseJson(bytes: Buffer, code: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(bytes.toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(code);
    return parsed as Record<string, unknown>;
  } catch {
    throw new InstallationReconciliationStorageError(code, code);
  }
}

function parseProjectManifest(bytes: Buffer): Record<string, unknown> {
  const text = bytes.toString("utf8");
  if (text.trimStart().startsWith("{")) return parseJson(bytes, "project_manifest_invalid_json");
  const keys = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    if (/^\s|^#|^$/.test(line)) continue;
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*/);
    if (!match) continue;
    if (keys.has(match[1])) {
      throw new InstallationReconciliationStorageError("project_manifest_duplicate_key", `project_manifest_duplicate_key:${match[1]}`);
    }
    keys.add(match[1]);
  }
  const manifest = parseIdentityYaml(text) as Record<string, unknown>;
  if (manifest.schema_version === "1") manifest.schema_version = 1;
  if (Object.keys(manifest).length === 0) {
    throw new InstallationReconciliationStorageError("project_manifest_invalid_yaml", "project_manifest_invalid_yaml");
  }
  return manifest;
}

function reconciliationPath(rootDir: string, runId: string, reconciliationId: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(runId) ||
    !/^reconciliation-[a-f0-9]{20}$/.test(reconciliationId)) {
    throw new InstallationReconciliationStorageError("installation_reconciliation_identity_invalid", "installation_reconciliation_identity_invalid");
  }
  const root = resolve(rootDir);
  const ref = `build/runs/${runId}/installation-reconciliations/${reconciliationId}.json`;
  const path = resolve(root, ref);
  if (!isWithin(root, path)) {
    throw new InstallationReconciliationStorageError("installation_reconciliation_outside_project_root", "installation_reconciliation_outside_project_root");
  }
  return { root, ref, path };
}

async function assertSafeRecordPath(root: string, path: string, createParent: boolean): Promise<void> {
  const rootRealPath = await realpath(root);
  const parentPath = dirname(path);
  if (createParent) await mkdir(parentPath, { recursive: true });
  let parentRealPath: string;
  try {
    parentRealPath = await realpath(parentPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  if (!isWithin(rootRealPath, parentRealPath)) {
    throw new InstallationReconciliationStorageError("installation_reconciliation_outside_project_root", "installation_reconciliation_outside_project_root");
  }
  try {
    const info = await lstat(path);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new InstallationReconciliationStorageError("installation_reconciliation_path_invalid", "installation_reconciliation_path_invalid");
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
}

async function appendDecisionEvent(root: string, ref: string, record: InstallationReconciliation): Promise<void> {
  const event = {
    schema_version: 1,
    event_id: record.reconciliation_id,
    event_type: "installation.reconciled",
    occurred_at: record.observed_at,
    actor: "installation-reconciliation",
    run_id: record.run_id,
    correlation_id: record.request_id,
    payload_classification: "internal",
    artifact_refs: [ref, ...record.evidence.map((item) => item.ref)],
  };
  const existing = (await readRunEvents(root, record.run_id)).find((item) => item.event_id === event.event_id);
  if (existing) {
    if (canonicalJson(existing) !== canonicalJson(event)) {
      throw new InstallationReconciliationStorageError("installation_reconciliation_event_conflict", "installation_reconciliation_event_conflict");
    }
    return;
  }
  await appendRunEvent(root, record.run_id, event);
}

async function persistRecord(rootDir: string, record: InstallationReconciliation) {
  const { root, ref, path } = reconciliationPath(rootDir, record.run_id, record.reconciliation_id);
  for (const item of record.evidence) await verifyEvidence(root, item);
  await assertSafeRecordPath(root, path, true);
  const existingText = await readFile(path, "utf8").catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  });
  if (existingText !== null) {
    const existing = JSON.parse(existingText) as InstallationReconciliation;
    validateInstallationReconciliation(existing);
    if (canonicalJson(existing) !== canonicalJson(record)) {
      throw new InstallationReconciliationStorageError("installation_reconciliation_conflict", "installation_reconciliation_conflict");
    }
    await appendDecisionEvent(root, ref, existing);
    return Object.freeze({ ref, sha256: record.state_sha256, record: existing });
  }
  const text = `${JSON.stringify(record, null, 2)}\n`;
  await atomicWriteText(root, ref, text, {
    validate: (candidate) => {
      try {
        validateInstallationReconciliation(JSON.parse(candidate));
        return true;
      } catch (error) {
        return error instanceof InstallationReconciliationError ? error.code : "installation_reconciliation_invalid_json";
      }
    },
  });
  await appendDecisionEvent(root, ref, record);
  return Object.freeze({ ref, sha256: record.state_sha256, record });
}

export async function reconcileInstallationFromArtifacts({
  rootDir,
  requestId,
  runId,
  desiredEnabled,
  operatorConsentRef = null,
  sourceRevision,
  gitRootVerified,
  observedAt,
  manifestRef,
  installationRecordRef = null,
  artifactRefs = [],
}: {
  rootDir: string;
  requestId: string;
  runId: string;
  desiredEnabled: boolean;
  operatorConsentRef?: string | null;
  sourceRevision: string;
  gitRootVerified: boolean;
  observedAt: string;
  manifestRef: string;
  installationRecordRef?: string | null;
  artifactRefs?: string[];
}) {
  const manifestArtifact = await readEvidence(rootDir, manifestRef);
  const manifest = parseProjectManifest(manifestArtifact.bytes);
  const installationArtifact = installationRecordRef ? await readEvidence(rootDir, installationRecordRef) : null;
  const installationRecord = installationArtifact ? parseJson(installationArtifact.bytes, "installation_record_invalid_json") : null;
  const artifacts = await Promise.all(artifactRefs.map((ref) => readEvidence(rootDir, ref)));
  const consent = operatorConsentRef ? await readEvidence(rootDir, operatorConsentRef) : null;
  const record = reconcileInstallation({
    requestId,
    runId,
    desiredEnabled,
    operatorConsent: consent?.evidence ?? null,
    sourceRevision,
    gitRootVerified,
    observedAt,
    manifestEvidence: manifestArtifact.evidence,
    manifest,
    installationRecordEvidence: installationArtifact?.evidence ?? null,
    installationRecord,
    artifactEvidence: artifacts.map((item) => item.evidence),
  });
  return persistRecord(rootDir, record);
}

export async function readInstallationReconciliation(rootDir: string, runId: string, reconciliationId: string) {
  const { root, ref, path } = reconciliationPath(rootDir, runId, reconciliationId);
  let record: InstallationReconciliation;
  try {
    await assertSafeRecordPath(root, path, false);
    record = JSON.parse(await readFile(path, "utf8")) as InstallationReconciliation;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new InstallationReconciliationStorageError("installation_reconciliation_missing", "installation_reconciliation_missing");
    }
    throw error;
  }
  validateInstallationReconciliation(record);
  if (record.run_id !== runId || record.reconciliation_id !== reconciliationId) {
    throw new InstallationReconciliationStorageError("installation_reconciliation_identity_conflict", "installation_reconciliation_identity_conflict");
  }
  for (const item of record.evidence) await verifyEvidence(root, item);
  return Object.freeze({ ref, sha256: record.state_sha256, record });
}
