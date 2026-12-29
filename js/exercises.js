import { englishForNow } from './components.js';
import { tx, fill, courseName } from './moreLabels.js';
import { label as uiText, IN_ENGLISH, countOf, percent } from './labels.js';
// Exercise types. Each takes (ctx, word, onDone, meta) and returns an element.
// onDone receives { correct, rating } (rating uses the SRS scale) or { skipped: true }.
// 'build' (the sentence builder) takes its sentence from meta.sentence, or builds one from the phrase.
import { h, icon, bindKeys, shuffle, pick, set, motionOff } from './ui.js';
import { feedbackTap } from './native.js';
import {
  playButton, audioControls, pronunciationPanel, speakPractice, exampleBlock, readingLine, registerBlock, regBadge,
  praiseLine, diffLine, sayLater, readingText, scriptLang,
} from './components.js';
import { checkTyped, overlaps, sameMeaning } from './compare.js';
import { AGAIN, HARD, GOOD, EASY } from './srs.js';
import { phraseSentence, checkOrder, tileKey, acceptedOrders } from './sentences.js';
import { canSpeak, onComparisonInterrupt } from './speech.js';
import { lookalikes } from './stats.js';

function once(fn) {
  let called = false;
  return (...args) => { if (!called) { called = true; fn(...args); } };
}

// ---------- Answer sheet, feedback and haptics ----------
//
// Every card's main actions sit in a sheet docked at the bottom of the screen
// (css/session.css), so they are always in reach: before the answer, the
// card's own buttons (Next word, Check, Show answer…) on a plain bar; after it,
// a green or red sheet with the verdict, the right answer and Continue, which
// takes the focus. The session is padded by the sheet's height (--sheet-h) so
// the end of the card can always scroll clear of it.

const reducedMotion = motionOff;

/** A brief tap on a wrong answer when feedback is available. */
export function buzzWrong() {
  feedbackTap(35);
}

/** Visually hidden, polite: says right or wrong (and the answer) while focus moves to Continue. */
function liveRegion() {
  return h('p', { class: 'session-sr', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
}

/** Fill the live region a moment after the focus moves, so both are read out. */
function announce(ctx, region, ...parts) {
  const t = setTimeout(() => set(region, ...parts), 150);
  ctx.onCleanup(() => clearTimeout(t));
}

/** What the live region says about an entry: the word in its own language, then its meaning. */
const spoken = (ctx, tr, en, meaningLang = ctx.lang.from) => [h('span', { lang: ctx.lang.code }, tr), ' - ', h('span', { lang: meaningLang }, en)];

/**
 * Pad the session by the sheet's height, and when `keep` is given (the options
 * answered, the typed word…), scroll just enough to show it above the sheet,
 * without pushing its top under the session head.
 */
function fitSheet(el, keep) {
  if (!el.isConnected || typeof innerHeight !== 'number') return;
  const height = el.offsetHeight;
  el.closest('.session')?.style.setProperty('--sheet-h', `${height}px`);
  const targets = [keep].flat().filter((k) => k?.isConnected);
  if (!targets.length) return;
  const head = document.querySelector('.session-head')?.getBoundingClientRect().bottom || 0;
  const winTop = head + 8;
  const winBottom = innerHeight - height - 12;
  const rects = targets.map((k) => k.getBoundingClientRect());
  const top = Math.min(...rects.map((r) => r.top));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const over = bottom - winBottom;
  if (over <= 0) return;
  // All of them if they fit, else as much as fits from the top-most down; the
  // first one (the option picked, the mic) is always shown whole.
  const [first] = rects;
  const by = Math.min(Math.max(Math.min(over, top - winTop), first.bottom - winBottom), first.top - winTop);
  if (by > 0) window.scrollBy({ top: by, behavior: reducedMotion() ? 'auto' : 'smooth' });
}

/**
 * The docked sheet. `tone`: 'neutral' (a card's actions), 'good', 'bad' or
 * 'warn' (after an answer). Returns the element; `refit(keep)` after changing
 * what it holds.
 */
function sheet(ctx, tone, children, keep) {
  const el = h('div', { class: `answer-sheet ${tone}` }, children);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitSheet(el)) : null;
  ro?.observe(el);
  el.refit = (k) => { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => fitSheet(el, k)); };
  /** Turn a card's action bar into the answer sheet. */
  el.show = (t, kids, k) => { el.className = `answer-sheet ${t}`; set(el, kids); el.refit(k); };
  el.refit(keep);
  ctx.onCleanup(() => {
    ro?.disconnect();
    if (el.isConnected) el.closest('.session')?.style.removeProperty('--sheet-h');
  });
  return el;
}

/** After an answer: the verdict and the right answer (scrolls if long), then Continue. */
const answerParts = (body, button) => [h('div', { class: 'sheet-body' }, body), h('div', { class: 'sheet-actions' }, button)];
const answerSheet = (ctx, tone, body, button, keep) => sheet(ctx, tone, answerParts(body, button), keep);

/** ✓ / ✕ inside an answered option, so right and wrong aren't told by colour alone. */
const mark = (right) => h('span', { class: `mark ${right ? 'yes' : 'no'}` }, icon(right ? 'check' : 'x', 16));

// A translation may hide a distinction between two target words. Do not
// ask for one exact spelling when the learner has no way to choose it.
function promptKey(text) {
  return text.trim().toLowerCase().normalize('NFC').replace(/[ً-ٰٟـ]/gu, '').replace(/[.?!…。！？؟]+$/u, '');
}

export function ambiguousPrompt(lang, word) {
  if (!word.gloss) return false;
  const key = promptKey(word.en);
  return lang.words.some(w => w.id !== word.id && promptKey(w.en) === key &&
    !sameMeaning(w.gloss || w.en, word.gloss));
}

/**
 * Pick 4 options including the target, preferring the same category. A word
 * whose meaning overlaps the target's (“sorry” next to “sorry; excuse me”) is
 * never offered: it would be a second right answer.
 */
