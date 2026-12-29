import { MODES, gameMode, missesFromGame, mergeLocations } from "./core.js";
import { ApiError, getDraft, saveDraft, publishDraft } from "./api.js";

const MIN_PUBLISH = 5;

export async function handleGuess({ game, fetchJson, settings, likedIds, now }) {
  const status = (state, added, message) => ({ state, added, message, at: now });
  if (!settings.enabled) return status("skipped", 0, "Paused");
  if (!settings.mapId) return status("skipped", 0, "No misses map set");
  const mode = gameMode(game);
  if (!settings.modes[mode]) return status("skipped", 0, `${MODES[mode]} games are off`);

  try {
    const liked = (await likedIds()).includes(game.map) || (await likedIds({ refresh: true })).includes(game.map);
    if (!liked) return status("skipped", 0, `${game.mapName} is not a liked map`);

    const misses = missesFromGame(game, settings.threshold);
    if (!misses.length) return status("skipped", 0, "No misses this game");

    const { draft, locations } = await getDraft(fetchJson, settings.mapId);
    const { merged, addedCount } = mergeLocations(locations, misses);
    if (!addedCount) return status("skipped", 0, "Misses already saved");

    await saveDraft(fetchJson, settings.mapId, draft, merged, locations.length);
    const saved = `Saved ${addedCount} from ${game.mapName}`;
    if (merged.length < MIN_PUBLISH) {
      return status("saved-unpublished", addedCount, `${saved}, publishes once the map has ${MIN_PUBLISH} locations`);
    }
    try {
      await publishDraft(fetchJson, settings.mapId);
    } catch (e) {
      return status("error", addedCount, `${saved} but publish failed: ${e.message}`);
    }
    return status("saved", addedCount, saved);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return status("login", 0, "Log in to GeoGuessr");
    return status("error", 0, e.message);
  }
}
