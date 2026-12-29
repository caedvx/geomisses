// Puts a signed .xpi on the site, with the feed installed copies update from.
//   node tools/release.mjs <signed.xpi>
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname, site = join(root, "site"), xpi = process.argv[2];
if (!xpi) throw new Error("Give the signed .xpi.");
const { version, browser_specific_settings: { gecko } } = JSON.parse(readFileSync(join(root, "manifest.json")));
const signed = JSON.parse(execFileSync("bsdtar", ["-xOf", xpi, "manifest.json"])).version;
if (signed !== version) throw new Error(`The .xpi is ${signed}, the manifest says ${version}.`);

const file = `geomisses-${version}.xpi`, bytes = readFileSync(xpi);
for (const f of readdirSync(site)) if (/^geomisses-.*\.xpi$/.test(f) && f !== file) rmSync(join(site, f));
copyFileSync(xpi, join(site, file));
const update = {
  version,
  update_link: `https://geomisses.caedvx.com/${file}`,
  update_hash: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
};
writeFileSync(join(site, "updates.json"), `${JSON.stringify({ addons: { [gecko.id]: { updates: [update] } } }, null, 2)}\n`);

const page = join(site, "index.html");
writeFileSync(page, readFileSync(page, "utf8")
  .replace(/geomisses-[\d.]+\.xpi/g, file)
  .replace(/Version [\d.]+, signed/g, `Version ${version}, signed`));
console.log(`GeoMisses ${version} is in site/.`);
