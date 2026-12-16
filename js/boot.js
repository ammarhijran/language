// Start-up helpers: hand over from the loading screen in index.html, then
// (website only) the service worker with its "Update ready" prompt, a request
// for persistent storage, and a warning when progress can't be saved.
import { h, icon } from './ui.js';
import { isNative } from './native.js';

const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 1500));

// ---------- The start screen ----------
// The loading screen in index.html is also the start screen ("intro"): the
// icon's V on violet, then the name. Once the first screen is on
// it hands over after a short beat, so a fast start still shows the whole
// moment (about a second from launch, never more than loading plus that
// beat). After three seconds the entrance has already played. Show the
// first usable view immediately. A deep link or a tap skips the wait.
export const INTRO_MS = 700; // from the start of the page: the entrance plays out
export const INTRO_BEAT_MS = 150; // brief pause on a normal start
// The Apple window may have been waiting before the document clock started.
export const lateStart = (ms) => ms >= 3000 || globalThis.__verbuzoWaited === true;

/** How long to keep the start screen once the app is ready, `now` ms after the page started. */
export function introWait(now, { deepLink = false, skipped = false } = {}) {
  if (deepLink || skipped || lateStart(now)) return 0;
  return Math.max(INTRO_BEAT_MS, INTRO_MS - now);
}

/** An address that asks for a particular screen, not the app's own start. */
export const isDeepLink = (hash) => !!hash && !/^#?\/?(welcome)?$/.test(hash);

// Settings temporarily renders Home underneath the panel on a direct launch.
const startedWithLink = typeof location !== 'undefined' && isDeepLink(location.hash);
let skipped = false;
const bootEl = typeof document !== 'undefined' ? document.getElementById('boot') : null;
bootEl?.addEventListener('click', (e) => { if (!e.target.closest?.('button')) { skipped = true; if (window.__lisanBooted) leaveIntro(bootEl); } });

/** Keep the page behind the intro out of the tab order and accessibility tree.
 * An import can stall after the toolbar mounts. Only Retry should be reachable
 * then. The legacy startup watchdog can also remove the intro. */
export function mountShell(...parts) {
  if (bootEl?.isConnected) {
    // Older WebViews without inert can't safely fade over active controls.
    const lock = 'inert' in bootEl ? 'inert' : 'hidden';
    for (const part of parts) part[lock] = true;
    const observer = new MutationObserver(() => {
      if (bootEl.isConnected) return;
      observer.disconnect();
      for (const part of parts) part[lock] = false;
    });
    observer.observe(document.body, { childList: true });
  }
  document.body.prepend(...parts);
}

/** Only the latest press on each Welcome control can activate it. A new
 * finger on another button cannot refresh an interrupted press. Keep one
 * record per control, even when a release never reaches this view. */
export function trackWelcomePresses(view, generation) {
  const presses = new WeakMap();
  const control = event => event.target.closest('button, a');
  view.addEventListener('pointerdown', event => {
    const target = control(event);
    if (target) presses.set(target, {
      id: event.pointerId, type: event.pointerType, generation: generation(), released: false,
    });
  }, true);
  view.addEventListener('pointercancel', event => {
    const target = control(event);
    if (presses.get(target)?.id === event.pointerId) presses.delete(target);
  }, true);
  view.addEventListener('pointerup', event => {
    const press = presses.get(control(event));
    if (press && press.id === event.pointerId) press.released = true;
  }, true);
  return event => {
    if (!event.detail) return true; // Keyboard or assistive activation.
    const target = control(event);
    if (!target) return true;
    const press = presses.get(target);
    if (!press?.released) return false;
    // WebKit may follow a matching touch down/up with a mouse click.
    const translated = press.type === 'touch' && event.pointerType === 'mouse';
    if (event.pointerId != null && event.pointerId !== press.id && !translated) return false;
    presses.delete(target);
    return press.generation !== null && press.generation === generation();
  };
}

/** Hand over: the start screen fades (and, with motion on, its mark lifts a little), then goes. */
function leaveIntro(el) {
  if (!el?.isConnected || el.dataset.leaving) return;
  el.dataset.leaving = '1';
  // Keep the intro as the touch target until the last frame. A tap to skip
  // must never press Continue on a language the learner hasn't seen yet.
  const still = document.documentElement.dataset.motion === 'off' || matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const gone = () => el.remove();
  if (!el.animate) { gone(); return; }
  // Web Animations, not CSS: a fade still runs when movement is turned off.
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: still ? 220 : 320, easing: 'ease-out', fill: 'forwards' }).finished.then(gone, gone);
  if (!still) el.querySelector('.boot-mark')?.animate([{ transform: 'none' }, { transform: 'translateY(-12px) scale(1.04)' }], { duration: 320, easing: 'ease-out', fill: 'forwards' });
  setTimeout(gone, 600);
}

/** Keep onboarding from overwriting a profile while the native store is unavailable. */
export async function retryStorage() {
  bootEl.className = 'boot failed';
  document.getElementById('boot-text').textContent = 'Verbuzo couldn’t check your saved progress. Check storage access and try again.';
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
    // A direct link can focus an input on the next turn. Uncover it first.
    if (lateStart(now) || startedWithLink || isDeepLink(location.hash) || !('inert' in el)) el.remove();
    else setTimeout(() => leaveIntro(el), introWait(now, { skipped }));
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
    ctx.toast('Progress can’t be saved on this device - see Settings.');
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
    h('span', null, 'Update ready'),
    h('button', { type: 'button', class: 'btn small primary', onclick: reload }, 'Reload'),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Later (updates at the next launch)', onclick: () => bar.remove() }, icon('x', 18)));
  document.body.append(bar);
}
