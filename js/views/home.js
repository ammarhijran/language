import { label as uiText } from '../labels.js';
import { tx } from '../moreLabels.js';
// Home = today: the daily goal, one thing to do next (review, continue a
// topic or start the next one), what comes after it, shortcuts to the
// phrasebook, everyday speech, texts and sentences, the word of the day and
// this week's challenges. Every topic is one tap away on Learn.
import { STUDY_MODES, studyMode } from '../stats.js';
import { h, icon, storageBanner, ipaText } from '../ui.js';
import { voiceBanner, playButton, readingLine, glyph, devicePref } from '../components.js';
import { computeStats, nextTopics, topicCounts, wordOfTheDay, localDayIndex, learnedWords } from '../stats.js';
import { challengeList, repairBanner } from './journey.js';
import { newsToShow } from '../news.js';
import { tripKit } from '../kit.js';
import { sfx } from '../sfx.js';
import { QUEST_XP } from '../game.js';

/** The news items: the newest few, and a button for the rest, so the card never fills the screen. */
const NEWS_SHOWN = 3;
function newsList(ctx, news) {
  const item = (n) => h('li', null,
    h('a', { href: n.href, onclick: () => ctx.store.updateSettings({ newsSeen: news.id }) },
      h('span', { 'aria-hidden': 'true' }, n.emoji), h('span', null, h('b', null, tx(n.text)), h('small', null, tx(n.where)))));
  const list = h('ul', { class: 'news-list', id: 'news-list' }, news.items.slice(0, NEWS_SHOWN).map(item));
  const rest = news.items.length - NEWS_SHOWN;
  if (rest <= 0) return list;
  const more = h('button', {
    type: 'button', class: 'btn ghost small news-more', 'aria-controls': 'news-list',
    onclick: () => { list.append(...news.items.slice(NEWS_SHOWN).map(item)); more.remove(); list.children[NEWS_SHOWN]?.querySelector('a')?.focus(); },
  }, homeText(ctx.lang.from)('more', rest));
  return h('div', null, list, more);
}

