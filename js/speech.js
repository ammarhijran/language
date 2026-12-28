import { tx, courseName } from './moreLabels.js';
// Speech: text-to-speech, speech recognition and voice recording.
//
// In a browser this uses the Web Speech API. In the Android/iOS apps the
// WebView doesn't provide those APIs, so the same functions call native
// plugins instead: @capacitor-community/text-to-speech and
// @capacitor-community/speech-recognition on Android, ios/plugins/speech on
// iPhone, which answers to the same names.
import { isNative, nativePlatform, hasPlugin, onAppPause, plugin } from './native.js';
import { isCourseVoice } from './voiceProfiles.js';

const NATIVE = isNative();
const TTS = plugin('TextToSpeech');
const STT = plugin('SpeechRecognition');

const synth = !NATIVE && typeof window !== 'undefined' ? window.speechSynthesis : undefined;
const Recognition = !NATIVE && typeof window !== 'undefined'
  ? window.SpeechRecognition || window.webkitSpeechRecognition
  : undefined;

let nativeVoices = [];
let nativeLookupFailed = false;
let nativeRecognition = NATIVE && hasPlugin('SpeechRecognition');
const androidRecognition = nativeRecognition && nativePlatform() === 'android';
const recognitionListeners = new Set();
let recognitionCheck = 0;

export const ttsSupported = () =>
  NATIVE ? hasPlugin('TextToSpeech') : !!synth && typeof SpeechSynthesisUtterance !== 'undefined';
export const recognitionSupported = () => (NATIVE ? nativeRecognition : !!Recognition);
export const recordingSupported = () =>
  typeof navigator !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);

/** Update the current control in place. Rebuilding its screen could discard a recording. */
export function observeRecognition(update) {
  update(recognitionSupported());
  if (androidRecognition) recognitionListeners.add(update);
  return () => recognitionListeners.delete(update);
}

// Android can gain or lose its recognition service in Settings. Checking for
// that service never requests mic access. On iOS available() tests the phone's
// default locale, so keep checking the course language on each mic tap instead.
async function checkRecognition() {
  if (!androidRecognition) return;
  const check = ++recognitionCheck;
  let result;
  try { result = await STT.available(); }
  catch { return; } // Keep the last confirmed state until the next foreground check.
  if (check !== recognitionCheck || typeof result?.available !== 'boolean' || result.available === nativeRecognition) return;
  nativeRecognition = result.available;
  recognitionListeners.forEach(update => update(nativeRecognition));
}

const langPrefix = (lang) => lang.toLowerCase().split(/[-_]/)[0];
const normalizeLocale = (lang) => lang.toLowerCase().replace('_', '-');
const voiceLang = (v) => normalizeLocale(v.lang || '');

let voicesLoaded = false;
const voiceListeners = new Set();
const notifyVoices = () => voiceListeners.forEach((fn) => fn());

// Native voice list. Android connects to its text-to-speech engine in the
// background, so a request made at start-up can fail or come back empty:
// retry with backoff before reporting "no voice". The list is fetched again
// whenever the app comes back to the foreground, e.g. after the learner
// installed voice data from the banner or the system settings.
const VOICE_RETRY_MS = [300, 700, 1500, 3000];
const VOICE_LOOKUP_MS = 1500; // longest a word waits for the fresh list before speaking
const sameVoices = (a, b) => a.length === b.length && a.every((v, i) =>
  v.voiceURI === b[i].voiceURI && v.lang === b[i].lang && v.localService === b[i].localService
    && v.name === b[i].name && v.default === b[i].default);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let voiceFetch = null;
let voiceLoad = null;

// Android names every voice of a locale the same (“Turkish Turkey”), so the
// voice picker showed identical rows: add the voice's own code from its id
// (tr-tr-x-cfs-network → “Turkish Turkey · cfs”).
const ANDROID_VOICE = /^[a-z]{2,3}-[a-z0-9]{2,3}-x-([a-z0-9]+)-(local|network)$/i;
const labelled = (v) => {
  const m = ANDROID_VOICE.exec(v.voiceURI || '');
  return m && !v.name.includes(m[1]) ? { ...v, name: `${v.name} · ${m[1]}` } : v;
};

/** One request for the engine's current voices. Resolves to the list, or null if it failed. */
function fetchNativeVoices() {
  // Time out the shared lookup itself. A late result must neither block a
  // second tap nor replace the next request's list of native indexes.
  voiceFetch ??= (async () => {
    let timer;
    let voices = null;
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => TTS.getSupportedVoices()),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), VOICE_LOOKUP_MS); }),
      ]);
      // Filtering a malformed row would shift every native index after it.
      if (Array.isArray(result?.voices) && result.voices.every(v => typeof v?.lang === 'string'
        && typeof v.name === 'string' && typeof v.voiceURI === 'string' && v.voiceURI
        && typeof v.localService === 'boolean')) {
        voices = result.voices.map(labelled);
      }
    } catch {
      // The engine can be busy connecting or installing voices.
    } finally {
      clearTimeout(timer);
      voiceFetch = null;
    }
    // A failed check invalidates the old indexes and readiness labels, but
    // keeps the learner's saved choice for the next successful lookup.
    const failed = voices === null;
    const changed = nativeLookupFailed !== failed || !sameVoices(voices ?? [], nativeVoices);
    nativeLookupFailed = failed;
    nativeVoices = voices ?? [];
    if (changed && voicesLoaded) notifyVoices();
    return voices;
  })();
  return voiceFetch;
}

