import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { synthesizeMasterCoordination, assertMasterMayPerform, MasterSynthesisError } from "../src/application/master-synthesis.mjs";
import { createRoleRegistry } from "../src/application/role-registry.mjs";

const registry = createRoleRegistry();
const policy = JSON.parse(readFileSync("schemas/v1/authority-policy.json", "utf8"));
const synthesis = synthesizeMasterCoordination({ registry, authorityPolicy: policy, reports: [
  { roleId: "development-specialist", status: "failed", evidenceRefs: ["runs/dev/failure.md"], escalation: { kind: "technical_conflict" } },
  { roleId: "architecture-specialist", status: "needs_input", evidenceRefs: ["runs/architecture/options.md"], escalation: { action: "approve_architecture_baseline" } },
  { roleId: "backlog-specialist", status: "succeeded", evidenceRefs: ["runs/backlog/scope.md"] },
] });
assert.equal(synthesis.coordinatorRoleId, "master");
assert.equal(synthesis.managementSummary.total, 3);
assert.equal(synthesis.authorityDecisions.length, 0);
assert.deepEqual(synthesis.escalations[0].routeTo, ["engineering-specialist"]);
assert.deepEqual(synthesis.escalations[1].routeTo, ["lucas"]);
assert.throws(() => assertMasterMayPerform(policy, "approve_architecture_baseline"), (error) => error instanceof MasterSynthesisError && error.code === "master_authority_denied");
assert.throws(() => synthesizeMasterCoordination({ registry, authorityPolicy: policy, reports: [{ roleId: "master", status: "succeeded", evidenceRefs: [] }] }), (error) => error instanceof MasterSynthesisError && error.code === "specialist_report_invalid");
assert.throws(() => synthesizeMasterCoordination({ registry, authorityPolicy: policy, reports: [{ roleId: "architecture-specialist", status: "succeeded", evidenceRefs: [], escalation: { kind: "unknown" } }] }), (error) => error instanceof MasterSynthesisError && error.code === "escalation_kind_invalid");
console.log("H2-09 Master synthesis and escalation tests passed.");
