import { tx } from './moreLabels.js';
// Access to native (Capacitor) plugins without a bundler.
//
// In the Android/iOS apps, Capacitor's native bridge injects `window.Capacitor`
// before any page script runs. It exposes `nativePromise(plugin, method, options)`,
// `addListener(plugin, event, callback)` and `PluginHeaders` (the list of
// installed native plugins). In a normal browser none of this exists and every
// helper here reports "web".

import { motionOff } from './ui.js';

const cap = typeof window !== 'undefined' ? window.Capacitor : undefined;

export const isNative = () => !!cap?.isNativePlatform?.();

/** 'android' | 'ios' | 'web' */
export const nativePlatform = () => (isNative() ? cap.getPlatform() : 'web');

export const hasPlugin = (name) =>
  isNative() && !!cap.PluginHeaders?.some((h) => h.name === name);

/**
 * A proxy where plugin.method(options) calls the native method and returns a promise.
 * plugin.addListener(event, fn) subscribes to the plugin's events and resolves
 * to { remove() }: events can fire many times, so they use a callback instead.
 */
export function plugin(name) {
  return new Proxy({}, {
    get: (_, method) => {
      if (method === 'addListener') {
        return (eventName, fn) => {
          if (!hasPlugin(name) || !cap.addListener) return Promise.reject(new Error(`${name} plugin is not available`));
          return Promise.resolve(cap.addListener(name, eventName, fn));
        };
      }
      return (options = {}) => {
        if (!hasPlugin(name)) return Promise.reject(new Error(`${name} plugin is not available`));
        return cap.nativePromise(name, String(method), options);
      };
    },
  });
}

// Start one read while the screens load. Keep the snapshot private to this
// document. Reloads (including Try again) must always consult Preferences anew.
export const PROGRESS_KEY = 'lisan:v1';
let firstRead; // undefined before startup, null once consumed or interrupted

async function fetchProgress() {
  return plugin('Preferences').get({ key: PROGRESS_KEY });
}

export function prepareProgressRead() {
  if (firstRead !== undefined || !hasPlugin('Preferences') || document.hidden ||
      performance.getEntriesByType?.('navigation')?.[0]?.type !== 'navigate') return;
  // A bridge failure can arrive before app.js loads. Fall back to the normal
  // read in that case, never interpret a failure as an empty profile.
  let cancel;
  const interrupted = new Promise(resolve => { cancel = () => resolve(null); });
  const pending = Promise.race([fetchProgress().catch(() => null), interrupted]);
  firstRead = { pending, cancel };
  document.addEventListener('visibilitychange', discardProgressRead);
  window.addEventListener('pagehide', discardProgressRead);
}

export function discardProgressRead() {
  if (firstRead) {
    firstRead.cancel();
    document.removeEventListener('visibilitychange', discardProgressRead);
    window.removeEventListener('pagehide', discardProgressRead);
  }
  firstRead = null;
}

export async function readProgress() {
  const early = firstRead;
  const result = early && await early.pending;
  const current = early === firstRead;
  discardProgressRead();
  if (current && result) return result;
  return fetchProgress();
}

// WKWebView has no Vibration API. Keep the original pulse length on Android
// and use exactly one light impact when the native bridge is needed.
export function feedbackTap(duration) {
  if (motionOff()) return;
  try {
    if (nativePlatform() !== 'ios' && typeof globalThis.navigator?.vibrate === 'function') {
      // Before the first touch Chrome refuses, and writes an error (seen by the random walk of the browser checks).
      if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate(duration);
    } else if (hasPlugin('Haptics')) {
      void plugin('Haptics').impact({ style: 'LIGHT' }).catch(() => {});
    }
  } catch { /* Feedback is optional. The answer or reward must still appear. */ }
}

// The receiver may still be opening the attachment after the share sheet closes.
// Use a separate directory for every handoff, even for the same day's backup.
const EXPORTS = 'verbuzo-exports';
const GRACE = 10 * 60 * 1000;
let exportGeneration = 0;
let erasing = false;
const pendingExportWrites = new Set();

// Stop a stale snapshot reaching the share sheet or marking newer progress as
// backed up. An erase also blocks new exports until the app reloads.
export function cancelExports({ erase = false } = {}) {
  exportGeneration++;
  if (erase) erasing = true;
}

async function clearExport(path) {
  try { await plugin('Filesystem').rmdir({ directory: 'CACHE', path, recursive: true }); }
  catch { /* Already evicted or inaccessible. Retry remaining directories on next launch. */ }
}

