import { tx } from './moreLabels.js';
// Tiny DOM helpers.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') {
        for (const [prop, val] of Object.entries(v)) {
          if (prop.startsWith('--')) el.style.setProperty(prop, String(val));
          else el.style[prop] = val;
        }
      }
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (typeof v === 'boolean') el.toggleAttribute(k, v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v);
    }
  }
  append(el, children);
  return el;
}

/** Replace an element's children (arrays are flattened, null/false skipped). */
export function set(el, ...children) {
  el.replaceChildren();
  append(el, children);
  return el;
}

/**
 * Slides a row that scrolls sideways until `el` stands in its middle. The page itself stays where it is:
 * scrollIntoView() also moves the page, which took it back to the top after Back.
 */
export function centreInRow(el) {
  const row = el?.parentElement;
  if (!row || row.scrollWidth <= row.clientWidth) return;
  const a = el.getBoundingClientRect(), b = row.getBoundingClientRect();
  row.scrollLeft += (a.left + a.right - b.left - b.right) / 2;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
}

const ICONS = {
  volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
  slow: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4"/><path d="M8 21h8"/>',
  record: '<circle cx="12" cy="12" r="7" fill="currentColor" stroke="none"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  play: '<path d="M7 4v16l13-8z" fill="currentColor" stroke="none"/>',
  home: '<path d="M3.5 11.5 12 4l8.5 7.5M5.5 10v9.5h13V10"/>',
  book: '<path d="M12 6.5C10 5 7.5 4.5 4 4.5v13.5c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2zM12 6.5V20"/>',
  repeat: '<path d="M17 2.5l3 3-3 3M4 11V9.5a4 4 0 0 1 4-4h12M7 21.5l-3-3 3-3M20 13v1.5a4 4 0 0 1-4 4H4"/>',
  wave: '<path d="M3 10v4"/><path d="M7 6v12"/><path d="M11 3v18"/><path d="M15 7v10"/><path d="M19 10v4"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 16v-5"/><path d="M13 16V7"/><path d="M18 16v-8"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  // From the shared design system (Ammar Mahdi Apps): settings is its sliders icon.
  bolt: '<path d="M13 3 5.5 13.5H11L10 21l8.5-11H13l1-7z"/>',
  gift: '<path d="M4.5 10h15v10h-15zM3.5 7h17v3h-17zM12 7v13M12 7c-1.5-3.5-5.5-3.5-5 0M12 7c1.5-3.5 5.5-3.5 5 0"/>',
  leaf: '<path d="M5 19c0-8 5-13 14.5-14C19 14 14.5 19.5 7 18.5M5 19c2.5-4.5 5.5-7.5 9.5-9.5"/>',
  flag: '<path d="M5.5 21V4M5.5 4.5h12l-2.5 4 2.5 4h-12"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  headphones: '<path d="M4 17v-4a8 8 0 0 1 16 0v4"/><path d="M4 15h3v5H5.5A1.5 1.5 0 0 1 4 18.5zM20 15h-3v5h1.5a1.5 1.5 0 0 0 1.5-1.5z"/>',
  sparkle: '<path d="M12 3.5c.6 4.2 2.3 5.9 6.5 6.5-4.2.6-5.9 2.3-6.5 6.5-.6-4.2-2.3-5.9-6.5-6.5 4.2-.6 5.9-2.3 6.5-6.5zM18.5 15.5c.3 1.8 1 2.5 2.8 2.8-1.8.3-2.5 1-2.8 2.8-.3-1.8-1-2.5-2.8-2.8 1.8-.3 2.5-1 2.8-2.8z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  back: '<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>',
  trophy: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0v-5zM8 6H4.5v1.5A3 3 0 0 0 8 10.4M16 6h3.5v1.5a3 3 0 0 1-3.5 2.9M12 13.5V17M8.5 20h7M9.5 17h5v3h-5z"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5z"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01" stroke-width="3"/>',
  flame: '<path d="M12 3c.5 3-2 4.5-3.5 6.5A6 6 0 0 0 12 20.5a6 6 0 0 0 5.5-8.5c-.8 1.5-2 2-3 2 .8-3.5-.5-8-2.5-11zM12 20.5a2.8 2.8 0 0 1-2-4.8c.8-.8 1.6-1.4 2-2.7.9 1.5 2 2.4 2 4.2a2.8 2.8 0 0 1-2 3.3z"/>',
  ear: '<path d="M6 8.5a6 6 0 1 1 12 0c0 6-6 6-6 10a3 3 0 0 1-6 0"/><path d="M15 8.5a3 3 0 0 0-6 0"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
  tiles: '<rect x="2" y="5" width="8" height="6" rx="1.5"/><rect x="13" y="5" width="9" height="6" rx="1.5"/><rect x="2" y="14" width="12" height="6" rx="1.5"/>',
  shuffle: '<path d="M2 18h3.5a5 5 0 0 0 4-2l5-8a5 5 0 0 1 4-2H22"/><path d="m19 3 3 3-3 3"/><path d="M2 6h3.5a5 5 0 0 1 3.8 1.8"/><path d="M14.7 16.2a5 5 0 0 0 3.8 1.8H22"/><path d="m19 15 3 3-3 3"/>',
};

