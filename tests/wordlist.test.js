// Exporting: the word list as CSV, and how a file reaches the learner in the
// apps (the share sheet - a WebView has no downloads).
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const calls = [];
globalThis.window = {
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    PluginHeaders: [{ name: 'Filesystem' }, { name: 'Share' }, { name: 'KeepAwake' }],
    nativePromise: (plugin, method, options) => {
      calls.push({ plugin, method, options });
      return Promise.resolve(plugin === 'Filesystem' ? { uri: 'file:///cache/' + options.path } : {});
    },
  },
};

const { saveTextFile, clearOldExports, keepScreenOn, systemBars, canShareText, shareText } = await import('../js/native.js');
const { wordsCsv } = await import('../js/wordlist.js');
const { languages } = await import('./all-languages.js');

test('in the apps a file is written to the cache and handed to the share sheet', async () => {
  await saveTextFile('lisan-progress.json', '{"a":1}', { type: 'application/json', dialogTitle: 'Save your Verbuzo backup' });
  assert.deepEqual(calls.map((c) => `${c.plugin}.${c.method}`), ['Filesystem.writeFile', 'Share.share']);
  const { path } = calls[0].options;
  assert.match(path, /^verbuzo-exports\/\d+-[a-f0-9]{16}\/lisan-progress\.json$/);
  assert.deepEqual(calls[0].options, { path, data: '{"a":1}', directory: 'CACHE', encoding: 'utf8', recursive: true });
  assert.deepEqual(calls[1].options.files, ['file:///cache/' + path]);
  assert.equal(calls[1].options.dialogTitle, 'Save your Verbuzo backup');
});

test('the word list: only started words, in course order, with readings and safe quoting', () => {
  const ja = languages.ja;
  const [a, b, c] = ja.words;
  const withComma = ja.words.find((w) => ![a, b, c].includes(w) && (/[,"]/.test(w.en) || /[,"]/.test(w.ex?.[1] || '')));
  const now = Date.now();
  const cards = {
    [c.id]: { ease: 2.5, interval: 30, reps: 5, lapses: 0, due: now + 864e5 * 30, added: now },
    [a.id]: { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: now, added: now },
    [withComma.id]: { ease: 2.5, interval: 1, reps: 1, lapses: 0, due: now, added: now, known: true },
  };
  const { count, text } = wordsCsv(ja, cards);
  assert.equal(count, 3);
  assert.ok(text.startsWith('﻿Word,Reading,Meaning,Example,Example meaning,Topic,Status,My note\r\n'), 'byte-order mark and header');
  // The learner's own notes fill the last column.
  const noted = wordsCsv(ja, cards, { [a.id]: 'my hook, with a comma', toString: 'x' }).text.trim().split('\r\n');
  assert.ok(noted[1].endsWith(',"my hook, with a comma"'), noted[1]);
  assert.ok(noted[2].endsWith(','), 'no note: an empty cell');
  const lines = text.trim().split('\r\n');
  assert.equal(lines.length, 4);
  assert.ok(lines[1].startsWith(`${a.tr},`), 'course order, not the order of the cards');
  assert.ok(!text.includes(`\r\n${b.tr},`), 'a word not started is left out');
  // a comma or quote inside a cell is quoted, and quotes are doubled
  const row = lines.find((l) => l.startsWith(`${withComma.tr},`) || l.startsWith(`"${withComma.tr}`));
  assert.ok(row && /"[^"]*[,][^"]*"|""/.test(row), row);
  assert.match(text, /Already learned|Known|known/i, 'the status of a word marked as known');
  assert.deepEqual(wordsCsv(ja, {}).count, 0);
  // Arabic gives the transliteration as the reading
  const ar = languages.ar;
  const w = ar.words[0];
  assert.ok(wordsCsv(ar, { [w.id]: cards[a.id] }).text.includes(`${w.tr},${w.tl},`));
});

