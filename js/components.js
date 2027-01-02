import { tx, fill, courseName } from './moreLabels.js';
import { readingLabel as tr } from './readingLabels.js';
import { label as uiText, speakerAttrs, IN_ENGLISH, countOf, percent } from './labels.js';
// Reusable UI pieces: audio buttons, pronunciation breakdown, speaking practice.
import { h, icon, platform, set, ipaText, dialogKey, focusAgain } from './ui.js';
import * as speech from './speech.js';
import { scoreWord } from './compare.js';
import { autoGlossary, markGlossary, playClip } from './reader.js';

// Audio takes what is being spoken, not just its text: an entry ({ tr, kana?,
// tl?, dialect?, say? }), an example or pair object, a string, or a resolved
// { text, lang }. ctx.say() reads it through lang.speech(), so the voice gets
// say.js overrides, Arabic pausal forms and the Egyptian voice.

/** The text as shown, for labels. */
const shownText = (target) => (typeof target === 'string' ? target : target?.tr ?? target?.text ?? '');

export function playButton(ctx, target, { label = tx('Listen'), slow = false, cls = '' } = {}) {
  return h('button', {
    type: 'button',
    class: `icon-btn play ${cls}`,
    'aria-label': `${label}: ${shownText(target)}`,
    title: slow ? tx('Play slowly') : tx('Play'),
    onclick: (e) => { e.stopPropagation(); ctx.say(target, { slow }); },
  }, icon(slow ? 'slow' : 'volume'));
}

/** Listen / Slowly buttons, with a note on how to get a voice when the device has none. */
export function audioControls(ctx, target) {
  return h('div', null,
    h('div', { class: 'audio-controls' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => ctx.say(target) }, icon('volume'), uiText('Listen')),
      h('button', { type: 'button', class: 'btn', onclick: () => ctx.say(target, { slow: true }) }, icon('slow'), uiText('Slowly')),
    ),
    voiceBanner(ctx, { lang: ctx.lang.speech(target).lang, style: { marginBottom: '1rem' } }),
  );
}

/** Syllables (or morae) with stress, IPA, respelling and notes on tricky letters. */
export function pronunciationPanel(ctx, word, { compact = false } = {}) {
  const { lang } = ctx;
  const a = lang.analyze(word);
  // Chips are normally in the language's own script and can be spoken one by
  // one. Some packs (Arabic) show them in transliteration instead.
  const chipLang = a.chipLang === undefined ? lang.code : a.chipLang;
  const speakable = a.chipsSpeakable !== false;
  const syllableRow = h('div', { class: 'syllables', lang: chipLang || null },
    a.words.map((w, wi) => [
      wi > 0 ? h('span', { class: 'syl-gap' }) : null,
      w.syllables.map((s, i) => h('button', {
        type: 'button',
        class: `syl${i === w.stressIndex ? ' stressed' : ''}`,
        title: i === w.stressIndex ? tx('Stressed syllable') : (speakable ? tx('Tap to hear this part') : tx('Tap to hear the word slowly')),
        // A chip says what it sounds like (`say`: わ for a particle は, きっぷ
        // for っ), or, when chips aren't in a script a voice reads (Arabic
        // transliteration), the word it belongs to.
        onclick: () => ctx.say(speakable ? { text: s.say ?? s.text } : (s.say ?? word), { slow: true }),
      }, s.text)),
    ]),
  );

  const notes = lang.letterNotes(word);
  return h('div', { class: `pron${compact ? ' compact' : ''}` },
    syllableRow,
    h('dl', { class: 'pron-facts' },
      h('div', null, h('dt', null, uiText('Say it like')), h('dd', { class: 'respell' }, a.respell)),
      h('div', null, h('dt', null, 'IPA'), h('dd', { class: 'ipa' }, ipaText(a.ipa))),
    ),
    !compact ? h('p', { class: 'hint', dir: 'auto' }, tx(lang.pronHint(a))) : null,
    !compact ? regionVoiceNote(ctx, word) : null,
    !compact && notes.length
      ? h('ul', { class: 'letter-notes' }, notes.map((n) =>
        h('li', IN_ENGLISH, h('b', { lang: lang.code }, n.letter), h('span', { class: 'ipa' }, `/${n.ipa}/`), ' ', n.hint)))
      : null,
  );
}

/** Secondary line under a word: kana reading, transliteration… (null when the pack has none). */
/** `full`: always the complete reading (new words, answers), whatever the reading-aid setting. */
export function readingLine(ctx, word, cls = 'reading', { full = false } = {}) {
  return readingText(full ? ctx.lang.fullReading(word) : ctx.lang.reading(word), cls);
}

/**
 * A reading as a paragraph. One in parts (kana · rōmaji) keeps its parts
 * whole: side by side while they fit, the second under the first when they
 * don't (css .rd-split), so a line never ends on a lone "·". Screen readers
 * still hear the separator.
 */
export function readingText(r, cls = 'reading', tag = 'p') {
  if (!r) return null;
  const parts = String(r).split(' · ');
  if (parts.length < 2) return h(tag, { class: cls, lang: scriptLang(r) }, r);
  return h(tag, { class: `${cls} rd-split${[...r].length > 22 ? ' rd-long' : ''}` },
    parts.map((t, i) => [i ? h('span', { class: 'rd-sep' }, ' · ') : null, h('span', { class: 'rd-part', lang: scriptLang(t) }, t)]));
}

/**
 * The language of a reading's part when it is written in a script with its
 * own font (kana or kanji, Arabic), else null: the kana of "みず · mizu" is
 * then set in the Japanese font, not a fallback (which can be a Chinese one).
 */
