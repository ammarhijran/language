import { tx, fill } from '../moreLabels.js';
import { readingLabel as tr } from '../readingLabels.js';
import { IN_ENGLISH, countOf, percent, xpGain } from '../labels.js';
import { languageLabels } from './language.js';
// Read & Listen: graded dialogues, stories, everyday texts, speeches, proverbs and tongue twisters.
//   #/read                         the list, with level and kind filters
//   #/read/<id>                    the reader: player bar, lines, glossary, questions
//   #/read/<id>/gaps               fill the gaps: a glossary word is missing in each line
//   #/read/<id>/practice/<mode>    speeches: repeat line by line, shadow, record (proverbs, twisters: repeat, shadow)
//   #/read/<id>/roleplay/<n>       dialogues: play one of the speakers
// Texts load on demand (js/reader.js), so the first visit renders a short
// loading state and fills in; later visits render straight away.
import { h, icon, set, bindKeys, meter, motionOff, dialogKey } from '../ui.js';
import { voiceBanner, diffLine, praiseLine, cleanupScope, countedRound, backLink, readingText, devicePref, setDevicePref, bottomSheet, askFirst, recognitionHint, englishForNow, titlesInEnglish } from '../components.js';
import { voiceFix } from './word.js';
import { rich } from './grammar.js';
import * as speech from '../speech.js';
import { keepScreenOn } from '../native.js';
import { newCard } from '../srs.js';
import { textSentences, MIN_SENTENCES } from '../sentences.js';
import {
  KINDS, LEVELS, REGISTERS, canPractise, practiceModes, gapItems, MIN_GAPS, loadTexts, cachedTexts, sortTexts, filterTexts, estimateMinutes, speakerIndex,
  canRolePlay, nextText, findWord, fadeLine, SHADOW_ROUNDS, createPlayer, listenTimeout,
  scoreLine, verdict, recordClip, playClip, clock, recordLimit, isLongRead, ownTextFor, splitIntoLines, OWN_LINES_MAX, markAll, withMarks, extraGlossary, newWords, NEW_WORDS_MAX,
} from '../reader.js';

/** Why a text is silent, in the words of every other page; only a voice that is there and fails gets the general ones. */
export const silentBecause = (lang, voices = speech) => voices.whySilent(lang)
  || tr('Audio isn’t available - check that a voice is installed for this language.');

// The Learn screen's entry card lives in reader.js, so Learn doesn't load this view.
export { readLink } from '../reader.js';

const MODES = [
  { id: 'repeat', emoji: '🔁', title: 'Listen & repeat', short: 'Repeat', hint: 'Hear each line, then say it yourself.' },
  { id: 'shadow', emoji: '👥', title: 'Shadowing', short: 'Shadow', hint: 'Speak along with the voice while the text fades out over three rounds.' },
  { id: 'record', emoji: '🎙️', title: 'Record the speech', short: 'Record', hint: 'Give the whole speech, then compare it with the model.' },
];
const modesOf = (text) => MODES.filter((m) => practiceModes(text).includes(m.id));
const TRANSLATION = { show: 'Shown', tap: 'On tap', hide: 'Hidden' };

// Icons the shared set doesn't have.
const GLYPHS = {
  pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
  prev: '<path d="M18 19 9 12l9-7z" fill="currentColor" stroke="none"/><path d="M6 5v14"/>',
  next: '<path d="m6 5 9 7-9 7z" fill="currentColor" stroke="none"/><path d="M18 5v14"/>',
};
function glyph(name, size = 20) {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name]}</svg>`;
  return span;
}

const reduceMotion = motionOff;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const href = (...parts) => `#/read/${parts.map((p) => encodeURIComponent(p)).join('/')}`;
const pct = (x) => percent(Math.round(x * 100));
const textAttrs = (lang) => ({ lang: lang.code, dir: lang.dir });

/**
 * What to hand ctx.say for a line or glossary item: the entry itself when the
 * pack can use it (its reading, pausal forms, an Egyptian voice for a text in
 * dialect), else just its text.
 */
function sayable(ctx, text, entry) {
  if (typeof ctx.lang.speech !== 'function') return entry.tr;
  return text?.dialect && !entry.dialect ? { ...entry, dialect: text.dialect } : entry;
}

/** Reader options, remembered on this device (settings aren't synced). */
function prefs(ctx) {
  const s = ctx.settings;
  return {
    slow: s.readSlow === true,
    translation: TRANSLATION[s.readTranslation] ? s.readTranslation : 'show',
    reading: s.readReading !== false,
  };
}

// The list's filters last while the app is open.
const filters = { level: 'all', kind: null };

// ---------- Small pieces ----------

const targetName = lang => languageLabels(lang.from).names[lang.code] || lang.name;
const lineCount = n => tr(n === 1 ? '{0} line' : '{0} lines', n);

function registerBadge(reg) {
  const r = REGISTERS[reg];
  return r ? h('span', { class: `badge ${r.cls}` }, tr(r.label)) : null;
}
const dialectBadge = (d) => (d ? h('span', { class: 'badge read-dialect' }, d === 'Egyptian' ? `🇪🇬 ${tr('Egyptian')}` : d) : null);
const levelBadge = (level) => h('span', { class: `badge level-${level}` }, level);
const longBadge = (t) => (isLongRead(t) ? h('span', { class: 'badge read-long' }, tr('Long read')) : null);

function toggle(label, on, onChange, extra = {}) {
  const btn = h('button', {
    type: 'button', class: `pill read-toggle${on ? ' selected' : ''}`, 'aria-pressed': String(on), ...extra,
    onclick: () => {
      const now = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(now));
      btn.classList.toggle('selected', now);
      onChange(now);
    },
  }, label);
  return btn;
}

/** A label with a shorter form for narrow screens (CSS picks one). */
const label = (long, short) => [h('span', { class: 'read-long' }, long), h('span', { class: 'read-short', 'aria-hidden': 'true' }, short)];

