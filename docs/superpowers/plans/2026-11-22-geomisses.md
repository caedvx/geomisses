# GeoMisses Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Firefox extension that adds every NMPZ round under 3500 on a liked GeoGuessr map to the user's "NMPZ Misses" map.

**Architecture:** Background script observes the site's own guess POST (`webRequest.onCompleted`), asks the content script on that tab to fetch the game and map draft with the page's session, runs pure logic to pick misses, then PUTs the merged draft and publishes. Pure logic lives in `src/core.js` and API wrappers in `src/api.js`, both tested with `node --test`.

**Tech Stack:** Firefox WebExtension MV3 (background `scripts`, not service worker), plain ES modules, `node:test`, `web-ext` (devDependency) for lint/run/sign.

**Spec:** `docs/superpowers/specs/2026-11-22-geomisses-design.md`

## Global Constraints

- Firefox only; `browser_specific_settings.gecko.id` = `geomisses@caedvx.com`, `strict_min_version` = `128.0`.
- Host permission only `https://www.geoguessr.com/*`.
- Never fetch a game except in response to a completed guess POST; read only `rounds[i]` where `player.guesses[i]` exists.
- Miss rule: `roundScoreInPoints < threshold`, default threshold `3500`. Timed-out/no-guess rounds (score 0) count.
- NMPZ rule: `forbidMoving && forbidZooming && forbidRotating` all `true`.
- Liked-maps cache TTL 3600000 ms.
- Comment-sparse code, no AI attribution anywhere, no `Co-Authored-By` trailers.

## Review Focus

- Same guess observed twice (site retries, two tabs): location must not be added twice → `mergeLocations` dedupes by panoId then lat/lng (Task 1 test).
- Misses map has fewer than 5 locations: publish fails server-side; draft must still be saved and status say "saved, publishes at 5" (Task 3 test).
- Session expired / API returns 401: no crash, status shows "login needed" (Task 3 test).
- Game where `panoId` is null (official maps sometimes): save lat/lng/heading only (Task 1 test).
- Popup given a map-maker URL with trailing slash or query string: id still parsed (Task 4 test).

---

### Task 1: Core logic

**Files:**
- Create: `package.json`, `src/core.js`, `test/core.test.js`, `.gitignore` (`node_modules/`, `web-ext-artifacts/`, `.amo-keys`)

**Interfaces:**
- Produces:
  - `isNmpz(game) -> boolean`
  - `decodePanoId(hex: string|null) -> string|null` — hex pairs to ASCII; null in, null out
  - `missesFromGame(game, threshold: number) -> Location[]` where `Location = {lat, lng, heading, pitch, zoom, panoId: string|null, extra: {tags: string[]}}`, tags = `[game.mapName, String(score)]`
  - `mergeLocations(existing: Location[], added: Location[]) -> {merged: Location[], addedCount: number}` — keeps existing first
  - `parseMapId(input: string) -> string|null` — accepts bare id or `https://www.geoguessr.com/map-maker/<id>` / `/maps/<id>` with optional slash/query

- [ ] **Step 1: Write failing tests** in `test/core.test.js` using `node:test` + `assert/strict`, fixture built from the sample game in the spec recon (`forbidMoving` etc. set true, two rounds: scores 4991 and 1200, panoId hex `43416F53...`):
  - `isNmpz` true only when all three flags true.
  - `decodePanoId("4142")` === `"AB"`; `decodePanoId(null)` === `null`.
  - `missesFromGame(game, 3500)` returns one location, round 2's lat/lng/heading, tags `[mapName, "1200"]`.
  - Round with `guesses[i]` absent (rounds.length > guesses.length) is ignored.
  - Score exactly 3500 is not a miss; 3499 is.
  - Round with `panoId: null` yields `panoId: null`.
  - `mergeLocations` with same panoId twice → `addedCount` 0; same lat/lng no panoId → 0; new → 1.
  - `parseMapId` on bare id, map-maker URL, `/maps/<id>/?x=1`, and garbage (`null`).
- [ ] **Step 2:** `npm test` → FAIL (module missing). `package.json` scripts: `"test": "node --test"`, `"lint": "web-ext lint -s ."`, `"start": "web-ext run -s ."`; `"type": "module"`.
- [ ] **Step 3:** Implement `src/core.js`.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit `feat: core miss selection logic`.

### Task 2: API wrappers

**Files:**
- Create: `src/api.js`, `test/api.test.js`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces (each takes an injected `fetchJson(url, init?) -> Promise<any>` that throws `ApiError{status}` on non-2xx):
  - `getGame(fetchJson, token) -> game` — GET `/api/v3/games/{token}`
  - `getLikedMapIds(fetchJson) -> string[]` — GET `/api/v3/likes?count=100&page=N` until a page returns < 100; id from `item.id ?? item.mapId ?? item.slug`
  - `getDraft(fetchJson, mapId) -> {draft, locations: Location[]}` — GET `/api/v4/user-maps/drafts/{mapId}`; locations from `draft.coordinates ?? draft.customCoordinates ?? []`
  - `saveDraft(fetchJson, mapId, draft, locations)` — PUT same URL, body `{...draft, customCoordinates: locations}` (mirrors slashP copy/paste script)
  - `publishDraft(fetchJson, mapId)` — PUT `/api/v4/user-maps/drafts/{mapId}/publish`, body `{}`
  - `class ApiError extends Error {status}`
  - `makeFetchJson(fetchImpl) -> fetchJson` — `credentials: "same-origin"`, JSON headers, throws ApiError

