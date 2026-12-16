import { defaultLanguage, loadLanguage, meta } from './languages/index.js';
import * as store from './store.js';
import * as speech from './speech.js';
import { h, icon, toast, set, applyLooks, isComposingKey, topDialog } from './ui.js';
import { showPanel, hidePanel, panelOpen } from './panel.js';
import { initSfx } from './sfx.js';
import { glyph } from './components.js';
import { clearOldExports, nativePlatform, onBackButton, backAction, leaveApp, systemBars, hasPlugin, onAppPause, plugin } from './native.js';
import { bootDone, lateStart, mountShell, retryStorage, trackWelcomePresses } from './boot.js';
import { syncReminders, onReminderTap } from './reminders.js';
import { finishErasing } from './erase.js';
import { applyTheme } from './themes.js';
import welcome, { STEPS as WELCOME_STEPS } from './views/welcome.js';
import * as game from './game.js';
import { initCelebrations } from './celebrate.js';
import language from './views/language.js';

// Fixed stages let the simulator distinguish a slow start from a stuck intro.
// Keep profile content and identifiers out of the loading screen.
function startupPhase(name) {
  document.getElementById('boot')?.setAttribute('data-phase', name);
}

// The app can remain visible during an interruption. Returning must not turn
// the release of a held press into a new course, goal or completed setup.
let inputGeneration = 0;
let paused = false;
function interruptInput() { inputGeneration++; }
function pauseInput() { paused = true; interruptInput(); }
window.addEventListener('blur', interruptInput);
window.addEventListener('pagehide', interruptInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) interruptInput(); });
// A system overlay can cover a still-visible WebView. Ignore hardware
// shortcuts until focus and the app have both returned.
window.addEventListener('keydown', event => {
  if (isComposingKey(event) || (!paused && !document.hidden && document.hasFocus())) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
onAppPause(pauseInput);
if (hasPlugin('App')) {
  plugin('App').addListener('appStateChange', state => {
    if (state?.isActive === false) pauseInput();
    else if (state?.isActive === true) paused = false;
  }).catch(() => {});
}

// In the apps, progress (and with it the chosen language) may first have to be
// restored from native storage, so wait for that before anything reads settings.
startupPhase('storage');
while (!(await store.init())) await retryStorage();
if (store.erasurePending()) {
  startupPhase('erase');
  await finishErasing(store);
}
void clearOldExports();

// First launch: show the welcome screen. People who already have progress
// (e.g. from before onboarding existed, or an import) skip it.
if (!store.getSettings().onboarded) {
  if (store.hasAnyProgress()) store.updateSettings({ onboarded: true });
  else if (!location.hash || location.hash === '#/') history.replaceState(null, '', '#/welcome');
}

// The first choice needs only the four summaries. Direct links, returning
// learners and later onboarding steps still start with a complete course.
const savedCode = store.getSettings().lang;
const code = Object.hasOwn(meta, savedCode) ? savedCode : defaultLanguage;
// A failed module needs a full reload. Consume the retry on this entry
// only, so opening a Sync link later cannot finish an unrelated setup.
let syncFromWelcome = false;
if (history.state?.retryWelcomeSync === true) {
  syncFromWelcome = location.hash === '#/sync' && !store.getSettings().onboarded;
  const state = { ...history.state };
  delete state.retryWelcomeSync;
  try { history.replaceState(state, ''); } catch { /* history unavailable */ }
}
// Keep a retry or direct launch into Goal cancellable too.
let choosingCourse = syncFromWelcome ||
  (!store.getSettings().onboarded && ['#/welcome', '#/welcome/goal'].includes(location.hash));
if (!choosingCourse) startupPhase('course');
// A new learner needs the picker before any study screens. Start the course
// and its screens in parallel, then activate both only for the current visit.
const prepareCourse = code => Promise.all([loadLanguage(code), import('./study.js')]);
let study;
let lang = meta[code];
if (!choosingCourse) [lang, study] = await prepareCourse(code);
startupPhase('render');

function refreshOwnWords() {
  lang.setOwnWords(store.getOwnWords(lang.code));
  lang.setOwnSay(store.getSay(lang.code));
}
if (!choosingCourse) refreshOwnWords();

function applyCourseSettings(s) {
  const aid = { ja: s.aidJa, ar: s.aidAr }[lang.code];
  lang.readingAid = ['full', 'script', 'off'].includes(aid) ? aid : 'full';
  lang.speakAs?.(s.speakAs === 'f' ? 'f' : 'm');
  lang.voiceOption?.set(s[lang.voiceOption.setting] === true);
}

function applyDisplaySettings() {
  const s = store.getSettings();
  if (!choosingCourse) applyCourseSettings(s);
  document.documentElement.dataset.textSize = ['l', 'xl'].includes(s.textSize) ? s.textSize : 'm';
  applyLooks(s);
  applyTheme(s);
  systemBars(s.theme); // the phone's clock and battery icons, when the app's theme differs from the phone's
}
applyDisplaySettings();

// Study screens are ready before any route outside Welcome can open.
// Additional views import only a fixed module, never a path from the URL.
const studyView = name => (...args) => study[name](...args);

function onDemand(load) {
  let view;
  return (ctx, ...params) => {
    if (view) return view(ctx, ...params);
    // Cache the module even if this visit ends before its import finishes.
    return pendingView(load().then(module => { view = module.default; }));
  };
}

function pendingView(request, activateCourse) {
  const path = currentPath();
  const fromWelcome = !!activateCourse || syncFromWelcome;
  // On iPhone the first step has no browser Back button. Keep a way out
  // while the course is loading, even if the request never completes.
  const back = () => h('a', {
    href: '#/welcome', class: 'btn ghost',
    onclick: e => { e.preventDefault(); if (active()) ctx.replace('/welcome'); },
  }, 'Back to languages');
  const loading = h('p', { role: 'status', class: 'muted' }, 'Loading…');
  const pending = h('div', {
    class: fromWelcome ? 'view welcome' : 'view', dataset: { loadingView: '' },
  }, fromWelcome ? h('div', { class: 'summary' }, loading, back()) : loading);
  if (fromWelcome) protectWelcome(pending);
  // Coming back to the same address after navigation is a different visit.
  const active = () => pending.isConnected && currentPath() === path &&
    !panelOpen() && !store.erasurePending();
  const retry = () => {
    if (!active()) return;
    if (syncFromWelcome && path === 'sync') {
      try { history.replaceState({ ...history.state, retryWelcomeSync: true }, ''); }
      catch { /* Reload safely even when the browser cannot remember the shortcut. */ }
    }
    location.reload();
  };
  request.then(result => {
    if (!active()) return;
    activateCourse?.(result);
    render();
  }, () => {
    if (!active()) return;
    // Browsers can cache a failed module import for the document's lifetime.
    set(pending, h('div', { class: 'summary' },
      h('h2', { role: 'alert' }, 'This screen couldn’t load'),
      h('button', { type: 'button', class: 'btn primary', onclick: retry }, 'Reload screen'),
      fromWelcome ? back() : h('a', { href: '#/' }, 'Back home')));
    finishStartup();
  });
  return pending;
}

const ROUTES = {
  '': studyView('home'),
  learn: onDemand(() => import('./views/learn.js')),
  review: studyView('review'),
  practice: studyView('practice'),
  speak: onDemand(() => import('./views/pronounce.js')),
  progress: studyView('progress'),
  settings: studyView('settings'),
  word: onDemand(() => import('./views/word.js')),
  welcome,
  known: onDemand(() => import('./views/known.js')),
  mywords: onDemand(() => import('./views/mywords.js')),
  help: onDemand(() => import('./views/help.js')),
  language,
  journey: studyView('journey'),
  sync: onDemand(() => import('./views/sync.js')),
  grammar: onDemand(() => import('./views/grammar.js')),
  read: onDemand(() => import('./views/read.js')),
  topic: onDemand(() => import('./views/topic.js')),
  phrases: onDemand(() => import('./views/phrases.js')),
  search: onDemand(() => import('./views/search.js')),
  me: studyView('me'),
  numbers: onDemand(() => import('./views/numbers.js')),
  placement: onDemand(() => import('./views/placement.js')),
};

// Main navigation: Home (today), Learn (topics, grammar, texts), Practice
// (reviews, quick rounds, speaking), Phrasebook, Me (progress, goals, settings).
const TABS = [
  { id: '', label: 'Home', icon: 'home' },
  { id: 'learn', label: 'Learn', icon: 'book' },
  { id: 'practice', label: 'Practice', icon: 'repeat', badge: true },
  { id: 'phrases', label: 'Phrasebook', icon: 'chat' },
  { id: 'me', label: 'Me', icon: 'user', dot: true },
];
// The tab each screen belongs to (a screen with no entry is its own tab).
const TAB_OF = {
  topic: 'learn', grammar: 'learn', read: 'learn', known: 'learn', word: 'learn', placement: 'learn', mywords: 'learn',
  review: 'practice', speak: 'practice', numbers: 'practice',
  progress: 'me', journey: 'me', settings: 'me', sync: 'me', language: 'me', help: 'me',
  search: null, welcome: null,
};
// Detail screens opened from many places: they light up the tab of the screen
// they were opened from (a word from the phrasebook, Already learned from Me…).
const INHERIT_TAB = new Set(['word', 'known', 'search', 'sync', 'language']);

let cleanups = [];
let flushSearch = null;
let lastView = null; // the route name rendered last; null before the first render

const ctx = {
  get lang() { return lang; },
  store,
  speech,
  get settings() { return store.getSettings(); },
  // Speaks an entry, a display string or { text, lang } through the pack
  // (lang.speech: say.js overrides, Arabic pausal forms, Egyptian voices).
  // With no voice for the language it stays silent and says why (not for autoplay).
  say(target, { slow = false, auto = false } = {}) {
    const s = store.getSettings();
    return speech.sayFor(lang, target, { slow, rate: store.speechRate(lang.code), voices: s.voices, onNoVoice: auto ? null : toast });
  },
  go(path) {
    syncFromWelcome = path === '/sync' && lastView === 'welcome' && !store.getSettings().onboarded;
    location.hash = path;
  },
  /** Show `path` in place of the current screen, without a new history entry (e.g. a section of Learn). */
  replace(path) {
    history.replaceState(history.state, '', `#${path}`);
    render();
  },
  /** Change the address of the current screen without re-rendering it (a search query typed in). */
  setPath(path) {
    history.replaceState(history.state, '', `#${path}`);
    const entry = stack[here];
    if (entry) { entry.path = path.replace(/^\/?/, ''); saveStack(); }
  },
  // Search and Phrasebook stay mounted under Settings. Commit a pending
  // query to its own Back entry before the panel opens, without writing
  // history on every keystroke or letting a timer rewrite a newer route.
  bindSearchPath(path) {
    let owned = location.hash;
    const commit = () => {
      if (flushSearch !== commit || location.hash !== owned) return;
      const next = path();
      if (owned === `#${next}`) return;
      ctx.setPath(next);
      owned = location.hash;
    };
    flushSearch = commit;
    ctx.onCleanup(() => { if (flushSearch === commit) flushSearch = null; });
    return commit;
  },
  /** The screen the learner came from, for back links: { href, title }, or null. */
  previous() {
    const p = stack[here - 1];
    if (!p || p.lang !== lang.code || p.session || p.path === currentPath()) return null;
    return { href: `#/${p.path}`, title: p.title };
  },
  onCleanup(fn) { cleanups.push(fn); },
  toast,
  rerender: () => render(),
  game,
  inSession: false,
};

function languagePill() {
  return h('a', { class: 'lang-pill', href: '#/language', title: `Learning ${lang.name} - change language` },
    h('span', { 'aria-hidden': 'true' }, lang.flag), ' ', h('span', { lang: lang.code }, lang.nativeName));
}

function shell() {
  const tabbar = h('nav', { class: 'tabbar', 'aria-label': 'Main' },
    TABS.map((t) => h('a', { href: `#/${t.id}`, dataset: { tab: t.id } },
      glyph(t.icon, 22), h('span', null, t.label),
      t.badge ? h('i', { class: 'tab-badge', hidden: true }) : null,
      t.dot ? h('i', { class: 'tab-dot', hidden: true, title: 'New badges' }) : null)));

  mountShell(
    h('a', {
      href: '#/', class: 'skip-link',
      onclick: (e) => { e.preventDefault(); document.getElementById('view').focus(); },
    }, 'Skip to content'),
    h('header', { class: 'topbar' },
      h('a', { href: '#/', class: 'brand', 'aria-label': 'Verbuzo home' },
        h('img', { src: 'icons/icon.svg', alt: '', width: 28, height: 28 }), h('span', { class: 'brand-name' }, 'Verbuzo')),
      languagePill(),
      h('a', { href: '#/search', class: 'icon-btn top-search', 'aria-label': 'Search words, phrases and lessons' }, icon('search')),
      h('a', { href: '#/settings', class: 'icon-btn top-settings', 'aria-label': 'Settings',
        onclick: () => flushSearch?.() }, icon('settings'))),
    h('main', { id: 'view', tabindex: '-1' }),
    // Tells screen readers which screen they're on when no heading is read out.
    h('p', { id: 'announcer', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true', style: VISUALLY_HIDDEN }),
    tabbar,
  );
  keepFocusInView(document.getElementById('view'));
}

const VISUALLY_HIDDEN = {
  position: 'absolute', width: '1px', height: '1px', margin: '-1px', padding: '0',
  overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap', border: '0',
};

let announceTimer;
function announce(text) {
  const el = document.getElementById('announcer');
  if (!el) return;
  // Clear first so the same text (e.g. opening Review twice) is read again.
  el.textContent = '';
  clearTimeout(announceTimer);
  if (text) announceTimer = setTimeout(() => { el.textContent = text; }, 100);
}

/** Focus an element without scrolling; headings get tabindex=-1 so they can take focus. */
function focusQuietly(el) {
  if (!el.matches('a[href], button, input, select, textarea, [tabindex]')) el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

// A control's identity, to find it again after the same screen re-renders
// (e.g. the daily-goal menu on Journey): tag, label and position among
// controls with the same tag and label.
const CONTROLS = 'a[href], button, input, select, textarea';
const controlLabel = (el) => el.getAttribute('aria-label') || el.getAttribute('name') || el.textContent.trim();
function controlKey(main, el) {
  if (!el?.matches?.(CONTROLS) || !main.contains(el)) return null;
  const label = controlLabel(el);
  const same = [...main.querySelectorAll(el.tagName)].filter((c) => controlLabel(c) === label);
  return { tag: el.tagName, label, index: same.indexOf(el) };
}
function findControl(main, key) {
  if (!key) return null;
  return [...main.querySelectorAll(key.tag)].filter((c) => controlLabel(c) === key.label)[key.index] || null;
}

/**
 * After the view is replaced, focus would fall back to <body>: keyboard users
 * lose their place and screen readers say nothing about the new screen. Put
 * focus back on the same control when the same screen re-rendered and still
 * has it, otherwise on the new screen's main heading (or the view itself), and
 * announce the screen's name when no h1 is there to be read out.
 */
function focusView(main, { restoreKey, title }) {
  const same = findControl(main, restoreKey);
  if (same) { same.focus({ preventScroll: true }); return; }
  const target = main.querySelector('h1') || main.querySelector('h2, .kicker') || main;
  focusQuietly(target);
  announce(target.tagName === 'H1' ? '' : title);
}

/**
 * Content replaced inside the view (the next exercise of a session, a
 * lesson's summary, the next ear-training pair…) can take the focused button
 * with it. When that happens, focus the heading of the content that replaced
 * it. Exercises that focus their own input (typing) do so a moment later and
 * win. Nothing happens if focus is still somewhere, or the new content has no
 * heading (browsers then continue Tab from where the old element was).
 */
function keepFocusInView(main) {
  let last = null;
  document.addEventListener('focusin', (e) => { last = e.target; });
  new MutationObserver((records) => {
    const active = document.activeElement;
    if (!last || last.isConnected || (active && active !== document.body)) return;
    const lost = last;
    last = null;
    const rec = records.find((r) => [...r.removedNodes].some((n) => n === lost || n.contains?.(lost)));
    const box = rec?.target;
    if (!box?.isConnected || !main.contains(box) || box === main) return;
    const heading = box.querySelector('h1, h2, h3, .kicker');
    if (heading) focusQuietly(heading);
  }).observe(main, { childList: true, subtree: true });
}

function parse() {
  const raw = location.hash.replace(/^#\/?/, '');
  try {
    const [name, ...params] = raw.split('/').map(decodeURIComponent);
    if (Object.hasOwn(ROUTES, name)) return { name, params };
  } catch { /* Incomplete percent escapes in a bookmark. */ }
  return { name: ctx.settings.onboarded ? '' : 'welcome', params: [] };
}

// ---------- Where the learner came from ----------
// Every history entry the app shows gets an index (history.state.lisanIdx)
// and a record { path, title, tab, lang, session }. The record of the entry
// before the current one is the screen back links return to (history.back()
// lands exactly there), and the tab detail screens inherit. Kept for the tab
// (sessionStorage), so it survives a reload.
const STACK_KEY = 'lisan:navstack';
let stack = {}; // history index → record (only the last few dozen are kept)
try { stack = JSON.parse(sessionStorage.getItem(STACK_KEY) || '{}'); } catch { /* none */ }
if (!stack || typeof stack !== 'object' || Array.isArray(stack)) stack = {};
let here = -1;
const currentPath = () => location.hash.replace(/^#\/?/, '');
function saveStack() {
  for (const k of Object.keys(stack)) if (Number(k) < here - 40) delete stack[k];
  try { sessionStorage.setItem(STACK_KEY, JSON.stringify(stack)); } catch { /* not kept */ }
}
/** Screens that run a lesson, review or round: going back to one would start it again. */
const isSession = (name, params) => name === 'review' || (name === 'learn' && !!params[0] && params[0] !== 'g')
  || (name === 'practice' && !!params[0]) || name === 'welcome' || (name === 'placement' && params[0] === 'go');

/**
 * Move `here` to the history entry being shown and return its record from
 * before (null for a new entry). A new entry follows the current one, and
 * any entries after it (forward history) are gone.
 */
function enter() {
  let idx = history.state?.lisanIdx;
  if (!Number.isInteger(idx) || idx < 0) {
    idx = here + 1;
    try { history.replaceState({ ...(history.state || {}), lisanIdx: idx }, ''); } catch { /* keep going */ }
    for (const k of Object.keys(stack)) if (Number(k) >= idx) delete stack[k];
  }
  here = idx;
  const old = stack[idx];
  return old && old.path === currentPath() && old.lang === lang.code ? old : null;
}

function track(name, params, title, tab) {
  stack[here] = { path: currentPath(), title, tab, lang: lang.code, session: isSession(name, params) };
  saveStack();
}

function titleOf(name, params) {
  switch (name) {
    case '': return 'Home';
    case 'learn': {
      const cat = params[0] !== 'g' && lang.categories.find((c) => c.id === params[0]);
      return cat ? `Lesson: ${cat.name}` : 'Learn';
    }
    case 'topic': return lang.categories.find((c) => c.id === params[0])?.name || 'Topic';
    case 'word': return lang.byId(params[0])?.tr || 'Word';
    case 'journey': return ctx.settings.gameOn ? 'Journey' : 'Goals';
    case 'grammar': return params[0] ? (lang.grammar || []).find((l) => l.id === params[0])?.title || 'Grammar' : 'Grammar';
    default: return {
      review: 'Review', practice: 'Practice', speak: 'Speak', progress: 'Progress', settings: 'Settings', welcome: 'Welcome',
      known: 'Already learned', mywords: 'My words', help: 'Tips', language: 'Languages', sync: 'Sync', read: 'Read & Listen', phrases: 'Phrasebook', search: 'Search', me: 'Me', numbers: 'Numbers', placement: 'Placement check',
    }[name];
  }
}

// ---------- Settings: a side panel over the current screen ----------
// #/settings[/<group>] opens the panel (js/panel.js) over whatever screen was
// showing; any other address closes it and shows that screen. On a fresh start
// at #/settings, Home is drawn underneath first.
let returnFocus = null;
function leaveSettings() {
  if (parse().name !== 'settings') { hidePanel(); return; }
  if (stack[here - 1]) history.back();
  else location.replace('#/');
}
function openSettings(params) {
  enter();
  const tab = document.querySelector('.tabbar a.active')?.dataset.tab ?? null;
  track('settings', params, 'Settings', tab);
  showPanel({ title: 'Settings', build: () => ROUTES.settings(ctx, params[0] || ''), onClose: leaveSettings });
  const settingsBtn = document.querySelector('.top-settings');
  if (settingsBtn) settingsBtn.setAttribute('aria-expanded', 'true');
}

function render() {
  if (store.erasurePending()) return;
  const main = document.getElementById('view');
  const { name, params } = parse();
  if (name !== 'sync') syncFromWelcome = false;
  // Continue has committed the choice. Reuse the shell and storage check,
  // including when going back from Goal to choose a different course.
  const selected = store.getSettings().lang;
  if (name === 'welcome' && selected !== lang.code && Object.hasOwn(meta, selected)) {
    lang = meta[selected];
    choosingCourse = true;
    document.querySelector('.lang-pill').replaceWith(languagePill());
    planReminders();
  }
  if (choosingCourse && (name !== 'welcome' || WELCOME_STEPS.indexOf(params[0]) > 0)) {
    const pending = pendingView(prepareCourse(lang.code), course => {
      [lang, study] = course;
      choosingCourse = false;
      refreshOwnWords();
      applyCourseSettings(store.getSettings());
    });
    set(main, pending);
    document.body.classList.add('bare');
    focusQuietly(main);
    finishStartup();
    return;
  }
  if (name === 'settings') {
    if (lastView === null) {
      // Nothing underneath yet: Home first, then the panel as the next entry.
      const path = currentPath();
      history.replaceState(null, '', '#/');
      render();
      location.hash = `#/${path}`;
      return;
    }
    openSettings(params);
    return;
  }
  // Leaving the panel for the screen it covered: draw that screen again (a
  // setting may have changed it) where it was scrolled, and give focus back.
  let keepScroll = null;
  if (panelOpen()) {
    if (name === lastView) keepScroll = window.scrollY;
    returnFocus = hidePanel();
    document.querySelector('.top-settings')?.removeAttribute('aria-expanded');
  }
  // The screen this one was opened from, and this entry's record if it was shown before.
  const from = stack[here]?.lang === lang.code ? stack[here] : null;
  const before = enter();
  // The same screen again (rerender(), a sub-tab, a menu that changes the
  // address): remember the focused control to put focus back on it.
  // Consecutive Welcome steps share Back and Continue. Treat each new
  // step as a new screen so its heading receives focus exactly once.
  const newStep = name === 'welcome' && from?.path !== currentPath();
  const restoreKey = name === lastView && !newStep ? controlKey(main, document.activeElement) : null;
  cleanups.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
  cleanups = [];
  speech.cancelSpeech();

  // Keyboard users may have moved to the toolbar during a slow import.
  const focus = document.activeElement;
  const keepFocus = name === lastView && main.firstElementChild?.hasAttribute('data-loading-view') &&
    focus && focus !== document.body && !main.contains(focus);
  let el;
  try {
    el = ROUTES[name](ctx, ...params);
  } catch (err) {
    console.error(err);
    el = h('div', { class: 'view' }, h('div', { class: 'summary' },
      h('h2', null, 'Something went wrong'), h('p', { class: 'muted' }, String(err.message || err)),
      h('a', { class: 'btn primary', href: '#/' }, 'Back home')));
  }
  // A screen that is new (not the same one drawn again) comes in with a short
  // animation (css/styles.css "Motion"); a rerender stays still.
  const waiting = el?.hasAttribute?.('data-loading-view');
  const arriving = name !== lastView || main.firstElementChild?.hasAttribute('data-loading-view');
  if (arriving && !waiting && (started || !lateStart(performance.now()))) el?.classList?.add('enter');
  if (name === 'welcome' && el?.classList?.contains('welcome')) protectWelcome(el);
  set(main, el);
  // Choosing sync can still be cancelled during either import. Only
  // complete onboarding once the actual sync form is available.
  if (syncFromWelcome && el?.classList?.contains('sync')) {
    syncFromWelcome = false;
    store.updateSettings({ onboarded: true });
  }
  document.body.classList.toggle('bare', name === 'welcome');

  const staticTab = Object.hasOwn(TAB_OF, name) ? TAB_OF[name] : name;
  const inherited = before ? before.tab : from?.tab;
  const tab = INHERIT_TAB.has(name) ? inherited ?? staticTab : staticTab;
  document.querySelectorAll('.tabbar a').forEach((a) => {
    const active = a.dataset.tab === tab;
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const searchBtn = document.querySelector('.top-search');
  if (searchBtn) { if (name === 'search') searchBtn.setAttribute('aria-current', 'page'); else searchBtn.removeAttribute('aria-current'); }
  const dot = document.querySelector('.tab-dot');
  if (dot) dot.hidden = !ctx.settings.gameOn || game.unseenCount() === 0;
  // Welcome hides the tab bar and its badge. Avoid scanning the course there.
  const due = name === 'welcome' ? 0 : study.dueWords(ctx).length;
  const badge = document.querySelector('.tab-badge');
  if (badge) {
    badge.hidden = due === 0;
    badge.textContent = due > 99 ? '99+' : String(due);
    badge.title = `${due} to review`;
  }
  const title = titleOf(name, params);
  track(name, params, title || 'Verbuzo', tab);
  document.title = title ? `${title} · Verbuzo ${lang.name}` : `Verbuzo · ${lang.name}`;
  if (!keepFocus) window.scrollTo(0, keepScroll ?? 0);
  // On first load the browser (or screen reader) starts at the top by itself.
  if (lastView !== null && !keepFocus) focusView(main, { restoreKey, title: title || 'Verbuzo' });
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
  const openingStep = lastView === null && name === 'welcome' && params[0];
  lastView = name;
  if (!waiting) finishStartup();
  if (openingStep) {
    // A retry can reload directly into Goal. Wait for
    // mountShell to release the intro lock, and respect any user focus.
    const heading = el.querySelector('h1');
    queueMicrotask(() => {
      if (heading?.isConnected && document.activeElement === document.body) focusQuietly(heading);
    });
  }
}

// Android's back button / gesture: close an open dialog first, otherwise go
// back a screen; only the home screen (or the welcome screen) leaves the app.
// In a lesson that would lose answers, it first asks "Leave this lesson?",
// like the lesson's ✕.
function onBack({ canGoBack }) {
  if (paused || document.hidden || !document.hasFocus() || store.erasurePending()) return;
  const dialog = topDialog();
  const { name, params } = parse();
  if (choosingCourse && name !== 'welcome' && !dialog) { ctx.replace('/welcome'); return; }
  // Welcome steps 2-4: back means the previous step, not leaving the app.
  const step = name === 'welcome' && !dialog ? WELCOME_STEPS.indexOf(params[0]) : -1;
  if (step > 0) { location.replace(`#/welcome${step > 1 ? `/${WELCOME_STEPS[step - 1]}` : ''}`); return; }
  const action = backAction({ dialogOpen: !!dialog, atRoot: name === '' || name === 'welcome', canGoBack });
  const leave = () => { if (action === 'back') history.back(); else location.hash = '#/'; };
  if (action === 'close-dialog') dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  else if ((action === 'back' || action === 'home') && study?.sessionBack(leave)) { /* asked first */ }
  else if (action === 'back') history.back();
  else if (action === 'home') location.hash = '#/';
  else { speech.cancelSpeech(); leaveApp(); }
}

function protectWelcome(view) {
  const path = currentPath();
  // A fresh tap can restore window focus between pointerdown and click.
  const visible = () => view.isConnected && path === currentPath() && !paused &&
    !document.hidden && !document.getElementById('boot');
  const active = () => visible() && document.hasFocus();
  const block = event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const validPress = trackWelcomePresses(view, () => visible() ? inputGeneration : null);
  let space;
  view.addEventListener('keydown', event => {
    if (isComposingKey(event) || !['Enter', ' '].includes(event.key)) return;
    if (event.repeat || !active()) return block(event);
    if (event.key === ' ') space = inputGeneration;
  }, true);
  view.addEventListener('keyup', event => {
    if (event.key !== ' ' || isComposingKey(event)) return;
    if (space !== inputGeneration || !active()) block(event);
    space = undefined;
  }, true);
  view.addEventListener('click', event => {
    if (!validPress(event) || !active()) block(event);
  }, true);
}

// A paired watch can ask to show one menu. The native bridge validates its
// sender. The DOM event carries no URL or authority to start a study round.
function watchPractice(event) {
  const request = event.detail;
  if (!event.cancelable || event.defaultPrevented || request?.action !== 'practice' ||
      request.value !== 0 || Object.keys(request).length !== 2) return;
  if (document.visibilityState !== 'visible' || !document.hasFocus() ||
      !ctx.settings.onboarded || store.erasurePending() || speech.nativeAudioBusy()) return;

  // Only navigate from idle tab roots. Block the gap between a new address
  // and its render, so a simultaneous tap on a lesson always wins.
  const path = currentPath();
  if (stack[here]?.path !== path || !['', 'practice', 'me'].includes(path) && !path.startsWith('learn/g/')) return;
  if (ctx.inSession || panelOpen() || document.querySelector(
    '#boot, #view [data-loading-view], dialog[open], [role="dialog"], [role="alertdialog"], ' +
    '.recall-card[data-recall="active"], .recall-card:not([data-recall]):focus-within',
  ) || document.activeElement?.matches('input, textarea, select, [contenteditable]')) return;
  if (path !== 'practice') {
    // Finish in this dispatch. A queued hashchange could replace a new
    // lesson after the phone had already acknowledged the request.
    history.pushState(null, '', '#/practice');
    render();
  }
  if (document.querySelector('#view .practice-modes')) event.preventDefault();
}

function listenForWatchPractice() {
  // A press on the phone owns the screen before its click changes the
  // address. Safari does not always focus the link or button on touch.
  const held = new Set();
  window.addEventListener('pointerdown', e => held.add(e.pointerId), true);
  for (const name of ['pointerup', 'pointercancel']) {
    window.addEventListener(name, e => held.delete(e.pointerId), true);
  }
  window.addEventListener('keydown', e => {
    if (isComposingKey(e)) return;
    if (e.key === 'Enter' || e.key === ' ') held.add(e.key);
  }, true);
  window.addEventListener('keyup', e => held.delete(e.key), true);
  // A system interruption can swallow the release event.
  window.addEventListener('blur', () => held.clear());
  document.addEventListener('visibilitychange', () => held.clear());
  window.addEventListener('watch-quick-action', event => {
    if (!held.size) watchPractice(event);
  });
}

initCelebrations(ctx);
initSfx({ isOn: () => store.getSettings().sounds !== false, isSpeaking: () => typeof speechSynthesis !== 'undefined' && !!speechSynthesis.speaking });
window.addEventListener('lisan:goal-reached', (e) => game.goalMet(e.detail?.lang || lang.code));

// Daily reminders (apps only): re-planned at start, when settings change and
// when today's goal is met, so each message says what is really waiting.
function planReminders() {
  const cards = Object.values(store.getCards(lang.code));
  return syncReminders({
    settings: store.getSettings(),
    langName: lang.name,
    dueAt: (t) => cards.filter((c) => c.due <= t).length,
    streak: store.streak(lang.code),
    goalMetToday: store.getDay(lang.code).goalMet,
  });
}
ctx.planReminders = planReminders;
ctx.applyDisplaySettings = applyDisplaySettings;
ctx.refreshOwnWords = refreshOwnWords;

// Achievements such as "learn a topic in every language" need numbers from
// the other languages' packs. They are remembered per device; load a pack only
// when its numbers are missing (first run after an update, a sync, an import).
async function summariseLanguages({ fresh = false } = {}) {
  if (fresh) game.forgetSummaries();
  const codes = game.languagesToSummarise();
  if (!codes.length) return;
  try {
    await Promise.all(codes.map(loadLanguage));
    game.refresh(lang.code);
  } catch (e) { console.error(e); }
}
ctx.summariseLanguages = summariseLanguages;
window.addEventListener('lisan:goal-reached', planReminders);
onReminderTap((route) => ctx.go(route));
window.addEventListener('lisan:activity', (e) => game.checkRepair(e.detail?.lang || lang.code));
// Show the dot on the Me tab when something is unlocked.
game.onReward((r) => {
  if (r.kind === 'achievement' && ctx.settings.gameOn) document.querySelector('.tab-dot')?.removeAttribute('hidden');
});

// A direct link (including a restored saved phrase list) may need a module.
// Leave the intro in place until a screen or its recovery controls are ready.
let started = false;
function finishStartup() {
  if (started) return;
  started = true;
  startupPhase('handoff');
  bootDone(ctx);
  if (nativePlatform() === 'ios') listenForWatchPractice();
  planReminders();
  (window.requestIdleCallback || ((fn) => setTimeout(fn, 2000)))(() => summariseLanguages());
}

shell();
window.addEventListener('hashchange', render);
onBackButton(onBack);
render();
