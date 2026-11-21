import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reconcileInstallation } from "../src/application/installation-reconciliation.mts";
import {
  InstallationReconciliationStorageError,
  readInstallationReconciliation,
  reconcileInstallationFromArtifacts,
} from "../src/adapters/local/installation-reconciliation.mts";
import { readRunEvents } from "../src/adapters/local/run-artifacts.mts";

const root = await mkdtemp(join(tmpdir(), "harness-install-reconciliation-h3-09-"));
const runId = "run-h3-09-install";
const projectId = "sample-project";
const sourceRevision = "abc123";
const now = Date.now();
const iso = (offset: number) => new Date(now + offset).toISOString();
const observedAt = iso(0);
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
try {
  await mkdir(join(root, "project"), { recursive: true });
  const manifestPath = join(root, "project", "project-manifest.yaml");
  const consentPath = join(root, "project", "install-consent.txt");
  const artifactPath = join(root, "project", "harness-config.json");
  const recordPath = join(root, "project", "installation-record.json");
  const manifest = {
    schema_version: 1,
    workspace_kind: "managed_target",
    project_id: projectId,
    harness_version: "0.1.0-dev",
    installation_state: "not_installed",
    target_work_mode: "target_discovery",
    created_at: iso(-120000),
    updated_at: iso(-10000),
  };
  const writeManifest = (value: Record<string, unknown>) => writeFile(manifestPath,
    `${Object.entries(value).map(([key, item]) => `${key}: ${item}`).join("\n")}\n`);
  await writeManifest(manifest);
  await writeFile(consentPath, "operator explicitly requested installation\n");
  await utimes(manifestPath, new Date(now - 10000), new Date(now - 10000));
  await utimes(consentPath, new Date(now - 60000), new Date(now - 60000));
  const evidenceArgs = {
    rootDir: root,
    requestId: "install-invocation-1",
    runId,
    desiredEnabled: true,
    sourceRevision,
    gitRootVerified: true,
    observedAt,
    manifestRef: "project/project-manifest.yaml",
  };

  const disabled = await reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "disabled-invocation",
    desiredEnabled: false,
  });
  assert.equal(disabled.record.status, "not_installed");
  assert.equal(disabled.record.action, "none");

  const awaitingConsent = await reconcileInstallationFromArtifacts(evidenceArgs);
  assert.equal(awaitingConsent.record.status, "needs_input");
  assert.equal(awaitingConsent.record.action, "request_install_consent");
  assert.equal(awaitingConsent.record.reasons[0], "explicit_install_consent_required");
  const staleObservation = await reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "stale-observation",
    observedAt: iso(-120000),
  });
  assert.equal(staleObservation.record.status, "needs_input");
  assert.ok(staleObservation.record.reasons.includes("evidence_timestamp_in_future"));
  await assert.rejects(reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "outside-root",
    manifestRef: "../outside.json",
  }), (error) => error instanceof InstallationReconciliationStorageError &&
    error.code === "installation_evidence_path_invalid");
  const duplicateManifestRef = "project/duplicate-manifest.yaml";
  await writeFile(join(root, duplicateManifestRef), "schema_version: 1\nproject_id: first\nproject_id: second\n");
  await assert.rejects(reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "duplicate-manifest",
    manifestRef: duplicateManifestRef,
  }), (error) => error instanceof InstallationReconciliationStorageError &&
    error.code === "project_manifest_duplicate_key");
  const ready = await reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "install-after-consent",
    operatorConsentRef: "project/install-consent.txt",
  });
  assert.equal(ready.record.status, "installation_required");
  assert.equal(ready.record.action, "prepare_installation");
  const readyAgain = await reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "install-after-consent",
    operatorConsentRef: "project/install-consent.txt",
  });
  assert.equal(readyAgain.ref, ready.ref);
  assert.equal(readyAgain.sha256, ready.sha256);
  const readinessEvents = await readRunEvents(root, runId);
  assert.equal(readinessEvents.filter((event) => event.event_id === ready.record.reconciliation_id).length, 1);
  assert.equal(readinessEvents.find((event) => event.event_id === ready.record.reconciliation_id)?.event_type,
    "installation.reconciled");
  assert.equal((await readInstallationReconciliation(root, runId, ready.record.reconciliation_id)).record.status,
    "installation_required");
  await assert.rejects(reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "install-after-consent",
    observedAt: iso(1000),
    operatorConsentRef: "project/install-consent.txt",
  }), (error) => error instanceof InstallationReconciliationStorageError &&
    error.code === "installation_reconciliation_conflict");

  const artifactBytes = Buffer.from("{\"configured\":true}\n");
  await writeFile(artifactPath, artifactBytes);
  await utimes(artifactPath, new Date(now - 60000), new Date(now - 60000));
  const installedManifest = {
    ...manifest,
    installation_state: "installed",
    updated_at: iso(-10000),
  };
  await writeManifest(installedManifest);
  await utimes(manifestPath, new Date(now - 10000), new Date(now - 10000));
  const finishedAt = iso(-20000);
  const installationRecord = {
    schema_version: 1,
    record_type: "harness_installation",
    project_id: projectId,
    harness_version: installedManifest.harness_version,
    status: "completed",
    started_at: iso(-50000),
    finished_at: finishedAt,
    provenance: { source_workspace_kind: "harness_source", source_revision: sourceRevision },
    artifact_refs: ["project/harness-config.json"],
  };
  await writeFile(recordPath, JSON.stringify(installationRecord, null, 2));
  await utimes(recordPath, new Date(now - 15000), new Date(now - 15000));

  const installed = await reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "verify-existing-install",
    manifestRef: "project/project-manifest.yaml",
    installationRecordRef: "project/installation-record.json",
    artifactRefs: ["project/harness-config.json"],
  });
  assert.equal(installed.record.status, "already_installed");
  assert.equal(installed.record.action, "none");

  const badToggle = await reconcileInstallationFromArtifacts({
    ...evidenceArgs,
    requestId: "bad-toggle",
    desiredEnabled: false,
    manifestRef: "project/project-manifest.yaml",
    installationRecordRef: "project/installation-record.json",
    artifactRefs: ["project/harness-config.json"],
  });
  assert.equal(badToggle.record.status, "needs_input");
  assert.equal(badToggle.record.action, "none");
  assert.equal(badToggle.record.reasons[0], "toggle_conflicts_with_installation_evidence");

  const noGitRoot = reconcileInstallation({
    requestId: "unverified-root",
    runId,
    desiredEnabled: true,
    sourceRevision,
    gitRootVerified: false,
    observedAt,
    manifestEvidence: {
      ref: "project/project-manifest.yaml",
      sha256: digest(await readFile(manifestPath)),
      modified_at: new Date(Math.trunc((await stat(manifestPath)).mtimeMs)).toISOString(),
    },
    manifest: installedManifest,
    installationRecordEvidence: {
      ref: "project/installation-record.json",
      sha256: digest(await readFile(recordPath)),
      modified_at: new Date(Math.trunc((await stat(recordPath)).mtimeMs)).toISOString(),
    },
    installationRecord,
    artifactEvidence: [{
      ref: "project/harness-config.json",
      sha256: digest(artifactBytes),
      modified_at: new Date(Math.trunc((await stat(artifactPath)).mtimeMs)).toISOString(),
    }],
  });
  assert.equal(noGitRoot.status, "needs_input");
  assert.equal(noGitRoot.action, "none");

  const savedRecordPath = join(root, "build", "runs", runId, "installation-reconciliations", `${installed.record.reconciliation_id}.json`);
  const recordBytes = await readFile(savedRecordPath);
  await writeFile(savedRecordPath, "{\"tampered\":true}\n");
  await assert.rejects(readInstallationReconciliation(root, runId, installed.record.reconciliation_id),
    (error) => error instanceof Error && "code" in error && error.code === "installation_reconciliation_invalid");
  await writeFile(savedRecordPath, recordBytes);

  const originalArtifact = await readFile(artifactPath);
  await writeFile(artifactPath, "changed after reconciliation\n");
  await assert.rejects(readInstallationReconciliation(root, runId, installed.record.reconciliation_id),
    (error) => error instanceof InstallationReconciliationStorageError && error.code === "installation_evidence_changed");
  await writeFile(artifactPath, originalArtifact);
  console.log("H3-09 installation reconciliation, toggle safety, idempotency, and evidence tests passed.");
} finally {
  await rm(root, { recursive: true, force: true });
}
