import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { redactSecrets } from "../src/adapters/local/target-runner.mjs";
import { evaluateGitGate } from "../src/adapters/local/verify-git-gate.mjs";
import { evaluateDeliveryGate } from "../src/adapters/local/verify-delivery-gate.mjs";
import { checkWorkspaceTrust, trustWorkspace } from "../src/adapters/local/verify-workspace-trust.mjs";
import { applyUpdateFromSource, checkForUpdate, detectLocalUpstreamDrift } from "../src/adapters/local/harness-update.mjs";
import { uninstallHarness } from "../src/adapters/local/harness-uninstall.mjs";
import { syncIdeWrappers } from "../src/adapters/local/sync-ide-wrappers.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HARNESS_SRC = path.resolve(__dirname, "..");

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "harness-v1-test-"));
try {
  // 1. Pre-LLM Secret Redaction
  const raw =
    "JWT_SECRET=supersecretvalue123\nAuthorization: Bearer abcdef123456\n" +
    "token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF1234567890\n" +
    "db=postgres://admin:myP@ssw0rd@localhost:5432/app\n" +
    "gh=ghp_1234567890abcdefghij123456\n";
  const clean = redactSecrets(raw);
  assert.ok(!clean.includes("supersecretvalue123"), "SECRET value must be redacted");
  assert.ok(!clean.includes("abcdef123456"), "Bearer token must be redacted");
  assert.ok(!clean.includes("eyJhbGciOiJIUzI1NiJ9"), "JWT must be redacted");
  assert.ok(!clean.includes("myP@ssw0rd"), "DB password must be redacted");
  assert.ok(!clean.includes("ghp_1234567890"), "GitHub token must be redacted");

  // 2. Git Gate (delivery mode blocks main, allows feat/us-01, allows main only with approved GMUD)
  fs.mkdirSync(path.join(tmpRoot, ".harness"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpRoot, ".harness", "project-manifest.yaml"),
    'harness_version: "0.6.2"\nwork_mode: delivery\n',
    "utf8"
  );
  assert.equal(evaluateGitGate({ targetRoot: tmpRoot, branchOverride: "main" }).ok, false);
  assert.equal(evaluateGitGate({ targetRoot: tmpRoot, branchOverride: "feat/us-05-auth" }).ok, true);
  assert.equal(evaluateGitGate({ targetRoot: tmpRoot, branchOverride: "random-branch" }).ok, false);

  fs.mkdirSync(path.join(tmpRoot, ".harness", "gmuds"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpRoot, ".harness", "gmuds", "gmud-001.yaml"),
    "gmud_id: gmud-001\noperator_approved: true\nstatus: active_promotion\n",
    "utf8"
  );
  assert.equal(evaluateGitGate({ targetRoot: tmpRoot, branchOverride: "main" }).ok, true);
  fs.rmSync(path.join(tmpRoot, ".harness", "gmuds"), { recursive: true, force: true });

  // 3. Delivery Gate (requires valid branch + completed run + dev_agent + review_gate + security_gate)
  assert.equal(evaluateDeliveryGate({ targetRoot: tmpRoot, branchOverride: "feat/us-05-auth" }).ok, false);
  const runDir = path.join(tmpRoot, ".harness", "runs", "run-2026-12-24T00-00-00-000Z");
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, "run.json"), JSON.stringify({ status: "completed" }), "utf8");
  fs.mkdirSync(path.join(tmpRoot, ".harness", "log"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpRoot, ".harness", "log", "2026-12-24-us-05.md"),
    "dev_agent: development-specialist\nreview_gate: approved\nsecurity_gate: approved\n",
    "utf8"
  );
  assert.equal(evaluateDeliveryGate({ targetRoot: tmpRoot, branchOverride: "feat/us-05-auth" }).ok, true);

  // 4. Workspace Trust Gate
  const trustStore = path.join(tmpRoot, "trusted.json");
  assert.equal(checkWorkspaceTrust({ targetRoot: tmpRoot, storePath: trustStore }).trusted, false);
  trustWorkspace({ targetRoot: tmpRoot, storePath: trustStore });
  assert.equal(checkWorkspaceTrust({ targetRoot: tmpRoot, storePath: trustStore }).trusted, true);

  // 5. Self-Update (upstream/ + upstream-lock.json + 3-way drift backup + project preservation)
  fs.writeFileSync(path.join(tmpRoot, ".harness", "PROJECT_OVERRIDES.md"), "# Keep me\n", "utf8");
  const checkBefore = await checkForUpdate({ targetRoot: tmpRoot, fromSource: HARNESS_SRC });
  assert.equal(checkBefore.status, "update_available");
  const applied = applyUpdateFromSource({ targetRoot: tmpRoot, fromSource: HARNESS_SRC });
  assert.equal(applied.ok, true);
  const expectedVersion = fs.readFileSync(path.join(HARNESS_SRC, "VERSION"), "utf8").trim();
  assert.equal(applied.version, expectedVersion);
  assert.ok(fs.existsSync(path.join(tmpRoot, ".harness", "upstream", "CORE_PROTOCOL.md")));
  assert.ok(fs.existsSync(path.join(tmpRoot, ".harness", "upstream-lock.json")));
  assert.equal(fs.readFileSync(path.join(tmpRoot, ".harness", "PROJECT_OVERRIDES.md"), "utf8"), "# Keep me\n");

  // Simulate local edit inside upstream/ -> 3-way drift must trigger backup
  fs.appendFileSync(path.join(tmpRoot, ".harness", "upstream", "CORE_PROTOCOL.md"), "\n# local hack\n");
  const drift = detectLocalUpstreamDrift(tmpRoot);
  assert.equal(drift.modified.length, 1);
  const reapplied = applyUpdateFromSource({ targetRoot: tmpRoot, fromSource: HARNESS_SRC });
  assert.ok(reapplied.backupDir && fs.existsSync(reapplied.backupDir), "Backup dir must be created on local upstream drift");

  // 6. IDE Wrapper Generator
  const wrappers = syncIdeWrappers({ targetRoot: tmpRoot, ide: "all" });
  assert.ok(wrappers.count >= 12, "Expected >= 12 wrappers across claude + antigravity");

  // 7. Clean Uninstall (strips only HARNESS markers, preserves user content & PROJECT_OVERRIDES.md)
  fs.writeFileSync(
    path.join(tmpRoot, "AGENTS.md"),
    "# User Rules\n\n<!-- HARNESS:START -->\nLoad .harness/AGENTS.md\n<!-- HARNESS:END -->\n",
    "utf8"
  );
  const uninstalled = uninstallHarness({ targetRoot: tmpRoot });
  assert.equal(uninstalled.ok, true);
  assert.ok(!fs.existsSync(path.join(tmpRoot, ".harness", "upstream")));
  assert.ok(fs.existsSync(path.join(tmpRoot, ".harness", "PROJECT_OVERRIDES.md")));
  const agentsAfter = fs.readFileSync(path.join(tmpRoot, "AGENTS.md"), "utf8");
  assert.ok(agentsAfter.includes("# User Rules") && !agentsAfter.includes("HARNESS:START"));

  console.log("test-v1-hardening.mjs PASSED (all 7 suites verified)");
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