export function scriptLang(text) {
  const t = String(text ?? '');
  if (/[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(t)) return 'ja';
  if (/\p{Script=Arabic}/u.test(t)) return 'ar';
  return null;
}

/**
 * For a regional form (Egyptian Arabic) on a device with no voice from that
 * region: the pack's note on what the other voice gets wrong.
 */
function regionVoiceNote(ctx, word) {
  const sp = ctx.lang.speech(word);
  if (!sp.alt || !ctx.lang.altVoiceHint) return null;
  const hint = h('p', { class: 'hint', ...IN_ENGLISH }, ctx.lang.altVoiceHint);
  const note = englishForNow(ctx.lang, true);
  const el = note ? h('div', null, hint, note) : hint;
  el.hidden = true;
  const update = () => { el.hidden = !speech.voicesReady() || speech.hasRegionVoice(sp.lang) || speech.canSpeak(sp.alt.lang) === false; };
  update();
  ctx.onCleanup(speech.onVoicesChanged(update));
  return el;
}

/**
 * An example sentence with the course's other words in it as links to their
 * pages (whole words only, never the entry's own word): text and <a> nodes.
 */
export function linkedSentence(ctx, sentence, word) {
  const { lang } = ctx;
  const items = autoGlossary(lang, [{ tr: sentence }]).filter((g) => g.wordId && g.wordId !== word.id);
  if (!items.length) return sentence;
  return markGlossary(lang, sentence, items).map((seg) => (seg.gloss == null ? seg.text
    : h('a', { class: 'ex-link', href: `#/word/${encodeURIComponent(items[seg.gloss].wordId)}`, title: items[seg.gloss].en }, seg.text)));
}

/** `links`: the course's other words in the sentence lead to their word pages (word page only, not inside a lesson). */
export function exampleBlock(ctx, word, { links = false } = {}) {
  if (!word.ex) return null;
  const ex = word.example || { tr: word.ex[0], en: word.ex[1] };
  // Kana · rōmaji (Japanese) or transliteration (Arabic) when the pack has one.
  const reading = ex.kana || ex.tl ? ctx.lang.reading(ex) : null;
  return h('div', { class: 'example' },
    playButton(ctx, ex, { label: uiText('Play example') }),
    h('div', { class: 'example-text' },
      h('p', { class: 'ex-tr', lang: ctx.lang.code }, links ? linkedSentence(ctx, ex.tr, word) : ex.tr),
      readingText(reading, 'reading small'),
      h('p', { class: 'ex-en', lang: ex.meaningLang || ctx.lang.from, dir: 'auto' }, ex.en)),
  );
}

/**
 * A feedback line from the language pack: plain English, or [native, gloss].
 * The native words are isolated and tagged so they get the right font and
 * direction (an Arabic “!” stays at the end of its word).
 */
export function praiseLine(lang, line) {
  if (!Array.isArray(line)) return tx(line);
  const [native, gloss] = line;
  return [h('bdi', { lang: lang.code }, native), ' ', tx(gloss)];
}

// The same bands as the speak exercise's ratings (exercises.js): GOOD from 85 %, HARD from 70 %.
function feedbackFor(score, lang) {
  if (score >= 0.95) return { cls: 'good', title: lang.scoreTitles.excellent };
  if (score >= 0.85) return { cls: 'good', title: lang.scoreTitles.close };
  if (score >= 0.7) return { cls: 'warn', title: tx('Almost - focus on the highlighted letters.') };
  return { cls: 'bad', title: tx('Not quite yet. Listen once more and try again.') };
}

/** Why a transcript scored as it did, when that isn't just letters: another word, a homophone, a negative. */
function heardNote(lang, scored) {
  const q = (text) => h('bdi', { lang: lang.code }, text);
  if (scored.match === 'other' && scored.other) {
    // This entry's own other-register form (the casual or Egyptian way to say it).
    if (scored.pair && scored.other.id === scored.word?.id) {
      return h('p', { class: 'hint heard-note' }, fill(tx('That’s {0}, the other way to say it. This card practises {1}.'), q(scored.other.pair.tr), q(scored.word.tr)));
    }
    const other = scored.pair ? { tr: scored.other.pair.tr, en: scored.other.pair.en || scored.other.en } : scored.other;
    return h('p', { class: 'hint heard-note' }, fill(tx('That’s a different word: {0} - “{1}”.'), q(other.tr), other.en));
  }
  // A word outside the course (Japanese: a kanji the target isn't written with).
  if (scored.match === 'other') return h('p', { class: 'hint heard-note' }, tx('That sounds like a different word. Listen once more and try again.'));
  if (scored.match === 'sound') {
    // The reading of the form heard: an entry's other-register form (قَوِي ʾawi) has its own.
    const heardAs = scored.other && scored.pair ? scored.other.pair : scored.other;
    const reading = lang.reading(heardAs || {}) || lang.reading(scored.word || {});
    return h('p', { class: 'hint heard-note' }, tx('Same sound, written another way ✓'), reading ? [' (', q(reading.split(' · ')[0]), ')'] : null);
  }
  if (scored.match === 'negation') {
    return h('p', { class: 'hint heard-note' }, lang.negative?.(scored.word?.tr || '')
      ? tx('Listen for the negative: this one says “not”.')
      : tx('That was the negative - this one says it without “not”.'));
  }
  return null;
}

/** The target as written, with the letters to work on marked (diff from lang.diffAsWritten). */
export function diffLine(diff, attrs = {}) {
  return h('p', { class: 'diff', ...attrs }, diff.map((d) => h('span', { class: d.ok ? 'ok' : 'miss' }, d.ch)));
}

/**
 * A child cleanup scope for content that is replaced inside a screen (one
 * card at a time): hand `scope.ctx` to its components and call
 * `scope.cleanup()` before showing the next card. It also runs when the
 * screen itself goes away.
 */
export function cleanupScope(ctx) {
  let fns = [];
  const cleanup = () => { const run = fns; fns = []; run.forEach((f) => f()); };
  ctx.onCleanup(cleanup);
  return { ctx: Object.create(ctx, { onCleanup: { value: (fn) => fns.push(fn) } }), cleanup };
}

/**
 * A round outside a lesson: ear training, the questions after a text or a grammar lesson, practising a text, the small
 * quizzes about numbers, letters and endings, hands-free listening. Each answer counts for the day when it is given, so a
 * round that is left loses none of them. (Up to 1.1.2 some added them all at the end: nine answers of ten were worth
 * nothing.) An answer in the middle can reach the daily goal; the window that says so waits for `over()`, or until the
 * screen is left, as it does in a lesson. (In the small quizzes it lay over the answer up to 1.1.2.) `begin()` holds the
 * windows back before the first answer, for a round that follows another by itself.
 */
export function countedRound(ctx) {
  const over = () => { ctx.inRound = false; ctx.flushRewards?.(); };
  ctx.onCleanup(over);
  const begin = () => { ctx.inRound = true; };
  return {
    begin,
    answered() { begin(); ctx.store.logActivity(ctx.lang.code, { practiced: 1 }); },
    over,
  };
}

/** Speak `target` after a short pause, unless the card or screen has gone by then (autoplay: no "no voice" toast). */
export function sayLater(ctx, target, ms = 300) {
  const t = setTimeout(() => ctx.say(target, { auto: true }), ms);
  ctx.onCleanup(() => clearTimeout(t));
}

/** A listening question needs a completed word before either a tap or a shortcut can answer it. */
export function quizAudio(ctx, target, buttons, prompt, leave, delay = 0) {
  const question = prompt.textContent;
  leave.classList.add('leave-question'); // on a line of its own under the sentence
  let attempt = 0, timer;
  let ready = false, answered = false, closed = false;

  function wait() {
    ready = false;
    for (const button of buttons) button.disabled = true;
    prompt.textContent = tx('Playing the word…');
  }
  function interrupt() {
    if (closed || ready || answered) return;
    clearTimeout(timer);
    attempt++;
    set(prompt, tx('Audio didn’t play. Replay the word or leave this question unscored.'), ' ', leave);
  }
  async function play(options) {
    if (closed) return;
    if (answered) {
      try { await ctx.say(target, options); } catch { /* replay cannot change a score */ }
      return;
    }
    clearTimeout(timer);
    const mine = ++attempt;
    wait();
    // Bound only these single words. A missing native completion must leave a way to retry.
    timer = setTimeout(() => {
      if (closed || mine !== attempt || ready) return;
      interrupt();
      ctx.speech.cancelSpeech();
    }, 12_000);
    let played = false;
    try { played = await ctx.say(target, options); } catch { /* offer the same retry */ }
    if (closed || mine !== attempt) return;
    if (played !== true) return interrupt();
    clearTimeout(timer);
    ready = true;
    prompt.textContent = question;
    for (const button of buttons) button.disabled = false;
  }
  ctx.onCleanup(speech.onComparisonInterrupt(reason => { if (reason === 'capture') interrupt(); }));
  ctx.onCleanup(() => { closed = true; clearTimeout(timer); });
  if (delay) {
    wait();
    timer = setTimeout(() => play({ auto: true }), delay);
  } else play({ auto: true });
  return {
    play,
    accept() {
      if (closed || answered || !ready) return false;
      answered = true;
      return true;
    },
  };
}

export function recognitionHint(ctx, ready, unavailable = speech.recognitionError('unsupported'), props = { class: 'hint' }) {
  const hint = h('p', props);
  ctx.onCleanup(speech.observeRecognition(available => { hint.textContent = available ? ready : unavailable; }));
  return hint;
}

/**
 * Speak-and-score widget. Uses the browser's speech recognition to transcribe
 * the attempt and compares it to the target; also lets learners record
 * themselves and compare with the native audio.
 */
export function speakPractice(ctx, word, { onResult, onOverride, maxMs } = {}) {
  const { lang } = ctx;
  let best = 0;
  let attempts = 0;
  let session = null;
  let disposed = false;

  // Scoring is done by the device's speech service, which usually needs a
  // connection: say so before the learner speaks, not after a failed attempt.
  const READY = tx('Tap the mic, then say it out loud.');
  const OFFLINE = tx('You’re offline - speaking scores usually need internet. You can still listen and record yourself.');
  const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
  const status = h('p', { class: 'speak-status', 'aria-live': 'polite' });
  const onNet = () => {
    if (session || disposed || !speech.recognitionSupported()) return;
    if (offline() && status.textContent === READY) status.textContent = OFFLINE;
    else if (!offline() && status.textContent === OFFLINE) status.textContent = READY;
  };
  const net = typeof window !== 'undefined' && typeof window.addEventListener === 'function' ? window : null;
  net?.addEventListener('online', onNet);
  net?.addEventListener('offline', onNet);
  const result = h('div', { class: 'speak-result', hidden: true });

  const mic = h('button', {
    type: 'button',
    class: 'mic-btn',
    'aria-label': tx('Speak now'),
    onclick: toggle,
  }, icon('mic', 30));
  function showSupport(available) {
    if (session || disposed) return; // Always leave Stop available while listening.
    mic.disabled = !available;
    status.textContent = !available ? speech.recognitionError('unsupported') : offline() ? OFFLINE : READY;
  }
  ctx.onCleanup(speech.observeRecognition(showSupport));

  async function toggle() {
    if (disposed) return;
    if (session) { session.stop(); return; }
    mic.classList.add('live');
    mic.setAttribute('aria-label', tx('Stop listening'));
    status.textContent = speech.manualStop() ? tx('Listening… tap the mic again when you’re done') : tx('Listening… speak now');
    session = speech.listenFor(lang, word, { maxMs });
    const res = await session.result;
    session = null;
    // The card or screen went away while listening: don't score or reward the old word.
    if (disposed) return;
    mic.classList.remove('live');
    mic.setAttribute('aria-label', tx('Speak now'));
    if (!speech.recognitionSupported()) showSupport(false);
    if (!res.ok) {
      if (!mic.disabled) status.textContent = speech.recognitionError(res.error) || tx('Something went wrong ({0}).', res.error);
      return;
    }
    // Against every valid written form (kanji and kana, other spellings), and
    // word-aware: another word of the course or the opposite meaning never counts.
    const scored = { ...scoreWord(lang, word, res.alternatives), word };
    attempts++;
    best = Math.max(best, scored.score);
    if (!mic.disabled) status.textContent = attempts > 1 ? tx('Attempt {0} · best {1}%', attempts, Math.round(best * 100)) : '';
    renderResult(scored);
    ctx.game?.spoke({ lang: lang.code, wordId: word.id, score: scored.score, inSession: !!ctx.inSession });
    onResult?.({ score: scored.score, best, attempts });
  }

  function renderResult(scored) {
    const fb = feedbackFor(scored.score, lang);
    const pct = Math.round(scored.score * 100);
    // Show the target as written (katakana stays katakana, Arabic keeps its
    // spaces and spelling); tips are looked up by the normalised letters. The
    // same sound written another way (花 for 鼻) has nothing to fix.
    const diff = scored.match === 'sound'
      ? lang.diffAsWritten(word.tr, lang.normalize(word.tr))
      : lang.diffAsWritten(scored.written, scored.heard);
    const missed = new Set(diff.filter((d) => !d.ok).flatMap((d) => [...d.key]));
    const tips = [...missed].map((ch) => lang.letterHint(ch)).filter((l) => l?.special);
    result.hidden = false;
    result.className = `speak-result ${fb.cls}`;
    set(result, 
      h('div', { class: 'score-row' },
        h('div', { class: 'score-ring', style: { '--pct': pct } }, h('span', null, percent(pct))),
        h('div', null,
          h('p', { class: 'score-title' }, praiseLine(lang, fb.title)),
          h('p', { class: 'heard' }, fill(tx('Heard: “{0}”'), h('bdi', { lang: lang.code }, scored.raw || '…'))),
        ),
      ),
      heardNote(lang, scored),
      diffLine(diff, { lang: lang.code, 'aria-label': tx('Target with letters to work on highlighted') }),
      tips.length
        ? h('ul', { class: 'letter-notes' }, tips.map((l) =>
          h('li', IN_ENGLISH, h('b', { lang: lang.code }, l.lower), h('span', { class: 'ipa' }, `/${l.ipa}/`), ' ', l.hint)))
        : null,
      onOverride && scored.score < 0.85
        ? h('button', { type: 'button', class: 'link-btn', onclick: () => onOverride() }, tx('I said it right - the recogniser misheard'))
        : null,
    );
  }

  ctx.onCleanup(() => {
    disposed = true;
    session?.stop();
    net?.removeEventListener('online', onNet);
    net?.removeEventListener('offline', onNet);
  });

  return h('div', { class: 'speak' },
    h('div', { class: 'speak-main' },
      mic,
      h('div', { class: 'speak-side' }, status, recorder(ctx, word)),
    ),
    result,
  );
}

/** Record yourself, then play your attempt back next to the native audio (`target`: what ctx.say takes). */
export function recorder(ctx, target) {
  if (!speech.recordingSupported()) return null;
  const wrap = h('div', { class: 'recorder' });
  const lifetime = new AbortController();
  let busy = false;
  let url = null;
  let audio = null;
  let disposed = false;
  let comparison = 0;
  ctx.onCleanup(speech.onComparisonInterrupt(reason => {
    if (reason !== 'voice') comparison++;
    audio?.stop();
    audio = null;
  }));
  // When the card or screen goes away: stop recording and playback, free the
  // recording, and make any pending start() bail out instead of playing.
  ctx.onCleanup(() => {
    disposed = true;
    lifetime.abort();
    audio?.stop();
    if (url) URL.revokeObjectURL(url);
    url = null;
  });

  function playMine() {
    audio?.stop();
    audio = playClip(url);
  }

  function idle() {
    set(wrap, 
      h('button', { type: 'button', class: 'btn small', onclick: start }, icon('record', 14), tx('Record myself')),
      url ? h('button', { type: 'button', class: 'btn small', onclick: () => { audio?.stop(); ctx.say(target); } }, icon('volume', 14), tx('Native')) : null,
      url ? h('button', { type: 'button', class: 'btn small', onclick: event => {
        if (!event.currentTarget.isConnected || disposed || busy || !speech.canPlayRecording()) return;
        speech.cancelSpeech();
        playMine();
      } }, icon('play', 14), tx('Mine ## my own recording, beside the voice’s')) : null,
    );
  }

  async function start(buttonEvent) {
    if (disposed || busy) return;
    busy = true;
    audio?.stop();
    const button = buttonEvent.currentTarget;
    button.disabled = true;
    let r;
    try {
      r = await speech.startRecording({ maxMs: 4000, signal: lifetime.signal });
    } catch {
      if (!disposed) ctx.toast(tx('Microphone unavailable - check microphone access in Settings.'));
    }
    if (!r) { busy = false; button.disabled = false; return; }
    set(wrap, h('button', { type: 'button', class: 'btn small recording', onclick: () => r.stop() }, icon('stop', 14), tx('Stop')));
    const newUrl = await r.stopped;
    busy = false;
    if (disposed) { if (newUrl) URL.revokeObjectURL(newUrl); return; }
    if (!newUrl) { idle(); return; }
    if (url) URL.revokeObjectURL(url);
    url = newUrl;
    idle();
    // Play native then the learner's attempt for an immediate comparison.
    const current = ++comparison;
    const played = await ctx.say(target);
    if (played === true && current === comparison && !disposed && !busy && url === newUrl) playMine();
  }

  idle();
  return wrap;
}

/**
 * Above a part of the course that is not translated yet (a grammar lesson, a text, the notes on sounds
 * and letters, a usage note): says so in the learner's language. Nothing for an English reader.
 */
export function englishForNow(lang, small = false) {
  return lang.from && lang.from !== 'en'
    ? h('p', { class: `hint english-for-now${small ? ' small' : ''}`, lang: lang.from, dir: lang.from === 'ar' ? 'rtl' : 'ltr' }, tx('This part is in English for now.'))
    : null;
}

/** Over a list of texts, whose titles are in English. In the English course they are what the learner came for. */
export const titlesInEnglish = (lang, small = false) => (lang.code === 'en' ? null : englishForNow(lang, small));

/** What a screen reader says for a topic on the path: its name, how much of it is learned, and whether it is next. */
const pathLabel = (name, done, learned, total, here) => {
  const said = done ? tx('{0}: all learned', name) : tx('{0}: {1} of {2} learned', name, learned, total);
  return here ? tx('{0}, continue here', said) : said;
};

export function voiceInstallHelp(lang) {
  const steps = lang.voiceHelp[platform()] || lang.voiceHelp.other;
  const note = steps ? englishForNow(lang, true) : null;
  return [
    note ? [h('div', IN_ENGLISH, steps), note] : steps,
    speech.canInstallVoices()
      ? h('div', null, h('button', { type: 'button', class: 'btn small', onclick: () => speech.installVoices() }, tx('Install voice data')))
      : null,
  ];
}

/**
 * Banner explaining how to install a voice when none exists for the language
 * (`lang`: the locale to check, default the pack's). The app then plays no
 * audio rather than read the words with another language's voice; syllables,
 * IPA and the respelling still help.
 */
export function voiceBanner(ctx, { lang = ctx.lang.speechLang, style } = {}) {
  const el = h('div', { class: 'banner', hidden: true, role: 'note', style });
  const update = () => {
    if (!speech.ttsSupported()) {
      el.hidden = false;
      set(el, h('b', null, tx('Audio unavailable.')), ' ', tx('This browser can’t play speech, so pronunciation audio won’t work.'));
      return;
    }
    const has = speech.canSpeak(lang) !== false;
    el.hidden = has;
    if (speech.needsConnection(lang)) {
      set(el, h('b', null, tx('Online voice unavailable.')), ' ', tx('Reconnect or install an offline voice to hear the pronunciation.'));
    } else if (!has) {
      set(el,
        h('b', null, tx('No {0} voice found.', courseName(ctx.lang))), ' ',
        tx('Audio stays off until you install one - the syllables and “Say it like” still show the pronunciation.'), ' ',
        voiceInstallHelp(ctx.lang),
      );
    }
  };
  update();
  ctx.onCleanup(speech.onVoicesChanged(update));
  return el;
}

export function categoryCard(ctx, cat, { href } = {}) {
  const words = ctx.lang.wordsIn(cat.id);
  const learned = words.filter((w) => ctx.store.getCard(ctx.lang.code, w.id)).length;
  const pct = Math.round((learned / words.length) * 100);
  return h('a', { class: 'cat-card', href: href ?? `#/learn/${cat.id}` },
    h('span', { class: 'cat-emoji', 'aria-hidden': 'true' }, cat.emoji),
    h('span', { class: 'cat-text' },
      h('span', { class: 'cat-name' }, cat.name),
      h('span', { class: 'cat-native', lang: ctx.lang.code }, cat.native),
    ),
    h('span', { class: 'cat-progress' },
      h('span', { class: 'cat-count' }, `${learned}/${words.length}`),
      h('span', { class: 'mini-meter' }, h('span', { style: { width: `${pct}%` } })),
    ),
  );
}

// ---------- Register: polite / proper vs everyday ----------

export const REG_LABEL = { formal: 'Formal', polite: 'Polite', neutral: 'Neutral', casual: 'Casual', slang: 'Slang' };
const CASUAL = new Set(['casual', 'slang']);

/** A small badge for an entry's register (nothing for neutral words). */
export function regBadge(word) {
  if (!word.reg || word.reg === 'neutral') return word.dialect ? h('span', { class: 'badge reg-casual' }, `🇪🇬 ${tr(word.dialect)}`) : null;
  return h('span', { class: `badge reg-${word.reg}` }, tr(REG_LABEL[word.reg] || word.reg), word.dialect ? ` · ${tr(word.dialect)}` : '');
}

/**
 * Side-by-side comparison of an entry and its other-register counterpart:
 * what people actually say day to day vs the proper / polite language.
 */
export function registerBlock(ctx, word, { compact = false } = {}) {
  if (!word.pair) return null;
  const { lang } = ctx;
  const me = { ...word, reg: word.reg || 'neutral' };
  const other = { ...word.pair, en: word.pair.en || word.en };
  const everyday = CASUAL.has(me.reg) || (!CASUAL.has(other.reg) && me.reg !== 'formal' && other.reg === 'formal') ? me : other;
  const proper = everyday === me ? other : me;
  const side = (w, title, cls) => h('div', { class: `reg-side ${cls}` },
    h('p', { class: 'kicker' }, title, w.dialect ? ` · ${tr(w.dialect)}` : ''),
    h('p', { class: 'reg-text' },
      playButton(ctx, w),
      h('span', null,
        h('b', { lang: lang.code }, w.tr),
        readingText(lang.reading(w), 'reading small', 'small'))),
    !compact && w.en && w.en !== word.en ? h('p', { class: 'muted small' }, w.en) : null);
  return h('div', { class: `register${compact ? ' compact' : ''}`, role: 'group', 'aria-label': tx('Everyday speech compared with the proper form') },
    side(everyday, tx('🗣️ What people say'), 'everyday'),
    side(proper, lang.code === 'ar' ? tx('📖 Standard Arabic') : tx('🎩 Proper / polite'), 'proper'));
}

// ---------- Topic sections ----------

export const GROUPS = [
  { id: 'words', title: 'Words', hint: 'Everyday vocabulary, most common first' },
  { id: 'phrases', title: 'Phrases', hint: 'Ready-to-use sentences for real situations' },
  { id: 'talk', title: 'Talk like a local', hint: 'How people really speak - casual forms and slang, next to the proper version' },
];

/** Category cards grouped into Words / Phrases / Talk like a local. */
export function categorySections(ctx, { headingTag = 'h2' } = {}) {
  return GROUPS.map((g) => {
    const cats = ctx.lang.categories.filter((c) => (c.group || 'words') === g.id);
    if (!cats.length) return null;
    return h('section', { class: 'cat-section' },
      h(headingTag, { class: 'section-title' }, g.title),
      h('p', { class: 'hint' }, g.hint),
      h('div', { class: 'cat-grid' }, cats.map((c) => categoryCard(ctx, c))));
  });
}


// ---------- Navigation: icons, device preferences, back links ----------

// Icons the shared set (ui.js) doesn't have: tab bar, Show mode.
const GLYPHS = {
  chat: '<path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 20.5l1.6-5A8.5 8.5 0 1 1 21 11.5z"/><path d="M8.5 10.5h7"/><path d="M8.5 13.5h4.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  expand: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/>',
  swap: '<path d="m7 4-4 4 4 4"/><path d="M3 8h14"/><path d="m17 12 4 4-4 4"/><path d="M21 16H7"/>',
  prev: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
};

/** An icon from GLYPHS (or, by name, from the shared set in ui.js). */
export function glyph(name, size = 20, flips = false) { // flips: turned round on a screen that runs from right to left
  if (!GLYPHS[name]) return icon(name, size);
  const span = h('span', { class: flips ? 'icon flips' : 'icon', 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name]}</svg>`;
  return span;
}

// Small per-device choices (the Learn section, the phrasebook switches, recent
// searches): localStorage, never synced. Storage can be blocked or full, so
// every read and write may fail quietly; the app works with the defaults.
const PREFS_KEY = 'lisan:nav';
const isPlainObj = (x) => x != null && typeof x === 'object' && !Array.isArray(x);
function readPrefs() {
  try {
    const all = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return isPlainObj(all) ? all : {};
  } catch { return {}; }
}
export function devicePref(key, fallback) {
  const all = readPrefs();
  return Object.hasOwn(all, key) ? all[key] : fallback;
}
export function setDevicePref(key, value) {
  const all = readPrefs();
  all[key] = value;
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(all)); } catch { /* not kept: fine */ }
}

/**
 * The back link of a screen: "← <previous screen>" when the learner came here
 * from another screen of the app (it goes back there, like the system back
 * button), otherwise a link to `href` labelled `label`.
 */
export function backLink(ctx, href, label) {
  const prev = ctx.previous?.();
  if (prev) {
    return h('a', {
      href: prev.href, class: 'back-link',
      onclick: (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
        e.preventDefault();
        history.back();
      },
    }, icon('back', 16), h('span', { lang: /[A-Za-z]/.test(prev.title) ? null : scriptLang(prev.title), dir: 'auto' }, uiText(prev.title)));
  }
  return h('a', { href, class: 'back-link' }, icon('back', 16), uiText(label));
}

/**
 * A bottom sheet (dialog) over the screen: `build(close)` returns its content.
 * Escape, the ✕, the backdrop and Android back (which sends Escape to an open
 * dialog) close it; Tab stays inside; focus returns to `opener`. Returns close().
 */
export function bottomSheet(ctx, { label, build, opener = document.activeElement, className = '' }) {
  let onKey = null;
  const close = () => {
    if (!wrap.isConnected) return;
    document.removeEventListener('keydown', onKey, true);
    wrap.remove();
    if (opener?.isConnected) focusAgain(opener);
  };
  const sheet = h('div', { class: `sheet ${className}`, ...speakerAttrs(), role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
    h('button', { type: 'button', class: 'icon-btn sheet-close', 'aria-label': tx('Close'), onclick: close }, icon('x')),
    build(close));
  const wrap = h('div', { class: 'sheet-wrap' }, h('div', { class: 'sheet-backdrop', onclick: close }), sheet);
  onKey = (e) => {
    if (!dialogKey(e, sheet)) return;
    e.stopPropagation(); // the screen's own shortcuts stay off while it is open
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      const items = [...sheet.querySelectorAll('button, a[href], select, input')].filter((x) => !x.disabled);
      const at = items.indexOf(document.activeElement);
      e.preventDefault();
      items[at < 0 ? 0 : (at + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    }
  };
  document.body.append(wrap);
  document.addEventListener('keydown', onKey, true);
  ctx.onCleanup(close);
  const first = sheet.querySelector('.sheet-focus') || sheet.querySelector('button:not(.sheet-close), a[href]') || sheet.querySelector('button');
  first?.focus({ preventScroll: true });
  return close;
}

/** The card of a question stands still this long before its "yes" can be pressed. */
export const ASK_STILL_MS = 500;

/**
 * A question before something that cannot be taken back, in the app's own words and look. The question box
 * of the two apps (window.confirm) always has the English buttons OK and Cancel, whatever language the app and
 * the phone are in. Resolves to true only for the button `yes`. Escape, Android's Back, a touch beside the
 * card and leaving the screen mean no.
 *
 * `yes` can stand exactly where the button was that opened the question, so the second tap of a double tap would
 * press it. It is off until the card has come to rest and nobody has touched the screen for half a second. The same
 * goes for the touch beside the card, or a double tap would close the question before it is read. Cancel works at once.
 */
export function askFirst(ctx, question, yes, { danger = false } = {}) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    let still;
    const waitForCalm = () => {
      clearTimeout(still);
      still = setTimeout(() => { go.disabled = false; }, ASK_STILL_MS);
    };
    const answer = (said) => {
      if (!box.isConnected) return;
      clearTimeout(still);
      document.removeEventListener('keydown', onKey, true);
      box.remove();
      if (opener?.isConnected) focusAgain(opener);
      resolve(said);
    };
    const stay = h('button', { type: 'button', class: 'btn wide', id: 'ask-no', onclick: () => answer(false) }, tx('Cancel'));
    const go = h('button', { type: 'button', class: `btn ${danger ? 'danger' : 'primary'} wide`, id: 'ask-yes', disabled: true, onclick: () => { if (!go.disabled) answer(true); } }, yes);
    const card = h('div', { class: 'session-confirm-card' },
      h('p', { id: 'ask-question', class: 'session-confirm-q' }, question),
      h('div', { class: 'actions split' }, stay, go));
    const box = h('div', {
      class: 'session-confirm ask-first', ...speakerAttrs(), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ask-question',
      onclick: (e) => { if (e.target === box && !go.disabled) answer(false); },
      onpointerdown: () => { if (go.disabled) waitForCalm(); },
    }, card);
    const onKey = (e) => {
      if (!dialogKey(e, box)) return;
      e.stopPropagation(); // the screen's own shortcuts stay off while the question is open
      if (e.key === 'Escape') { e.preventDefault(); answer(false); }
      else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === stay ? go : stay).focus(); }
    };
    document.body.append(box);
    document.addEventListener('keydown', onKey, true);
    ctx.onCleanup?.(() => answer(false));
    stay.focus({ preventScroll: true });
    // The card slides up, except for someone who wants less motion.
    Promise.allSettled((card.getAnimations?.() ?? []).map((a) => a.finished)).then(() => { if (box.isConnected) waitForCalm(); });
  });
}

// ---------- Topic tiles ----------

/**
 * A compact tile for a topic: emoji, name, native name and progress (a check
 * once every entry is learned). Opens the topic page. `counts`: { learned, total }.
 */
export function topicTile(ctx, cat, counts, { current = false, href } = {}) {
  const { learned = 0, total = 0 } = counts || {};
  const done = total > 0 && learned >= total;
  const pct = total ? Math.round((learned / total) * 100) : 0;
  return h('a', {
    class: `topic-tile${done ? ' done' : ''}${current ? ' current' : ''}`,
    href: href ?? `#/topic/${encodeURIComponent(cat.id)}`,
    'aria-label': pathLabel(cat.name, done, learned, total, current),
  },
    h('span', { class: 'tt-emoji', 'aria-hidden': 'true' }, cat.emoji),
    h('span', { class: 'tt-text', 'aria-hidden': 'true' },
      h('span', { class: 'tt-name' }, cat.name),
      h('span', { class: 'tt-native', lang: ctx.lang.code }, cat.native)),
    h('span', { class: 'tt-meta', 'aria-hidden': 'true' },
      done
        ? h('span', { class: 'tt-done' }, icon('check', 14), uiText('Done'))
        : h('span', { class: 'tt-count' }, current ? tx('Continue ## go on with this topic') + ' · ' : '', `${learned}/${total}`),
      h('span', { class: 'mini-meter' }, h('span', { style: { width: `${pct}%` } }))));
}