/** Fetch the voice list, retrying while the engine is still starting up. */
function refreshVoices() {
  voiceLoad ??= (async () => {
    for (let attempt = 0; ; attempt++) {
      const voices = await fetchNativeVoices();
      if (voices?.length || attempt >= VOICE_RETRY_MS.length) break;
      await sleep(VOICE_RETRY_MS[attempt]);
    }
    voiceLoad = null;
    if (!voicesLoaded) { voicesLoaded = true; notifyVoices(); }
  })();
  return voiceLoad;
}

// iOS enumerates installed voices synchronously on Capacitor's serial bridge.
// Leave that queue free for opening the app until a screen or a tap needs audio.
const lazyVoices = NATIVE && nativePlatform() === 'ios';
function requestVoices() {
  if (lazyVoices && !voicesLoaded && !voiceLoad && ttsSupported()) refreshVoices();
}

if (NATIVE) {
  if (!lazyVoices) refreshVoices();
  checkRecognition();
  if (typeof document !== 'undefined') {
    const onForeground = () => {
      if (document.visibilityState === 'hidden') return;
      if (!lazyVoices || voicesLoaded || voiceLoad) refreshVoices();
      checkRecognition();
    };
    document.addEventListener('visibilitychange', onForeground);
    document.addEventListener('resume', onForeground); // Capacitor's "app came back" event
  }
} else if (synth) {
  const onChange = () => {
    if (synth.getVoices().length) voicesLoaded = true;
    notifyVoices();
  };
  synth.addEventListener?.('voiceschanged', onChange);
  // Some browsers never fire the event; poll briefly.
  let tries = 0;
  const poll = setInterval(() => {
    tries++;
    if (synth.getVoices().length || tries > 10) {
      clearInterval(poll);
      voicesLoaded = true;
      onChange();
    }
  }, 250);
}

export const voicesReady = () => voicesLoaded && !nativeLookupFailed;
export const voiceLookupFailed = () => voicesLoaded && nativeLookupFailed;

export function onVoicesChanged(fn) {
  voiceListeners.add(fn);
  requestVoices();
  return () => voiceListeners.delete(fn);
}

if (typeof window !== 'undefined') {
  window.addEventListener?.('online', notifyVoices);
  window.addEventListener?.('offline', notifyVoices);
}

const allVoices = () => (NATIVE ? nativeVoices : synth ? synth.getVoices() : []);

// ---------- Choosing a voice ----------

// Apple's Eloquence voices (Eddy, Flo, Grandma…) and novelty voices are
// robotic or comic: Safari lists them first for Japanese, Turkish… because
// every Apple voice is local and the names sort first.
const NOVELTY_URI = /com\.apple\.(eloquence|speech\.synthesis\.voice)/i;
const NOVELTY_NAME = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)(\s|$)/;
// eSpeak (Linux speech-dispatcher) is understandable but far from natural.
const BASIC = /espeak|speechd|speech-dispatcher/i;

/** Online voices (Edge "Online (Natural)", Chrome's Google voices, Android "-network") need the internet. */
export const isOnlineVoice = (v) => v.localService === false || /-network$/i.test(v.voiceURI || '');

/** 'premium' | 'enhanced' | 'standard' | 'basic' | 'novelty': how good a voice is likely to sound. */
export function voiceQuality(v) {
  const id = `${v.name || ''} ${v.voiceURI || ''}`;
  if (NOVELTY_URI.test(v.voiceURI || '') || NOVELTY_NAME.test(v.name || '')) return 'novelty';
  if (BASIC.test(id)) return 'basic';
  if (/premium/i.test(id)) return 'premium';
  if (/enhanced|neural|natural|wavenet/i.test(id)) return 'enhanced';
  return 'standard';
}

const QUALITY_SCORE = { premium: 40, enhanced: 30, standard: 0, basic: -30, novelty: -100 };

// Apple can return several downloads with the same name and locale. Only
// show a tier when the engine identifies one, without repeating it in a name.
export const VOICE_TIERS = { premium: 'Premium', enhanced: 'Enhanced', basic: 'Basic', novelty: 'Novelty voice' };
export function voiceLabel(v) {
  const tier = (VOICE_TIERS[voiceQuality(v)] && tx(VOICE_TIERS[voiceQuality(v)])) || (/^com\.apple\.voice\.(super-)?compact\./i.test(v.voiceURI) ? tx('Compact') : '');
  const suffix = tier && !v.name.toLowerCase().includes(tier.toLowerCase()) ? ` · ${tier}` : '';
  return `${v.name} (${v.lang})${suffix}`;
}

// Number drills provide only ar-SA. Give installed World Arabic the same
// rank there as in the course sample, without expanding online playback.
function regionIndex(v, regions) {
  const locale = voiceLang(v);
  if (locale === 'ar-001' && regions.length === 1 && regions[0] === 'ar-SA' && !isOnlineVoice(v)) return 1;
  return regions.findIndex((r) => normalizeLocale(r) === locale);
}

/**
 * Score voices for the list. pickVoice applies saved choices, availability
 * and the native preference for installed voices before playback.
 */
export function rankVoice(v, { regions = [], online = true, native = false } = {}) {
  let score = QUALITY_SCORE[voiceQuality(v)];
  if (isOnlineVoice(v)) score += !online ? -50 : native ? -5 : 20;
  const at = regionIndex(v, regions);
  if (at === 0) score += 10;
  else if (at > 0) score += 5;
  if (v.default) score += 1;
  if (at >= 0 && isCourseVoice(v)) score += 2;
  return score;
}

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

