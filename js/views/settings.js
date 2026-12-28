import { tx, txn, courseName, T } from '../moreLabels.js';
import { STUDY_MODES, studyMode } from '../stats.js';
import { h, icon, set, storageBanner, focusAgain } from '../ui.js';
import * as speech from '../speech.js';
import { askFirst, voiceBanner, voiceInstallHelp, recognitionHint } from '../components.js';
import { GOALS, welcomeLabels } from './welcome.js';
import { shelfLabels } from '../shelfLabels.js';
import { loadCourse, meta } from '../languages/index.js';
import { currentPair, languageCards, languageLabels, switchSpeaker } from './language.js';
import { remindersSupported, askPermission, parseTime, DEFAULT_TIME, eraseReminders } from '../reminders.js';
import { cancelExports, nativePlatform, saveTextFile } from '../native.js';
import { wordsCsv } from '../wordlist.js';
import { agoText } from './me.js';
import { sfx } from '../sfx.js';
import { MODES, ACCENTS, BACKGROUNDS, PRESETS, CUSTOM_ACCENT, DARK_QUERY, resolveMode, accentKey, backgroundKey, backgroundName, hueOf, palette, presetOf } from '../themes.js';

// Who may turn speech into text. The iPhone app names only Apple (App Review guideline 2.3.10).
export const speechDataHint = (os = nativePlatform()) => (os === 'ios'
  ? 'Speech recognition depends on the language and connection. Your iPhone or iPad may send audio to Apple for transcription.'
  : 'Speech recognition depends on the language and connection. Your device may send audio to Google, Apple or your browser provider for transcription.');

// What store.prepareRestore could not read in a backup, one and several.
const DAMAGED = {
  cards: ['review card', 'review cards'],
  days: ['study day', 'study days'],
  fav: ['saved entry', 'saved entries'],
  notes: ['note', 'notes'],
  words: ['of My words', 'of My words'],
  mine: ['personal text', 'personal texts'],
  say: ['voice spelling', 'voice spellings'],
  other: ['other entry', 'other entries'],
};
// The same kinds as a label before a count, for the languages that do not build the English plural.
const DAMAGED_KIND = {
  cards: T('Review cards'), days: T('Study days'), fav: T('Saved entries'), notes: T('Notes'), words: T('My words'),
  mine: T('Personal texts'), say: T('Voice spellings'), other: T('Other entries'),
};

// The same recovery screen handles an interrupted erase at startup. A partial
// wipe must not silently resume lessons with storage writes disabled.
export async function finishErasing(store) {
  // A pending file write can finish while the phone is cancelling reminders.
  cancelExports({ erase: true });
  const reminders = await eraseReminders();
  for (;;) {
    try {
      await store.deleteAllData();
      break;
    } catch {
      window.__lisanBooted = true;
      const retry = h('button', { type: 'button', class: 'boot-btn primary' }, tx('Retry erasing data'));
      const recovery = h('div', { class: 'boot failed', role: 'alertdialog', 'aria-labelledby': 'erase-title' },
        h('b', { id: 'erase-title' }, tx('Some data could not be erased')),
        h('p', { class: 'boot-text' }, tx('Check storage access and retry. You can also clear Verbuzo’s app or site data in device settings.')),
        retry);
      document.body.replaceChildren(recovery);
      retry.focus();
      await new Promise(resolve => retry.addEventListener('click', resolve, { once: true }));
      retry.disabled = true;
    }
  }
  if (reminders < 0) alert(tx('Couldn’t cancel reminders. Check notifications in phone Settings.'));
  // reload() schedules a navigation. Keep the old document out of course
  // loading and rendering, even when the WebView delays or refuses navigation.
  window.__lisanBooted = true;
  const reopen = h('button', { type: 'button', class: 'boot-btn primary' }, tx('Reopen Verbuzo'));
  document.body.replaceChildren(h('div', { class: 'boot' },
    h('b', { role: 'status' }, tx('Data erased. Reopening Verbuzo…')), reopen));
  for (;;) {
    try { history.replaceState(null, '', '#/welcome'); }
    catch {
      try { location.replace('#/welcome'); } catch { /* Still try to reload below. */ }
    }
    try { location.reload(); } catch { /* The button can retry a blocked reload. */ }
    await new Promise(resolve => reopen.addEventListener('click', resolve, { once: true }));
  }
}

