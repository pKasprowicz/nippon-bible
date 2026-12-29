# Offline app

The site is an installable web app (PWA) that works offline. This covers installation, caching,
updates, the reset page and audio playback.

## Install and cache

- `manifest.webmanifest` and `assets/icons/` make it installable (Android Chrome turns it into an app
  with a launcher icon; iOS uses *Add to Home Screen*).
- `sw.js` is a service worker. On install it saves every file listed in `precache.json`, then serves
  the site from that cache. Google Fonts are cached as they are used: the
  stylesheet is refreshed in the background, the font files are downloaded once. `index.html` loads
  the stylesheet without blocking the page, which shows in the system font until the fonts arrive.
  An opaque font copy can't answer the page's request, so it is never saved, and one saved earlier
  is deleted.
- The site's own address (`./`, with or without a `#` route) is answered with the saved `index.html`,
  whether it is a page load or a plain `fetch()`, such as one from a browser extension.
- The deploy runs `node scripts/build-offline.mjs _site`, which writes `precache.json` (every published
  file with a hash of its contents) and stamps `BUILD = '__BUILD__'` in `sw.js` with a hash of the
  whole site. Keep the placeholder in `sw.js`, and don't commit `precache.json`.
- New files and folders are picked up automatically.

## Updates

- Any content change gives a new service worker. An update copies unchanged files from the previous
  cache and downloads only changed files, each from `file?v=<hash>` so the CDN can't hand out an old
  copy.
- The new version downloads in the background. If it finishes while the app is in use, the page
  shows a *Reload* bar; an update still waiting at the next start-up is applied straight away.
- The page checks for updates every 30 minutes and when brought back to the foreground.
- The *Install & offline* page shows the device's version and the server's (fetched with `?fresh=`,
  which the service worker always sends to the network), with *Check for updates* and *Reset and
  reload*. When the app sees a newer version on the server that the browser hasn't installed, it
  offers it with an update bar.

## Reset page

`reset.html` is a standalone page the service worker always fetches from the network (older versions
too, as it isn't in their cache). It unregisters the service worker, deletes the `nb-…` caches and
reloads the newest version; progress in `localStorage` is kept. Use it when a browser is stuck on an
old version.

## Audio playback

Clips play through Web Audio (`playClip` in `assets/app.js`): each is fetched whole, decoded once and
kept (the last 60), so it starts at once. The exercises preload the current and next question's sound.

**Why not `<audio>`:** its range requests and lingering downloads delayed playback and blocked new
service-worker versions from activating.

## Trying it locally

Service workers need `localhost` or HTTPS. Copy the published files to a folder (the deploy publishes
the tracked files listed in [CONTRIBUTING.md](../CONTRIBUTING.md#checks-and-generated-files)), run
`node scripts/build-offline.mjs <folder>` on it, and serve that folder.