/** Voices for a language (any region), best first. `regions` defaults to `lang` itself. */
export function voicesFor(lang, { regions = [lang], strict = false } = {}) {
  requestVoices();
  const p = langPrefix(lang);
  const opts = { regions, online: isOnline(), native: NATIVE };
  return allVoices()
    .filter((v) => strict ? voiceLang(v) === normalizeLocale(lang) : langPrefix(voiceLang(v)) === p)
    .map((v) => ({ v, score: rankVoice(v, opts) }))
    .sort((a, b) => b.score - a.score || a.v.name.localeCompare(b.v.name))
    .map(({ v }) => v);
}

export const available = (v) => !isOnlineVoice(v) || isOnline();
export const hasRegionVoice = (lang) => voicesFor(lang, { strict: true }).some(available);

/**
 * Can this device speak `lang` at all? false: the voices are known and none
 * is for this language. null: not known yet (the voices are still loading).
 */
export function canSpeak(lang) {
  if (!ttsSupported()) return false;
  requestVoices();
  if (!voicesReady()) return null;
  return voicesFor(lang).some(available);
}

/**
 * The learner's chosen voice when it is for this language, else the best one
 * (null: none for the language). `strict`: only voices for exactly `lang`'s
 * region (Egyptian text, not the learner's Saudi voice).
 */
export function pickVoice(lang, { voiceURI, regions = [lang], strict = false, localOnly = false } = {}) {
  const voices = voicesFor(lang, { regions, strict })
    .filter((v) => localOnly ? !isOnlineVoice(v) : available(v));
  const chosen = voiceURI && voices.find((v) => v.voiceURI === voiceURI);
  if (chosen) return chosen;
  const local = (v) => !isOnlineVoice(v);
  const usable = voices.filter((v) => !['novelty', 'basic'].includes(voiceQuality(v)));
  const matches = usable.filter((v) => regionIndex(v, regions) >= 0);
  if (lang === 'ar-SA') {
    // The Android engine may list a general Arabic download as ar or ar-XA.
    // Prefer a known Standard Arabic accent, then that download, then a dialect.
    const installed = matches.find(local)
      || usable.find((v) => local(v) && ['ar', 'ar-xa'].includes(voiceLang(v)));
    const standard = (NATIVE && installed) || matches[0] || installed;
    if (standard) return standard;
  }
  if (NATIVE) return matches.find(local) || voices.find(local) || matches[0] || voices[0] || null;
  // A closer accent alone shouldn't switch the browser to an online provider.
  const match = matches.find((v) => local(v) || isOnlineVoice(voices[0]));
  if (match) return match;
  return voices[0] || null;
}

/** On Android, opens the system screen for installing text-to-speech voice data. */
export const canInstallVoices = () => NATIVE && nativePlatform() === 'android' && hasPlugin('TextToSpeech');
export const installVoices = () => TTS.openInstall().catch(() => {});

// Bumped by cancelSpeech(), so a native speak() still waiting for the voice
// list doesn't start talking after the learner has moved on.
let speechGen = 0;
let interruptNativeSpeech;

// A recording can outlive the model that introduced it. A new voice silences
// private playback. A mic request or background event also retires pending
// comparisons, even while the model is between lines or a prompt is open.
const comparisonListeners = new Set();
export function onComparisonInterrupt(stop) {
  comparisonListeners.add(stop);
  return () => comparisonListeners.delete(stop);
}

// Android drops callbacks when the queue is flushed. iOS may complete a
// cancelled utterance as if it played. Retire the JS caller on either OS
// without imposing a time limit on long readings.
// `release`: the microphone opens next (see TextToSpeechPlugin.swift; Android
// has no such option and ignores it).
function stopNativeSpeech(options) {
  speechGen++;
  interruptNativeSpeech?.(false);
  interruptNativeSpeech = null;
  return TTS.stop(options).catch(() => {});
}

async function speakNative(text, { lang, rate, strict, localOnly }, v, gen) {
  if (!v) {
    // No voice for this language. Android ignores a failed setLanguage() and
    // keeps its last voice (Ukrainian read by the Turkish voice), so stay
    // silent unless the engine lists no voices at all and says it can.
    if (strict || localOnly || nativeVoices.length) return false;
    const supported = await TTS.isLanguageSupported({ lang }).then((r) => !!r?.supported, () => false);
    if (!supported || gen !== speechGen || nativeLookupFailed || nativeVoices.length) return false;
  }
  const index = v ? nativeVoices.indexOf(v) : -1;
  if (v && index < 0) return false;
  return TTS.speak({
    text,
    lang: v?.lang?.replace('_', '-') || lang,
    rate,
    // "playback" so audio is heard even with the iPhone's silent switch on.
    category: 'playback',
    queueStrategy: 0,
    ...(index >= 0 ? { voice: index } : {}),
  }).then(() => true, () => false);
}

/** Resolves once the browser has listed its voices, or after `ms`. */
function voicesSettled(ms) {
  if (voicesLoaded) return Promise.resolve();
  return new Promise((resolve) => {
    const off = onVoicesChanged(() => { if (voicesLoaded) { off(); resolve(); } });
    setTimeout(() => { off(); resolve(); }, ms);
  });
}

