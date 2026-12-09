import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { FEATURES, getFeatureManifest, HOST_API_VERSION } from "./registry.ts";

test("cloud-voice manifest names its ports, namespace and loader", () => {
  const manifest = getFeatureManifest("cloud-voice");
  assert.ok(manifest);
  assert.equal(manifest.version, "1.0.0");
  assert.equal(manifest.apiVersion, HOST_API_VERSION);
  assert.equal(manifest.storageNamespace, "kwankii.cloudvoice.v1");
  assert.equal(typeof manifest.loader, "function");
  assert.equal(typeof manifest.enabledWhen, "function");
  assert.ok(manifest.name.vi && manifest.name.en);
  for (const port of [
    "speech.registerEngine",
    "config.get",
    "clipStore.find",
    "clipStore.put",
    "clipStore.hasStorage",
    "clipStore.storedSpeakers",
    "syncedClip.fetchClip",
    "notify",
  ]) {
    assert.ok(manifest.ports.includes(port), port);
  }
  assert.equal(getFeatureManifest("missing"), null);
});

test("cloud-voice stays unloaded with no config and no stored clips", async () => {
  const manifest = getFeatureManifest("cloud-voice");
  assert.equal(await manifest.enabledWhen(), false);
});

test("every manifest carries the fields the host needs", () => {
  for (const manifest of FEATURES) {
    assert.ok(manifest.id && manifest.version && manifest.apiVersion && manifest.storageNamespace);
    assert.equal(typeof manifest.loader, "function");
    assert.equal(typeof manifest.enabledWhen, "function");
    assert.ok(manifest.name.vi && manifest.name.en);
  }
});

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

test("core reaches the package only through the registry loader (PO-C3)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const srcRoot = join(here, "..", "..");
  const registryPath = join(here, "registry.ts");
  for (const file of walk(srcRoot)) {
    if (!/\.(ts|tsx)$/.test(file) || file === registryPath) continue;
    const rel = relative(srcRoot, file);
    if (rel.startsWith(join("features", "cloud-voice")) || rel.startsWith(join("features", "pomodoro"))) continue;
    const content = readFileSync(file, "utf8");
    assert.ok(!content.includes("features/cloud-voice"), `${rel} must not import the cloud-voice package directly`);
    assert.ok(!content.includes('features/pomodoro"') || content.includes("features/pomodoro/"), `${rel} must not import the pomodoro package directly`);
  }
});

test("the package imports only its ports and the speech contract (PO-C3)", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const packageDir = join(here, "..", "..", "features", "cloud-voice");
  const allowed = new Set(["../../lib/features/ports", "../../lib/speech/engine", "./engine"]);
  for (const file of walk(packageDir)) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const content = readFileSync(file, "utf8");
    assert.ok(!content.includes("localStorage"), `${file} must not read localStorage directly`);
    for (const match of content.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const specifier = match[1];
      if (specifier.startsWith(".")) assert.ok(allowed.has(specifier), `${file} imports ${specifier}`);
    }
  }
});