// ---------- Topic path ----------

/** How far each step of the path swings from the middle, in px (a gentle wave). */
const PATH_SWING = [0, 56, 84, 56, 0, -56, -84, -56];

/**
 * Topics as a winding path of round nodes (Learn): a ring around each node
 * fills as its words are learned, a finished topic turns gold with a crown,
 * and the topic to continue pulses with a "Start" bubble. A dotted trail
 * joins the nodes; it is drawn from where the nodes really are (labels grow
 * with the text size), and again when the layout changes.
 */
export function topicPath(ctx, cats, counts, { current = null } = {}) {
  const steps = cats.map((c, i) => {
    const { learned = 0, total = 0 } = counts.get(c.id) || {};
    const done = total > 0 && learned >= total;
    const pct = total ? Math.round((learned / total) * 100) : 0;
    const here = current === c.id;
    return h('li', { class: `path-step${done ? ' done' : ''}${here ? ' current' : ''}`, style: { '--x': `${PATH_SWING[i % PATH_SWING.length]}px` } },
      here ? h('span', { class: 'path-bubble', 'aria-hidden': 'true' }, learned ? tx('Continue ## go on with this topic') : uiText('Start')) : null,
      h('a', {
        class: 'path-node', href: `#/topic/${encodeURIComponent(c.id)}`, style: { '--pct': pct },
        'aria-label': pathLabel(c.name, done, learned, total, here),
      },
      h('span', { class: 'path-face', 'aria-hidden': 'true' }, c.emoji),
      done ? h('span', { class: 'path-crown', 'aria-hidden': 'true' }, '👑') : null),
      h('span', { class: 'path-label', 'aria-hidden': 'true' },
        h('b', null, c.name),
        h('small', null, done ? tx('Done') : `${learned}/${total}`)));
  });
  const line = svgEl('polyline', { fill: 'none' });
  const trail = svgEl('svg', { class: 'path-trail', 'aria-hidden': 'true' }, line);
  const list = h('ol', { class: 'path-list' }, steps);
  const box = h('div', { class: 'topic-path' }, trail, list);
  const draw = () => {
    if (!box.isConnected) return;
    const at = box.getBoundingClientRect();
    trail.setAttribute('width', String(Math.round(at.width)));
    trail.setAttribute('height', String(Math.round(at.height)));
    line.setAttribute('points', [...list.querySelectorAll('.path-node')].map((n) => {
      const r = n.getBoundingClientRect();
      return `${Math.round(r.left + r.width / 2 - at.left)},${Math.round(r.top + r.height / 2 - at.top)}`;
    }).join(' '));
  };
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => requestAnimationFrame(draw));
    ro.observe(box);
    ctx.onCleanup?.(() => ro.disconnect());
  }
  // After the entrance animation, the nodes are where they stay.
  setTimeout(draw, 0);
  setTimeout(draw, 700);
  return box;
}

