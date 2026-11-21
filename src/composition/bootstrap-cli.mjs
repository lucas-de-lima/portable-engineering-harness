#!/usr/bin/env node
import { createBootstrapBrief } from "../application/ai-first-bootstrap.mjs";
import { inspectExplicitPaths, orientRepository } from "../adapters/local/bounded-discovery.mjs";
import { resolve } from "node:path";
import { resolveWorkspace } from "../application/workspace-resolution.mjs";
import { collectWorkspaceEvidence } from "../adapters/local/workspace-evidence.mjs";

function usage() { return "Usage: node src/composition/bootstrap-cli.mjs <brief|orient|inspect|resolve> [--root <path>] [--path <relative-path>] [--requested-mode <mode>]"; }
function args(values) {
  const parsed = { paths: [] };
  for (let index = 0; index < values.length; index += 1) {
    const token = values[index];
    if (token === "--root") parsed.root = values[++index];
    else if (token === "--path") parsed.paths.push(values[++index]);
    else if (token === "--requested-mode") parsed.requestedMode = values[++index];
    else throw new Error(`bootstrap_argument_invalid:${token}`);
  }
  return parsed;
}
async function main() {
  const [command, ...rest] = process.argv.slice(2); const options = args(rest);
  if (command === "brief") return createBootstrapBrief({ harnessRef: resolve(import.meta.dirname, "../.."), executorId: "cli" });
  if (!options.root) throw new Error("bootstrap_root_required");
  if (command === "orient") return orientRepository(options.root);
  if (command === "inspect") return inspectExplicitPaths(options.root, options.paths);
  if (command === "resolve") return resolveWorkspace({ ...(await collectWorkspaceEvidence(options.root)), requestedMode: options.requestedMode ?? null });
  throw new Error(usage());
}
main().then((result) => console.log(JSON.stringify(result, null, 2))).catch((error) => { console.error(error.message); process.exitCode = 1; });