/** Focus a heading that arrived after the screen rendered (texts loaded later). */
function focusHeading(root) {
  const el = root.querySelector('h1');
  const a = document.activeElement;
  if (!el || (a && a !== document.body && a !== document.getElementById('view') && a.isConnected)) return;
  el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

// The side navigation on wide screens does not cover the bottom of the text.
// Read actual layout so resizing the window also moves the sticky player.
function bottomInset(tabs) {
  return tabs && tabs.offsetWidth >= document.documentElement.clientWidth ? tabs.offsetHeight : 0;
}

// Large text can wrap the player over most of a short screen. Let it scroll
// with the text if pinning it would leave less than half the reading area.
function stickUnderTopbar(ctx, el) {
  const header = document.querySelector('.topbar');
  const tabs = document.querySelector('.tabbar');
  const place = () => {
    const parent = el.parentElement;
    if (!parent) return;
    const top = header?.offsetHeight || 0;
    const bottom = bottomInset(tabs);
    const height = el.offsetHeight + 4;
    const sticky = height * 2 <= window.innerHeight - top - bottom;
    el.classList.toggle('read-flow', !sticky);
    parent.style.setProperty('--read-top', `${top}px`);
    parent.style.setProperty('--read-player', `${sticky ? height : 0}px`);
    parent.style.setProperty('--read-bottom', `${bottom}px`);
  };
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
  for (const item of [header, tabs, el]) if (item) observer?.observe(item);
  const frame = requestAnimationFrame(place);
  window.addEventListener('resize', place);
  ctx.onCleanup(() => {
    cancelAnimationFrame(frame);
    observer?.disconnect();
    window.removeEventListener('resize', place);
  });
}

/**
 * Scroll a row into the part of the screen the sticky bars don't cover:
 * centred there when it fits, else with its top just under the bar.
 */
function bringIntoView(row, bar) {
  if (bar?.classList.contains('read-flow')) bar = null;
  const r = row.getBoundingClientRect();
  const topbar = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
  const bottom = window.innerHeight - bottomInset(document.querySelector('.tabbar')) - 8;
  if (r.top >= Math.max(topbar, bar?.getBoundingClientRect().bottom || 0) + 8 && r.bottom <= bottom) return;
  // Aim below where the sticky bar will be once the page has scrolled: a bar
  // still lower down in the page (not stuck yet) moves up with the scroll, so
  // its current position would leave almost no room on a small screen.
  const stuck = bar ? (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight : 0;
  const top = Math.max(topbar, stuck) + 8;
  const delta = r.height > bottom - top ? r.top - top : (r.top + r.bottom) / 2 - (top + bottom) / 2;
  window.scrollBy({ top: delta, behavior: reduceMotion() ? 'auto' : 'smooth' });
}

/** Speaker label, text (with glossary words), reading and translation of one line. */
function lineBody(ctx, text, line, { glossary = null, extra = [], onGloss } = {}) {
  const { lang } = ctx;
  const reading = lang.reading(line);
  const word = (seg) => h('button', {
    type: 'button', class: `gloss${seg.gloss >= glossary.length ? ' gloss-course' : ''}`, 'aria-haspopup': 'dialog', title: (glossary[seg.gloss] || extra[seg.gloss - glossary.length]).en,
    onclick: (e) => { e.stopPropagation(); onGloss(seg.gloss, e.currentTarget); },
  }, seg.text);
  const parts = glossary
    ? withMarks(markAll(lang, line.tr, glossary, extra)).map((p) => (!p.word ? p.text
      : p.before || p.after ? h('span', { class: 'gloss-marks' }, p.before, word(p.word), p.after) : word(p.word)))
    : line.tr;
  return [
    h('p', { class: 'read-tr', ...textAttrs(lang) }, parts),
    readingText(reading, 'reading small read-reading'),
    h('p', { class: 'read-en', ...IN_ENGLISH }, line.en),
    // Proverbs and tongue twisters: what it means, or which sounds it trains.
    line.note ? h('p', { class: 'read-note', ...IN_ENGLISH }, line.note) : null,
  ];
}

function speakerLabel(text, line, spk) {
  if (!line.speaker || spk.size < 2) return null;
  return h('span', { class: 'read-speaker' }, line.speaker);
}
const speakerClass = (line, spk) => (line.speaker && spk.size >= 2 ? ` spk spk-${spk.get(line.speaker) % 5}` : '');

// ---------- List ----------

/** "Stopped at line 5" for a text left part-way (the reader remembers the line), else null. */
function leftAtBadge(t) {
  const at = Number(devicePref(`readPos:${t.id}`, 0)) || 0;
  return at > 0 && at < t.lines.length - 1 ? h('span', { class: 'read-left-at' }, tr('▶ stopped at line {0}', at + 1)) : null;
}

function ownCard(ctx, t) {
  return h('a', { class: 'read-card', href: href(t.id) },
    h('span', { class: 'read-emoji', 'aria-hidden': 'true' }, '✍️'),
    h('span', { class: 'read-card-text' },
      h('b', { ...textAttrs(ctx.lang) }, t.title),
      h('span', { class: 'read-meta' }, h('span', null, lineCount(t.lines.length), ' · ', tr('~{0} min', estimateMinutes(t))), leftAtBadge(t))));
}

/** "My texts": the learner's own texts and the way to add one. */
function ownSection(ctx, own) {
  return h('section', { class: 'read-own' },
    h('div', { class: 'title-row' },
      h('h2', { class: 'section-title' }, tr('My texts')),
      h('a', { class: 'btn small', href: href('new') }, '＋ ', tr('Add a text'))),
    own.length
      ? h('div', { class: 'read-list' }, own.map((t) => ownCard(ctx, t)))
      : h('p', { class: 'hint' }, tr('Paste your own {0} - a self-introduction, a speech, a message your teacher corrected - and practise it line by line: listen, repeat, shadow and record.', targetName(ctx.lang))));
}

/** At the top of the list: the learner's texts when there are some, else one line that leads to adding one. */
function ownTop(ctx, own) {
  if (own.length) return ownSection(ctx, own);
  return h('a', { class: 'quick-link read-own-link', href: href('new') },
    h('span', { class: 'read-emoji', 'aria-hidden': 'true' }, '✍️'),
    h('span', null, h('b', null, tr('Practise your own text')), h('small', null, tr('Paste a speech or an introduction and rehearse it with the voice'))),
    icon('arrow', 18));
}

function textCard(ctx, t) {
  const { lang } = ctx;
  const best = ctx.game.textBest(lang.code, t.id);
  const kind = KINDS[t.kind] || KINDS.story;
  return h('a', { class: `read-card${best != null ? ' done' : ''}`, href: href(t.id) },
    h('span', { class: 'read-emoji', 'aria-hidden': 'true' }, kind.emoji),
    h('span', { class: 'read-card-text' },
      h('b', IN_ENGLISH, t.title),
      h('span', { class: 'read-native', ...textAttrs(lang) }, t.titleNative),
      h('span', { class: 'read-meta' },
        levelBadge(t.level),
        h('span', { dir: 'auto' }, tr(kind.one), ' · ', lineCount(t.lines.length), ' · ', tr('~{0} min', estimateMinutes(t))),
        longBadge(t), registerBadge(t.register), dialectBadge(t.dialect), leftAtBadge(t))),
    best != null
      ? h('span', { class: 'read-score' }, h('span', { 'aria-hidden': 'true' }, '✓'), h('small', null, h('span', { class: 'read-sr' }, tr('Done, best score'), ' '), pct(best)))
      : null);
}

function emptyState(ctx) {
  const { lang } = ctx;
  return h('section', { class: 'card read-empty' },
    h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, '🎧'),
    h('h2', null, tr('{0} texts are coming soon', targetName(lang))),
    h('p', { class: 'muted' }, lang.code === 'ar'
      ? tr('Dialogues, stories and short speeches in Modern Standard Arabic - with everyday Egyptian versions where people speak differently - are being written. Each will have audio line by line, a glossary and questions.')
      : tr('Dialogues, stories and short speeches are being written. Each will have audio line by line, a glossary and questions.')),
    h('div', { class: 'actions stack' },
      lang.grammar?.length ? h('a', { class: 'btn primary wide', href: '#/grammar' }, tr('{0} grammar', targetName(lang)), icon('arrow', 18)) : null,
      h('a', { class: 'btn wide', href: '#/learn' }, tr('Back to topics'))));
}

function listView(ctx, texts, own = []) {
  const { lang } = ctx;
  const all = sortTexts(texts);
  const head = [
    backLink(ctx, '#/learn/g/read', tr('Learn')),
    h('h1', null, tr('Read & Listen')),
  ];
  if (!all.length) return [...head, ownTop(ctx, own), emptyState(ctx)];

  const done = all.filter((t) => ctx.game.textBest(lang.code, t.id) != null).length;
  const listEl = h('div', { class: 'read-list' });
  const status = h('p', { class: 'read-sr', role: 'status', 'aria-live': 'polite' });
  const levelBtns = ['all', ...LEVELS].map((l) => h('button', {
    type: 'button', class: 'pill', onclick: () => { filters.level = l; update(true); },
  }, l === 'all' ? tr('All') : l));
  const kindBtns = Object.entries(KINDS).map(([k, info]) => h('button', {
    type: 'button', class: 'pill', onclick: () => { filters.kind = filters.kind === k ? null : k; update(true); },
  }, h('span', { 'aria-hidden': 'true' }, info.emoji), ' ', info.chip ? tx(info.chip) : tr(info.label), ' ', h('small', { class: 'read-chip-n' })));

  function update(announce) {
    levelBtns.forEach((b, i) => {
      const on = ['all', ...LEVELS][i] === filters.level;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
    });
    Object.keys(KINDS).forEach((k, i) => {
      const on = filters.kind === k;
      kindBtns[i].classList.toggle('selected', on);
      kindBtns[i].setAttribute('aria-pressed', String(on));
      kindBtns[i].querySelector('.read-chip-n').textContent = String(filterTexts(all, { level: filters.level, kind: k }).length);
      kindBtns[i].disabled = !on && !filterTexts(all, { level: filters.level, kind: k }).length;
    });
    const shown = filterTexts(all, filters);
    set(listEl, shown.length
      ? shown.map((t) => textCard(ctx, t))
      : h('p', { class: 'muted read-none' }, tr('No texts match these filters.'), ' ',
        h('button', { type: 'button', class: 'link-btn', onclick: () => { filters.level = 'all'; filters.kind = null; update(true); } }, tr('Show all texts'))));
    if (announce) status.textContent = tr(shown.length === 1 ? '{0} text shown' : '{0} texts shown', shown.length);
  }
  update(false);

  return [
    ...head,
    h('p', { class: 'muted' }, tr('{0} graded texts with audio line by line: dialogues, stories, everyday texts, speeches, proverbs and tongue twisters. Tap words for their meaning, then check you understood.', all.length)),
    h('div', { class: 'read-progress' },
      meter(done, all.length, done === all.length ? 'done' : '', tr('Texts completed')),
      h('span', { class: 'muted small' }, tr('{0} of {1} done', done, all.length))),
    ownTop(ctx, own),
    h('div', { class: 'read-filters' },
      h('div', { class: 'pill-row', role: 'group', 'aria-label': tr('Level') }, levelBtns),
      h('div', { class: 'pill-row', role: 'group', 'aria-label': tr('Kind of text') }, kindBtns)),
    titlesInEnglish(lang),
    status,
    listEl,
  ];
}

// ---------- My texts: add or edit ----------

function editor(ctx, rec) {
  const { lang, store } = ctx;
  const title = h('input', { type: 'text', class: 'select', id: 'own-title', maxlength: '80', autocorrect: 'off', value: rec?.title || '', placeholder: tr('For example: My introduction') });
  const body = h('textarea', {
    class: 'own-body', id: 'own-body', rows: '10', ...textAttrs(lang), autocorrect: 'off', spellcheck: 'false', autocapitalize: 'sentences',
    placeholder: tr('Type or paste your {0} text here.', targetName(lang)),
  });
  body.value = rec?.body || '';
  const count = h('p', { class: 'hint', 'aria-live': 'polite' });
  const paint = () => {
    const n = splitIntoLines(body.value).length;
    count.textContent = !body.value.trim() ? tr('One sentence becomes one line to listen to and repeat.')
      : lineCount(n) + (n >= OWN_LINES_MAX ? ' ' + tr('(the first {0} - split a longer text in two)', OWN_LINES_MAX) : '')
        + ' · ' + tr('{0} of {1} characters', body.value.trim().length, store.OWN_TEXT_MAX);
  };
  body.addEventListener('input', paint);
  paint();
  const save = () => {
    if (!body.value.trim()) { ctx.toast(tr('Type or paste some text first.')); body.focus(); return; }
    const id = store.saveOwnText(lang.code, { id: rec?.id, title: title.value, body: body.value });
    if (!id) { ctx.toast(tr('You can keep {0} texts per language. Delete one first.', store.OWN_TEXTS_MAX)); return; }
    store.flush?.();
    ctx.replace(`/read/${id}`);
  };
  const remove = async () => {
    if (!await askFirst(ctx, tr('Delete this text? This can’t be undone.'), tr('Delete'), { danger: true })) return;
    store.deleteOwnText(lang.code, rec.id);
    ctx.replace('/read');
  };
  queueMicrotask(() => { document.title = `${rec ? tr('Edit my text') : tr('Add a text')} · ${tr('Read & Listen')} · Verbuzo`; });
  return [
    backLink(ctx, rec ? href(rec.id) : '#/read', rec ? tr('Back to the text') : tr('All texts')),
    h('h1', null, rec ? tr('Edit my text') : tr('Add a text')),
    h('p', { class: 'muted' }, tr('The app reads your text aloud with the {0} voice and lets you repeat, shadow and record it. It does not correct or translate it - use a text you trust.', targetName(lang))),
    h('section', { class: 'card form' },
      h('label', { class: 'field', for: 'own-title' }, h('span', null, tr('Title (optional)')), title),
      h('label', { class: 'field', for: 'own-body' }, h('span', null, tr('Your text in {0}', targetName(lang))), body),
      count,
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn primary', onclick: save }, icon('check', 16), tr('Save')),
        rec ? h('button', { type: 'button', class: 'btn danger', onclick: remove }, tr('Delete')) : null),
      h('p', { class: 'hint' }, tr('Your texts stay on this device (and in a backup file you export). They are not part of sync codes. They are read by your device’s voice - with an online voice, each sentence is sent to that voice’s provider.'))),
  ];
}

// ---------- Glossary sheet ----------

