#!/usr/bin/env node
// Owner's moderation script for the Kwankii Directory (ADR 0014).
// Usage: node directory/admin.mjs list-reports | hide <key> | restore <key> | ban <host> | unban <host>
// Needs DIRECTORY_URL (e.g. https://kwankii-directory.<you>.workers.dev) and DIRECTORY_ADMIN_KEY in the environment.

const [command, arg] = process.argv.slice(2);
const base = process.env.DIRECTORY_URL?.replace(/\/+$/, "");
const key = process.env.DIRECTORY_ADMIN_KEY;

const usage = "Usage: node directory/admin.mjs list-reports | hide <key> | restore <key> | ban <host> | unban <host>";
const posts = { hide: ["/admin/hide", "key"], restore: ["/admin/restore", "key"], ban: ["/admin/ban", "host"], unban: ["/admin/unban", "host"] };

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!base || !key) fail("Set DIRECTORY_URL and DIRECTORY_ADMIN_KEY first.");
if (command !== "list-reports" && !(posts[command] && arg)) fail(usage);

const [path, field] = posts[command] ?? ["/admin/reports"];
let response;
try {
  response = await fetch(base + path, {
    method: command === "list-reports" ? "GET" : "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: command === "list-reports" ? undefined : JSON.stringify({ [field]: arg }),
  });
} catch (error) {
  fail(`Could not reach the Directory: ${error.message}`);
}
const body = await response.json().catch(() => ({}));
if (!response.ok) fail(`Directory answered ${response.status}: ${body.error ?? "unknown error"}`);

if (command !== "list-reports") {
  console.log(`${command} ${arg}: ok`);
} else if (!body.reports?.length) {
  console.log("No reports.");
} else {
  for (const item of body.reports) {
    const counts = Object.entries(item.counts).map(([reason, n]) => `${reason} x${n}`).join(", ");
    console.log(`${item.hidden ? "[hidden: " + item.hidden_reason + "]" : "[visible]"} ${item.key}  "${item.title}"\n  reports: ${counts}`);
    for (const note of item.notes) console.log(`  - ${note.reason}: ${note.note}`);
  }
}
