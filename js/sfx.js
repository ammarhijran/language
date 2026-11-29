// Little sounds for the game moments: a right answer, a wrong one, a combo,
// the end of a round, a level, a quest and the daily chest. They are made on
// the spot from a few short tones (Web Audio), so there are no sound files to
// download, and they stay quiet: short, soft and well below the voice.
// Settings → Audio → "Sounds" turns them off (`settings.sounds`).
//
// Nothing plays before the learner has touched the page (browsers block it,
// and a sound out of nowhere would startle), while the voice is speaking a
// word, or when the app is in the background.

let audio = null;
let enabled = () => true;
let speaking = () => false;

/** Wire the switch and the voice in (app.js). */
export function initSfx({ isOn, isSpeaking } = {}) {
  if (isOn) enabled = isOn;
  if (isSpeaking) speaking = isSpeaking;
}

function context() {
  if (audio) return audio;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try { audio = new AC(); } catch { audio = null; }
  return audio;
}

/**
 * Notes: [frequency Hz, start s, length s, { type, gain }]. Each note fades in
 * and out quickly so nothing clicks.
 */
function play(notes, volume = 0.16) {
  if (!enabled() || speaking() || (typeof document !== 'undefined' && document.hidden)) return false;
  const ac = context();
  if (!ac) return false;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  const now = ac.currentTime + 0.01;
  const master = ac.createGain();
  master.gain.value = volume;
  master.connect(ac.destination);
  for (const [freq, at, len, opt = {}] of notes) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = opt.type || 'sine';
    osc.frequency.setValueAtTime(freq, now + at);
    if (opt.slide) osc.frequency.exponentialRampToValueAtTime(opt.slide, now + at + len);
    const peak = opt.gain ?? 1;
    gain.gain.setValueAtTime(0.0001, now + at);
    gain.gain.exponentialRampToValueAtTime(peak, now + at + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + at + len);
    osc.connect(gain).connect(master);
    osc.start(now + at);
    osc.stop(now + at + len + 0.02);
  }
  return true;
}

// The notes of a major chord, from C5: the right-answer chime climbs it.
const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568;

export const SOUNDS = {
  /** A right answer: two bright notes going up. */
  right: () => play([[E5, 0, 0.12, { type: 'triangle' }], [C6, 0.07, 0.22, { type: 'triangle' }]]),
  /** A wrong answer: a soft low bump, never harsh. */
  wrong: () => play([[220, 0, 0.18, { type: 'sine', slide: 160 }], [196, 0.09, 0.2, { type: 'sine', gain: 0.6 }]], 0.12),
  /** A combo milestone: a little run up the chord, higher for a longer combo. */
  combo: (n = 3) => {
    const lift = Math.min(4, Math.floor(n / 5));
    const k = 2 ** (lift / 12);
    return play([C5, E5, G5, C6].map((f, i) => [f * k, i * 0.055, 0.14, { type: 'triangle', gain: 0.8 }]));
  },
  /** The end of a round: a short fanfare. */
  complete: () => play([[G5, 0, 0.12, { type: 'triangle' }], [C6, 0.11, 0.12, { type: 'triangle' }], [E6, 0.22, 0.12, { type: 'triangle' }], [G6, 0.33, 0.38, { type: 'triangle' }]]),
  /** A new level, an achievement: a brighter fanfare with a shimmer. */
  level: () => play([[C5, 0, 0.14, { type: 'square', gain: 0.35 }], [E5, 0.1, 0.14, { type: 'square', gain: 0.35 }], [G5, 0.2, 0.14, { type: 'square', gain: 0.35 }],
    [C6, 0.3, 0.5, { type: 'triangle' }], [G6, 0.3, 0.5, { type: 'sine', gain: 0.4 }]]),
  /** A daily quest done. */
  quest: () => play([[G5, 0, 0.1, { type: 'triangle' }], [E6, 0.08, 0.26, { type: 'triangle' }]]),
  /** The chest opening: a rising sweep, then sparkles. */
  chest: () => play([[300, 0, 0.35, { type: 'sawtooth', slide: 900, gain: 0.25 }], [C6, 0.32, 0.1, { type: 'triangle' }], [E6, 0.4, 0.1, { type: 'triangle' }], [G6, 0.48, 0.4, { type: 'triangle' }]]),
  /** A tap on something playful (a path node, a chest that is not ready yet). */
  tap: () => play([[880, 0, 0.05, { type: 'sine', gain: 0.5 }]], 0.08),
};

export const sfx = (name, ...args) => { try { return SOUNDS[name]?.(...args) ?? false; } catch { return false; } };
