import { makeFetchJson, getLikedMapIds } from "./api.js";
import { handleGuess } from "./handleGuess.js";

const LIKED_TTL = 3600000;
const DEBOUNCE = 1500;
const DEFAULTS = { enabled: true, threshold: 3500, mapId: null };
const GUESS_URL = /^https:\/\/www\.geoguessr\.com\/api\/v3\/games\/([A-Za-z0-9]+)$/;

const timers = new Map();

function tabFetchJson(tabId) {
  return makeFetchJson(async (url, init) => {
    const res = await browser.tabs.sendMessage(tabId, { type: "fetchJson", url, init });
    return { ok: res.ok, status: res.status, text: async () => res.body };
  });
}

async function likedIdsVia(fetchJson) {
  const { likedCache } = await browser.storage.local.get("likedCache");
  if (likedCache && Date.now() - likedCache.at < LIKED_TTL) return likedCache.ids;
  const ids = await getLikedMapIds(fetchJson);
  await browser.storage.local.set({ likedCache: { ids, at: Date.now() } });
  return ids;
}

async function run(token, tabId) {
  const { settings, totalAdded = 0 } = await browser.storage.local.get(["settings", "totalAdded"]);
  const fetchJson = tabFetchJson(tabId);
  const status = await handleGuess({
    token,
    fetchJson,
    settings: { ...DEFAULTS, ...settings },
    likedIds: () => likedIdsVia(fetchJson),
    now: Date.now(),
  });
  await browser.storage.local.set({ status, totalAdded: totalAdded + status.added });
}

browser.webRequest.onCompleted.addListener(
  (details) => {
    if (details.method !== "POST" || details.statusCode !== 200 || details.tabId < 0) return;
    const token = details.url.match(GUESS_URL)?.[1];
    if (!token) return;
    clearTimeout(timers.get(token));
    timers.set(token, setTimeout(() => {
      timers.delete(token);
      run(token, details.tabId).catch((e) => console.error("GeoMisses", e));
    }, DEBOUNCE));
  },
  { urls: ["https://www.geoguessr.com/api/v3/games/*"] },
);