export function pickOptions(lang, word, label, n = 4) {
  // Up to two entries that are easy to mix up with it (kış / kız / kuş) come
  // first: telling those apart is the hard part. Then its topic, then the rest.
  const near = shuffle(lookalikes(lang, word, 6)).slice(0, 2);
  const same = shuffle(lang.wordsIn(word.cat).filter((w) => w.id !== word.id && !near.includes(w)));
  const others = shuffle(lang.words.filter((w) => w.cat !== word.cat && !near.includes(w)));
  const seen = new Set([label(word)]);
  const out = [word];
  for (const w of [...near, ...same, ...others]) {
    if (out.length >= n) break;
    const l = label(w);
    if (seen.has(l) || lang.sameSound?.(w, word)) continue;
    if (overlaps(w.gloss || w.en, word.gloss || word.en)) continue;
    if (word.gloss && promptKey(w.en) === promptKey(word.en)) continue;
    seen.add(l);
    out.push(w);
  }
  return shuffle(out);
}

/** The learner's own note on the word (a memory hook), when there is one. */
function myNoteLine(ctx, word) {
  const note = ctx.store?.getNote?.(ctx.lang.code, word.id) || '';
  return note ? h('p', { class: 'my-note-text' }, h('span', { 'aria-hidden': 'true' }, '📝 '), h('span', { class: 'sr-only' }, tx('My note:'), ' '), note) : null;
}

function reveal(ctx, word, correct, extra) {
  const a = ctx.lang.analyze(word);
  return h('div', { class: `reveal ${correct ? 'good' : 'bad'}` },
    h('p', { class: 'verdict' }, icon(correct ? 'check' : 'x', 18), correct ? (ctx.lang.from && ctx.lang.from !== 'en' ? uiText('Right!') : praiseLine(ctx.lang, pick(ctx.lang.praise))) : uiText('Not quite - here’s the answer:')),
    h('div', { class: 'reveal-word' },
      playButton(ctx, word),
      h('div', null,
        h('p', null, h('span', { class: 'tr', lang: ctx.lang.code }, word.tr), h('span', { class: 'en' }, ` - ${word.en}`)),
        readingLine(ctx, word, 'reading small', { full: true }),
        h('p', { class: 'respell small' }, a.respell),
      ),
    ),
    registerBlock(ctx, word, { compact: true }),
    myNoteLine(ctx, word),
    extra,
  );
}

// Auto-advance: at most this long for the answer's audio, then a short pause to see the answer.
const AUTO_NEXT_MAX = 4000;
const AUTO_NEXT_PAUSE = 700;

function continueButton(onClick, label = tx('Continue')) {
  return h('button', { type: 'button', class: 'btn primary wide continue', onclick: onClick }, uiText(label), icon('arrow', 18));
}

/** `asRead`: the answers say how a word is read (a transliteration, a respelling), so nobody translates them. */
function choice(ctx, word, onDone, { kicker, prompt, label, optionLang, render, options = null, cls = '', wrong = AGAIN, extra = null, asRead = false }) {
  const opts = options || pickOptions(ctx.lang, word, label);
  const live = liveRegion();
  let correct = false;
  let answered = false;
  let slipped = false; // the learner says the wrong tap was a slip of the finger

  const buttons = opts.map((w, i) =>
    h('button', { type: 'button', class: 'option', lang: optionLang, onclick: () => answer(i) },
      h('span', { class: 'kbd', 'aria-hidden': 'true' }, String(i + 1)),
      render ? render(w) : h('span', { class: 'option-label', dir: 'auto', translate: asRead ? 'no' : null }, label(w))));

  const finish = once(() => { unbind(); onDone({ correct, rating: slipped ? HARD : correct ? GOOD : wrong, ...(slipped ? { slip: true } : {}) }); });

  function answer(i) {
    if (answered) return;
    answered = true;
    correct = opts[i].id === word.id;
    const right = buttons[opts.findIndex((o) => o.id === word.id)];
    buttons.forEach((b, j) => {
      b.disabled = true;
      if (b === right) { b.classList.add('correct'); b.append(mark(true)); }
      else if (j === i) { b.classList.add('wrong'); b.append(mark(false)); }
    });
    buttons[i].classList.add('picked');
    el.classList.add('answered');
    // A wrong tap that was only a slip: the word is not treated as forgotten
    // (in a review it counts as Hard - sooner than Good, but no starting over).
    // The points and the combo of this answer stay as they fell.
    const canSlip = !correct && wrong === AGAIN;
    ctx.onAnswer?.({ correct, rating: correct ? GOOD : wrong }, { open: canSlip });
    if (!correct) buzzWrong();
    const btn = continueButton(finish);
    const slip = canSlip ? h('button', {
      type: 'button', class: 'link-btn slip-btn',
      onclick: () => { slipped = true; correct = true; finish(); },
    }, tx('I mis-tapped - I knew this one')) : null;
    el.append(answerSheet(ctx, correct ? 'good' : 'bad', reveal(ctx, word, correct, [extra, slip]), btn, [buttons[i], right]));
    announce(ctx, live, `${correct ? uiText('Right!') : tx('Not quite. The answer:')} `, spoken(ctx, word.tr, word.en));
    const said = ctx.say(word, { auto: true });
    btn.focus({ preventScroll: true });
    // Settings → Lessons → "Go on by itself after a right answer": once the
    // word has been said (or a few seconds at most), the next question comes.
    // A wrong answer always waits: it is the one to look at.
    if (correct && ctx.settings?.autoNext === true) {
      const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
      Promise.race([Promise.resolve(said).catch(() => {}), wait(AUTO_NEXT_MAX)]).then(() => wait(AUTO_NEXT_PAUSE)).then(() => { if (!gone) finish(); });
    }
  }

  let gone = false; // the question has left the screen: nothing may go on by itself
  ctx.onCleanup(() => { gone = true; });
  const unbind = bindKeys({
    ...Object.fromEntries(opts.slice(0, 9).map((_, i) => [i + 1, () => answer(i)])),
    Enter: () => { if (answered) finish(); },
  });
  ctx.onCleanup(unbind);

  const el = h('div', { class: 'exercise' },
    h('p', { class: 'kicker' }, uiText(kicker)),
    prompt,
    // The syllables of a word stand in the order they are said (Arabic ones in transliteration).
    h('div', { class: `options ${cls}`.trim(), dir: cls === 'syllables' ? 'ltr' : null }, buttons),
    live,
  );
  return el;
}

