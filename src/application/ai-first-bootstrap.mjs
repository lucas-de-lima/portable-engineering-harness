/**
 * AI-first bootstrap policy. This module deliberately performs no filesystem,
 * network, model, or project-writing operation. An executor-facing agent owns
 * the decisions between discovery passes and invokes bounded helpers only when
 * it has a question that needs evidence.
 */
export const BOOTSTRAP_PASSES = Object.freeze([
  { id: "pass-0-boundaries", purpose: "Confirm repository root, Git state, user changes, and permission before any project write.", helper: "none" },
  { id: "pass-1-orientation", purpose: "Use native tools first; optionally list only the project root and inspect selected instructions or manifests.", helper: "orient" },
  { id: "pass-2-targeted-discovery", purpose: "Inspect only manifests and representative paths justified by orientation evidence.", helper: "inspect" },
  { id: "pass-3-structural-intelligence", purpose: "Decide whether a scoped structural provider is useful; do not infer source relationships as facts.", helper: "none" },
  { id: "pass-4-profile-and-report", purpose: "Separate observed, inferred, confirmed, and unknown claims; propose project files before creating them.", helper: "none" },
]);

export function createBootstrapBrief({ harnessRef = "unknown", executorId = "unknown" } = {}) {
  return {
    protocolVersion: 1, harnessRef, executorId, mode: "harness_installation",
    agentOwns: [
      "choosing the next evidence to inspect",
      "interpreting helper output",
      "asking for approval before project writes",
      "recording provenance and uncertainty",
      "confirming .gitignore ignores runtime paths (.harness/runs/, .harness-local/) before completing onboarding",
      "keeping committed manifest references portable without machine-specific absolute host paths",
      "persisting owner-approved CONFIRMED baselines in canonical local .harness/ files rather than only in auxiliary memory",
      "creating a thin root-level AGENTS.md pointing to .harness/AGENTS.md so fresh sessions never bypass the Harness",
      "producing .harness/SECURITY-BASELINE.md via Shift-Left security-specialist (with 3-gate Supply Chain vetting and AC-SEC-* criteria) before locking backlog",
      "enforcing role contextMode (continuity vs. fresh_adversarial) and running the Delta Re-validation Gate whenever an operator answer diverges from presented options or introduces a new requirement before stamping CONFIRMED",
      "resolving the Project Identity & Git Bootstrap Gate (official name/slug, git init + initial baseline commit, 3-option GitHub remote decision, and Presentable Repository Baseline: root README.md, description, topics, optional v0.0.1-baseline tag) before setting onboarding_status: completed / work_mode: delivery",
      "including a mandatory Daily Delivery Protocol (Story Delivery Hard-Gate: never code inline in the Orchestrator — always delegate to development-specialist, run parallel review-specialist + security-specialist Shift-Right automatically without asking to skip, and log dev_agent/review_gate/security_gate proof before declaring any US-* complete) in .harness/AGENTS.md before completing onboarding",
    ],
    helperConstraints: ["Helpers are optional and subordinate to the agent.", "Helpers never recurse through a repository.", "Helpers never use network access, install packages, run application code, or write the target project.", "Helpers report uncertainty rather than architecture conclusions."],
    passes: BOOTSTRAP_PASSES,
  };
}