function svgEl(tag, attrs, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  for (const c of children) el.append(c);
  return el;
}

// ---------- Saved entries and phrase rows ----------

/**
 * An entry's two registers when it has an other-register form: { everyday,
 * proper, other } (`other` is the pair, `everyday` / `proper` are it or the
 * entry). In Arabic the Egyptian side is the everyday one.
 */
export function pairSides(lang, word) {
  if (!word?.pair) return null;
  const me = { ...word, reg: word.reg || 'neutral' };
  const other = { ...word.pair, en: word.pair.en || word.en };
  let everyday;
  if (!!me.dialect !== !!other.dialect) everyday = me.dialect ? me : other;
  else everyday = CASUAL.has(me.reg) || (!CASUAL.has(other.reg) && me.reg !== 'formal' && other.reg === 'formal') ? me : other;
  return { everyday, proper: everyday === me ? other : me, other };
}

/** The label of one side of a pair: 🗣️ Everyday / 🎩 Polite (Arabic: 🗣️ Egyptian / 📖 Standard Arabic). */
export function sideLabel(lang, side, everyday) {
  if (lang.code === 'ar' && (side.dialect || everyday === false)) return side.dialect ? `🗣️ ${tr(side.dialect)}` : `📖 ${tr('Standard Arabic')}`;
  if (everyday) return side.reg === 'slang' ? `🗣️ ${tr('Slang')}` : `🗣️ ${tr('Everyday')}`;
  return side.reg === 'formal' ? `🎩 ${tr('Formal')}` : side.reg === 'polite' ? `🎩 ${tr('Polite')}` : `🎩 ${tr('Proper')}`;
}