export function listen(ctx, word, onDone) {
  // Without a voice for the language there is nothing to listen to: read it instead.
  if (canSpeak(ctx.lang.speech(word).lang) === false) return meaning(ctx, word, onDone);
  const prompt = h('div', { class: 'prompt listen-prompt' },
    h('button', { type: 'button', class: 'big-play', 'aria-label': tx('Play the word again'), onclick: () => play() }, icon('volume', 40)),
    h('button', { type: 'button', class: 'btn small', onclick: () => play({ slow: true }) }, icon('slow', 14), uiText('Slowly')),
  );
  const el = choice(ctx, word, onDone, { kicker: tx('Listen - what does it mean?'), prompt, label: (w) => w.en, optionLang: ctx.lang.from });
  // The first voice lookup can still be pending when the card opens. If
  // playback fails, keep the same options, keyboard focus and scoring.
  let attempt = 0;
  const timer = setTimeout(() => {
    if (!el.classList.contains('answered')) play({ auto: true });
  }, 300);
  function interrupt() { clearTimeout(timer); attempt++; }
  ctx.onCleanup(interrupt);
  ctx.onCleanup(onComparisonInterrupt(reason => { if (reason === 'capture') interrupt(); }));
  async function play(options) {
    clearTimeout(timer);
    const current = ++attempt;
    const played = await ctx.say(word, options);
    if (played !== false || current !== attempt || el.classList.contains('answered') || prompt.querySelector('.prompt-word')) return;
    el.querySelector('.kicker').textContent = tx('What does this mean?');
    prompt.prepend(h('div', { role: 'status' },
      h('p', { class: 'prompt-word', lang: ctx.lang.code }, word.tr), readingLine(ctx, word)));
  }
  return el;
}

export function meaning(ctx, word, onDone) {
  if (ctx.settings.autoplay) sayLater(ctx, word);
  const prompt = h('div', { class: 'prompt' },
    h('p', { class: 'prompt-word', lang: ctx.lang.code }, word.tr, ' ', playButton(ctx, word)),
    readingLine(ctx, word));
  return choice(ctx, word, onDone, { kicker: tx('What does this mean?'), prompt, label: (w) => w.en, optionLang: ctx.lang.from });
}

/**
 * How an entry is read, in Latin letters: rōmaji (Japanese), the
 * transliteration (Arabic), or the “say it like” respelling of its syllables
 * (Ukrainian). null when the pack has none for it.
 */
export function readingLabel(lang, w) {
  const full = lang.fullReading?.(w);
  if (full) return String(full).split(' · ').pop();
  try {
    const parts = lang.analyze(w).words.map((x) => x.syllables.map((y) => y.respell || '').join('-'));
    return parts.length && parts.every((x) => x.replace(/-/g, '')) ? parts.join(' ') : null;
  } catch { return null; }
}

/** The entry and three others of about the same length and number of words, each read differently. */
export function scriptOptions(lang, word, n = 4) {
  const own = readingLabel(lang, word);
  const count = (w) => w.tr.trim().split(/\s+/).length;
  const len = (w) => [...w.tr].length;
  const seen = new Set([own]);
  const near = lang.words
    .filter((w) => w.id !== word.id && count(w) === count(word))
    .sort((a, b) => Math.abs(len(a) - len(word)) - Math.abs(len(b) - len(word)))
    .slice(0, 24);
  const picks = [];
  for (const w of shuffle(near)) {
    const r = readingLabel(lang, w);
    if (!r || seen.has(r)) continue;
    seen.add(r);
    picks.push(w);
    if (picks.length === n - 1) break;
  }
  return shuffle([word, ...picks]);
}

/** Read the script: the word as written, no audio and no reading - pick how it is read. */
export function script(ctx, word, onDone) {
  const { lang } = ctx;
  const options = readingLabel(lang, word) ? scriptOptions(lang, word) : [];
  if (options.length < 3) return meaning(ctx, word, onDone);
  const prompt = h('div', { class: 'prompt' }, h('p', { class: 'prompt-word script-word', lang: lang.code }, word.tr));
  return choice(ctx, word, onDone, { kicker: tx('How is this read?'), prompt, label: (w) => readingLabel(lang, w), options, asRead: true });
}

/**
 * What a "where is the stress?" question needs: the syllables of a one-word
 * entry and which of them is stressed. null for phrases, one-syllable words
 * and words whose stress the pack does not mark.
 */
export function stressItem(lang, w) {
  if (/\s/.test(w.tr.trim())) return null;
  try {
    const a = lang.analyze(w);
    if (a.words.length !== 1 || a.stressMarked === false) return null;
    const { syllables, stressIndex } = a.words[0];
    if (syllables.length < 2 || !Number.isInteger(stressIndex) || stressIndex < 0 || stressIndex >= syllables.length) return null;
    return { syllables: syllables.map((x) => x.text), stressed: stressIndex };
  } catch { return null; }
}

/**
 * Word stress: the word in syllables, with no audio and no reading - tap the
 * syllable that is stressed. The answer then shows and says the word. For
 * languages where stress is free and unwritten, and the phone's voice does
 * not always get it right (Ukrainian).
 */
export function stress(ctx, word, onDone) {
  const item = stressItem(ctx.lang, word);
  if (!item) return meaning(ctx, word, onDone);
  const prompt = h('div', { class: 'prompt' },
    h('p', { class: 'prompt-word', lang: ctx.lang.code }, word.tr),
    h('p', { class: 'prompt-gloss', lang: ctx.lang.from, dir: 'auto' }, word.en));
  return choice(ctx, word, onDone, {
    // Arabic syllables are shown in transliteration, so they are not set in the Arabic font.
    kicker: tx('Which syllable is stressed?'), prompt, cls: 'syllables', asRead: true, optionLang: scriptLang(item.syllables.join('')) || (ctx.lang.dir === 'rtl' ? null : ctx.lang.code),
    // Knowing the word but not its stress is a slip, not a forgotten word: in a
    // review it comes back sooner (Hard) without starting again from the first step.
    wrong: HARD,
    // Where stress follows rules (Arabic), the answer says which one applied.
    extra: ctx.lang.stressNote?.(word) ? [h('p', { class: 'beats-line', ...IN_ENGLISH }, ctx.lang.stressNote(word)), englishForNow(ctx.lang, true)] : null,
    // The stressed syllable stands for the entry itself: that is what choice() counts as right.
    options: item.syllables.map((text, i) => ({ id: i === item.stressed ? word.id : `${word.id}#${i}`, text })),
    label: (o) => o.text,
  });
}

