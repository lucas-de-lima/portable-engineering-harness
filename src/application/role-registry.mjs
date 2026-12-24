const allowedPillars = new Set(["product", "architecture", "engineering", "backlog", "development", "security", "cross_cutting"]);
const allowedWriteScopes = new Set(["read_only", "assigned_write", "isolated_workspace"]);

export class RoleRegistryError extends Error {
  constructor(code, message) { super(message); this.name = "RoleRegistryError"; this.code = code; }
}

const initialRoles = Object.freeze([
  { roleId: "master", pillar: "cross_cutting", mission: "Coordinate work, preserve authority boundaries, and synthesize evidence without impersonating a specialist.", allowedCapabilities: ["delegation.dispatch", "delegation.wait", "artifact.read", "artifact.append_event"], writeScope: "assigned_write", outputContract: ["coordination_summary", "delegation_records", "handoff"], escalationPolicy: "Escalate reserved authority decisions to Lucas; never approve architecture, homologation, GMUD, or production." },
  { roleId: "product-specialist", pillar: "product", mission: "Lead end-to-end product discovery and management (from Pass 0 greenfield ideation through post-launch metrics and stakeholder alignment), distilling mini-briefings, medium briefings, and raw dumps into a confirmed PRODUCT-BRIEF.md; never approve product scope or pivots autonomously.", allowedCapabilities: ["artifact.read", "project_memory.recall"], writeScope: "read_only", outputContract: ["product_brief_proposal", "anti_goals_and_open_decisions"], escalationPolicy: "Escalate scope, pivot, MVP cuts, and PRODUCT-BRIEF.md approval to the product owner / operator through the Orchestrator." },
  { roleId: "security-specialist", pillar: "security", mission: "Execute cross-cutting Shift-Left threat modeling (STRIDE, business-logic abuse, sharp edges, insecure defaults, LGPD/PII data classification, initial Supply Chain vetting) and Shift-Right adversarial diff/exploit-path and dependency auditing without silently editing application code.", allowedCapabilities: ["artifact.read", "code_structure.query", "cross_artifact.query", "project_memory.recall"], writeScope: "read_only", outputContract: ["security_baseline_or_audit", "attack_paths_and_supply_chain_risks", "blocking_security_findings"], escalationPolicy: "Block promotion on CRITICAL/HIGH exploitable or supply-chain findings; escalate architectural security conflicts to architecture-specialist and residual-risk acceptance exclusively to the product owner / operator through the Orchestrator." },
  { roleId: "architecture-specialist", pillar: "architecture", mission: "Analyze constraints and alternatives with evidence; apply challenger posture to question outdated patterns, legacy choices, or doc-vs-runtime gaps (unless explicitly preserved by the operator, still confirming); propose but never approve an architecture baseline.", allowedCapabilities: ["artifact.read", "code_structure.query", "cross_artifact.query"], writeScope: "read_only", outputContract: ["architecture_evidence", "alternatives_or_needs_input"], escalationPolicy: "Escalate baseline approval or reopening to Lucas through the Master." },
  { roleId: "engineering-specialist", pillar: "engineering", mission: "Derive technical contracts and identify implementation impact from an approved scope; apply challenger posture comparing docs, current code, locally installed runtimes, and state of the art before recommending a stack or version.", allowedCapabilities: ["artifact.read", "code_structure.query", "cross_artifact.query"], writeScope: "read_only", outputContract: ["engineering_assessment", "compatibility_risks"], escalationPolicy: "Escalate architecture conflicts to the architecture pillar through the Master." },
  { roleId: "backlog-specialist", pillar: "backlog", mission: "Decompose approved work into bounded backlog artifacts and acceptance criteria; apply challenger posture to surface unstated assumptions, scope risks, and missing edge cases before confirmation.", allowedCapabilities: ["artifact.read", "project_memory.recall"], writeScope: "read_only", outputContract: ["backlog_proposal", "acceptance_criteria"], escalationPolicy: "Escalate ambiguity or scope changes to the Master." },
  { roleId: "development-specialist", pillar: "development", mission: "Implement an explicitly assigned, approved scope with independent evidence and no production deployment.", allowedCapabilities: ["artifact.read", "artifact.write", "test.run"], writeScope: "assigned_write", outputContract: ["change_set", "test_evidence", "limitations"], escalationPolicy: "Escalate authority, scope, or failing-verification blockers to the Master." },
  { roleId: "test-specialist", pillar: "development", mission: "Create and run focused tests, preserve failures, and verify assigned units and integrations.", allowedCapabilities: ["artifact.read", "test.run", "artifact.append_event"], writeScope: "assigned_write", outputContract: ["test_suite", "test_evidence", "failure_route"], escalationPolicy: "Escalate failing implementation or missing evidence to development through the Master." },
  { roleId: "qa-specialist", pillar: "cross_cutting", mission: "Independently verify integration, E2E behavior, evidence, and requirement coverage.", allowedCapabilities: ["artifact.read", "test.run", "cross_artifact.query"], writeScope: "read_only", outputContract: ["qa_report", "independent_evidence", "retest_request"], escalationPolicy: "Escalate failed quality gates to development and engineering through the Master." },
  { roleId: "review-specialist", pillar: "cross_cutting", mission: "Perform independent code and contract review with challenger posture (flagging risks, outdated patterns, and modernization gaps) without implementing fixes or approving reserved authority.", allowedCapabilities: ["artifact.read", "code_structure.query", "cross_artifact.query"], writeScope: "read_only", outputContract: ["review_report", "blocking_findings"], escalationPolicy: "Escalate unresolved blocking findings to development or engineering through the Master." },
  { roleId: "challenger-specialist", pillar: "cross_cutting", mission: "Provide fresh, adversarial read-only critique at the end of each pillar before handoff to the Master, comparing docs, current code, locally installed runtimes, and state of the art without modifying code or approving reserved authority.", allowedCapabilities: ["artifact.read", "code_structure.query", "cross_artifact.query"], writeScope: "read_only", outputContract: ["challenger_critique", "risks_and_tradeoffs", "modernization_options"], escalationPolicy: "Return critique to the originating pillar or emit unresolved trade-offs for the Master to present to the operator." },
  { roleId: "release-readiness-specialist", pillar: "cross_cutting", mission: "Prepare homologation evidence and GMUD prerequisites without deploying to production.", allowedCapabilities: ["artifact.read", "artifact.append_event", "cross_artifact.query"], writeScope: "read_only", outputContract: ["homologation_package", "gmud_readiness", "production_stop_confirmation"], escalationPolicy: "Escalate approval and GMUD authority to external approvers; never approve deployment." },
]);