/** One utterance in the browser. Only a completed utterance counts as successful. */
function utter(text, { lang, rate, voice }, onFail) {
  return new Promise((resolve) => {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang || lang;
    u.rate = rate;
    if (voice) u.voice = voice;
    let settled = false;
    let timer;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    u.onend = () => done(true);
    u.onerror = (e) => {
      if (settled) return;
      // An online voice that fails (offline, server error) gets one retry with a local voice.
      if (!/interrupted|canceled/.test(e?.error || '') && onFail) done(onFail());
      else done(false);
    };
    // A missing completion cannot authorize automatic playback of a private recording.
    timer = setTimeout(() => done(false), 2000 + text.length * 250);
    synth.speak(u);
  });
}

// Resolve the dialect, text and native index against the same list. A new
// tap supersedes pending lookups and retries as well as active playback.
function withVoices(play, onLookupFailure) {
  if (inactive || !ttsSupported() || (micInUse() && !hasAudioFocus())) return Promise.resolve(false);
  // The microphone would hear the word and score it as the learner's own.
  captureRevision++; // nor may a second try in another dialect open it again
  microphone?.abort();
  comparisonListeners.forEach(stop => stop('voice'));
  if (interruptNativeSpeech) stopNativeSpeech();
  const gen = ++speechGen;
  const ready = () => gen === speechGen ? play(gen) : false;
  // An index from a previous lookup could now address another language or
  // an online voice. Only a successful lookup may start native playback.
  if (NATIVE) {
    const interrupted = new Promise(resolve => { interruptNativeSpeech = resolve; });
    // On the first tap, share the in-flight list with the picker and its
    // retry loop. Playback only waits for this bounded lookup.
    requestVoices();
    const stopped = pendingIOSStop;
    const playback = fetchNativeVoices().then(async (fresh) => {
      if (stopped && !await stopped) return false;
      if (fresh) return ready(); // [] still permits a checked language fallback.
      if (gen === speechGen) onLookupFailure?.();
      return false;
    });
    return Promise.race([interrupted, playback])
      .then(ok => gen === speechGen && ok)
      .finally(() => { if (gen === speechGen) interruptNativeSpeech = null; });
  }
  // Safari requires speech to start inside the tap when voices are ready.
  const playback = voicesLoaded ? ready() : voicesSettled(VOICE_LOOKUP_MS).then(ready);
  return Promise.resolve(playback).then(ok => gen === speechGen && ok);
}

function playVoice(text, opts, gen, alternate) {
  const voice = pickVoice(opts.lang, opts);
  if (!voice && !NATIVE) return Promise.resolve(false);
  const retry = async () => {
    if (gen !== speechGen) return false;
    // An online attempt can outlive an install or removal. Resolve the local
    // voice and any alternate dialect against a new list, under the same tap.
    if (NATIVE && (!await fetchNativeVoices() || gen !== speechGen)) return false;
    const local = pickVoice(opts.lang, { ...opts, localOnly: true });
    if (!local) return alternate ? alternate() : false;
    return NATIVE ? speakNative(text, opts, local, gen) : utter(text, { ...opts, voice: local });
  };
  const fallback = voice && isOnlineVoice(voice) ? retry : null;
  if (!NATIVE) return utter(text, { ...opts, voice }, fallback);
  return speakNative(text, opts, voice, gen).then((ok) => !ok && fallback ? fallback() : ok);
}

export function speak(text, { lang, rate = 0.9, voiceURI, regions = [lang], strict = false } = {}) {
  return withVoices((gen) => playVoice(text, { lang, rate, voiceURI, regions, strict }, gen));
}

// A comparison must play the selected voice. Lesson playback can recover from
// a failed online voice, but doing so here makes different rows sound alike.
export function previewVoice(text, selected, rate, onUnavailable) {
  return withVoices(async (gen) => {
    const lang = selected.lang;
    const voice = voicesFor(lang, { strict: true }).find((v) => v.voiceURI === selected.voiceURI
      && isOnlineVoice(v) === isOnlineVoice(selected) && available(v));
    const ok = !!voice && await (NATIVE
      ? speakNative(text, { lang, rate, strict: true }, voice, gen)
      : utter(text, { lang, rate, voice }));
    if (!ok && gen === speechGen) onUnavailable?.();
    return ok;
  }, onUnavailable);
}

// ---------- Speaking a language pack's entries ----------

/** Slow playback of one word: a lower rate, but not so low that the voice distorts. */
export const slowRate = (rate) => Math.max(0.5, rate * 0.75);
/** Slow playback of a phrase: pauses between the words do the slowing, the voice stays natural. */
export const phraseRate = (rate) => Math.max(0.5, rate * 0.9);

const NO_VOICE_TOAST_MS = 8000;
let lastNoVoiceToast = 0;

/**
 * A short toast for a tap that found no voice (the banners on the word page,
 * Settings and Pronunciation hold the platform's how-to, pack.voiceHelp).
 */
export const needsConnection = (lang) => !isOnline() && voicesFor(lang).length > 0 && !canSpeak(lang);
/** Every voice of this device for the language needs the internet. */
const onlyOnline = (lang) => { const all = voicesFor(lang); return all.length > 0 && all.every(isOnlineVoice); };
export const noVoiceMessage = (pack) => onlyOnline(pack.speechLang)
  ? tx('Reconnect or install an offline {0} voice to hear this.', courseName(pack))
  : tx('No {0} voice on this device - see Settings to add one.', courseName(pack));

/**
 * Why a try was silent: the voices cannot be checked, there is none for the language, or all of them need the internet.
 * null: a voice of this device was there and failed. The page of the Android app is never told that the connection is
 * gone (navigator.onLine stays true there), so only the failed try shows it.
 */
