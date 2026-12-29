# Nippon Bible

A static site (GitHub Pages, installable and offline) teaching Japanese to European travellers.
Pages are Markdown in the content folders; `assets/app.js` fetches and renders them, and fenced
blocks become interactive widgets. There is no build step for local preview.

## Commands

- Content check (CI runs it on every PR): `node scripts/check-content.mjs`
- Preview: `python3 -m http.server 8000`
- Search index / pop-up dictionary (for local testing): `node scripts/build-search.mjs .`,
  `node scripts/build-terms.mjs` (`--report missing.json` lists text with no pop-up)
- Audio: `node scripts/audio/build-audio.mjs --report audio-report.txt` (needs Open JTalk and ffmpeg)
- Pictures: `python3 scripts/pictures/build.py`; diagrams: `python3 scripts/diagrams/<handbook>.py`

## Rules

- Git flow: branch `feature/<name>` from `develop`; PRs into `develop`. `main` takes only
  `release/x.y.z` and `hotfix/x.y.z`. Add changes under `## [Unreleased]` in `CHANGELOG.md`.
- Register every new page in `LESSONS` in `assets/app.js`.
- Write Japanese as `script · romaji · meaning`, Hepburn romaji with macrons.
- Handbook claims need a citation to the chapter's source list; never cite Wikipedia.
- After changing Japanese text: re-record audio and make sure `check-content` reports no missing
  pop-up (add words to `terms/words.tsv`).
- Never edit generated files by hand (picture SVGs, `pictures/scenes.json` and the word tables
  between `<!-- words -->` markers, `dia-*`/`mol-*` diagrams, audio clips, `terms/substances.json`,
  `terms/entities.json`); change their source script and rebuild.
- Never commit `search-index.json`, `assets/terms.json` or `precache.json`; keep the `'__BUILD__'`
  placeholder in `sw.js`.
- Saved progress: a new field needs the compact form and merge rules in `assets/progress.js`.

## Docs

[docs/overview.md](docs/overview.md) maps tasks to docs: [content](docs/content.md),
[exercises](docs/exercises.md), [offline](docs/offline.md), [audio](docs/audio.md),
[pop-ups and search](docs/lookup.md), [sync](docs/sync.md). Workflow and releases: [CONTRIBUTING.md](CONTRIBUTING.md).
Update the matching doc when you change the behaviour it describes.
