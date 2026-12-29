import { browser } from "../src/browser.js";
import { DEFAULTS, MODES, parseMapId } from "../src/core.js";

const HOST = { origins: ["https://www.geoguessr.com/*"] };
const $ = (id) => document.getElementById(id);

function ago(at) {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

function fillSlider() {
  const s = $("slider");
  s.style.setProperty("--p", `${((s.value - s.min) / (s.max - s.min)) * 100}%`);
}

async function load() {
  const { settings: stored, status, lastSave, totalAdded = 0 } = await browser.storage.local.get(["settings", "status", "lastSave", "totalAdded"]);
  const settings = { ...DEFAULTS, ...stored };
  $("enabled").checked = settings.enabled;
  $("state").textContent = settings.enabled ? "On" : "Off";
  document.body.classList.toggle("off", !settings.enabled);
  $("threshold").value = $("slider").value = settings.threshold;
  fillSlider();
  if ($("save").disabled) $("map").value = settings.mapId ? `https://www.geoguessr.com/map-maker/${settings.mapId}` : "";
  $("mapLink").hidden = !settings.mapId;
  if (settings.mapId) $("mapLink").href = `https://www.geoguessr.com/maps/${settings.mapId}`;
  for (const m in MODES) $(m).checked = settings.modes[m];
  $("modeHint").hidden = Object.values(settings.modes).some(Boolean);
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

$("map").addEventListener("input", () => {
  $("save").disabled = !$("map").value.trim() || parseMapId($("map").value) === settings.mapId;
  $("save").textContent = "Save";
});
$("map").addEventListener("keydown", (e) => { if (e.key === "Enter") $("save").click(); });
$("save").addEventListener("click", async () => {
  const mapId = parseMapId($("map").value);
  $("mapError").hidden = !!mapId;
  $("map").classList.toggle("invalid", !mapId);
  if (!mapId) return;
  $("save").disabled = true;
  $("save").textContent = "Saved";
  await update({ mapId });
});
$("enabled").addEventListener("change", (e) => update({ enabled: e.target.checked }));
$("threshold").addEventListener("change", (e) => {
  const n = Math.round(Number(e.target.value) / 100) * 100;
  update({ threshold: Math.min(5000, Math.max(100, n || DEFAULTS.threshold)) });
});
for (const m in MODES) $(m).addEventListener("change", (e) => update({ modes: { ...settings.modes, [m]: e.target.checked } }));
$("slider").addEventListener("input", (e) => { $("threshold").value = e.target.value; fillSlider(); });
$("slider").addEventListener("change", (e) => update({ threshold: Number(e.target.value) }));
$("grant").addEventListener("click", async () => {
  showAccess(await browser.permissions.request(HOST));
});
