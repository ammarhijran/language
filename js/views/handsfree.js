import { tx, T, txn } from '../moreLabels.js';
import { sourceVoices } from '../languages/index.js';
// Practice → Hands-free: listen and repeat a round of words without tapping.
import { countOf } from '../labels.js';
import { h, icon, set, shuffle } from '../ui.js';
import * as speech from '../speech.js';
import { readingLine, backLink, countedRound } from '../components.js';
import { createHandsFree } from '../handsfree.js';
import { keepScreenOn } from '../native.js';

const COUNT = 20;
const PREFS_KEY = 'lisan:handsfree';
const STEPS = {
  ask: T('How do you say…'), recall: T('Your turn - say the word'), listen: T('Listen…'), repeat: T('Your turn - say it out loud'), again: T('Once more…'), meaning: T('It means…'),
  example: T('In a sentence…'), exampleRepeat: T('Your turn - say the sentence'), exampleMeaning: T('The sentence means…'),
};
// Keep going: the next round starts by itself - at most this many in a row, so a forgotten phone stops.
export const ROUNDS_MAX = 8;
let autoRounds = 0; // rounds started by themselves since the learner last pressed play
let autoStart = false;
const PAUSES = [['0.6', T('Short')], ['1', T('Normal')], ['1.6', T('Long')]];

function loadPrefs() {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return { english: p.english !== false, twice: p.twice !== false, sentence: p.sentence === true, recall: p.recall === true, loop: p.loop === true, pause: PAUSES.some(([v]) => Number(v) === p.pause) ? p.pause : 1 };
  } catch { return { english: true, twice: true, sentence: false, recall: false, loop: false, pause: 1 }; }
}
const savePrefs = (p) => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* not kept */ } };

