const SOURCE_MODES = new Set(["harness_build", "harness_verification", "harness_release"]);
const TARGET_MODES = new Set(["harness_installation", "target_discovery", "target_delivery"]);

function modeForManifest(manifest) {
  if (!manifest?.workspace_kind) return null;
  if (manifest.workspace_kind === "harness_source") return manifest.work_mode_default ?? "harness_build";
  if (manifest.workspace_kind === "managed_target") return manifest.target_work_mode ?? "target_discovery";
  if (manifest.workspace_kind === "harness_fixture") return "harness_verification";
  if (manifest.workspace_kind === "blueprint_package") return "blueprint_maintenance";
  if (manifest.workspace_kind === "portfolio_docs") return "portfolio_maintenance";
  return null;
}

function fail(disposition, code, evidence, details = {}) {
  return { disposition, code, workspaceKind: null, workMode: null, evidence, ...details };
}

/** Pure policy: callers supply prompt, parsed manifest and local verification evidence. */
export function resolveWorkspace({ requestedMode = null, manifest = null, git = {}, timestamps = {} } = {}) {
  const evidence = [];
  const manifestMode = modeForManifest(manifest);
  if (manifest?.workspace_kind) evidence.push({ source: "manifest", workspaceKind: manifest.workspace_kind, mode: manifestMode });
  if (requestedMode) evidence.push({ source: "prompt", mode: requestedMode });
  if (git.root === false) return fail("reconcile", "git_root_unverified", evidence, { action: "Confirm the repository root before acting." });
  if (timestamps.manifestUpdatedAt && timestamps.observedAt && Date.parse(timestamps.manifestUpdatedAt) > Date.parse(timestamps.observedAt)) return fail("reconcile", "manifest_timestamp_in_future", evidence, { action: "Refresh local evidence and inspect clock or artifact provenance." });
  if (!manifestMode && !requestedMode) return fail("needs_human_input", "workspace_identity_missing", evidence, { action: "Provide a manifest or state whether this is Harness build, verification, installation, or target work." });
  if (requestedMode && manifestMode && requestedMode !== manifestMode) {
    const crossesBoundary = (SOURCE_MODES.has(requestedMode) && TARGET_MODES.has(manifestMode)) || (TARGET_MODES.has(requestedMode) && SOURCE_MODES.has(manifestMode));
    return fail(crossesBoundary ? "needs_human_input" : "reconcile", crossesBoundary ? "workspace_identity_conflict" : "work_mode_conflict", evidence, { action: "Do not switch modes implicitly; reconcile manifest and operator intent." });
  }
  if (!manifestMode) return fail("reconcile", "manifest_missing", evidence, { action: "Use AI-led installation/reconciliation to establish an identity before writing project state." });
  if (manifest.workspace_kind === "harness_source" && manifest.product_id && manifest.product_id !== "portable-engineering-harness") return fail("needs_human_input", "source_product_identity_conflict", evidence, { action: "Verify the selected source repository before continuing." });
  return { disposition: "resolved", code: "workspace_resolved", workspaceKind: manifest.workspace_kind, workMode: manifestMode, evidence, verification: { gitRoot: git.root ?? "unknown", manifestTimestamp: timestamps.manifestUpdatedAt ?? null } };
}