/**
 * An IPA transcription between slashes, with the stress marks kept on their
 * syllable: Unicode lets a line break before ˈ and ˌ, which would split a word
 * ("krɑ / ˈjin"); a word joiner before each mark stops that.
 */
export const ipaText = (ipa) => `/${String(ipa).replace(/[ˈˌ]/g, (m) => '\u2060' + m)}/`;

// Each icon is parsed once and then cloned (a long list has one per row).
const iconCache = new Map();
// Icons that point along the reading direction. The stylesheet mirrors them on a right-to-left
// screen ("Script text" in css/styles.css), so a screen never chooses another icon for Arabic.
const DIRECTIONAL = new Set(['arrow', 'back']);

export function icon(name, size = 20) {
  const key = `${name} ${size}`;
  const cached = iconCache.get(key);
  if (cached) return cached.cloneNode(true);
  const span = document.createElement('span');
  span.className = DIRECTIONAL.has(name) ? 'icon flips' : 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  if (typeof span.cloneNode !== 'function') return span; // minimal DOMs (tests)
  iconCache.set(key, span);
  return span.cloneNode(true);
}

/**
 * Fill a list with one row per item, a screenful at a time: `first` rows now,
 * then `step` more whenever its end comes near the screen, or when the
 * "Show more" button at the end is pressed. Returns stop(), to call before
 * the list is filled again and when the screen goes away.
 */
export function growList(list, items, row, { first = 60, step = 120, label = tx('Show more') } = {}) {
  let shown = 0;
  const button = h('button', { type: 'button', class: 'btn small', onclick: () => grow(step, true) });
  const more = h('li', { class: 'list-more' }, button);
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) grow(step); }, { rootMargin: '0px 0px 600px 0px' })
    : null;

  function grow(n, pressed = false) {
    const rows = items.slice(shown, shown + n).map(row);
    shown += rows.length;
    if (more.isConnected) more.before(...rows); else list.append(...rows);
    if (shown < items.length) {
      button.textContent = tx('{0} ({1} more)', label, items.length - shown);
      if (!more.isConnected) list.append(more);
      // Observing again reports at once if the end is still near the screen.
      io?.unobserve(more);
      io?.observe(more);
    } else {
      io?.disconnect();
      more.remove();
    }
    // Keyboard users continue at the first new row.
    if (pressed) rows[0]?.querySelector('a[href], button')?.focus({ preventScroll: true });
  }

  list.replaceChildren();
  grow(first);
  return () => io?.disconnect();
}

/** Debounce: fn runs once calls have paused for `ms`. Has .cancel(). */
export function debounce(fn, ms) {
  let t;
  const run = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  run.cancel = () => clearTimeout(t);
  return run;
}

// WebKit can clear isComposing before the Enter that confirms a candidate.
// Key code 229 still belongs to the input method, including on hardware keyboards.
export function isComposingKey(event) {
  return event.isComposing || event.keyCode === 229;
}

// Overlays are appended above the current view. Android Back and keyboard
// navigation must agree about which one still accepts input during dismissal.
export function topDialog() {
  const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]:not(.leaving)');
  return dialogs[dialogs.length - 1];
}

// All dialogs capture keys on document. stopPropagation alone still delivers
// the same event to other listeners there, even after the first dialog closes.
export function dialogKey(event, container) {
  if (isComposingKey(event) || !container.contains(topDialog())) return false;
  if (event.defaultPrevented || (event.repeat && (event.key === 'Escape' || event.key === 'Enter'))) {
    event.preventDefault();
    event.stopPropagation();
    return false;
  }
  return true;
}