export default function home(ctx) {
  const { lang } = ctx;
  const t = homeText(lang.from);
  const arrow = 'arrow'; // mirrored on a right-to-left screen by the stylesheet
  const s = computeStats(ctx);
  const { resume, next } = nextTopics(ctx, { count: 2 });
  const counts = topicCounts(ctx);
  const wotd = wordOfTheDay(ctx);
  const a = lang.analyze(wotd);
  const gameOn = ctx.settings.gameOn;

  const countOf = (c) => counts.get(c.id) || { learned: 0, total: 0 };
  const topic = (c) => c.own ? uiText('My words') : c.name;
  const progress = (c) => `${countOf(c).learned}/${countOf(c).total}`;
  const lessonLabel = (c) => `${c.emoji} ${topic(c)} · ${progress(c)}`;

  // One main thing to do, and what comes after it.
  let cta;
  let after = null; // { cat, verb }
  if (s.due > 0) {
    cta = ctaLink(arrow, '#/review', 'repeat', t('review', s.due), t('refresh'));
    const c = resume || next[0];
    if (c) after = { cat: c, verb: resume ? 'Continue' : 'Learn' };
  } else if (resume) {
    const batch = Math.min(ctx.settings.lessonSize, countOf(resume).total - countOf(resume).learned);
    cta = ctaLink(arrow, `#/learn/${encodeURIComponent(resume.id)}`, 'book', t('resume', topic(resume)),
      `${resume.emoji} ${t('upcoming', batch)} · ${t('learned', progress(resume))}`);
    if (next[0]) after = { cat: next[0], verb: 'Then' };
  } else if (next[0]) {
    const first = !s.learned;
    cta = ctaLink(arrow, `#/learn/${encodeURIComponent(next[0].id)}`, 'book', first ? t('first') : t('start', next[0].name),
      `${next[0].emoji} ${first ? next[0].name : t('learned', progress(next[0]))}`);
    if (next[1]) after = { cat: next[1], verb: 'Then' };
  } else {
    cta = ctaLink(arrow, '#/practice', 'check', t('complete'), t('choose'));
  }

  const goal = ctx.settings.dailyGoal;
  const exercises = t('exercises', goal);
  const done = ctx.store.dayTotal(s.today);
  const pct = Math.min(100, Math.round((done / goal) * 100));
  const saved = ctx.store.getFavs(lang.code).filter((id) => lang.byId(id)).length;
  const talk = lang.categories.find((c) => c.group === 'talk');
  // Sentences from the words learned once there are enough, else from every phrase.
  const learned = learnedWords(ctx);
  const buildScope = learned.length >= 20 ? 'learned' : 'all';

  // For someone near the start: the trip essentials as a crash course.
  const kit = tripKit(lang);
  const kitLearned = kit.filter((w) => ctx.store.getCard(lang.code, w.id)).length;
  const kitRow = kit.length && kitLearned < kit.length && Object.keys(ctx.store.getCards(lang.code)).length < 80
    ? h('a', { class: 'up-next kit-row', href: '#/learn/kit' },
      h('span', { class: 'kicker' }, t('trip')),
      h('span', { class: 'up-next-name' }, `🎒 ${t('essentials')} · ${kitLearned}/${kit.length}`),
      icon(arrow, 18))
    : null;

  // Listening only or speaking only is on: say so where the day starts, with the way back.
  const only = STUDY_MODES.find((m) => m.id === studyMode(ctx.settings));
  const modeRow = only.id === 'all' ? null
    : h('a', { class: 'up-next kit-row mode-row', href: '#/practice' },
      h('span', { class: 'kicker' }, t('mode')),
      h('span', { class: 'up-next-name' }, `${only.emoji} ${t(only.id)}`),
      h('span', { class: 'small muted' }, t('change')));

  // A text left part-way in Read & Listen: back to it in one tap (it offers to continue from that line).
  const last = devicePref('readLast', null);
  const listenRow = last && typeof last === 'object' && last.lang === lang.code && typeof last.id === 'string' && Number(last.line) > 0
    ? h('a', { class: 'up-next kit-row listen-row', href: `#/read/${encodeURIComponent(last.id)}` },
      h('span', { class: 'kicker' }, t('keepListening')),
      h('span', { class: 'up-next-name' }, `🎧 ${String(last.title || t('text')).slice(0, 60)} · ${t('line', Number(last.line) + 1)}`),
      icon(arrow, 18))
    : null;

  // A script that is new (kana, Arabic, Cyrillic), near the start: the letter quiz, one tap away.
  const scriptRow = typeof lang.letterName === 'function' && Object.keys(ctx.store.getCards(lang.code)).length < 60
    ? h('a', { class: 'up-next kit-row script-row', href: '#/speak/alphabet' },
      h('span', { class: 'kicker' }, t('script')),
      h('span', { class: 'up-next-name' }, `🔤 ${t(lang.code === 'ja' ? 'kana' : 'letters')}`),
      icon(arrow, 18))
    : null;

  // The learner's own words that are still new: one tap to learn them.
  const own = lang.categories.find((c) => c.own);
  const ownNew = own ? countOf(own).total - countOf(own).learned : 0;
  const ownRow = ownNew > 0 && resume !== own
    ? h('a', { class: 'up-next own-row', href: `#/learn/${encodeURIComponent(own.id)}` },
      h('span', { class: 'kicker' }, t('own')),
      h('span', { class: 'up-next-name' }, `${own.emoji} ${topic(own)} · ${t('remaining', ownNew)}`),
      icon(arrow, 18))
    : null;

  // What's new: once, for people who were already using the app.
  const news = newsToShow(ctx.store);
  const newsCard = news ? h('section', { class: 'card news', 'aria-labelledby': 'news-title' },
    h('div', { class: 'title-row' },
      h('h2', { class: 'card-title', id: 'news-title' }, `✨ ${t('news')}`),
      h('button', {
        type: 'button', class: 'btn small',
        onclick: () => { ctx.store.updateSettings({ newsSeen: news.id }); newsCard.remove(); },
      }, t('gotIt'))),
    newsList(ctx, news)) : null;

  return h('div', { class: 'view home today', lang: lang.from, dir: lang.from === 'ar' ? 'rtl' : 'ltr' },
    h('section', { class: 'hello hero' },
      h('div', null,
        h('h1', null, h('span', { lang: lang.code, dir: 'auto' }, `${lang.greeting}!`), ' 👋'),
        h('p', { class: 'hero-line' },
          done >= goal ? t('reached') : done ? t('left', goal - done) : t('goal', goal, exercises)),
        h('div', { class: 'hero-chips' },
          h('span', { class: `hero-chip streak${s.streak ? ' lit' : ''}`, title: t('streak') },
            h('span', { class: 'flame' }, icon('flame', 18)), h('b', null, String(s.streak || 0)), h('small', null, t('day', s.streak || 0))),
          gameOn ? h('a', { class: 'hero-chip level', href: '#/journey', title: t('badges') },
            icon('bolt', 18), h('b', null, t('level', ctx.game.level().level)), h('small', null, `${ctx.game.totalXp()} XP`)) : null)),
      h('a', {
        class: `goal-ring${done >= goal ? ' done' : ''}`, href: '#/journey', style: { '--pct': pct },
        title: t('seeGoals'),
        'aria-description': t('openGoals', goal, exercises),
      }, h('span', null, done >= goal ? icon('check', 22) : h('b', null, String(done)), h('small', null, done >= goal ? t('met') : t('outOf', goal))))),
    storageBanner(ctx, { link: true }),
    voiceBanner(ctx),
    repairBanner(ctx),
    cta,
    gameOn ? questsCard(ctx) : null,
    newsCard,
    after
      ? h('a', { class: 'up-next', href: `#/learn/${encodeURIComponent(after.cat.id)}` },
        h('span', { class: 'kicker' }, t('next')),
        h('span', { class: 'up-next-name' }, after.verb === 'Continue' ? t('resume', lessonLabel(after.cat)) : lessonLabel(after.cat)),
        icon(arrow, 18))
      : null,
    modeRow,
    kitRow,
    scriptRow,
    listenRow,
    ownRow,
    h('div', { class: 'shortcuts' },
      shortcut('#/phrases', glyph('chat', 22), uiText('Phrasebook'), saved ? `★ ${t('saved', saved)}` : t('readyPhrases')),
      talk ? shortcut('#/learn/g/talk', icon('wave', 22), uiText('Talk like a local'), t('everyday')) : null,
      shortcut('#/read', icon('headphones', 22), uiText('Read & Listen'), t('stories')),
      shortcut(`#/practice/build/${buildScope}`, icon('tiles', 22), uiText('Sentences'), t('order'))),
    h('section', { class: 'card wotd' },
      h('p', { class: 'kicker' }, uiText('Word of the day')),
      h('div', { class: 'wotd-row' },
        h('div', null,
          h('a', { class: `wotd-word${Math.max(...wotd.tr.split(/\s+/).map((w) => [...w].length)) > 12 ? ' long' : ''}`, href: `#/word/${encodeURIComponent(wotd.id)}`, lang: lang.code, dir: 'auto' }, wotd.tr),
          readingLine(ctx, wotd),
          h('p', { class: 'muted' }, wotd.en)),
        playButton(ctx, wotd, { cls: 'big' }),
      ),
      h('p', { class: 'respell small', dir: 'ltr' }, h('span', null, a.respell), h('span', { class: 'ipa' }, ipaText(a.ipa))),
    ),
    learned.length ? recallCard(ctx, learned) : null,
    gameOn
      ? h('section', { class: 'card' },
        h('div', { class: 'title-row' },
          h('h2', { class: 'card-title with-icon' }, icon('trophy', 22), t('week')),
          h('a', { href: '#/journey', class: 'small' }, t('allGoals', ctx.game.level().level))),
        challengeList(ctx, { compact: true }))
      : null,
    h('a', { class: 'all-topics', href: '#/learn' }, t('topics', lang.categories.filter((c) => !c.own).length), icon(arrow, 18)),
  );
}

