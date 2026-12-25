import { makePack, pauseBetweenWords } from '../common.js';
import { categories, vocab } from './vocab.js';
import { alphabet, soundTips, minimalPairs } from './sounds.js';
import { analyze, hasSound } from './phonetics.js';
import { lessons } from './grammar.js';

export const normalize = value => value.normalize('NFC').toLowerCase()
  .replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const pack = makePack({
  code: 'en', name: 'English', nativeName: 'English', flag: '🇺🇸',
  speechLang: 'en-US', speechRegions: ['en-US', 'en-CA', 'en-GB', 'en-AU'],
  greeting: 'Hello', welcome: 'Welcome!',
  sampleWords: [['Hello', 'a greeting'], ['Thank you', 'show gratitude'], ['Good morning', 'an early greeting']],
  sampleSentence: 'Hello! Are you ready to learn English?',
  categories, vocab, grammar: lessons, alphabet, soundTips, minimalPairs, analyze, hasSound, normalize,
  alphabetIntro: 'English has 26 letters. A letter can have several sounds. Tap each example to hear the sound shown here.',
  pronHint: a => a.ipa.includes('?')
    ? 'The course pronunciation guide covers its own vocabulary. Listen to the full word for other spellings.'
    : 'The guide uses US English. Capitals mark stress. Tap a part to hear the whole word in context.',
  voiceHelp: {
    ios: 'In Settings, open Accessibility, then Read & Speak or Spoken Content. Under Voices, choose English and download a US voice.',
    android: 'Search Settings for Text-to-speech. Open the voice installer and choose English (United States).',
    mac: 'In System Settings, open Accessibility and Spoken Content. Manage system voices and download an English voice.',
    windows: 'Open Settings, Time & language, Speech, then Add voices. Choose English and restart the browser.',
    other: 'Install an English voice for your device, then reopen Verbuzo.',
  },
  negation: /\b(no|not|never|cannot|cant|dont|isnt|arent|doesnt|didnt|wont|wouldnt|hasnt|havent|shouldnt|couldnt)\b/,
  slowText: text => pauseBetweenWords(text, ',', { leans: w => /^(a|an|the|to|my|your)$/i.test(w) }),
});

export default pack;