/** The name of the switch that shows each entry's other-register form. */
export const pairToggleLabel = (lang) => (lang.code === 'ar' ? tr('MSA ⇄ Egyptian') : tr('Polite ⇄ everyday'));

/** ★ Save an entry to the phrasebook (per language, synced); `aria-pressed` tells whether it is saved. */
export function favButton(ctx, word, { toast = true } = {}) {
  const { lang, store } = ctx;
  const btn = h('button', {
    type: 'button', class: 'icon-btn fav-btn', 'aria-label': tr('Save {0}', word.tr),
    onclick: (e) => {
      e.stopPropagation();
      const on = store.setFav(lang.code, word.id, !store.isFav(lang.code, word.id));
      paint(on);
      if (toast) ctx.toast?.(on ? tr('Saved to your phrasebook ★') : tr('Removed from saved'));
      window.dispatchEvent(new CustomEvent('lisan:fav', { detail: { lang: lang.code, id: word.id, on } }));
    },
  }, icon('star'));
  function paint(on) {
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? tr('Saved - tap to remove') : tr('Save to your phrasebook');
    btn.classList.toggle('on', on);
  }
  paint(store.isFav(lang.code, word.id));
  return btn;
}

/**
 * A reading (kana · rōmaji, a transliteration) for a list: a long one with
 * several parts shows each part on its own line instead of wrapping at the dot.
 */