/** `say` speaks the word (the reader pauses Play all first, so the two don't cut each other off). */
function glossSheet(ctx, text, host, { say = ctx.say, onOpen, items = text.glossary } = {}) {
  const { lang, store } = ctx;
  let el = null;
  let opener = null;

  function close({ restore = true } = {}) {
    if (!el) return;
    document.removeEventListener('keydown', onKey, true);
    el.remove();
    el = null;
    if (restore && opener?.isConnected) opener.focus({ preventScroll: true });
  }
  // Modal: keys don't reach the reader's shortcuts; Tab stays inside the sheet.
  function onKey(e) {
    if (!el || !dialogKey(e, el)) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      const items = [...el.querySelectorAll('button, a[href]')].filter((x) => !x.disabled);
      const at = items.indexOf(document.activeElement);
      e.preventDefault();
      items[at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    }
  }
  ctx.onCleanup(() => close({ restore: false }));

  function vocab(word) {
    const box = h('div', { class: 'sheet-vocab' });
    const link = () => h('a', { class: 'btn small', href: `#/word/${encodeURIComponent(word.id)}` }, tr('Open word page'), icon('arrow', 16));
    const paint = () => {
      const card = store.getCard(lang.code, word.id);
      set(box,
        card
          ? h('p', { class: 'sheet-status', tabindex: '-1' }, icon('check', 16), card.known ? tr('Marked as already learned') : tr('In your reviews'))
          : h('button', {
            type: 'button', class: 'btn small primary',
            onclick: () => {
              store.setCard(lang.code, word.id, newCard());
              ctx.toast(tr('Added “{0}” to your reviews', word.tr));
              paint();
              box.querySelector('.sheet-status')?.focus({ preventScroll: true });
            },
          }, icon('repeat', 16), tr('Add to reviews')),
        link());
    };
    paint();
    return box;
  }

  // A glossary word that is not in the course can be kept: it joins "My words"
  // with its meaning and reading, and from then on is learned like any entry.
  function keep(item) {
    const box = h('div', { class: 'sheet-word-info' });
    const add = () => {
      const id = store.saveOwnWord(lang.code, { tr: item.tr, en: item.en, read: item.kana || item.tl || '', note: text.title ? tx('From “{0}”', text.title) : '' });
      if (!id) { ctx.toast(tr('You can keep {0} words of your own per language.', store.OWN_WORDS_MAX)); return; }
      ctx.refreshOwnWords?.();
      const word = lang.byId(id);
      ctx.toast(tr('Added “{0}” to My words', item.tr));
      set(box, h('p', { class: 'hint' }, tr('In My words:'), ' ', h('b', { ...textAttrs(lang) }, word.tr), ` - ${word.en}`), vocab(word));
      box.querySelector('button, a')?.focus({ preventScroll: true });
    };
    set(box, h('button', { type: 'button', class: 'btn small', onclick: add }, tr('＋ Add to My words')),
      h('p', { class: 'hint' }, tr('Not one of the course’s words. Add it to learn and review it like them.')));
    return box;
  }

  function open(gi, from) {
    close({ restore: false });
    onOpen?.();
    opener = from;
    const item = items[gi];
    // The course's entry for it - or the learner's own, or a course word written the same way.
    const key = lang.normalize(item.tr);
    const word = findWord(lang, item) || (key ? lang.words.find((w) => lang.normalize(w.tr) === key) : null) || null;
    const reading = lang.reading(item);
    const listen = h('button', { type: 'button', class: 'btn small', onclick: () => say(sayable(ctx, text, item)) }, icon('volume', 16), tr('Listen'));
    el = h('div', { class: 'sheet-wrap' },
      h('div', { class: 'sheet-backdrop', onclick: () => close() }),
      h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-word', 'aria-describedby': 'sheet-en' },
        h('button', { type: 'button', class: 'icon-btn sheet-close', 'aria-label': tr('Close'), onclick: () => close() }, icon('x')),
        h('p', { class: 'kicker' }, item.exact ? tr('From your word lists') : tr('Glossary')),
        h('h2', { id: 'sheet-word', class: 'sheet-word', ...textAttrs(lang) }, item.tr),
        readingText(reading),
        h('p', { id: 'sheet-en', class: 'sheet-en', ...(text.own || item.exact ? { dir: 'auto' } : IN_ENGLISH) }, item.en),
        h('div', { class: 'button-row' },
          listen,
          h('button', { type: 'button', class: 'btn small', onclick: () => say(sayable(ctx, text, item), { slow: true }) }, icon('slow', 16), tr('Slowly'))),
        word ? h('div', { class: 'sheet-word-info' },
          h('p', { class: 'hint' }, tr('In your word lists:'), ' ', h('b', { ...textAttrs(lang) }, word.tr), ` - ${word.en}`),
          vocab(word)) : keep(item),
        item.exact ? h('p', { class: 'hint' }, tr('Matched by spelling with a word of the course - in this sentence it may mean something else.')) : null));
    host.append(el);
    document.addEventListener('keydown', onKey, true);
    if (ctx.settings.autoplay !== false) say(sayable(ctx, text, item), { auto: true });
    requestAnimationFrame(() => listen.focus({ preventScroll: true }));
  }

  return { open, close, isOpen: () => !!el };
}

// ---------- Quiz ----------

function textQuiz(ctx, texts, text) {
  const { lang } = ctx;
  const wrap = h('section', { class: 'card g-quiz read-quiz' });
  const qs = text.questions || [];
  const counted = countedRound(ctx);

  function result(correct, xp) {
    const next = nextText(texts, text.id, (id) => ctx.game.textBest(lang.code, id) != null);
    const title = h('h2', { tabindex: '-1' }, tr('{0} / {1} correct', correct, qs.length));
    const box = h('div', { class: 'summary g-result' },
      h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, correct === qs.length ? '🌟' : '📘'),
      title,
      xp ? h('p', { class: 'muted' }, xpGain(xp)) : h('p', { class: 'hint' }, tr('XP for a text is counted once a day - your best score is kept.')),
      h('div', { class: 'actions stack' },
        next ? h('a', { class: 'btn primary wide', href: href(next.id) }, tr('Next: {0}', next.title), icon('arrow', 18)) : null,
        canPractise(text) ? h('a', { class: 'btn wide', href: href(text.id, 'practice', 'repeat') }, text.kind === 'speech' ? `🎤 ${tr('Practise this speech')}` : `🎤 ${tr('Practise saying them')}`) : null,
        canRolePlay(text) ? h('a', { class: 'btn wide', href: href(text.id, 'roleplay') }, `🎭 ${tr('Role-play this dialogue')}`) : null,
        gapItems(lang, text).length >= MIN_GAPS ? h('a', { class: 'btn wide', href: href(text.id, 'gaps') }, `🧩 ${tr('Fill the gaps')}`) : null,
        h('button', { type: 'button', class: 'btn wide', onclick: () => { set(wrap, ...questions()); wrap.querySelector('.option')?.focus(); } }, tr('Answer the questions again')),
        h('a', { class: 'btn ghost wide', href: '#/read' }, tr('All texts'))));
    wrap.append(box);
    title.focus({ preventScroll: true });
  }

  function questions() {
    const answers = new Array(qs.length).fill(null);
    let earned = 0;
    const items = qs.map((q, qi) => {
      const feedback = h('p', { class: 'g-explain', 'aria-live': 'polite' });
      const buttons = q.options.map((opt, oi) => h('button', {
        type: 'button', class: 'option',
        onclick: (e) => {
          if (answers[qi] !== null) return;
          answers[qi] = oi;
          buttons.forEach((b, j) => {
            b.disabled = true;
            if (j === q.answer) b.classList.add('correct');
            else if (j === oi) b.classList.add('wrong');
          });
          set(feedback, h('b', null, oi === q.answer ? tr('Correct.') : tr('Not quite.'), ' '), h('span', { class: 'g-why', ...IN_ENGLISH }, rich(q.explain || '')));
          counted.answered();
          earned += ctx.game.questionAnswered({ lang: lang.code, kind: 'text', id: text.id, question: qi, right: oi === q.answer });
          if (answers.every((a) => a !== null)) {
            const correct = answers.filter((a, i) => a === qs[i].answer).length;
            result(correct, earned + ctx.game.textDone({ lang: lang.code, id: text.id, correct, total: qs.length }));
            counted.over();
          } else if (e.detail === 0) {
            // Answered from the keyboard: the button just got disabled, so move
            // on to the next unanswered question (Space mustn't fall through to
            // the player's play/pause shortcut).
            const nextQ = answers.findIndex((a) => a === null);
            requestAnimationFrame(() => wrap.querySelectorAll('.g-q')[nextQ]?.querySelector('.option')?.focus({ preventScroll: true }));
          }
        },
      }, h('span', { class: 'option-label', ...IN_ENGLISH }, rich(opt))));
      return h('div', { class: 'g-q', role: 'group', 'aria-label': tr('Question {0}', qi + 1) },
        h('p', { class: 'g-q-text', ...IN_ENGLISH }, h('b', null, `${qi + 1}. `), rich(q.q)),
        h('div', { class: 'options' }, buttons),
        feedback);
    });
    return [h('h2', { class: 'card-title' }, `✏️ ${tr('Did you understand?')}`), items];
  }

  if (!qs.length) return null;
  set(wrap, ...questions());
  return wrap;
}

// ---------- Reader ----------

function practiceCard(text) {
  if (canPractise(text)) {
    return h('section', { class: 'card read-practice' },
      h('h2', { class: 'card-title' }, text.kind === 'speech' ? `🎤 ${tr('Practise this speech')}` : `🎤 ${tr('Practise saying them')}`),
      h('div', { class: 'read-modes' }, modesOf(text).map((m) => h('a', { class: 'read-mode', href: href(text.id, 'practice', m.id) },
        h('span', { 'aria-hidden': 'true' }, m.emoji), h('span', null, h('b', null, tr(m.title)), h('small', null, tr(m.hint)))))));
  }
  if (canRolePlay(text)) {
    const spk = speakerIndex(text);
    return h('section', { class: 'card read-practice' },
      h('h2', { class: 'card-title' }, `🎭 ${tr('Role-play')}`),
      h('p', { class: 'muted small' }, tr('Take a part: the app says the other lines and waits for yours.')),
      h('div', { class: 'button-row' }, [...spk.keys()].map((name, i) => h('a', { class: `btn small spk-btn spk-${i % 5}`, href: href(text.id, 'roleplay', String(i)) }, tr('Be {0}', name)))));
  }
  return null;
}

// "Keep playing": the text to start playing as soon as its reader opens (set when the one before it ends).
let autoPlayId = null;
// The sleep timer: when playing stops by itself (a time, or 0 for never). It
// outlives the screen, since Keep playing moves from text to text.
let sleepAt = 0;
export const SLEEP_MINUTES = [10, 20, 30, 60];

