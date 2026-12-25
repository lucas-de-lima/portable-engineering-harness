#!/usr/bin/env node
/**
 * Thin IDE Slash-Command Wrapper Generator (Doc 27 §7.2).
 * Reads agnostic Markdown recipes from .harness/upstream/commands/*.md and generates
 * thin 3-line pointers for requested IDE folders (.claude/commands, .agents/workflows, etc.).
 *
 * Usage:
 *   node sync-ide-wrappers.mjs --target <project-root> [--ide claude|antigravity|all]
 */

import fs from "node:fs";
import path from "node:path";

const IDE_DIRS = {
  claude: ".claude/commands",
  antigravity: ".agents/workflows",
};

export function syncIdeWrappers({ targetRoot, ide = "all" } = {}) {
  const root = path.resolve(targetRoot);
  const commandsDir = path.join(root, ".harness", "upstream", "commands");
  if (!fs.existsSync(commandsDir)) {
    throw new Error(`Missing agnostic commands directory: ${commandsDir}`);
  }
  const recipes = fs.readdirSync(commandsDir).filter((f) => f.endsWith(".md")).sort();
  const targets = ide === "all" ? Object.values(IDE_DIRS) : [IDE_DIRS[ide]].filter(Boolean);
  const generated = [];

  for (const relDir of targets) {
    const outDir = path.join(root, relDir);
    fs.mkdirSync(outDir, { recursive: true });
    for (const file of recipes) {
      const cmdName = file.replace(/\.md$/, "");
      const wrapperPath = path.join(outDir, `harness-${cmdName}.md`);
      const content =
        `---\ndescription: Portable Engineering Harness — ${cmdName}\n---\n\n` +
        `Follow the canonical recipe in \`.harness/upstream/commands/${file}\`.\n`;
      fs.writeFileSync(wrapperPath, content, "utf8");
      generated.push(path.relative(root, wrapperPath).replace(/\\/g, "/"));
    }
  }

  return { ok: true, count: generated.length, generated };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}` || process.argv[1]?.endsWith("sync-ide-wrappers.mjs")) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const iIdx = args.indexOf("--ide");
  const targetRoot = tIdx !== -1 ? args[tIdx + 1] : process.cwd();
  const ide = iIdx !== -1 ? args[iIdx + 1] : "all";
  const res = syncIdeWrappers({ targetRoot, ide });
  console.log(JSON.stringify(res, null, 2));
}
