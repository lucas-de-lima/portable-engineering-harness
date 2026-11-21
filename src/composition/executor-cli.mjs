#!/usr/bin/env node
import { createCodexDesktopWindowsCapabilityReport } from "../application/executor-capability-report.mjs";
import { buildCapabilityMatrix } from "../application/capability-matrix.mjs";
import { createRoleRegistry } from "../application/role-registry.mjs";

const [command] = process.argv.slice(2);
if (command !== "capability-report" && command !== "capability-matrix") {
  console.error("Usage: node src/composition/executor-cli.mjs capability-report|capability-matrix");
  process.exitCode = 1;
} else if (command === "capability-matrix") {
  console.log(JSON.stringify(buildCapabilityMatrix({ registry: createRoleRegistry() }), null, 2));
} else {
  console.log(JSON.stringify(createCodexDesktopWindowsCapabilityReport(), null, 2));
}
