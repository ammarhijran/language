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
      h('span', { 'aria-hidden': 'true' }, n.emoji), h('span', null, h('b', null, n.text), h('small', null, n.where))));
  const list = h('ul', { class: 'news-list', id: 'news-list' }, news.items.slice(0, NEWS_SHOWN).map(item));
  const rest = news.items.length - NEWS_SHOWN;
  if (rest <= 0) return list;
  const more = h('button', {
    type: 'button', class: 'btn ghost small news-more', 'aria-controls': 'news-list',
    onclick: () => { list.append(...news.items.slice(NEWS_SHOWN).map(item)); more.remove(); list.children[NEWS_SHOWN]?.querySelector('a')?.focus(); },
  }, `Show ${rest} more`);
  return h('div', null, list, more);
}

export default function home(ctx) {
  const { lang } = ctx;
  const s = computeStats(ctx);
  const { resume, next } = nextTopics(ctx, { count: 2 });
  const counts = topicCounts(ctx);
  const wotd = wordOfTheDay(ctx);
  const a = lang.analyze(wotd);
  const gameOn = ctx.settings.gameOn;

  const countOf = (c) => counts.get(c.id) || { learned: 0, total: 0 };
  const lessonLabel = (c) => `${c.emoji} ${c.name} · ${countOf(c).learned}/${countOf(c).total}`;

  // One main thing to do, and what comes after it.
  let cta;
  let after = null; // { cat, verb }
  if (s.due > 0) {
    cta = ctaLink('#/review', 'repeat', `Review ${s.due} word${s.due === 1 ? '' : 's'}`, 'Keep them fresh before you forget them');
    const c = resume || next[0];
    if (c) after = { cat: c, verb: resume ? 'Continue' : 'Learn' };
  } else if (resume) {
    cta = ctaLink(`#/learn/${encodeURIComponent(resume.id)}`, 'book', `Continue ${resume.name}`, `${resume.emoji} Next ${Math.min(ctx.settings.lessonSize, countOf(resume).total - countOf(resume).learned)} · ${countOf(resume).learned}/${countOf(resume).total} learned`);
    if (next[0]) after = { cat: next[0], verb: 'Then' };
  } else if (next[0]) {
    const first = !s.learned;
    cta = ctaLink(`#/learn/${encodeURIComponent(next[0].id)}`, 'book', first ? 'Start your first lesson' : `Learn: ${next[0].name}`, `${next[0].emoji} ${first ? next[0].name : `${countOf(next[0]).learned}/${countOf(next[0]).total} learned`}`);
    if (next[1]) after = { cat: next[1], verb: 'Then' };
  } else {
    cta = ctaLink('#/practice', 'check', 'All caught up!', 'Every topic learned - practise anything you like');
  }

  const goal = ctx.settings.dailyGoal;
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
      h('span', { class: 'kicker' }, 'Trip soon?'),
      h('span', { class: 'up-next-name' }, `🎒 Essentials · ${kitLearned}/${kit.length}`),
      icon('arrow', 18))
    : null;

  // Listening only or speaking only is on: say so where the day starts, with the way back.
  const only = STUDY_MODES.find((m) => m.id === studyMode(ctx.settings));
  const modeRow = only.id === 'all' ? null
    : h('a', { class: 'up-next kit-row mode-row', href: '#/practice' },
      h('span', { class: 'kicker' }, 'Mode'),
      h('span', { class: 'up-next-name' }, `${only.emoji} ${only.name} is on`),
      h('span', { class: 'small muted' }, 'Change'));

  // A text left part-way in Read & Listen: back to it in one tap (it offers to continue from that line).
  const last = devicePref('readLast', null);
  const listenRow = last && typeof last === 'object' && last.lang === lang.code && typeof last.id === 'string' && Number(last.line) > 0
    ? h('a', { class: 'up-next kit-row listen-row', href: `#/read/${encodeURIComponent(last.id)}` },
      h('span', { class: 'kicker' }, 'Keep listening'),
      h('span', { class: 'up-next-name' }, `🎧 ${String(last.title || 'Your text').slice(0, 60)} · line ${Number(last.line) + 1}`),
      icon('arrow', 18))
    : null;

  // A script that is new (kana, Arabic, Cyrillic), near the start: the letter quiz, one tap away.
  const scriptRow = typeof lang.letterName === 'function' && Object.keys(ctx.store.getCards(lang.code)).length < 60
    ? h('a', { class: 'up-next kit-row script-row', href: '#/speak/alphabet' },
      h('span', { class: 'kicker' }, 'New script?'),
      h('span', { class: 'up-next-name' }, `🔤 ${lang.code === 'ja' ? 'Kana' : 'Letters'}: chart and quiz`),
      icon('arrow', 18))
    : null;

  // The learner's own words that are still new: one tap to learn them.
  const own = lang.categories.find((c) => c.own);
  const ownNew = own ? countOf(own).total - countOf(own).learned : 0;
  const ownRow = ownNew > 0 && resume !== own
    ? h('a', { class: 'up-next own-row', href: `#/learn/${encodeURIComponent(own.id)}` },
      h('span', { class: 'kicker' }, 'Your words'),
      h('span', { class: 'up-next-name' }, `${own.emoji} ${own.name} · ${ownNew} to learn`),
      icon('arrow', 18))
    : null;

  // What's new: once, for people who were already using the app.
  const news = newsToShow(ctx.store);
  const newsCard = news ? h('section', { class: 'card news', 'aria-labelledby': 'news-title' },
    h('div', { class: 'title-row' },
      h('h2', { class: 'card-title', id: 'news-title' }, '✨ New in Verbuzo'),
      h('button', {
        type: 'button', class: 'btn small',
        onclick: () => { ctx.store.updateSettings({ newsSeen: news.id }); newsCard.remove(); },
      }, 'Got it')),
    newsList(ctx, news)) : null;

  return h('div', { class: 'view home today' },
    h('section', { class: 'hello hero' },
      h('div', null,
        h('h1', null, h('span', { lang: lang.code }, `${lang.greeting}!`), ' 👋'),
        h('p', { class: 'hero-line' },
          done >= goal ? 'Daily goal met - nice work!' : done ? `${goal - done} more for today’s goal` : `Today’s goal: ${goal} exercises`),
        h('div', { class: 'hero-chips' },
          h('span', { class: `hero-chip streak${s.streak ? ' lit' : ''}`, title: 'Day streak' },
            h('span', { class: 'flame' }, icon('flame', 18)), h('b', null, String(s.streak || 0)), h('small', null, s.streak === 1 ? 'day' : 'days')),
          gameOn ? h('a', { class: 'hero-chip level', href: '#/journey', title: 'Level and badges' },
            icon('bolt', 18), h('b', null, `Lv ${ctx.game.level().level}`), h('small', null, `${ctx.game.totalXp()} XP`)) : null)),
      h('a', {
        class: `goal-ring${done >= goal ? ' done' : ''}`, href: '#/journey', style: { '--pct': pct },
        title: 'Daily goal - see your goals',
        'aria-description': `Daily goal of ${goal} exercises. Open goals`,
      }, h('span', null, done >= goal ? icon('check', 22) : h('b', null, String(done)), h('small', null, done >= goal ? 'goal met' : `of ${goal} today`)))),
    storageBanner(ctx, { link: true }),
    voiceBanner(ctx),
    repairBanner(ctx),
    cta,
    gameOn ? questsCard(ctx) : null,
    newsCard,
    after
      ? h('a', { class: 'up-next', href: `#/learn/${encodeURIComponent(after.cat.id)}` },
        h('span', { class: 'kicker' }, 'Up next'),
        h('span', { class: 'up-next-name' }, after.verb === 'Continue' ? 'Continue ' : '', lessonLabel(after.cat)),
        icon('arrow', 18))
      : null,
    modeRow,
    kitRow,
    scriptRow,
    listenRow,
    ownRow,
    h('div', { class: 'shortcuts' },
      shortcut('#/phrases', glyph('chat', 22), 'Phrasebook', saved ? `★ ${saved} saved` : 'Ready-made phrases'),
      talk ? shortcut('#/learn/g/talk', icon('wave', 22), 'Talk like a local', 'Slang & everyday speech') : null,
      shortcut('#/read', icon('headphones', 22), 'Read & Listen', 'Dialogues & stories'),
      shortcut(`#/practice/build/${buildScope}`, icon('tiles', 22), 'Sentences', 'Put words in order')),
    h('section', { class: 'card wotd' },
      h('p', { class: 'kicker' }, 'Word of the day'),
      h('div', { class: 'wotd-row' },
        h('div', null,
          h('a', { class: `wotd-word${Math.max(...wotd.tr.split(/\s+/).map((w) => [...w].length)) > 12 ? ' long' : ''}`, href: `#/word/${encodeURIComponent(wotd.id)}`, lang: lang.code }, wotd.tr),
          readingLine(ctx, wotd),
          h('p', { class: 'muted' }, wotd.en)),
        playButton(ctx, wotd, { cls: 'big' }),
      ),
      h('p', { class: 'respell small' }, h('span', null, a.respell), h('span', { class: 'ipa' }, ipaText(a.ipa))),
    ),
    learned.length ? recallCard(ctx, learned) : null,
    gameOn
      ? h('section', { class: 'card' },
        h('div', { class: 'title-row' },
          h('h2', { class: 'card-title with-icon' }, icon('trophy', 22), 'This week'),
          h('a', { href: '#/journey', class: 'small' }, levelLine(ctx))),
        challengeList(ctx, { compact: true }))
      : null,
    h('a', { class: 'all-topics', href: '#/learn' }, `All ${lang.categories.filter((c) => !c.own).length} topics, grammar and texts`, icon('arrow', 18)),
  );
}

