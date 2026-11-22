# GeoMisses design

## Intent
Drill weak spots: every NMPZ round under 3500 on a liked map lands in one custom "NMPZ Misses" map to replay later.

## Goals
- Firefox WebExtension, signed unlisted via AMO so it survives restarts.
- Uses the user's existing geoguessr.com session; no keys or secrets.
- Per round, after the guess is locked: game is NMPZ (forbidMoving, forbidZooming, forbidRotating all true), map id is in the user's GeoGuessr liked maps, score < threshold (default 3500) → add location to misses map.
- One misses map. User creates it once in map maker and pastes its link in the popup (no known create endpoint); id kept in extension storage.
- Location keeps panoId, heading, pitch, zoom; tags: source map name, score.
- Dedupe by panoId (fallback lat/lng). Publish after each change.
- Liked maps list cached, refreshed hourly.
- Popup: misses map link, count, last save, on/off, threshold.

## Non-goals
- Duels, ranked, party, challenge links from others' maps not liked.
- Zen migration (separate task later).

## Anti-goals
- Never read round location data before that round's guess exists.
- No request floods: a few calls per round at most.

## Approaches
- **WebExtension content script + background (picked):** same-origin fetch with session cookies, permanent install after signing.
- Userscript (Tampermonkey): simpler, but needs another extension and the user asked for an extension.
- Worker + cookie secret (like geo-worker): needs cookie upkeep, cannot see games live.

## Left to builder
- Exact shape of /api/v3/likes and publish call; verify against live site.

## Decided after recon
- Round finished = background webRequest sees the site's own guess POST to /api/v3/games/{token} complete; only then is the game fetched, and only rounds with a guess are read.
- API panoId is hex-encoded; decode to ASCII before saving.
