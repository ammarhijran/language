// Browser/PWA lifecycle without a native bridge or live audio.
import { test } from 'node:test';
import assert from 'node:assert/strict';

let current;
globalThis.document = Object.assign(new EventTarget(), { hidden: false });
globalThis.window = Object.assign(new EventTarget(), {
  SpeechRecognition: class {
    start() { current = this; }
    abort() { this.aborted = true; this.onend(); }
    stop() { this.onend(); }
  },
});
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) },
} });
globalThis.MediaRecorder = class {
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable({ data: new Blob(['sample']) });
    this.onstop();
  }
};
const speech = await import('../js/speech.js');

test('losing visibility, leaving the page and recording cancel recognition without scoring partial words', async () => {
  for (const event of ['visibilitychange', 'pagehide', 'record']) {
    const attempt = speech.listen({ lang: 'tr-TR', maxMs: 12000 });
    const rec = current;
    rec.onresult({ results: [[{ transcript: 'merhaba' }]] });
    if (event === 'record') {
      const clip = await speech.startRecording();
      URL.revokeObjectURL(await clip.stop());
    } else if (event === 'pagehide') {
      window.dispatchEvent(new Event(event));
    } else {
      document.hidden = true;
      document.dispatchEvent(new Event(event));
      document.hidden = false;
    }
    assert.ok(rec.aborted, event);
    rec.onresult({ results: [[{ transcript: 'late' }]] });
    assert.deepEqual(await attempt.result, { ok: false, error: 'aborted' });
  }
  const next = speech.listen({ lang: 'tr-TR', maxMs: 12000 });
  current.onresult({ results: [[{ transcript: 'selam' }]] });
  next.stop();
  assert.equal((await next.result).alternatives[0].transcript, 'selam');
});

// A voice that notes whether a microphone was still open when it began.
function fakeVoice(t, micOpen) {
  const saved = [window.speechSynthesis, globalThis.SpeechSynthesisUtterance];
  const said = [];
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  window.speechSynthesis = Object.assign(new EventTarget(), {
    getVoices: () => [{ lang: 'tr-TR', name: 'Test', voiceURI: 'tr', localService: true }],
    cancel() {},
    speak(u) { said.push([u.text, micOpen() ? 'mic open' : 'mic closed']); queueMicrotask(() => u.onend()); },
  });
  t.after(() => { [window.speechSynthesis, globalThis.SpeechSynthesisUtterance] = saved; });
  return said;
}

test('playing a word closes the microphone first, and what it had heard is not scored', async t => {
  const said = fakeVoice(t, () => !current.aborted);
  const { listen, speak } = await import('../js/speech.js?voice');
  for (const maxMs of [undefined, 12000]) {
    const attempt = listen({ lang: 'tr-TR', maxMs });
    if (maxMs) current.onresult({ results: [[{ transcript: 'merhaba' }]] });
    assert.equal(await speak('merhaba', { lang: 'tr-TR' }), true);
    assert.deepEqual(await attempt.result, { ok: false, error: 'aborted' });
  }
  assert.deepEqual(said, [['merhaba', 'mic closed'], ['merhaba', 'mic closed']]);
});

test('playing a word ends a recording instead of being recorded', async t => {
  const { tracks } = fakeRecorder(t);
  const said = fakeVoice(t, () => !tracks[0].stop.mock.callCount());
  const { startRecording, speak, micInUse } = await import('../js/speech.js?recording');
  const clip = await startRecording();
  assert.equal(micInUse(), true);
  assert.equal(await speak('merhaba', { lang: 'tr-TR' }), true);
  assert.equal(await clip.stopped, null);
  assert.equal(micInUse(), false);
  assert.deepEqual(said, [['merhaba', 'mic closed']]);
});

test('opening the microphone silences a word that is still playing or about to play', async t => {
  fakeRecorder(t);
  fakeVoice(t, () => false);
  const { startRecording, listen, speak } = await import('../js/speech.js?reverse');
  const cancel = t.mock.method(window.speechSynthesis, 'cancel', () => {});
  window.speechSynthesis.speak = () => {}; // still talking
  for (const open of [() => startRecording(), () => listen({ lang: 'tr-TR' })]) {
    const word = speak('merhaba', { lang: 'tr-TR' });
    const before = cancel.mock.callCount();
    const attempt = await open();
    assert.ok(cancel.mock.callCount() > before, 'the voice was cancelled');
    attempt.stop();
    void word;
  }
});

