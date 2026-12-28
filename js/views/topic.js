import { label as uiText } from '../labels.js';
import { groupHint, lessonText, practiseTopic } from './learn.js';
// A topic's page: progress, what to do with it (learn the next words,
// practise, build its sentences, say them, mark known ones) and every entry
// with its reading, register, other-register form, audio and ★.
import { h, icon, meter, set } from '../ui.js';
import { GROUPS, backLink, phraseRow, showMode, devicePref, setDevicePref, pairToggleLabel, glyph } from '../components.js';
import { status } from '../srs.js';
import { sentencesFor, MIN_SENTENCES } from '../sentences.js';
import { observeRecognition } from '../speech.js';
import { listText } from '../wordlist.js';
import { copyText } from '../native.js';

export default function topic(ctx, catId) {
  const { lang, store } = ctx;
  const t = lessonText(lang);
  const cat = lang.categories.find((c) => c.id === catId);
  if (!cat) {
    return h('div', { class: 'view' }, h('div', { class: 'summary' },
      h('h2', null, t('Topic not found', 'Konu bulunamadı', 'Тему не знайдено', 'トピックが見つかりません', 'لم يتم العثور على الموضوع')),
      h('a', { class: 'btn primary', href: '#/learn' }, t('All topics', 'Tüm konular', 'Усі теми', 'すべてのトピック', 'كل المواضيع'))));
  }
  const name = cat.own ? uiText('My words') : cat.name;
  const group = GROUPS.find((g) => g.id === (cat.group || 'words')) || GROUPS[0];
  const words = lang.wordsIn(cat.id);
  const cards = store.getCards(lang.code);
  const total = words.length;
  const learned = words.filter((w) => cards[w.id]).length;
  const unseen = total - learned;
  const size = Math.min(ctx.settings.lessonSize, unseen);
  const done = unseen === 0;
  const canBuild = sentencesFor(lang, cat.id, { cards }).length >= MIN_SENTENCES;
  const hasPairs = words.some((w) => w.pair);
  // Talk like a local is all about the two ways of saying things: shown by default there.
  const pref = devicePref('pairs', null);
  let pairs = hasPairs && (pref == null ? group.id === 'talk' : !!pref);

  const list = h('ul', { class: 'phrase-list' });
  const paint = () => set(list, words.map((w) => phraseRow(ctx, w, {
    pairs, status: status(cards[w.id]), onShow: (word) => showMode(ctx, words, words.indexOf(word)),
  })));
  paint();
  const pairLabel = lang.code === 'ar'
    ? t(pairToggleLabel(lang), 'Standart ⇄ Mısır', 'Стандартна ⇄ єгипетська', '標準アラビア語 ⇄ エジプト方言', 'الفصحى ⇄ المصرية')
    : t(pairToggleLabel(lang), 'Kibar ⇄ günlük', 'Ввічливо ⇄ розмовно', '丁寧 ⇄ 日常', 'رسمي ⇄ دارج');
  const pairBtn = hasPairs ? h('button', {
    type: 'button', class: `pill toggle${pairs ? ' selected' : ''}`, 'aria-pressed': String(pairs),
    title: lang.from !== 'en' ? pairLabel : lang.code === 'ar' ? 'Show the Egyptian / Standard Arabic form of each entry' : 'Show the polite / everyday form of each entry',
    onclick: () => {
      pairs = !pairs;
      setDevicePref('pairs', pairs);
      pairBtn.classList.toggle('selected', pairs);
      pairBtn.setAttribute('aria-pressed', String(pairs));
      paint();
    },
  }, glyph('swap', 16), pairLabel) : null;

  const primary = done
    ? h('a', { class: 'btn primary wide', href: `#/practice/mixed/${encodeURIComponent(cat.id)}` }, icon('repeat', 18), practiseTopic(lang))
    : h('a', { class: 'btn primary wide', href: `#/learn/${encodeURIComponent(cat.id)}` },
      learned
        ? t(`Continue · next ${size}`, `Devam et · sonraki ${size}`, `Продовжити · ще ${size}`, `続きの${size}語を学ぶ`, `تابع · الكلمات التالية: ${size}`)
        : t(`Learn the first ${size}`, `İlk ${size} kelimeyi öğren`, `Вивчити перші ${size}`, `最初の${size}語を学ぶ`, `ابدأ بأول ${size}`),
      icon('arrow', 18));
  const drill = h('a', { class: 'btn small', href: `#/speak/drill/${encodeURIComponent(cat.id)}` });
  ctx.onCleanup(observeRecognition(scored =>
    set(drill, icon(scored ? 'mic' : 'volume', 16), scored
      ? t('Say them', 'Sesli söyle', 'Вимова', '発音練習', 'انطقها')
      : t('Listen & repeat', 'Dinle ve tekrarla', 'Слухай і повторюй', '聞いて繰り返す', 'استمع وكرّر'))));

  const progress = done
    ? t(` All ${total} learned`, ` ${total} kelimenin tümü öğrenildi`, ` Вивчено все · ${total}`, ` 全${total}語を学習済み`, ` تعلّمت الكل · ${total}`)
    : t(` of ${total} learned`, ` / ${total} öğrenildi`, ` / ${total} вивчено`, ` / ${total}語を学習済み`, ` من ${total} تم تعلّمها`);
  const count = group.id === 'words'
    ? t(`${total} words`, `${total} kelime`, `Слів · ${total}`, `${total}語`, `الكلمات · ${total}`)
    : t(`${total} entries`, `${total} ifade`, `Виразів · ${total}`, `${total}件`, `العبارات · ${total}`);
  const copied = t(`Copied ${total} - paste them into a note or a document`, `${total} öğe kopyalandı. Bir nota yapıştırabilirsin.`,
    `Скопійовано · ${total}. Встав у нотатку чи документ.`, `${total}件をコピーしました。メモや文書に貼り付けてください。`,
    `تم نسخ ${total}. يمكنك لصقها في ملاحظة أو مستند.`);

  return h('div', { class: 'view topic' },
    backLink(ctx, `#/learn/g/${group.id}`, uiText('Learn')),
    h('header', { class: 'topic-head' },
      h('span', { class: 'topic-emoji', 'aria-hidden': 'true' }, cat.emoji),
      h('div', { class: 'topic-title' },
        h('p', { class: 'kicker', lang: lang.from }, uiText(group.title)),
        h('h1', { lang: lang.from, dir: 'auto' }, name),
        h('p', { class: 'topic-native', lang: lang.code }, cat.native))),
    h('div', { class: 'topic-progress' },
      h('p', { lang: lang.from, dir: 'auto' }, done ? icon('check', 16) : h('b', null, String(learned)), progress),
      meter(learned, total, done ? 'done' : '')),
    group.id === 'talk' ? h('p', { class: 'hint', lang: lang.from, dir: 'auto' }, groupHint(lang, group)) : null,
    cat.own ? h('p', { class: 'hint', lang: lang.from, dir: 'auto' },
      t('The words and phrases you added yourself. ', 'Eklediğin kelimeler ve ifadeler. ', 'Твої слова й фрази. ', '自分で追加した単語やフレーズです。', 'الكلمات والعبارات التي أضفتها. '),
      h('a', { href: '#/mywords' }, t('Add or change them', 'Ekle veya düzenle', 'Додати або змінити', '追加・編集', 'أضف أو عدّل'))) : null,
    h('div', { class: 'topic-actions', lang: lang.from },
      primary,
      h('div', { class: 'button-row' },
        done ? null : h('a', { class: 'btn small', href: `#/practice/mixed/${encodeURIComponent(cat.id)}` }, icon('repeat', 16), uiText('Practise')),
        canBuild ? h('a', { class: 'btn small', href: `#/practice/build/${encodeURIComponent(cat.id)}` }, icon('tiles', 16), uiText('Sentences')) : null,
        drill,
        h('a', { class: 'btn small', href: `#/practice/handsfree/${encodeURIComponent(cat.id)}` }, icon('volume', 16), t('Hands-free', 'Eller serbest', 'Без дотиків', 'ハンズフリー', 'بلا استخدام اليدين')),
        h('a', { class: 'btn small', href: `#/known/${encodeURIComponent(cat.id)}` }, icon('check', 16), t('Mark known', 'Bildiklerini işaretle', 'Позначити вивчені', '「知っている」にする', 'حدّد ما تعرفه')))),
    h('div', { class: 'list-head', lang: lang.from },
      h('h2', { class: 'section-title' }, count),
      h('div', { class: 'button-row' },
        pairBtn,
        h('button', { type: 'button', class: 'pill', onclick: () => showMode(ctx, words, 0), title: t(
          'Show them one by one in big letters', 'Tek tek büyük yazıyla göster', 'Показувати по одному великим шрифтом', '1件ずつ大きく表示', 'اعرضها واحدة تلو الأخرى بخط كبير'),
        }, glyph('expand', 16), t('Show', 'Göster', 'Показати', '拡大', 'اعرض')),
        // The topic as text, one entry a line: for a notes app, or paper.
        h('button', {
          type: 'button', class: 'pill', id: 'topic-copy', title: t('Copy the list as text', 'Listeyi metin olarak kopyala', 'Копіювати список як текст', 'リストをテキストでコピー', 'انسخ القائمة كنص'),
          onclick: async () => ctx.toast(await copyText(`${name}\n${listText(ctx.lang, words)}`)
            ? copied
            : t('Couldn’t copy the list.', 'Liste kopyalanamadı.', 'Не вдалося скопіювати список.', 'リストをコピーできませんでした。', 'تعذّر نسخ القائمة.')),
        }, t('Copy', 'Kopyala', 'Копіювати', 'コピー', 'نسخ')))),
    list,
  );
}