function readerView(ctx, texts, text) {
  const { lang } = ctx;
  const p = prefs(ctx);
  const n = text.lines.length;
  const spk = speakerIndex(text);
  const hasReading = text.lines.some((l) => lang.reading(l));
  const best = ctx.game.textBest(lang.code, text.id);
  const kind = KINDS[text.kind] || KINDS.story;
  const host = h('div', { class: 'read-sheet-host' });
  // Keep playing: the course text that follows this one in the list (none after the last, or for an own text).
  const order = text.own ? [] : sortTexts(texts);
  const nextUp = order[order.findIndex((t) => t.id === text.id) + 1] || null;
  let keepPlaying = !!devicePref('readKeepPlaying', false);
  let onward = null;
  // Other audio on this screen (a glossary word) pauses Play all first: it
  // would cut the current line off, and the player would take that for a
  // missing voice. Looking a word up also keeps the place in the text.
  const pausePlayer = () => { if (player.playing) player.pause(); };
  const sayAside = (target, opts) => { pausePlayer(); return ctx.say(target, opts); };
  // Besides the text's own glossary, the course's other words in it can be tapped.
  const extra = extraGlossary(lang, text);
  const sheet = glossSheet(ctx, text, host, { say: sayAside, onOpen: pausePlayer, items: [...text.glossary, ...extra] });
  const fresh = text.own ? newWords(lang, text) : [];
  const buildable = text.own ? 0 : textSentences(lang, text).length;
  let listenFirst = false;
  let current = -1;

  const live = h('p', { class: 'read-sr', 'aria-live': 'polite', 'aria-atomic': 'true' });
  const counter = h('span', { class: 'read-count', 'aria-hidden': 'true' }, countOf(0, n));

  const rows = text.lines.map((line, i) => {
    const en = () => li.querySelector('.read-en');
    const reveal = h('button', {
      type: 'button', class: 'link-btn read-reveal', 'aria-expanded': 'false',
      onclick: (e) => {
        e.stopPropagation();
        li.classList.add('revealed');
        reveal.setAttribute('aria-expanded', 'true');
        en().setAttribute('tabindex', '-1');
        en().focus({ preventScroll: true });
      },
    }, tr('Show translation'));
    const li = h('li', {
      class: `read-line${speakerClass(line, spk)}`,
      // Tapping the line plays it (the buttons inside do their own thing).
      onclick: (e) => { if (!e.target.closest('button, a, select')) player.jump(i); },
    },
      speakerLabel(text, line, spk),
      h('div', { class: 'read-row' },
        h('button', { type: 'button', class: 'icon-btn play read-play', 'aria-label': tr('Play line {0}', i + 1), onclick: (e) => { e.stopPropagation(); player.jump(i); } }, icon('volume')),
        h('div', { class: 'read-body' },
          h('span', { class: 'read-mask', 'aria-hidden': 'true', style: { '--w': `${Math.min(100, 25 + [...line.tr].length * 1.6)}%` } }),
          lineBody(ctx, text, line, { glossary: text.glossary, extra, onGloss: (gi, from) => sheet.open(gi, from) }),
          reveal)));
    return li;
  });
  const list = h('ol', { class: 'read-lines', 'aria-label': tr('Text') }, rows);
  const hasEn = text.lines.some((l) => l.en);
  const applyView = () => {
    list.className = `read-lines tr-${hasEn ? p.translation : 'hide'}${p.reading ? '' : ' no-reading'}${listenFirst ? ' listen-first' : ''}`;
  };
  applyView();

  const player = createPlayer({
    count: n,
    say: (i) => ctx.say(sayable(ctx, text, text.lines[i]), { slow: p.slow }),
    onLine: (i) => {
      highlight(i);
      setDevicePref(posKey, i);
      // …and which text it was, for Home's "Keep listening" row.
      setDevicePref('readLast', i > 0 && i < text.lines.length - 1 ? { lang: lang.code, id: text.id, title: text.title, line: i, of: text.lines.length } : null);
      resume.hidden = true;
    },
    onState: (playing) => { paintPlay(playing); keepScreenOn(playing); },
    onEnd: () => {
      live.textContent = tr('End of the text.');
      setDevicePref(posKey, 0); // read to the end: next time it starts from the top
      setDevicePref('readLast', null);
      // Keep playing: on to the next text in the list, which starts by itself.
      if (!keepPlaying || !nextUp) return;
      if (sleepAt && Date.now() >= sleepAt) return; // the sleep timer has run out: no next text
      live.textContent = tr('End of the text.') + ' ' + tr('Next: {0}', nextUp.title) + '.';
      clearTimeout(onward);
      onward = setTimeout(() => { autoPlayId = nextUp.id; location.hash = href(nextUp.id); }, 1800);
    },
    onFail: () => ctx.toast(silentBecause(lang)),
  });
  ctx.onCleanup(() => { clearTimeout(onward); player.stop(); keepScreenOn(false); });
  // Arrived here from the end of the text before: start playing.
  if (autoPlayId === text.id) onward = setTimeout(() => player.play(), 700);
  autoPlayId = null;

  function highlight(i) {
    rows[current]?.classList.remove('current');
    rows[current]?.removeAttribute('aria-current');
    current = i;
    rows[i].classList.add('current');
    rows[i].setAttribute('aria-current', 'true');
    counter.textContent = countOf(i + 1, n);
    const line = text.lines[i];
    live.textContent = tr('Line {0} of {1}', i + 1, n) + (line.speaker && spk.size > 1 ? `, ${line.speaker}` : '');
    bringIntoView(rows[i], bar);
    if (!player.playing) paintPlay(false); // a tapped line: playing carries on from it
  }

  const playBtn = h('button', { type: 'button', class: 'btn primary small read-main', 'aria-keyshortcuts': 'Space', title: tr('Play or pause (Space)'), onclick: () => player.toggle() });
  function paintPlay(playing) {
    // Stopped part-way (paused, or a line tapped): play() carries on from the
    // current line, so the label must not promise the whole text.
    const midway = player.index > 0 && !player.ended;
    set(playBtn, playing ? glyph('pause', 16) : icon('play', 16), playing ? tr('Pause') : midway ? tx('Continue ## after a pause') : tr('Play all'));
  }
  paintPlay(false);

  const keepBtn = nextUp ? toggle(h('span', null, h('span', { 'aria-hidden': 'true' }, '⏭ '), label(tr('Keep playing'), tr('Next'))), keepPlaying, (on) => {
    keepPlaying = on;
    setDevicePref('readKeepPlaying', on);
    if (!on) clearTimeout(onward);
    live.textContent = on ? tr('After this text, “{0}” starts by itself.', nextUp.title) : tr('Playing stops at the end of this text.');
  }, { 'aria-label': tr('Keep playing: go on to the next text when this one ends'), title: tr('Next: {0}', nextUp.title) }) : null;
  const revealBtn = h('button', { type: 'button', class: 'btn small read-reveal-all', hidden: true, onclick: () => setListenFirst(false) }, tr('Reveal the text'));
  const firstBtn = toggle(h('span', null, h('span', { 'aria-hidden': 'true' }, '🎧 '), tr('Listen first')), false, (on) => setListenFirst(on, true));
  function setListenFirst(on, fromToggle = false) {
    listenFirst = on;
    applyView();
    revealBtn.hidden = !on;
    if (!fromToggle) {
      firstBtn.setAttribute('aria-pressed', 'false');
      firstBtn.classList.remove('selected');
      firstBtn.focus({ preventScroll: true });
    }
    live.textContent = on ? tr('Text hidden. Listen first, then reveal it.') : tr('Text shown.');
  }

  // Where the learner stopped last time, in a text left part-way: one tap carries on from there.
  const posKey = `readPos:${text.id}`;
  const leftAt = Number(devicePref(posKey, 0)) || 0;
  const resume = h('p', { class: 'read-resume', hidden: !(leftAt > 0 && leftAt < text.lines.length - 1) || autoPlayId === text.id },
    h('button', { type: 'button', class: 'btn small', id: 'read-resume', onclick: () => player.play(leftAt) }, icon('play', 16), tr('Continue from line {0} of {1}', leftAt + 1, text.lines.length)));

  // The line being read (or the first), respelled for the voice - as on a word's page.
  const fixBtn = h('button', {
    type: 'button', class: 'pill read-toggle read-fix', 'aria-label': tr('Voice reads this line wrong? Respell it'), title: tr('Voice reads this line wrong?'),
    onclick: (e) => {
      pausePlayer();
      const at = Math.max(0, Math.min(text.lines.length - 1, player.index));
      const line = sayable(ctx, text, text.lines[at]);
      bottomSheet(ctx, {
        label: tr('Line {0}: how the voice reads it', at + 1),
        opener: e.currentTarget,
        className: 'read-fix-sheet',
        build: () => [
          h('p', { class: 'kicker' }, tr('Line {0} of {1}', at + 1, text.lines.length)),
          h('p', { class: 'read-fix-line', ...textAttrs(lang) }, line.tr),
          voiceFix(ctx, line, { ask: tr('Voice reads this line wrong? Respell it'), idBase: 'voice-fix-line' }),
        ],
      });
    },
  }, h('span', { 'aria-hidden': 'true' }, '🔧'));

  // Sleep timer: playing stops by itself after a while - for listening in bed with Keep playing on.
  const sleepLeft = () => Math.max(1, Math.round((sleepAt - Date.now()) / 60000));
  const sleepSelect = h('select', {
    class: 'read-select', id: 'read-sleep', 'aria-label': tr('Sleep timer: stop playing after'),
    onchange: () => {
      const min = Number(sleepSelect.value);
      sleepAt = min ? Date.now() + min * 60000 : 0;
      paintSleep();
      live.textContent = min ? tr('Playing stops in {0} minutes.', min) : tr('Sleep timer off.');
    },
  });
  function paintSleep() {
    const on = sleepAt > Date.now();
    if (!on) sleepAt = 0;
    set(sleepSelect,
      h('option', { value: '0', selected: !on }, tr('Timer off')),
      // a running timer shows what is left; choosing a time again restarts it
      on ? h('option', { value: String(sleepLeft()), selected: true }, tr('{0} min left', sleepLeft())) : null,
      SLEEP_MINUTES.map((m) => h('option', { value: String(m) }, tr('{0} min', m))));
  }
  paintSleep();
  const sleepTick = setInterval(() => {
    if (!sleepAt) return;
    if (Date.now() < sleepAt) { paintSleep(); return; }
    clearTimeout(onward);
    pausePlayer();
    paintSleep();
    live.textContent = tr('Sleep timer: playing has stopped.');
  }, 15000);
  ctx.onCleanup(() => clearInterval(sleepTick));

  // The voice's speed, changed while listening: it is this course's speaking speed
  // (Settings → Audio), and the next line is read with it.
  const rateNow = Math.round(ctx.store.speechRate(lang.code) * 100) / 100;
  const speeds = [...new Set([0.6, 0.75, 0.9, 1, 1.1, rateNow])].sort((a, b) => a - b);
  const speedSelect = h('select', {
    class: 'read-select', id: 'read-speed', 'aria-label': tr('Speaking speed'),
    onchange: () => {
      ctx.store.setSpeechRate(lang.code, Number(speedSelect.value));
      live.textContent = tr('Speaking speed {0}×, from the next line.', speedSelect.value);
    },
  }, speeds.map((v) => h('option', { value: String(v), selected: v === rateNow }, `${v}×`)));

  const trSelect = h('select', {
    class: 'read-select', 'aria-label': tr('Translation'),
    onchange: () => {
      p.translation = trSelect.value;
      ctx.store.updateSettings({ readTranslation: p.translation });
      list.querySelectorAll('.read-line.revealed').forEach((li) => li.classList.remove('revealed'));
      list.querySelectorAll('.read-reveal').forEach((b) => b.setAttribute('aria-expanded', 'false'));
      applyView();
    },
  }, Object.entries(TRANSLATION).map(([v, label]) => h('option', { value: v, selected: v === p.translation }, tr(label))));

  const bar = h('div', { class: 'read-bar', role: 'region', 'aria-label': tr('Player') },
    h('div', { class: 'read-transport' },
      playBtn,
      // The controls of a player keep their places on every screen: back on the left, forward on the right.
      h('span', { class: 'read-stepper', dir: 'ltr' },
      h('button', { type: 'button', class: 'icon-btn read-step', 'aria-label': tr('Previous line'), 'aria-keyshortcuts': 'ArrowLeft', title: tr('Previous line') + ' (←)', onclick: () => player.prev() }, glyph('prev')),
      h('button', { type: 'button', class: 'icon-btn read-step', 'aria-label': tr('Next line'), 'aria-keyshortcuts': 'ArrowRight', title: tr('Next line') + ' (→)', onclick: () => player.next() }, glyph('next'))),
      counter,
      toggle([icon('slow', 16), h('span', { class: 'read-long' }, tr('Slow'))], p.slow, (on) => { p.slow = on; ctx.store.updateSettings({ readSlow: on }); }, { 'aria-label': tr('Slow') })),
    h('div', { class: 'read-options' },
      hasEn ? h('label', { class: 'read-select-wrap' }, h('span', { 'aria-hidden': 'true' }, 'EN'), trSelect) : null,
      h('span', { class: 'read-select-wrap read-speed' }, speedSelect),
      hasReading
        ? toggle(lang.code === 'ja' ? label(tr('Kana · rōmaji'), tr('Kana')) : lang.code === 'ar' ? label(tr('Transliteration'), tr('Latin')) : tr('Reading'), p.reading, (on) => {
          p.reading = on;
          ctx.store.updateSettings({ readReading: on });
          applyView();
        }, { 'aria-label': lang.code === 'ja' ? tr('Kana and rōmaji') : lang.code === 'ar' ? tr('Transliteration') : tr('Reading') })
        : null,
      firstBtn,
      keepBtn,
      h('span', { class: 'read-select-wrap read-sleep' }, h('span', { 'aria-hidden': 'true' }, '⏱'), sleepSelect),
      fixBtn),
    live);
  stickUnderTopbar(ctx, bar);

  ctx.onCleanup(bindKeys({
    ' ': () => player.toggle(),
    ArrowRight: () => player.next(),
    ArrowLeft: () => player.prev(),
  }));

  // The tab title names the text (the router sets the section's name first).
  queueMicrotask(() => { document.title = `${text.title} · ${tr('Read & Listen')} · Verbuzo`; });

  return [
    backLink(ctx, '#/read', tr('All texts')),
    text.own
      ? h('p', { class: 'kicker read-kicker' }, h('span', { 'aria-hidden': 'true' }, '✍️ '), tr('My text'), ' · ', lineCount(n), ' · ', tr('~{0} min', estimateMinutes(text)))
      : h('p', { class: 'kicker read-kicker' }, h('span', { 'aria-hidden': 'true' }, `${kind.emoji} `), tr(kind.one), ' · ', levelBadge(text.level), ' · ', lineCount(n), ' · ', tr('~{0} min', estimateMinutes(text))),
    h('div', { class: 'read-head' },
      h('h1', text.own ? textAttrs(lang) : IN_ENGLISH, text.title),
      text.titleNative ? h('p', { class: 'read-native-title', ...textAttrs(lang) }, text.titleNative) : null,
      text.own
        ? h('p', { class: 'muted read-summary' }, tr('Your own text, read by the voice as written.'), ' ', text.glossary.length ? tr('Underlined words are in the course: tap one for its meaning.') + ' ' : '', h('a', { href: href(text.id, 'edit') }, tr('Edit or delete')))
        : h('p', { class: 'muted read-summary' }, h('span', IN_ENGLISH, text.summary), ' ', registerBadge(text.register), ' ', dialectBadge(text.dialect)),
      text.own ? null : englishForNow(lang),
      best != null ? h('p', { class: 'read-best' }, icon('check', 16), tr('Done · best score {0}', pct(best))) : null),
    voiceBanner(ctx),
    practiceCard(text),
    resume,
    bar,
    revealBtn,
    list,
    text.glossary?.length ? h('section', { class: 'card read-glossary' },
      h('h2', { class: 'card-title' }, text.own ? `📝 ${tr('Words from the course')}` : `📝 ${tr('Glossary')}`),
      h('ul', { class: 'read-gloss-list' }, text.glossary.map((g, gi) => {
        const reading = lang.reading(g);
        const btn = h('button', { type: 'button', class: 'read-gloss-item', 'aria-haspopup': 'dialog', onclick: () => sheet.open(gi, btn) },
          h('b', { ...textAttrs(lang) }, g.tr),
          reading ? h('span', { class: 'reading small' }, reading) : null,
          h('span', { class: 'read-gloss-en', ...(text.own ? { dir: 'auto' } : IN_ENGLISH) }, g.en));
        const play = h('button', { type: 'button', class: 'icon-btn play', 'aria-label': tr('Listen: {0}', g.tr), onclick: () => sayAside(sayable(ctx, text, g)) }, icon('volume'));
        return h('li', null, play, btn);
      }))) : null,
    // An own text: its words that are in no word list yet, to listen to and add to My words.
    text.own && fresh.length ? h('section', { class: 'card read-glossary read-new-words' },
      h('h2', { class: 'card-title' }, `🆕 ${tr('Words to add')}`),
      h('p', { class: 'hint' }, tr('Not in your word lists as written here{0}. Add the ones you want to learn to My words - you type the meaning.', fresh.length >= NEW_WORDS_MAX ? ' ' + tr('(the first {0})', NEW_WORDS_MAX) : '')),
      h('ul', { class: 'read-gloss-list' }, fresh.map((w) => h('li', null,
        h('button', { type: 'button', class: 'icon-btn play', 'aria-label': tr('Listen: {0}', w), onclick: () => sayAside(w) }, icon('volume')),
        h('a', { class: 'read-gloss-item', href: `#/mywords/new/${encodeURIComponent(w)}` },
          h('b', { ...textAttrs(lang) }, w),
          h('span', { class: 'read-gloss-en' }, tr('＋ Add to My words'))))))) : null,
    gapItems(lang, text).length >= MIN_GAPS
      ? h('a', { class: 'quick-link read-gaps-link', href: href(text.id, 'gaps') },
        h('span', { class: 'sc-emoji', 'aria-hidden': 'true' }, '🧩'),
        h('span', null, h('b', null, tr('Fill the gaps')), h('small', null, tr('Put the glossary words back into the text'))),
        icon('arrow', 18))
      : null,
    // The text's own lines as sentences to build from tiles - by reading the translation, or by ear.
    buildable >= MIN_SENTENCES ? [
      h('a', { class: 'quick-link read-build-link', href: `#/practice/build/${encodeURIComponent(`text:${text.id}`)}` },
        h('span', { class: 'sc-emoji', 'aria-hidden': 'true' }, '🧱'),
        h('span', null, h('b', null, tr('Build its sentences')), h('small', null, tr('Put the words of {0} lines in order', Math.min(buildable, 10)))),
        icon('arrow', 18)),
      h('a', { class: 'quick-link read-dictation-link', href: `#/practice/dictation/${encodeURIComponent(`text:${text.id}`)}` },
        h('span', { class: 'sc-emoji', 'aria-hidden': 'true' }, '👂'),
        h('span', null, h('b', null, tr('Dictation')), h('small', null, tr('Hear a line of the text, build it'))),
        icon('arrow', 18)),
    ] : null,
    textQuiz(ctx, texts, text),
    host,
  ];
}

