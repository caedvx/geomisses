const pageFetch = globalThis.content?.fetch ? globalThis.content.fetch.bind(globalThis.content) : fetch;

browser.runtime.onMessage.addListener((msg) => {
  if (msg?.type !== "fetchJson") return;
  return pageFetch(msg.url, msg.init).then(
    async (res) => ({ ok: res.ok, status: res.status, body: await res.text() }),
    (e) => ({ ok: false, status: 0, body: String(e) }),
  );
});