function readingNode(lang, entry, cls = 'pr-reading') {
  const r = lang.reading(entry);
  if (!r) return null;
  const parts = String(r).split(' · ');
  if (parts.length < 2) return h('span', { class: cls, lang: scriptLang(r) }, r);
  if ([...r].length <= 26) return h('span', { class: cls }, parts.map((t, i) => [i ? ' · ' : null, h('span', { lang: scriptLang(t) }, t)]));
  return h('span', { class: `${cls} parts` }, parts.map((t) => h('span', { lang: scriptLang(t) }, t)));
}

/** The other-register form of an entry, as a line under its row. */
function pairLine(ctx, word, sides) {
  const { lang } = ctx;
  const { other } = sides;
  const everyday = sides.everyday === other;
  return h('div', { class: `pr-pair ${everyday ? 'everyday' : 'proper'}` },
    playButton(ctx, other, { label: tr('Listen') }),
    h('span', { class: 'pr-pair-text' },
      h('span', { class: 'pr-pair-label' }, sideLabel(lang, other, everyday)),
      h('b', { lang: lang.code }, other.tr),
      readingNode(lang, other),
      other.en && other.en !== word.en ? h('span', { class: 'pr-en', lang: lang.from, dir: 'auto' }, other.en) : null));
}

/**
 * One entry as a row of a phrasebook or topic list: play, the entry with its
 * reading, meaning and register (linking to its word page), ★ save, and
 * optionally a Show button (`onShow(word)`), a status badge (`status`) and
 * the other-register form underneath (`pairs`).
 */
