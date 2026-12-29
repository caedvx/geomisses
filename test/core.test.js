import { test } from "node:test";
import assert from "node:assert/strict";
import { gameMode, decodePanoId, missesFromGame, mergeLocations, parseMapId } from "../src/core.js";

const round = (lat, lng, panoId = "4142") => ({ lat, lng, panoId, heading: 90, pitch: -2, zoom: 0 });
const guess = (score) => ({ roundScoreInPoints: score });

function game(overrides = {}) {
  return {
    map: "abc123",
    mapName: "A Community World",
    forbidMoving: true,
    forbidZooming: true,
    forbidRotating: true,
    rounds: [round(1, 2), round(3, 4, "4344")],
    player: { guesses: [guess(4991), guess(1200)] },
    ...overrides,
  };
}

test("gameMode tells Moving, NM and NMPZ apart", () => {
  assert.equal(gameMode(game()), "nmpz");
  assert.equal(gameMode(game({ forbidMoving: false })), "moving");
  assert.equal(gameMode(game({ forbidMoving: false, forbidZooming: false, forbidRotating: false })), "moving");
  assert.equal(gameMode(game({ forbidZooming: false, forbidRotating: false })), "nm");
  assert.equal(gameMode(game({ forbidZooming: false })), "nm");
  assert.equal(gameMode(game({ forbidRotating: false })), "nm");
});

test("decodePanoId turns hex into ascii", () => {
  assert.equal(decodePanoId("4142"), "AB");
  assert.equal(decodePanoId(null), null);
});

test("missesFromGame keeps rounds under threshold", () => {
  const misses = missesFromGame(game(), 3500);
  assert.equal(misses.length, 1);
  assert.deepEqual(misses[0], {
    lat: 3, lng: 4, heading: 90, pitch: -2, zoom: 0, panoId: "CD",
    extra: { tags: ["A Community World", "1200", "NMPZ"] },
  });
});

test("misses are tagged with the mode they were played in", () => {
  const tag = (g) => missesFromGame(g, 3500)[0].extra.tags[2];
  assert.equal(tag(game({ forbidMoving: false })), "Moving");
  assert.equal(tag(game({ forbidZooming: false, forbidRotating: false })), "NM");
});

test("missesFromGame ignores rounds without a guess", () => {
  const g = game({ rounds: [round(1, 2), round(3, 4), round(5, 6)], player: { guesses: [guess(100)] } });
  assert.equal(missesFromGame(g, 3500).length, 1);
  assert.equal(missesFromGame(g, 3500)[0].lat, 1);
});

test("threshold is strict", () => {
  assert.equal(missesFromGame(game({ player: { guesses: [guess(3500), guess(3499)] } }), 3500).length, 1);
  assert.equal(missesFromGame(game({ player: { guesses: [guess(3500), guess(3499)] } }), 3500)[0].lat, 3);
});

test("missing panoId stays null", () => {
  const g = game({ rounds: [round(1, 2, null), round(3, 4, null)], player: { guesses: [guess(0), guess(5000)] } });
  assert.equal(missesFromGame(g, 3500)[0].panoId, null);
});

test("mergeLocations dedupes by panoId then lat/lng", () => {
  const a = { lat: 1, lng: 2, panoId: "X" };
  assert.equal(mergeLocations([a], [{ lat: 9, lng: 9, panoId: "X" }]).addedCount, 0);
  assert.equal(mergeLocations([{ lat: 1, lng: 2, panoId: null }], [{ lat: 1, lng: 2, panoId: null }]).addedCount, 0);
  assert.equal(mergeLocations([a], [a, a]).addedCount, 0);
  const r = mergeLocations([a], [{ lat: 5, lng: 6, panoId: "Y" }, { lat: 5, lng: 6, panoId: "Y" }]);
  assert.equal(r.addedCount, 1);
  assert.deepEqual(r.merged.map((l) => l.panoId), ["X", "Y"]);
});

test("mergeLocations skips locations within a few metres of one already on the map", () => {
  const onMap = { lat: 59.3293, lng: 18.0686, panoId: null };
  assert.equal(mergeLocations([onMap], [{ lat: 59.32932, lng: 18.06863, panoId: "Z" }]).addedCount, 0);
  assert.equal(mergeLocations([onMap], [{ lat: 59.3303, lng: 18.0686, panoId: "Z" }]).addedCount, 1);
});

test("parseMapId accepts ids and urls", () => {
  assert.equal(parseMapId("62d9a75649099e0585b39096"), "62d9a75649099e0585b39096");
  assert.equal(parseMapId("https://www.geoguessr.com/map-maker/62d9a756"), "62d9a756");
  assert.equal(parseMapId("https://www.geoguessr.com/maps/62d9a756/?x=1"), "62d9a756");
  assert.equal(parseMapId("  62d9a756  "), "62d9a756");
  assert.equal(parseMapId("https://www.geoguessr.com/de/maps/62d9a756"), "62d9a756");
  assert.equal(parseMapId("geoguessr.com/map-maker/62d9a756"), "62d9a756");
  assert.equal(parseMapId("http://www.geoguessr.com/pt-br/map-maker/62d9a756"), "62d9a756");
  assert.equal(parseMapId("https://example.com/hello"), null);
  assert.equal(parseMapId("not an id!"), null);
  assert.equal(parseMapId(""), null);
});
