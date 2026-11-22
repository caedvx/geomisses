const BASE = "https://www.geoguessr.com/api";
const PAGE = 100;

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

export function getGame(fetchJson, token) {
  return fetchJson(`${BASE}/v3/games/${token}`);
}

export async function getLikedMapIds(fetchJson) {
  const ids = [];
  for (let page = 0; ; page++) {
    const items = (await fetchJson(`${BASE}/v3/likes?count=${PAGE}&page=${page}`)) ?? [];
    for (const item of items) {
      const id = item.id ?? item.mapId ?? item.slug;
      if (id) ids.push(id);
    }
    if (items.length < PAGE) return ids;
  }
}

export async function getDraft(fetchJson, mapId) {
  const draft = await fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}`);
  return { draft, locations: draft.coordinates ?? draft.customCoordinates ?? [] };
}

export function saveDraft(fetchJson, mapId, draft, locations) {
  const { coordinates, ...rest } = draft;
  return fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}`, {
    method: "PUT",
    body: JSON.stringify({ ...rest, customCoordinates: locations }),
  });
}

export function publishDraft(fetchJson, mapId) {
  return fetchJson(`${BASE}/v4/user-maps/drafts/${mapId}/publish`, { method: "PUT", body: "{}" });
}
