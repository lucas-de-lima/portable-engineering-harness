const states = new Set(["available", "unavailable", "denied", "stale", "unverified"]);

export class CapabilityMatrixError extends Error {
  constructor(code, message) { super(message); this.name = "CapabilityMatrixError"; this.code = code; }
}

function inventoryFor(inventory, roleId, capability) {
  const entry = inventory?.[roleId]?.[capability];
  if (!entry) return { status: "unavailable", evidence: [], limitations: ["capability_not_explicitly_exposed_to_role"] };
  if (!states.has(entry.status)) throw new CapabilityMatrixError("capability_status_invalid", `capability_status_invalid:${roleId}:${capability}`);
  if (!Array.isArray(entry.evidence) || !Array.isArray(entry.limitations)) throw new CapabilityMatrixError("capability_inventory_invalid", `capability_inventory_requires_evidence_and_limitations:${roleId}:${capability}`);
  return { status: entry.status, evidence: [...entry.evidence], limitations: [...entry.limitations] };
}

/**
 * Builds a role-by-role view from an explicit host capability inventory. The
 * executor must expose each compatible tool/provider to the intended role;
 * absent entries are unavailable rather than inherited from the coordinator.
 */
export function buildCapabilityMatrix({ registry, inventory = {}, observedAt = new Date().toISOString() } = {}) {
  if (!registry || typeof registry.list !== "function") throw new CapabilityMatrixError("role_registry_required", "role_registry_required");
  const rows = registry.list().map((role) => ({
    roleId: role.roleId,
    pillar: role.pillar,
    capabilities: role.allowedCapabilities.map((capability) => ({ capability, ...inventoryFor(inventory, role.roleId, capability) })),
  }));
  return Object.freeze({
    schema_version: 1,
    observed_at: observedAt,
    rows: Object.freeze(rows.map((row) => Object.freeze({ ...row, capabilities: Object.freeze(row.capabilities.map(Object.freeze)) }))),
    summary: Object.freeze(rows.reduce((summary, row) => {
      for (const item of row.capabilities) summary[item.status] += 1;
      return summary;
    }, { available: 0, unavailable: 0, denied: 0, stale: 0, unverified: 0 })),
  });
}

export function assertCapabilityAvailable(matrix, roleId, capability) {
  const item = matrix?.rows?.find((row) => row.roleId === roleId)?.capabilities?.find((entry) => entry.capability === capability);
  if (!item) throw new CapabilityMatrixError("capability_not_declared_for_role", `capability_not_declared_for_role:${roleId}:${capability}`);
  if (item.status !== "available") throw new CapabilityMatrixError("capability_not_available", `capability_not_available:${roleId}:${capability}:${item.status}`);
  return item;
}
