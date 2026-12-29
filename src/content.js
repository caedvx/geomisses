const browser = globalThis.browser ?? globalThis.chrome;
const pageFetch = globalThis.content?.fetch ? globalThis.content.fetch.bind(globalThis.content) : fetch;

browser.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== "fetchJson") return;
  pageFetch(msg.url, msg.init).then(
    async (res) => reply({ ok: res.ok, status: res.status, body: await res.text() }),
    (e) => reply({ ok: false, status: 0, body: String(e) }),
  );
  return true;
});

// Sent by tap.js, which only the Chromium build has.
window.addEventListener("message", (e) => {
  if (e.source !== window || e.data?.geomisses !== "guess") return;
  browser.runtime.sendMessage({ type: "guess", text: e.data.text }).catch(() => {});
});
