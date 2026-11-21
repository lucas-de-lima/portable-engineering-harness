import { readFileSync } from "node:fs";
const read = (name) => JSON.parse(readFileSync(`schemas/v1/${name}`, "utf8"));
const authority = read("authority-policy.json");
const logging = read("logging-policy.json");
const compatibility = read("compatibility-policy.json");
const deploy = authority.rules.find((rule) => rule.action === "deploy_production");
const architecture = authority.rules.find((rule) => rule.action === "approve_architecture_baseline");
const checks = [
  [deploy?.allowed.length === 0, "production must be prohibited"],
  [architecture?.allowed.join() === "lucas", "architecture requires Lucas"],
  [logging.event_format === "jsonl_append_only", "events append only"],
  [logging.prohibited_payload_classes.includes("secret"), "secrets prohibited from events"],
  [compatibility.schema_compatibility.unknown_major === "reject_with_unsupported_schema_version", "unknown schema rejected"]
];
const failures = checks.filter(([ok]) => !ok).map(([, message]) => message);
if (failures.length) throw new Error(failures.join("\n"));
console.log(`Validated ${checks.length} authority, event and compatibility invariants.`);
