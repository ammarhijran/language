import { tx, loadMoreLabels } from './moreLabels.js';
import { useLabels } from './labels.js';
// Start-up helpers: hand over from the loading screen in index.html, then
// (website only) the service worker with its "Update ready" prompt, a request
// for persistent storage, and a warning when progress can't be saved.
import { h, icon, platform } from './ui.js';
import { isNative } from './native.js';

const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1500));

/**
 * An iPhone enlarges the page when a field with letters under 16 px is tapped, until they have 16, and
 * leaves it so until the phone is turned: by 9.5 percent for a sync code, by 1.5 for a word of one's own
 * (measured in 1.0.0 on 402 points). The right edge of every page was then off the screen. A largest scale
 * of 1 stops that. On the website two fingers still enlarge the page: Safari does not keep them to the
 * limit. Android does, and enlarges nothing by itself, so its page is left alone.
 */
export function keepPageSize(meta, system = platform()) {
  if (system === 'ios' && meta && !/maximum-scale/.test(meta.content)) meta.content += ', maximum-scale=1';
}

/**
 * How much the phone itself enlarges the letters of the page. Android does it by its own text size and tells the
 * page nothing: a length of 10rem stays as it is, the letters grow (measured: 1.5 at its largest). An iPhone
 * leaves the page alone. For the tab names, which share the width of the screen (css/nav.css).
 */
export function textZoom(doc = document, style = getComputedStyle) {
  const probe = doc.createElement('i');
  probe.style.cssText = 'position:absolute;visibility:hidden;width:10rem';
  doc.body.append(probe);
  const rem = probe.getBoundingClientRect().width / 10;
  probe.remove();
  const zoom = parseFloat(style(doc.documentElement).fontSize) / rem;
  return zoom > 0 && Number.isFinite(zoom) ? Math.round(zoom * 1000) / 1000 : 1;
}

/**
 * While the phone's keyboard is open the five tabs would stand above it and take a quarter of what is left
 * to see, over the form that is being filled in. They step aside (body.typing, css/nav.css) while a text field
 * has the focus and the visible height is well under the tallest one seen at this width. Closing the keyboard
 * brings them back, also on Android, where the field keeps the focus then.
 */
export function tabsAsideWhileTyping(body, view = window.visualViewport, active = () => document.activeElement) {
  if (!view?.addEventListener) return;
  let width = 0, tallest = 0;
  const look = () => {
    if (Math.abs(view.width - width) > 1) { width = view.width; tallest = 0; } // turned, or enlarged with two fingers
    tallest = Math.max(tallest, view.height);
    const field = !!active()?.matches?.('input, textarea');
    body.classList.toggle('typing', field && tallest - view.height > 120);
  };
  view.addEventListener('resize', look);
  look();
}

// ---------- A new day ----------

/**
 * Calls `change` when another day has begun: at midnight while the app is on the screen, and when it comes back to the
 * front, because a phone keeps it asleep overnight, and its timers with it. Midnight is taken from the calendar, so a
 * day of 23 or 25 hours ends there too. Nothing is said while the page is hidden. `resumed` passes on the apps' own
 * event, for a return of which the page is told nothing.
 */
export function watchDay(change, { page = window, doc = document, resumed = () => {} } = {}) {
  let day = new Date().toDateString(), midnight;
  const look = () => {
    clearTimeout(midnight);
    if (doc.hidden) return;
    const now = new Date();
    midnight = setTimeout(look, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now + 50);
    if (now.toDateString() === day) return;
    day = now.toDateString();
    change();
  };
  page.addEventListener('focus', look);
  page.addEventListener('pageshow', look);
  doc.addEventListener('visibilitychange', look);
  resumed(look);
  look();
}

// ---------- A second touch ----------

/** A touch this soon after another on the same spot belongs to it, in ms. An iPhone calls it a double tap up to 350. */
export const SO_SOON = 400;
/** Android's own limit for a double tap. Touches that follow each other faster go on being one, however many there are. */
export const DOUBLE_TAP = 300;
/** So long after a finger was lifted nobody has seen what came up, let alone read it. A slow, heavy press uses up the other two by itself. */
export const LIFTED = 200;
/** How far apart two touches on one spot can lie, in points. */
export const SAME_SPOT = 24;

