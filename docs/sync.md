# Automatic sync

Optional, opt-in sync of saved progress between a reader's devices, without accounts. The manual
link and file transfer ([exercises.md](exercises.md#progress-and-sync)) stays and needs no server.

## How it works

- `assets/sync.js` keeps a random 128-bit sync code in `localStorage` (`nb-sync`). The pairing link
  is `#/sync/<code>`, also shown as a QR code (`assets/vendor/qrcode.js`, qrcode-generator 2.0.4, MIT);
  opening it asks before joining.
- From the code (HKDF) it derives the record id and an AES-GCM key. The server gets the id and the
  encrypted blob, never the code or the key. A lost code cannot be recovered.
- The blob is the transfer format of `assets/progress.js`, so merge rules and the format version are
  the same as for links and files.
- A round fetches the record, merges it, and writes back only if something differs. The write names
  the version it read; if another device wrote first, the round starts again.
- It runs when the app opens, comes back online, is hidden or shown, ten seconds after moving to
  another page, and every five minutes while visible. Offline, the app works from local data and syncs later.
- After merging remote progress, the home tiles, the review overview, the map and the *Sync progress*
  summary redraw. A round in progress is left alone.
- On iPhone an installed app has its own storage and a tapped link opens Safari, so pair the installed
  app by pasting the link.
- A device whose record has been deleted (by *Delete synced copy* or the 12-month cleanup) turns
  sync off rather than uploading it again.

## Server

A Supabase project holds one table and three functions: [scripts/sync/schema.sql](../scripts/sync/schema.sql).
The project URL and publishable key are in `assets/sync.js`; both are public by design. Never put
the secret key or database password in the repository.

- Set up or update: run the whole SQL file in the project's SQL editor.
- Limits: 100,000 characters per record, 100 new records an hour, 4,000 records in all.
- The free plan pauses a project after a quiet week. Sync then shows an error until the project is
  resumed in the dashboard; nothing on the devices is lost.
