// Sanity checks for the course content and the website that renders it.
// Run: node scripts/check-content.mjs
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { posix } from 'node:path';
import vm from 'node:vm';
import { buildSearchIndex } from './build-search.mjs';

// Forward slashes on every system, to match the paths built from folder names below.
const { dirname, join, normalize } = posix;

const errors = [];
const fail = (msg) => errors.push(msg);

// 1. Every page registered in the site exists, and every Markdown page is registered.
const app = readFileSync('assets/app.js', 'utf8');
const entries = [...app.matchAll(/\{ id: '([^']+)', file: '([^']+)'/g)].map((m) => ({ id: m[1], file: m[2] }));
const registered = entries.map((e) => e.file);
const pageFiles = ['lessons', 'hiragana', 'katakana', 'kanji', 'cuisine', 'folklore', 'popculture', 'bathing', 'railways', 'festivals', 'pictures', 'kanatest', 'signs', 'basics'].flatMap((dir) =>
  readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => `${dir}/${f}`));
for (const e of entries) if (!existsSync(e.file)) fail(`assets/app.js lists '${e.id}' but ${e.file} is missing`);
for (const f of pageFiles) if (!registered.includes(f)) fail(`${f} is not listed in LESSONS in assets/app.js`);
const ids = entries.map((e) => e.id);
for (const id of ids) if (ids.indexOf(id) !== ids.lastIndexOf(id)) fail(`duplicate page id '${id}' in assets/app.js`);