test('keeping the screen on uses the KeepAwake plugin in the apps and never throws', async () => {
  calls.length = 0;
  await keepScreenOn(true);
  await keepScreenOn(false);
  assert.deepEqual(calls.map((c) => `${c.plugin}.${c.method}`), ['KeepAwake.keepAwake', 'KeepAwake.allowSleep']);
  // a plugin that fails must not break playback
  const real = window.Capacitor.nativePromise;
  window.Capacitor.nativePromise = () => Promise.reject(new Error('no activity'));
  await assert.doesNotReject(keepScreenOn(true));
  window.Capacitor.nativePromise = real;
});

test('the phone’s status-bar icons match the page: when it begins, in a forced theme, and when the phone turns dark', async () => {
  const NEW = { userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36' };
  const OLD = { userAgent: NEW.userAgent.replace('Chrome/141', 'Chrome/120') };
  calls.length = 0;
  assert.equal(await systemBars('dark', NEW), null, 'without the plugin nothing happens');
  window.Capacitor.PluginHeaders.push({ name: 'SystemBars' });
  assert.equal(calls.length, 0);
  // A page that begins cannot know what the bars are set to: the app may have run on while the page opened anew.
  assert.equal(await systemBars('system', NEW), 'DEFAULT', 'said once, also when the bars follow the device');
  assert.equal(await systemBars('system', NEW), null, 'not set twice');
  // Android's part works out "as the device has it" once and keeps it: told again when the phone turns dark or light.
  assert.equal(await systemBars('system', { ...NEW, again: true }), 'DEFAULT');
  assert.match(readFileSync(new URL('../js/app.js', import.meta.url), 'utf8'),
    /matchMedia\?\.\(DARK_QUERY\)\.addEventListener\?\.\('change', \(\) => systemBars\(store\.getSettings\(\)\.theme, \{ again: true \}\)\)/);
  // The three buttons at the bottom since Android 15: chosen by the window's background, and only when a new one is set.
  const android = (file) => readFileSync(new URL(`../android/app/src/main/${file}`, import.meta.url), 'utf8');
  assert.match(android('AndroidManifest.xml'), /android:configChanges="[^"]*\buiMode\b/, 'the activity is kept when the phone turns dark');
  assert.match(android('java/com/ammarmahdi/lisan/MainActivity.java'),
    /onConfigurationChanged\(Configuration newConfig\) \{\s*super\.onConfigurationChanged\(newConfig\);[^}]*windowBackground[^}]*getWindow\(\)\.setBackgroundDrawable\(new ColorDrawable\(/);
  // Older WebViews keep the phone's own strip behind the icons: they stay the phone's in every theme.
  assert.equal(await systemBars('dark', OLD), null);
  assert.equal(await systemBars('dark', { ...OLD, again: true }), 'DEFAULT');
  assert.deepEqual(calls.map((c) => c.options.style), ['DEFAULT', 'DEFAULT', 'DEFAULT']);
  calls.length = 0;
  assert.equal(await systemBars('dark', NEW), 'DARK');
  assert.equal(await systemBars('dark', NEW), null, 'not set twice');
  assert.equal(await systemBars('light', NEW), 'LIGHT');
  assert.equal(await systemBars('system', NEW), 'DEFAULT');
  assert.deepEqual(calls.map((c) => `${c.plugin}.${c.method} ${c.options.style}`), ['SystemBars.setStyle DARK', 'SystemBars.setStyle LIGHT', 'SystemBars.setStyle DEFAULT']);
  // a failing plugin never breaks the app, and the next change is tried again
  const real = window.Capacitor.nativePromise;
  window.Capacitor.nativePromise = () => Promise.reject(new Error('no window'));
  assert.equal(await systemBars('dark', NEW), null);
  window.Capacitor.nativePromise = real;
  assert.equal(await systemBars('dark', NEW), 'DARK');
});

test('sharing a word uses the Share plugin in the apps, and says how it ended', async () => {
  calls.length = 0;
  assert.equal(canShareText(), true);
  assert.equal(await shareText('merhaba - hello', { title: 'Turkish: merhaba', dialogTitle: 'Share this word' }), 'shared');
  assert.deepEqual(calls.map((c) => `${c.plugin}.${c.method}`), ['Share.share']);
  assert.deepEqual(calls[0].options, { title: 'Turkish: merhaba', text: 'merhaba - hello', dialogTitle: 'Share this word' });
  const real = window.Capacitor.nativePromise;
  window.Capacitor.nativePromise = () => Promise.reject(new Error('Share canceled'));
  assert.equal(await shareText('x'), 'cancelled', 'closing the sheet is not an error');
  window.Capacitor.nativePromise = () => Promise.reject(new Error('no activity'));
  assert.equal(await shareText('x'), 'failed');
  window.Capacitor.nativePromise = real;
});

test('a list as plain text: one entry a line, with its reading where the script is new', async () => {
  const { listText } = await import('../js/wordlist.js');
  const { languages } = await import('./all-languages.js');
  const { tr, ja } = languages;
  assert.equal(listText(tr, [tr.byId('merhaba'), tr.byId('selam')]).split('\n').length, 2);
  assert.ok(listText(tr, [tr.byId('merhaba')]).startsWith('merhaba'));
  assert.ok(listText(tr, [tr.byId('merhaba')]).includes(` - ${tr.byId('merhaba').en}`));
  const kyou = ja.words.find((w) => w.tr === '今日');
  assert.equal(listText(ja, [kyou]), `今日 (${ja.fullReading(kyou)}) - ${kyou.en}`);
  assert.equal(listText(ja, []), '');
});

test('exported notes and words stay text in a spreadsheet without changing the learner’s words', () => {
  const word = { id: 'own', tr: '+word', en: '  @meaning', own: true, note: '-note' };
  const lang = { categories: [], words: [word] };
  const sheet = (notes) => wordsCsv(lang, { own: { reps: 1 } }, notes).text;
  assert.ok(sheet().includes("'+word,,'  @meaning,"));
  assert.ok(sheet().includes(",'-note"));
  assert.ok(sheet({ own: '=example' }).includes(",'=example"));
  assert.ok(sheet({ own: 'ordinary' }).includes(',ordinary'));
  assert.equal(word.tr, '+word');
});

test('only old app-owned export directories are removed after an interrupted handoff', async () => {
  const real = window.Capacitor.nativePromise;
  const stale = (Date.now() - 86400000) + '-0000000000000001';
  const fresh = Date.now() + '-0000000000000002';
  const removed = [];
  window.Capacitor.nativePromise = async (_, method, options) => {
    if (method === 'readdir') {
      if (options.path === '') return { files: [] };
      assert.deepEqual(options, { directory: 'CACHE', path: 'verbuzo-exports' });
      return { files: [stale, fresh, 'other'].map(name => ({ name, type: 'directory' })) };
    }
    if (method === 'rmdir') removed.push(options);
  };
  try {
    await clearOldExports();
    assert.deepEqual(removed, [{ path: 'verbuzo-exports/' + stale, directory: 'CACHE', recursive: true }]);
  } finally { window.Capacitor.nativePromise = real; }
});

test('a cancelled native export deletes its temporary copy and preserves the cancellation', async () => {
  const real = window.Capacitor.nativePromise;
  const removed = [];
  let path;
  window.Capacitor.nativePromise = async (_, method, options) => {
    if (method === 'writeFile') {
      path = options.path;
      return { uri: 'file:///cache/' + path };
    }
    if (method === 'share') throw new Error('Share cancelled');
    if (method === 'rmdir') removed.push(options.path);
  };
  try {
    await assert.rejects(saveTextFile('words.csv', 'data'), /cancelled/);
    assert.deepEqual(removed, [path.slice(0, path.lastIndexOf('/'))]);
    await assert.rejects(saveTextFile('folder/words.csv', 'data'), /name/);
  } finally { window.Capacitor.nativePromise = real; }
});

test('Android shares only the app’s dedicated export directory', () => {
  const xml = readFileSync(new URL('../android/app/src/main/res/xml/file_paths.xml', import.meta.url), 'utf8');
  assert.match(xml, /<cache-path name="exports" path="verbuzo-exports\/" \/>/);
  assert.equal((xml.match(/<[-a-z]+-path\s/g) || []).length, 1);
});

test('two handoffs of the same name stay separate until the delayed cleanup', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const start = calls.length;
  await saveTextFile('word.csv', 'first');
  await saveTextFile('word.csv', 'second');
  const writes = calls.slice(start).filter(c => c.method === 'writeFile').map(c => c.options.path);
  const removals = () => calls.slice(start).filter(c => c.method === 'rmdir').map(c => c.options.path);
  assert.equal(new Set(writes).size, 2);
  t.mock.timers.tick(5 * 60 * 1000);
  assert.deepEqual(removals(), []);
  t.mock.timers.tick(5 * 60 * 1000);
  assert.deepEqual(removals(), writes.map(p => p.slice(0, p.lastIndexOf('/'))));
});

