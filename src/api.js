const BASE = "https://www.geoguessr.com/api";
const PAGE = 100;
const MAX_PAGES = 20;

export class ApiError extends Error {
  constructor(status, url) {
    super(`GeoGuessr API ${status} for ${url}`);
    this.status = status;
  }
}

export function makeFetchJson(fetchImpl) {
  return async (url, init = {}) => {
    const res = await fetchImpl(url, {
      credentials: "same-origin",
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
    if (!res.ok) throw new ApiError(res.status, url);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
}

export async function getLikedMapIds(fetchJson) {
  const ids = new Set();
  for (let page = 0; page < MAX_PAGES; page++) {
    const items = (await fetchJson(`${BASE}/v3/likes?count=${PAGE}&page=${page}`)) ?? [];
    const before = ids.size;
    for (const item of items) for (const id of [item.id, item.mapId, item.slug]) if (id) ids.add(id);
    if (items.length < PAGE || ids.size === before) break;
  }
  return [...ids];
}

export async function getDraft(fetchJson, mapId) {
  const draft = await fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}`);
  const a = draft.coordinates ?? [];
  const b = draft.customCoordinates ?? [];
  return { draft, locations: a.length >= b.length ? a : b };
}

export async function saveDraft(fetchJson, mapId, draft, locations, previousCount = 0) {
  if (locations.length < previousCount) throw new Error("Refusing to shrink the misses map");
  const { coordinates, ...rest } = draft;
  return fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}`, {
    method: "PUT",
    body: JSON.stringify({ ...rest, customCoordinates: locations }),
  });
}

export function publishDraft(fetchJson, mapId) {
  return fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}/publish`, { method: "PUT", body: "{}" });
}
