// Builds the Chromium package, ready to load unpacked or upload to a store.
//   node tools/build-chromium.mjs <out folder>
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname, out = process.argv[2];
if (!out) throw new Error("Give an output folder.");
const { browser_specific_settings, background, permissions, ...manifest } = JSON.parse(readFileSync(join(root, "manifest.json")));
const icons = Object.fromEntries([16, 32, 48, 128].map((s) => [s, `icons/${s}.png`]));

mkdirSync(out, { recursive: true });
for (const dir of ["src", "popup", "icons"]) cpSync(join(root, dir), join(out, dir), { recursive: true });
writeFileSync(join(out, "manifest.json"), `${JSON.stringify({
  ...manifest,
  minimum_chrome_version: "111",
  icons,
  permissions: permissions.filter((p) => !p.startsWith("webRequest")),
  background: { service_worker: background.scripts[0], type: "module" },
  content_scripts: [
    { ...manifest.content_scripts[0], js: ["src/tap.js"], world: "MAIN" },
    ...manifest.content_scripts,
  ],
  action: { ...manifest.action, default_icon: icons },
}, null, 2)}\n`);