function emptyStorage(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => null, setItem() {}, removeItem() {}, length: 0,
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
}

test('a share result for replaced progress cannot mark the restored backup as saved', async t => {
  emptyStorage(t);
  const store = await import('../js/store.js');
  const opened = Promise.withResolvers();
  const close = Promise.withResolvers();
  const real = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = real; });
  window.Capacitor.nativePromise = (plugin, method, options) => {
    if (method === 'share') {
      opened.resolve();
      return close.promise;
    }
    return real(plugin, method, options);
  };
  const sharing = saveTextFile('progress.json', store.exportData());
  await opened.promise;
  store.prepareRestore(store.exportData()).restore();
  close.resolve({});
  await assert.rejects(sharing, /cancelled/);
  await saveTextFile('new.json', store.exportData());
});

test('erasure stops a delayed write before Share and offers a retry if the write stalls', async t => {
  emptyStorage(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { deleteAllData } = await import('../js/store.js');
  const write = Promise.withResolvers();
  const real = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = real; });
  const methods = [], removed = [];
  let path;
  window.Capacitor.nativePromise = async (_, method, options) => {
    methods.push(method);
    if (method === 'writeFile') {
      path = options.path;
      return write.promise;
    }
    if (method === 'readdir') return { files: [] };
    if (method === 'rmdir') removed.push(options.path);
  };
  const saving = saveTextFile('progress.json', 'old progress');
  const deleting = deleteAllData();
  await assert.rejects(saveTextFile('other.csv', 'old notes'), /cancelled/);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(methods, ['writeFile']);
  t.mock.timers.tick(10_000);
  await assert.rejects(deleting, /retry/i);
  const retry = deleteAllData();
  write.resolve({ uri: 'file:///cache/' + path });
  await Promise.all([retry, assert.rejects(saving, /cancelled/)]);
  assert.ok(methods.includes('readdir'));
  assert.ok(!methods.includes('share'));
  assert.deepEqual(removed, [path.slice(0, path.lastIndexOf('/'))]);
  await assert.rejects(saveTextFile('late.txt', 'old code'), /cancelled/);
});