/**
 * What an "in context" question needs: the entry's example sentence with the
 * entry taken out - { before, after, answer, en }. Only when the example has
 * the word exactly as the entry writes it, once, and is more than the word
 * alone; an inflected form in the sentence is not asked. null otherwise.
 */
export function clozeItem(lang, w) {
  const ex = w.example;
  if (!ex?.tr || !ex.en || !w.tr) return null;
  const s = ex.tr;
  // Japanese has no spaces: the word as a run of characters. Elsewhere it has to be a whole word.
  const esc = w.tr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // WKWebView before iOS 16.4 lacks lookbehind. Capture the separator and
  // leave the trailing one in place so a repeated word still counts twice.
  const re = lang.code === 'ja' ? new RegExp(esc, 'gu') : new RegExp(`(^|[^\\p{L}\\p{M}\\p{N}])${esc}(?![\\p{L}\\p{M}\\p{N}])`, 'giu');
  const hits = [...s.matchAll(re)];
  if (hits.length !== 1) return null;
  const [match, separator = ''] = hits[0];
  const before = s.slice(0, hits[0].index + separator.length);
  const after = s.slice(hits[0].index + match.length);
  if (!/[\p{L}\p{N}]/u.test(before + after)) return null; // the sentence is just the word
  return { before, after, answer: match.slice(separator.length), en: ex.en };
}

/**
 * In context: the word's example sentence with a gap where the word goes,
 * and its translation - choose the word. No audio and no reading until the
 * answer, which shows and plays the whole sentence.
 */
export function cloze(ctx, word, onDone) {
  const item = clozeItem(ctx.lang, word);
  if (!item) return produce(ctx, word, onDone);
  const { lang } = ctx;
  const prompt = h('div', { class: 'prompt' },
    h('p', { class: 'prompt-word build-en cloze-sentence', lang: lang.code, dir: lang.dir },
      item.before, h('span', { class: 'gap-blank', role: 'img', 'aria-label': tx('blank') }), item.after),
    h('p', { class: 'prompt-gloss', lang: word.example?.meaningLang || ctx.lang.from, dir: 'auto' }, item.en));
  return choice(ctx, word, onDone, {
    kicker: tx('Which word is missing?'), prompt, label: (w) => w.tr, optionLang: lang.code,
    extra: exampleBlock(ctx, word),
  });
}

/**
 * What a "tricky letters" question needs (a pack with `misread`: letter →
 * the letters it is wrongly read as): how a one-word entry is read, and how
 * it would be read if those letters were misread - each of them alone, and
 * all together. null when the word has none of the letters.
 * @returns {{ right: string, wrong: string[] } | null}
 */
export function misreadItem(lang, w) {
  if (!lang.misread || /\s/.test(w.tr.trim())) return null;
  try {
    const low = w.tr.toLocaleLowerCase(lang.code);
    const present = Object.keys(lang.misread).filter((l) => low.includes(l));
    if (!present.length) return null;
    const right = lang.analyze(w).respell;
    const wrong = [];
    const add = (tr) => {
      const r = lang.analyze({ ...w, tr }).respell;
      if (r && r !== right && !wrong.includes(r)) wrong.push(r);
    };
    for (const l of present) for (const to of lang.misread[l]) add(low.replaceAll(l, to));
    if (present.length > 1) add(present.reduce((t, l) => t.replaceAll(l, lang.misread[l][0]), low));
    return right && wrong.length ? { right, wrong } : null;
  } catch { return null; }
}

/**
 * Tricky letters: the word as written, no audio - pick how it is read. The
 * wrong answers are what the word would sound like with its special letters
 * read the English way. The answer says what each of those letters is.
 */
export function letters(ctx, word, onDone) {
  const item = misreadItem(ctx.lang, word);
  if (!item) return meaning(ctx, word, onDone);
  const prompt = h('div', { class: 'prompt' },
    h('p', { class: 'prompt-word', lang: ctx.lang.code }, word.tr),
    h('p', { class: 'prompt-gloss', lang: ctx.lang.from, dir: 'auto' }, word.en));
  const notes = ctx.lang.letterNotes?.(word) || [];
  return choice(ctx, word, onDone, {
    kicker: tx('How is this read?'), prompt, asRead: true,
    // The right reading stands for the entry itself: that is what choice() counts as right.
    options: shuffle([{ id: word.id, text: item.right }, ...shuffle(item.wrong).slice(0, 3).map((text, i) => ({ id: `${word.id}#${i}`, text }))]),
    label: (o) => o.text,
    wrong: HARD,
    extra: notes.length ? h('p', { class: 'beats-line' }, notes.map((n, i) => [i ? ' · ' : null, h('b', { lang: ctx.lang.code }, n.letter), ' ', h('span', IN_ENGLISH, n.hint)])) : null,
  });
}

/**
 * What a "count the beats" question needs (Japanese): the beats (morae) of a
 * one-word entry - but only of words where counting teaches something: a
 * small っ, ん, a long vowel or a second vowel, or a contracted sound (きゃ).
 * null otherwise.
 */
export function beatItem(lang, w) {
  if (!w.kana || /\s/.test(w.kana.trim())) return null;
  try {
    const a = lang.analyze(w);
    if (a.words.length !== 1) return null;
    const beats = a.words[0].syllables.map((x) => x.text);
    if (beats.length < 2 || beats.length > 8) return null;
    const telling = beats.some((b, i) => /^[っッんンー]$/.test(b) || /[ゃゅょャュョぁぃぅぇぉァィゥェォ]/.test(b) || (i > 0 && /^[あいうえおアイウエオ]$/.test(b)));
    return telling ? { beats } : null;
  } catch { return null; }
}

/** Four numbers in a row that include `n`, starting one or two below it (never below 1). */
export function beatOptions(n, random = Math.random) {
  const start = Math.max(1, n - (random() < 0.5 ? 1 : 2));
  return [0, 1, 2, 3].map((k) => start + k);
}

/**
 * Count the beats: the word in its script and in kana, no audio - how many
 * beats (morae) does it have? Japanese rhythm gives every beat the same
 * length, and a small っ, ん and the second half of a long vowel are beats of
 * their own. The answer shows the word beat by beat and says it.
 */
