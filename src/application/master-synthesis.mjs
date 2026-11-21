const terminalStatuses = new Set(["succeeded", "needs_input", "failed", "timed_out", "cancelled", "rejected"]);

export class MasterSynthesisError extends Error {
  constructor(code, message) { super(message); this.name = "MasterSynthesisError"; this.code = code; }
}

function authorityFor(policy, action) {
  const rule = policy?.rules?.find((candidate) => candidate.action === action);
  if (!rule) throw new MasterSynthesisError("authority_action_unknown", `authority_action_unknown:${action}`);
  return rule;
}

function validateReport(registry, report) {
  if (!report || typeof report.roleId !== "string" || report.roleId === "master" || !registry.get(report.roleId)) {
    throw new MasterSynthesisError("specialist_report_invalid", "report_requires_a_registered_non_master_specialist");
  }
  if (!terminalStatuses.has(report.status) || !Array.isArray(report.evidenceRefs) || report.evidenceRefs.some((ref) => typeof ref !== "string" || !ref)) {
    throw new MasterSynthesisError("specialist_report_invalid", `specialist_report_contract_invalid:${report.roleId}`);
  }
  return Object.freeze({ roleId: report.roleId, status: report.status, evidenceRefs: Object.freeze([...report.evidenceRefs]), escalation: report.escalation ?? null });
}

function resolveEscalation(report, policy) {
  const escalation = report.escalation;
  if (!escalation) return null;
  if (escalation.action) {
    const rule = authorityFor(policy, escalation.action);
    const recipients = rule.allowed.filter((actor) => actor !== "master");
    return Object.freeze({ kind: "reserved_authority", action: escalation.action, routeTo: Object.freeze(recipients), evidenceRefs: report.evidenceRefs, requiresEvidence: rule.requires_evidence === true });
  }
  if (escalation.kind === "technical_conflict") {
    const routeTo = report.roleId === "development-specialist" ? "engineering-specialist" : report.roleId === "engineering-specialist" ? "architecture-specialist" : "lucas";
    return Object.freeze({ kind: "technical_conflict", routeTo: Object.freeze([routeTo]), evidenceRefs: report.evidenceRefs, requiresEvidence: true });
  }
  if (escalation.kind === "scope_ambiguity") return Object.freeze({ kind: "scope_ambiguity", routeTo: Object.freeze(["backlog-specialist"]), evidenceRefs: report.evidenceRefs, requiresEvidence: true });
  throw new MasterSynthesisError("escalation_kind_invalid", `escalation_kind_invalid:${escalation.kind}`);
}

/**
 * The Master combines execution state and evidence routes. It returns the
 * specialist reports intact and routes authority/technical questions; it never
 * substitutes a specialist opinion or approves an action reserved by policy.
 */
export function synthesizeMasterCoordination({ registry, authorityPolicy, reports = [] } = {}) {
  if (!registry || typeof registry.get !== "function") throw new MasterSynthesisError("role_registry_required", "role_registry_required");
  if (!authorityPolicy?.rules) throw new MasterSynthesisError("authority_policy_required", "authority_policy_required");
  const normalized = reports.map((report) => validateReport(registry, report));
  const escalations = normalized.map((report) => resolveEscalation(report, authorityPolicy)).filter(Boolean);
  const evidenceRefs = [...new Set(normalized.flatMap((report) => report.evidenceRefs))];
  return Object.freeze({
    coordinatorRoleId: "master",
    specialistReports: Object.freeze(normalized),
    managementSummary: Object.freeze({ total: normalized.length, succeeded: normalized.filter((item) => item.status === "succeeded").length, needsInput: normalized.filter((item) => item.status === "needs_input").length, nonSuccess: normalized.filter((item) => item.status !== "succeeded").length, evidenceRefs: Object.freeze(evidenceRefs) }),
    escalations: Object.freeze(escalations),
    authorityDecisions: Object.freeze([]),
  });
}

export function assertMasterMayPerform(authorityPolicy, action) {
  const rule = authorityFor(authorityPolicy, action);
  if (!rule.allowed.includes("master")) throw new MasterSynthesisError("master_authority_denied", `master_authority_denied:${action}`);
  return rule;
}
