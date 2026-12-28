import { label as uiText, IN_ENGLISH } from '../labels.js';
import { studyMode, typeInMode } from '../stats.js';
import { h, icon, shuffle, set, centreInRow } from '../ui.js';
import { GROUPS, topicTile, topicPath, devicePref, setDevicePref, englishForNow, titlesInEnglish } from '../components.js';
import { runSession } from '../session.js';
import { newCard, review, markKnown, GOOD, HARD, AGAIN } from '../srs.js';
import { observeRecognition } from '../speech.js';
import { lessonDrillHref } from './pronounce.js';
import { readLink, loadTexts, cachedTexts, sortTexts, KINDS } from '../reader.js';
import { nextTopics, topicCounts, stagesOf } from '../stats.js';
import { tripKit } from '../kit.js';
import { scriptRuns, mixedReview } from './grammar.js';
import { readingLabel } from '../readingLabels.js';

// Keep dynamic lesson prompts in the same language order as labels.js.
// Only the fixed interface copy is translated. Topic names come from the pack.
export function lessonText({ from }) {
  const index = ['tr', 'uk', 'ja', 'ar'].indexOf(from);
  return (en, ...translations) => translations[index] ?? en;
}

export function groupHint(lang, group) {
  const t = lessonText(lang);
  if (group.id === 'words') return t(group.hint, 'Önce en sık kullanılan kelimeler', 'Спочатку найуживаніші слова', 'よく使う日常の単語から始めます', 'ابدأ بالكلمات الأكثر استخدامًا في الحياة اليومية');
  if (group.id === 'phrases') return t(group.hint, 'Günlük hayatta hemen kullanabileceğin cümleler', 'Готові фрази для щоденних ситуацій', '日常ですぐに使えるフレーズです', 'عبارات جاهزة لمواقف الحياة اليومية');
  return t(group.hint, 'Günlük konuşmayı daha resmî ifadelerle karşılaştır', 'Порівняй розмовні та офіційні вислови', 'くだけた言い方と丁寧な言い方を比べましょう', 'قارن بين التعبير الدارج والتعبير الرسمي');
}

function anotherTopic(lang) {
  return lessonText(lang)('Choose another topic', 'Başka konu seç', 'Вибрати іншу тему', '別のトピックを選ぶ', 'اختر موضوعًا آخر');
}

export function practiseTopic(lang) {
  return lessonText(lang)('Practise this topic', 'Bu konuda pratik yap', 'Тренувати цю тему', 'このトピックを練習', 'تدرّب على هذا الموضوع');
}

/** The sections of Learn (#/learn/g/<id>); the last one opened is remembered on this device. */
export const SECTIONS = [
  { id: 'words', title: 'Words' },
  { id: 'phrases', title: 'Phrases' },
  { id: 'talk', title: 'Talk like a local' },
  { id: 'grammar', title: 'Grammar' },
  { id: 'read', title: 'Read & Listen' },
];

/** Path (the default) or grid: how Learn shows its topics, remembered on this device. */
const learnView = () => (devicePref('learnView') === 'grid' ? 'grid' : 'path');
function viewSwitch(ctx) {
  const now = learnView();
  const t = lessonText(ctx.lang);
  return h('div', { class: 'view-switch', role: 'group', lang: ctx.lang.from, 'aria-label': t('Show topics as', 'Konu görünümü', 'Вигляд тем', 'トピックの表示方法', 'طريقة عرض المواضيع') },
    [['path', '🗺️ ' + t('Path', 'Yol', 'Шлях', 'ルート', 'المسار')], ['grid', '▦ ' + t('Grid', 'Izgara', 'Сітка', 'グリッド', 'الشبكة')]].map(([id, label]) => h('button', {
      type: 'button', class: `pill${now === id ? ' selected' : ''}`, 'aria-pressed': String(now === id),
      onclick: () => { if (id !== now) { setDevicePref('learnView', id); ctx.rerender(); } },
    }, label)));
}

function stagedTopics(lang, cats, grid) {
  const t = lessonText(lang);
  const stages = stagesOf(cats);
  if (stages.length < 2) return grid(cats);
  return stages.map((g) => {
    const n = g.cats.length;
    const count = t(`${n} topics`, `${n} konu`, `Усього тем · ${n}`, `${n}トピック`, `عدد المواضيع · ${n}`);
    return [
      h('h2', { class: 'stage-title', lang: lang.from }, uiText(g.title), h('small', { dir: 'auto' }, count)),
      grid(g.cats),
    ];
  });
}