export function beats(ctx, word, onDone) {
  const item = beatItem(ctx.lang, word);
  if (!item) return meaning(ctx, word, onDone);
  const n = item.beats.length;
  const kana = word.kana.replace(/\s+/g, '');
  const prompt = h('div', { class: 'prompt' },
    h('p', { class: 'prompt-word', lang: ctx.lang.code }, word.tr),
    kana !== word.tr ? h('p', { class: 'reading', lang: ctx.lang.code }, kana) : null,
    h('p', { class: 'prompt-gloss', lang: ctx.lang.from, dir: 'auto' }, word.en));
  return choice(ctx, word, onDone, {
    kicker: tx('How many beats?'), prompt, cls: 'syllables',
    // The right number stands for the entry itself: that is what choice() counts as right.
    options: beatOptions(n).map((k) => ({ id: k === n ? word.id : `${word.id}#${k}`, text: String(k) })),
    label: (o) => o.text,
    wrong: HARD,
    extra: h('p', { class: 'beats-line' }, h('b', { lang: ctx.lang.code }, item.beats.join(' · ')), ` - ${tx('{0} beats. っ, ん and the second half of a long vowel each take a beat; きゃ, しゅ, ちょ take one.', n)}`),
  });
}

export function produce(ctx, word, onDone) {
  const prompt = h('div', { class: 'prompt' }, h('p', { class: 'prompt-word en', lang: ctx.lang.from, dir: 'auto' }, word.en));
  return choice(ctx, word, onDone, {
    kicker: ctx.lang.from && ctx.lang.from !== 'en' ? uiText('Choose the word') : `Choose the ${ctx.lang.name}`, prompt, label: (w) => w.tr,
    // Show the reading (kana / transliteration) under the script for beginners.
    render: (w) => h('span', { class: 'option-label', dir: 'auto' },
      h('span', { lang: ctx.lang.code }, w.tr),
      readingText(ctx.lang.reading(w), 'option-reading', 'small')),
  });
}

export function type(ctx, word, onDone) {
  const { lang } = ctx;
  if (ambiguousPrompt(lang, word)) return produce(ctx, word, onDone);
  const input = h('input', {
    class: 'answer-input', type: 'text', lang: lang.code, autocomplete: 'off', autocapitalize: 'off',
    autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': tx('Your answer in {0}', courseName(lang)),
    placeholder: lang.from && lang.from !== 'en' ? uiText('Your answer') : lang.typingHint, dir: 'auto',
  });
  const live = liveRegion();
  // Check stays under the field (a bar at the bottom would sit behind the
  // phone's keyboard); the verdict and Continue then come up in the sheet.
  const submit = h('button', { type: 'submit', class: 'btn primary wide' }, uiText('Check'));
  let result = null;

  function insert(c) {
    const s = input.selectionStart ?? input.value.length;
    const e = input.selectionEnd ?? s;
    input.value = input.value.slice(0, s) + c + input.value.slice(e);
    input.focus();
    input.setSelectionRange(s + c.length, s + c.length);
  }

  const chars = h('div', { class: 'char-row', 'aria-label': tx('Special letters'), hidden: !lang.specialChars.length },
    lang.specialChars.map((c) => h('button', { type: 'button', class: 'char', lang: lang.code, onclick: () => insert(c) }, c)));

  const finish = once(() => { unbind(); onDone(result); });

  function check() {
    const v = input.value;
    if (!v.trim()) { input.focus(); return; }
    // Accepted forms include romanisations (rōmaji, transliteration) for scripts
    // that are hard to type on a phone keyboard; a different word of the course
    // is never “almost” right (compare.js checkTyped).
    const verdict = checkTyped(lang, word, v);
    const rating = verdict.verdict === 'good' ? GOOD : verdict.verdict === 'almost' ? HARD : AGAIN;
    const right = rating !== AGAIN;
    // A slip (special letters, spaces) still grows the interval less, but doesn't lower ease.
    result = { correct: right, rating, ...(verdict.slip ? { slip: true } : {}) };
    input.readOnly = true;
    input.classList.add(right ? 'right' : 'wrong');
    chars.hidden = true;
    submit.hidden = true;
    el.classList.add('answered');
    ctx.onAnswer?.(result);
    if (!right) buzzWrong();
    const btn = continueButton(finish);
    el.append(answerSheet(ctx, right ? 'good' : 'bad', reveal(ctx, word, right, typedNote(lang, word, verdict, v)), btn, input));
    announce(ctx, live, `${right ? uiText('Right!') : tx('Not quite. The answer:')} `, spoken(ctx, word.tr, word.en));
    ctx.say(word, { auto: true });
    // Moving focus off the field also closes the phone's keyboard.
    btn.focus({ preventScroll: true });
  }

  const form = h('form', {
    class: 'type-form',
    onsubmit: (e) => { e.preventDefault(); if (result) finish(); else check(); },
  }, input, chars, submit);

  // Enter continues from anywhere once checked (in the field, the form does it).
  const unbind = bindKeys({ Enter: () => { if (result) finish(); } });
  ctx.onCleanup(unbind);
  const t = setTimeout(() => { if (!result) input.focus({ preventScroll: true }); }, 50);
  ctx.onCleanup(() => clearTimeout(t));

  const el = h('div', { class: 'exercise' },
    h('p', { class: 'kicker' }, lang.from && lang.from !== 'en' ? uiText('Write the word') : `Write it in ${lang.name}`),
    h('div', { class: 'prompt' }, h('p', { class: 'prompt-word en', lang: ctx.lang.from, dir: 'auto' }, word.en)),
    form,
    live,
  );
  return el;
}