// 2. Relative Markdown links resolve.
const mdFiles = ['README.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'AGENTS.md', ...readdirSync('docs').filter((f) => f.endsWith('.md')).map((f) => `docs/${f}`), ...pageFiles];
for (const file of mdFiles) {
  const text = readFileSync(file, 'utf8');
  for (const [, href] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    const target = normalize(join(dirname(file), href.split('#')[0]));
    if (!existsSync(target)) fail(`${file}: broken link '${href}'`);
  }
}

// 3. The flashcard drill can parse its decks from Lesson 2.
const writing = readFileSync('lessons/02-writing.md', 'utf8');
if (!writing.includes('## 2. The kana chart') || !writing.includes('### Modifier')) fail('lessons/02-writing.md: kana chart markers missing (drill depends on them)');
if (!writing.includes('## 4. Survival kanji') || !/\| Sign \| Reading \| Meaning \|/.test(writing)) fail('lessons/02-writing.md: sign-kanji tables missing (drill depends on them)');

// 4. Kana course exercises are well-formed, and each unit only uses characters taught so far.
const COURSES = { hiragana: ['assets/hiragana-data.js', 'NB_KANA'], katakana: ['assets/katakana-data.js', 'NB_KATA'], kanji: ['assets/kanji-data.js', 'NB_KANJI'] };
const WIDGETS = ['cards', 'practice', 'words', 'quiz', 'contrast', 'station', 'map', 'review', 'reset', 'game', 'parts'];
// Blocks checked for "taught so far": these are what the learner must read.
const STRICT = new Set(['cards', 'practice', 'words', 'station']);
const SMALL = 'ゃゅょャュョァィゥェォ';
const isKana = (c) => /[ぁ-ゟァ-ヺー]/.test(c); // hiragana, katakana and ー (not the ・ dot)
const isKanji = (c) => /[\u3400-\u9fff\u3005]/.test(c);
// Splits a "kana:" value into characters, keeping combinations such as きゃ together.
const splitKana = (str) => str.replace(/\s/g, '').match(new RegExp(`.[${SMALL}]?`, 'gu')) || [];
const units = (str) => [...str.replace(/\s/g, '')].filter((c) => !SMALL.includes(c)).length;
let blocks = 0;
for (const [course, [dataFile, global]] of Object.entries(COURSES)) {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(dataFile, 'utf8'), sandbox);
  const DATA = sandbox.window[global];
  const unitOf = {};
  for (const [unit, chars] of Object.entries(DATA.unitChars)) for (const c of chars) unitOf[c] = Number(unit);
  const drilled = new Set();
  for (const file of pageFiles.filter((f) => f.startsWith(course + '/'))) {
    const unit = Number((file.match(/\/0(\d)-/) || [])[1]);
    const lastUnit = Math.max(...Object.keys(DATA.unitChars).map(Number)) + 1; // the real-world unit adds no new characters
    const text = readFileSync(file, 'utf8');
    for (const [, type, body] of text.matchAll(/```([a-z]+)\n([\s\S]*?)```/g)) {
      if (!WIDGETS.includes(type)) continue;
      blocks++;
      const where = `${file} (${type} block)`;
      const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
      const cfg = Object.fromEntries(lines.filter((l) => /^[a-z]+:/.test(l) && !l.includes('|')).map((l) => [l.split(':')[0], l.slice(l.indexOf(':') + 1).trim()]));
      const rows = lines.filter((l) => l.includes('|')).map((l) => l.split('|').map((s) => s.trim()));
      if ((type === 'practice' || type === 'cards') && !cfg.kana) fail(`${where}: missing "kana:"`);
      if (type === 'practice') for (const k of splitKana(cfg.kana || '')) drilled.add(k);
      if (type === 'words' && (rows.length < 2 || rows.some((r) => r.length < 3 || !r[1]))) fail(`${where}: rows need "kana | romaji | meaning"`);
      if (type === 'words' && cfg.mode && !['read', 'listen', 'meaning'].includes(cfg.mode)) fail(`${where}: unknown mode "${cfg.mode}"`);
      if (type === 'words' && cfg.mode === 'meaning' && rows.length < 4) fail(`${where}: meaning mode needs at least 4 words`);
      if (type === 'station' && rows.some((r) => r.length < 3)) fail(`${where}: rows need "kana | romaji | kanji [| prev | next]"`);
      if (type === 'parts' && !(cfg.all === 'yes' || Number(cfg.unit) === unit)) fail(`${where}: needs the page's own "unit:" or "all: yes"`);
      if (type === 'contrast' && rows.some((r) => units(r[0]) !== 2)) fail(`${where}: rows need two characters, e.g. "き さ | cue"`);
      if (type === 'contrast') for (const r of rows) for (const k of r[0].split(/\s+/)) if (!DATA.byChar[k]) fail(`${where}: '${k}' is not in the ${course} course data`);
      if (type === 'quiz') {
        const qs = body.split('\n').filter((l) => l.trim().startsWith('?')).length;
        const right = body.split('\n').filter((l) => /^\s*-.*\*\s*$/.test(l)).length;
        if (!qs || qs !== right) fail(`${where}: each "?" question needs exactly one option marked with *`);
      }
      if (type === 'game') {
        if (!(cfg.pool === 'learned' || (Number(cfg.unit) >= 1 && Number(cfg.unit) <= lastUnit))) fail(`${where}: needs "unit: 1–${lastUnit}" or "pool: learned"`);
        if (unit >= 1 && unit <= lastUnit && Number(cfg.unit) > unit) fail(`${where}: unit ${cfg.unit} game in unit ${unit} uses characters not taught yet`);
      }
      if ((type === 'practice' || type === 'game') && cfg.modes && cfg.modes.split(',').some((m) => !['see', 'pick', 'listen', 'type', 'meaning', 'find'].includes(m.trim()))) fail(`${where}: unknown mode in "${cfg.modes}"`);
      // Every character used must exist in this course's data…
      const texts = [cfg.kana || '', cfg.mix || '', ...rows.map((r) => (type === 'station' ? [r[0], r[3] || '', r[4] || ''] : [r[0]]).join(''))].join('');
      for (const c of texts) {
        // The kanji course checks kanji only (its sign words may contain any kana).
        if (course === 'kanji' ? !isKanji(c) : !isKana(c)) continue;
        if (!unitOf[c]) fail(`${where}: '${c}' is not in the ${course} course data`);
        // …and in units 1–8 it must have been taught already.
        else if (unit >= 1 && unit <= lastUnit && STRICT.has(type) && unitOf[c] > unit) fail(`${where}: '${c}' is taught in unit ${unitOf[c]}, after unit ${unit}`);
      }
    }
  }
  // Parts list only course kanji that exist, and their radicals are among them.
  for (const part of DATA.parts || []) {
    for (const k of part.kanji) if (!DATA.byChar[k]) fail(`${dataFile}: part ${part.p} lists '${k}', which is not in the course`);
    for (const k of part.rad) if (!part.kanji.includes(k)) fail(`${dataFile}: part ${part.p} names '${k}' as radical without listing it`);
    if (part.guess && DATA.byChar[part.guess.k]) fail(`${dataFile}: part ${part.p} asks to guess '${part.guess.k}', which the course teaches`);
  }
  // A character that no practice targets would never reach the daily review.
  const missed = DATA.list.filter((e) => !drilled.has(e.k)).map((e) => e.k);
  if (missed.length) fail(`${course}: no practice block targets ${missed.join(' ')}`);
}