test('autoplay never cuts off someone at the microphone, a tap does', async t => {
  const said = fakeVoice(t, () => !current.aborted);
  const { listen, sayFor } = await import('../js/speech.js?auto');
  const pack = { code: 'tr', speechLang: 'tr-TR', speech: (text) => ({ text, lang: 'tr-TR' }) };
  const attempt = listen({ lang: 'tr-TR' });
  assert.equal(await sayFor(pack, 'merhaba', { auto: true }), false);
  assert.ok(!current.aborted);
  assert.deepEqual(said, []);
  assert.equal(await sayFor(pack, 'merhaba'), true);
  assert.equal((await attempt.result).error, 'aborted');
  assert.equal(await sayFor(pack, 'merhaba', { auto: true }), true, 'free again');
});

test('a word played between two dialect attempts leaves the microphone closed', async t => {
  fakeVoice(t, () => false);
  const { listenFor, speak } = await import('../js/speech.js?dialect');
  const pack = { speechLang: 'ar-SA', speech: () => ({ lang: 'ar-EG' }) };
  const attempt = listenFor(pack, 'x');
  const first = current;
  first.onerror({ error: 'language-not-supported' });
  const said = speak('x', { lang: 'tr-TR' });
  assert.deepEqual(await attempt.result, { ok: false, error: 'aborted' });
  assert.equal(await said, true);
  assert.equal(current, first, 'no second recognizer');
});

function fakeRecorder(t) {
  const previous = globalThis.MediaRecorder;
  t.after(() => { globalThis.MediaRecorder = previous; });
  const tracks = [];
  const recorders = [];
  const permission = t.mock.method(navigator.mediaDevices, 'getUserMedia', async () => {
    const track = Object.assign(new EventTarget(), { stop: t.mock.fn(), readyState: 'live' });
    tracks.push(track);
    return { getTracks: () => [track] };
  });
  const createURL = t.mock.method(URL, 'createObjectURL', () => 'blob:test');
  globalThis.MediaRecorder = class {
    mimeType = 'audio/mp4';
    start() { this.state = 'recording'; recorders.push(this); }
    stop() { this.state = 'inactive'; }
    data(text) { this.ondataavailable({ data: new Blob([text]) }); }
  };
  return { tracks, recorders, permission, createURL };
}

test('a normal stop releases the track now and waits for the last audio chunk', async t => {
  const { tracks, recorders, createURL } = fakeRecorder(t);
  const clip = await speech.startRecording();
  const rec = recorders[0];
  rec.data('first');
  assert.equal(clip.stop(), clip.stopped);
  assert.equal(tracks[0].stop.mock.callCount(), 1);
  assert.equal(createURL.mock.callCount(), 0);
  rec.data('last');
  rec.onstop();
  assert.equal(await clip.stopped, 'blob:test');
  const blob = createURL.mock.calls[0].arguments[0];
  assert.equal(blob.type, 'audio/mp4');
  assert.equal(await blob.text(), 'firstlast');
  rec.onstop();
  assert.equal(createURL.mock.callCount(), 1);
});

test('failed or empty recordings cannot turn into playable clips after late events', async t => {
  const { tracks, recorders, createURL } = fakeRecorder(t);
  for (const failure of ['encoder', 'stop', 'empty', 'background']) {
    const clip = await speech.startRecording();
    const rec = recorders.at(-1);
    if (failure !== 'empty') rec.data('partial');
    if (failure === 'stop') rec.stop = () => { throw new Error('stop failed'); };
    if (failure === 'encoder') rec.onerror();
    else clip.stop();
    if (failure === 'background') window.dispatchEvent(new Event('pagehide'));
    if (failure === 'empty') rec.onstop();
    assert.equal(await clip.stopped, null, failure);
    rec.data('late');
    rec.onstop();
    assert.equal(tracks.at(-1).stop.mock.callCount(), 1, failure);
    assert.equal(createURL.mock.callCount(), 0, failure);
  }
});

test('a missing final callback times out without interfering with the next recorder', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { tracks, recorders, createURL } = fakeRecorder(t);
  const clip = await speech.startRecording({ maxMs: 4000 });
  t.mock.timers.tick(4000);
  assert.equal(tracks[0].stop.mock.callCount(), 1);
  t.mock.timers.tick(2000);
  assert.equal(await clip.stopped, null);
  const next = await speech.startRecording();
  recorders[0].data('late');
  recorders[0].onstop();
  assert.equal(createURL.mock.callCount(), 0);
  assert.equal(tracks[1].stop.mock.callCount(), 0);
  next.stop();
  recorders[1].data('new');
  recorders[1].onstop();
  assert.equal(await next.stopped, 'blob:test');
});

