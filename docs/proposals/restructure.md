# Proposal: two modules, Language and Culture

Status: **agreed**, with the recommended choices. All three parts of section 6 are built. Audio for
the First sentences module is not recorded yet.

## 1. The split

| Today | New home |
|-------|----------|
| Guide lesson 1, Pronunciation | **Language** → Sounds |
| Guide lesson 2, Writing & recognition | **Language** → Scripts |
| Guide lessons 3–4, Core words, Phrases | **Language** → Basics |
| Hiragana, Katakana, Kana test | **Language** → Scripts → Kana |
| Kanji course | **Language** → Scripts → Kanji |
| Picture dictionary | **Language** → Words and reading |
| Signs gallery | **Language** → Words and reading |
| Guide overview, lessons 5–10 (situations, subways, etiquette, pitfalls, food, cheat sheet) | **Culture** → Travel guide |
| Cuisine, folklore, pop culture, bathing, railways, festivals handbooks | **Culture** → Handbooks |

- **Judgement calls.** The picture dictionary teaches words and the gallery is reading practice, so both
  are Language. Situations (lesson 5) is full of phrases, but it is organised by place, so it stays in
  Culture and Basics links to it. The cheat sheet stays in Culture and is linked from both.
- **Language chapters inside handbooks** (pop culture 14, bathing 12, railways 13, festivals 12,
  cuisine 14 on texture) stay where they are: they share their handbook's sources and pop-ups. The
  Language page lists them under "Japanese by topic".
- **Lesson numbers.** The travel guide renumbers to 1–6, and the four moved lessons lose "Lesson N" from
  their titles. Page ids and file names stay, so `05-situations` is shown as lesson 1. The 10-day plan
  on the guide overview is rewritten to send readers into both modules.

## 2. Layout

**Home** becomes two large cards, Language and Culture, above a "Continue where you left off" line.
Each card opens a module page (`#/language`, `#/culture`). The thirteen tiles of today move to those
two pages.

**Sidebar** gets a Language / Culture switch and shows only the current module's groups. Opening a page
switches to its module.

**Language page**, top to bottom:

```
Today:  hiragana 12 due · katakana 0 · kanji 5 due           [Review]

1  Sounds        Pronunciation
2  Scripts       Writing overview
                 Kana:   Hiragana → Katakana → Kana test
                 Kanji:  course · parts of kanji
3  Basics        First sentences (new)  · core words · phrases
4  Use it        Picture dictionary · signs gallery · flashcard drill
   By topic      bath, railway, festival, fan and food-texture Japanese
```

Other improvements:

1. **A suggested path.** The numbers show an order without locking anything. One "Next step" button
   picks the first unfinished unit along it.
2. **One review strip** replaces the three review links at the foot of today's home page. Each script
   keeps its own deck.
3. **Compact progress rows** for the courses instead of large descriptive tiles, so the path needs much
   less scrolling on a phone.
4. **Kana as one sub-group** in the sidebar, holding the two courses and the test.

## 3. Radicals in the Kanji course

Kanji memory aids already explain parts, but nothing teaches them as a set, and lesson 2 has a short
radicals table.

**Recommended: teach parts inside the existing units, with one index page.**

- Each unit from 1 to 8 gets a short **"Parts in this unit"** section before its kanji cards: the part,
  its meaning, and the kanji that use it. For example unit 3 has 馬 (駅), 糸 (線) and ⺮ (符); unit 7 has
  氵 (湯, 洗, 温), 亻 (使) and 穴 (空); unit 8 has 門 (開, 閉), 扌 (押) and 阝 (険).
- A new page **Parts of kanji** (`kanji-parts`) lists about 30 parts that occur in the 95 kanji, with
  their positions (left, top, around) and a link to each unit.
- A new `parts` exercise: match a part to its meaning, pick the kanji that contain it, and guess the
  meaning of an unseen compound.
- Studied parts **join the kanji daily review**.
- Call them "parts" and note which one is the dictionary radical: many useful pieces are not radicals.

Alternatives: a separate radicals course before unit 1 (more abstract, delays reading signs), or the
index page alone (cheap, but readers are unlikely to practise it).

Existing units are **not** renumbered or split, and checkpoints do not include parts, so a completed
unit stays completed.

## 4. New module: First sentences

Goal: make and understand simple sentences. It sits in Language → Basics, in a new `basics/` folder.
Japanese is written script · romaji · meaning, so kana are helpful but not required.

| Unit | Teaches |
|------|---------|
| Start | How a Japanese sentence is built; how to use the module |
| 1 | X は Y です, and the negative |
| 2 | Questions with か; this, that, where |
| 3 | Asking for things: ください, お願いします, ありますか |
| 4 | Particles を, に, で, へ, の, も, と |
| 5 | Verbs in the ます form: present, past, negative |
| 6 | い and な adjectives |
| 7 | Numbers, counters, time and prices |
| 8 | Wanting and permission: たい, てもいいですか |
| 9 | Dialogues and final test |

- Each unit: one pattern explained, examples with audio, a quiz, words, a **sentence builder** and
  "say it" prompts. Core words and Phrases remain as the reference pages it links to.
- One new exercise block, `build` (put word tiles in order), with a checkpoint option that marks the
  unit complete. `quiz` and `words` exist already.
- Words practised here join the kana daily review, routed by script as picture words are. Grammar
  patterns are not scheduled for review in the first version.

## 5. Saved progress

**No format change: it stays v3, with the same five keys and the same merge rules.**

| Change | Effect on progress |
|--------|--------------------|
| Pages move between modules and groups | None: progress is keyed by page id, and every existing id stays |
| Guide lessons renumbered on screen | None: only titles and labels change |
| New pages (`kanji-parts`, `basics`, `basics-1`…`basics-9`) | New entries in `nb-done`; older app versions keep them when merging |
| Parts in the kanji review | New item ids `p:氵` inside `nb-kanji`, beside `k:` and `w:` |
| Module hubs `#/language`, `#/culture` | Routes only, nothing saved |

- The `p:` prefix keeps parts that are also kanji (口, 木, 日, 火) separate from the kanji themselves,
  and keeps the "kanji learned" count at 95.
- From reading the code, a device still on the old version keeps `p:` items through export and merge
  and does not ask parts it has no data for. It may ask those that are also kanji (口) as ordinary
  kanji questions, and counts `p:` items in the review's "in your deck" figure. This needs a test with
  the current `progress.js` when built.
- Kanji unit ids must never be renumbered: the engine matches unit numbers to `kanji-N` ids.
- "Reset kanji progress" also resets parts.

## 6. Delivery

Three pull requests into `develop`, no release until you ask:

1. **Restructure:** module pages, sidebar, moved groups, renumbered titles, README and docs.
2. **Parts of kanji:** data, `parts` exercise, review support, a progress compatibility check.
3. **First sentences:** `build` exercise, then the units, with audio and pop-up words.

Node is not installed here and the content check's search-index step crashes under Deno, so CI is the
full check for each.