export default function learn(ctx, catId, section) {
  const { lang, store } = ctx;
  const t = lessonText(lang);
  if (catId === 'g' || !catId) return picker(ctx, section);
  // "kit": the trip essentials as a short course of their own (a virtual topic
  // made of entries from many topics; see kit.js).
  const kit = catId === 'kit' ? tripKit(lang) : null;
  const cat = kit?.length ? { id: 'kit', name: t('Trip essentials', 'Seyahat ifadeleri', 'Для подорожі', '旅行の必須フレーズ', 'أساسيات السفر'), emoji: '🎒', virtual: true } : lang.categories.find((c) => c.id === catId);
  if (!cat) return picker(ctx);
  const topicHref = cat.virtual ? '#/phrases/kit' : `#/topic/${encodeURIComponent(cat.id)}`;

  const all = kit?.length ? kit : lang.wordsIn(cat.id);
  const unseen = all.filter((w) => !store.getCard(lang.code, w.id));
  if (!unseen.length) {
    if (cat.virtual) ctx.game.count?.({ lang: lang.code, key: 'kitDone', once: true });
    return finished(ctx, cat, topicHref);
  }

  // "Continue" on Home picks up this topic next time.
  if (!cat.virtual) store.setLastCat(lang.code, cat.id);
  const batch = unseen.slice(0, ctx.settings.lessonSize);
  const items = [
    ...batch.map((word, index) => ({ word, type: 'intro', meta: { index, total: batch.length } })),
    // (in listening-only or speaking-only mode, the quick check is all in that one way)
    ...shuffle(batch).map((word, i) => ({ word, type: typeInMode(i % 2 ? 'produce' : 'listen', studyMode(ctx.settings)) })),
  ];

  const known = [];
  const introduced = new Set(); // saved by this lesson when their card was shown
  const missed = new Set(); // needed a second try in this lesson's quick check

  return h('div', { class: 'view' }, runSession(ctx, {
    label: t(`Lesson: ${cat.name}`, `Ders · ${cat.name}`, `Урок · ${cat.name}`, `レッスン · ${cat.name}`, `درس · ${cat.name}`),
    exitHref: topicHref,
    // Leaving early keeps the words already shown, but not the quick check.
    confirmExit: () => (introduced.size
      ? t(`Leave this lesson? The ${introduced.size === 1 ? 'word' : `${introduced.size} words`} you’ve seen ${introduced.size === 1 ? 'is' : 'are'} kept and will come back in Review.`,
        `Dersten çıkılsın mı? Gördüğün ${introduced.size} kelime kaydedildi. Tekrarda yeniden karşına çıkacak.`,
        'Вийти з уроку? Переглянуті слова збережено для повторення.',
        `レッスンを終了しますか？ここまでの${introduced.size}語は保存され、復習に出てきます。`,
        'هل تريد مغادرة الدرس؟ حُفظت الكلمات التي رأيتها وستظهر في المراجعة.')
      : null),
    items,
    onResult(item, r) {
      if (r.known) {
        store.setCard(lang.code, item.word.id, markKnown());
        known.push(item.word);
        introduced.delete(item.word.id);
        return { drop: true };
      }
      if (r.intro) {
        // Saved as soon as it has been introduced, due now: leaving the lesson
        // early (a tab, Android back, a phone call) keeps it for Review
        // instead of throwing the lesson away.
        if (!store.getCard(lang.code, item.word.id)) {
          store.setCard(lang.code, item.word.id, newCard(Date.now()));
          store.logActivity(lang.code, { learned: 1 });
          introduced.add(item.word.id);
        }
        return null;
      }
      if (r.rating !== AGAIN) return null;
      missed.add(item.word.id); // needed a second try in the quick check
      const retries = (item.retries || 0) + 1;
      return retries <= 2 ? { word: item.word, type: item.type === 'listen' ? 'meaning' : 'produce', retries } : null;
    },
    onFinish() {
      const now = Date.now();
      for (const w of batch) {
        const card = store.getCard(lang.code, w.id);
        if (!card) {
          store.setCard(lang.code, w.id, review(newCard(now), GOOD, now));
          store.logActivity(lang.code, { learned: 1 });
          introduced.add(w.id);
        } else if (introduced.has(w.id) && card.reps === 0 && !card.known) {
          // The quick check is done: the word moves on from "due now" to tomorrow.
          // One that was missed in the check starts as HARD, so it grows more slowly.
          store.setCard(lang.code, w.id, review(card, missed.has(w.id) ? HARD : GOOD, now, { id: w.id }));
        }
      }
      const added = introduced.size;
      if (added) ctx.game.learned({ lang: lang.code, count: added });
      const remaining = all.filter((w) => !store.getCard(lang.code, w.id)).length;
      if (cat.virtual && !remaining) ctx.game.count?.({ lang: lang.code, key: 'kitDone', once: true });
      const upNext = remaining ? null : nextTopics(ctx, { count: 1 }).next[0];
      const learnedNow = batch.filter((w) => !known.includes(w));
      const n = learnedNow.length;
      const k = known.length;
      const next = Math.min(remaining, ctx.settings.lessonSize);
      const topic = `${cat.emoji} ${cat.name}`;
      const chips = (list) => h('ul', { class: 'word-chips' }, list.map((w) =>
        h('li', null, h('a', { href: `#/word/${encodeURIComponent(w.id)}` }, h('b', { lang: lang.code }, w.tr), ' ', h('span', { lang: lang.from, dir: 'auto' }, w.en)))));
      return h('div', { class: 'summary', lang: lang.from },
        h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, learnedNow.length ? '🎉' : '💪'),
        h('h2', null, t('Lesson complete!', 'Ders tamamlandı!', 'Урок завершено!', 'レッスン完了！', 'أحسنت، أكملت الدرس!')),
        learnedNow.length
          ? h('p', { class: 'muted' }, t(
            `You learned ${n} new word${n === 1 ? '' : 's'}. They’ll come back for review tomorrow.`,
            `${n} yeni kelime öğrendin. Yarın tekrar edeceksin.`,
            `Вивчено нових слів - ${n}. Завтра вони повернуться на повторення.`,
            `新しく${n}語を学びました。明日、復習しましょう。`,
            `كلمات جديدة تعلّمتها: ${n}. ستراجعها غدًا.`))
          : null,
        learnedNow.length ? chips(learnedNow) : null,
        known.length
          ? h('p', { class: 'muted' }, t(
            `Marked ${k} as already learned - they’ll only come back for a quick check in about a month.`,
            `${k} kelimeyi bildiğini belirttin. Yaklaşık bir ay sonra kısa bir kontrol yapacağız.`,
            `Позначено як вивчені - ${k}. Приблизно за місяць вони повернуться для короткої перевірки.`,
            `${k}語を「知っている」にしました。約1か月後に確認します。`,
            `كلمات تعرفها مسبقًا: ${k}. لن تظهر إلا في اختبار سريع بعد نحو شهر.`))
          : null,
        known.length ? chips(known) : null,
        h('div', { class: 'actions stack' },
          remaining
            ? h('button', { type: 'button', class: 'btn primary wide', onclick: () => ctx.rerender() }, t(`Next ${next} words`, `Sonraki ${next} kelime`, `Далі ще ${next}`, `次の${next}語`, `الكلمات التالية: ${next}`), icon('arrow', 18))
            : upNext
              ? h('a', { class: 'btn primary wide', href: `#/learn/${encodeURIComponent(upNext.id)}` }, t('Next topic: ', 'Sıradaki konu · ', 'Наступна тема · ', '次のトピック · ', 'الموضوع التالي · ') + `${upNext.emoji} ${upNext.name}`, icon('arrow', 18))
              : h('a', { class: 'btn primary wide', href: '#/learn' }, anotherTopic(lang)),
          sayThemLink(ctx, batch),
          h('a', { class: 'btn wide', href: topicHref }, t(`All of ${topic}`, `Tümü · ${topic}`, `Уся тема · ${topic}`, `${topic}をすべて見る`, `عرض الكل · ${topic}`)),
          h('a', { class: 'btn ghost wide', href: '#/' }, uiText('Back home')),
        ),
      );
    },
  }));
}

