import { test } from "node:test";
import assert from "node:assert/strict";
import { handleGuess } from "../src/handleGuess.js";
import { DEFAULTS } from "../src/core.js";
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
  return { fetchJson, calls, game };
}

const settings = { ...DEFAULTS, mapId: "misses" };
const likedIds = async () => ["liked1"];
const run = (srv, extra = {}) =>
  handleGuess({ game: srv.game, fetchJson: srv.fetchJson, settings, likedIds, now: 1000, ...extra });

const GAMES = {
  moving: { forbidMoving: false, forbidZooming: false, forbidRotating: false },
  nm: { forbidZooming: false, forbidRotating: false },
  nmpz: {},
};

for (const mode of Object.keys(GAMES)) {
  test(`${mode} game follows its own switch`, async () => {
    const off = { moving: false, nm: false, nmpz: false };
    const on = { moving: true, nm: true, nmpz: true };
    const skipped = server({ game: nmpzGame(GAMES[mode]) });
    assert.equal((await run(skipped, { settings: { ...settings, modes: { ...on, [mode]: false } } })).state, "skipped");
    assert.equal(skipped.calls.length, 0);
    const saved = server({ game: nmpzGame(GAMES[mode]) });
    assert.equal((await run(saved, { settings: { ...settings, modes: { ...off, [mode]: true } } })).added, 1);
  });
}

test("only NMPZ is on by default", async () => {
  for (const [mode, added] of [["moving", 0], ["nm", 0], ["nmpz", 1]]) {
    assert.equal((await run(server({ game: nmpzGame(GAMES[mode]) }))).added, added);
  }
});

test("map not liked is skipped", async () => {
  const srv = server({ game: nmpzGame({ map: "other" }) });
  assert.equal((await run(srv)).state, "skipped");
  assert.ok(!srv.calls.some((c) => c.url.includes("user-maps")));
});

test("disabled or no map id makes no requests", async () => {
  for (const s of [{ ...settings, enabled: false }, { ...settings, mapId: null }]) {
    const srv = server();
    assert.equal((await run(srv, { settings: s })).state, "skipped");
    assert.equal(srv.calls.length, 0);
  }
});

test("miss on liked NMPZ map is saved and published", async () => {
  const existing = Array.from({ length: 4 }, (_, i) => ({ lat: 10 + i, lng: 0, panoId: `P${i}` }));
  const srv = server({ draftLocations: existing });
  const s = await run(srv);
  assert.equal(s.state, "saved");
  assert.equal(s.added, 1);
  assert.equal(s.at, 1000);
  const put = srv.calls.find((c) => c.method === "PUT" && c.url === DRAFT_URL);
  assert.equal(put.body.customCoordinates.length, 5);
  assert.equal(put.body.customCoordinates[4].panoId, "AB");
  assert.ok(srv.calls.some((c) => c.method === "PUT" && c.url === `${DRAFT_URL}/publish/`));
});

test("expired session reports login", async () => {
  const srv = server({ fail: { [`GET ${DRAFT_URL}`]: 401 } });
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

test("uses the guess response game and never fetches games", async () => {
  const srv = server();
  const s = await handleGuess({ game: nmpzGame(), fetchJson: srv.fetchJson, settings, likedIds, now: 1 });
  assert.equal(s.state, "saved-unpublished");
  assert.ok(!srv.calls.some((c) => c.url.includes("/v3/games/")));
});

test("under 5 locations skips publish", async () => {
  const srv = server();
  const s = await run(srv);
  assert.equal(s.state, "saved-unpublished");
  assert.match(s.message, /5 locations/);
  assert.ok(!srv.calls.some((c) => c.url.endsWith("/publish/")));
});

test("publish failure on a full map is an error with its status", async () => {
  const five = Array.from({ length: 5 }, (_, i) => ({ lat: 10 + i, lng: 0, panoId: `P${i}` }));
  const srv = server({ draftLocations: five, fail: { [`PUT ${DRAFT_URL}/publish/`]: 500 } });
  const s = await run(srv);
  assert.equal(s.state, "error");
  assert.match(s.message, /500/);
});

test("not-liked map refreshes the liked list once", async () => {
  const asks = [];
  const liked = async (opts = {}) => {
    asks.push(opts.refresh === true);
    return opts.refresh ? ["liked1"] : [];
  };
  const s = await run(server({ draftLocations: [] }), { likedIds: liked });
  assert.deepEqual(asks, [false, true]);
  assert.notEqual(s.state, "skipped");
});