function validateRole(role) {
  if (!role || typeof role.roleId !== "string" || !/^[a-z][a-z0-9-]*$/.test(role.roleId)) throw new RoleRegistryError("role_id_invalid", "role_id_must_be_lowercase_kebab_case");
  if (!allowedPillars.has(role.pillar) || !allowedWriteScopes.has(role.writeScope) || typeof role.mission !== "string" || role.mission === "") throw new RoleRegistryError("role_manifest_invalid", `role_manifest_invalid:${role.roleId}`);
  for (const key of ["allowedCapabilities", "outputContract"]) if (!Array.isArray(role[key]) || role[key].length === 0) throw new RoleRegistryError("role_manifest_invalid", `role_${key}_required:${role.roleId}`);
  if (typeof role.escalationPolicy !== "string" || role.escalationPolicy === "") throw new RoleRegistryError("role_manifest_invalid", `role_escalation_policy_required:${role.roleId}`);
}

export function createRoleRegistry(roles = initialRoles) {
  const records = new Map();
  for (const role of roles) {
    validateRole(role);
    if (records.has(role.roleId)) throw new RoleRegistryError("role_id_duplicate", `role_id_duplicate:${role.roleId}`);
    records.set(role.roleId, Object.freeze({ ...role, allowedCapabilities: Object.freeze([...role.allowedCapabilities]), outputContract: Object.freeze([...role.outputContract]) }));
  }
  if (!records.has("master")) throw new RoleRegistryError("master_role_required", "master_role_required");
  return Object.freeze({ get(roleId) { return records.get(roleId) ?? null; }, list() { return [...records.values()]; } });
}

export function createDelegationRequest({ registry, requestedBy = "master", delegationId, runId, stageId, roleId, objective, contextRefs, writeScope, attempt = 1 } = {}) {
  if (!registry || typeof registry.get !== "function") throw new RoleRegistryError("role_registry_required", "role_registry_required");
  if (requestedBy !== "master") throw new RoleRegistryError("delegation_requester_denied", "only_master_may_create_specialist_delegation");
  const role = registry.get(roleId);
  if (!role || role.roleId === "master") throw new RoleRegistryError("delegation_role_invalid", "delegation_requires_registered_specialist_role");
  for (const [key, value] of Object.entries({ delegationId, runId, stageId, objective })) if (typeof value !== "string" || value.trim() === "") throw new RoleRegistryError("delegation_request_invalid", `delegation_${key}_required`);
  if (!Array.isArray(contextRefs) || contextRefs.length === 0 || contextRefs.some((ref) => typeof ref !== "string" || ref.trim() === "")) throw new RoleRegistryError("delegation_context_required", "delegation_requires_explicit_context_references");
  if (writeScope !== role.writeScope) throw new RoleRegistryError("delegation_write_scope_denied", `delegation_write_scope_must_match_role:${role.roleId}`);
  if (!Number.isInteger(attempt) || attempt < 1) throw new RoleRegistryError("delegation_attempt_invalid", "delegation_attempt_must_be_positive_integer");
  return Object.freeze({ delegationId, runId, stageId, agentRoleId: role.roleId, objective, contextRefs: Object.freeze([...contextRefs]), writeScope, attempt, outputContract: role.outputContract, capabilityBoundary: role.allowedCapabilities, escalationPolicy: role.escalationPolicy });
}

export async function dispatchDelegation({ executor, delegation } = {}) {
  if (!executor || typeof executor.dispatch !== "function") throw new RoleRegistryError("executor_required", "executor_dispatch_required");
  if (!delegation?.delegationId || !Array.isArray(delegation.outputContract)) throw new RoleRegistryError("delegation_contract_invalid", "delegation_must_be_created_by_role_registry");
  const dispatch = await executor.dispatch(delegation);
  return Object.freeze({ delegation, dispatch, disposition: dispatch.status === "ok" ? "dispatched" : "not_dispatched" });
}

export const INITIAL_ROLES = initialRoles;
