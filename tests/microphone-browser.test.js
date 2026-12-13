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
  stop() { this.state = 'inactive'; this.onstop(); }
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