/**
 * After a lesson: drill saying exactly the words it taught. Without speech
 * recognition the drill still works for listening and recording yourself,
 * so the link says that instead of promising a score.
 */
function sayThemLink(ctx, words) {
  const t = lessonText(ctx.lang);
  const link = h('a', { class: 'btn wide', href: lessonDrillHref(words) });
  ctx.onCleanup(observeRecognition(scored =>
    set(link, icon(scored ? 'mic' : 'volume', 18), scored
      ? t('Practise saying them', 'Telaffuz alıştırması', 'Потренувати вимову', '声に出して練習', 'تدرّب على نطقها')
      : t('Listen and repeat them', 'Dinle ve tekrarla', 'Слухай і повторюй', '聞いて繰り返す', 'استمع إليها وكرّرها'))));
  return link;
}

function picker(ctx, wanted) {
  const { lang } = ctx;
  const t = lessonText(lang);
  const size = ctx.settings.lessonSize;
  const has = (id) => SECTIONS.some((s) => s.id === id) && sectionAvailable(ctx, id);
  const section = has(wanted) ? wanted : has(devicePref('learnSection')) ? devicePref('learnSection') : 'words';
  setDevicePref('learnSection', section);
  if (wanted !== section) ctx.setPath?.(`/learn/g/${section}`); // the address names the section shown
  const counts = topicCounts(ctx);
  const { resume } = nextTopics(ctx, { count: 0 });

  const seg = h('nav', { class: 'seg', lang: lang.from, 'aria-label': t('Learn sections', 'Öğrenme bölümleri', 'Розділи навчання', '学習メニュー', 'أقسام التعلّم') }, SECTIONS.filter((s) => sectionAvailable(ctx, s.id)).map((s) => {
    const n = sectionCount(ctx, s.id);
    return h('a', {
      href: `#/learn/g/${s.id}`, class: s.id === section ? 'active' : null, 'aria-current': s.id === section ? 'page' : null,
      onclick: (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        if (s.id !== section) ctx.replace(`/learn/g/${s.id}`);
      },
    }, uiText(s.title), n ? h('small', { class: 'seg-n' }, String(n)) : null);
  }));

  // The chosen section in view in the sideways-scrolling row.
  setTimeout(() => centreInRow(seg.querySelector('a.active')), 0);
  let body;
  if (section === 'grammar') body = grammarSection(ctx);
  else if (section === 'read') body = readSection(ctx);
  else {
    const g = GROUPS.find((x) => x.id === section);
    const cats = lang.categories.filter((c) => !c.own && (c.group || 'words') === section);
    const own = section === 'words' ? lang.categories.find((c) => c.own) : null;
    // The node that pulses on the path: the topic to resume, or else the first one not finished.
    const unfinished = (c) => { const n = counts.get(c.id); return !n || n.learned < n.total; };
    const pathCurrent = cats.some((c) => c.id === resume?.id) ? resume.id : cats.find(unfinished)?.id;
    body = h('section', { class: 'learn-section' },
      h('p', { class: 'hint', lang: lang.from, dir: 'auto' }, groupHint(lang, g), section === 'words' ? '' : ' · ', section === 'words' ? null : h('a', { href: section === 'talk' ? `#/phrases/${encodeURIComponent(cats[0]?.id || '')}` : '#/phrases' }, t('Open the phrasebook', 'İfade kitabını aç', 'Відкрити розмовник', 'フレーズ集を開く', 'افتح دليل العبارات'))),
      viewSwitch(ctx),
      stagedTopics(lang, cats, (list) => (learnView() === 'path'
        ? topicPath(ctx, list, counts, { current: pathCurrent })
        : h('div', { class: 'topic-grid' }, list.map((c) => topicTile(ctx, c, counts.get(c.id), { current: resume?.id === c.id }))))),
      // The learner's own words: their topic once there are some, and where to add more.
      section === 'words' ? [
        own ? h('h2', { class: 'stage-title' }, t('Your own', 'Kendi kelimelerin', 'Твої слова', '自分の単語', 'كلماتك')) : null,
        own ? h('div', { class: 'topic-grid' }, topicTile(ctx, { ...own, name: uiText('My words') }, counts.get(own.id), { current: resume?.id === own.id })) : null,
        h('a', { class: 'quick-link own-link', href: '#/mywords' },
          h('span', { class: 'quick-emoji', 'aria-hidden': 'true' }, '📝'),
          h('span', null, h('b', null, own
            ? t('Add or change your words', 'Kelime ekle veya düzenle', 'Додати або змінити слова', '単語の追加・編集', 'أضف كلماتك أو عدّلها')
            : t('Add your own words', 'Kendi kelimelerini ekle', 'Додати свої слова', '自分の単語を追加', 'أضف كلماتك')), h('small', null, t(
              'Words and phrases you met elsewhere - learn and review them like the course’s',
              'Başka yerde gördüğün kelime ve ifadeleri burada öğren ve tekrar et',
              'Вивчай і повторюй слова й фрази з інших джерел',
              'ほかで見つけた単語やフレーズもここで学習・復習できます',
              'تعلّم وراجع كلمات وعبارات صادفتها خارج التطبيق'))),
          icon('arrow', 18)),
      ] : null,
      section === 'words'
        ? h('a', { class: 'quick-link known-link', href: '#/known' },
          icon('check', 22),
          h('span', null, h('b', null, t('Already know some words?', 'Bazı kelimeleri biliyor musun?', 'Уже знаєш деякі слова?', '知っている単語はありますか？', 'هل تعرف بعض الكلمات؟')), h('small', null, t(
            'Mark them as already learned and lessons will skip them',
            'Bildiğin kelimeleri işaretle, derslerde atlayalım',
            'Познач їх як вивчені, щоб пропускати на уроках',
            '「知っている」にするとレッスンでスキップできます',
            'حدّد الكلمات التي تعرفها لتخطّيها في الدروس'))))
        : null);
  }

  return h('div', { class: 'view learn' },
    h('h1', { lang: lang.from }, uiText('Learn')),
    h('p', { class: 'muted', lang: lang.from, dir: 'auto' }, t(
      `Open a topic to see its words and learn them ${size} at a time.`,
      `Bir konu seç. Her derste ${size} kelime öğren.`,
      `Відкрий тему, щоб переглянути її слова й учити їх. Слів за раз - ${size}.`,
      `トピックを選んで、${size}語ずつ学びましょう。`,
      `افتح موضوعًا لترى كلماته وتتعلّمها. عدد الكلمات في كل درس ${size}.`)),
    seg,
    body,
  );
}