// ---------- Practice: shared ----------

/** The top of a practice page. `translated`: the page shows the English translation of its lines, so it says that they are in English for now. */
function practiceHead(ctx, text, title, { translated = false } = {}) {
  return [
    backLink(ctx, href(text.id), tr('Back to the text')),
    h('p', { class: 'kicker' }, h('span', { 'aria-hidden': 'true' }, `${(KINDS[text.kind] || KINDS.story).emoji} `), tr('Practise'), ' · ', h('span', text.own ? textAttrs(ctx.lang) : IN_ENGLISH, text.title)),
    h('h1', null, title),
    translated && !text.own ? englishForNow(ctx.lang) : null,
  ];
}

function scoreTitle(lang, score) {
  if (score >= 0.95) return praiseLine(lang, lang.scoreTitles.excellent);
  if (score >= 0.8) return praiseLine(lang, lang.scoreTitles.close);
  if (score >= 0.55) return tr('Almost - check the highlighted parts.');
  return tr('Not quite yet - listen again and try once more.');
}

/**
 * Record yourself and play it back right after the model audio. `playModel`
 * resolves true only when the model has finished. Returns null without a microphone API.
 */
function recorderWidget(ctx, { maxMs, playModel, stopModel, onRecorded, big = false, label = tr('Record myself') }) {
  if (!speech.recordingSupported()) return null;
  const wrap = h('div', { class: `recorder read-recorder${big ? ' big' : ''}` });
  const status = h('p', { class: 'speak-status', 'aria-live': 'polite' });
  const lifetime = new AbortController();
  let busy = false;
  let url = null;
  let clip = null;
  let disposed = false;
  let gen = 0;
  function stopMine() {
    clip?.stop();
    clip = null;
  }
  function interrupt() {
    gen++;
    stopModel?.();
    stopMine();
    status.textContent = '';
  }
  ctx.onCleanup(speech.onComparisonInterrupt(reason => reason === 'voice' ? stopMine() : interrupt()));
  ctx.onCleanup(() => {
    disposed = true;
    interrupt();
    lifetime.abort();
    if (url) URL.revokeObjectURL(url);
  });

  const mine = () => { clip = playClip(url); return clip.done; };
  async function compare(event) {
    if (event?.currentTarget?.isConnected === false || disposed || busy || !speech.canPlayRecording()) return;
    interrupt();
    const my = gen;
    status.textContent = tr('The model first…');
    const played = await playModel();
    if (my !== gen || disposed) return;
    if (played !== true) { status.textContent = ''; return; }
    status.textContent = tr('Now your recording…');
    await mine();
    if (my === gen && !disposed) status.textContent = '';
  }

  function idle() {
    set(wrap,
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: `btn ${big ? '' : 'small'}`, onclick: start }, icon('record', 14), url ? tr('Record again') : label),
        url ? h('button', { type: 'button', class: `btn ${big ? 'primary' : 'small'}`, onclick: compare }, icon('play', 14), tr('Model, then mine')) : null,
        url ? h('button', { type: 'button', class: 'btn small', onclick: event => {
          if (!event.currentTarget.isConnected || disposed || busy || !speech.canPlayRecording()) return;
          interrupt();
          speech.cancelSpeech();
          mine();
        } }, icon('play', 14), ctx.lang.from === 'en' ? 'Mine' : tr('My recording')) : null),
      status);
  }

  async function start(buttonEvent) {
    if (disposed || busy) return;
    busy = true;
    const button = buttonEvent.currentTarget;
    button.disabled = true;
    interrupt();
    speech.cancelSpeech();
    const time = h('span', { class: 'read-clock' }, countOf('0:00', clock(maxMs)));
    let r;
    try {
      r = await recordClip({ maxMs, signal: lifetime.signal, onTick: (ms) => { time.textContent = countOf(clock(ms), clock(maxMs)); } });
    } catch {
      if (!disposed) ctx.toast(tr('Microphone unavailable - check microphone access in Settings.'));
    }
    if (!r) { busy = false; button.disabled = false; return; }
    const stop = h('button', { type: 'button', class: `btn ${big ? '' : 'small'} recording`, onclick: () => r.stop() }, icon('stop', 14), tr('Stop'), ' ', time);
    set(wrap, h('div', { class: 'button-row' }, stop), status);
    status.textContent = tr('Recording…');
    stop.focus({ preventScroll: true });
    const newUrl = await r.stopped;
    busy = false;
    if (disposed) { if (newUrl) URL.revokeObjectURL(newUrl); return; }
    if (!newUrl) { status.textContent = tr('Stopped.'); idle(); return; }
    if (url) URL.revokeObjectURL(url);
    url = newUrl;
    idle();
    wrap.querySelector('button')?.focus({ preventScroll: true });
    onRecorded?.();
    compare();
  }

  idle();
  return wrap;
}

