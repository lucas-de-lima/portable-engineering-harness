import { createHash } from "node:crypto";
import { canonicalJson } from "../domain/canonical-json.mts";

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export class H7PortabilityError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "H7PortabilityError";
    this.code = code;
  }
}
function fail(code: string): never { throw new H7PortabilityError(code, code); }
function hash(value: unknown): string { return createHash("sha256").update(canonicalJson(value)).digest("hex"); }
function textArray(value: unknown, code: string, nonEmpty = false): string[] {
  if (!Array.isArray(value) || (nonEmpty && value.length === 0) ||
    value.some((item) => typeof item !== "string" || !item.trim()) ||
    new Set(value).size !== value.length) fail(code);
  return [...value] as string[];
}

export function createPortabilityProfile({
  platform,
  shell,
  pathStyle,
  atomicWrite,
  permissionModel,
}: {
  platform: "native-windows" | "linux" | "wsl2";
  shell: "powershell" | "bash";
  pathStyle: "windows" | "posix";
  atomicWrite: "verified" | "platform-fallback";
  permissionModel: "observed" | "pending-evidence";
}) {
  if (!["native-windows", "linux", "wsl2"].includes(platform) ||
    !["powershell", "bash"].includes(shell) ||
    !["windows", "posix"].includes(pathStyle) ||
    !["verified", "platform-fallback"].includes(atomicWrite) ||
    !["observed", "pending-evidence"].includes(permissionModel)) fail("h7_portability_profile_invalid");
  const body = {
    schema_version: 1,
    platform,
    shell,
    path_style: pathStyle,
    atomic_write: atomicWrite,
    permission_model: permissionModel,
    status: platform === "native-windows" ? "supported-with-gaps" : "unsupported-pending-evidence",
  };
  return Object.freeze({ ...body, profile_sha256: hash(body) });
}

export function createWsl2Profile({
  windowsCache,
  wslCache,
  indexSharing,
  daemonSharing,
}: {
  windowsCache: string;
  wslCache: string;
  indexSharing: "separate" | "shared-with-proof";
  daemonSharing: "separate" | "shared-with-proof";
}) {
  if (typeof windowsCache !== "string" || !windowsCache ||
    typeof wslCache !== "string" || !wslCache ||
    windowsCache === wslCache ||
    !["separate", "shared-with-proof"].includes(indexSharing) ||
    !["separate", "shared-with-proof"].includes(daemonSharing)) fail("h7_wsl_profile_invalid");
  if (indexSharing !== "separate" || daemonSharing !== "separate") {
    fail("h7_wsl_sharing_not_proved");
  }
  const body = {
    schema_version: 1,
    status: "separate-caches-required",
    windows_cache: windowsCache,
    wsl_cache: wslCache,
    index_sharing: indexSharing,
    daemon_sharing: daemonSharing,
  };
  return Object.freeze({ ...body, profile_sha256: hash(body) });
}

export function validateInstallScenario({
  scenarioId,
  repositoryState,
  customFiles,
  overwrittenFiles,
  lostWork,
}: {
  scenarioId: string;
  repositoryState: "clean" | "customized";
  customFiles: string[];
  overwrittenFiles: string[];
  lostWork: boolean;
}) {
  if (!idPattern.test(scenarioId) || !["clean", "customized"].includes(repositoryState) ||
    typeof lostWork !== "boolean") fail("h7_install_scenario_invalid");
  const custom = textArray(customFiles, "h7_install_custom_files_invalid");
  const overwritten = textArray(overwrittenFiles, "h7_install_overwritten_invalid");
  const valid = !lostWork && overwritten.every((ref) => custom.includes(ref) === false);
  if (!valid) fail("h7_install_loss_or_overwrite_detected");
  const body = {
    schema_version: 1,
    scenario_id: scenarioId,
    repository_state: repositoryState,
    status: "preserved",
    custom_files: custom,
    overwritten_files: overwritten,
  };
  return Object.freeze({ ...body, scenario_sha256: hash(body) });
}

