import { tx, txn, dateLocale, lower } from '../moreLabels.js';
import { percent } from '../labels.js';
import { h, icon, meter, set, growList, debounce } from '../ui.js';
import { computeStats, nextCategory, reviewForecast, activityCalendar } from '../stats.js';
import { status, STATUS_LABEL } from '../srs.js';
import { skillSummary, SKILL_MIN } from '../skills.js';
import { playButton } from '../components.js';

/**
 * Your skills: how the last answers of each kind of question went - the
 * weakest with a link to a round of just that. Shown once two kinds have
 * enough answers to compare.
 */
function skillsCard(ctx) {
  const { lang, store } = ctx;
  const { rows, weakest } = skillSummary(store.getSkills(lang.code), lang);
  if (rows.length < 2) return null;
  const weak = rows.find((r) => r.id === weakest) || null;
  return h('section', { class: 'card skills' },
    h('h2', { class: 'card-title' }, tx('Your skills')),
    h('ul', { class: 'skill-list' }, rows.map((r) => h('li', { class: r.id === weakest ? 'weakest' : null },
      h('span', { class: 'skill-icon', 'aria-hidden': 'true' }, r.emoji),
      h('span', { class: 'skill-name' }, h('b', null, tx(r.name)), h('small', null, tx(r.hint))),
      h('span', { class: 'skill-pct' }, percent(r.pct), h('span', { class: 'sr-only' }, ` ${tx('right, of the last {0} answers', r.total)}`)),
      meter(r.right, r.total)))),
    weak && (weak.mode || weak.href)
      ? h('p', { class: 'skill-next' }, tx('{0} is the one to work on.', tx(weak.name)), ' ',
        h('a', { class: 'btn small', href: weak.href || `#/practice/${weak.mode}` }, tx('Practise {0}', lower(tx(weak.name))), icon('arrow', 16)))
      : null,
    h('p', { class: 'hint chart-note' }, tx('How your last answers of each kind went (up to {0}, on this device). A kind shows up after {1} answers.', store.SKILL_WINDOW, SKILL_MIN)));
}