export const whySilent = (pack, lang = pack.speechLang) => (nativeLookupFailed ? tx('Couldn’t check voices. Tap to try again.')
  : canSpeak(lang) === false || onlyOnline(lang) ? noVoiceMessage(pack) : null);

/**
 * Speak an entry ({ tr, … }), a string or a resolved { text, lang } through
 * the pack: pack.speech() decides what the voice reads and in which locale.
 * A regional form (Egyptian Arabic) is read by a voice from that region, or
 * as the pack's `alt` by another voice of the language. `slow` uses the
 * pause-chunked text for phrases and a floor on the rate for single words.
 * `onNoVoice(message)` hears about a missing voice (at most every few seconds).
 * `auto`: not asked for by a tap, so it never cuts off someone at the microphone.
 */
export function sayFor(pack, target, { slow = false, rate = 0.9, voices = {}, onNoVoice, auto = false } = {}) {
  if (auto && micInUse()) return Promise.resolve(false);
  const sp = pack.speech(target);
  const go = (v, gen, localOnly = false) => {
    const phrase = slow && v.slow && v.slow !== v.text ? v.slow : null;
    const strict = v === sp && !!sp.alt;
    // An online Egyptian voice can fail mid-session. Switch the reading as
    // well as the voice if only a local Standard Arabic voice remains.
    return playVoice(phrase || v.text, {
      lang: v.lang,
      rate: !slow ? rate : phrase ? phraseRate(rate) : slowRate(rate),
      // The course key belongs to the primary selector. A regional
      // selector on Automatic must not inherit its saved online voice.
      voiceURI: voices?.[v.lang] ?? (v.lang === pack.speechLang ? voices?.[pack.code] : ''),
      regions: v.regions || [v.lang],
      strict, localOnly,
    }, gen, strict ? () => go(sp.alt, gen, true) : null);
  };
  const said = withVoices((gen) => go(sp.alt && !hasRegionVoice(sp.lang) ? sp.alt : sp, gen));
  if (onNoVoice) {
    const gen = speechGen;
    said.then((ok) => {
      if (ok || gen !== speechGen || Date.now() - lastNoVoiceToast < NO_VOICE_TOAST_MS) return;
      const why = whySilent(pack, sp.lang);
      if (!why) return;
      lastNoVoiceToast = Date.now();
      onNoVoice(why);
    });
  }
  return said;
}

export function cancelSpeech() {
  if (NATIVE) { stopNativeSpeech(); return; }
  speechGen++;
  if (synth) synth.cancel();
}

/** True when the learner has to tap again to finish (iOS doesn't detect the end of speech). */
export const manualStop = () => NATIVE && nativePlatform() === 'ios';

function nativeError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  if (err?.code === 'audio-capture' || msg === 'audio-capture' || msg === 'audio recording error') return 'audio-capture';
  // Apple's answers to silence. The text is in the phone's language, so go by the code.
  if (/^kAFAssistantErrorDomain (203|1110)$/.test(err?.code)) return 'no-speech';
  if (/interrupted/.test(msg)) return 'aborted'; // a phone call, or the app left the front
  if (/permission|denied|not authori[sz]ed|insufficient/.test(msg)) return 'not-allowed';
  if (/no match|no speech|didn.?t|1110|timeout|speech timeout/.test(msg)) return 'no-speech';
  if (/network|server|connection/.test(msg)) return 'network';
  if (/already in use|busy|ongoing/.test(msg)) return 'busy';
  if (/language/.test(msg)) return 'language-not-supported';
  return 'unknown';
}

// Only one exercise may own the microphone, including while permission is pending.
let microphone;
let captureRevision = 0;
let nativeListener;
let pendingIOSStop;

// The iOS plugin resolves stop after closing audio input. Its final transcript
// arrives separately. Android posts the stop and never resolves the bridge call.
function stopNativeMic() {
  const stopped = STT.stop().then(() => true, () => false);
  if (nativePlatform() !== 'ios') return;
  let timer;
  const pending = Promise.race([
    stopped,
    new Promise(resolve => { timer = setTimeout(() => resolve(false), 2000); }),
  ]).finally(() => {
    clearTimeout(timer);
    if (pendingIOSStop === pending) pendingIOSStop = null;
  });
  pendingIOSStop = pending;
}

// A system permission sheet can interrupt either phone. Keep only that
// request through temporary inactivity, never live input or a comparison.
let inactive = false;
let permissionPrompt;

// A queued Mine tap can arrive after the OS has covered the app or while
// another exercise owns the microphone. Neither may play a private recording.
function hasAudioFocus() {
  const doc = globalThis.document;
  return !inactive && !doc?.hidden && doc?.visibilityState !== 'hidden' && doc?.hasFocus?.() !== false;
}
/** Includes permission checks, live input and the final result after Stop. */
export const micInUse = () => !!(microphone || permissionPrompt || pendingIOSStop);
export const canPlayRecording = () => hasAudioFocus() && !micInUse();

