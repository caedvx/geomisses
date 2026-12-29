# GeoMisses

Browser extension for Firefox, Chrome and other Chromium browsers. When you play a map you've liked on GeoGuessr, every round under 3500 points (adjustable) is added to your own misses map. Choose which games count in the popup: Moving, NM and NMPZ. Only NMPZ is on to start with.

It reads only the response GeoGuessr sends back after each guess, so it never sees a round before you've guessed it.

## Setup

1. In GeoGuessr's map maker, create a map (e.g. "My misses").
2. Open the GeoMisses popup, paste the map's link, click Save.
3. Play a liked map in a mode you turned on. The map publishes automatically once it has 5 locations.

## Develop

```sh
npm install
npm test
npm run lint
```

`node tools/build-chromium.mjs <folder>` makes the Chromium version, to load unpacked. Chromium extensions can't read responses, so there `src/tap.js` runs in the page and passes on the reply to each guess.

Load for testing in Firefox: `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → `manifest.json`.

## Sign (permanent install)

Needs an addons.mozilla.org API key (Developer Hub → Tools → Manage API Keys):

```sh
export WEB_EXT_API_KEY=... WEB_EXT_API_SECRET=...
npx web-ext sign -s . --channel unlisted \
  --ignore-files 'test/**' 'docs/**' 'site/**' 'tools/**' 'package*.json' 'README.md' 'src/tap.js' 'icons/*.png'
node tools/release.mjs web-ext-artifacts/<signed>.xpi
```

The last step puts the `.xpi` and the Chromium zip on the site and updates the feed installed Firefox copies read. Push to publish.