export default function handsFree(ctx, pool) {
  const { lang } = ctx;
  const regions = sourceVoices[lang.from || 'en'];
  const sourceName = lang.sourceName || tx('English');
  const items = shuffle(pool).slice(0, COUNT);
  const prefs = loadPrefs();
  const heard = new Set();
  const counted = countedRound(ctx);
  // Keep the screen on while it plays (the apps' KeepAwake plugin, or the browser's wake lock).
  const keepAwake = (on) => keepScreenOn(on);

  const count = h('p', { class: 'kicker' });
  const word = h('p', { class: 'hero-tr', lang: lang.code, dir: lang.dir });
  const reading = h('div');
  const english = h('p', { class: 'hero-en', lang: lang.from, dir: 'auto' });
  const step = h('p', { class: 'hf-step', 'aria-live': 'polite' }, tx('Press play, then put your phone down.'));
  const playBtn = h('button', { type: 'button', class: 'btn primary hf-play', onclick: () => round.player.toggle() });
  const paintPlay = (playing) => set(playBtn, playing ? h('span', { class: 'hf-pause', 'aria-hidden': 'true' }) : icon('play', 22), playing ? tx('Pause') : round.player.index < 0 ? tx('Start') : tx('Continue ## after a pause'));
  const show = (i) => {
    const e = items[i];
    count.textContent = countOf(i + 1, items.length);
    word.textContent = e.tr;
    set(reading, readingLine(ctx, e, 'reading', { full: true }));
    english.textContent = e.en;
    exBox.hidden = true;
    exTr.textContent = e.example?.tr || '';
    exEn.lang = e.example?.meaningLang || lang.from;
    exEn.textContent = e.example?.en || '';
  };
  // The example sentence, shown while it is being said.
  const exTr = h('p', { class: 'hf-ex-tr', lang: lang.code, dir: lang.dir });
  const exEn = h('p', { class: 'hf-ex-en muted', dir: 'auto' });
  const exBox = h('div', { class: 'hf-example', hidden: true }, exTr, exEn);
  const card = h('section', { class: 'card hf-card' }, count, h('div', { class: 'word-hero' }, word, reading, english), exBox, step);

  const view = h('div', { class: 'view handsfree' });
  const round = createHandsFree({
    items,
    opts: { pause: prefs.pause, twice: prefs.twice, english: false, sentence: prefs.sentence, recall: false },
    say: (entry) => ctx.say(entry),
    from: lang.from,
    sayEnglish: (text, code) => {
      const voices = sourceVoices[code];
      return speech.speak(text, { lang: voices[0], rate: 1, regions: voices });
    },
    onItem: show,
    onStep: (name) => {
      step.textContent = tx(STEPS[name]);
      if (name === 'example') exBox.hidden = false;
      // Meaning first: the word stays covered until it is said.
      if (name === 'ask' || name === 'recall') card.classList.add('hf-covered');
      else card.classList.remove('hf-covered');
    },
    onHeard: (i) => {
      if (heard.has(i)) return;
      heard.add(i);
      counted.answered();
    },
    onState: (playing) => { paintPlay(playing); keepAwake(playing); if (!playing && !round.player.ended) step.textContent = tx('Paused'); },
    onFail: () => { step.textContent = speech.noVoiceMessage(lang); },
    onEnd: () => {
      keepAwake(false);
      // A round counts once most of it was really played (not skipped through).
      if (heard.size >= Math.min(10, items.length)) ctx.game.count?.({ lang: lang.code, key: 'handsFree' });
      // Keep going: another round of other words, by itself (the summary is shown after the last one, and so is what was won).
      if (prefs.loop && autoRounds < ROUNDS_MAX - 1 && pool.length > COUNT) {
        autoRounds++;
        autoStart = true;
        ctx.rerender();
        return;
      }
      autoRounds = 0;
      set(view,
        h('div', { class: 'summary' },
          h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, '🎧'),
          h('h2', null, tx('Round done')),
          h('p', { class: 'big-number' }, String(heard.size)),
          // The line under the big number, so it starts small: "12 / words heard and repeated."
          h('p', { class: 'muted' }, tx(heard.size === 1
            ? 'word heard and repeated. Listening rounds don’t change your review schedule.'
            : 'words heard and repeated. Listening rounds don’t change your review schedule.')),
          h('div', { class: 'actions stack' },
            h('button', { type: 'button', class: 'btn primary wide', onclick: () => ctx.rerender() }, tx('Another round'), icon('arrow', 18)),
            h('a', { class: 'btn wide', href: '#/practice' }, tx('Change mode or topic')),
            h('a', { class: 'btn ghost wide', href: '#/' }, tx('Back home')))));
      counted.over();
    },
  });
  // A pause between prompts can outlive the utterance itself. Retire the
  // sequence and any queued next round when the app or microphone takes focus.
  let nextRound;
  ctx.onCleanup(speech.onComparisonInterrupt(reason => {
    if (reason !== 'capture') return;
    clearTimeout(nextRound);
    if (round.player.playing) round.player.pause();
  }));
  ctx.onCleanup(() => { round.player.stop(); speech.cancelSpeech(); keepAwake(false); });

  const change = (patch) => { Object.assign(prefs, patch); Object.assign(round.opts, patch); savePrefs(prefs); };
  // Start can precede the first voice list. Keep playing the course audio,
  // and apply the saved choices only while a teaching language voice is usable.
  const englishStatus = h('span', { id: 'hf-english-status', role: 'status' });
  const meaning = h('input', { type: 'checkbox', id: 'hf-english', onchange: (e) => change({ english: e.target.checked }) });
  const recall = h('input', { type: 'checkbox', id: 'hf-recall', 'aria-describedby': 'hf-english-status', onchange: (e) => change({ recall: e.target.checked }) });
  const updateEnglish = () => {
    const available = speech.canSpeak(regions[0]);
    meaning.disabled = recall.disabled = available !== true;
    meaning.checked = round.opts.english = available === true && prefs.english;
    recall.checked = round.opts.recall = available === true && prefs.recall;
    englishStatus.textContent = available === true ? '' : ` (${available === false ? tx('no {0} voice available', sourceName)
      : speech.voiceLookupFailed() ? tx('couldn’t check voices') : tx('checking voices…')})`;
  };
  updateEnglish();
  ctx.onCleanup(speech.onVoicesChanged(updateEnglish));
  const options = h('section', { class: 'card form' },
    h('h2', { class: 'card-title' }, tx('Options')),
    h('label', { class: 'field inline' }, meaning,
      h('span', null, tx('Say the meaning in {0}', sourceName), englishStatus)),
    h('label', { class: 'field inline' },
      h('input', { type: 'checkbox', checked: prefs.twice, onchange: (e) => change({ twice: e.target.checked }) }),
      h('span', null, tx('Say each word a second time after the pause'))),
    h('label', { class: 'field inline' },
      h('input', { type: 'checkbox', checked: prefs.sentence, onchange: (e) => change({ sentence: e.target.checked }) }),
      h('span', null, tx('Then say its example sentence too'))),
    h('label', { class: 'field inline' }, recall,
      h('span', null, tx('Meaning first: hear the meaning, say the word, then hear it'))),
    h('label', { class: 'field inline' },
      h('input', { type: 'checkbox', id: 'hf-loop', checked: prefs.loop, onchange: (e) => change({ loop: e.target.checked }) }),
      h('span', null, tx('Keep going: start the next round by itself (up to {0} rounds)', ROUNDS_MAX))),
    h('label', { class: 'field', for: 'hf-pause' }, h('span', null, tx('Time to repeat')),
      h('select', { class: 'select', id: 'hf-pause', onchange: (e) => change({ pause: Number(e.target.value) }) },
        PAUSES.map(([value, label]) => h('option', { value, selected: Number(value) === prefs.pause }, tx(label))))));

  show(0);
  paintPlay(false);
  // A round that follows another by itself starts playing; a tap on play begins the count again.
  if (autoStart) { autoStart = false; counted.begin(); nextRound = setTimeout(() => round.player.play(), 900); ctx.onCleanup(() => clearTimeout(nextRound)); }
  else autoRounds = 0;
  count.textContent = txn(items.length, '{0} word', '{0} words');
  set(view,
    backLink(ctx, '#/practice', tx('Practice')),
    h('h1', null, tx('Hands-free listening')),
    h('p', { class: 'muted' }, tx('Each word is spoken, you get a moment to say it, then you hear it again and what it means. Nothing to tap.')),
    card,
    h('div', { class: 'hf-controls' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': tx('Previous word'), onclick: () => round.player.prev() }, icon('back')),
      playBtn,
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': tx('Next word'), onclick: () => round.player.next() }, icon('arrow'))),
    options);
  return view;
}
