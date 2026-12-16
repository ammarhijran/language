// First run: a short stepper without the app's bars - choose a language, set
// a daily goal, check the sound (and what the microphone is for), then start.
//   #/welcome            step 1, the language
//   #/welcome/goal       step 2 (load the confirmed course here)
//   #/welcome/sound      step 3
//   #/welcome/start      step 4
import { h, icon, set } from '../ui.js';
import * as speech from '../speech.js';
import { voiceBanner, recognitionHint } from '../components.js';
import { loaded, meta } from '../languages/index.js';
import { saveChoice } from './language.js';

export const GOALS = [
  { value: 10, name: 'Casual', time: '~3 min a day' },
  { value: 20, name: 'Regular', time: '~5 min a day' },
  { value: 40, name: 'Serious', time: '~10 min a day' },
  { value: 60, name: 'Intense', time: '~15 min a day' },
];

export const STEPS = ['language', 'goal', 'sound', 'start'];

// Back stays available while native storage verifies a speaker change.
let savingSpeaker;

export default function welcome(ctx, stepArg) {
  const { lang, store } = ctx;
  const step = Math.max(0, STEPS.indexOf(stepArg));
  let goal = ctx.settings.dailyGoal;
  let chosen = lang.code;
  const speakerChoice = () => store.getSettings().speakAs === 'f' ? 'f' : 'm';

  function finish(path) {
    store.updateSettings({ dailyGoal: goal, onboarded: true });
    ctx.go(path);
  }
  // Steps replace each other in place (no history entry for each).
  const goTo = (i) => (ctx.replace ? ctx.replace(`/welcome/${STEPS[i]}`) : ctx.go(`/welcome/${STEPS[i]}`));

  const dots = h('ol', { class: 'step-dots', 'aria-label': `Step ${step + 1} of ${STEPS.length}` },
    STEPS.map((_, i) => h('li', { class: i < step ? 'done' : i === step ? 'now' : null, 'aria-hidden': 'true' })));
  const top = h('div', { class: 'welcome-top' },
    step > 0
      ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Back', onclick: () => goTo(step - 1) }, icon('back', 22))
      : h('span', { class: 'spacer' }),
    dots,
    step > 0 && step < STEPS.length - 1
      ? h('button', { type: 'button', class: 'link-btn welcome-skip', onclick: () => goTo(STEPS.length - 1) }, 'Skip')
      : h('span', { class: 'spacer' }));

  let body;
  let foot;
  if (step === 0) {
    // A full WebView may have to wait for a verified native save. Keep the
    // selection and the Sync shortcut together until the write settles.
    const hint = 'Switch anytime. Your progress is saved for each language.';
    const status = h('p', { class: 'hint', role: 'status' }, hint);
    function leavePicker(sync = false) {
      // Back may have interrupted a speaker change. Only refresh a stale
      // pack when the learner explicitly chooses to use it again.
      const pack = loaded(sync ? lang.code : chosen);
      if (pack?.feminine && pack.speaker !== speakerChoice()) {
        if (sync) history.pushState({ retryWelcomeSync: true }, '', '#/sync');
        else history.replaceState(history.state, '', '#/welcome/goal');
        return location.reload();
      }
      return sync ? ctx.go('/sync') : goTo(1);
    }
    async function proceed() {
      if (chosen === lang.code) return leavePicker();
      const path = location.hash;
      const buttons = [...cards, ...foot];
      for (const button of buttons) button.disabled = true;
      status.textContent = `Saving ${meta[chosen].name}…`;
      const saved = await saveChoice(ctx, 'lang', chosen);
      if (!status.isConnected || store.erasurePending()) return;
      if (saved && location.hash === path) return leavePicker();
      for (const button of buttons) button.disabled = false;
      status.textContent = hint;
      if (location.hash === path) foot[0].focus();
    }
    const cards = Object.values(meta).map((l) => h('button', {
      type: 'button', class: `lang-card${l.code === chosen ? ' selected' : ''}`, 'aria-pressed': String(l.code === chosen),
      onclick: (e) => {
        chosen = l.code;
        cards.forEach((c) => { const on = c === e.currentTarget; c.classList.toggle('selected', on); c.setAttribute('aria-pressed', String(on)); });
      },
    },
      h('span', { class: 'lang-flag', 'aria-hidden': 'true' }, l.flag),
      h('span', { class: 'lang-names' }, h('b', null, l.name), h('span', { lang: l.code }, l.nativeName)),
      h('small', { class: 'muted' }, `${l.words} words & phrases`),
      icon('check', 18)));
    body = [
      h('section', { class: 'welcome-hero' },
        h('img', { src: 'icons/icon.svg', alt: '', width: 64, height: 64 }),
        h('h1', null, 'Welcome to Verbuzo'),
        h('p', null, 'Learn everyday phrases with short lessons, spaced reviews and pronunciation feedback.')),
      h('section', { 'aria-labelledby': 'welcome-lang' },
        h('h2', { class: 'section-title', id: 'welcome-lang' }, 'Choose a language'),
        h('div', { class: 'lang-grid' }, cards),
        status),
    ];
    foot = [
      h('button', {
        type: 'button', class: 'btn primary wide step-next',
        onclick: proceed,
      }, 'Continue', icon('arrow', 18)),
      h('button', { type: 'button', class: 'btn ghost wide', onclick: () => leavePicker(true) }, 'I already use Verbuzo on another device'),
    ];
    if (savingSpeaker) {
      for (const button of foot) button.disabled = true;
      status.textContent = 'Saving speaker…';
      savingSpeaker.then(() => {
        if (!status.isConnected || store.erasurePending()) return;
        for (const button of foot) button.disabled = false;
        status.textContent = hint;
      });
    }
  } else if (step === 1) {
    const goalButtons = GOALS.map((g) => h('button', {
      type: 'button',
      class: `choice${g.value === goal ? ' selected' : ''}`,
      'aria-pressed': String(g.value === goal),
      onclick: (e) => {
        goal = g.value;
        store.updateSettings({ dailyGoal: goal });
        goalButtons.forEach((b) => { b.classList.toggle('selected', b === e.currentTarget); b.setAttribute('aria-pressed', String(b === e.currentTarget)); });
      },
    }, h('b', null, g.name), h('small', null, `${g.value} exercises`), h('small', null, g.time)));
    // Ukrainian and Arabic change some “I …” phrases with the speaker: ask once, here.
    const speakAs = speakerChoice();
    async function chooseSpeaker(value, target) {
      if (value === speakAs || savingSpeaker || !target.isConnected) return;
      const path = location.hash;
      const buttons = [...goalButtons, ...speaker.querySelectorAll('button'), top.querySelector('.welcome-skip'), ...foot];
      for (const button of buttons) button.disabled = true;
      const status = speaker.querySelector('.hint');
      const hint = status.textContent;
      status.textContent = 'Saving speaker…';
      savingSpeaker = saveChoice(ctx, 'speakAs', value);
      const saved = await savingSpeaker;
      savingSpeaker = null;
      if (!target.isConnected || location.hash !== path || store.erasurePending()) return;
      // Speaker-specific phrases and their indexes are built once per pack.
      if (saved) return location.reload();
      for (const button of buttons) button.disabled = false;
      status.textContent = hint;
      if (document.activeElement === document.body) target.focus();
    }
    const speaker = lang.feminine ? h('section', { class: 'welcome-speaker' },
      h('h2', { class: 'section-title' }, 'How do you speak?'),
      h('p', { class: 'hint', role: 'status' }, `${lang.name} changes some “I …” phrases with the speaker (${lang.code === 'uk' ? 'Я згоден / Я згодна' : 'آسِف / آسِفَة'}). You can change this in Settings.`),
      h('div', { class: 'pill-row', role: 'group', 'aria-label': 'I speak as' }, [['m', 'As a man'], ['f', 'As a woman']].map(([value, label]) => h('button', {
        type: 'button', class: `pill${speakAs === value ? ' selected' : ''}`, 'aria-pressed': String(speakAs === value),
        onclick: (e) => chooseSpeaker(value, e.currentTarget),
      }, label)))) : null;
    body = [
      h('h1', { class: 'welcome-step-title' }, 'Set a daily goal'),
      h('p', { class: 'hint' }, 'Every review, new word and practice question counts. Small and steady beats long and rare - you can change it later.'),
      h('div', { class: 'choice-grid' }, goalButtons),
      speaker,
    ];
    foot = [h('button', { type: 'button', class: 'btn primary wide step-next', onclick: () => goTo(2) }, 'Continue', icon('arrow', 18))];
  } else if (step === 2) {
    const voiceStatus = h('p', { class: 'hint', 'aria-live': 'polite' });
    const updateVoice = () => {
      if (!speech.ttsSupported()) return set(voiceStatus, 'Audio isn’t available here.');
      if (speech.voiceLookupFailed()) return set(voiceStatus, 'Couldn’t check voices. Tap to try again.');
      if (!speech.voicesReady()) return set(voiceStatus, `Looking for a ${lang.name} voice…`);
      const sample = lang.speech(lang.sampleSentence);
      const saved = store.getSettings().voices;
      const v = speech.pickVoice(sample.lang, {
        regions: sample.regions, voiceURI: saved?.[sample.lang] ?? saved?.[lang.code],
      });
      set(voiceStatus, v ? `✓ ${lang.name} voice ready: ${speech.voiceLabel(v)}${speech.isOnlineVoice(v) ? ' · needs internet' : ''}` : '');
    };
    updateVoice();
    ctx.onCleanup(speech.onVoicesChanged(updateVoice));
    body = [
      h('h1', { class: 'welcome-step-title' }, 'Sound check'),
      h('p', { class: 'hint' }, `Tap to hear ${lang.name}. If it doesn’t sound right, the tip below shows how to add a voice.`),
      h('div', { class: 'welcome-sound' },
        h('button', { type: 'button', class: 'big-play', 'aria-label': `Play “${lang.greeting}”`, onclick: () => ctx.say(lang.sampleSentence) }, icon('volume', 40)),
        h('p', null, h('b', { lang: lang.code }, lang.greeting)),
        voiceStatus),
      voiceBanner(ctx),
      h('div', { class: 'chip-row center-row' }, lang.sampleWords.map(([w, en]) =>
        h('button', { type: 'button', class: 'chip', onclick: () => ctx.say(w) }, icon('volume', 14), h('b', { lang: lang.code }, w), h('span', null, en)))),
      h('section', { class: 'card' },
        h('h2', { class: 'card-title' }, '🎙️ Speaking practice'),
        recognitionHint(ctx, 'Tap the mic to practise speaking. Your device may send audio to its speech provider for scoring.',
          speech.RECOGNITION_ERRORS.unsupported, { class: 'hint', style: { margin: 0 } })),
    ];
    foot = [h('button', { type: 'button', class: 'btn primary wide step-next', onclick: () => goTo(3) }, 'Continue', icon('arrow', 18))];
  } else {
    const g = GOALS.find((x) => x.value === goal);
    body = [
      h('section', { class: 'welcome-ready' },
        h('h1', { class: 'welcome-step-title' }, h('span', { lang: lang.code }, lang.welcome)),
        h('p', { class: 'hint' }, `You’re all set to learn ${lang.name}.`),
        h('ul', null,
          h('li', null, h('span', { 'aria-hidden': 'true' }, lang.flag), h('span', null, h('b', null, lang.name), ` · ${lang.words.length} words & phrases in ${lang.categories.length} topics`)),
          h('li', null, h('span', { 'aria-hidden': 'true' }, '🎯'), h('span', null, h('b', null, g ? g.name : `${goal} a day`), g ? ` · ${g.value} exercises a day` : '')),
          h('li', null, h('span', { 'aria-hidden': 'true' }, '📚'), h('span', null, `Your first lesson: ${lang.categories[0].emoji} ${lang.categories[0].name}, ${ctx.settings.lessonSize} words`)))),
    ];
    foot = [
      h('button', { type: 'button', class: 'btn primary wide step-next', onclick: () => finish(`/learn/${lang.categories[0].id}`) },
        'Start my first lesson', icon('arrow', 18)),
      h('button', { type: 'button', class: 'btn wide', onclick: () => finish('/learn/kit') }, '🎒 Travelling soon? Start with the trip essentials'),
      h('button', { type: 'button', class: 'btn ghost wide', onclick: () => finish('/') }, 'Look around first'),
      h('button', { type: 'button', class: 'link-btn', onclick: () => finish('/placement') }, `Already know some ${lang.name}? Take a quick placement check`),
    ];
  }

  return h('div', { class: step === 0 ? 'view welcome welcome-picker' : 'view welcome' },
    top,
    h('div', { class: 'welcome-body' }, body),
    h('div', { class: 'welcome-foot' }, foot));
}