export function createUpgradeScenario({
  scenarioId,
  fromSchema,
  toSchema,
  customizationConflict,
  backupRef,
  rollbackAvailable,
}: {
  scenarioId: string;
  fromSchema: number;
  toSchema: number;
  customizationConflict: boolean;
  backupRef: string;
  rollbackAvailable: boolean;
}) {
  if (!idPattern.test(scenarioId) || !Number.isInteger(fromSchema) || !Number.isInteger(toSchema) ||
    typeof customizationConflict !== "boolean" || typeof backupRef !== "string" || !backupRef ||
    typeof rollbackAvailable !== "boolean") fail("h7_upgrade_scenario_invalid");
  if (toSchema > fromSchema + 1) fail("h7_upgrade_requires_supported_migration");
  if (!rollbackAvailable) fail("h7_upgrade_rollback_required");
  const body = {
    schema_version: 1,
    scenario_id: scenarioId,
    from_schema: fromSchema,
    to_schema: toSchema,
    status: customizationConflict ? "needs_conflict_resolution" : "recoverable",
    backup_ref: backupRef,
    rollback_available: rollbackAvailable,
  };
  return Object.freeze({ ...body, scenario_sha256: hash(body) });
}

export function evaluateGraphFixture({
  fixtureId,
  groundTruth,
  observed,
  staleRefs,
}: {
  fixtureId: string;
  groundTruth: string[];
  observed: string[];
  staleRefs: string[];
}) {
  if (!idPattern.test(fixtureId)) fail("h7_graph_fixture_identity_invalid");
  const truth = textArray(groundTruth, "h7_graph_truth_invalid");
  const found = textArray(observed, "h7_graph_observed_invalid");
  const stale = textArray(staleRefs, "h7_graph_stale_invalid");
  const truePositive = found.filter((ref) => truth.includes(ref)).length;
  const precision = found.length ? truePositive / found.length : 0;
  const recall = truth.length ? truePositive / truth.length : 0;
  const body = {
    schema_version: 1,
    fixture_id: fixtureId,
    precision,
    recall,
    stale_refs: stale,
    status: stale.length ? "stale-evidence" : "observed",
  };
  return Object.freeze({ ...body, evaluation_sha256: hash(body) });
}

export function createRecoveryScenario({
  scenarioId,
  interruption,
  checkpointRef,
  evidenceRefs,
  duplicateEffects,
  lostDecisions,
}: {
  scenarioId: string;
  interruption: "compact" | "provider-failure" | "process-stop";
  checkpointRef: string;
  evidenceRefs: string[];
  duplicateEffects: number;
  lostDecisions: number;
}) {
  if (!idPattern.test(scenarioId) ||
    !["compact", "provider-failure", "process-stop"].includes(interruption) ||
    typeof checkpointRef !== "string" || !checkpointRef ||
    !Number.isInteger(duplicateEffects) || duplicateEffects < 0 ||
    !Number.isInteger(lostDecisions) || lostDecisions < 0) fail("h7_recovery_scenario_invalid");
  const evidence = textArray(evidenceRefs, "h7_recovery_evidence_invalid");
  if (duplicateEffects !== 0 || lostDecisions !== 0) {
    fail("h7_recovery_lost_effect_or_decision");
  }
  const body = {
    schema_version: 1,
    scenario_id: scenarioId,
    interruption,
    checkpoint_ref: checkpointRef,
    evidence_refs: evidence,
    duplicate_effects: duplicateEffects,
    lost_decisions: lostDecisions,
    status: "recovered",
  };
  return Object.freeze({ ...body, recovery_sha256: hash(body) });
}

export function createPerformanceBaseline({
  pillar,
  concurrencyLimit,
  latencyMs,
  estimatedCost,
  reliability,
}: {
  pillar: "architecture" | "engineering" | "backlog" | "development";
  concurrencyLimit: number;
  latencyMs: number;
  estimatedCost: number;
  reliability: number;
}) {
  if (!["architecture", "engineering", "backlog", "development"].includes(pillar) ||
    !Number.isInteger(concurrencyLimit) || concurrencyLimit < 1 ||
    !Number.isFinite(latencyMs) || latencyMs < 0 ||
    !Number.isFinite(estimatedCost) || estimatedCost < 0 ||
    !Number.isFinite(reliability) || reliability < 0 || reliability > 1) {
    fail("h7_performance_baseline_invalid");
  }
  const body = {
    schema_version: 1,
    pillar,
    settings: "fixture-only",
    concurrency_limit: concurrencyLimit,
    latency_ms: latencyMs,
    estimated_cost: estimatedCost,
    reliability,
  };
  return Object.freeze({ ...body, baseline_sha256: hash(body) });
}
