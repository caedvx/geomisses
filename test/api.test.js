import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiError, getLikedMapIds, saveDraft, makeFetchJson, getDraft, publishDraft } from "../src/api.js";

function fake(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return responses.shift();
  };
  fn.calls = calls;
  return fn;
}

test("getLikedMapIds pages until a short page", async () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ id: `m${i}` }));
  const f = fake([full, [{ mapId: "x" }, { slug: "y" }]]);
  const ids = await getLikedMapIds(f);
  assert.equal(ids.length, 102);
  assert.deepEqual(ids.slice(-2), ["x", "y"]);
  assert.equal(f.calls.length, 2);
  assert.match(f.calls[1].url, /page=1/);
});

test("getDraft reads coordinates or customCoordinates", async () => {
  const loc = { lat: 1, lng: 2 };
  assert.deepEqual((await getDraft(fake([{ name: "a", coordinates: [loc] }]), "m")).locations, [loc]);
  assert.deepEqual((await getDraft(fake([{ name: "a", customCoordinates: [loc] }]), "m")).locations, [loc]);
  assert.deepEqual((await getDraft(fake([{ name: "a" }]), "m")).locations, []);
});

test("saveDraft PUTs the map maker's body with the next version", async () => {
  const f = fake([{}]);
  const draft = {
    slug: "m", name: "NMPZ Misses", description: "", highlighted: false,
    avatar: { background: "sunrise" }, mode: "coordinates", regions: null, coordinates: [],
    created: "x", updated: "y", tags: [], maxErrorDistance: 17499125, hasCustomErrorDistance: false,
    image: null, collaborators: null, version: 11,
  };
  const locs = [
    { lat: 1, lng: 2, heading: 3, pitch: 0, zoom: 0, panoId: "P", countryCode: null, stateCode: null, cityCode: null },
    { lat: 5, lng: 6, heading: 7, pitch: 0, zoom: 0, panoId: null, extra: { tags: ["A", "100"] } },
  ];
  await saveDraft(f, "m", draft, locs);
  const { url, init } = f.calls[0];
  assert.equal(url, "https://www.geoguessr.com/api/v4/user-maps/drafts/m");
  assert.equal(init.method, "PUT");
  assert.deepEqual(JSON.parse(init.body), {
    name: "NMPZ Misses", description: "", avatar: { background: "sunrise" }, regions: [],
    customCoordinates: [
      { lat: 1, lng: 2, heading: 3, pitch: 0, zoom: 0, panoId: "P" },
      { lat: 5, lng: 6, heading: 7, pitch: 0, zoom: 0, panoId: null, extra: { tags: ["A", "100"] } },
    ],
    tags: [], maxErrorDistance: 17499125, hasCustomErrorDistance: false, version: 12,
  });
});

test("publishDraft PUTs publish endpoint", async () => {
  const f = fake([{}]);
  await publishDraft(f, "m");
  assert.equal(f.calls[0].url, "https://www.geoguessr.com/api/v4/user-maps/drafts/m/publish/");
  assert.equal(f.calls[0].init.method, "PUT");
});

test("makeFetchJson throws ApiError on non-2xx", async () => {
  const fj = makeFetchJson(async () => ({ ok: false, status: 400, text: async () => '{"message":"bad coords"}' }));
  await assert.rejects(fj("https://www.geoguessr.com/api/v3/likes"), (e) => e instanceof ApiError && e.status === 400 && /bad coords/.test(e.message));
});

test("makeFetchJson parses json and tolerates empty body", async () => {
  const fj = makeFetchJson(async (url, init) => {
    assert.equal(init.credentials, "same-origin");
    return { ok: true, status: 200, text: async () => (url.endsWith("empty") ? "" : '{"a":1}') };
  });
  assert.deepEqual(await fj("https://x/full"), { a: 1 });
  assert.equal(await fj("https://x/empty"), null);
});

test("getDraft takes the longer coordinate list", async () => {
  const locs = [{ lat: 1, lng: 2 }, { lat: 3, lng: 4 }];
  assert.equal((await getDraft(fake([{ coordinates: [], customCoordinates: locs }]), "m")).locations.length, 2);
  assert.equal((await getDraft(fake([{ coordinates: locs, customCoordinates: [] }]), "m")).locations.length, 2);
});

test("saveDraft refuses to shrink the map", async () => {
  const f = fake([{}]);
  await assert.rejects(saveDraft(f, "m", { name: "a" }, [{ lat: 1, lng: 1 }], 3), /shrink/);
  assert.equal(f.calls.length, 0);
});

test("getLikedMapIds keeps every id field", async () => {
  const ids = await getLikedMapIds(fake([[{ id: "a", slug: "world" }]]));
  assert.deepEqual(ids, ["a", "world"]);
});

test("getLikedMapIds stops when paging repeats or hits the cap", async () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ id: `m${i}` }));
  const repeat = fake(Array.from({ length: 50 }, () => full));
  await getLikedMapIds(repeat);
  assert.equal(repeat.calls.length, 2);
  const endless = fake(Array.from({ length: 50 }, (_, p) => full.map((m) => ({ id: `${m.id}-${p}` }))));
  await getLikedMapIds(endless);
  assert.equal(endless.calls.length, 20);
});