/** Say a line into the microphone and get a score; without recognition, record and compare instead. */
function speakLine(ctx, line, { onAttempt, entry = line } = {}) {
  const { lang } = ctx;
  const recorder = recorderWidget(ctx, {
    maxMs: listenTimeout(line.tr),
    playModel: () => ctx.say(entry),
    onRecorded: () => onAttempt?.(null),
  });
  let session = null;
  let disposed = false;
  let best = 0;
  const status = h('p', { 'aria-live': 'polite' });
  const result = h('div', { class: 'speak-result', hidden: true });
  const mic = h('button', { type: 'button', class: 'mic-btn', 'aria-label': tr('Say the line'), onclick: listenNow }, icon('mic', 30));
  ctx.onCleanup(() => { disposed = true; session?.stop(); });
  function showSupport(available) {
    if (disposed || session) return;
    mic.hidden = !available;
    status.className = available ? 'speak-status' : 'hint';
    status.textContent = available ? tr('Tap the mic and say the line.')
      : recorder ? tr('Say it out loud - record yourself to compare with the voice.') : tr('Say it out loud along with the voice.');
  }
  ctx.onCleanup(speech.observeRecognition(showSupport));

  async function listenNow() {
    if (disposed) return;
    if (session) { session.stop(); return; }
    mic.classList.add('live');
    mic.setAttribute('aria-label', tr('Stop listening'));
    // A whole line takes longer than a word: listen() keeps going through
    // pauses until the mic is tapped again or maxMs runs out.
    status.textContent = tr('Listening… say the line, then tap the mic again');
    session = speech.listenFor(lang, entry, { maxMs: listenTimeout(line.tr) });
    const res = await session.result;
    session = null;
    if (disposed) return;
    mic.classList.remove('live');
    mic.setAttribute('aria-label', tr('Say the line'));
    if (!speech.recognitionSupported()) showSupport(false);
    if (!res.ok) {
      if (!mic.hidden) status.textContent = speech.recognitionError(res.error) || tr('Something went wrong ({0}).', res.error);
      return;
    }
    const scored = scoreLine(lang, line, res.alternatives);
    best = Math.max(best, scored.score);
    if (!mic.hidden) status.textContent = '';
    const v = verdict(scored.score);
    result.hidden = false;
    result.className = `speak-result ${v}`;
    set(result,
      h('div', { class: 'score-row' },
        h('div', { class: 'score-ring', style: { '--pct': Math.round(scored.score * 100) } }, h('span', null, pct(scored.score))),
        h('div', null,
          h('p', { class: 'score-title' }, scoreTitle(lang, scored.score)),
          h('p', { class: 'heard' }, fill(tx('Heard: “{0}”'), h('bdi', { lang: lang.code }, scored.raw || '…'))))),
      diffLine(lang.diffAsWritten(scored.written, scored.heard), { lang: lang.code, 'aria-label': tr('The line, with the parts to work on highlighted') }));
    onAttempt?.(best);
  }

  return h('div', { class: 'speak read-speak' },
    h('div', { class: 'speak-main' }, mic, h('div', { class: 'speak-side' }, status, recorder)),
    result);
}

/** The end of a practice. Its lines, gaps or rounds have counted for the day one by one (`counted`); its points are for finishing. */
function practiceSummary(ctx, text, { emoji, title, lines, mode, counted, again }) {
  const { lang } = ctx;
  const xp = ctx.game.textPractised({ lang: lang.code, id: text.id, mode, own: !!text.own });
  const heading = h('h2', { tabindex: '-1' }, title);
  const box = h('div', { class: 'summary read-summary-box' },
    h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, emoji),
    heading,
    lines.map((l) => h('p', { class: 'muted' }, l)),
    xp ? h('p', { class: 'celebrate-xp' }, icon('flame', 16), xpGain(xp)) : null,
    h('div', { class: 'actions stack' },
      again,
      h('a', { class: 'btn wide', href: href(text.id) }, tr('Back to the text')),
      h('a', { class: 'btn ghost wide', href: '#/read' }, tr('All texts'))));
  counted.over();
  requestAnimationFrame(() => heading.focus({ preventScroll: true }));
  return box;
}

function modeTabs(text, active) {
  return h('nav', { class: 'tabs read-tabs', 'aria-label': tr('Practice mode') }, modesOf(text).map((m) => h('a', {
    href: href(text.id, 'practice', m.id), class: m.id === active ? 'active' : null, 'aria-current': m.id === active ? 'page' : null,
  }, h('span', { 'aria-hidden': 'true' }, `${m.emoji} `), label(tr(m.title), tr(m.short)))));
}

// ---------- Practice: listen & repeat ----------

function repeatMode(ctx, text) {
  const { lang } = ctx;
  const n = text.lines.length;
  const best = new Array(n).fill(null);
  const tried = new Set();
  const counted = countedRound(ctx);
  const card = h('section', { class: 'card read-repeat' });
  const scope = cleanupScope(ctx);

  function show(i, autoplay) {
    scope.cleanup();
    const line = text.lines[i];
    const entry = sayable(ctx, text, line);
    const reading = lang.reading(line);
    const title = h('p', { class: 'kicker', tabindex: '-1' }, tr('Line {0} of {1}', i + 1, n));
    set(card,
      title,
      meter(i + 1, n, '', tr('Reading progress')),
      h('p', { class: 'read-big', ...textAttrs(lang) }, line.tr),
      reading ? h('p', { class: 'reading small' }, reading) : null,
      h('p', { class: 'read-en', ...IN_ENGLISH }, line.en),
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn small', onclick: () => ctx.say(entry) }, icon('volume', 16), tr('Listen')),
        h('button', { type: 'button', class: 'btn small', onclick: () => ctx.say(entry, { slow: true }) }, icon('slow', 16), tr('Slowly'))),
      speakLine(scope.ctx, line, { entry, onAttempt: (score) => {
        if (!tried.has(i)) { tried.add(i); counted.answered(); }
        if (score != null) best[i] = Math.max(best[i] ?? 0, score);
      } }),
      h('div', { class: 'actions split' },
        h('button', { type: 'button', class: 'btn', disabled: i === 0, onclick: () => show(i - 1, true) }, icon('back', 16), tr('Previous')),
        i < n - 1
          ? h('button', { type: 'button', class: 'btn primary', onclick: () => show(i + 1, true) }, tr('Next line'), icon('arrow', 16))
          : h('button', { type: 'button', class: 'btn primary', onclick: finish }, tr('Finish'), icon('check', 16))));
    if (autoplay) {
      title.focus({ preventScroll: true });
      const t = setTimeout(() => ctx.say(entry, { auto: true }), 250);
      scope.ctx.onCleanup(() => clearTimeout(t));
    }
  }

  function finish() {
    scope.cleanup();
    const scores = best.filter((s) => s != null);
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
    set(card, practiceSummary(ctx, text, {
      emoji: '🔁',
      title: tr('Speech repeated!'),
      mode: 'repeat',
      counted,
      lines: [
        tr('You went through all {0} lines.', n),
        avg != null ? tr('Average of your best scores: {0} ({1} scored).', pct(avg), lineCount(scores.length)) : null,
      ].filter(Boolean),
      again: h('a', { class: 'btn primary wide', href: href(text.id, 'practice', 'shadow') }, tr('Next: shadowing'), icon('arrow', 18)),
    }));
  }

  show(0, false);
  return [
    recognitionHint(ctx, tr(MODES[0].hint) + ' ' + tr('You get a score for each line.'),
      tr(MODES[0].hint) + ' ' + tr('Record yourself to compare with the voice.'), { class: 'muted' }),
    card,
  ];
}

// ---------- Practice: shadowing ----------

function linesList(ctx, text, spk, render) {
  const rows = text.lines.map((line, i) => h('li', { class: `read-line${speakerClass(line, spk)}` }, render(line, i)));
  return { rows, el: h('ol', { class: 'read-lines tr-hide' }, rows) };
}

