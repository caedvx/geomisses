# GeoMisses

Firefox extension. When you play an NMPZ game on a map you've liked on GeoGuessr, every round under 3500 points (adjustable) is added to your own "NMPZ Misses" map.

It reads only the response GeoGuessr sends back after each guess, so it never sees a round before you've guessed it.

## Setup

1. In GeoGuessr's map maker, create a map (e.g. "NMPZ Misses").
2. Open the GeoMisses popup, paste the map's link, click Save.
3. Play NMPZ on a liked map. The map publishes automatically once it has 5 locations.

## Develop

```sh
npm install
npm test
npm run lint
```

Load for testing: `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → `manifest.json`.

## Sign (permanent install)

Needs an addons.mozilla.org API key (Developer Hub → Tools → Manage API Keys):

```sh
npx web-ext sign -s . --channel unlisted --api-key "$AMO_JWT_ISSUER" --api-secret "$AMO_JWT_SECRET" \
  --ignore-files 'test/**' 'docs/**' 'package*.json' 'README.md'
```

The signed `.xpi` lands in `web-ext-artifacts/`; open it in Firefox to install.
