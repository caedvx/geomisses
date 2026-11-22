const BASE = "https://www.geoguessr.com/api";
const PAGE = 100;
const MAX_PAGES = 20;

export class ApiError extends Error {
  constructor(status, url, detail = "") {
    super(`GeoGuessr API ${status} for ${url}${detail ? `: ${detail.slice(0, 300)}` : ""}`);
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
    const text = await res.text();
    if (!res.ok) throw new ApiError(res.status, url, text);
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
  const draft = await fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}`, { cache: "no-store" });
  const a = draft.coordinates ?? [];
  const b = draft.customCoordinates ?? [];
  return { draft, locations: a.length >= b.length ? a : b };
}

const toCoordinate = ({ lat, lng, heading, pitch, zoom, panoId, extra }) =>
  extra ? { lat, lng, heading, pitch, zoom, panoId, extra } : { lat, lng, heading, pitch, zoom, panoId };

export async function saveDraft(fetchJson, mapId, draft, locations, previousCount = 0) {
  if (locations.length < previousCount) throw new Error("Refusing to shrink the misses map");
  return fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}`, {
    method: "PUT",
    body: JSON.stringify({
      name: draft.name,
      description: draft.description ?? "",
      avatar: draft.avatar,
      regions: draft.regions ?? [],
      customCoordinates: locations.map(toCoordinate),
      tags: draft.tags ?? [],
      maxErrorDistance: draft.maxErrorDistance,
      hasCustomErrorDistance: draft.hasCustomErrorDistance ?? false,
      version: (draft.version ?? 0) + 1,
    }),
  });
}

export function publishDraft(fetchJson, mapId) {
  return fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}/publish/`, { method: "PUT", body: "{}" });
}