/**
 * Today's three quests and the chest they open (js/game.js). The chest is
 * grey until all three are done, wiggles when it is ready, and bursts open
 * on a tap: CHEST_XP, a sound, sparkles. Then it waits for tomorrow.
 */
function questsCard(ctx) {
  const { quests, chest } = ctx.game.dailyQuests();
  const done = quests.filter((q) => q.done).length;
  const state = chest || 'locked';
  const label = state === 'ready' ? 'Open today’s chest' : state === 'open' ? 'Chest opened: new quests tomorrow' : `Chest: ${done} of 3 quests done`;
  const chestBtn = h('button', {
    type: 'button', class: `chest ${state}`, 'aria-label': label, title: label,
    onclick: () => {
      if (state !== 'ready') { sfx('tap'); chestBtn.classList.remove('nudge'); void chestBtn.offsetWidth; chestBtn.classList.add('nudge'); return; }
      const xp = ctx.game.openChest(ctx.lang.code);
      if (!xp) return;
      sfx('chest');
      chestBtn.classList.add('opening');
      chestBtn.append(...Array.from({ length: 10 }, (_, i) => h('i', { class: 'spark', style: { '--a': `${i * 36}deg`, '--d': `${(i % 3) * 40}ms` }, 'aria-hidden': 'true' })));
      chestBtn.append(h('span', { class: 'chest-xp', 'aria-hidden': 'true' }, `+${xp} XP`));
      ctx.toast(`Chest opened: +${xp} XP`);
      setTimeout(() => { if (card.isConnected) card.replaceWith(questsCard(ctx)); }, 1500);
    },
  }, h('span', { class: 'chest-emoji' }, icon(state === 'open' ? 'sparkle' : 'gift', 30)));
  const card = h('section', { class: `card quests${state === 'ready' ? ' ready' : ''}`, 'aria-labelledby': 'quests-title' },
    h('div', { class: 'quests-head' },
      h('div', null,
        h('h2', { class: 'card-title', id: 'quests-title' }, 'Daily quests'),
        h('p', { class: 'muted small' }, state === 'open' ? 'All done! New quests tomorrow.' : state === 'ready' ? 'All three done: open your chest!' : `${done} of 3 done · each gives +${QUEST_XP} XP`)),
      chestBtn),
    h('ul', { class: 'quest-list' }, quests.map((q) => h('li', { class: `quest${q.done ? ' done' : ''}` },
      h('span', { class: 'quest-emoji' }, icon(q.done ? 'check' : q.icon, 24)),
      h('span', { class: 'quest-text' },
        h('b', null, q.text),
        h('span', { class: 'quest-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(q.target), 'aria-valuenow': String(q.value), 'aria-label': q.text },
          h('span', { style: { width: `${Math.round((q.value / q.target) * 100)}%` } }))),
      h('span', { class: 'quest-count' }, `${q.value}/${q.target}`)))));
  return card;
}

function ctaLink(href, ic, title, sub) {
  return h('a', { class: 'cta', href },
    h('span', { class: 'cta-icon' }, icon(ic, 26)),
    h('span', null, h('b', null, title), h('small', null, sub)),
    icon('arrow'));
}

function shortcut(href, ic, title, sub) {
  return h('a', { class: 'shortcut', href }, ic, h('span', null, h('b', null, title), h('small', null, sub)));
}

function levelLine(ctx) {
  const lv = ctx.game.level();
  return `Level ${lv.level} · all goals`;
}

// Low-pressure recall without advancing the spaced review schedule.
function recallCard(ctx, learned) {
  const first = localDayIndex() % learned.length;
  let index = first;
  const prompt = h('div', { 'aria-live': 'polite' });
  const button = h('button', { type: 'button', class: 'btn ghost small' });
  const card = h('section', { class: 'card recall-card' },
    h('p', { class: 'kicker' }, 'Quick recall · Your words'), prompt, button);
  let revealed = false;
  function draw() {
    const word = learned[index];
    prompt.replaceChildren(h('strong', { class: 'wotd-word', lang: ctx.lang.code }, word.tr));
    if (revealed) prompt.append(h('p', { class: 'recall-answer' }, word.en));
    button.textContent = !revealed ? 'Reveal meaning' : learned.length > 1 ? 'Next word' : 'Hide meaning';
  }
  button.addEventListener('click', () => {
    if (revealed) index = (index + 1) % learned.length;
    revealed = !revealed;
    // Touch may leave the button unfocused. Protect a round between answers
    // until the last word wraps back to the day's first hidden prompt.
    card.dataset.recall = revealed || index !== first ? 'active' : 'complete';
    draw();
  });
  draw();
  return card;
}