/** What a touch works on. The words of a switch are its label, and the browser touches the switch for them. */
const controlOf = (target) => {
  const it = target.closest?.('button, a, input, select, textarea, summary, label') || target;
  return (it.tagName === 'LABEL' && it.control) || it;
};
const wordsOn = (el) => el.getAttribute?.('aria-label') || el.textContent;
const placeOf = (el) => { const box = el.getBoundingClientRect(); return [box.left, box.top]; };
/** The controls at a touch and right beside it, each with its place. */
function around(x, y, look) {
  const seen = new Map();
  for (const by of [0, SAME_SPOT / 2, -SAME_SPOT / 2, SAME_SPOT, -SAME_SPOT]) {
    for (const el of [look(x + by, y), look(x, y + by)]) if (el) seen.set(controlOf(el), placeOf(controlOf(el)));
  }
  return seen;
}

/**
 * A quick second touch does not reach what only came up under the finger with the first. People touch twice: out of
 * habit, with an unsteady hand, or because nothing seemed to happen. The second touch on "Show answer" rated the card
 * before its answer had been read, and on "Next word" it skipped a word (1.0.0; found on 28 December 2026). So a quick
 * touch on the same spot is only taken by the control that took the first: a switch goes back to where it was, an
 * arrow goes two steps. A neighbour that stood there before the first touch and has not moved is meant: two small keys
 * typed quickly are two letters.
 *
 * A lesson has to stay quick. Someone who leafs through words they know touches "Next word" three times a second: a new
 * button with the same words is held back only for as long as a double tap lasts.
 *
 * What counts is when the finger came down and when it was lifted, not when the app got round to it: on a busy phone
 * the second touch waits until the first has been dealt with, and would look like a late one.
 */
export function noStrayTouch(page = window, look = (x, y) => document.elementFromPoint(x, y)) {
  let first = null, down = null, up = null;
  page.addEventListener('pointerdown', (e) => { down = e.timeStamp; up = null; }, true);
  page.addEventListener('pointerup', (e) => { up = e.timeStamp; }, true);
  page.addEventListener('pointercancel', () => { down = up = null; }, true); // it became a scroll: no click will come
  page.addEventListener('click', (e) => {
    if (!e.detail) return; // a key that presses a button, and a script, have no place
    const next = { on: controlOf(e.target), x: e.clientX, y: e.clientY, at: down ?? e.timeStamp, up: up ?? e.timeStamp };
    down = up = null; // a click that comes without a finger has its own time
    const again = first && wordsOn(first.on) === wordsOn(next.on);
    const stray = first && first.on !== next.on && Math.hypot(next.x - first.x, next.y - first.y) < SAME_SPOT
      && (next.at - first.at < (again ? DOUBLE_TAP : SO_SOON) || next.at - first.up < LIFTED)
      && !first.near.get(next.on)?.every((at, i) => Math.abs(at - placeOf(next.on)[i]) < 4);
    if (!stray) { first = next; first.near = around(next.x, next.y, look); return; }
    if (!again) { first.at = Math.max(first.at, next.at - (SO_SOON - DOUBLE_TAP)); first.up = next.up; }
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true); // before anything in the page hears of it
}

// ---------- The start screen ----------
// The loading screen in index.html is also the start screen ("intro"): the
// icon's V on violet, then the name. Once the first screen is on
// it hands over after a short beat, so a fast start still shows the whole
// moment (about a second from launch, never more than loading plus that
// beat). After three seconds the entrance has already played. Show the
// first usable view immediately. A deep link or a tap skips the wait.
export const INTRO_MS = 700; // from the start of the page: the entrance plays out
export const INTRO_BEAT_MS = 150; // brief pause on a normal start
const LATE_START_MS = 3000;

/** How long to keep the start screen once the app is ready, `now` ms after the page started. */
export function introWait(now, { deepLink = false, skipped = false } = {}) {
  if (deepLink || skipped || now >= LATE_START_MS) return 0;
  return Math.max(INTRO_BEAT_MS, INTRO_MS - now);
}

/** An address that asks for a particular screen, not the app's own start. */
export const isDeepLink = (hash) => !!hash && !/^#?\/?(welcome)?$/.test(hash);

let skipped = false;
const bootEl = typeof document !== 'undefined' ? document.getElementById('boot') : null;
bootEl?.addEventListener('click', (e) => { if (!e.target.closest?.('button')) { skipped = true; if (window.__lisanBooted) leaveIntro(bootEl); } });

/** Hand over: the start screen fades (and, with motion on, its mark lifts a little), then goes. */
function leaveIntro(el) {
  if (!el?.isConnected || el.dataset.leaving) return;
  el.dataset.leaving = '1';
  el.style.pointerEvents = 'none';
  const still = document.documentElement.dataset.motion === 'off' || matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const gone = () => el.remove();
  if (!el.animate) { gone(); return; }
  // Web Animations, not CSS: a fade still runs when movement is turned off.
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: still ? 220 : 320, easing: 'ease-out', fill: 'forwards' }).finished.then(gone, gone);
  if (!still) el.querySelector('.boot-mark')?.animate([{ transform: 'none' }, { transform: 'translateY(-12px) scale(1.04)' }], { duration: 320, easing: 'ease-out', fill: 'forwards' });
  setTimeout(gone, 600);
}

