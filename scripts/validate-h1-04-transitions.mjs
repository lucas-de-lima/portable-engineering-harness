import { readFileSync } from "node:fs";

const policy = JSON.parse(readFileSync("schemas/v1/state-machine-policy.json", "utf8"));
const canTransition = (table, from, to) => from === to || table[from]?.includes(to) === true;
const assertions = [
  [canTransition(policy.project_transitions, "baseline_recorded", "waiting_for_request"), "baseline can wait"],
  [canTransition(policy.project_transitions, "engineering_ready", "development_in_progress"), "engineering can start development"],
  [!canTransition(policy.project_transitions, "request_ready", "development_in_progress"), "cannot bypass architecture"],
  [!canTransition(policy.project_transitions, "homologated", "gmud_authorized"), "cannot bypass GMUD pending"],
  [canTransition(policy.run_transitions, "running", "needs_input"), "run can need input"],
  [!canTransition(policy.run_transitions, "completed", "running"), "completed run cannot restart"],
  [canTransition(policy.run_transitions, "paused", "paused"), "same state is idempotent"],
  [policy.forbidden.includes("production_deployment"), "production is forbidden"]
];
const failures = assertions.filter(([ok]) => !ok).map(([, message]) => message);
if (failures.length) throw new Error(failures.join("\n"));
console.log(`Validated ${assertions.length} state-transition invariants.`);