// Reloading after erasure must not strand a late cache file. Wait only for
// writes, never for an open chooser. A stalled bridge leaves the erase
// marker in place and sends the learner to the normal retry screen.
async function drainExportWrites() {
  if (!pendingExportWrites.size) return;
  let timer;
  try {
    await Promise.race([
      Promise.allSettled([...pendingExportWrites]),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(tx('Export still pending. Retry erasing data.'))), 10_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Recover from a killed WebView or a suspended timer without touching unrelated cache files.
 * With `all` (Erase all data), resolves to false if an export folder is still there afterwards.
 */
export async function clearOldExports({ all = false } = {}) {
  if (!hasPlugin('Filesystem')) return true;
  if (all) {
    cancelExports();
    await drainExportWrites();
  }
  const cutoff = Date.now() - GRACE;
  try {
    const { files } = await plugin('Filesystem').readdir({ directory: 'CACHE', path: EXPORTS });
    for (const { name, type } of files) {
      const stamp = /^(\d{13})-[a-f0-9]{16}$/.exec(name);
      if (type === 'directory' && stamp && (all || Number(stamp[1]) < cutoff)) await clearExport(EXPORTS + '/' + name);
    }
  } catch { /* No exports yet or the system removed the cache. */ }

  // Prior builds staged these three file types at the top of the private cache.
  const legacy = /^(?:four-tongues-progress-\d{4}-\d\d-\d\d\.json|lisan-(?:tr|uk|ja|ar)-words-\d{4}-\d\d-\d\d\.csv|Verbuzo sync \d{4}-\d\d-\d\d\.txt)$/;
  try {
    const fs = plugin('Filesystem');
    const { files } = await fs.readdir({ directory: 'CACHE', path: '' });
    for (const { name, type, mtime } of files) {
      if (type !== 'file' || !legacy.test(name) || !(all || mtime < cutoff)) continue;
      await fs.deleteFile({ directory: 'CACHE', path: name }).catch(() => {});
    }
  } catch { /* Cache unavailable. */ }
  if (!all) return true;
  // Erase checks again. Only a missing folder counts as clean: a refused
  // listing could hide a copy, so the learner is asked to retry.
  // An incomplete answer (no list, an entry without a name or type) proves nothing.
  const fs = plugin('Filesystem');
  const listing = async (path) => {
    const { files } = await fs.readdir({ directory: 'CACHE', path });
    if (!Array.isArray(files) || files.some(f => typeof f?.name !== 'string' || typeof f?.type !== 'string')) {
      throw new Error('Incomplete listing');
    }
    return files;
  };
  try {
    const files = await listing(EXPORTS);
    if (files.some(({ name, type }) => type === 'directory' && /^\d{13}-[a-f0-9]{16}$/.test(name))) return false;
  } catch (error) {
    if (!missingFile(error)) return false;
  }
  try {
    return !(await listing('')).some(({ name, type }) => type === 'file' && legacy.test(name));
  } catch { return false; }
}

// Both Filesystem plugins report a missing file or folder as OS-PLUG-FILE-0008
// ("... does not exist.").
const missingFile = (error) => error?.code === 'OS-PLUG-FILE-0008' || /does not exist/i.test(error?.message ?? '');

/**
 * Hand a text file to the learner: in the apps through the share sheet (save
 * to Files or Drive, send to oneself) - a WebView has no downloads - and on
 * the web as a download.
 */
export async function saveTextFile(name, text, { type = 'text/plain', dialogTitle = tx('Save the file') } = {}) {
  if (erasing) throw new Error('Export cancelled');
  if (hasPlugin('Filesystem') && hasPlugin('Share')) {
    if (!name || /[\\/\x00-\x1f]/.test(name) || name === '.' || name === '..') throw new Error('Invalid export name.');
    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2, '0')).join('');
    const folder = EXPORTS + '/' + Date.now() + '-' + suffix;
    const generation = exportGeneration;
    try {
      const write = plugin('Filesystem').writeFile({
        path: folder + '/' + name, data: text, directory: 'CACHE', encoding: 'utf8', recursive: true,
      });
      pendingExportWrites.add(write);
      const { uri } = await write.finally(() => pendingExportWrites.delete(write));
      if (generation !== exportGeneration) throw new Error('Export cancelled');
      const result = await plugin('Share').share({ title: name, files: [uri], dialogTitle });
      if (generation !== exportGeneration) throw new Error('Export cancelled');
      setTimeout(() => clearExport(folder), GRACE).unref?.();
      return result;
    } catch (error) {
      await clearExport(folder);
      throw error;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return undefined;
}

/**
 * Put text on the clipboard. Resolves to whether it worked: the Clipboard API
 * where there is one, else the old select-and-copy through a hidden field.
 */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { /* no permission or no Clipboard API: try the old way */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return !!ok;
  } catch { return false; }
}

/** Whether text can be handed to the system's share sheet here. */
export const canShareText = () => hasPlugin('Share') || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

/**
 * Hand text to the share sheet (a chat, mail, notes…). Resolves to 'shared',
 * 'cancelled' (the learner closed the sheet) or 'failed'. It never throws.
 */
export async function shareText(text, { title = 'Verbuzo', dialogTitle = 'Share' } = {}) {
  try {
    if (hasPlugin('Share')) await plugin('Share').share({ title, text, dialogTitle });
    else if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') await navigator.share({ title, text });
    else return 'failed';
    return 'shared';
  } catch (e) {
    return /cancel|abort/i.test(String(e?.name || '') + String(e?.message || e)) ? 'cancelled' : 'failed';
  }
}

let webLock = null;
/**
 * Keep the screen on while something plays by itself (hands-free listening,
 * Play all, shadowing): the KeepAwake plugin in the apps, the Screen Wake
 * Lock API on the web. It never throws - at worst the screen dims as usual.
 */
export async function keepScreenOn(on) {
  try {
    if (hasPlugin('KeepAwake')) {
      await (on ? plugin('KeepAwake').keepAwake() : plugin('KeepAwake').allowSleep());
      return;
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (on && !webLock && nav?.wakeLock) webLock = await nav.wakeLock.request('screen');
    if (!on && webLock) { const lock = webLock; webLock = null; await lock.release(); }
  } catch { webLock = null; }
}

// What the bars are set to; null while that is not known. A page that begins does not know it: the app may have run on
// while the page opened anew ("Erase all data" in a dark theme left a white clock on the light page, 1.0.0 to 1.1.2).
let barsStyle = null;
/**
 * Match the system bars (clock and battery icons, the gesture bar) to the app
 * when Settings → Appearance → Theme is Light or Dark while the phone is the
 * other way round - otherwise the icons would be dark on a dark page, or
 * light on a light one. 'system' hands them back to the device. Android's part
 * works out once what that means and keeps it: with `again` it is told anew,
 * when the phone itself has turned dark or light.
 *
 * Capacitor's own SystemBars plugin does it. On Android the page is only
 * drawn under the bars from WebView 140 on; in older WebViews the strip
 * behind the icons keeps the phone's own colour, so the icons stay the phone's
 * in every theme. It never throws. Resolves to the style that was set, or null.
 */
export async function systemBars(theme, { again = false, userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '' } = {}) {
  const ownStrip = nativePlatform() === 'android' && Number(/Chrome\/(\d+)/.exec(userAgent || '')?.[1] || 0) < 140;
  const style = ownStrip ? 'DEFAULT' : theme === 'dark' ? 'DARK' : theme === 'light' ? 'LIGHT' : 'DEFAULT';
  try {
    if (!hasPlugin('SystemBars')) return null;
    if (style === barsStyle && !again) return null;
    barsStyle = style;
    await plugin('SystemBars').setStyle({ style });
    return style;
  } catch { barsStyle = null; return null; } // unknown now: the next call sets it again
}

const App = plugin('App');

/**
 * What the Android back button or gesture should do:
 * close an open dialog first, leave the app only from a top-level screen,
 * otherwise go back a screen (or to the home screen if there's no history,
 * e.g. when the app was opened on an inner screen).
 * @returns {'close-dialog' | 'exit' | 'back' | 'home'}
 */
export function backAction({ dialogOpen, atRoot, canGoBack }) {
  if (dialogOpen) return 'close-dialog';
  if (atRoot) return 'exit';
  return canGoBack ? 'back' : 'home';
}

/**
 * Handle the Android back button / gesture with fn({ canGoBack }). Needs
 * @capacitor/app: once a listener is registered, the plugin stops going back
 * in the WebView by itself and leaves it to fn. Does nothing in a browser or
 * on iOS (no back button).
 */
export function onBackButton(fn) {
  if (!hasPlugin('App') || nativePlatform() !== 'android') return;
  // The bridge calls back with (null, error) if subscribing failed: ignore that.
  App.addListener('backButton', (data) => { if (data) fn(data); }).catch(() => {});
}

/**
 * Run fn when the app goes to the background (the App plugin's 'pause'
 * event), e.g. to save before the OS may stop it. Does nothing in a browser:
 * there, use visibilitychange and pagehide.
 */
export function onAppPause(fn) {
  if (!hasPlugin('App')) return;
  App.addListener('pause', () => fn()).catch(() => {});
}

/** Run fn when the app comes back to the front. Does nothing in a browser: there, use visibilitychange and focus. */
export function onAppResume(fn) {
  if (!hasPlugin('App')) return;
  App.addListener('resume', () => fn()).catch(() => {});
}

/**
 * Leave the app from its home screen. Like Android 12+ does by itself, this
 * moves the app to the background instead of closing it, so it reopens
 * where the learner left it.
 */
export const leaveApp = () => App.minimizeApp().catch(() => App.exitApp()).catch(() => {});