/** When the start screen has gone. */
export const introGone = () => new Promise((resolve) => {
  const look = () => (document.getElementById('boot') ? setTimeout(look, 100) : resolve());
  look();
});

/**
 * The labels for a message that comes before the course is loaded. Up to 1.1.2 these messages were in English for
 * everybody, although they had long been translated. Without the file they still are.
 */
export async function labelsAtStart(from) {
  useLabels(from);
  try { await loadMoreLabels(from); } catch { /* not to be had now: English */ }
}

/** Keep onboarding from overwriting a profile while the native store is unavailable. */
export async function retryStorage() {
  // Which language to speak stands in the profile, and that is what cannot be read: take the start page's.
  await labelsAtStart(bootEl.lang || 'en');
  bootEl.className = 'boot failed';
  document.getElementById('boot-text').textContent = tx('Verbuzo couldn’t check your saved progress. Check storage access and try again.');
  document.getElementById('boot-actions').hidden = false;
  const retry = document.getElementById('boot-retry');
  const reload = retry.onclick;
  retry.focus();
  await new Promise(resolve => { retry.onclick = resolve; });
  retry.onclick = reload;
}

/** The first screen is on: hand over from the start screen and start the background work. */
export function bootDone(ctx) {
  window.__lisanBooted = true;
  const el = document.getElementById('boot');
  if (el && el.classList.contains('intro')) {
    const now = performance.now();
    const wait = introWait(now, { deepLink: isDeepLink(location.hash), skipped });
    if (now >= LATE_START_MS) el.remove();
    else setTimeout(() => leaveIntro(el), wait);
  } else el?.remove();
  watchStorage(ctx);
  if (isNative()) return;
  // After the page has loaded, so the worker's downloads don't compete with it.
  const later = () => idle(() => {
    registerServiceWorker();
    ctx.store.requestPersistence();
  });
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}

// ---------- Saving problems ----------

function watchStorage(ctx) {
  let told = false;
  const tell = () => {
    if (told || !ctx.store.storageProblem()) return;
    told = true;
    ctx.toast(tx('Progress can’t be saved on this device - see Settings.'));
  };
  window.addEventListener('lisan:storage', tell);
  // Blocked storage is known from the start; say so once the first screen is up.
  if (ctx.store.storageProblem()) setTimeout(tell, 1200);
}

// ---------- Service worker ----------

const HOUR = 3600e3;

export function registerServiceWorker() {
  const sw = navigator.serviceWorker;
  if (!sw || location.protocol === 'file:') return;
  // A new version only takes over an open page when someone pressed Reload on
  // the prompt (in this or another tab). Load it in full then, so no page runs
  // a mix of two versions. The first install taking over the page is not that.
  let current = sw.controller;
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    const had = current;
    current = sw.controller;
    if (!had || reloading) return;
    reloading = true;
    location.reload();
  });

  sw.register('sw.js').then((reg) => {
    const offer = () => { if (reg.waiting && sw.controller) updatePrompt(reg); };
    offer();
    reg.addEventListener('updatefound', () => {
      const next = reg.installing;
      next?.addEventListener('statechange', () => { if (next.state === 'installed') offer(); });
    });
    // An installed app can stay open for days: look for a new version when it comes back.
    let checked = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - checked < HOUR) return;
      checked = Date.now();
      reg.update().catch(() => {});
    });
  }).catch(() => { /* no offline files: the site still works online */ });
}

function updatePrompt(reg) {
  if (document.querySelector('.update-prompt')) return;
  const reload = () => {
    bar.querySelector('button').disabled = true;
    if (reg.waiting) reg.waiting.postMessage({ type: 'skip-waiting' }); // the page reloads once it has taken over
    else location.reload();
  };
  const bar = h('div', { class: 'update-prompt', role: 'status' },
    h('span', null, tx('Update ready')),
    h('button', { type: 'button', class: 'btn small primary', onclick: reload }, tx('Reload')),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': tx('Later (updates at the next launch)'), onclick: () => bar.remove() }, icon('x', 18)));
  document.body.append(bar);
}
