// Chromium only: extensions there can't read responses, so this runs in the page and passes on the reply to each guess.
(() => {
  const GUESS = /^https:\/\/www\.geoguessr\.com\/api\/v3\/games\/[A-Za-z0-9]+(?:\?.*)?$/;
  const isGuess = (method, url) => {
    try {
      return String(method).toUpperCase() === "POST" && GUESS.test(new URL(url, location.href).href);
    } catch {
      return false;
    }
  };
  const pass = (text) => window.postMessage({ geomisses: "guess", text }, location.origin);

  const pageFetch = window.fetch;
  window.fetch = function (input, init) {
    const reply = Reflect.apply(pageFetch, this, arguments);
    const request = input instanceof Request ? input : null;
    if (isGuess(init?.method ?? request?.method ?? "GET", request?.url ?? input)) {
      reply.then((res) => res.ok && res.clone().text().then(pass)).catch(() => {});
    }
    return reply;
  };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    if (isGuess(method, url)) {
      this.addEventListener("load", () => {
        if (this.status < 200 || this.status > 299) return;
        if (this.responseType === "" || this.responseType === "text") pass(this.responseText);
        else if (this.responseType === "json") pass(JSON.stringify(this.response));
      }, { once: true });
    }
    return Reflect.apply(open, this, arguments);
  };
})();