// 4. Handbooks (cuisine, folklore, pop culture): cited chapters, well-formed quizzes, every image present and credited.
const HANDBOOKS = [
  { dir: 'cuisine', sources: 'cuisine/16-sources.md', chapter: /\/(0[1-9]|1[0-4])-/ },
  { dir: 'folklore', sources: 'folklore/15-sources.md', chapter: /\/(0[1-9]|1[0-3])-/ },
  { dir: 'popculture', sources: 'popculture/16-sources.md', chapter: /\/(0[1-9]|1[0-4])-/ },
  { dir: 'bathing', sources: 'bathing/14-sources.md', chapter: /\/(0[1-9]|1[0-2])-/ },
  { dir: 'railways', sources: 'railways/15-sources.md', chapter: /\/(0[1-9]|1[0-3])-/ },
  { dir: 'festivals', sources: 'festivals/14-sources.md', chapter: /\/(0[1-9]|1[0-2])-/ },
];
for (const hb of HANDBOOKS) {
  const credits = readFileSync(hb.sources, 'utf8');
  const usedImages = new Set();
  for (const file of pageFiles.filter((f) => f.startsWith(hb.dir + '/'))) {
    const text = readFileSync(file, 'utf8');
    const chapter = hb.chapter.test(file);
    if (chapter && !text.includes('## Sources for this chapter')) fail(`${file}: missing "## Sources for this chapter"`);
    if (chapter && !text.includes('```quiz')) fail(`${file}: missing the self-check quiz`);
    if (text.includes('<!-- figure') || text.includes('{{fig:')) fail(`${file}: figure placeholder left in the text`);
    for (const [, body] of text.matchAll(/```quiz\n([\s\S]*?)```/g)) {
      blocks++;
      for (const q of body.split(/^\? /m).slice(1)) {
        const correct = q.split('\n').filter((l) => /^- .*\*\s*$/.test(l)).length;
        if (correct !== 1) fail(`${file}: quiz question "${q.split('\n')[0].slice(0, 50)}" needs exactly one answer marked *`);
      }
    }
    for (const [, src] of text.matchAll(/<img[^>]*\ssrc="([^"]+)"/g)) {
      const target = normalize(join(dirname(file), src));
      usedImages.add(target);
      if (!existsSync(target)) fail(`${file}: image '${src}' is missing`);
      if (!credits.includes(src.split('/').pop())) fail(`${file}: image '${src}' has no entry in ${hb.sources}`);
    }
    for (const m of text.matchAll(/<img(?![^>]*\salt="[^"]+")[^>]*>/g)) fail(`${file}: image without alt text: ${m[0].slice(0, 60)}`);
    // Wikipedia is further reading only: never in a source list.
    const sourcesAt = text.indexOf('## Sources for this chapter');
    if (sourcesAt >= 0 && /wikipedia\.org/.test(text.slice(sourcesAt))) fail(`${file}: Wikipedia link in the chapter's source list`);
    for (const [, url] of text.matchAll(/\]\((https:\/\/en\.wikipedia\.org\/[^)\s]*)\)/g)) {
      if (!/^https:\/\/en\.wikipedia\.org\/wiki\/[^#\s]+$/.test(url)) fail(`${file}: malformed Wikipedia link ${url}`);
    }
  }
  if (existsSync(`${hb.dir}/img`)) {
    for (const f of readdirSync(`${hb.dir}/img`)) if (!usedImages.has(`${hb.dir}/img/${f}`)) fail(`${hb.dir}/img/${f} is not used by any page`);
  }
}

// 4c. Picture dictionary: every ```picture block names a scene with an SVG and a word table, and every
// drawn object has a word (scripts/pictures/build.py writes all three).
{
  const scenes = JSON.parse(readFileSync('pictures/scenes.json', 'utf8'));
  const used = new Set();
  for (const file of pageFiles.filter((f) => f.startsWith('pictures/'))) {
    const text = readFileSync(file, 'utf8');
    for (const [, id] of text.matchAll(/```picture\n([\w-]+)\n```/g)) {
      used.add(id);
      if (!scenes[id]) { fail(`${file}: unknown picture '${id}'`); continue; }
      if (!existsSync(`pictures/img/${id}.svg`)) fail(`${file}: pictures/img/${id}.svg is missing`);
      if (!new RegExp(`<!-- words:${id} -->\\n\\| Japanese`).test(text)) fail(`${file}: picture '${id}' has no word table (run scripts/pictures/build.py)`);
      const svg = existsSync(`pictures/img/${id}.svg`) ? readFileSync(`pictures/img/${id}.svg`, 'utf8') : '';
      const drawn = [...svg.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1]);
      for (const it of scenes[id].items) {
        if (!drawn.includes(it.id)) fail(`pictures/img/${id}.svg: no drawing for '${it.id}'`);
        for (const k of ['ja', 'kana', 'ro', 'en']) if (!it[k]) fail(`pictures/scenes.json: ${id}/${it.id} has no ${k}`);
      }
    }
  }
  for (const id of Object.keys(scenes)) if (!used.has(id)) fail(`pictures/scenes.json: picture '${id}' is not used by any page`);
}