export default function settings(ctx, section = '') {
  const { lang, store } = ctx;
  const s = store.getSettings();
  const { from } = currentPair(ctx);
  const choice = languageLabels(from);
  const name = choice.names[lang.code] || lang.name;
  const t = shelfLabels(from);
  const welcome = welcomeLabels(from);
  const goalCount = n => n; // Western digits for every reader, Arabic too
  const locale = { lang: from, dir: from === 'ar' ? 'rtl' : 'ltr' };
  // Settings come in groups that fold (<details>), each showing its current
  // value on the folded line, so the panel reads as a list of answers. The
  // values are worked out again after any change inside the panel.
  const values = new Map();
  const group = (id, title, value, ...children) => {
    const out = h('small', { class: 'set-group-value' });
    if (value) values.set(out, value);
    return h('details', { class: 'set-group', id: `set-group-${id}`, dataset: { group: id }, open: section === id },
      h('summary', locale, h('span', { class: 'set-group-title' }, id === 'language' ? title : t(title)), out, icon('arrow', 16)),
      h('div', { class: 'set-group-body form' }, children));
  };
  const showValues = () => { for (const [el, fn] of values) { try { el.textContent = fn(); } catch { el.textContent = ''; } } };

  const speed = () => store.speechRate(lang.code);
  function voicePicker(id, key, label, target) {
    const sample = lang.speech(target);
    const opts = { regions: sample.regions, strict: !!sample.alt };
    const list = h('div', { class: 'voice-list' });
    const compare = h('details', { class: 'voice-fixes', id: id + '-compare' },
      h('summary', null, t('Compare voices')), list);
    const status = h('p', { class: 'hint voice-status', 'aria-live': 'polite' });
    const select = h('select', { class: 'select', id, onchange: () => use(select.value) });
    let options = [];
    const unavailable = () => ctx.toast(t('This voice couldn’t play. Try another voice or install one.'));
    const preview = (voice) => speech.previewVoice(lang.speech(target).text, voice, speed(), unavailable);
    function use(uri) {
      const selected = options.find((v) => v.voiceURI === uri);
      const voices = { ...store.getSettings().voices, [key]: uri };
      // The original picker saved the course code. Honour a locale preference
      // from a backup until the learner changes that course's voice.
      if (key === lang.code) delete voices[sample.lang];
      store.updateSettings({ voices });
      fill();
      if (!uri) return ctx.say(target);
      return selected ? preview(selected) : unavailable();
    }
    function fill() {
      options = speech.voicesFor(sample.lang, opts);
      const saved = store.getSettings().voices;
      const chosen = saved?.[sample.lang] ?? saved?.[key] ?? '';
      const inUse = speech.pickVoice(sample.lang, { ...opts, voiceURI: chosen });
      const automatic = speech.pickVoice(sample.lang, opts);
      const missing = chosen && !options.some((v) => v.voiceURI === chosen);
      // Keep Automatic selectable even if the saved download was removed.
      set(select, h('option', { value: '' }, t('Automatic')),
        missing ? h('option', { value: chosen, selected: true, disabled: true },
          speech.voiceLookupFailed() ? t('Saved voice unchecked') : t('Saved voice unavailable')) : null,
        options.map((v) => h('option', { value: v.voiceURI, selected: v.voiceURI === chosen },
          `${speech.voiceLabel(v)}${speech.isOnlineVoice(v) ? ' · ' + t('online') : ''}`)));
      select.disabled = !options.length && !chosen;
      status.textContent = speech.voiceLookupFailed() ? t('Couldn’t check voices. Tap the sample to try again.')
        : inUse
        ? `${chosen && inUse.voiceURI !== chosen ? t('Saved voice unavailable') + '. ' : ''}${t('Using {name}', { name: speech.voiceLabel(inUse) })}${speech.isOnlineVoice(inUse) ? ' · ' + welcome.online : ''}`
        : sample.alt && speech.canSpeak(sample.alt.lang) ? t('No Egyptian voice available. Verbuzo adapts the spelling for the other Arabic voice.')
        : speech.voicesReady() ? t('No voice available. Check your connection or install a voice.') : t('Checking voices…');
      compare.hidden = options.length < 2;
      if (compare.hidden) return;
      set(list, options.map((v) => {
        const active = inUse?.voiceURI === v.voiceURI;
        const name = speech.voiceLabel(v);
        return h('div', { class: `voice-row${active ? ' selected' : ''}` },
          h('button', {
            type: 'button', class: 'icon-btn play', 'aria-label': t('Hear {name}', { name }), disabled: !speech.available(v),
            onclick: () => preview(v),
          }, icon('volume')),
          h('span', { class: 'voice-name' },
            h('b', { translate: 'no' }, name),
            h('small', null, [speech.isOnlineVoice(v) ? welcome.online : t('on device'),
              automatic?.voiceURI === v.voiceURI ? t('suggested') : null].filter(Boolean).join(' · '))),
          active ? h('span', { class: 'voice-on' }, icon('check', 16), t('In use'))
            : h('button', { type: 'button', class: 'btn small', 'aria-label': t('Use {name}', { name }),
              onclick: () => { use(v.voiceURI); focusAgain(select); } }, t('Use'))); // the button is gone now
      }));
    }
    fill();
    ctx.onCleanup(speech.onVoicesChanged(fill));
    return [
      h('label', { class: 'field', for: id }, h('span', null, label), select), status,
      h('button', { type: 'button', class: 'btn small', id: id + '-test', onclick: () => ctx.say(target) },
        icon('volume', 16), h('span', { lang: sample.lang, dir: 'auto' }, target.tr || target)),
      compare,
    ];
  }

  const rateOut = h('output', { for: 'rate' }, `${speed().toFixed(2)}×`);
  const rate = h('input', {
    type: 'range', id: 'rate', min: '0.5', max: '1.2', step: '0.05', value: String(speed()),
    oninput: (e) => { rateOut.textContent = `${Number(e.target.value).toFixed(2)}×`; },
    onchange: (e) => { store.setSpeechRate(lang.code, Number(e.target.value)); ctx.say(lang.sampleSentence); },
  });

  const number = (key, min, max) => h('input', {
    type: 'number', class: 'num', min: String(min), max: String(max), value: String(s[key]),
    onchange: (e) => {
      const v = Math.min(max, Math.max(min, Math.round(Number(e.target.value) || s[key])));
      e.target.value = v;
      store.updateSettings({ [key]: v });
    },
  });

  const gameOn = h('input', { type: 'checkbox', checked: s.gameOn, onchange: (e) => { store.updateSettings({ gameOn: e.target.checked }); ctx.toast(t(e.target.checked ? 'Game features on' : 'Game features off')); } });
  const toggle = (key) => h('input', { type: 'checkbox', checked: s[key] !== false, onchange: (e) => store.updateSettings({ [key]: e.target.checked }) });
  // The pack's voice switch, and an entry to hear it with.
  // [what it is for - an entry, or a sentence by its text -, the spelling, the key it is stored under]
  const ownSays = Object.entries(store.getSay(lang.code))
    .map(([id, text]) => [lang.byId(id) || (id.startsWith('text:') ? { tr: id.slice(5) } : null), text, id]).filter(([w]) => w);
  const voiceOption = lang.voiceOption || null;
  const voiceSample = voiceOption ? lang.words.find((w) => w.tr === voiceOption.sample) || null : null;
  const autoplay = h('input', { type: 'checkbox', checked: s.autoplay, onchange: (e) => store.updateSettings({ autoplay: e.target.checked }) });
  const sounds = h('input', {
    type: 'checkbox', id: 'set-sounds', checked: s.sounds !== false,
    onchange: (e) => { store.updateSettings({ sounds: e.target.checked }); if (e.target.checked) sfx('right'); },
  });

  let pendingImport = 0;
  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', hidden: true,
    onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = ''; // Let a learner choose the same file again after cancelling.
      const request = ++pendingImport;
      const current = () => fileInput.isConnected && request === pendingImport;
      try {
        if (file.size > store.MAX_BACKUP_BYTES) throw new Error(tx('Backup exceeds 32 MiB.'));
        const text = await file.text();
        if (!current()) return;
        const preview = store.prepareRestore(text);
        const switching = preview.lang !== lang.code || preview.from !== from || preview.speakAs !== s.speakAs;
        // Preflight the course before replacing a working offline diary.
        if (switching) {
          try { await loadCourse(preview.lang, preview.from); }
          catch { throw new Error(tx('That course is unavailable. Reconnect and try importing again. Your progress is unchanged.')); }
          if (!current()) return;
        }
        const counts = tx('Review cards: {0} · My words: {1} · Personal texts: {2}', preview.cards, preview.words, preview.texts);
        // English names each kind with its plural. The other languages get the kind and its count.
        const damaged = Object.entries(preview.leftOut).map(([kind, n]) => (from === 'en'
          ? `${n} ${DAMAGED[kind][n === 1 ? 0 : 1]}`
          : `${tx(DAMAGED_KIND[kind])}: ${n}`)).join(', ');
        const warning = damaged && `\n\n${tx('Damaged in this file: {0}. Anything that can’t be read is left out.', damaged)}`;
        const question = tx('Replace all progress and settings on this device?\n\nCourse: {0}\nLearn through: {1}\n{2}{3}\n\nThis cannot be undone. Export your current progress first if you want to keep it.', courseName(meta[preview.lang]), courseName(meta[preview.from]), counts, warning);
        if (!await askFirst(ctx, question, t('Import progress'), { danger: true }) || !current()) return;
        preview.restore();
        if (switching) {
          // The active lesson, speech callbacks and reminder planner close over
          // the course loaded at boot. Retire them before showing the new data.
          speech.cancelSpeech();
          const reopen = h('button', { type: 'button', class: 'boot-btn primary', onclick: () => location.reload() }, tx('Reopen Verbuzo'));
          document.body.replaceChildren(h('div', { class: 'boot' },
            h('b', { role: 'status' }, tx('Progress imported. Opening {0}…', courseName(meta[preview.lang]))), reopen));
          try { location.reload(); } catch { reopen.focus(); }
          return;
        }
        ctx.applyDisplaySettings?.(); // the file's theme, text size and reading aids
        ctx.refreshOwnWords?.(); // and its "My words"
        ctx.summariseLanguages?.({ fresh: true });
        ctx.rerender();
        const result = await ctx.planReminders?.();
        ctx.toast(result < 0 ? tx('Backup restored. Check reminders in Settings.') : tx('Progress imported.'));
      } catch (err) {
        if (current()) ctx.toast(err.message || tx('Could not import that file.'));
      }
    },
  });

  // In the apps a file goes through the share sheet (a WebView cannot download); on the web it is a download.
  const cancelled = (e) => /cancel|abort/i.test(String(e?.message || e));
  const backupText = () => t('Last full backup export: {when}.', { when: agoText(store.lastBackup(), Date.now(), from) });
  const backupLine = h('p', { class: 'hint', 'aria-live': 'polite' }, backupText());
  function exportProgress() {
    saveTextFile(`Verbuzo backup ${store.dayKey()}.json`, store.exportData(), { type: 'application/json', dialogTitle: tx('Save your Verbuzo backup') })
      .then(() => { store.noteBackup(); backupLine.textContent = backupText(); })
      .catch((e) => { if (!cancelled(e)) ctx.toast(tx('Couldn’t save the file.')); });
  }
  function exportWords() {
    const { count, text } = wordsCsv(lang, store.getCards(lang.code), store.getNotes(lang.code));
    if (!count) { ctx.toast(tx('Learn a few words first - then there is a list to export.')); return; }
    saveTextFile(`Verbuzo words ${lang.code} ${store.dayKey()}.csv`, text, { type: 'text/csv', dialogTitle: tx('Save your {0} word list', courseName(lang)) })
      .catch((e) => { if (!cancelled(e)) ctx.toast(tx('Couldn’t save the file.')); });
  }

  async function reset() {
    if (!await askFirst(ctx, t('Delete all your {name} progress on this device? This can’t be undone.', { name }), t('Reset progress'), { danger: true })) return;
    store.resetProgress(lang.code);
    ctx.toast(tx('Progress reset.'));
    ctx.go('/');
  }

  // Everything, every language, then a fresh start on the welcome screen.
  async function deleteAll() {
    if (!await askFirst(ctx, t('Erase ALL your Verbuzo data on this device - every language’s words and streaks, XP, badges, goals, settings and sync history? This can’t be undone.'), t('Erase all data'), { danger: true })) return;
    await finishErasing(store);
  }

  // Daily reminder: a local notification scheduled on the device (apps only).
  const reminderNote = h('p', { class: 'hint', 'aria-live': 'polite' });
  const timeOk = (t) => { const { hour, minute } = parseTime(t); return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`; };
  const reminderTime = h('input', {
    type: 'time', class: 'select', id: 'reminder-time', value: timeOk(s.reminderTime || DEFAULT_TIME), disabled: !s.reminder,
    onchange: (e) => { store.updateSettings({ reminderTime: timeOk(e.target.value) }); void applyReminderPlan(); },
  });
  let reminderRequest = 0;
  async function applyReminderPlan() {
    const request = ++reminderRequest;
    reminderNote.textContent = tx('Updating reminders...');
    const count = await ctx.planReminders?.();
    if (request !== reminderRequest) return;
    if (count < 0 || (reminderOn.checked && !count)) {
      reminderNote.textContent = tx('Reminders could not be updated. Previous reminders may still be active. Check notification access and try again.');
    } else {
      reminderNote.textContent = count ? tx('{0} reminders scheduled at {1}. Today is skipped if your goal is met.', count, reminderTime.value) : tx('Reminders off.');
    }
  }
  const reminderOn = h('input', {
    type: 'checkbox', checked: !!s.reminder,
    onchange: async (e) => {
      const box = e.target;
      box.disabled = true;
      try {
        if (box.checked && !(await askPermission())) {
          box.checked = false;
          reminderNote.textContent = tx('Allow notifications for Verbuzo in phone settings, then switch this on again.');
          return;
        }
        store.updateSettings({ reminder: box.checked });
        reminderTime.disabled = !box.checked;
        await applyReminderPlan();
      } finally {
        box.disabled = false;
        showValues();
      }
    },
  });
  const reminderCard = group('reminder', 'Daily reminder', () => (store.getSettings().reminder ? t('On at {time}', { time: store.getSettings().reminderTime }) : t('Off')),
    remindersSupported()
      ? [
        h('label', { class: 'field inline' }, reminderOn, h('span', null, t('Remind me to practise {name}', { name }))),
        h('label', { class: 'field', for: 'reminder-time' }, h('span', null, t('At')), reminderTime),
        h('p', { class: 'hint' }, tx('Reminders are scheduled on this phone - nothing is sent anywhere. Today’s is skipped once you reach your daily goal, and they stop by themselves if you don’t open the app for two weeks.')),
        reminderNote,
        h('button', { class: 'btn ghost small', type: 'button', onclick: applyReminderPlan }, t('Refresh reminders')),
      ]
      : h('p', { class: 'hint' }, tx('Daily reminders are available in the Verbuzo app for Android and iOS. A website can’t reliably notify you while it is closed.')));

  // Display: text size for everyone; reading aids for scripts that have them.
  const pick = (key, options) => h('select', {
    class: 'select', id: `set-${key}`,
    onchange: (e) => { store.updateSettings({ [key]: e.target.value }); ctx.applyDisplaySettings?.(); },
  }, options.map(([value, label]) => h('option', { value, selected: (s[key] || options[0][0]) === value }, t(label))));
  const aidField = lang.code === 'ja'
    ? [h('label', { class: 'field', for: 'set-aidJa' }, h('span', null, t('Readings under Japanese')),
      pick('aidJa', [['full', 'Kana and rōmaji'], ['script', 'Kana only'], ['off', 'Hidden']])),
    h('p', { class: 'hint' }, tx('New words, answers and word pages always show the full reading. Hide rōmaji once you can read kana - it is the fastest way to stop depending on it.'))]
    : lang.code === 'ar'
      ? [h('label', { class: 'field', for: 'set-aidAr' }, h('span', null, t('Transliteration under Arabic')),
        pick('aidAr', [['full', 'Shown'], ['off', 'Hidden']])),
      h('p', { class: 'hint' }, tx('New words, answers and word pages always show the transliteration. Hide it elsewhere once you can read the script.'))]
      : null;
  // Who is speaking: packs with feminine forms (Ukrainian, Arabic) can give
  // first-person phrases in the form a woman says. It changes the pack, so the app reloads.
  const speakerField = lang.feminine
    ? [h('label', { class: 'field', for: 'set-speakAs' }, h('span', null, welcome.speakAs),
      h('select', {
        class: 'select', id: 'set-speakAs',
        onchange: async (e) => {
          const select = e.currentTarget;
          if (!(await switchSpeaker(ctx, select.value))) select.value = store.getSettings().speakAs;
        },
      }, [['m', from === 'en' ? 'A man' : welcome.man], ['f', from === 'en' ? 'A woman' : welcome.woman]].map(([value, label]) => h('option', { value, selected: (s.speakAs || 'm') === value }, label)))),
    h('p', { class: 'hint' }, tx('{0} changes some “I …” phrases with the speaker ({1}). Verbuzo shows, says and checks the form you choose; the other one still counts as right.', courseName(lang), lang.code === 'uk' ? 'Я згоден / Я згодна' : 'آسِف / آسِفَة'))]
    : null;
  // Theme: light or dark, the colour of buttons and links, and the page
  // background. Everything applies at once; the swatches show the colours of
  // the mode in force, so they are redrawn when the mode changes.
  const setTheme = (patch) => {
    const row = document.activeElement?.closest?.('.swatches');
    store.updateSettings(patch);
    ctx.applyDisplaySettings?.();
    drawTheme();
    row?.querySelector('[aria-pressed="true"]')?.focus(); // the swatches were redrawn: keep the keyboard where it was
  };
  const modeNow = () => resolveMode(store.getSettings().theme, window.matchMedia?.(DARK_QUERY).matches);
  const swatch = (label, pressed, vars, onclick, cls = '') => h('button', {
    type: 'button', class: `swatch ${cls}`.trim(), 'aria-pressed': String(pressed), 'aria-label': t(label), title: t(label), style: vars, onclick,
  });
  const accentRow = h('div', { class: 'swatches', role: 'group', 'aria-labelledby': 'set-accent-label' });
  const accentName = h('b');
  const bgRow = h('div', { class: 'swatches', role: 'group', 'aria-labelledby': 'set-background-label' });
  const bgName = h('b');
  const hue = h('input', {
    type: 'range', class: 'hue-slider', id: 'set-accentHue', min: '0', max: '359', step: '1', 'aria-label': t('Your own colour'),
    oninput: (e) => {
      // Dragging: recolour the page without rebuilding the swatches (the slider keeps the pointer).
      store.updateSettings({ accent: CUSTOM_ACCENT, accentHue: Number(e.target.value) });
      ctx.applyDisplaySettings?.();
    },
    onchange: () => drawTheme(),
  });
  const hueField = h('label', { class: 'field', for: 'set-accentHue' }, h('span', null, t('Your own colour')), hue);
  // Ready-made themes: each card is a small picture of the look it sets.
  const presetRow = h('div', { class: 'theme-cards', role: 'group', 'aria-labelledby': 'set-presets-label' });
  const themeSelect = h('select', { class: 'select', id: 'set-theme', onchange: (e) => setTheme({ theme: e.target.value }) },
    MODES.map(([value, label]) => h('option', { value }, t(label))));
  const deviceDark = () => !!window.matchMedia?.(DARK_QUERY).matches;
  function drawPresets(now) {
    const current = presetOf(now);
    set(presetRow, PRESETS.map((p) => {
      const mode = resolveMode(p.theme, deviceDark());
      const [bg, surface, , border] = BACKGROUNDS[p.background][mode];
      const [action, , ink] = ACCENTS[p.accent][mode];
      const text = mode === 'dark' ? '#f3eee6' : '#1f1b16';
      return h('button', {
        type: 'button', class: 'theme-card', 'aria-pressed': String(current === p.id), 'data-preset': p.id,
        style: { '--tc-bg': bg, '--tc-card': surface, '--tc-line': border, '--tc-action': action, '--tc-ink': ink, '--tc-text': text },
        onclick: () => setTheme({ theme: p.theme, accent: p.accent, background: p.background }),
      },
      h('span', { class: 'theme-card-art', 'aria-hidden': 'true' },
        h('span', { class: 'tc-card' }, h('span', { class: 'tc-line' }), h('span', { class: 'tc-line short' })),
        h('span', { class: 'tc-button' })),
      h('span', { class: 'theme-card-name' }, t(p.name)),
      h('small', null, t(p.theme === 'system' ? 'Light or dark, as the device' : p.theme === 'dark' ? 'Dark' : 'Light')));
    }));
  }
  function drawTheme() {
    const now = store.getSettings();
    const mode = modeNow();
    themeSelect.value = MODES.some(([m]) => m === now.theme) ? now.theme : 'system';
    drawPresets(now);
    const accent = accentKey(now);
    const background = backgroundKey(now);
    accentName.textContent = t(accent === CUSTOM_ACCENT ? 'Your own' : ACCENTS[accent].name);
    set(accentRow,
      Object.entries(ACCENTS).map(([key, a]) => swatch(a.name, key === accent,
        { '--sw': a[mode][0], '--sw-ink': a[mode][2] }, () => setTheme({ accent: key }))),
      swatch('Your own colour', accent === CUSTOM_ACCENT,
        accent === CUSTOM_ACCENT ? { '--sw': palette(now, mode).accent[0], '--sw-ink': palette(now, mode).accent[2] } : { '--sw-ink': '#ffffff' },
        () => { setTheme({ accent: CUSTOM_ACCENT, accentHue: hueOf(now) }); hue.focus(); }, accent === CUSTOM_ACCENT ? '' : 'rainbow'));
    hueField.hidden = accent !== CUSTOM_ACCENT;
    hue.value = String(hueOf(now));
    hue.setAttribute('aria-valuetext', t('Hue {hue}°', { hue: hueOf(now) }));
    bgName.textContent = t(backgroundName(background, mode));
    set(bgRow, Object.entries(BACKGROUNDS).map(([key, b]) => swatch(backgroundName(key, mode), key === background,
      { '--sw': b[mode][0], '--sw-card': b[mode][1], '--sw-line': b[mode][3], '--sw-ink': mode === 'dark' ? '#f3eee6' : '#1f1b16' },
      () => setTheme({ background: key }), 'page')));
  }
  drawTheme();
  const themeFields = [
    h('div', { class: 'field' }, h('span', { id: 'set-presets-label' }, t('Themes')), presetRow),
    h('p', { class: 'hint' }, tx('One tap sets light or dark, the colour and the background together. Change any of them below to make your own.')),
    h('label', { class: 'field', for: 'set-theme' }, h('span', null, t('Light or dark')), themeSelect),
    h('div', { class: 'field' }, h('span', { id: 'set-accent-label' }, t('Colour: '), accentName), accentRow),
    hueField,
    h('div', { class: 'field' }, h('span', { id: 'set-background-label' }, t('Background: '), bgName), bgRow),
    h('p', { class: 'hint' }, tx('The colour is used for buttons, links and highlights. Every combination keeps text easy to read; right answers stay green and wrong ones red.')),
  ];
  const displayCard = group('display', 'Appearance', () => {
    const now = store.getSettings();
    const preset = PRESETS.find((p) => p.id === presetOf(now));
    const size = { l: 'large text', xl: 'extra large text' }[now.textSize];
    return [t(preset ? preset.name : 'Your own mix'), size && t(size)].filter(Boolean).join(' · ');
  },
    themeFields,
    h('label', { class: 'field', for: 'set-textSize' }, h('span', null, t('Text size')),
      pick('textSize', [['m', 'Normal'], ['l', 'Large'], ['xl', 'Extra large']])),
    h('label', { class: 'field', for: 'set-headings' }, h('span', null, t('Headings')),
      pick('headings', [['rounded', 'Rounded'], ['serif', 'Classic (serif)']])),
    h('label', { class: 'field', for: 'set-corners' }, h('span', null, t('Corners')),
      pick('corners', [['round', 'Round'], ['square', 'Square']])),
    h('label', { class: 'field', for: 'set-motion' }, h('span', null, t('Animations')),
      pick('motion', [['system', 'On (less if the device asks for it)'], ['off', 'Off']])),
    aidField,
    speakerField);

  const goalName = (n) => {
    const goal = GOALS.find((g) => g.value === n);
    return goal ? welcome.goalName(goal) : welcome.custom(goalCount(n));
  };
  const languageGroup = group('language', choice.title,
    () => choice.names[from] + (from === 'ar' ? ' ← ' : ' → ') + choice.names[lang.code],
    languageCards(ctx, { path: '/settings/language' }));
  languageGroup.lang = from;
  languageGroup.dir = from === 'ar' ? 'rtl' : 'ltr';
  const root = h('div', { class: 'settings-body', ...locale },
    storageBanner(ctx),
    voiceBanner(ctx),
    languageGroup,
    group('audio', 'Audio', () => {
      const now = store.getSettings();
      return [t('Speed {rate}', { rate: speed().toFixed(2) + '×' }), now.autoplay ? t('words play by themselves') : null, now.sounds === false ? t('sounds off') : null].filter(Boolean).join(' · ');
    },
      voicePicker('voice', lang.code, lang.code === 'ar' ? t('Standard Arabic voice') : t('{name} voice', { name }), lang.sampleSentence),
      lang.code === 'ar' ? voicePicker('voice-eg', 'ar-EG', t('Egyptian Arabic voice'), lang.byId('عاملايه')) : null,
      speech.ttsSupported() ? h('details', { class: 'voice-fixes' },
        h('summary', null, t('Find a more natural voice')),
        h('div', { class: 'hint' }, voiceInstallHelp(lang)),
        h('p', { class: 'hint' }, t('Try an Enhanced or Premium voice if available. Return here and choose Automatic or compare voices. Online voices send the text to their provider.'))) : null,
      h('label', { class: 'field', for: 'rate' }, h('span', null, t('{name} speed', { name }) + ' ', rateOut), rate),
      h('label', { class: 'field inline' }, autoplay, h('span', null, t('Play words automatically'))),
      h('label', { class: 'field inline' }, sounds, h('span', null, t('Sounds for right and wrong answers, combos and rewards'))),
      // The pack's own way of helping the voice (Ukrainian stress marks, Japanese kana): a switch to try.
      voiceOption ? [
        h('label', { class: 'field inline' },
          h('input', {
            type: 'checkbox', id: 'set-voiceOption', checked: s[voiceOption.setting] === true,
            onchange: (e) => {
              store.updateSettings({ [voiceOption.setting]: e.target.checked });
              ctx.applyDisplaySettings?.();
              if (voiceSample) ctx.say(voiceSample); // hear the difference at once
            },
          }),
          h('span', null, tx(voiceOption.label))),
        h('p', { class: 'hint' }, tx(voiceOption.hint), voiceSample ? ` ${tx('Listen with it on and off, and keep what sounds better.')}` : ''),
        voiceSample ? h('button', { type: 'button', class: 'btn small', id: 'voiceOption-listen', onclick: () => ctx.say(voiceSample) },
          icon('volume', 16), h('span', { lang: lang.code }, `“${voiceSample.tr}”`)) : null,
      ] : null,
      // The learner's own spellings for the voice (a word's page → "Voice says it wrong?"), to find and undo.
      ownSays.length ? h('details', { class: 'voice-fixes' },
        h('summary', null, tx('Your spellings for the voice ({0})', ownSays.length)),
        h('ul', { class: 'word-chips' }, ownSays.map(([w, text]) => h('li', null,
          h(w.id ? 'a' : 'span', w.id ? { href: `#/word/${encodeURIComponent(w.id)}` } : null, h('b', { lang: lang.code }, w.tr), ' → ', h('span', { lang: lang.code }, text))))),
        h('button', {
          type: 'button', class: 'btn small', id: 'voice-fixes-clear',
          onclick: async () => {
            if (!await askFirst(ctx, txn(ownSays.length, 'Go back to the course’s spelling for this word?', 'Go back to the course’s spelling for all {0} words?'), tx('Use the course’s spelling for all'))) return;
            for (const [, , id] of ownSays) store.setSay(lang.code, id, '');
            lang.setOwnSay(store.getSay(lang.code));
            ctx.toast(tx('The voice reads the course’s spellings again.'));
            ctx.rerender();
          },
        }, tx('Use the course’s spelling for all'))) : null,
      recognitionHint(ctx, t(speechDataHint()), welcome.unsupported)),
    group('game', 'Motivation', () => t(store.getSettings().gameOn ? 'Game features on' : 'Game features off'),
      h('label', { class: 'field inline' }, gameOn, h('span', null, t('Game features - XP, levels, weekly challenges, badges and celebrations'))),
      h('p', { class: 'hint' }, t('Daily goal, streaks and personal goals stay on either way.'))),
    displayCard,
    reminderCard,
    group('lessons', 'Lessons', () => {
      const now = store.getSettings();
      return [t('{goal} goal', { goal: goalName(now.dailyGoal) }), t(STUDY_MODES.find((m) => m.id === studyMode(now)).name)].join(' · ');
    },
      h('label', { class: 'field' }, h('span', null, t('Daily goal')),
        h('select', { class: 'select', onchange: (e) => store.updateSettings({ dailyGoal: Number(e.target.value) }) },
          GOALS.map((g) => h('option', { value: String(g.value), selected: g.value === s.dailyGoal },
            `${welcome.goalName(g)} - ${welcome.exercises(goalCount(g.value))} (${welcome.time(g)})`)))),
      h('label', { class: 'field inline' }, number('lessonSize', 3, 15), h('span', null, t('New words per lesson'))),
      h('label', { class: 'field inline' }, number('sessionSize', 5, 100), h('span', null, t('Max words per review session'))),
      h('label', { class: 'field', for: 'set-studyMode' }, h('span', null, t('Study mode')),
        h('select', { class: 'select', id: 'set-studyMode', onchange: (e) => { store.updateSettings({ studyMode: e.target.value }); ctx.rerender(); } },
          STUDY_MODES.map((m) => h('option', { value: m.id, selected: m.id === studyMode(s) }, `${m.emoji} ${t(m.name)}`)))),
      h('p', { class: 'hint' }, t(STUDY_MODES.find((m) => m.id === studyMode(s)).hint), ' ', t('Also on the Practice screen.')),
      h('label', { class: 'field inline' }, toggle('typing'), h('span', null, t('Typing questions'))),
      h('label', { class: 'field inline' }, toggle('speaking'), h('span', null, t('Speaking questions'))),
      h('p', { class: 'hint' }, tx('In reviews and Mixed practice. Switch typing off if you have no {0} keyboard, speaking off when you can’t talk - the words are then asked by choosing or as flashcards. Spelling and Speaking practice stay available when you pick them yourself.', courseName(lang))),
      h('label', { class: 'field inline' },
        h('input', { type: 'checkbox', id: 'set-autoNext', checked: s.autoNext === true, onchange: (e) => store.updateSettings({ autoNext: e.target.checked }) }),
        h('span', null, t('Go on by itself after a right answer'))),
      h('p', { class: 'hint' }, tx('In multiple-choice questions: the next one comes once the word has been said. A wrong answer always waits for you.')),
      h('label', { class: 'field' }, h('span', null, t('Flashcards show first')),
        h('select', { class: 'select', id: 'set-cardFront', onchange: (e) => store.updateSettings({ cardFront: e.target.value }) },
          h('option', { value: 'en', selected: s.cardFront !== 'word' }, t('The meaning - recall the word')),
          h('option', { value: 'word', selected: s.cardFront === 'word' }, t('The {name} word - recall what it means', { name }))))),
    group('data', 'Data and backup', () => t('Last full export: {when}', { when: agoText(store.lastBackup(), Date.now(), from) }),
      h('a', { class: 'btn primary', href: '#/sync' }, icon('repeat', 16), t('Sync between devices')),
      h('p', { class: 'hint' }, t('Copy your progress to another phone, tablet or computer - no account or server needed.')),
      h('p', { class: 'hint' }, t('A full backup includes all courses, settings, notes, pronunciation edits and personal texts. The file is unencrypted. Keep it private.')),
      backupLine,
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn', onclick: exportProgress }, t('Export progress')),
        h('button', { type: 'button', class: 'btn', onclick: () => fileInput.click() }, t('Import progress')),
        h('button', { type: 'button', class: 'btn', onclick: exportWords }, t('Export my words (CSV)')),
        h('button', { type: 'button', class: 'btn danger', onclick: reset }, t('Reset progress'))),
      h('p', { class: 'hint' }, tx('“Export my words” saves the {0} words you have started as a spreadsheet file (word, reading, meaning, example) - for printing or a flashcard program.', courseName(lang))),
      h('p', { class: 'hint' }, t('Reset clears only your {name} words and daily history; XP, badges and other languages stay.', { name })),
      fileInput),
    group('delete', 'Erase all data', null,
      h('p', { class: 'hint' }, t('Removes everything Verbuzo has stored on this device: all languages, XP, badges, goals, settings, the device id and the sync log - including the copy the app keeps in the phone’s own storage. Backups or sync codes you saved elsewhere aren’t touched.')),
      h('button', { type: 'button', class: 'btn danger', onclick: deleteAll }, t('Erase all data'))),
    group('about', 'About the lessons', null,
      h('p', { class: 'hint' }, t('Verbuzo’s words, phrases, grammar notes and texts were written and checked with AI help and automated tests. They haven’t been reviewed by native speakers yet - if a native speaker tells you something different, trust them.'))),
    h('p', { class: 'hint center' }, h('a', { href: 'support.html' }, t('Support')), ' · ', h('a', { href: 'privacy.html' }, t('Privacy policy'))),
  );
  showValues();
  for (const type of ['change', 'input', 'click']) root.addEventListener(type, () => setTimeout(showValues, 0));
  // #/settings/<group> opens that group and brings it into view.
  if (section) requestAnimationFrame(() => root.querySelector(`[data-group="${CSS.escape(section)}"]`)?.scrollIntoView({ block: 'start' }));
  return root;
}