/** The hint under a typed answer: which word it was, the spacing, or the letters to fix. */
function typedNote(lang, word, v, typed) {
  const q = (text, l = lang.code) => h('q', { lang: l }, text);
  const roman = (text) => (/^[\p{Script=Latin}\s'ʾʿ’-]+$/u.test(text) ? null : lang.code);
  // One of: the Egyptian form, the formal / polite / neutral / casual / slang form, another way to say it.
  const pairName = (p) => tx(p.dialect ? `the ${p.dialect} form` : p.reg ? `the ${p.reg} form` : 'another way to say it');
  switch (v.kind) {
    case 'also':
      return h('p', { class: 'hint' }, v.other.id === word.id
        ? fill(tx('Also right! {0} is {1}. This card’s word is {2}.'), q(v.form), pairName(word.pair || {}), q(word.tr))
        : fill(tx('Also right! {0} means “{1}” too. This card’s word is {2}.'), q(v.other.tr), v.other.en, q(word.tr)));
    case 'spelling':
      return h('p', { class: 'hint' }, fill(tx('Right - the course spells it {0}.'), q(v.form, roman(v.form))));
    case 'spaces':
      return h('p', { class: 'hint' }, fill(tx('Almost! Check the spaces: {0}'), q(v.form, roman(v.form))));
    case 'letters':
    case 'loose':
      // The accepted answer as written (its own script, spaces and marks), letters to fix marked.
      return h('div', null,
        h('p', { class: 'hint' }, v.kind === 'loose' ? tx('Almost! The usual spelling is:') : tx(lang.almostHint)),
        diffLine(lang.diffAsWritten(v.form, lang.normalize(typed)), { lang: roman(v.form) }));
    case 'other': {
      const other = v.pair ? { tr: v.form, en: v.other.pair.en || v.other.en } : v.other;
      return h('p', { class: 'hint' }, fill(tx('That’s {0} - “{1}”, a different word. You wrote: {2}'), q(other.tr), other.en, q(typed, roman(typed))));
    }
    default:
      // What was typed, in its own script (Latin quotes stay Latin in Arabic).
      return h('p', { class: 'hint' }, fill(tx('You wrote: {0}'), q(typed, roman(typed))));
  }
}

// Speech scores: GOOD from 85 %, HARD from 70 %. A different word or the
// opposite meaning scores at most 50 % (compare.js scoreWord), so it never counts.
export const SPEAK_GOOD = 0.85;
export const SPEAK_HARD = 0.7;
export const speakRating = (score) => (score >= SPEAK_GOOD ? GOOD : score >= SPEAK_HARD ? HARD : AGAIN);

export function speak(ctx, word, onDone) {
  let best = 0;
  const live = liveRegion();
  const finish = once((r) => { unbind(); onDone(r); });
  const rate = () => speakRating(best);

  const cont = continueButton(() => finish({ correct: rate() !== AGAIN, rating: rate() }));
  cont.disabled = true;
  // The best score so far, on the sheet next to Continue (the attempt's details stay on the card).
  const verdict = h('p', { class: 'verdict', hidden: true });
  const bar = sheet(ctx, 'neutral', [
    verdict,
    h('div', { class: 'actions split' },
      h('button', { type: 'button', class: 'btn ghost', onclick: () => finish({ skipped: true }) }, tx('Can’t speak now')),
      cont),
  ]);

  const practice = speakPractice(ctx, word, {
    onResult: ({ best: b, attempts = 1 }) => {
      best = b;
      cont.disabled = false;
      const r = rate();
      const [tone, text] = r === GOOD ? ['good', tx('Well said!')] : r === HARD ? ['warn', tx('Almost there')] : ['bad', tx('Not yet - try again')];
      const reached = percent(Math.round(best * 100));
      const score = attempts > 1 ? tx('best {0}', reached) : reached;
      bar.className = `answer-sheet ${tone}`;
      set(verdict, icon(r === AGAIN ? 'x' : 'check', 18), h('span', null, text, ' ', h('small', null, `· ${score}`)));
      verdict.hidden = false;
      // What counts if the round is left now. "Not yet - try again" is no answer yet: the word stays due.
      if (r === AGAIN) buzzWrong(); else ctx.onTry?.({ correct: true, rating: r });
      announce(ctx, live, `${text} ${score}.`);
      // Show the score, but keep the mic in view to try again.
      bar.refit([practice.querySelector?.('.mic-btn'), practice.querySelector?.('.speak-result')]);
      // Said well: the focus moves to Continue (Enter / Space go on). Otherwise
      // it stays on the mic, so Enter / Space try again.
      const at = document.activeElement;
      if (r === GOOD && (!at || at === document.body || el.contains(at))) cont.focus({ preventScroll: true });
    },
    onOverride: () => finish({ correct: true, rating: GOOD }),
  });

  // Enter goes on once there is a score (on a focused button, the button acts: the mic tries again).
  const unbind = bindKeys({ Enter: () => { if (!cont.disabled) cont.click(); } });
  ctx.onCleanup(unbind);

  if (ctx.settings.autoplay) sayLater(ctx, word);

  const el = h('div', { class: 'exercise' },
    h('p', { class: 'kicker' }, uiText('Say it out loud')),
    h('div', { class: 'prompt' },
      h('p', { class: 'prompt-word', lang: ctx.lang.code }, word.tr, ' ', playButton(ctx, word), playButton(ctx, word, { slow: true })),
      readingLine(ctx, word),
      h('p', { class: 'prompt-sub', lang: ctx.lang.from, dir: 'auto' }, word.en)),
    pronunciationPanel(ctx, word, { compact: true }),
    practice,
    live,
    bar,
  );
  return el;
}

export function flashcard(ctx, word, onDone) {
  // Settings → Lessons → "Flashcards show first": the meaning (recall the word), or the word (recall what it means).
  const wordFirst = ctx.settings?.cardFront === 'word';
  const back = h('div', { class: 'card-back', hidden: true });
  let shown = false;
  const finish = once((rating) => { unbind(); onDone({ correct: rating !== AGAIN, rating }); });

  const ratings = [
    [AGAIN, tx('Again'), 'bad'], [HARD, tx('Hard'), 'warn'], [GOOD, tx('Good'), 'good'], [EASY, tx('Easy'), 'easy'],
  ];
  const bar = sheet(ctx, 'neutral', h('button', { type: 'button', class: 'btn primary wide', onclick: show }, uiText('Show answer')));

  function show() {
    if (shown) return;
    shown = true;
    back.hidden = false;
    set(back,
      wordFirst
        ? h('p', { class: 'prompt-word en', lang: ctx.lang.from, dir: 'auto' }, word.en)
        : h('p', { class: 'prompt-word', lang: ctx.lang.code }, word.tr, ' ', playButton(ctx, word)),
      readingLine(ctx, word, 'reading', { full: true }),
      pronunciationPanel(ctx, word, { compact: true }),
      myNoteLine(ctx, word),
    );
    if (!wordFirst) ctx.say(word, { auto: true }); // (word first: it was said with the front)
    // The question labels the group, which takes the focus (the button that had it is gone).
    const row = h('div', { class: 'rating-row', role: 'group', 'aria-label': tx('How well did you remember it?'), tabindex: '-1' },
      ratings.map(([r, label, cls], i) =>
        h('button', { type: 'button', class: `rate ${cls}`, onclick: () => finish(r) },
          h('span', { class: 'kbd', 'aria-hidden': 'true' }, String(i + 1)), label)));
    set(bar, h('p', { class: 'hint center sheet-question', 'aria-hidden': 'true' }, tx('How well did you remember it?')), row);
    bar.classList.add('rating');
    row.focus({ preventScroll: true });
    bar.refit(back);
  }

  const unbind = bindKeys({
    ' ': show, Enter: show,
    1: () => shown && finish(AGAIN), 2: () => shown && finish(HARD), 3: () => shown && finish(GOOD), 4: () => shown && finish(EASY),
  });
  ctx.onCleanup(unbind);

  if (wordFirst && ctx.settings.autoplay) sayLater(ctx, word);
  return h('div', { class: 'exercise' },
    h('p', { class: 'kicker' }, wordFirst ? uiText('Do you remember what it means?') : ctx.lang.from && ctx.lang.from !== 'en' ? uiText('Remember the word?') : `Do you remember the ${ctx.lang.name}?`),
    h('div', { class: 'prompt' }, wordFirst
      ? h('p', { class: 'prompt-word', lang: ctx.lang.code }, word.tr, ' ', playButton(ctx, word))
      : h('p', { class: 'prompt-word en', lang: ctx.lang.from, dir: 'auto' }, word.en)),
    back,
    bar,
  );
}

/** Teaching card used when a word is first introduced. */
export function intro(ctx, word, onDone, meta = {}) {
  if (ctx.settings.autoplay) sayLater(ctx, word);
  const finish = once(() => { unbind(); onDone({ intro: true }); });
  const unbind = bindKeys({ Enter: finish });
  ctx.onCleanup(unbind);

  return h('div', { class: 'exercise intro' },
    h('p', { class: 'kicker' }, ctx.lang.from && ctx.lang.from !== 'en' ? `${uiText('New word')} ${countOf(meta.index + 1, meta.total)}` : `New word ${meta.index + 1} of ${meta.total}`),
    h('div', { class: 'word-hero' },
      h('h2', { class: 'hero-tr', lang: ctx.lang.code }, word.tr),
      readingLine(ctx, word, 'reading', { full: true }),
      h('p', { class: 'hero-en', lang: ctx.lang.from, dir: 'auto' }, word.en, ' ', regBadge(word)),
    ),
    audioControls(ctx, word),
    pronunciationPanel(ctx, word),
    registerBlock(ctx, word),
    exampleBlock(ctx, word),
    word.note ? [h('p', { class: 'note', ...IN_ENGLISH }, word.note), englishForNow(ctx.lang, true)] : null,
    myNoteLine(ctx, word),
    h('details', { class: 'try-speak' },
      h('summary', null, icon('mic', 16), tx('Try saying it')),
      speakPractice(ctx, word)),
    // Next word stays in reach at the bottom of the screen however long the card is.
    sheet(ctx, 'neutral', h('div', { class: 'actions split intro-actions' },
      h('button', {
        type: 'button', class: 'btn', title: tx('Skip this word - it will only come back for a check in about a month'),
        onclick: () => { unbind(); onDone({ intro: true, known: true }); },
      }, icon('check', 18), uiText('Already learned')),
      continueButton(finish, meta.index + 1 === meta.total ? tx('Start quick check') : tx('Next word')))),
  );
}

// ---------- Sentence builder ----------

/**
 * The tiles (words without punctuation or a sentence-initial capital) in a
 * random order that isn't already a right answer, when the words allow one.
 */
function scramble(lang, s) {
  const tiles = (s.tiles || s.tokens).map((text) => ({ text, key: tileKey(lang, text) }));
  const right = new Set(acceptedOrders(lang, s).map((o) => o.join(' ')));
  const isRight = (ts) => right.has(ts.map((t) => t.key).join(' '));
  let out = shuffle(tiles);
  for (let n = 0; n < 12 && isRight(out); n++) out = shuffle(tiles);
  return out;
}

/**
 * After checking: the sentence as written (capitals and punctuation back),
 * its reading and meaning, and the learner's order when it was wrong or a
 * valid order other than the usual one.
 */
function sentenceReveal(ctx, s, correct, mine, usual = true) {
  const { lang } = ctx;
  return h('div', { class: `reveal ${correct ? 'good' : 'bad'}` },
    h('p', { class: 'verdict' }, icon(correct ? 'check' : 'x', 18),
      correct ? praiseLine(lang, pick(lang.praise)) : tx('Not quite - here’s the right order:')),
    correct && !usual ? h('p', { class: 'hint build-also' }, tx('Also right - the usual order is:')) : null,
    h('div', { class: 'reveal-word' },
      playButton(ctx, s.audio ?? s.audioText),
      h('div', null,
        h('p', { class: 'tr', lang: lang.code }, s.display || s.text),
        s.reading ? h('p', { class: 'reading small' }, s.reading) : null,
        h('p', { class: 'en', lang: s.meaningLang || lang.from, dir: 'auto' }, s.en))),
    correct ? null : h('p', { class: 'hint build-mine' }, fill(tx('Your order: {0}'), h('q', { lang: lang.code }, mine.join(' ')))),
  );
}

/**
 * Sentence builder: the English meaning (audio on request) and the sentence's
 * words as shuffled tiles to tap into the answer line. `meta.sentence` comes
 * from sentences.js; in a review it is built from the phrase being reviewed.
 */
export function build(ctx, word, onDone, meta = {}) {
  const { lang } = ctx;
  const s = meta.sentence || phraseSentence(lang, word);
  if (!s) return produce(ctx, word, onDone);
  const tiles = scramble(lang, s);
  const placed = []; // indexes into tiles, in the learner's order
  let lineEls = [];
  let result = null;

  const finish = once((r) => { unbind(); onDone(r); });
  const live = liveRegion();
  const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const empty = h('span', { class: 'build-empty' }, tx('Tap the words in order'));
  const line = h('div', { class: 'build-line', role: 'group', 'aria-label': tx('Your sentence'), dir: lang.dir }, empty);
  const slots = tiles.map((t, i) => h('button', { type: 'button', class: 'tile', lang: lang.code, onclick: () => place(i, true) },
    i < 9 ? h('span', { class: 'kbd', 'aria-hidden': 'true' }, String(i + 1)) : null,
    t.text));
  const bank = h('div', { class: 'build-bank', role: 'group', 'aria-label': tx('Words to use'), dir: lang.dir }, slots);
  const checkBtn = h('button', { type: 'button', class: 'btn primary', onclick: check }, uiText('Check'));
  // Skip and Check on the bar at the bottom (a hint such as “2 left” right above
  // them); after checking it becomes the answer sheet.
  const bar = sheet(ctx, 'neutral', [
    feedback,
    h('div', { class: 'actions split' },
      h('button', { type: 'button', class: 'btn ghost', onclick: () => finish({ skipped: true }) }, uiText('Skip')),
      checkBtn),
  ]);

  const hint = (text) => { if (!result) set(feedback, text ? h('p', { class: 'hint' }, text) : null); };

  function renderLine() {
    lineEls = placed.map((i, pos) => h('button', { type: 'button', class: 'tile', lang: lang.code, onclick: () => unplace(pos, true) }, tiles[i].text));
    set(line, lineEls.length ? lineEls : empty);
  }

  function place(i, fromTile = false) {
    if (result || placed.includes(i)) return;
    const hadFocus = fromTile || document.activeElement === slots[i];
    placed.push(i);
    // The tile leaves an empty slot in the bank, so the other tiles don't jump.
    slots[i].classList.add('used');
    slots[i].disabled = true;
    slots[i].setAttribute('aria-hidden', 'true');
    renderLine();
    hint(null);
    // Its button is gone from view: focus the next word left in the bank, or Check once all are placed.
    if (hadFocus || placed.length === tiles.length) {
      const left = slots.filter((b, j) => !placed.includes(j));
      (left.find((b) => slots.indexOf(b) > i) || left[left.length - 1] || checkBtn).focus({ preventScroll: true });
    }
  }

  function unplace(pos, fromTile = false) {
    if (result || pos < 0) return;
    const hadFocus = fromTile || lineEls.includes(document.activeElement);
    const [i] = placed.splice(pos, 1);
    slots[i].classList.remove('used');
    slots[i].disabled = false;
    slots[i].removeAttribute('aria-hidden');
    renderLine();
    hint(null);
    if (hadFocus) (lineEls[pos] || lineEls[pos - 1] || slots[i]).focus({ preventScroll: true });
  }

  function check() {
    if (result) return;
    const left = tiles.length - placed.length;
    if (left) { hint(tx('Use all the words first - {0} left.', left)); return; }
    const mine = placed.map((i) => tiles[i].text);
    const { correct, marks, usual } = checkOrder(lang, s, mine);
    result = { correct, rating: correct ? GOOD : AGAIN };
    lineEls.forEach((b, pos) => { b.disabled = true; b.classList.add(marks[pos] ? 'correct' : 'wrong'); });
    line.classList.add(correct ? 'right' : 'wrong');
    bank.hidden = true;
    el.classList.add('answered');
    ctx.onAnswer?.(result);
    if (!correct) buzzWrong();
    const btn = continueButton(() => finish(result));
    bar.show(correct ? 'good' : 'bad', answerParts(sentenceReveal(ctx, s, correct, mine, usual), btn), line);
    announce(ctx, live, `${correct ? uiText('Right!') : tx('Not quite. The right order:')} `, spoken(ctx, s.display || s.text, s.en, s.meaningLang));
    ctx.say(s.audio ?? s.audioText, { auto: true });
    btn.focus({ preventScroll: true });
  }

  const keys = {
    Enter: () => (result ? finish(result) : check()),
    Backspace: () => unplace(placed.length - 1),
  };
  slots.slice(0, 9).forEach((b, i) => { keys[i + 1] = () => place(i); });
  const unbind = bindKeys(keys);
  ctx.onCleanup(unbind);

  // By ear (dictation): the sentence is only heard - its meaning shows with the
  // answer. Without a voice for the language it falls back to the meaning.
  const byEar = !!meta.byEar && canSpeak(lang.speech(s.audio ?? s.audioText).lang) !== false;
  const meaning = h('p', { class: 'prompt-word en build-en', lang: s.meaningLang || ctx.lang.from, dir: 'auto', hidden: byEar }, s.en, ' ', regBadge(s));
  const inEnglish = s.meaningLang === 'en' ? englishForNow(lang, true) : null; // from a lesson or a text: the meaning is not translated yet
  if (inEnglish) inEnglish.hidden = byEar;
  if (byEar) {
    const t = setTimeout(() => Promise.resolve(ctx.say(s.audio ?? s.audioText, { auto: true })).then((ok) => { if (ok === false) { meaning.hidden = false; if (inEnglish) inEnglish.hidden = false; } }), 350);
    ctx.onCleanup(() => clearTimeout(t));
  }
  const el = h('div', { class: `exercise build${byEar ? ' by-ear' : ''}` },
    h('p', { class: 'kicker' }, uiText(byEar ? 'Build what you hear' : 'Put the words in order')),
    h('div', { class: 'prompt build-prompt' },
      meaning,
      inEnglish,
      byEar ? h('p', { class: 'hint build-ear-hint' }, tx('Listen as often as you like - the meaning comes with the answer.')) : null,
      // Labelled buttons, not playButton(): its label would read the answer out to screen readers.
      h('div', { class: 'build-audio' },
        h('button', { type: 'button', class: 'btn small', onclick: () => ctx.say(s.audio ?? s.audioText) }, icon('volume', 14), uiText('Listen')),
        h('button', { type: 'button', class: 'btn small', onclick: () => ctx.say(s.audio ?? s.audioText, { slow: true }) }, icon('slow', 14), uiText('Slowly')))),
    line,
    bank,
    live,
    bar,
  );
  return el;
}

export const EXERCISES = { listen, meaning, produce, type, speak, flashcard, intro, build, script, stress, beats, letters, cloze };