/** Only committed text may change a search route, results or recent searches. */
export function searchEvents(change, submit) {
  let composing = false;
  return {
    oncompositionstart() { composing = true; },
    oncompositionend(event) {
      composing = false;
      // Some keyboards send their final input before compositionend, some after.
      change(event.target.value);
    },
    oninput(event) {
      if (!composing && !event.isComposing) change(event.target.value);
    },
    onkeydown(event) {
      if (event.key !== 'Enter' || event.defaultPrevented || composing || isComposingKey(event)) return;
      submit();
      event.target.blur();
    },
  };
}

/**
 * A warning while progress can't be saved on this device (storage full or
 * blocked), kept up to date. `link`: show the way to Settings (for Home).
 */
export function storageBanner(ctx, { link = false } = {}) {
  const el = h('div', { class: 'banner storage-banner', role: 'note', hidden: true });
  const update = () => {
    const problem = ctx.store.storageProblem();
    el.hidden = !problem;
    if (!problem) return;
    set(el,
      h('b', null, tx('Your progress can’t be saved on this device.')), ' ',
      problem === 'full'
        ? tx('Its storage for Verbuzo is full. Free up some space.')
        : tx('This browser is blocking storage for Verbuzo (private browsing or a privacy setting). Allow site data for Verbuzo.'),
      ' ', tx('Until then, what you learn is lost when Verbuzo closes - export a backup or make a sync code to keep it.'),
      link ? h('div', null, h('a', { class: 'btn small', href: '#/settings/data' }, tx('Back up in Settings'))) : null);
  };
  update();
  window.addEventListener('lisan:storage', update);
  ctx.onCleanup(() => window.removeEventListener('lisan:storage', update));
  return el;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/**
 * Global keyboard shortcuts. Ignored while typing in a field, and Enter/Space
 * are left alone when a button or link has focus so normal activation works.
 */
export function bindKeys(map) {
  const fn = (e) => {
    if (isComposingKey(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t.matches?.('input, textarea, select')) return;
    if ((e.key === 'Enter' || e.key === ' ') && t.matches?.('button, a, summary')) return;
    const f = map[e.key];
    if (f) {
      e.preventDefault();
      f(e);
    }
  };
  document.addEventListener('keydown', fn);
  return () => document.removeEventListener('keydown', fn);
}

/** How long a message stays, in ms: as long as it takes to read. Japanese says more with fewer signs. */
export const readingTime = (text) => Math.min(8000, Math.max(2600, 1000 + String(text).length * (/[\u3040-\u30ff\u4e00-\u9fff]/.test(text) ? 120 : 55)));

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), readingTime(msg));
}

export function meter(value, max, cls = '', label = tx('Progress')) {
  const pct = max > 0 ? Math.max(0, Math.min(100, Math.round((value / max) * 100))) : 0;
  return h('div', { class: `meter ${cls}`, role: 'progressbar', 'aria-label': label, 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 },
    h('div', { class: 'meter-fill', style: { width: `${pct}%` } }));
}

export function platform() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  if (/Mac/.test(ua)) return 'mac';
  if (/Windows/.test(ua)) return 'windows';
  return 'other';
}

/**
 * The focus back on a control, after its page was drawn again or a window over it was closed. On an iPhone a list (a
 * select) opens when it gets the focus, whoever gives it: right after a choice the phone's list stood there once more.
 * There the field around the list gets the focus, so that VoiceOver and a keyboard go on from the same place.
 */
export function focusAgain(el, system = platform()) {
  let to = el;
  if (system === 'ios' && el?.matches?.('select')) {
    to = el.closest('.field') || el.parentElement;
    if (!to.hasAttribute('tabindex')) to.setAttribute('tabindex', '-1');
  }
  to?.focus?.({ preventScroll: true });
}

// ---------- Looks beyond the theme ----------

/** Animations, corners and headings (Settings → Appearance) as attributes on <html> that css/styles.css reads. */
export function applyLooks(s = {}) {
  const root = document.documentElement;
  const put = (name, value) => { if (value) root.dataset[name] = value; else delete root.dataset[name]; };
  put('motion', s.motion === 'off' ? 'off' : '');
  put('corners', s.corners === 'square' ? 'square' : '');
  put('headings', s.headings === 'serif' ? 'serif' : '');
}

/** True when movement should be left out: the app's Animations setting is Off, or the device asks for less motion. */
export const motionOff = () => (typeof document !== 'undefined' && document.documentElement?.dataset?.motion === 'off')
  || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