// 4d. Kana tests: every ```kanatest block has a known kind and level, and word tests have words.
for (const file of pageFiles.filter((f) => f.startsWith('kanatest/'))) {
  const text = readFileSync(file, 'utf8');
  for (const [, body] of text.matchAll(/```kanatest\n([\s\S]*?)```/g)) {
    const cfg = Object.fromEntries([...body.matchAll(/^(\w+):\s*(.*)$/gm)].map((m) => [m[1], m[2].trim()]));
    const rows = body.split('\n').filter((l) => l.includes('|'));
    if (!['read', 'listen', 'twins', 'lookalike', 'words', 'exam'].includes(cfg.kind)) fail(`${file}: kanatest '${cfg.title}' has unknown kind '${cfg.kind}'`);
    if (cfg.level && !['basic', 'voiced', 'combo', 'all'].includes(cfg.level)) fail(`${file}: kanatest '${cfg.title}' has unknown level '${cfg.level}'`);
    if (cfg.kind === 'words' && rows.length < 4) fail(`${file}: kanatest '${cfg.title}' needs at least 4 word rows`);
    for (const r of rows) if (r.split('|').length < 3) fail(`${file}: kanatest row "${r}" needs word | romaji | meaning`);
  }
}

// 4e. First sentences: every tile to build with has its romaji.
for (const file of pageFiles.filter((f) => f.startsWith('basics/'))) {
  for (const [, body] of readFileSync(file, 'utf8').matchAll(/```build\n([\s\S]*?)```/g)) {
    blocks++;
    for (const row of body.split('\n').filter((l) => l.includes('|'))) {
      const [ja, ro, en, extra] = row.split('|').map((s) => s.trim());
      const count = (s) => s.split(/\s+/).filter(Boolean).length;
      if (!ja || !ro || !en || count(ja) !== count(ro)) fail(`${file}: build row "${row}" needs matching Japanese and romaji tiles, and a meaning`);
      if (extra && extra.split(/\s+/).some((x) => !/^[^:]+:[^:]+$/.test(x))) fail(`${file}: build row "${row}" has a wrong tile without romaji`);
    }
  }
}

// 4b. Installable offline app: manifest icons exist; the service worker can be stamped at deploy.
const manifest = JSON.parse(readFileSync('manifest.webmanifest', 'utf8'));
for (const icon of manifest.icons || []) if (!existsSync(icon.src)) fail(`manifest.webmanifest: icon ${icon.src} is missing`);
if (!(manifest.icons || []).some((i) => /maskable/.test(i.purpose || ''))) fail('manifest.webmanifest: needs a maskable icon for Android');
if (!readFileSync('sw.js', 'utf8').includes("'__BUILD__'")) fail("sw.js: the BUILD = '__BUILD__' placeholder is missing (the deploy stamps it)");
if (!readFileSync('index.html', 'utf8').includes('rel="manifest"')) fail('index.html: the manifest link is missing');

