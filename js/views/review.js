import { tx, txn, lower, dateLocale } from '../moreLabels.js';
import { label as uiText, percent } from '../labels.js';
import { shelfLabels } from '../shelfLabels.js';
import { h, icon, shuffle } from '../ui.js';
import { runSession } from '../session.js';
import { newCard, review as schedule, missedToday, AGAIN, startOfDay } from '../srs.js';
import { missedChips } from '../components.js';
import { dueWords, dueSoonWords, chooseReviewType, nextCategory, nextReviews, studyMode, typeInMode, STUDY_MODES } from '../stats.js';

const EASIER = { type: 'produce', speak: 'produce', flashcard: 'produce', produce: 'meaning', listen: 'meaning', meaning: 'produce', build: 'produce', stress: 'meaning', cloze: 'produce' };

export default function review(ctx, mode) {
  const { lang, store } = ctx;
  // #/review/ahead: nothing is due, and tomorrow's words are reviewed today.
  const now = dueWords(ctx);
  const ahead = mode === 'ahead' && !now.length;
  const due = ahead ? dueSoonWords(ctx) : now;

  if (!due.length) return empty(ctx);
  // Listening only / speaking only: every question in that one way (also the easier re-ask after a miss).
  const only = studyMode(ctx.settings);

  const items = shuffle(due.slice(0, ctx.settings.sessionSize))
    .map(({ word, card }) => ({ word, type: typeInMode(chooseReviewType(card, word, lang, { typing: ctx.settings.typing !== false, speaking: ctx.settings.speaking !== false }), only) }));
  const firstTry = new Map();

  return h('div', { class: 'view' }, runSession(ctx, {
    label: `${ahead ? tx('Review ahead') : tx('Review')}${only === 'all' ? '' : ` · ${lower(tx(STUDY_MODES.find((m) => m.id === only).name))}`}`,
    items,
    onResult(item, r) {
      if (r.skipped) return { ...item, type: 'flashcard' };
      const now = Date.now();
      const card = store.getCard(lang.code, item.word.id) || newCard(now);
      // Only a word's first rating may change its ease. The easier re-asks
      // after a miss, and any session later the same day that brings the
      // missed word back, just reschedule it.
      const seen = firstTry.has(item.word.id);
      const retry = seen || missedToday(card, now);
      store.setCard(lang.code, item.word.id, schedule(card, r.rating, now, { retry, slip: r.slip, id: item.word.id }));
      store.logActivity(lang.code, { reviews: 1, correct: r.correct ? 1 : 0 });
      if (!seen) firstTry.set(item.word.id, r.correct);
      if (r.rating === AGAIN) {
        const retries = (item.retries || 0) + 1;
        if (retries <= 2) return { word: item.word, type: typeInMode(EASIER[item.type] || 'meaning', only), retries };
      }
      return null;
    },
    onFinish() {
      const n = firstTry.size;
      const right = [...firstTry.values()].filter(Boolean).length;
      const tomorrow = startOfDay(Date.now(), 2); // end of tomorrow, by the calendar
      const comingUp = Object.values(store.getCards(lang.code)).filter((c) => c.due < tomorrow).length;
      return h('div', { class: 'summary' },
        h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, right === n ? '🏆' : '💪'),
        h('h2', null, tx('Review complete')),
        h('p', { class: 'big-number' }, percent(n ? Math.round((right / n) * 100) : 0)),
        h('p', { class: 'muted' }, tx('{0} of {1} right on the first try.', right, n), ' ', txn(comingUp, '{0} word due by tomorrow.', '{0} words due by tomorrow.')),
        h('div', { class: 'actions stack' },
          dueWords(ctx).length
            ? h('button', { type: 'button', class: 'btn primary wide', onclick: () => ctx.rerender() }, tx('Keep reviewing'), icon('arrow', 18))
            : h('a', { class: 'btn primary wide', href: nextCategory(ctx) ? `#/learn/${nextCategory(ctx).id}` : '#/practice' }, tx('Learn something new')),
          h('a', { class: 'btn wide', href: '#/speak/drill' }, icon('mic', 18), tx('Speaking drill')),
          h('a', { class: 'btn ghost wide', href: '#/' }, uiText('Back home'))),
        missedChips(ctx, [...firstTry].filter(([, ok]) => !ok).map(([id]) => lang.byId(id))),
      );
    },
  }));
}

/** "Next: 3 words tomorrow." English has its sentence; the other languages name the count and the day, as Practice does. */
function nextLine(ctx, next) {
  const from = ctx.lang.from;
  if (!from || from === 'en') return tx('Next: {0}.', next.text);
  const t = shelfLabels(from);
  const day = new Date(startOfDay(Date.now(), next.days));
  const when = next.days === 0 ? t('later today')
    : next.days === 1 ? new Intl.RelativeTimeFormat(dateLocale(from), { numeric: 'auto' }).format(1, 'day')
      : day.toLocaleDateString(dateLocale(from), next.days < 7 ? { weekday: 'long' } : { weekday: 'long', month: 'short', day: 'numeric' });
  return `${t('Next: {n} · {when}', { n: next.n, when })}.`;
}

function empty(ctx) {
  const learned = Object.keys(ctx.store.getCards(ctx.lang.code)).length;
  const next = nextCategory(ctx);
  const upcoming = learned ? nextReviews(ctx.lang, ctx.store.getCards(ctx.lang.code)) : null;
  const soon = dueSoonWords(ctx).length;
  return h('div', { class: 'view' },
    h('div', { class: 'summary' },
      h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, learned ? '✅' : '🌱'),
      h('h2', null, learned ? tx('Nothing to review right now') : tx('No words to review yet')),
      h('p', { class: 'muted' }, learned
        ? [tx('Words come back just before you’re likely to forget them.'), ' ', upcoming ? `${nextLine(ctx, upcoming)} ` : '', tx('Until then, keep going:')]
        : tx('Learn a few words first and they’ll show up here for spaced-repetition review.')),
      h('div', { class: 'actions stack' },
        next ? h('a', { class: 'btn primary wide', href: `#/learn/${next.id}` }, tx('Learn: {0} {1}', next.emoji, next.name)) : null,
        // A day without time coming up? Tomorrow's words can be done today.
        soon ? h('a', { class: `btn wide${next ? '' : ' primary'}`, id: 'review-ahead', href: '#/review/ahead' }, txn(soon, 'Review ahead: {0} word due by tomorrow', 'Review ahead: {0} words due by tomorrow')) : null,
        learned ? h('a', { class: 'btn wide', href: '#/practice' }, tx('Practise anyway')) : null,
        h('a', { class: 'btn ghost wide', href: '#/speak' }, icon('mic', 18), tx('Speak'))),
    ),
  );
}