export default function progress(ctx, catFilter) {
  const { lang, store } = ctx;
  const s = computeStats(ctx);
  const cards = store.getCards(lang.code);

  // Last 14 days of activity (summed over synced devices).
  const today = new Date();
  const history = Array.from({ length: 14 }, (_, k) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (13 - k)); // calendar days: 24 h steps can skip a day across DST
    return { d, n: store.dayTotal(store.getDay(lang.code, d)) };
  });
  const busiest = Math.max(...history.map((x) => x.n));
  const maxN = Math.max(5, busiest);
  const nothingYet = s.learned === 0 && busiest === 0;

  let query = '';
  let filter = 'all';
  let cat = lang.categories.some((c) => c.id === catFilter) ? catFilter : 'all';
  const list = h('ul', { class: 'word-list' });

  const row = (w) => {
    const st = status(cards[w.id]);
    return h('li', null,
      playButton(ctx, w),
      h('a', { href: `#/word/${encodeURIComponent(w.id)}`, class: 'word-row' },
        h('b', { lang: lang.code }, w.tr),
        h('span', { class: 'muted' }, w.en)),
      h('span', { class: `badge ${st}` }, tx(STATUS_LABEL[st])));
  };

  // The list sits below the stats, so it is built a screenful at a time
  // (hundreds of rows at once made opening Progress and every search slow).
  let stopList = () => {};
  function renderList() {
    searchLater.cancel(); // a filter changed: no need to redo it for the search too
    stopList();
    const notes = filter === 'noted' ? store.getNotes(lang.code) : null;
    const rows = lang.words.filter((w) => {
      if (cat !== 'all' && w.cat !== cat) return false;
      if (filter === 'missed') { if (!(cards[w.id]?.lapses > 0)) return false; }
      else if (filter === 'noted') { if (!Object.hasOwn(notes, w.id)) return false; }
      else if (filter !== 'all' && status(cards[w.id]) !== filter) return false;
      return lang.matches(w, query);
    });
    // The words missed most come first.
    if (filter === 'missed') rows.sort((a, b) => cards[b.id].lapses - cards[a.id].lapses);
    if (!rows.length) {
      stopList = () => {};
      set(list, h('li', { class: 'muted empty' }, tx('No words match.')));
      return;
    }
    stopList = growList(list, rows, row, { first: 40, step: 120, label: tx('Show more words') });
  }
  const searchLater = debounce(renderList, 150);
  ctx.onCleanup(() => { searchLater.cancel(); stopList(); });

  const search = h('input', {
    type: 'search', class: 'search', placeholder: tx('Search words'), 'aria-label': tx('Search words'),
    autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
    oninput: (e) => { query = e.target.value.trim(); searchLater(); },
  });
  const statusSelect = h('select', { class: 'select', 'aria-label': tx('Filter by status'), onchange: (e) => { filter = e.target.value; renderList(); } },
    h('option', { value: 'all' }, tx('All statuses')),
    Object.entries(STATUS_LABEL).map(([k, v]) => h('option', { value: k }, tx(v))),
    // Not statuses, but the two other ways to pick words out of the list.
    h('option', { value: 'missed' }, tx('Missed before (most first)')),
    h('option', { value: 'noted' }, tx('With a note of mine')));
  const catSelect = h('select', { class: 'select', 'aria-label': tx('Filter by topic'), onchange: (e) => { cat = e.target.value; renderList(); } },
    h('option', { value: 'all' }, tx('All topics')),
    lang.categories.map((c) => h('option', { value: c.id, selected: c.id === cat }, `${c.emoji} ${c.name}`)));

  renderList();

  // Six weeks as a calendar: which days were practised, and how much against the daily goal.
  const weeks = activityCalendar((d) => {
    const day = store.getDay(lang.code, d);
    return { n: store.dayTotal(day), goalMet: day.goalMet || day.repaired };
  }, { goal: ctx.settings.dailyGoal });
  const past = weeks.filter((c) => !c.future);
  const activeDays = past.filter((c) => c.level > 0).length;
  const goalDays = past.filter((c) => c.level === 3).length;
  const next = nextCategory(ctx);
  // Reviews coming up: what falls due on each of the next seven days.
  const ahead = reviewForecast(lang, cards);
  const aheadMax = Math.max(1, ...ahead.map((x) => x.n));
  const aheadTotal = ahead.reduce((n, x) => n + x.n, 0);
  const dayName = (d) => d.toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
  // Monday to Sunday above the calendar. English keeps its letters; the others take theirs from the calendar itself.
  const weekdays = lang.from && lang.from !== 'en'
    ? Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(dateLocale(), { weekday: 'narrow' }))
    : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  // The busiest day and today carry their numbers; the rest is the shape.
  const labelled = new Set([13, busiest ? history.findIndex((x) => x.n === busiest) : -1]);

  return h('div', { class: 'view progress' },
    h('h1', null, tx('Progress')),
    h('div', { class: 'stat-row' },
      stat(s.streak, tx('day streak')),
      stat(s.learned, tx('words learned')),
      stat(s.counts.mastered, tx('mastered')),
      stat(s.due, tx('due now'))),
    nothingYet
      ? h('section', { class: 'card empty-state' },
        h('div', { class: 'empty-art', 'aria-hidden': 'true' }, '🌱'),
        h('h2', null, tx('Your first lesson starts your chart')),
        h('p', null, tx('Each day you practise shows up here as a bar, and every topic fills up as you learn its words. Lessons teach {0} words at a time.', ctx.settings.lessonSize)),
        h('div', { class: 'actions stack' },
          next ? h('a', { class: 'btn primary wide', href: `#/learn/${encodeURIComponent(next.id)}` }, tx('Start: {0} {1}', next.emoji, next.name), icon('arrow', 18)) : null,
          h('a', { class: 'btn wide', href: '#/known' }, icon('check', 18), tx('I already know some words'))))
      : [
        h('section', { class: 'card' },
          h('h2', { class: 'card-title' }, tx('Last 14 days')),
          ...tappableBars({
            label: tx('Exercises per day over the last 14 days: {0}', history.map((x) => `${dayName(x.d)} ${x.n}`).join(', ')),
            items: history.map((x, k) => ({
              pct: Math.round((x.n / maxN) * 100), n: x.n, today: k === 13,
              value: labelled.has(k) && x.n ? String(x.n) : null,
              say: `${k === 13 ? tx('Today') : dayName(x.d)}: ${txn(x.n, '{0} exercise', '{0} exercises')}`,
            })),
            days: history.map((x, k) => h('small', { class: k === 13 ? 'today' : null }, x.d.toLocaleDateString(dateLocale(), { weekday: 'narrow' }))),
            note: history[13].n
              ? (busiest > history[13].n
                ? txn(history[13].n, 'Today: {0} exercise · best day: {1}.', 'Today: {0} exercises · best day: {1}.', busiest)
                : txn(history[13].n, 'Today: {0} exercise.', 'Today: {0} exercises.'))
              : busiest ? tx('Nothing yet today · best day: {0}.', busiest) : tx('Nothing yet today.'),
          })),
        h('section', { class: 'card' },
          h('h2', { class: 'card-title' }, tx('Last 6 weeks')),
          h('div', { class: 'cal-head', 'aria-hidden': 'true' }, weekdays.map((x) => h('small', null, x))),
          h('div', { class: 'cal', role: 'img', 'aria-label': tx('The last six weeks: practised on {0} of {1} days, daily goal met on {2}.', activeDays, past.length, goalDays) },
            weeks.map((c) => h('i', {
              class: `l${c.level}${c.today ? ' today' : ''}${c.future ? ' future' : ''}`,
              title: c.future ? null : c.level === 3 ? tx('{0}: {1} · goal met', dayName(c.d), c.n) : `${dayName(c.d)}: ${c.n}`,
            }))),
          h('p', { class: 'hint chart-note' }, tx('Practised on {0} of {1} days · daily goal met on {2}.', activeDays, past.length, goalDays), ' ',
            h('span', { class: 'cal-key', 'aria-hidden': 'true' }, tx('less'), ' ', h('i', { class: 'l0' }), h('i', { class: 'l1' }), h('i', { class: 'l2' }), h('i', { class: 'l3' }), ' ', tx('goal met')))),
        aheadTotal ? h('section', { class: 'card' },
          h('h2', { class: 'card-title' }, tx('Reviews coming up')),
          ...tappableBars({
            week: true,
            label: tx('Words due for review over the next 7 days: {0}', ahead.map((x, k) => `${k === 0 ? tx('Today') : dayName(x.d)} ${x.n}`).join(', ')),
            items: ahead.map((x, k) => ({
              pct: Math.round((x.n / aheadMax) * 100), n: x.n, today: k === 0,
              value: x.n ? String(x.n) : null,
              say: `${k === 0 ? tx('Today') : dayName(x.d)}: ${txn(x.n, '{0} word due', '{0} words due')}`,
            })),
            days: ahead.map((x, k) => h('small', { class: k === 0 ? 'today' : null }, k === 0 ? tx('Today') : x.d.toLocaleDateString(dateLocale(), { weekday: 'short' }))),
            note: ahead[0].n
              ? tx('{0} due today (overdue ones included) · {1} in the next 7 days.', ahead[0].n, aheadTotal)
              : tx('Nothing due today · {0} in the next 7 days.', aheadTotal),
          })) : null,
        skillsCard(ctx),
        h('section', { class: 'card' },
          h('h2', { class: 'card-title' }, tx('Mastery')),
          h('div', { class: 'stack-bar', role: 'img', 'aria-label': Object.entries(s.counts).map(([k, v]) => `${tx(STATUS_LABEL[k])} ${v}`).join(', ') },
            ['mastered', 'known', 'familiar', 'learning', 'new'].map((k) => h('span', { class: k, style: { flex: s.counts[k] } }))),
          h('ul', { class: 'legend' }, ['mastered', 'known', 'familiar', 'learning', 'new'].map((k) =>
            h('li', null, h('i', { class: k }), `${tx(STATUS_LABEL[k])} · ${s.counts[k]}`))),
          h('h3', { class: 'kicker' }, tx('By topic')),
          h('ul', { class: 'cat-progress-list' }, lang.categories.map((c) => {
            const ws = lang.wordsIn(c.id);
            const learned = ws.filter((w) => cards[w.id]).length;
            const done = ws.length > 0 && learned >= ws.length;
            return h('li', null, h('a', {
              href: `#/topic/${encodeURIComponent(c.id)}`, class: done ? 'done' : null,
              'aria-label': done ? tx('{0}: all learned', c.name) : tx('{0}: {1} of {2} learned', c.name, learned, ws.length),
            },
              h('span', { class: 'cpl-icon', 'aria-hidden': 'true' }, c.emoji),
              h('span', { class: 'cpl-name' }, c.name),
              h('span', { class: 'cpl-count' }, done ? [icon('check', 14), tx('Done')] : `${learned}/${ws.length}`),
              meter(learned, ws.length, done ? 'done' : '')));
          }))),
      ],
    h('section', null,
      h('div', { class: 'word-list-head' },
        h('h2', { class: 'section-title' }, tx('Word list')),
        h('a', { href: '#/known', class: 'btn small' }, icon('check', 16), tx('Already learned'))),
      h('div', { class: 'filters' }, search, catSelect, statusSelect),
      list),
  );
}