export function phraseRow(ctx, word, { pairs = false, onShow = null, status = null } = {}) {
  const { lang } = ctx;
  const sides = pairs ? pairSides(lang, word) : null;
  const badges = [regBadge(word), status && status !== 'new' ? h('span', { class: `badge ${status}` }, tr(STATUS_NAMES[status] || status)) : null].filter(Boolean);
  return h('li', { class: `phrase-row${sides ? ' with-pair' : ''}` },
    playButton(ctx, word, { label: tr('Listen') }),
    h('a', { class: 'pr-main', href: `#/word/${encodeURIComponent(word.id)}` },
      h('b', { class: 'pr-tr', lang: lang.code }, word.tr),
      readingNode(lang, word),
      h('span', { class: 'pr-en', lang: lang.from, dir: 'auto' }, word.en, badges.length ? ' ' : null, badges)),
    h('span', { class: 'pr-tools' },
      favButton(ctx, word),
      onShow ? h('button', { type: 'button', class: 'icon-btn show-btn', 'aria-label': tr('Show big: {0}', word.tr), title: tr('Show in big letters'), onclick: () => onShow(word) }, glyph('expand', 18)) : null),
    sides ? pairLine(ctx, word, sides) : null);
}
const STATUS_NAMES = { learning: 'Learning', familiar: 'Familiar', mastered: 'Mastered', known: 'Known' };

/**
 * Show mode: one entry at a time in very large type over the whole screen,
 * to show the phone to someone (a waiter, a taxi driver). Arrow keys, swipes
 * and the arrow buttons step through `words`; ⇄ shows the other-register
 * form; Escape, the close button or Android back closes it.
 *
 * A turned phone is low. The letters shrink there until the whole phrase is in view, to two fifths at the most: what is
 * still too tall scrolls.
 */
