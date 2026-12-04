// Bundles docs/guide/*.md into src/lib/guide/pages.json for the in-app guide.
// Run by `npm run build` (prebuild). With --check it only verifies the committed output is current.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "docs/guide");
const out = join(root, "src/lib/guide/pages.json");

function parse(file) {
  const raw = readFileSync(join(dir, file), "utf8");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!match) throw new Error(`${file}: missing frontmatter`);
  const meta = Object.fromEntries(match[1].split("\n").map((line) => {
    const index = line.indexOf(":");
    return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
  }));
  if (!meta.title || !meta.keywords) throw new Error(`${file}: title and keywords are required`);
  const actions = (meta.actions ?? "").split(";").map((item) => item.trim()).filter(Boolean).map((item) => {
    const [label, href] = item.split("|").map((part) => part.trim());
    if (!label || !href?.startsWith("/")) throw new Error(`${file}: bad action "${item}"`);
    return { label, href };
  });
  return { id: file.replace(/\.md$/, ""), title: meta.title, keywords: meta.keywords.split(",").map((word) => word.trim()).filter(Boolean), actions, body: match[2].trim() };
}

const pages = readdirSync(dir).filter((file) => file.endsWith(".md")).sort().map(parse);
const text = `${JSON.stringify(pages, null, 2)}\n`;

if (process.argv.includes("--check")) {
  if (!existsSync(out) || readFileSync(out, "utf8") !== text) {
    console.error("Guide pages are out of date, run npm run sync:guide");
    process.exit(1);
  }
  console.log("guide pages are current");
} else {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, text);
  console.log(`bundled ${pages.length} guide pages`);
}
