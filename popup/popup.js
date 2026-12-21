import { parseMapId } from "../src/core.js";

const HOST = { origins: ["https://www.geoguessr.com/*"] };
const DEFAULTS = { enabled: true, threshold: 3500, mapId: null };
const $ = (id) => document.getElementById(id);

function ago(at) {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

async function load() {
  const { settings: stored, status, lastSave, totalAdded = 0 } = await browser.storage.local.get(["settings", "status", "lastSave", "totalAdded"]);
  const settings = { ...DEFAULTS, ...stored };
  $("enabled").checked = settings.enabled;
  $("threshold").value = settings.threshold;
  $("map").value = settings.mapId ? `https://www.geoguessr.com/map-maker/${settings.mapId}` : "";
  $("mapLink").hidden = !settings.mapId;
  if (settings.mapId) $("mapLink").href = `https://www.geoguessr.com/maps/${settings.mapId}`;
  $("total").textContent = totalAdded;
  if (lastSave && lastSave.at !== status?.at) $("lastSave").textContent = `Last save: ${lastSave.message}, ${ago(lastSave.at)}`;
  if (status) $("status").textContent = `${status.message}, ${ago(status.at)}`;
  return settings;
}

let settings = await load();
function showAccess(granted) {
  $("access").hidden = granted;
  document.body.classList.toggle("no-access", !granted);
}
showAccess(await browser.permissions.contains(HOST));

async function update(patch) {
  settings = { ...settings, ...patch };
  await browser.storage.local.set({ settings });
  settings = await load();
}

$("save").addEventListener("click", () => {
  const mapId = parseMapId($("map").value);
  $("mapError").hidden = !!mapId;
  $("map").classList.toggle("invalid", !mapId);
  if (mapId) update({ mapId });
});
$("enabled").addEventListener("change", (e) => update({ enabled: e.target.checked }));
$("threshold").addEventListener("change", (e) => {
  const n = Math.round(Number(e.target.value) / 100) * 100;
  update({ threshold: Math.min(5000, Math.max(100, n || DEFAULTS.threshold)) });
});
$("grant").addEventListener("click", async () => {
  showAccess(await browser.permissions.request(HOST));
});
