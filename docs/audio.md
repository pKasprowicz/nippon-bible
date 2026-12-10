# Recorded audio

Tap-to-listen and the listening exercises play recordings from `assets/audio/` (`index.json` maps
each phrase, exactly as the app speaks it, to an MP3). A phrase without a recording falls back to the
browser's own Japanese voice. Playback is described in [offline.md](offline.md#audio-playback).

## Re-recording

After changing Japanese text, re-record:

```sh
sudo apt-get install open-jtalk open-jtalk-mecab-naist-jdic ffmpeg
node scripts/audio/build-audio.mjs --report audio-report.txt
```

- The script collects every phrase the app can speak (tap-to-listen text on all pages except the
  sources pages, the kana and kanji course data, word and station lists) and records it with Open
  JTalk and the HTS voice "Takumi" from the MMDAgent project.
- The voice is kept with its licence in `scripts/audio/voice/` (CC BY 3.0). The credit is in the
  README and on the *Install & offline* page; keep both.
- The content check verifies that every clip in `index.json` exists and no MP3 is unused.

## Readings

- Single kana are recorded in katakana, so は and へ aren't read as the particles "wa" and "e".
- Single kanji, and lists of them, are read as `assets/kanji-data.js` teaches them.
- `scripts/audio/readings.json` gives the right reading where Open JTalk's is wrong (menu words,
  sound changes such as タラバ蟹 *tarabagani*); `_skip` lists phrases with no reliable reading.
- The report lists every phrase whose pronunciation differs from the romaji the course gives
  (`DIFF`), and kanji phrases with no romaji to compare (`KANJI`). Check both before committing, and
  fix wrong readings in `readings.json`.

## Clip format

Each clip keeps 0.15 s before and 0.4 s after the speech, so phones don't swallow the start and the
voice fades out naturally. It gets one even gain (peak −1.5 dB, no compression) and is encoded as
48 kbps / 24 kHz mono MP3.