test('erasing all device data includes recent export copies inside the app', async t => {
  emptyStorage(t);
  const { deleteAllData } = await import('../js/store.js');
  const real = window.Capacitor.nativePromise;
  const fresh = Date.now() + '-0000000000000003';
  const removed = [];
  window.Capacitor.nativePromise = async (_, method, options) => {
    if (method === 'readdir') return { files: [fresh, 'other'].filter(name => !removed.includes('verbuzo-exports/' + name)).map(name => ({ name, type: 'directory' })) };
    if (method === 'rmdir') removed.push(options.path);
  };
  try {
    await deleteAllData();
    assert.deepEqual(removed, ['verbuzo-exports/' + fresh]);
  } finally { window.Capacitor.nativePromise = real; }
});

// Review question (December 2026): an export folder that cannot be removed
// must not let Erase all data report success.
test('erasing reports a failure when an export copy stays behind', async t => {
  emptyStorage(t);
  const { deleteAllData } = await import('../js/store.js');
  const real = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = real; });
  const fresh = Date.now() + '-0000000000000004';
  let stuck = true;
  window.Capacitor.nativePromise = async (_, method, options) => {
    if (method === 'readdir') return { files: stuck && options.path ? [{ name: fresh, type: 'directory' }] : [] };
    if (method === 'rmdir') { if (stuck) throw new Error('busy'); }
  };
  await assert.rejects(deleteAllData(), /retry/i);
  stuck = false;
  await deleteAllData();
});

