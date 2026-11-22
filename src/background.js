import { makeFetchJson, getLikedMapIds } from "./api.js";
import { handleGuess } from "./handleGuess.js";

const LIKED_TTL = 3600000;
const LIKED_MIN_AGE = 60000;
const DEFAULTS = { enabled: true, threshold: 3500, mapId: null };
const GUESS_URL = /^https:\/\/www\.geoguessr\.com\/api\/v3\/games\/[A-Za-z0-9]+(?:\?.*)?$/;

function tabFetchJson(tabId) {
  return makeFetchJson(async (url, init) => {
    const res = await browser.tabs.sendMessage(tabId, { type: "fetchJson", url, init });
    return { ok: res.ok, status: res.status, text: async () => res.body };
  });
}

async function likedIdsVia(fetchJson, { refresh = false } = {}) {
  const { likedCache } = await browser.storage.local.get("likedCache");
  const age = likedCache ? Date.now() - likedCache.at : Infinity;
  if (age < (refresh ? LIKED_MIN_AGE : LIKED_TTL)) return likedCache.ids;
  const ids = await getLikedMapIds(fetchJson);
  await browser.storage.local.set({ likedCache: { ids, at: Date.now() } });
  return ids;
}

async function run(game, tabId) {
  const { settings, totalAdded = 0 } = await browser.storage.local.get(["settings", "totalAdded"]);
  const fetchJson = tabFetchJson(tabId);
  const status = await handleGuess({
    game,
    fetchJson,
    settings: { ...DEFAULTS, ...settings },
    likedIds: (opts) => likedIdsVia(fetchJson, opts),
    now: Date.now(),
  });
  const update = { status, totalAdded: totalAdded + status.added };
  if (status.added) update.lastSave = { message: status.message, at: status.at };
  await browser.storage.local.set(update);
}

function readResponse(requestId, onJson) {
  const filter = browser.webRequest.filterResponseData(requestId);
  const decoder = new TextDecoder();
  let text = "";
  filter.ondata = (e) => {
    text += decoder.decode(e.data, { stream: true });
    filter.write(e.data);
  };
  filter.onstop = () => {
    filter.close();
    try {
      onJson(JSON.parse(text + decoder.decode()));
    } catch (e) {
      log("response not JSON", e.message, text.slice(0, 200));
    }
  };
  filter.onerror = () => filter.disconnect();
}

const log = (...a) => console.log("GeoMisses", ...a);

browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.method === "GET") return;
    log("request", details.method, details.url, "tab", details.tabId);
    const raw = details.requestBody?.raw?.[0]?.bytes;
    if (raw && details.url.includes("user-maps")) log("body", new TextDecoder().decode(raw).slice(0, 3000));
  },
  { urls: ["https://*.geoguessr.com/*"] },
  ["requestBody"],
);

browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.method === "GET" && details.tabId >= 0) readResponse(details.requestId, (d) => log("draft GET", JSON.stringify(d).slice(0, 3000)));
  },
  { urls: ["https://www.geoguessr.com/api/v4/user-maps/drafts/*"] },
  ["blocking"],
);

browser.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.method !== "POST" || details.tabId < 0 || !GUESS_URL.test(details.url)) return;
    log("guess matched", details.url);
    readResponse(details.requestId, (game) => {
      log("guess response", { rounds: game?.rounds?.length, guesses: game?.player?.guesses?.length, map: game?.map });
      if (game?.player?.guesses) run(game, details.tabId).then(() => browser.storage.local.get("status")).then((s) => log("status", s.status), (e) => console.error("GeoMisses", e));
    });
  },
  { urls: ["https://www.geoguessr.com/api/v3/games/*"] },
  ["blocking"],
);