function sectionAvailable(ctx, id) {
  if (id === 'grammar') return !!ctx.lang.grammar?.length;
  if (id === 'read') return true;
  return ctx.lang.categories.some((c) => (c.group || 'words') === id);
}

function sectionCount(ctx, id) {
  if (id === 'grammar') return ctx.lang.grammar?.length || 0;
  if (id === 'read') return cachedTexts(ctx.lang.code)?.length || 0;
  return ctx.lang.categories.filter((c) => !c.own && (c.group || 'words') === id).length;
}

/** Learn → Grammar: the lessons in order, ticked once their quiz is done. */
function grammarSection(ctx) {
  const { lang } = ctx;
  const lessons = lang.grammar || [];
  const t = lessonText(lang);
  const total = lessons.length;
  const done = lessons.filter((l) => ctx.game.grammarBest(lang.code, l.id) != null).length;
  return h('section', { class: 'learn-section' },
    h('p', { class: 'hint', lang: lang.from, dir: 'auto' }, t(
      `${total} short lessons from A1 to B1, each with examples to play and a 4-question quiz${done ? ` · ${done} done` : ''}.`,
      `A1 ile B1 arasında ${total} kısa ders. Örnekleri dinle ve 4 soruyu yanıtla.${done ? ` Tamamlanan · ${done}` : ''}`,
      `Короткі уроки від A1 до B1. Послухай приклади й дай відповіді на 4 запитання. Пройдено ${done} із ${total}.`,
      `A1からB1までの短いレッスン全${total}課。例文を聞き、最後に4問の確認テストに挑戦しましょう。${done ? `${done}課完了。` : ''}`,
      `دروس قصيرة من A1 إلى B1. استمع للأمثلة وأجب عن 4 أسئلة. أكملت ${done} من ${total}.`)),
    total ? englishForNow(lang) : null,
    mixedReview(done),
    h('ul', { class: 'link-list' }, lessons.map((l, i) => {
      const best = ctx.game.grammarBest(lang.code, l.id);
      return h('li', null, h('a', { href: `#/grammar/${encodeURIComponent(l.id)}`, class: best != null ? 'done' : null },
        h('span', { class: 'll-num', 'aria-hidden': 'true' }, best != null ? '✓' : String(i + 1)),
        // Arabic / Japanese words inside the English text get their own font
        h('span', { class: 'll-text' }, h('b', IN_ENGLISH, scriptRuns(l.title, lang.code)), h('small', IN_ENGLISH, scriptRuns(l.summary, lang.code))),
        h('span', { class: `badge level-${l.level}` }, l.level)));
    })));
}

