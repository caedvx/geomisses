import { browser } from "./browser.js";
import { makeFetchJson, getLikedMapIds } from "./api.js";
import { DEFAULTS } from "./core.js";
import { handleGuess } from "./handleGuess.js";

const LIKED_TTL = 3600000;
const LIKED_MIN_AGE = 60000;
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
    } catch {}
  };
  filter.onerror = () => filter.disconnect();
}

function onGuess(game, tabId) {
  if (game?.player?.guesses) return run(game, tabId).catch((e) => console.error("GeoMisses", e));
}

if (browser.webRequest?.filterResponseData) {
  browser.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (details.method !== "POST" || details.tabId < 0 || !GUESS_URL.test(details.url)) return;
      readResponse(details.requestId, (game) => onGuess(game, details.tabId));
    },
    { urls: ["https://www.geoguessr.com/api/v3/games/*"] },
    ["blocking"],
  );
} else {
  browser.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg?.type !== "guess" || !sender.tab) return;
    let game;
    try {
      game = JSON.parse(msg.text);
    } catch {
      return;
    }
    // Answering only when done keeps the service worker alive while it saves.
    Promise.resolve(onGuess(game, sender.tab.id)).then(() => reply());
    return true;
  });
}