function shadowMode(ctx, text) {
  const { lang } = ctx;
  const spk = speakerIndex(text);
  const n = text.lines.length;
  const counted = countedRound(ctx);
  let heard = 0; // rounds played to their end; one that is played again counts once
  let round = 0;
  let current = -1;
  const slow = { on: prefs(ctx).slow };
  const status = h('p', { class: 'read-sr', 'aria-live': 'polite' });

  const lineView = (line) => {
    const faded = fadeLine(lang, line, round);
    return [
      speakerLabel(text, line, spk),
      faded == null
        ? h('span', { class: 'read-mask on', 'aria-hidden': 'true', style: { '--w': `${Math.min(100, 25 + [...line.tr].length * 1.6)}%` } })
        : h('p', { class: `read-tr${round ? ' faded' : ''}`, ...textAttrs(lang) }, faded),
    ];
  };
  const list = linesList(ctx, text, spk, lineView);
  const steps = h('ol', { class: 'read-steps', 'aria-label': tr('Rounds') });
  const title = h('h2', { class: 'card-title', tabindex: '-1' });
  const hint = h('p', { class: 'muted small' });
  const playBtn = h('button', { type: 'button', class: 'btn primary', onclick: () => (player.playing ? player.pause() : player.play(0)) });
  const nextBtn = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => nextRound() });
  const controls = h('div', { class: 'button-row read-shadow-controls' }, playBtn,
    toggle(h('span', null, icon('slow', 16), tr('Slow')), slow.on, (on) => { slow.on = on; }), nextBtn);
  const card = h('section', { class: 'card read-shadow' }, steps, title, hint, controls, status);
  const wrap = h('div', { class: 'read-shadow-wrap' }, card, list.el);
  stickUnderTopbar(ctx, card);

  const player = createPlayer({
    count: n,
    say: (i) => ctx.say(sayable(ctx, text, text.lines[i]), { slow: slow.on }),
    onLine: (i) => {
      list.rows[current]?.classList.remove('current');
      current = i;
      list.rows[i].classList.add('current');
      bringIntoView(list.rows[i], card);
    },
    onState: (playing) => { paint(playing); keepScreenOn(playing); },
    onEnd: () => roundDone(),
    onFail: () => ctx.toast(silentBecause(lang)),
  });
  ctx.onCleanup(() => { player.stop(); keepScreenOn(false); });
  ctx.onCleanup(bindKeys({ ' ': () => { if (playBtn.isConnected) playBtn.click(); } }));

  function paint(playing = false) {
    set(steps, SHADOW_ROUNDS.map((r, i) => h('li', { class: i < round ? 'done' : i === round ? 'now' : null, 'aria-current': i === round ? 'step' : null }, `${i + 1}. ${tr(r.title)}`)));
    title.textContent = tr('Round {0} of 3', round + 1) + ' · ' + tr(SHADOW_ROUNDS[round].title);
    hint.textContent = tr(SHADOW_ROUNDS[round].hint);
    set(playBtn, playing ? glyph('pause', 16) : icon('play', 16), playing ? tr('Stop') : tr('Start round {0}', round + 1));
  }

  function roundDone() {
    list.rows[current]?.classList.remove('current');
    current = -1;
    if (heard === round) { heard++; counted.answered(); }
    if (round < 2) {
      status.textContent = tr('Round {0} done.', round + 1);
      nextBtn.hidden = false;
      set(nextBtn, tr('Next: {0}', tr(SHADOW_ROUNDS[round + 1].title)), icon('arrow', 16));
      nextBtn.focus({ preventScroll: true });
      return;
    }
    set(card, practiceSummary(ctx, text, {
      emoji: '👥',
      title: tr('Three rounds of shadowing!'),
      mode: 'shadow',
      counted,
      lines: [tr(text.kind === 'speech'
        ? 'From the full text to none at all - the speech is getting into your ears and mouth.'
        : 'From the full text to none at all - they are getting into your ears and mouth.')],
      again: practiceModes(text).includes('record')
        ? h('a', { class: 'btn primary wide', href: href(text.id, 'practice', 'record') }, tr('Next: record the whole speech'), icon('arrow', 18))
        : h('a', { class: 'btn primary wide', href: href(text.id, 'practice', 'repeat') }, tr('Listen & repeat again'), icon('arrow', 18)),
    }));
    list.el.remove();
  }

  function nextRound() {
    round++;
    nextBtn.hidden = true;
    list.rows.forEach((li, i) => set(li, lineView(text.lines[i])));
    paint(false);
    title.focus({ preventScroll: true });
    player.play(0);
  }

  paint(false);
  return [h('p', { class: 'muted' }, tr('Shadowing: speak at the same time as the voice, copying its rhythm and melody - don’t wait for it to finish.')), wrap];
}

// ---------- Practice: record the whole speech ----------

function recordMode(ctx, text) {
  const { lang } = ctx;
  const spk = speakerIndex(text);
  let current = -1;
  const list = linesList(ctx, text, spk, (line) => [speakerLabel(text, line, spk), lineBody(ctx, text, line)]);
  list.el.className = 'read-lines tr-hide';
  const mark = (i) => {
    list.rows[current]?.classList.remove('current');
    current = i;
    if (i >= 0) { list.rows[i].classList.add('current'); bringIntoView(list.rows[i], null); }
  };
  let done = null; // resolves the model playback
  function finishModel(played) {
    mark(-1);
    done?.(played);
    done = null;
  }
  const player = createPlayer({
    count: text.lines.length,
    say: (i) => ctx.say(sayable(ctx, text, text.lines[i])),
    onLine: mark,
    onEnd: () => finishModel(true),
    onFail: () => finishModel(false),
  });
  // Also stop the sequence during a gap, when cancelling speech alone would
  // let the next line start over a microphone request or an explicit Mine.
  function stopModel() {
    if (player.playing) player.pause();
    finishModel(false);
  }
  ctx.onCleanup(() => player.stop());
  const playModel = () => new Promise((resolve) => { done = resolve; player.play(0); });

  let rewarded = false;
  const summary = h('div');
  const rec = recorderWidget(ctx, {
    maxMs: recordLimit(text),
    big: true,
    label: tr('Record the speech'),
    playModel,
    stopModel,
    onRecorded: () => {
      if (rewarded) return;
      rewarded = true;
      const xp = ctx.game.textPractised({ lang: lang.code, id: text.id, mode: 'record', own: !!text.own });
      ctx.store.logActivity(lang.code, { practiced: 1 });
      set(summary, h('p', { class: 'read-best' }, icon('check', 16), tr('Speech recorded.'), xp ? ` ${xpGain(xp)}` : ''));
      ctx.flushRewards?.();
    },
  });

  if (!rec) {
    return [h('section', { class: 'card' },
      h('h2', { class: 'card-title' }, tr('Recording isn’t available here')),
      h('p', { class: 'muted' }, tr('This browser can’t record from the microphone. Try listen & repeat or shadowing instead.')),
      h('a', { class: 'btn primary', href: href(text.id, 'practice', 'repeat') }, tr('Listen & repeat'), icon('arrow', 16))), list.el];
  }
  return [
    h('section', { class: 'card read-record' },
      h('h2', { class: 'card-title' }, `🎙️ ${tr('Give the speech')}`),
      h('p', { class: 'muted small' }, tr('Read it out from start to finish - up to {0}. When you stop, you’ll hear the model and then yourself.', clock(recordLimit(text)))),
      h('div', { class: 'button-row' },
        h('button', {
          type: 'button', class: 'btn small',
          onclick: () => { if (player.playing) stopModel(); else player.play(0); },
        }, icon('volume', 16), tr('Hear the model'))),
      rec,
      summary),
    list.el,
  ];
}

// ---------- Role-play ----------

function rolePlay(ctx, texts, text, who) {
  const { lang } = ctx;
  const spk = speakerIndex(text);
  const names = [...spk.keys()];
  const me = names[Number(who)];
  if (!canRolePlay(text)) return [h('p', { class: 'muted' }, tr('Role-play is for dialogues.')), h('a', { class: 'btn', href: href(text.id) }, tr('Back to the text'))];
  if (me == null) {
    return [
      h('p', { class: 'muted' }, tr('Choose your part. The app says the other lines and pauses for yours: say your line, check it, then carry on.')),
      h('div', { class: 'read-parts' }, names.map((name, i) => {
        const count = text.lines.filter((l) => l.speaker === name).length;
        return h('a', { class: `read-part spk spk-${i % 5}`, href: href(text.id, 'roleplay', String(i)) },
          h('b', null, tr('Be {0}', name)), h('small', null, lineCount(count)), icon('arrow', 18));
      })),
    ];
  }

  const n = text.lines.length;
  const mine = text.lines.filter((l) => l.speaker === me).length;
  const scores = [];
  const tried = new Set();
  const counted = countedRound(ctx);
  let k = 0;
  let gen = 0;
  let running = false;
  let hideMine = false;
  let turnScope = null;
  // Many phones have no voice for the course (Ukrainian on Android). The dialogue goes on without one: the other
  // lines stay long enough to be read. Start and Resume try the voice again.
  let silent = false;
  const readingTime = (line) => Math.min(8000, 1200 + 60 * [...line.tr].length);
  const transcript = h('ol', { class: 'read-lines read-transcript tr-show', 'aria-live': 'polite', 'aria-relevant': 'additions' });
  const startBtn = h('button', { type: 'button', class: 'btn primary', onclick: () => { if (running) pause(); else { silent = false; run(); } } });
  const status = h('p', { class: 'muted small read-rp-status' }, tr('You are {0}: {1}.', me, lineCount(mine)));
  const controls = h('div', { class: 'read-bar read-rp-bar' },
    h('div', { class: 'read-transport' }, startBtn,
      toggle(tr('Hide my lines'), false, (on) => { hideMine = on; })),
    status);
  stickUnderTopbar(ctx, controls);
  ctx.onCleanup(() => { gen++; turnScope?.cleanup(); });

  let waiting = false; // the learner's turn: the app waits for Continue
  const paint = () => {
    startBtn.hidden = waiting;
    status.textContent = waiting ? tr('Your turn: say your line, then Continue.') : tr('You are {0}: {1}.', me, lineCount(mine));
    set(startBtn, running ? glyph('pause', 16) : icon('play', 16), running ? tr('Pause') : k === 0 ? tr('Start') : tr('Resume'));
  };
  paint();

  function addRow(line, extra) {
    const li = h('li', { class: `read-line${speakerClass(line, spk)}${line.speaker === me ? ' mine' : ''}` },
      h('span', { class: 'read-speaker' }, line.speaker === me ? tr('{0} (you)', line.speaker) : line.speaker),
      h('div', { class: 'read-body' }, lineBody(ctx, text, line)),
      extra);
    transcript.append(li);
    bringIntoView(li, controls);
    return li;
  }

  function pause() { gen++; running = false; speech.cancelSpeech(); paint(); }

  async function run() {
    if (waiting) return;
    const my = ++gen;
    running = true;
    paint();
    while (k < n) {
      const line = text.lines[k];
      if (line.speaker === me) { running = false; waiting = true; paint(); yourTurn(k); return; }
      const li = transcript.querySelector(`[data-k="${k}"]`) || addRow(line);
      li.dataset.k = String(k);
      li.classList.add('current');
      if (!silent && await ctx.say(sayable(ctx, text, line)) === false && my === gen) {
        silent = true;
        // Where the course has no voice, or only online ones, ctx.say has just said what is missing.
        if (!speech.whySilent(lang)) ctx.toast(tr('Audio isn’t available - check that a voice is installed for this language.'));
      }
      if (silent && my === gen) await sleep(readingTime(line));
      li.classList.remove('current');
      if (my !== gen) return;
      await sleep(350);
      if (my !== gen) return;
      k++;
    }
    running = false;
    finish();
  }

  function yourTurn(i) {
    const line = text.lines[i];
    const entry = sayable(ctx, text, line);
    turnScope?.cleanup();
    turnScope = cleanupScope(ctx);
    const reading = lang.reading(line);
    const shown = !hideMine;
    const textBox = h('div', { class: 'read-body read-turn-text', hidden: !shown }, h('p', { class: 'read-tr', ...textAttrs(lang) }, line.tr), reading ? h('p', { class: 'reading small' }, reading) : null);
    const revealBtn = h('button', { type: 'button', class: 'btn small', hidden: shown, onclick: () => { textBox.hidden = false; revealBtn.hidden = true; ctx.say(entry); } }, tr('Reveal & hear it'));
    const cont = h('button', {
      type: 'button', class: 'btn primary',
      onclick: () => {
        turnScope.cleanup();
        set(turn, h('span', { class: 'read-speaker' }, tr('{0} (you)', line.speaker)), h('div', { class: 'read-body' }, lineBody(ctx, text, line)));
        turn.classList.remove('your-turn');
        k = i + 1;
        waiting = false;
        run();
      },
    }, i === n - 1 || !text.lines.slice(i + 1).length ? tr('Finish') : tr('Continue'), icon('arrow', 16));
    const heading = h('p', { class: 'kicker read-turn-title', tabindex: '-1' }, tr('Your turn - {0}', line.speaker));
    const turn = h('li', { class: `read-line your-turn${speakerClass(line, spk)} mine` },
      heading,
      h('p', { class: 'read-en', ...IN_ENGLISH }, line.en),
      textBox,
      h('div', { class: 'button-row' },
        revealBtn,
        h('button', { type: 'button', class: 'btn small', onclick: () => { textBox.hidden = false; revealBtn.hidden = true; ctx.say(entry); } }, icon('volume', 16), tr('Hear it')),
        h('button', { type: 'button', class: 'btn small', onclick: () => { textBox.hidden = false; revealBtn.hidden = true; ctx.say(entry, { slow: true }); } }, icon('slow', 16), tr('Slowly'))),
      speakLine(turnScope.ctx, line, { entry, onAttempt: (score) => {
        if (!tried.has(i)) { tried.add(i); counted.answered(); }
        if (score != null) scores[i] = score;
      } }),
      h('div', { class: 'actions' }, cont));
    transcript.append(turn);
    bringIntoView(turn, controls);
    heading.focus({ preventScroll: true });
  }

  function finish() {
    const got = scores.filter((s) => s != null);
    const avg = got.length ? got.reduce((a, b) => a + b, 0) / got.length : null;
    const other = names.findIndex((x) => x !== me);
    controls.remove();
    transcript.after(h('section', { class: 'card' }, practiceSummary(ctx, text, {
      emoji: '🎭',
      title: tr('You played {0}!', me),
      mode: 'roleplay',
      counted,
      lines: [tr('{0} in a {1}-line dialogue.', lineCount(mine), n), avg != null ? tr('Average score: {0}.', pct(avg)) : null].filter(Boolean),
      again: h('a', { class: 'btn primary wide', href: href(text.id, 'roleplay', String(other)) }, tr('Swap: be {0}', names[other]), icon('arrow', 18)),
    })));
  }

  return [
    h('div', { class: 'read-parts-switch' }, tr('Part:'), ' ', names.map((name, i) => (name === me
      ? h('b', { class: `spk-name spk-${i % 5}`, translate: 'no' }, name)
      : h('a', { href: href(text.id, 'roleplay', String(i)), translate: 'no' }, name))).flatMap((x, i) => (i ? [' · ', x] : [x]))),
    controls,
    transcript,
  ];
}