- [ ] **Step 1: Failing tests** with a fake `fetchJson` recording calls:
  - `getLikedMapIds` pages twice when first page has 100 items, returns ids from mixed `id`/`mapId` items.
  - `saveDraft` sends PUT with `customCoordinates` equal to given locations and keeps `draft.name`.
  - `makeFetchJson` with fake fetch returning `{ok:false,status:401}` throws `ApiError` with `status` 401.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement `src/api.js`.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5:** Commit `feat: GeoGuessr API wrappers`.

### Task 3: Orchestrator + extension wiring

**Files:**
- Create: `src/handleGuess.js`, `test/handleGuess.test.js`, `src/background.js`, `src/content.js`, `manifest.json`, `icons/icon.svg`

**Interfaces:**
- Consumes: Task 1 `isNmpz`, `missesFromGame`, `mergeLocations`; Task 2 wrappers.
- Produces:
  - `handleGuess({token, fetchJson, settings, likedIds, now}) -> Promise<Status>`; `settings = {enabled, threshold, mapId}`; `Status = {state: "skipped"|"saved"|"saved-unpublished"|"error"|"login", added: number, message: string, at: number}`
  - Storage keys (`browser.storage.local`): `settings`, `likedCache = {ids, at}`, `status`, `totalAdded`, `seen` (array of `token:round`, cap 500).
  - Content script message: `{type: "fetchJson", url, init}` → `{ok, status, body}`.

- [ ] **Step 1: Failing tests** for `handleGuess` with fakes:
  - Non-NMPZ game → `skipped`, no draft calls.
  - Map not in `likedIds` → `skipped`.
  - `settings.enabled` false or `mapId` missing → `skipped`, game not even fetched.
  - NMPZ liked game with one miss → `saveDraft` called with one more location, `publishDraft` called, state `saved`, added 1.
  - `publishDraft` throws ApiError 400 → state `saved-unpublished`, message mentions 5 locations.
  - `getGame` throws ApiError 401 → state `login`.
  - No new locations after merge → no `saveDraft` call.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implement `src/handleGuess.js`.
- [ ] **Step 4:** `npm test` → pass.
- [ ] **Step 5:** Wire extension:
  - `manifest.json`: MV3, `background.scripts: ["src/background.js"]` with `"type": "module"`, permissions `storage`, `webRequest`; host `https://www.geoguessr.com/*`; content script `src/content.js` on `https://www.geoguessr.com/*`; `action.default_popup: "popup/popup.html"`; gecko id per constraints.
  - `background.js`: `webRequest.onCompleted` filter `urls: ["https://www.geoguessr.com/api/v3/games/*"]`, act only on `method === "POST"` and `statusCode` 200 with URL matching `/api/v3/games/([A-Za-z0-9]+)$`; debounce 1500 ms per token; skip `token:round` already in `seen`; `fetchJson` proxies via `browser.tabs.sendMessage(details.tabId, ...)`; refresh liked cache when older than TTL; write `status`, bump `totalAdded`.
  - `content.js`: answers `fetchJson` using `content.fetch ?? fetch` so cookies are first-party.
- [ ] **Step 6:** `npm run lint` → 0 errors.
- [ ] **Step 7:** Commit `feat: guess handler and extension wiring`.

### Task 4: Popup

**Files:**
- Create: `popup/popup.html`, `popup/popup.css`, `popup/popup.js`

**Interfaces:**
- Consumes: storage keys from Task 3, `parseMapId` from Task 1.

- [ ] **Step 1:** Popup shows: map link input (save parses with `parseMapId`, invalid → inline error), link to `https://www.geoguessr.com/maps/<id>`, `totalAdded`, last status message + relative time, on/off checkbox, threshold number input (100–5000, step 100). Defaults: enabled true, threshold 3500. Light/dark via `prefers-color-scheme`.
- [ ] **Step 2:** `parseMapId` cases already covered in Task 1; `npm test` and `npm run lint` pass.
- [ ] **Step 3:** Commit `feat: popup`.

### Task 5: Live check + signing

- [ ] **Step 1:** `npm run start` opens Firefox with extension; user logs in, makes empty "NMPZ Misses" map, pastes link, plays one NMPZ round on a liked map scoring < 3500.
- [ ] **Step 2:** Verify in `about:debugging` console: game fetched once after guess, draft PUT 200, location visible in map maker. Fix `/api/v3/likes` id field or draft body shape if live differs; update tests to match.
- [ ] **Step 3:** User puts AMO API key/secret in `.amo-keys` (gitignored); `npx web-ext sign -s . --channel unlisted --api-key ... --api-secret ...` → signed `.xpi` in `web-ext-artifacts/`; user installs it in their normal Firefox.
- [ ] **Step 4:** Commit any live fixes `fix: match live GeoGuessr API`; README with install/setup steps.
