import { isNmpz, missesFromGame, mergeLocations } from "./core.js";
import { ApiError, getGame, getDraft, saveDraft, publishDraft } from "./api.js";

export async function handleGuess({ token, fetchJson, settings, likedIds, now }) {
  const status = (state, added, message) => ({ state, added, message, at: now });
  if (!settings.enabled) return status("skipped", 0, "Paused");
  if (!settings.mapId) return status("skipped", 0, "No misses map set");

  try {
    const game = await getGame(fetchJson, token);
    if (!isNmpz(game)) return status("skipped", 0, "Not NMPZ");
    if (!(await likedIds()).includes(game.map)) return status("skipped", 0, `${game.mapName} is not a liked map`);

    const misses = missesFromGame(game, settings.threshold);
    if (!misses.length) return status("skipped", 0, "No misses this game");

    const { draft, locations } = await getDraft(fetchJson, settings.mapId);
    const { merged, addedCount } = mergeLocations(locations, misses);
    if (!addedCount) return status("skipped", 0, "Misses already saved");

    await saveDraft(fetchJson, settings.mapId, draft, merged);
    const saved = `Saved ${addedCount} from ${game.mapName}`;
    try {
      await publishDraft(fetchJson, settings.mapId);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      return status("saved-unpublished", addedCount, `${saved}, publishes once the map has 5 locations`);
    }
    return status("saved", addedCount, saved);
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return status("login", 0, "Log in to GeoGuessr");
    return status("error", 0, e.message);
  }
}