/** Learn → Read & Listen: the texts by level (loaded on demand), and the full Read & Listen page. */
function readSection(ctx) {
  const { lang } = ctx;
  const text = lessonText(lang);
  const status = { class: 'muted ll-loading', lang: lang.from, dir: 'auto' };
  const list = h('ul', { class: 'link-list' }, h('li', status,
    text('Loading texts…', 'Metinler yükleniyor…', 'Завантаження текстів…', 'テキストを読み込み中…', 'جارٍ تحميل النصوص…')));
  const fill = (texts) => {
    ctx.game.registerTexts?.(lang.code, texts.map((t) => t.id));
    if (!texts.length) {
      set(list, h('li', status, text('Texts are coming soon for this language.', 'Bu dil için metinler yakında eklenecek.',
        'Тексти цією мовою з’являться незабаром.', 'この言語の読み物は近日追加予定です。', 'ستتوفر نصوص بهذه اللغة قريبًا.')));
      return;
    }
    set(list, sortTexts(texts).map((t) => {
      const best = ctx.game.textBest(lang.code, t.id);
      return h('li', null, h('a', { href: `#/read/${encodeURIComponent(t.id)}`, class: best != null ? 'done' : null },
        h('span', { class: 'll-icon', 'aria-hidden': 'true' }, best != null ? '✓' : KINDS[t.kind]?.emoji || '📄'),
        h('span', { class: 'll-text' }, h('b', IN_ENGLISH, t.title),
          h('small', null, t.titleNative ? h('span', { lang: lang.code }, t.titleNative) : null, t.titleNative ? ' · ' : null, KINDS[t.kind] ? readingLabel(KINDS[t.kind].one) : '')),
        h('span', { class: `badge level-${t.level}` }, t.level)));
    }));
  };
  const cached = cachedTexts(lang.code);
  if (cached) fill(cached);
  else {
    let gone = false;
    ctx.onCleanup(() => { gone = true; });
    loadTexts(lang.code).then((t) => { if (!gone) fill(t); }, () => {
      if (!gone) set(list, h('li', status, text('The texts couldn’t be loaded. Check your connection and try again.',
        'Metinler yüklenemedi. Bağlantını kontrol edip tekrar dene.',
        'Не вдалося завантажити тексти. Перевір з’єднання і спробуй ще раз.',
        'テキストを読み込めませんでした。接続を確認して、もう一度お試しください。',
        'تعذّر تحميل النصوص. تحقّق من الاتصال وحاول مجددًا.')));
    });
  }
  return h('section', { class: 'learn-section' },
    readLink(ctx),
    titlesInEnglish(lang),
    list);
}