// 5. The search index builds, covers every page, and links each section to a unique heading.
const searchSections = buildSearchIndex();
for (const e of entries) if (!searchSections.some(([page]) => page === e.id)) fail(`search index: no text found for '${e.id}'`);
const sectionKeys = searchSections.map(([page, slug]) => page + '/' + slug);
for (const k of sectionKeys) if (sectionKeys.indexOf(k) !== sectionKeys.lastIndexOf(k)) fail(`search index: two sections share the link #/${k}`);
for (const [page, slug, heading] of searchSections) if (slug && !heading.trim()) fail(`search index: empty heading at #/${page}/${slug}`);

// 5b. Photo gallery: every photo is public domain or CC0, credited, and present in both sizes.
{
  const dir = 'assets/signs/';
  const { kinds, photos } = JSON.parse(readFileSync(dir + 'photos.json', 'utf8'));
  const kindIds = kinds.map((k) => k.id);
  for (const p of photos) {
    const where = `${dir}photos.json: ${p.file}`;
    for (const f of ['file', 'title', 'kind', 'author', 'license', 'source', 'w', 'h']) if (!p[f]) fail(`${where}: missing '${f}'`);
    if (!['CC0', 'Public domain'].includes(p.license)) fail(`${where}: license '${p.license}' is not public domain or CC0`);
    if (!kindIds.includes(p.kind)) fail(`${where}: unknown kind '${p.kind}'`);
    if (!/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(p.source || '')) fail(`${where}: source must be a Wikimedia Commons file page`);
    if (!existsSync(dir + p.file)) fail(`${where}: the photo is missing`);
    if (!existsSync(dir + 'thumbs/' + p.file)) fail(`${where}: the thumbnail is missing`);
  }
  const listed = new Set(photos.map((p) => p.file));
  if (listed.size !== photos.length) fail(`${dir}photos.json: a photo is listed twice`);
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.jpg'))) if (!listed.has(f)) fail(`${dir}${f} is not listed in photos.json`);
  for (const f of readdirSync(dir + 'thumbs')) if (!listed.has(f)) fail(`${dir}thumbs/${f} is not listed in photos.json`);
}

// 5c. Recorded audio: every clip listed exists, every MP3 is listed.
{
  const dir = 'assets/audio/';
  const { clips } = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
  const files = new Set(Object.values(clips));
  for (const f of files) if (!existsSync(dir + f)) fail(`${dir}index.json lists ${f}, which is missing`);
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.mp3'))) if (!files.has(f)) fail(`${dir}${f} is not listed in index.json`);
}

// 5d. Pop-ups: every Japanese word on a reading page (outside exercises) has a dictionary entry,
//     and the fetched substance and link data are present.
{
  const { execFileSync } = await import('node:child_process');
  const tmp = join(tmpdir(), 'nb-terms-report.json');
  execFileSync(process.execPath, ['scripts/build-terms.mjs', '--report', tmp]);
  const miss = JSON.parse(readFileSync(tmp, 'utf8'));
  for (const [text, page] of miss.ja) fail(`terms: no pop-up entry for 「${text}」 (${page}); add it to terms/words.tsv`);
  for (const f of ['terms/substances.json', 'terms/entities.json']) if (!existsSync(f)) fail(`${f} is missing (run scripts/terms/fetch-*.py)`);
}

// 6. VERSION is semver and has a CHANGELOG entry.
const version = readFileSync('VERSION', 'utf8').trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`VERSION '${version}' is not x.y.z`);
if (!readFileSync('CHANGELOG.md', 'utf8').includes(`## [${version}]`)) fail(`CHANGELOG.md has no section for ${version}`);

if (errors.length) {
  for (const e of errors) console.error(`::error::${e}`);
  process.exit(1);
}
console.log(`OK: ${entries.length} pages, ${mdFiles.length} Markdown files, ${blocks} exercises checked, version ${version}`);
