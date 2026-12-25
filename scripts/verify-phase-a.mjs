import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const targetIdx = args.indexOf("--target");
const targetRoot = targetIdx !== -1 ? args[targetIdx + 1] : args[0];

if (!targetRoot) {
  console.error("Usage: node verify-phase-a.mjs --target <project-root>");
  process.exit(1);
}

const root = path.resolve(targetRoot);
const errors = [];

const hasUpstreamLayout = fs.existsSync(path.join(root, ".harness", "upstream", "CORE_PROTOCOL.md"));

const requiredFiles = hasUpstreamLayout
  ? [
      "AGENTS.md",
      ".gitignore",
      ".harness/AGENTS.md",
      ".harness/project-manifest.yaml",
      ".harness/MEMORY.md",
      ".harness/upstream-lock.json",
      ".harness/upstream/CORE_PROTOCOL.md",
      ".harness/upstream/blueprint/AI_FIRST_BOOTSTRAP.md",
      ".harness/upstream/roles/roles-catalog.json",
      ".harness/upstream/skills/skills-registry.v1.json",
      ".harness/upstream/scripts/verify-git-gate.mjs",
      ".harness/upstream/scripts/verify-delivery-gate.mjs",
      ".harness/upstream/scripts/harness-update.mjs",
    ]
  : [
      "AGENTS.md",
      ".gitignore",
      ".harness/AGENTS.md",
      ".harness/project-manifest.yaml",
      ".harness/MEMORY.md",
      ".harness/LOG.md",
      ".harness/blueprint/AI_FIRST_BOOTSTRAP.md",
      ".harness/blueprint/providers.snapshot.json",
      ".harness/roles/roles-catalog.json",
      ".harness/skills/skills-registry.v1.json",
    ];

for (const rel of requiredFiles) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    errors.push(`MISSING FILE: ${rel}`);
  }
}

const gitignorePath = path.join(root, ".gitignore");
if (fs.existsSync(gitignorePath)) {
  const gi = fs.readFileSync(gitignorePath, "utf8");
  for (const entry of [".harness/runs/", ".harness-local/"]) {
    if (!gi.includes(entry)) {
      errors.push(`MISSING .gitignore ENTRY: ${entry}`);
    }
  }
}

const requiredDirs = hasUpstreamLayout
  ? [".harness/upstream/schemas/v1", ".harness/upstream/scripts", ".harness/upstream/commands"]
  : [".harness/schemas/v1", ".harness/adapters/local"];

for (const dirRel of requiredDirs) {
  const full = path.join(root, dirRel);
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory() || fs.readdirSync(full).length === 0) {
    errors.push(`MISSING OR EMPTY DIR: ${dirRel}`);
  }
}

// Verify roles-catalog.json contains the 12 canonical roles (including security-specialist)
// and EVERY curated SKILL.md referenced exists physically
const rolesCatalogPath = hasUpstreamLayout
  ? path.join(root, ".harness/upstream/roles/roles-catalog.json")
  : path.join(root, ".harness/roles/roles-catalog.json");
if (fs.existsSync(rolesCatalogPath)) {
  const catalog = JSON.parse(fs.readFileSync(rolesCatalogPath, "utf8"));
  const roles = catalog.roles || [];
  if (roles.length < 12) {
    errors.push(`ROLES CATALOG COUNT: expected at least 12 roles, found ${roles.length}`);
  }
  const roleIds = new Set(roles.map((r) => r.roleId));
  for (const requiredRole of ["product-specialist", "security-specialist", "challenger-specialist", "review-specialist"]) {
    if (!roleIds.has(requiredRole)) {
      errors.push(`MISSING REQUIRED ROLE in roles-catalog.json: ${requiredRole}`);
    }
  }
  const checked = new Set();
  for (const role of roles) {
    for (const skill of role.curated_skills || []) {
      const rel = skill.path;
      if (checked.has(rel)) continue;
      checked.add(rel);
      const full = path.join(root, rel);
      if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
        errors.push(`MISSING SKILL.md (${role.roleId} -> ${skill.skill_id}): ${rel}`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`Phase A verification FAILED (${errors.length} issue(s)) for ${root}:`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(`Phase A verification PASSED for ${root}`);
