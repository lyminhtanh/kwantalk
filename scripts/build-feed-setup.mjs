// Builds the feed setup wizard and the Worker copy it downloads from the app, then writes their checksums.
// Run by `npm run build` (prebuild). With --check it only verifies that the committed outputs are current.
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sha = (text) => createHash("sha256").update(text).digest("hex");
const read = (path) => readFileSync(join(root, path), "utf8");

const worker = read("feed/worker/index.js");
const workerHash = sha(worker);
const script = `${read("cloud-voice/setup/lib.sh")}\n${read("feed/setup/stages.sh").replace("__WORKER_SHA256__", workerHash)}`;

const outputs = {
  "public/setup/feed-worker.js": worker,
  "public/setup/feed-setup.sh": script,
};

if (process.argv.includes("--check")) {
  const stale = Object.entries(outputs).filter(([path, text]) => !existsSync(join(root, path)) || read(path) !== text).map(([path]) => path);
  if (stale.length) {
    console.error(`Out of date, run npm run sync:feed: ${stale.join(", ")}`);
    process.exit(1);
  }
  console.log("feed setup files are current");
} else {
  mkdirSync(join(root, "public/setup"), { recursive: true });
  for (const [path, text] of Object.entries(outputs)) writeFileSync(join(root, path), text);
  chmodSync(join(root, "public/setup/feed-setup.sh"), 0o755);
  console.log(`feed worker ${workerHash}\nfeed script ${sha(script)}`);
}