function finished(ctx, cat, topicHref) {
  const t = lessonText(ctx.lang);
  return h('div', { class: 'view' },
    h('div', { class: 'summary', lang: ctx.lang.from },
      h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, cat.emoji),
      h('h2', null, t(`You’ve learned every word in ${cat.name}`, `${cat.name} konusundaki tüm kelimeleri öğrendin`, `Тему «${cat.name}» вивчено`, `「${cat.name}」の単語をすべて学びました`, `تعلّمت كل كلمات موضوع «${cat.name}»`)),
      h('p', { class: 'muted' }, t(
        'They’ll keep coming back in reviews. You can also practise them any time.',
        'Bu kelimeler tekrarlarda karşına çıkacak. İstediğin zaman pratik yapabilirsin.',
        'Слова ще з’являться під час повторення. Тренуйся будь-коли.',
        '復習にも出てきます。いつでも練習できます。',
        'ستظهر هذه الكلمات في المراجعة. يمكنك التدرّب عليها في أي وقت.')),
      h('div', { class: 'actions stack' },
        h('a', { class: 'btn primary wide', href: `#/practice/mixed/${cat.id}` }, practiseTopic(ctx.lang)),
        h('a', { class: 'btn wide', href: topicHref }, t('See all its words', 'Tüm kelimeleri gör', 'Переглянути всі слова', 'すべての単語を見る', 'اعرض كل الكلمات')),
        cat.virtual ? null : h('a', { class: 'btn wide', href: `#/known/${cat.id}` }, t('Edit “already learned” words', 'Bildiklerini düzenle', 'Змінити список вивчених слів', '「知っている」単語を編集', 'عدّل الكلمات التي تعرفها')),
        h('a', { class: 'btn ghost wide', href: '#/learn' }, anotherTopic(ctx.lang))),
    ),
  );
}