// Count pending voice lookups and permission prompts as well as live audio.
export const nativeAudioBusy = () => !!(inactive || micInUse() || interruptNativeSpeech);
function finishPrompt(owner) {
  if (permissionPrompt?.owner !== owner) return;
  permissionPrompt.resume?.();
  permissionPrompt = null;
}
function resumePrompt() {
  // App activation and WebView focus may arrive in either order.
  if (permissionPrompt?.resume && hasAudioFocus()) finishPrompt(permissionPrompt.owner);
}
function waitForActivation(owner) {
  // The user can take as long as needed to grant permission. Bound only
  // the interval between a grant and the app regaining focus.
  return new Promise(resolve => {
    const timer = setTimeout(() => owner.abort(), 2000);
    permissionPrompt.resume = () => { clearTimeout(timer); resolve(); };
  });
}
if (NATIVE && hasPlugin('SpeechRecognition')) {
  // Permission callbacks can start the engine after an earlier stop was ignored.
  // The plugin does not tag these events with a session ID. Only stop a late
  // engine when no current attempt is expecting it.
  STT.addListener('listeningState', (event) => {
    if (event?.status === 'started' && !nativeListener) stopNativeMic();
  }).catch(() => {});
}
function interruptCapture(reason) {
  if (reason !== 'inactive' || !microphone || permissionPrompt?.owner !== microphone) {
    captureRevision++; // also invalidate any pending language retry between recognisers
    microphone?.abort();
  }
  comparisonListeners.forEach(stop => stop('capture'));
  // Retire an in-flight lookup as well as a live utterance. A denied mic
  // request may return before native recognition ever reaches TTS.stop().
  if (interruptNativeSpeech) stopNativeSpeech();
}
function beginCapture() {
  interruptCapture();
  if (!NATIVE) cancelSpeech();
  microphone = new AbortController();
  return microphone;
}
function endCapture(owner) {
  finishPrompt(owner);
  if (microphone === owner) microphone = null;
}
if (NATIVE && hasPlugin('App')) {
  // Capacitor on Android emits pause at onPause, even while the activity
  // remains visible. Only onStop sends isActive:false. iOS reverses these
  // roles. Both send isActive:true when the app becomes active again.
  const android = nativePlatform() === 'android';
  onAppPause(() => {
    // A pause can be delivered before the accompanying state change.
    inactive = true;
    interruptCapture(android ? 'inactive' : 'background');
  });
  plugin('App').addListener('appStateChange', (state) => {
    if (state?.isActive === false) {
      inactive = true;
      interruptCapture(android ? 'background' : 'inactive');
    } else if (state?.isActive === true) {
      inactive = false;
      resumePrompt();
      if (android) checkRecognition();
    }
  }).catch(() => {});
}
// A system overlay or another window can take focus without a native pause.
// Preserve a pending permission prompt on blur. Hiding the page ends it.
if (typeof document !== 'undefined') {
  document.addEventListener?.('visibilitychange', () => {
    if (document.hidden || document.visibilityState === 'hidden') interruptCapture();
    else resumePrompt();
  });
}
if (typeof window !== 'undefined') {
  window.addEventListener?.('blur', () => {
    if (NATIVE) interruptCapture('inactive');
    else comparisonListeners.forEach(stop => stop('capture'));
  });
  window.addEventListener?.('focus', resumePrompt);
  window.addEventListener?.('pagehide', interruptCapture);
}

function listenNative({ lang, maxAlternatives, timeout, long }) {
  const ios = nativePlatform() === 'ios';
  const aborted = { ok: false, error: 'aborted' };
  if (!hasAudioFocus()) return { result: Promise.resolve(aborted), stop() {} };
  const owner = beginCapture();
  let stopped = false;
  let started = false;
  let expired = false;
  let timer;
  let finish;
  const interrupted = new Promise((resolve) => { finish = resolve; });
  function stop(timedOut = false) {
    if (stopped) return;
    stopped = true;
    expired = timedOut;
    if (expired) captureRevision++; // accept final words, never reopen the mic on a late error
    if (nativeListener === owner) nativeListener = null;
    clearTimeout(timer);
    if (!started) { finish(aborted); return; }
    stopNativeMic();
    // Give the recogniser a chance to return the final words. A missing callback
    // must not leave the mic button stuck or stop a later exercise.
    timer = setTimeout(() => finish({ ok: false, error: 'no-speech' }), 2000);
  }
  owner.signal.addEventListener('abort', () => { stop(); finish(aborted); });
  const attempt = (async () => {
    try {
      if (ios && lang) {
        // A missing SFSpeechRecognizer can leave the native promise pending.
        // Report an unsupported locale separately from a failed lookup.
        const languages = await Promise.race([
          STT.getSupportedLanguages().then((r) => r?.languages, () => null),
          new Promise((resolve) => { timer = setTimeout(() => resolve(null), 3000); }),
        ]);
        clearTimeout(timer);
        if (stopped) return aborted;
        // Don't prompt for permissions or start the mic on a failed lookup.
        // A late response can't resume this attempt or take over a new one.
        if (!Array.isArray(languages) || !languages.length) return { ok: false, error: 'locale-unavailable' };
        const key = (locale) => locale.toLowerCase().replace('_', '-');
        if (!languages.some((locale) => typeof locale === 'string' && key(locale) === key(lang))) {
          return { ok: false, error: 'language-not-supported' };
        }
      }
      // On iOS checkPermissions reports only speech authorization. Wait for
      // the microphone permission too before starting the recording timer.
      let perm = ios ? null : await STT.checkPermissions();
      if (stopped) return aborted;
      if (perm?.speechRecognition !== 'granted') {
        permissionPrompt = { owner };
        perm = await STT.requestPermissions();
      }
      if (stopped) return aborted;
      if (perm?.speechRecognition !== 'granted') return { ok: false, error: 'not-allowed' };
      if (!hasAudioFocus() && permissionPrompt?.owner === owner) await waitForActivation(owner);
      finishPrompt(owner);
      if (stopped || !hasAudioFocus()) return aborted;
      await stopNativeSpeech({ release: true }); // never play a pending word over the recording
      if (stopped) return aborted;
      started = true;
      nativeListener = owner;
      // iOS keeps listening until told to stop, so cap the attempt's length
      // (a long line asked for with maxMs gets all of it).
      const limit = manualStop() && !long ? Math.min(timeout, 4000) : timeout;
      timer = setTimeout(() => stop(true), limit);
      const r = await STT.start({ language: lang, maxResults: maxAlternatives, partialResults: false, popup: false });
      const matches = (r?.matches || []).filter(Boolean);
      if (!matches.length) return { ok: false, error: stopped && !expired && !ios ? 'aborted' : 'no-speech' };
      return { ok: true, alternatives: matches.map((transcript) => ({ transcript, confidence: null })) };
    } catch (err) {
      return { ok: false, error: nativeError(err) };
    }
  })();
  const result = Promise.race([attempt, interrupted]).finally(() => {
    clearTimeout(timer);
    started = false;
    if (nativeListener === owner) nativeListener = null;
    endCapture(owner);
  });
  return { result, stop };
}

