import test from 'node:test';
import assert from 'node:assert/strict';
import en from '../js/languages/en/index.js';
import { texts } from '../js/languages/en/texts.js';
import { checkTyped, scoreWord } from '../js/compare.js';
import { canRolePlay, gapItems, glossaryMissing, MIN_GAPS, practiceModes, textsWithWord } from '../js/reader.js';
import { sentencesFor } from '../js/sentences.js';

const spoken = (word, transcript) => scoreWord(en, word, [{ transcript, confidence: 0.99 }]);

test('English words, phrases and travel expressions support typing and speech', () => {
  assert.equal(en.speechLang, 'en-US');
  assert.ok(en.words.length >= 344);
  for (const word of en.words) {
    assert.match(word.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.equal(en.byId(word.id), word);
    assert.equal(checkTyped(en, word, word.tr).verdict, 'good', word.tr);
    assert.equal(spoken(word, word.tr).score, 1, word.tr);
    if (en.categories.find(c => c.id === word.cat).group === 'words') {
      assert.ok(word.ex?.[0] && word.ex?.[1], word.tr);
    }
  }
  assert.equal(en.byId('water').tr, 'water');
  assert.equal(en.byId('where-is-the-toilet').tr, 'Where is the toilet?');
  assert.ok(sentencesFor(en, 'all').length >= 300);
});

test('English accepts expanded contractions and regional variants without losing negation', () => {
  for (const [id, text] of [
    ['i-dont-understand', 'I do not understand.'], ['i-dont-understand', 'I DON’T understand'],
    ['i-cant-believe-it', 'I cannot believe it!'], ['neighbor', 'neighbour'],
    ['im-lost', 'I am lost'], ['email', 'e-mail'],
  ]) {
    assert.equal(checkTyped(en, en.byId(id), text).verdict, 'good', text);
    assert.equal(spoken(en.byId(id), text).score, 1, text);
  }
  for (const [id, text] of [['i-dont-understand', 'I understand.'], ['i-cant-believe-it', 'I can believe it!']]) {
    assert.notEqual(checkTyped(en, en.byId(id), text).verdict, 'good');
    assert.equal(spoken(en.byId(id), text).match, 'negation');
  }
});

test('English speech recognition accepts digits from zero to a million', () => {
  const numbers = en.words.filter(w => w.n != null);
  assert.ok(numbers.length >= 22);
  for (const word of numbers) assert.equal(spoken(word, String(word.n)).score, 1, word.tr);
  assert.equal(spoken(en.byId('million'), '1,000,000').score, 1);
});

test('English pronunciation and sound drills account for stress and silent letters', () => {
  assert.equal(en.alphabet.length, 26);
  assert.equal(en.analyze(en.byId('hello')).words[0].stressIndex, 1);
  assert.equal(en.analyze(en.byId('island')).ipa, 'ˈaɪ.lənd');
  assert.ok(en.hasSound('w-v', en.byId('water')));
  assert.ok(!en.hasSound('w-v', en.byId('write')));
  for (const { id } of en.soundTips) assert.ok(en.words.filter(w => en.hasSound(id, w)).length >= 8, id);
  for (const word of en.words) {
    const analysis = en.analyze(word);
    assert.ok(analysis.ipa && !analysis.ipa.includes('?'), word.tr);
    assert.ok(analysis.respell, word.tr);
    // Seen on a phone in December 2026: "good night" was "gud neyet", and so were 53 of the 344 entries.
    assert.doesNotMatch(analysis.respell, /eye/i, `${word.tr}: ${analysis.respell}`);
    assert.equal(analysis.chipsSpeakable, false);
  }
});

function checkQuiz(quiz) {
  assert.ok(quiz.length >= 4);
  for (const { q, options, answer, explain } of quiz) {
    assert.equal(new Set(options).size, 4, q);
    assert.ok(options[answer] && explain, q);
  }
}

test('Graded English lessons and readings include quizzes, gaps, role play and recording', () => {
  assert.ok(en.grammar.length >= 16);
  for (const lesson of en.grammar) checkQuiz(lesson.quiz);
  assert.ok(canRolePlay(texts[0]));
  assert.ok(en.words.filter(w => textsWithWord(en, texts, w.id).length).length >= 150);
  assert.ok(texts.some(t => practiceModes(t).includes('record')));
  for (const level of ['A1', 'A2', 'B1']) {
    assert.ok(en.grammar.some(l => l.level === level));
    assert.ok(texts.some(t => t.level === level));
  }
  for (const text of texts) {
    assert.deepEqual(glossaryMissing(en, text), []);
    assert.ok(gapItems(en, text).length >= MIN_GAPS, text.id);
    checkQuiz(text.questions);
  }
});
