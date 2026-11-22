export function isNmpz(game) {
  return game.forbidMoving === true && game.forbidZooming === true && game.forbidRotating === true;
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
      extra: { tags: [game.mapName, String(score)] },
    });
  });
  return misses;
}

const latLngKey = (l) => `${l.lat},${l.lng}`;

export function mergeLocations(existing, added) {
  const panos = new Set(existing.map((l) => l.panoId).filter(Boolean));
  const coords = new Set(existing.map(latLngKey));
  const merged = [...existing];
  for (const l of added) {
    if ((l.panoId && panos.has(l.panoId)) || coords.has(latLngKey(l))) continue;
    if (l.panoId) panos.add(l.panoId);
    coords.add(latLngKey(l));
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