/** The alternatives of several recognised segments joined: the k-th of each, or its best. */
function joinSegments(all, max) {
  const best = (s) => s[0].transcript.trim();
  // Chrome on Android repeats the earlier segments in each new one (“bugün”,
  // “bugün hava”): a segment the next one starts with is dropped.
  const heard = all.filter((s) => s?.length);
  const repeats = (next, s) => next && (best(next) === best(s) || best(next).startsWith(`${best(s)} `));
  const segments = heard.filter((s, i) => !repeats(heard[i + 1], s));
  const n = Math.min(max, Math.max(...segments.map((s) => s.length)));
  return Array.from({ length: n }, (_, k) => ({
    transcript: segments.map((s) => (s[k] || s[0]).transcript.trim()).join(' '),
    confidence: Math.min(...segments.map((s) => (s[k] || s[0]).confidence ?? 1)),
  }));
}

/**
 * Listen for one utterance.
 * `maxMs` lets the learner speak for longer than the default 8 s (a whole
 * line or a short speech): the browser then keeps listening through pauses
 * and the segments it heard are joined.
 * Returns { result: Promise<{ok, alternatives?, error?}>, stop() }.
 */
export function listen({ lang, maxAlternatives = 5, timeout = 8000, maxMs } = {}) {
  const long = maxMs != null;
  const limit = long ? maxMs : timeout;
  if (NATIVE) {
    if (!nativeRecognition) return { result: Promise.resolve({ ok: false, error: 'unsupported' }), stop() {} };
    return listenNative({ lang, maxAlternatives, timeout: limit, long });
  }
  if (!Recognition) {
    return { result: Promise.resolve({ ok: false, error: 'unsupported' }), stop() {} };
  }
  const r = new Recognition();
  r.lang = lang;
  r.interimResults = false;
  r.continuous = long;
  r.maxAlternatives = maxAlternatives;
  const owner = beginCapture();

  let finish;
  const segments = [];
  const heard = () => (segments.some((s) => s?.length) ? { ok: true, alternatives: joinSegments(segments, maxAlternatives) } : null);
  const result = new Promise((resolve) => {
    let settled = false;
    let timer;
    finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      endCapture(owner);
      try { r.abort(); } catch { /* already stopped */ }
      resolve(res);
    };
    // Interruptions must discard even final segments accumulated before a
    // longer utterance finished. The explicit Stop button still scores them.
    owner.signal.addEventListener('abort', () => finish({ ok: false, error: 'aborted' }), { once: true });
    r.onresult = (e) => {
      if (settled) return;
      if (!long) {
        const res = e.results[0];
        finish({ ok: true, alternatives: Array.from(res, (a) => ({ transcript: a.transcript, confidence: a.confidence })) });
        return;
      }
      for (let i = e.resultIndex ?? 0; i < e.results.length; i++) {
        if (e.results[i].isFinal !== false) segments[i] = Array.from(e.results[i], (a) => ({ transcript: a.transcript, confidence: a.confidence }));
      }
    };
    r.onerror = (e) => finish(heard() || { ok: false, error: e.error || 'unknown' });
    r.onend = () => finish(heard() || { ok: false, error: 'no-speech' });
    // A long attempt is stopped (not aborted) at its limit, so what was said so far still counts.
    timer = setTimeout(() => {
      if (!long) { finish({ ok: false, error: 'no-speech' }); return; }
      captureRevision++; // the browser can report a language error while stopping
      try { r.stop(); } catch { /* ignore */ }
      timer = setTimeout(() => finish(heard() || { ok: false, error: 'no-speech' }), 1500);
    }, limit);
    try {
      r.start();
    } catch (err) {
      finish({ ok: false, error: err?.name === 'NotAllowedError' ? 'not-allowed' : 'unknown' });
    }
  });

  return { result, stop: () => { try { r.stop(); } catch { /* ignore */ } } };
}

/** Score words and reader lines with the requested dialect first. Only an
 * unsupported locale permits one retry in the course's default language. */
