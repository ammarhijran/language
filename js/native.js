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
      navigator.vibrate(duration);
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

// Capacitor Filesystem on both iOS and Android reports this code if the
// system evicted a file between listing and removal.
const missingFile = error => error?.code === 'OS-PLUG-FILE-0008';

async function clearExport(path) {
  try {
    await plugin('Filesystem').rmdir({ directory: 'CACHE', path, recursive: true });
    return true;
  } catch (error) { return missingFile(error); }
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
        timer = setTimeout(() => reject(new Error('Export still pending. Retry erasing data.')), 10_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Recover from a killed WebView or a suspended timer without touching unrelated cache files. */
export async function clearOldExports({ all = false } = {}) {
  if (!hasPlugin('Filesystem')) {
    if (all && isNative()) throw new Error('Export storage unavailable. Retry erasing data.');
    return;
  }
  if (all) {
    cancelExports();
    await drainExportWrites();
  }
  const cutoff = Date.now() - GRACE;
  const fs = plugin('Filesystem');
  let failed = false;
  async function list(path) {
    try {
      const { files } = await fs.readdir({ directory: 'CACHE', path });
      if (!Array.isArray(files) || files.some(file => typeof file?.name !== 'string' || typeof file.type !== 'string')) {
        throw new Error('Incomplete cache listing');
      }
      return files;
    } catch (error) {
      // An uncreated export directory is normal. The cache root must
      // always answer, even when empty. A permissions error proves nothing.
      const absent = path === EXPORTS && (missingFile(error) ||
        (!error?.code && error?.message === "'readdir' failed because file at 'verbuzo-exports' does not exist."));
      if (!absent) failed = true;
      return [];
    }
  }
  // The app's export directory does not exist until the first handoff.
  const root = await list('');
  const stamp = /^(\d{13})-[a-f0-9]{16}$/;
  for (const { name, type } of await list(EXPORTS)) {
    const match = stamp.exec(name);
    if (type === 'directory' && match && (all || Number(match[1]) < cutoff)) {
      if (!(await clearExport(EXPORTS + '/' + name))) failed = true;
    }
  }

  // Prior builds staged these three file types at the top of the private cache.
  const legacy = /^(?:four-tongues-progress-\d{4}-\d\d-\d\d\.json|lisan-(?:tr|uk|ja|ar)-words-\d{4}-\d\d-\d\d\.csv|Verbuzo sync \d{4}-\d\d-\d\d\.txt)$/;
  for (const { name, type, mtime } of root) {
    if (type !== 'file' || !legacy.test(name) || !(all || mtime < cutoff)) continue;
    try { await fs.deleteFile({ directory: 'CACHE', path: name }); }
    catch (error) { if (!missingFile(error)) failed = true; }
  }
  // Normal cleanup is best effort. During erase, verify that both kinds
  // of file are actually gone even when the plugin claimed success.
  if (!all) return;
  const folders = await list(EXPORTS);
  const files = await list('');
  if (failed || folders.some(f => f.type === 'directory' && stamp.test(f.name)) ||
      files.some(f => f.type === 'file' && legacy.test(f.name))) {
    throw new Error('Could not remove exported files. Retry erasing data.');
  }
}

/**
 * Hand a text file to the learner: in the apps through the share sheet (save
 * to Files or Drive, send to oneself) - a WebView has no downloads - and on
 * the web as a download.
 */
export async function saveTextFile(name, text, { type = 'text/plain', dialogTitle = 'Save the file' } = {}) {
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

let barsStyle = 'DEFAULT'; // what the bars are set to: the device's own style until the app says otherwise
/**
 * Match the system bars (clock and battery icons, the gesture bar) to the app
 * when Settings → Appearance → Theme is Light or Dark while the phone is the
 * other way round - otherwise the icons would be dark on a dark page, or
 * light on a light one. 'system' hands them back to the device.
 *
 * Capacitor's own SystemBars plugin does it. On Android the page is only
 * drawn under the bars from WebView 140 on; in older WebViews the strip
 * behind the icons keeps the phone's own colour, so the icons are left alone.
 * It never throws. Resolves to the style that was set, or null.
 */
export async function systemBars(theme, userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '') {
  const style = theme === 'dark' ? 'DARK' : theme === 'light' ? 'LIGHT' : 'DEFAULT';
  try {
    if (!hasPlugin('SystemBars')) return null;
    if (nativePlatform() === 'android' && Number(/Chrome\/(\d+)/.exec(userAgent || '')?.[1] || 0) < 140) return null;
    if (style === barsStyle) return null;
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

/**
 * Leave the app from its home screen. Like Android 12+ does by itself, this
 * moves the app to the background instead of closing it, so it reopens
 * where the learner left it.
 */
export const leaveApp = () => App.minimizeApp().catch(() => App.exitApp()).catch(() => {});