function stat(value, label) {
  return h('div', { class: 'stat' }, h('b', null, String(value)), h('span', null, label));
}

/**
 * A column chart whose days say their value when tapped (the shared design
 * system's Chart: the whole column is the touch area, the value goes in the
 * line under the chart, and screen readers get every number in the label).
 * Returns [bars, day names, note] to spread into a card.
 */
function tappableBars({ label, items, days, note, week = false }) {
  const noteEl = h('p', { class: 'hint chart-note', 'aria-live': 'polite' }, note);
  const bars = h('div', { class: `bars${week ? ' week' : ''}`, role: 'group', 'aria-label': label, 'data-tap': '' },
    items.map((x) => h('div', {
      class: `bar${x.today ? ' today' : ''}${x.n ? '' : ' none'}`, style: { '--h': x.pct },
      tabindex: '0', role: 'button', 'aria-label': x.say, 'data-say': x.say,
    },
    x.value ? h('b', { class: 'bar-val', 'aria-hidden': 'true' }, x.value) : null,
    h('span', { class: 'bar-fill', style: { height: `${x.pct}%` } }))));
  const pick = (bar) => {
    if (!bar) return;
    const again = bar.classList.contains('picked');
    bars.querySelectorAll('.bar.picked').forEach((b) => b.classList.remove('picked'));
    if (again) { noteEl.textContent = note; return; }
    bar.classList.add('picked');
    noteEl.textContent = `${bar.dataset.say}.`;
  };
  bars.addEventListener('click', (e) => pick(e.target.closest('.bar')));
  bars.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    pick(e.target.closest('.bar'));
  });
  return [bars, h('div', { class: `bar-days${week ? ' week' : ''}`, 'aria-hidden': 'true' }, days), noteEl];
}