test('erasing fails when the export folder cannot be listed or an old-name file stays, and passes when the folder is missing', async t => {
  emptyStorage(t);
  const { deleteAllData } = await import('../js/store.js');
  const real = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = real; });
  const old = ['four-tongues-progress-2026-11-30.json', 'lisan-uk-words-2026-11-30.csv', 'Verbuzo sync 2026-11-30.txt'];
  let mode = 'refused';
  window.Capacitor.nativePromise = async (_, method, options) => {
    if (method === 'readdir' && options.path) {
      if (mode === 'refused') throw new Error('Permission denied');
      throw new Error("'readdir' failed because file at 'verbuzo-exports' does not exist.");
    }
    if (method === 'readdir') return { files: mode === 'stuck-file' ? old.map(name => ({ name, type: 'file', mtime: 0 })) : [] };
    if (method === 'deleteFile') throw new Error('busy');
  };
  await assert.rejects(deleteAllData(), /retry/i);
  mode = 'stuck-file';
  await assert.rejects(deleteAllData(), /retry/i);
  mode = 'missing';
  await deleteAllData();
});

test('cleanup recognises old Verbuzo cache filenames and leaves unrelated and recent files alone', async t => {
  const real = window.Capacitor.nativePromise;
  t.after(() => { window.Capacitor.nativePromise = real; });
  const old = ['four-tongues-progress-2026-11-30.json', 'lisan-ja-words-2026-11-30.csv', 'Verbuzo sync 2026-11-30.txt'];
  const recent = 'Verbuzo sync 2026-12-12.txt';
  const deleted = [];
  window.Capacitor.nativePromise = async (_, method, options) => {
    if (method === 'readdir' && options.path) throw new Error('no exports yet');
    if (method === 'readdir') return { files: [...old, recent, 'unrelated.json'].map(name => ({
      name, type: 'file', mtime: name === recent ? Date.now() : 0,
    })) };
    if (method === 'deleteFile') deleted.push(options.path);
  };
  await clearOldExports();
  assert.deepEqual(deleted, old);
  deleted.length = 0;
  await clearOldExports({ all: true });
  assert.deepEqual(deleted, [...old, recent]);
});

// From Codex's review branch (7cec12a), rewritten for the re-listing check:
// both plugins report a missing file as OS-PLUG-FILE-0008, whatever the message.
test('erasing accepts a genuinely absent or already evicted export on either phone', async t => {
  emptyStorage(t);
  const { deleteAllData } = await import('../js/store.js');
  const absent = () => Object.assign(new Error('not found'), { code: 'OS-PLUG-FILE-0008' });
  const folder = Date.now() + '-0000000000000005';
  const legacy = 'lisan-tr-words-2026-12-01.csv';
  const cache = new Set([folder, legacy]);
  t.mock.method(window.Capacitor, 'nativePromise', async (_, method, options) => {
    if (method === 'readdir' && !options.path) {
      return { files: [{ name: 'verbuzo-exports', type: 'directory' }, ...(cache.has(legacy) ? [{ name: legacy, type: 'file' }] : [])] };
    }
    if (method === 'readdir') {
      if (!cache.has(folder)) throw absent();
      return { files: [{ name: folder, type: 'directory' }] };
    }
    // The system evicted both before the app got to them.
    if (method === 'rmdir') { cache.delete(folder); throw absent(); }
    if (method === 'deleteFile') { cache.delete(legacy); throw absent(); }
  });
  await deleteAllData();
  assert.equal(cache.size, 0);
});