export function listenFor(pack, entry, { maxMs } = {}) {
  const lang = pack.speech?.(entry)?.lang || pack.speechLang;
  let attempt = listen({ lang, maxMs });
  if (!pack.speechLang || lang === pack.speechLang) return attempt;
  const revision = captureRevision;
  let stopped = false;
  const result = attempt.result.then(first => {
    if (first.ok || first.error !== 'language-not-supported') return first;
    if (stopped || revision !== captureRevision) return { ok: false, error: 'aborted' };
    attempt = listen({ lang: pack.speechLang, maxMs });
    return attempt.result;
  });
  return { result, stop() { stopped = true; attempt.stop(); } };
}

/** What went wrong, for the learner: the message for a recogniser's error code, in their language. */
export const recognitionError = (code) => (Object.hasOwn(RECOGNITION_ERRORS, code) ? tx(RECOGNITION_ERRORS[code]) : null);
export const RECOGNITION_ERRORS = {
  'not-allowed': NATIVE
    ? 'Microphone or speech recognition access is off. Turn it on for Verbuzo in your phone’s Settings.'
    : 'Microphone access is blocked. Allow the microphone for this site in your browser settings.',
  'service-not-allowed': 'Speech recognition is blocked in this browser. Try Chrome, Edge or Safari.',
  'no-speech': 'I didn’t catch that - tap the mic and speak a little louder.',
  'audio-capture': 'Microphone unavailable. Check your audio input, then tap the mic to try again.',
  network: 'Speech recognition needs an internet connection.',
  busy: 'The microphone is busy - wait a moment and try again.',
  'language-not-supported': 'Speech recognition on this device doesn’t support this language.',
  'locale-unavailable': 'Couldn’t check this language. Tap the mic to try again.',
  unsupported: NATIVE
    ? 'Speech recognition isn’t available on this device.'
    : 'Speech recognition isn’t available in this browser. Try Chrome, Edge or Safari.',
  aborted: 'Stopped.',
  unknown: 'Something went wrong with speech recognition. Please try again.',
};

/**
 * Record locally. An interrupted clip is discarded and resolves to null.
 * The view can cancel even before getUserMedia returns, while a permission
 * prompt is still open. Release tracks synchronously before OS suspension.
 */
export async function startRecording({ maxMs = 5000, signal } = {}) {
  if (signal?.aborted || (NATIVE && !hasAudioFocus())) return null;
  const owner = beginCapture();
  const cancel = () => owner.abort();
  signal?.addEventListener('abort', cancel);
  const chunks = [];
  let stream, rec, timer, resolveClip;
  let stopping = false;
  let settled = false;
  const stopped = new Promise((resolve) => { resolveClip = resolve; });
  const sourceEnded = () => { if (!stopping) cancel(); };
  function release() {
    const active = stream;
    stream = null;
    active?.getTracks().forEach((track) => {
      track.removeEventListener?.('ended', sourceEnded);
      track.stop();
    });
  }
  function finish(keep) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    release();
    signal?.removeEventListener('abort', cancel);
    endCapture(owner);
    let url = null;
    if (keep && !owner.signal.aborted && chunks.length) {
      try { url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); }
      catch { /* A failed clip must not replace the previous recording. */ }
    }
    chunks.length = 0;
    resolveClip(url);
  }
  function stop() {
    if (stopping || settled) return stopped;
    // An interrupted source may have stopped before its event reaches us.
    if (rec.state === 'inactive' || stream?.getTracks().some(track => track.readyState === 'ended')) {
      finish(false);
      return stopped;
    }
    stopping = true;
    clearTimeout(timer);
    // A normal stop delivers the last chunk asynchronously. Give up if the
    // WebView never sends its final event, without keeping the mic open.
    timer = setTimeout(() => finish(false), 2000);
    try { rec.stop(); }
    catch { finish(false); }
    finally { release(); }
    return stopped;
  }
  owner.signal.addEventListener('abort', () => {
    if (rec) stop();
    finish(false);
  }, { once: true });
  try {
    // getUserMedia cannot be cancelled. Free the UI immediately on abort,
    // and release any late grant without letting it start a new recorder.
    if (manualStop()) {
      await Promise.race([stopNativeSpeech({ release: true }), stopped]);
      if (settled) return null;
      if (!hasAudioFocus()) { finish(false); return null; }
    }
    // Only an actual permission request may survive temporary inactivity.
    if (NATIVE) permissionPrompt = { owner };
    const permission = navigator.mediaDevices.getUserMedia({ audio: true }).then((granted) => {
      stream = granted;
      if (settled) release();
    });
    await Promise.race([permission, stopped]);
    if (settled) return null;
    if (NATIVE && !hasAudioFocus()) {
      const tracks = stream.getTracks().filter(track => track.enabled);
      for (const track of tracks) track.enabled = false;
      await waitForActivation(owner);
      if (settled) return null;
      if (!hasAudioFocus()) { finish(false); return null; }
      for (const track of tracks) track.enabled = true;
    }
    finishPrompt(owner);
    for (const track of stream.getTracks()) {
      if (track.readyState === 'ended') { finish(false); return null; }
      track.addEventListener?.('ended', sourceEnded);
    }
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (!settled && e.data.size) chunks.push(e.data); };
    // An error can be followed by dataavailable and stop with a partial clip.
    rec.onerror = () => finish(false);
    // A lost input can also deliver dataavailable and stop without an error.
    // Keep only an explicit Stop or a completed recording timer.
    rec.onstop = () => finish(stopping);
    rec.start();
    if (!settled) timer = setTimeout(stop, maxMs);
    return { stopped, stop };
  } catch (error) {
    finish(false);
    throw error;
  }
}
