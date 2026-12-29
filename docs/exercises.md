# Exercises and progress

How the interactive course widgets work, the blocks that embed them, and how progress is saved
and transferred. The rules for what a unit may contain are in [content.md](content.md#kana-and-kanji-courses).

## Engine

- Character data (readings, memory aids, look-alikes, which unit teaches what, the grid layout)
  lives in `assets/hiragana-data.js`, `assets/katakana-data.js` and `assets/kanji-data.js`.
- The exercise engine, `assets/kana-engine.js`, runs one instance per script, so each course keeps
  its own progress. The site picks the engine from the page's group in `LESSONS` in `assets/app.js`.
- Kanji entries also carry a `meaning`, other accepted readings (`alt`) and a kana reading for audio
  (`say`); that enables the `meaning` and `find` question modes.
- Parts of kanji (`parts` in `assets/kanji-data.js`: meaning, position, the course kanji that contain
  each, which of those have it as dictionary radical, and an untaught kanji to guess) are reviewed as
  `p:` items beside the `k:` kanji. A part that is also a kanji (口, 木) is a separate item.
- The kana test (`assets/kana-test.js`) reuses the hiragana and katakana data; see
  [content.md](content.md#kana-test).
- The home and module pages are built in `showHome()`, `showLanguage()` and `showCulture()` in
  `assets/app.js`.
- After a correct answer the exercises wait for the answer's sound to finish (at most 4 s more,
  1.5 s in speed rounds) before showing the next question, so it isn't cut off. They preload the
  current and next question's sound (`ctx.preload`); see [offline.md](offline.md#audio-playback).

## Blocks

Pages embed exercises as fenced code blocks, which the website turns into interactive widgets (on
GitHub they show as plain text). The content check verifies their syntax.

| Block | Content | Purpose |
|-------|---------|---------|
| ` ```cards ` | `kana: かきくけこ` | Character cards with memory aid and audio |
| ` ```practice ` | `kana:` targets, `mix:` earlier characters, `modes: see,pick,listen,type` (kanji also `meaning`, `find`), `count:`, optional `timer: 60` (speed round), `checkpoint: yes` (90% marks the unit complete), `title:` | Kana drill; adds the targets to the daily review |
| ` ```words ` | rows `kana \| romaji \| meaning \| optional context`, optional `mode: listen` or `mode: meaning` (pick the meaning; needs 4+ words), `romaji: yes` (show the reading, for pages that don't require kana), `title:` | Read (type), listen-and-choose, or guess-the-meaning for real words |
| ` ```station ` | rows `kana \| romaji \| kanji \| prev \| next`, optional `color:` | Read a station sign |
| ` ```contrast ` | rows `き さ \| cue` | Look-alike discrimination |
| ` ```parts ` | `unit: N` or `all: yes` (kanji only) | Cards for the parts in that unit's kanji and a drill that adds them to the daily review; `all: yes` lists every part |
| ` ```build ` | rows `Japanese tiles \| romaji tiles \| meaning \| wrong tiles as か:ka`, tiles split by spaces (`_` joins words on one tile), optional `checkpoint: yes`, `title:` | Build a sentence by tapping words into order |
| ` ```quiz ` | `? question`, `- option` (mark the right one with `*`), `> explanation` | Multiple-choice questions |
| ` ```game ` | `unit: N` (every character from units 1–N, with unit N's new ones boosted) or `pool: learned` (the review deck), `modes:`, `title:` | Endless adaptive game with live per-character proficiency |
| ` ```review `, ` ```map `, ` ```reset ` | empty | Daily spaced review, progress map, progress reset |
| ` ```kanatest ` | see [content.md](content.md#kana-test) | A kana test |
| ` ```picture `, ` ```gallery ` | see [content.md](content.md#picture-dictionary) | Picture dictionary scene, signs gallery |

## Review schedule

- The daily review is a Leitner system: `INTERVAL_DAYS` in `assets/kana-engine.js` gives the days
  until the next review for each box; a miss sends an item back to box 1, due again today.
- Scheduling is by **local calendar day**, not by 24-hour periods (`dayStart`, `dueIn`, `isDue`):
  `due` is the timestamp of local midnight at the start of the due day, and an item counts as due
  until the end of today. This lets a learner do each day's review at any time of day.
- `isDue` also accepts saved stamps with a time of day (from earlier versions), treating them as due
  on that calendar day, so the saved format and progress transfer did not change.
- The review asks at most 40 due items per round (`ROUND`); the result screen offers the next round
  until nothing is due, then names the next review day and its item count (`nextReviewText`).
- Characters join the deck when a `practice` block that targets them is finished; a passed
  checkpoint adds every character of its unit. `catchUp()` adds characters missing from a completed
  unit (page marked done and at least one of its characters in the deck), due today, with `last: 0`
  so imported progress wins. The content check requires every character to be a practice target.
- Only items the review can ask count as due (`askable`): a character item needs an entry in the
  course data, or it would stay due for ever. The home tile (`summary()`) uses the same test.
- The streak (`streak`) counts consecutive calendar days with any review, practice or extra practice.

## Progress and sync

- All progress is in `localStorage`: `nb-done` (completed pages), `nb-done-at` (when each page was
  marked or unmarked), `nb-hira`, `nb-kata` and `nb-kanji` (review deck, game stats, best scores,
  streak days, last reset; format `v: 3`), plus per-device preferences `nb-theme`, `nb-deck` and `nb-last` (the last page opened).
- Merging must be safe to repeat and give the same result in either direction. For pages the latest
  mark or unmark wins. A course reset leaves an empty store with its time (`reset`); merging then
  drops items and game stats not practised since, and, from a copy that hadn't seen the reset, its
  best scores and the streak days up to the reset day.
- Incoming data is untrusted: merging ignores times that are negative or more than two days ahead,
  so a new time field has to pass the same check in `assets/progress.js`.
- Change `nb-done` through `setDone` in `assets/app.js`, so the time is recorded.
- `assets/progress.js` packs the first five into a compact, deflate-compressed, base64url code for
  transfer links (`#/import/<code>`) and files, and merges imports. Automatic sync uses the same
  format and merge; see [sync.md](sync.md).
- If you add a field to saved progress, add it to the compact form and the merge rules there too,
  and bump the format version if old codes can't express it.