test('abort resolves during the permission sheet and releases a late grant in isolation', async t => {
  const { tracks, recorders, permission, createURL } = fakeRecorder(t);
  let grant;
  permission.mock.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
  const controller = new AbortController();
  const pending = speech.startRecording({ signal: controller.signal });
  controller.abort();
  assert.equal(await pending, null);
  const next = await speech.startRecording();
  const lateTrack = { stop: t.mock.fn() };
  grant({ getTracks: () => [lateTrack] });
  await Promise.resolve();
  assert.equal(lateTrack.stop.mock.callCount(), 1);
  assert.equal(recorders.length, 1);
  assert.equal(tracks[0].stop.mock.callCount(), 0);
  window.dispatchEvent(new Event('pagehide'));
  assert.equal(await next.stopped, null);
  assert.equal(tracks[0].stop.mock.callCount(), 1);
  assert.equal(createURL.mock.callCount(), 0);
});

test('unsolicited recorder stops discard partial data, including a racing Stop tap', async t => {
  const { tracks, recorders, createURL } = fakeRecorder(t);
  for (const tap of [false, true]) {
    const clip = await speech.startRecording();
    const rec = recorders.at(-1);
    rec.data('partial');
    rec.state = 'inactive'; // source stopped before the queued stop event
    if (tap) clip.stop();
    rec.onstop();
    assert.equal(await clip.stopped, null);
    assert.equal(tracks.at(-1).stop.mock.callCount(), 1);
    assert.equal(createURL.mock.callCount(), 0);
  }
});

test('lost microphone ends the attempt immediately, even without a recorder callback', async t => {
  const { tracks, recorders, createURL } = fakeRecorder(t);
  const clip = await speech.startRecording({ maxMs: 90000 });
  t.after(() => clip.stop());
  recorders[0].data('partial');
  tracks[0].readyState = 'ended';
  tracks[0].dispatchEvent(new Event('ended'));
  assert.equal(tracks[0].stop.mock.callCount(), 1);
  assert.equal(await clip.stopped, null);
  const next = await speech.startRecording();
  recorders[0].data('late');
  recorders[0].onstop();
  tracks[0].dispatchEvent(new Event('ended'));
  assert.equal(createURL.mock.callCount(), 0);
  assert.equal(tracks[1].stop.mock.callCount(), 0);
  next.stop();
  recorders[1].data('fresh');
  recorders[1].onstop();
  assert.equal(await next.stopped, 'blob:test');
  assert.equal(createURL.mock.callCount(), 1);
});

test('a pending dialect retry cannot reopen the mic after Stop, pagehide or another exercise', async () => {
  const ar = { speechLang: 'ar-SA', speech: () => ({ lang: 'ar-EG' }) };
  for (const action of ['stop', 'leave', 'replace']) {
    const first = speech.listenFor(ar, {}, { maxMs: 12000 });
    const primary = current;
    primary.onerror({ error: 'language-not-supported' });
    let replacement;
    if (action === 'stop') first.stop();
    if (action === 'leave') window.dispatchEvent(new Event('pagehide'));
    if (action === 'replace') replacement = speech.listen({ lang: 'ja-JP' });
    const active = current;
    await Promise.resolve();
    assert.equal(current, active);
    assert.equal((await first.result).error, 'aborted');
    if (replacement) {
      current.onresult({ results: [[{ transcript: 'はい' }]] });
      assert.equal((await replacement.result).ok, true);
    }
  }
});

test('a track already ended before the grant or Stop tap cannot produce a recording', async t => {
  const { tracks, recorders, permission, createURL } = fakeRecorder(t);
  const ended = { readyState: 'ended', stop: t.mock.fn() };
  permission.mock.mockImplementationOnce(async () => ({ getTracks: () => [ended] }));
  assert.equal(await speech.startRecording(), null);
  assert.equal(ended.stop.mock.callCount(), 1);
  assert.equal(recorders.length, 0);
  const clip = await speech.startRecording();
  recorders[0].data('partial');
  tracks[0].readyState = 'ended';
  clip.stop();
  recorders[0].onstop();
  assert.equal(await clip.stopped, null);
  assert.equal(createURL.mock.callCount(), 0);
});

test('a browser language error after the line deadline cannot reopen the mic', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ar = { speechLang: 'ar-SA', speech: () => ({ lang: 'ar-EG' }) };
  const session = speech.listenFor(ar, {}, { maxMs: 12000 });
  const primary = current;
  primary.stop = () => primary.onerror({ error: 'language-not-supported' });
  t.mock.timers.tick(12000);
  await Promise.resolve();
  assert.equal(current, primary);
  assert.equal((await session.result).ok, false);
});