/**
 * Today's three quests and the chest they open (js/game.js). The chest is
 * grey until all three are done, wiggles when it is ready, and bursts open
 * on a tap: CHEST_XP, a sound, sparkles. Then it waits for tomorrow.
 */
function questsCard(ctx) {
  const t = homeText(ctx.lang.from);
  const { quests, chest } = ctx.game.dailyQuests();
  const done = quests.filter((q) => q.done).length;
  const state = chest || 'locked';
  const label = state === 'ready' ? t('ready') : state === 'open' ? t('opened') : t('locked', done);
  const chestBtn = h('button', {
    type: 'button', class: `chest ${state}`, 'aria-label': label, title: label,
    onclick: () => {
      if (state !== 'ready') { sfx('tap'); chestBtn.classList.remove('nudge'); void chestBtn.offsetWidth; chestBtn.classList.add('nudge'); return; }
      const xp = ctx.game.openChest(ctx.lang.code);
      if (!xp) return;
      sfx('chest');
      chestBtn.classList.add('opening');
      chestBtn.append(...Array.from({ length: 10 }, (_, i) => h('i', { class: 'spark', style: { '--a': `${i * 36}deg`, '--d': `${(i % 3) * 40}ms` }, 'aria-hidden': 'true' })));
      chestBtn.append(h('span', { class: 'chest-xp', dir: 'ltr', 'aria-hidden': 'true' }, `+${xp} XP`));
      ctx.toast(t('reward', xp));
      setTimeout(() => { if (card.isConnected) card.replaceWith(questsCard(ctx)); }, 1500);
    },
  }, h('span', { class: 'chest-emoji' }, icon(state === 'open' ? 'sparkle' : 'gift', 30)));
  const card = h('section', { class: `card quests${state === 'ready' ? ' ready' : ''}`, 'aria-labelledby': 'quests-title' },
    h('div', { class: 'quests-head' },
      h('div', null,
        h('h2', { class: 'card-title', id: 'quests-title' }, t('daily')),
        h('p', { class: 'muted small' }, state === 'open' ? t('tomorrow') : state === 'ready' ? t('unlock') : t('progress', done, QUEST_XP))),
      chestBtn),
    h('ul', { class: 'quest-list' }, quests.map((q) => {
      const text = ctx.lang.from && ctx.lang.from !== 'en' && Object.hasOwn(homeLabels, q.id) ? t(q.id, q.target) : q.text;
      return h('li', { class: `quest${q.done ? ' done' : ''}` },
        h('span', { class: 'quest-emoji' }, icon(q.done ? 'check' : q.icon, 24)),
        h('span', { class: 'quest-text' },
          h('b', null, text),
          h('span', { class: 'quest-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(q.target), 'aria-valuenow': String(q.value), 'aria-label': text },
            h('span', { style: { width: `${Math.round((q.value / q.target) * 100)}%` } }))),
        h('span', { class: 'quest-count' }, `${q.value}/${q.target}`));
    })));
  return card;
}

function ctaLink(arrow, href, ic, title, sub) {
  return h('a', { class: 'cta', href },
    h('span', { class: 'cta-icon' }, icon(ic, 26)),
    h('span', null, h('b', null, title), h('small', null, sub)),
    icon(arrow));
}

function shortcut(href, ic, title, sub) {
  return h('a', { class: 'shortcut', href }, ic, h('span', null, h('b', null, title), h('small', null, sub)));
}

// Low-pressure recall without advancing the spaced review schedule.
function recallCard(ctx, learned) {
  const t = homeText(ctx.lang.from);
  let index = localDayIndex() % learned.length;
  const prompt = h('div', { 'aria-live': 'polite' });
  let button = null;
  let revealed = false;
  const turn = () => {
    if (revealed) index = (index + 1) % learned.length;
    revealed = !revealed;
    draw();
  };
  // A new button each time: a quick second touch belongs to the one before it (noStrayTouch() in boot.js). On one that only
  // changed its words it took the meaning away again before it could be read.
  function draw() {
    const word = learned[index], old = button;
    prompt.replaceChildren(h('strong', { class: 'wotd-word', lang: ctx.lang.code, dir: 'auto' }, word.tr));
    if (revealed) prompt.append(h('p', { class: 'recall-answer' }, word.en));
    button = h('button', { type: 'button', class: 'btn ghost small', onclick: turn }, !revealed ? t('reveal') : learned.length > 1 ? uiText('Next word') : t('hide'));
    if (!old) return;
    const held = document.activeElement === old;
    old.replaceWith(button);
    if (held) button.focus({ preventScroll: true });
  }
  draw();
  return h('section', { class: 'card recall-card' },
    h('p', { class: 'kicker' }, `${uiText('Quick recall')} · ${t('own')}`), prompt, button);
}

// As in labels.js, keep course content and learner text separate from UI
// labels. Only the fixed templates below are formatted. Substitutions (e.g.
// a topic title) stay literal, and can be reordered for each language.
const homeLabels = {
  day: [n => n === 1 ? 'day' : 'days', 'gün', n => ukUnit(n, 'день', 'дні', 'днів'), '日', n => ({ one: 'يوم', two: 'يومان', few: 'أيام', many: 'يومًا' })[new Intl.PluralRules('ar').select(n)] || 'يوم'],
  exercises: ['', '', n => ukUnit(n, 'вправа', 'вправи', 'вправ'), '', n => arUnit(n, 'تمرينًا', 'تمارين')],
  first: ['Start your first lesson', 'İlk derse başla', 'Почати перший урок', '最初のレッスンを始める', 'ابدأ درسك الأول'],
  start: ['Learn: {0}', 'Öğren: {0}', 'Вивчити: {0}', '「{0}」を学ぶ', 'تعلّم: {0}'],
  resume: ['Continue {0}', 'Devam et: {0}', 'Продовжити: {0}', '「{0}」の続き', 'تابع: {0}'],
  upcoming: ['Next {0}', 'Sıradaki {0} kelime', 'Далі: {0}', '次の{0}語', 'الكلمات التالية: {0}'],
  learned: ['{0} learned', 'Öğrenilen: {0}', 'Вивчено: {0}', '学習済み {0}', 'تعلّمت: {0}'],
  review: [n => `Review ${n} word${n === 1 ? '' : 's'}`, '{0} kelimeyi tekrarla', 'Повторити слова ({0})', '{0}語を復習', 'راجع الكلمات ({0})'],
  refresh: ['Keep them fresh before you forget them', 'Unutmadan pekiştir', 'Повтори, поки пам’ятаєш', '忘れる前におさらいしよう', 'راجعها قبل أن تنساها'],
  complete: ['All caught up!', 'Hepsi tamam!', 'Усе готово!', 'すべて完了！', 'أحسنت، أنجزت كل شيء!'],
  choose: ['Every topic learned - practise anything you like', 'Tüm konular bitti. Dilediğin gibi pratik yap', 'Усі теми вивчено. Вибирай будь-які вправи', '全トピックを学習済み。好きな練習をしよう', 'أكملت كل المواضيع. تدرّب على ما تحب'],
  next: ['Up next', 'Sırada', 'Далі', '次は', 'بعد ذلك'],
  trip: ['Trip soon?', 'Yakında yolculuk mu var?', 'Скоро в дорогу?', '旅行前に', 'مسافر قريبًا؟'],
  essentials: ['Essentials', 'Temel ifadeler', 'Найпотрібніше', '必須フレーズ', 'أساسيات السفر'],
  mode: ['Mode', 'Mod', 'Режим', 'モード', 'الوضع'],
  listen: ['Listening only is on', 'Sadece dinleme açık', 'Увімкнено «Лише слухати»', '「聞くだけ」がオン', 'الاستماع فقط'],
  speak: ['Speaking only is on', 'Sadece konuşma açık', 'Увімкнено «Лише говорити»', '「話すだけ」がオン', 'المحادثة فقط'],
  change: ['Change', 'Değiştir', 'Змінити', '変更', 'تغيير'],
  keepListening: ['Keep listening', 'Dinlemeye dön', 'Слухати далі', '続きから聞く', 'تابع الاستماع'],
  text: ['Your text', 'Metnin', 'Твій текст', '自分のテキスト', 'نصّك'],
  line: ['line {0}', '{0}. satır', 'рядок {0}', '{0}行目', 'السطر {0}'],
  script: ['New script?', 'Yeni bir alfabe mi?', 'Нова абетка?', '初めての文字？', 'حروف جديدة؟'],
  kana: ['Kana: chart and quiz', 'Kana tablosu ve testi', 'Кана: таблиця й тест', 'かな表とクイズ', 'جدول الكانا واختبار'],
  letters: ['Letters: chart and quiz', 'Harf tablosu ve testi', 'Літери: таблиця й тест', '文字表とクイズ', 'جدول الحروف واختبار'],
  own: ['Your words', 'Kelimelerin', 'Твої слова', '自分の単語', 'كلماتك'],
  remaining: ['{0} to learn', 'Kalan: {0}', 'Залишилося: {0}', '未学習 {0}語', 'المتبقي: {0}'],
  news: ['New in Verbuzo', 'Verbuzo’da yenilikler', 'Що нового у Verbuzo', 'Verbuzoの新機能', 'الجديد في Verbuzo'],
  gotIt: ['Got it', 'Anladım', 'Зрозуміло', '了解', 'فهمت'],
  more: ['Show {0} more', '{0} tane daha göster', 'Показати ще {0}', 'さらに{0}件表示', 'عرض المزيد ({0})'],

  goal: ['Today’s goal: {0} exercises', 'Bugünün hedefi: {0} alıştırma', 'Ціль на сьогодні: {0} {1}', '今日の目標：{0}問', 'هدف اليوم: {0} {1}'],
  left: ['{0} more for today’s goal', 'Bugünkü hedefe {0} kaldı', 'До цілі на сьогодні: {0}', '今日の目標まであと{0}問', 'بقي {0} لتحقيق هدف اليوم'],
  reached: ['Daily goal met - nice work!', 'Günlük hedefe ulaştın, harika!', 'Щоденної цілі досягнуто. Чудово!', '今日の目標達成！お見事！', 'حققت هدف اليوم، أحسنت!'],
  streak: ['Day streak', 'Günlük seri', 'Серія днів', '連続学習日数', 'سلسلة الأيام'],
  badges: ['Level and badges', 'Seviye ve rozetler', 'Рівень і відзнаки', 'レベルとバッジ', 'المستوى والشارات'],
  level: ['Lv {0}', 'Sv. {0}', 'Рів. {0}', 'Lv {0}', 'مستوى {0}'],
  seeGoals: ['Daily goal - see your goals', 'Günlük hedeflerini gör', 'Щоденна ціль. Переглянути цілі', '毎日の目標 · 目標を見る', 'هدف اليوم · اعرض أهدافك'],
  openGoals: ['Daily goal of {0} exercises. Open goals', 'Günlük hedef: {0} alıştırma. Hedefleri aç', 'Щоденна ціль: {0} {1}. Відкрити цілі', '毎日の目標は{0}問。目標を開く', 'الهدف اليومي: {0} {1}. افتح الأهداف'],
  met: ['goal met', 'tamam', 'готово', '達成', 'تحقّق الهدف'],
  outOf: ['of {0} today', '/ {0}', 'із {0}', '/ {0}問', 'من {0}'],

  saved: ['{0} saved', 'Kayıtlı: {0}', 'Збережено: {0}', '保存済み {0}件', 'المحفوظة: {0}'],
  readyPhrases: ['Ready-made phrases', 'Hazır ifadeler', 'Готові фрази', 'すぐ使える表現', 'عبارات جاهزة'],
  everyday: ['Slang & everyday speech', 'Argo ve günlük dil', 'Сленг і жива мова', 'スラングと日常会話', 'العامية والكلام اليومي'],
  order: ['Put words in order', 'Kelimeleri sırala', 'Упорядкуй слова', '単語を並べよう', 'رتّب الكلمات'],
  stories: ['Dialogues & stories', 'Diyaloglar ve öyküler', 'Діалоги й оповідання', '会話と物語', 'حوارات وقصص'],
  week: ['This week', 'Bu hafta', 'Цього тижня', '今週', 'هذا الأسبوع'],
  allGoals: ['Level {0} · all goals', 'Seviye {0} · tüm hedefler', 'Рівень {0} · усі цілі', 'レベル{0} · すべての目標', 'المستوى {0} · كل الأهداف'],
  topics: ['All {0} topics, grammar and texts', 'Tüm konular ({0}), dil bilgisi ve metinler', 'Усі теми ({0}), граматика й тексти', '全{0}トピック・文法・文章', 'كل المواضيع ({0}) والقواعد والنصوص'],
  reveal: ['Reveal meaning', 'Anlamı göster', 'Показати значення', '意味を見る', 'أظهر المعنى'],
  hide: ['Hide meaning', 'Anlamı gizle', 'Сховати значення', '意味を隠す', 'أخفِ المعنى'],

  daily: ['Daily quests', 'Günlük görevler', 'Щоденні завдання', '今日のクエスト', 'مهام اليوم'],
  ready: ['Open today’s chest', 'Bugünün sandığını aç', 'Відкрити скриню дня', '今日の宝箱を開ける', 'افتح صندوق اليوم'],
  opened: ['Chest opened: new quests tomorrow', 'Sandık açıldı. Yarın yeni görevler var', 'Скриню відкрито. Нові завдання завтра', '宝箱は開封済み。新しいクエストは明日', 'فُتح الصندوق. مهام جديدة غدًا'],
  locked: ['Chest: {0} of 3 quests done', 'Sandık: {0}/3 görev tamamlandı', 'Скриня: виконано {0} з 3 завдань', '宝箱：クエスト{0}/3件完了', 'الصندوق: أنجزت {0} من 3 مهام'],
  reward: ['Chest opened: +{0} XP', 'Sandık açıldı: +{0} XP', 'Скриню відкрито: +{0} XP', '宝箱を開けた！ +{0} XP', 'فتحت الصندوق! \u200e+{0} XP'],
  tomorrow: ['All done! New quests tomorrow.', 'Hepsi tamam! Yarın yeni görevler var.', 'Усе готово! Нові завдання завтра.', 'すべて完了！また明日、新しいクエストに挑戦しよう。', 'أنجزت كل شيء! مهام جديدة غدًا.'],
  unlock: ['All three done: open your chest!', 'Üçü de tamam. Sandığını aç!', 'Усі три виконано. Відкрий скриню!', '3つとも完了！宝箱を開けよう！', 'أكملت المهام الثلاث. افتح صندوقك!'],
  progress: ['{0} of 3 done · each gives +{1} XP', '{0}/3 tamamlandı · her biri +{1} XP', 'Виконано {0} з 3 · за кожне +{1} XP', '{0}/3件完了 · 1件ごとに+{1} XP', 'أنجزت {0} من 3 · لكل مهمة \u200e+{1} XP'],
  answers: ['Answer {0} questions', '{0} soruyu yanıtla', 'Дай відповідь на {0} запитань', '{0}問に答えよう', 'أجب عن {0} سؤالًا'],
  right: ['Get {0} answers right', '{0} doğru yanıt ver', 'Дай {0} правильних відповідей', '{0}問正解しよう', 'أجب عن {0} سؤالًا بشكل صحيح'],
  combo: ['Reach a combo of {0}', 'Üst üste {0} doğru yanıt ver', 'Дай {0} правильних відповідей поспіль', '{0}問連続で正解しよう', 'أجب عن {0} أسئلة متتالية بشكل صحيح'],
  learn: ['Learn {0} new words', '{0} yeni kelime öğren', 'Вивчи {0} нових слів', '新しい単語を{0}語覚えよう', 'تعلّم {0} كلمات جديدة'],
  rounds: ['Finish {0} rounds', '{0} tur tamamla', 'Заверши {0} раунди', '{0}ラウンドを終えよう', 'أكمل جولتين'],
  xp: ['Earn {0} XP', '{0} XP kazan', 'Зароби {0} XP', '{0} XPを獲得しよう', 'اكسب {0} نقطة خبرة'],
};

function ukUnit(n, one, few, many) {
  const form = new Intl.PluralRules('uk').select(n);
  return form === 'one' ? one : form === 'few' ? few : many;
}

function arUnit(n, singular, plural) {
  return new Intl.PluralRules('ar').select(n) === 'few' ? plural : singular;
}

function homeText(from) {
  const column = Math.max(0, ['en', 'tr', 'uk', 'ja', 'ar'].indexOf(from));
  return (key, ...args) => {
    const template = homeLabels[key][column];
    return typeof template === 'function' ? template(...args) : template.replace(/\{(\d+)\}/g, (_, i) => args[i]);
  };
}
