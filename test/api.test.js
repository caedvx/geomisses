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

test("saveDraft PUTs customCoordinates and keeps draft fields", async () => {
  const f = fake([{ id: "m" }]);
  const locs = [{ lat: 1, lng: 2 }];
  await saveDraft(f, "m", { name: "NMPZ Misses", coordinates: [] }, locs);
  const { url, init } = f.calls[0];
  assert.equal(url, "https://www.geoguessr.com/api/v4/user-maps/drafts/m");
  assert.equal(init.method, "PUT");
  const body = JSON.parse(init.body);
  assert.equal(body.name, "NMPZ Misses");
  assert.deepEqual(body.customCoordinates, locs);
  assert.equal(body.coordinates, undefined);
});

test("publishDraft PUTs publish endpoint", async () => {
  const f = fake([{}]);
  await publishDraft(f, "m");
  assert.equal(f.calls[0].url, "https://www.geoguessr.com/api/v4/user-maps/drafts/m/publish");
  assert.equal(f.calls[0].init.method, "PUT");
});

test("makeFetchJson throws ApiError on non-2xx", async () => {
  const fj = makeFetchJson(async () => ({ ok: false, status: 401, text: async () => "" }));
  await assert.rejects(fj("https://www.geoguessr.com/api/v3/likes"), (e) => e instanceof ApiError && e.status === 401);
});

test("makeFetchJson parses json and tolerates empty body", async () => {
  const fj = makeFetchJson(async (url, init) => {
    assert.equal(init.credentials, "same-origin");
    return { ok: true, status: 200, text: async () => (url.endsWith("empty") ? "" : '{"a":1}') };
  });
  assert.deepEqual(await fj("https://x/full"), { a: 1 });
  assert.equal(await fj("https://x/empty"), null);
});
