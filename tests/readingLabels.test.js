import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useLabels } from '../js/labels.js';
import { readingLabel as tr } from '../js/readingLabels.js';
import { pairToggleLabel, sideLabel } from '../js/components.js';
import { KINDS, REGISTERS, SHADOW_ROUNDS } from '../js/reader.js';

afterEach(() => useLabels('en'));

const prompts = ['Phrasebook', 'Search the phrasebook', 'Quick check', 'Next question', 'Play all', 'Add a text'];
const expected = {
  en: prompts,
  tr: ['İfade kitabı', 'İfade kitabında ara', 'Hızlı test', 'Sonraki soru', 'Tümünü dinle', 'Metin ekle'],
  uk: ['Розмовник', 'Пошук у розмовнику', 'Швидка перевірка', 'Наступне запитання', 'Слухати все', 'Додати текст'],
  ja: ['フレーズ集', 'フレーズ集を検索', '確認テスト', '次の問題', 'すべて再生', 'テキストを追加'],
  ar: ['دليل العبارات', 'ابحث في دليل العبارات', 'اختبار سريع', 'السؤال التالي', 'شغّل الكل', 'أضف نصًا'],
};

for (const [from, words] of Object.entries(expected)) {
  test(`reader, grammar and phrase controls use ${from} while the target stays independent`, () => {
    useLabels(from);
    assert.deepEqual(prompts.map(key => tr(key)), words);
    if (from === 'en') return;
    const labels = [
      ...Object.values(KINDS).flatMap(kind => [kind.one, kind.label]),
      ...Object.values(REGISTERS).map(reg => reg.label),
      ...SHADOW_ROUNDS.flatMap(round => [round.title, round.hint]),
      'Shown', 'On tap', 'Hidden', 'Listen first', 'Play slowly', 'Role-play',
      'Fill the gaps', 'Sleep timer off.', 'Practise your own text', 'All texts',
    ];
    for (const key of labels) assert.notEqual(tr(key), key, key);
    assert.notEqual(pairToggleLabel({ code: 'en' }), 'Polite ⇄ everyday');
    assert.notEqual(sideLabel({ code: 'ar' }, { dialect: 'Egyptian' }, true), '🗣️ Egyptian');
  });
}

test('counts can change order, and a title or search term stays literal', () => {
  useLabels('ja');
  assert.equal(tr('{0} / {1} correct', 3, 5), '5問中3問正解');
  const term = 'Next $& {0} <img>';
  assert.equal(tr('{0} found for “{1}”', 2, term), '「' + term + '」の検索結果は2件');
  useLabels('ar');
  assert.equal(tr('Next: {0}', 'Play all'), 'التالي: Play all');
  useLabels('en');
  assert.equal(tr('Next: {0}', term), 'Next: ' + term);
});

test('missing keys and unsupported locales use the original label', () => {
  useLabels('tr');
  assert.equal(tr('constructor'), 'constructor');
  useLabels('__proto__');
  assert.equal(tr('Play all'), 'Play all');
});
