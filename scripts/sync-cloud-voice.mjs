// Builds the downloadable setup files from their sources and writes their SHA-256 checksums.
// Run by `npm run build` (prebuild). With --check it only verifies that committed outputs are current.
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sha = (text) => createHash("sha256").update(text).digest("hex");
const read = (path) => readFileSync(join(root, path), "utf8");

const worker = read("cloud-voice/worker/index.js");
const workerHash = sha(worker);
const script = `${read("cloud-voice/setup/lib.sh")}\n${read("cloud-voice/setup/stages.sh").replace("__WORKER_SHA256__", workerHash)}`;
const checksums = `${JSON.stringify({ script: sha(script), worker: workerHash }, null, 2)}\n`;

const outputs = {
  "public/setup/cloud-voice-worker.js": worker,
  "public/setup/cloud-voice-macos.sh": script,
  "src/lib/cloud-voice-checksums.json": checksums,
};

if (process.argv.includes("--check")) {
  const stale = Object.entries(outputs).filter(([path, text]) => !existsSync(join(root, path)) || read(path) !== text).map(([path]) => path);
  if (stale.length) {
    console.error(`Out of date, run npm run sync:cloud-voice: ${stale.join(", ")}`);
    process.exit(1);
  }
  console.log("cloud voice setup files are current");
} else {
  mkdirSync(join(root, "public/setup"), { recursive: true });
  for (const [path, text] of Object.entries(outputs)) writeFileSync(join(root, path), text);
  chmodSync(join(root, "public/setup/cloud-voice-macos.sh"), 0o755);
  console.log(`worker ${workerHash}\nscript ${sha(script)}`);
}
