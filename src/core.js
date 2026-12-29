export const MODES = { moving: "Moving", nm: "NM", nmpz: "NMPZ" };
export const DEFAULTS = { enabled: true, threshold: 3500, mapId: null, modes: { moving: false, nm: false, nmpz: true } };

// No moving with only one of panning or zooming blocked counts as NM.
export function gameMode(game) {
  if (game.forbidMoving !== true) return "moving";
  return game.forbidZooming === true && game.forbidRotating === true ? "nmpz" : "nm";
}

export function decodePanoId(hex) {
  if (!hex) return null;
  let out = "";
  for (let i = 0; i + 1 < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

export function missesFromGame(game, threshold) {
  const guesses = game.player?.guesses ?? [];
  const misses = [];
  guesses.forEach((guess, i) => {
    const round = game.rounds?.[i];
    const score = guess.roundScoreInPoints ?? 0;
    if (!round || score >= threshold) return;
    misses.push({
      lat: round.lat,
      lng: round.lng,
      heading: round.heading,
      pitch: round.pitch,
      zoom: round.zoom,
      panoId: decodePanoId(round.panoId),
      extra: { tags: [game.mapName, String(score), MODES[gameMode(game)]] },
    });
  });
  return misses;
}

const SAME_SPOT_METRES = 15;

function metresApart(a, b) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6371000;
}

export function mergeLocations(existing, added) {
  const panos = new Set(existing.map((l) => l.panoId).filter(Boolean));
  const merged = [...existing];
  for (const l of added) {
    if (l.panoId && panos.has(l.panoId)) continue;
    if (merged.some((m) => metresApart(m, l) <= SAME_SPOT_METRES)) continue;
    if (l.panoId) panos.add(l.panoId);
    merged.push(l);
  }
  return { merged, addedCount: merged.length - existing.length };
}

export function parseMapId(input) {
  const s = (input ?? "").trim();
  if (/^[A-Za-z0-9-]+$/.test(s)) return s;
  const m = s.match(/^(?:https?:\/\/)?(?:www\.)?geoguessr\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:map-maker|maps)\/([A-Za-z0-9-]+)\/?(?:[?#].*)?$/);
  return m ? m[1] : null;
}
