import { test } from "node:test";
import assert from "node:assert/strict";
import { handleGuess } from "../src/handleGuess.js";
import { ApiError } from "../src/api.js";

const DRAFT_URL = "https://www.geoguessr.com/api/v4/user-maps/drafts/misses";

function nmpzGame(overrides = {}) {
  return {
    map: "liked1",
    mapName: "A Community World",
    forbidMoving: true,
    forbidZooming: true,
    forbidRotating: true,
    rounds: [{ lat: 1, lng: 2, panoId: "4142", heading: 0, pitch: 0, zoom: 0 }],
    player: { guesses: [{ roundScoreInPoints: 1200 }] },
    ...overrides,
  };
}

function server({ game = nmpzGame(), draftLocations = [], fail = {} } = {}) {
  const calls = [];
  const fetchJson = async (url, init = {}) => {
    const method = init.method ?? "GET";
    calls.push({ url, method, body: init.body && JSON.parse(init.body) });
    const key = `${method} ${url}`;
    if (fail[key]) throw new ApiError(fail[key], url);
    if (url.includes("/v3/games/")) return game;
    if (key === `GET ${DRAFT_URL}`) return { name: "NMPZ Misses", coordinates: draftLocations };
    return {};
  };
  return { fetchJson, calls };
}

const settings = { enabled: true, threshold: 3500, mapId: "misses" };
const likedIds = async () => ["liked1"];
const run = (srv, extra = {}) =>
  handleGuess({ token: "tok", fetchJson: srv.fetchJson, settings, likedIds, now: 1000, ...extra });

test("non-NMPZ game is skipped before touching the draft", async () => {
  const srv = server({ game: nmpzGame({ forbidMoving: false }) });
  const s = await run(srv);
  assert.equal(s.state, "skipped");
  assert.ok(!srv.calls.some((c) => c.url.includes("user-maps")));
});

test("map not liked is skipped", async () => {
  const srv = server({ game: nmpzGame({ map: "other" }) });
  assert.equal((await run(srv)).state, "skipped");
  assert.ok(!srv.calls.some((c) => c.url.includes("user-maps")));
});

test("disabled or no map id never fetches the game", async () => {
  for (const s of [{ ...settings, enabled: false }, { ...settings, mapId: null }]) {
    const srv = server();
    assert.equal((await run(srv, { settings: s })).state, "skipped");
    assert.equal(srv.calls.length, 0);
  }
});

test("miss on liked NMPZ map is saved and published", async () => {
  const existing = { lat: 9, lng: 9, panoId: "Z" };
  const srv = server({ draftLocations: [existing] });
  const s = await run(srv);
  assert.equal(s.state, "saved");
  assert.equal(s.added, 1);
  assert.equal(s.at, 1000);
  const put = srv.calls.find((c) => c.method === "PUT" && c.url === DRAFT_URL);
  assert.equal(put.body.customCoordinates.length, 2);
  assert.equal(put.body.customCoordinates[1].panoId, "AB");
  assert.ok(srv.calls.some((c) => c.method === "PUT" && c.url === `${DRAFT_URL}/publish`));
});

test("publish failure keeps the saved draft", async () => {
  const srv = server({ fail: { [`PUT ${DRAFT_URL}/publish`]: 400 } });
  const s = await run(srv);
  assert.equal(s.state, "saved-unpublished");
  assert.equal(s.added, 1);
  assert.match(s.message, /5 locations/);
});

test("expired session reports login", async () => {
  const srv = server({ fail: { "GET https://www.geoguessr.com/api/v3/games/tok": 401 } });
  assert.equal((await run(srv)).state, "login");
});

test("other API failure reports error", async () => {
  const srv = server({ fail: { [`PUT ${DRAFT_URL}`]: 500 } });
  const s = await run(srv);
  assert.equal(s.state, "error");
  assert.match(s.message, /500/);
});

test("already saved miss does not PUT again", async () => {
  const srv = server({ draftLocations: [{ lat: 1, lng: 2, panoId: "AB" }] });
  const s = await run(srv);
  assert.equal(s.added, 0);
  assert.ok(!srv.calls.some((c) => c.method === "PUT"));
});

test("game without misses skips the draft", async () => {
  const srv = server({ game: nmpzGame({ player: { guesses: [{ roundScoreInPoints: 4800 }] } }) });
  assert.equal((await run(srv)).added, 0);
  assert.ok(!srv.calls.some((c) => c.url.includes("user-maps")));
});
