import assert from "node:assert/strict";
import { buildCapabilityMatrix, assertCapabilityAvailable, CapabilityMatrixError } from "../src/application/capability-matrix.mjs";
import { createRoleRegistry } from "../src/application/role-registry.mjs";

const registry = createRoleRegistry();
const empty = buildCapabilityMatrix({ registry, observedAt: "2026-11-21T00:00:00.000Z" });
assert.equal(empty.rows.length, 12);
assert.equal(empty.summary.unavailable, registry.list().reduce((total, role) => total + role.allowedCapabilities.length, 0));
assert.throws(() => assertCapabilityAvailable(empty, "architecture-specialist", "artifact.read"), (error) => error instanceof CapabilityMatrixError && error.code === "capability_not_available");

const inventory = {
  "architecture-specialist": {
    "artifact.read": { status: "available", evidence: ["build/runs/probe/read.md"], limitations: [] },
    "code_structure.query": { status: "unavailable", evidence: [], limitations: ["provider_unconfigured"] },
    "cross_artifact.query": { status: "denied", evidence: ["policy/roles.yaml"], limitations: ["role_policy_denied"] },
  },
};
const matrix = buildCapabilityMatrix({ registry, inventory, observedAt: "2026-11-21T00:00:00.000Z" });
assert.equal(assertCapabilityAvailable(matrix, "architecture-specialist", "artifact.read").status, "available");
assert.equal(matrix.rows.find((row) => row.roleId === "master").capabilities.find((item) => item.capability === "artifact.read").status, "unavailable");
assert.equal(matrix.rows.find((row) => row.roleId === "architecture-specialist").capabilities.find((item) => item.capability === "cross_artifact.query").status, "denied");
assert.throws(() => buildCapabilityMatrix({ registry, inventory: { master: { "artifact.read": { status: "fictional", evidence: [], limitations: [] } } } }), (error) => error instanceof CapabilityMatrixError && error.code === "capability_status_invalid");
console.log("H2-08 capability matrix tests passed.");