export function showMode(ctx, words, start = 0) {
  const { lang } = ctx;
  if (!words.length) return;
  const opener = document.activeElement;
  let i = Math.max(0, Math.min(start, words.length - 1));
  let flipped = false;
  const box = h('div', { class: 'show-mode', ...speakerAttrs(lang.from), role: 'dialog', 'aria-modal': 'true', 'aria-label': tr('Show this phrase'), tabindex: '-1' });

  const fit = () => {
    const body = box.querySelector('.show-body');
    for (let size = 1; ; size -= 0.05) {
      body.style.setProperty('--fit', size.toFixed(2));
      if (size < 0.42 || body.scrollHeight <= body.clientHeight + 1) return;
    }
  };

  function close() {
    if (!box.isConnected) return;
    box.remove();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', fit);
    document.body.classList.remove('showing');
    ctx.speech?.cancelSpeech?.();
    if (opener?.isConnected) focusAgain(opener);
  }
  const ahead = speakerAttrs(lang.from).dir === 'rtl' ? -1 : 1; // the next one lies to the left for who reads Arabic
  const step = (d) => {
    if (words.length < 2) return;
    i = (i + d + words.length) % words.length;
    flipped = false;
    paint();
  };

  function paint() {
    // The control in use is rebuilt with the rest: keep keyboard focus on it.
    const had = box.contains(document.activeElement) && document.activeElement !== box ? document.activeElement : null;
    const focusKey = had && { cls: [...had.classList].find((c) => c.startsWith('show-')), label: had.getAttribute('aria-label') };
    const w = words[i];
    const sides = pairSides(lang, w);
    const shown = flipped && sides ? sides.other : w;
    // Which register is on screen: the entry's own, or (flipped) its pair's.
    const mainEveryday = !!sides && sides.everyday !== sides.other;
    const shownEveryday = flipped ? !mainEveryday : mainEveryday;
    const len = [...shown.tr].length;
    // As big as the text allows: a word fills the screen, a sentence wraps.
    const size = len <= 8 ? 'xl' : len <= 16 ? 'l' : len <= 30 ? 'm' : len <= 60 ? 's' : 'xs';
    const otherLabel = sides ? sideLabel(lang, flipped ? w : sides.other, !shownEveryday).replace(/^\S+\s/, '') : '';
    set(box,
      h('div', { class: 'show-top' },
        h('span', { class: 'show-count' }, words.length > 1 ? countOf(i + 1, words.length) : ''),
        h('button', { type: 'button', class: 'icon-btn show-close', 'aria-label': tr('Close'), onclick: close }, icon('x', 26))),
      h('div', { class: 'show-body', 'aria-live': 'polite' },
        sides ? h('p', { class: 'show-label' }, sideLabel(lang, shown, shownEveryday)) : null,
        h('p', { class: `show-tr size-${size}`, lang: lang.code }, shown.tr),
        readingNode(lang, shown, 'show-reading'),
        h('p', { class: 'show-en', lang: lang.from, dir: 'auto' }, shown.en || w.en),
        sides ? h('button', {
          type: 'button', class: 'btn small show-flip', 'aria-label': tr('Show the {0} form', otherLabel),
          title: tr('Show the other way to say it'), onclick: () => { flipped = !flipped; paint(); },
        }, glyph('swap', 16), otherLabel) : null),
      h('div', { class: 'show-actions' },
        words.length > 1 ? h('button', { type: 'button', class: 'icon-btn show-step', 'aria-label': tr('Previous'), onclick: () => step(-1) }, glyph('prev', 28, true)) : null,
        h('button', { type: 'button', class: 'btn primary show-play', onclick: () => ctx.say(shown) }, icon('volume'), tr('Play')),
        h('button', { type: 'button', class: 'btn show-slow', 'aria-label': tr('Play slowly'), title: tr('Play slowly'), onclick: () => ctx.say(shown, { slow: true }) }, icon('slow')),
        words.length > 1 ? h('button', { type: 'button', class: 'icon-btn show-step', 'aria-label': tr('Next'), onclick: () => step(1) }, glyph('next', 28, true)) : null));
    if (focusKey) {
      const again = [...box.querySelectorAll(focusKey.cls ? `.${focusKey.cls}` : 'button')]
        .find((el) => (el.getAttribute('aria-label') || null) === (focusKey.label || null)) || box;
      again.focus({ preventScroll: true });
    }
    if (box.isConnected) fit();
  }

  // Keys go to the dialog wherever focus is (the page underneath gets none):
  // Escape closes (also Android back, which sends Escape to the open dialog),
  // arrows step, Tab stays inside.
  function onKey(e) {
    if (!dialogKey(e, box)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      if (e.target.matches?.('input, select, textarea')) return;
      e.preventDefault();
      e.stopPropagation();
      step(e.key === 'ArrowRight' ? ahead : -ahead);
      return;
    }
    if (e.key === 'Tab') {
      const items = [...box.querySelectorAll('button:not(:disabled)')];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = box.contains(document.activeElement) && document.activeElement !== box;
      if (e.shiftKey && (!inside || document.activeElement === first)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
      return;
    }
    // Other shortcuts of the screen underneath stay off while Show is open.
    if (!box.contains(e.target)) e.stopPropagation();
  }
  let x0 = null;
  box.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  box.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 60) step(dx < 0 ? ahead : -ahead);
  });

  paint();
  document.body.append(box);
  fit();
  window.addEventListener('resize', fit); // the phone is turned with a phrase on it
  document.addEventListener('keydown', onKey, true);
  document.body.classList.add('showing');
  box.querySelector('.show-play')?.focus({ preventScroll: true });
  ctx.onCleanup(close);
}

/**
 * After a round: the words that were missed, each a link to its page - to
 * hear it again, or to add a note of one's own that helps it stick.
 * null when nothing was missed.
 */
export function missedChips(ctx, words, max = 12) {
  const list = [...new Set(words)].filter(Boolean);
  if (!list.length) return null;
  // Remembered on this device, so that a round of just these can be started (Practice, scope "missed").
  setDevicePref(`lastMissed:${ctx.lang.code}`, list.slice(0, 40).map((w) => w.id));
  return h('div', { class: 'missed-words' },
    h('p', { class: 'muted' }, list.length > max ? tx('Worth another look ({0} of {1}):', max, list.length) : tx('Worth another look:')),
    h('ul', { class: 'word-chips' }, list.slice(0, max).map((w) =>
      h('li', null, h('a', { href: `#/word/${encodeURIComponent(w.id)}` }, h('b', { lang: ctx.lang.code }, w.tr), ' ', h('span', null, w.en))))),
    list.length >= 4
      ? h('div', { class: 'button-row missed-actions' },
        h('a', { class: 'btn small missed-again', href: '#/practice/mixed/missed' }, icon('repeat', 16), tx('Practise these {0} again', Math.min(list.length, 40))),
        h('a', { class: 'btn small', href: '#/practice/handsfree/missed' }, icon('volume', 16), tx('Hear them hands-free')))
      : null,
    h('p', { class: 'hint' }, tx('Open one to hear it again - or to add a note of your own that helps it stick.')));
}