// ---------- Practice: fill the gaps ----------

function gapMode(ctx, text) {
  const { lang } = ctx;
  const card = h('section', { class: 'card read-gaps' });
  const counted = countedRound(ctx);
  let items = [];
  let i = 0;
  let correct = 0;

  function show() {
    const it = items[i];
    const line = text.lines[it.line];
    const entry = sayable(ctx, text, line);
    const title = h('p', { class: 'kicker', tabindex: '-1' }, tr('Gap {0} of {1}', i + 1, items.length));
    const blank = h('span', { class: 'gap-blank' }, h('span', { class: 'read-sr' }, tr('missing word')));
    const feedback = h('div', { class: 'gap-feedback', 'aria-live': 'polite' });
    const next = h('button', {
      type: 'button', class: 'btn primary wide', hidden: true,
      onclick: () => { i++; if (i < items.length) show(); else finish(); },
    }, i === items.length - 1 ? tr('See the result') : tr('Next'), icon('arrow', 18));
    let done = false;
    const buttons = it.options.map((opt) => h('button', {
      type: 'button', class: 'option',
      onclick: () => {
        if (done) return;
        done = true;
        const ok = opt === it.option;
        if (ok) correct++;
        counted.answered();
        buttons.forEach((b, k) => {
          b.disabled = true;
          if (it.options[k] === it.option) b.classList.add('correct');
          else if (it.options[k] === opt) b.classList.add('wrong');
        });
        set(blank, it.answer);
        blank.classList.add('filled', ok ? 'right' : 'missed');
        const g = text.glossary[it.gloss];
        set(feedback,
          h('p', null, h('b', null, ok ? tr('Correct.') : tr('Not quite.'), ' '), h('span', { ...textAttrs(lang) }, g.tr), ' - ', h('span', text.own ? { dir: 'auto' } : IN_ENGLISH, g.en)),
          readingText(lang.reading(line), 'reading small'),
          h('button', { type: 'button', class: 'btn small', onclick: () => ctx.say(entry) }, icon('volume', 16), tr('Listen to the line')));
        next.hidden = false;
        if (ctx.settings.autoplay !== false) ctx.say(entry, { auto: true });
        next.focus({ preventScroll: true });
        next.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      },
    }, h('span', { class: 'option-label', ...textAttrs(lang) }, opt)));
    set(card,
      title,
      meter(i + 1, items.length, '', tr('Practice progress')),
      line.speaker ? h('span', { class: 'read-speaker' }, line.speaker) : null,
      h('p', { class: 'read-big gap-line', ...textAttrs(lang) }, it.before, blank, it.after),
      line.en ? h('p', { class: 'read-en', ...IN_ENGLISH }, line.en) : null,
      h('div', { class: 'options' }, buttons),
      feedback,
      next);
    if (i) title.focus({ preventScroll: true });
  }

  function finish() {
    const n = items.length;
    set(card, practiceSummary(ctx, text, {
      emoji: correct === n ? '🌟' : '🧩',
      title: tr('{0} / {1} gaps filled', correct, n),
      mode: 'gaps',
      counted,
      lines: [correct === n ? tr('Every word in its place.') : tr('The words you missed are in the glossary under the text.')],
      again: h('button', { type: 'button', class: 'btn primary wide', onclick: start }, tr('Try again - other gaps')),
    }));
  }

  function start() {
    items = gapItems(lang, text);
    i = 0;
    correct = 0;
    if (items.length < MIN_GAPS) {
      set(card, h('p', { class: 'muted' }, tr('This text has too few glossary words for a gap exercise.')),
        h('a', { class: 'btn primary wide', href: href(text.id) }, tr('Back to the text')));
      return;
    }
    show();
  }

  start();
  return [
    h('p', { class: 'muted' }, text.own
      ? tr('A word of the course is missing in each line. Choose the one that fits.')
      : tr('A word from the glossary is missing in each line. Choose the one that fits - the translation helps.')),
    card,
  ];
}

// ---------- Route ----------

function practiceView(ctx, texts, text, mode) {
  if (!canPractise(text)) return readerView(ctx, texts, text);
  const m = modesOf(text).find((x) => x.id === mode) || MODES[0];
  queueMicrotask(() => { document.title = `${tr(m.title)} · ${text.title} · Verbuzo`; });
  const body = m.id === 'shadow' ? shadowMode(ctx, text) : m.id === 'record' ? recordMode(ctx, text) : repeatMode(ctx, text);
  return [...practiceHead(ctx, text, tr(m.title), { translated: m.id === 'repeat' }), modeTabs(text, m.id), voiceBanner(ctx), body];
}

function routeView(ctx, texts, id, mode, arg) {
  const mine = ctx.store.getOwnTexts(ctx.lang.code);
  const own = mine.map((rec) => ownTextFor(ctx.lang, rec));
  if (!id) return listView(ctx, texts, own);
  if (id === 'new') return editor(ctx, null);
  const text = own.find((t) => t.id === id) || texts.find((t) => t.id === id);
  if (text?.own && mode === 'edit') return editor(ctx, mine.find((t) => t.id === id));
  if (!text) {
    return [
      backLink(ctx, '#/read', tr('All texts')),
      h('div', { class: 'summary' }, h('h1', null, tr('Text not found')), h('p', { class: 'muted' }, tr('It may have been renamed or deleted.')),
        h('a', { class: 'btn primary', href: '#/read' }, tr('All texts'))),
    ];
  }
  if (mode === 'practice') return practiceView(ctx, texts, text, arg);
  if (mode === 'gaps') {
    queueMicrotask(() => { document.title = `${tr('Fill the gaps')} · ${text.title} · Verbuzo`; });
    return [...practiceHead(ctx, text, tr('Fill the gaps'), { translated: true }), gapMode(ctx, text)];
  }
  if (mode === 'roleplay') {
    queueMicrotask(() => { document.title = `${tr('Role-play')} · ${text.title} · Verbuzo`; });
    return [...practiceHead(ctx, text, tr('Role-play'), { translated: true }), voiceBanner(ctx), rolePlay(ctx, texts, text, arg)];
  }
  return readerView(ctx, texts, text);
}

export default function read(ctx, id, mode, arg) {
  const { lang } = ctx;
  const view = h('div', { class: `view read${id ? ' read-reader' : ''}`, lang: lang.from });
  let gone = false;
  ctx.onCleanup(() => { gone = true; });

  const fill = (texts) => {
    ctx.game.registerTexts?.(lang.code, texts.map((t) => t.id));
    set(view, routeView(ctx, texts, id, mode, arg));
  };
  const cached = cachedTexts(lang.code);
  if (cached) {
    fill(cached);
    return view;
  }
  set(view,
    backLink(ctx, id ? '#/read' : '#/learn/g/read', id ? tr('All texts') : tr('Learn')),
    h('h1', null, tr('Read & Listen')),
    h('p', { class: 'muted', role: 'status' }, tr('Loading texts…')));
  loadTexts(lang.code).then((texts) => {
    if (gone) return;
    fill(texts);
    focusHeading(view);
  }, (err) => {
    if (gone) return;
    console.warn('Read & Listen: could not load texts', err);
    set(view,
      backLink(ctx, '#/learn/g/read', tr('Learn')),
      h('h1', null, tr('Read & Listen')),
      h('div', { class: 'banner', role: 'alert' }, tr('The texts couldn’t be loaded. Check your connection and try again.')),
      h('button', { type: 'button', class: 'btn primary', onclick: () => ctx.rerender() }, tr('Try again')));
  });
  return view;
}
