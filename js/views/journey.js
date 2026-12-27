// Journey: level & XP, goals (daily, weekly challenges, personal), achievements.
import { h, icon, meter, set } from '../ui.js';
import { meta } from '../languages/index.js';
import { GOALS, welcomeLabels } from './welcome.js';
import { bottomSheet } from '../components.js';
import { tx, fill, courseName, dateLocale } from '../moreLabels.js';
import { percent } from '../labels.js';

const fmtDate = (d) => d.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' });

export function levelCard(ctx, { compact = false } = {}) {
  const lv = ctx.game.level();
  return h(compact ? 'a' : 'section', { class: `card level-card${compact ? ' compact' : ''}`, href: compact ? '#/journey' : null },
    h('div', { class: 'level-badge', 'aria-hidden': 'true' }, h('small', null, tx('LVL')), h('b', null, String(lv.level))),
    h('div', { class: 'level-body' },
      // Titles (Beginner, Explorer ...) are data in game.js: translated here, where they are shown.
      h('p', { class: 'level-title' }, h('b', null, tx('Level {0}', lv.level)), ` · ${tx(lv.title)}`),
      meter(lv.into, lv.need, 'xp-meter'),
      h('p', { class: 'muted small' }, tx('{0} XP to level {1} · {2} XP total', lv.need - lv.into, lv.level + 1, lv.total.toLocaleString(dateLocale())))),
    compact ? icon('arrow') : null);
}

export function challengeList(ctx, { compact = false } = {}) {
  const list = ctx.game.challengeProgress();
  return h('ul', { class: `challenge-list${compact ? ' compact' : ''}` }, list.map((c) => {
    const title = tx(c.title);
    return h('li', { class: c.done ? 'done' : '', 'aria-label': c.done ? tx('{0}: complete', title) : tx('{0}: {1} of {2}', title, c.value, c.target) },
      h('span', { class: 'challenge-icon' }, icon(c.done ? 'check' : c.line || 'star', 22)),
      h('span', { class: 'challenge-body' },
        h('span', { class: 'challenge-title' }, title),
        meter(c.value, c.target, c.done ? 'done' : '')),
      h('span', { class: 'challenge-reward', dir: 'ltr' }, c.done ? tx('Done') : `${c.value}/${c.target}`));
  }));
}

/** Banner offering to save a broken streak by doing double today. */
export function repairBanner(ctx) {
  const offer = ctx.game.repairOffer(ctx.lang.code);
  if (!offer) return null;
  return h('div', { class: 'banner repair', role: 'note' },
    h('b', null, tx('🔧 Save your {0}-day streak!', offer.lost)), ' ',
    tx('You missed yesterday - do {0} exercises today (double your goal) to repair it.', offer.target), ' ',
    h('span', { class: 'repair-progress', dir: 'ltr' }, `${offer.done}/${offer.target}`),
    meter(offer.done, offer.target));
}

function personalGoalCard(ctx) {
  const { lang } = ctx;
  const wrap = h('section', { class: 'card' });
  const total = lang.words.length;
  const heading = () => h('h2', { class: 'card-title' }, icon('target', 18), ' ', tx('Personal goal · {0}', `${lang.flag} ${courseName(lang)}`));

  function render(editing = false) {
    const p = ctx.game.personalGoal(lang.code);
    if (!p.goal || editing) {
      // Only sizes still ahead of the learner (a goal pays once, when it is reached),
      // and never the size of a goal that is already done.
      const choices = [25, 50, 100, 200].filter((n) => n < total && n > p.learned).concat([total]);
      const current = p.goal && !p.goal.doneAt && choices.includes(p.goal.words) ? p.goal.words : null;
      let words = current ?? choices.find((n) => n >= Math.min(50, total)) ?? total;
      const pills = choices.map((n) => h('button', {
        type: 'button', class: `pill${n === words ? ' selected' : ''}`,
        onclick: (e) => { words = n; pills.forEach((b) => b.classList.toggle('selected', b === e.currentTarget)); },
      }, n === total ? tx('All {0}', n) : String(n)));
      const by = h('input', { type: 'date', class: 'select', value: p.goal?.by || '', min: ctx.store.dayKey(), 'aria-label': tx('Target date (optional)') });
      set(wrap,
        heading(),
        h('p', { class: 'hint' }, tx('How many {0} words do you want to know? You’ve learned {1} so far.', courseName(lang), p.learned)),
        h('div', { class: 'pill-row' }, pills),
        h('label', { class: 'field' }, h('span', null, tx('By (optional)')), by),
        h('div', { class: 'button-row' },
          h('button', { type: 'button', class: 'btn primary', onclick: () => { ctx.game.setPersonalGoal(lang.code, { words, by: by.value || null }); render(); } }, tx('Set goal')),
          p.goal ? h('button', { type: 'button', class: 'btn ghost', onclick: () => render() }, tx('Cancel')) : null));
      return;
    }
    const g = p.goal;
    const byDate = g.by ? fmtDate(new Date(`${g.by}T12:00`)) : '';
    let projection;
    if (g.doneAt) projection = tx('🏁 Achieved on {0}. Ready for a bigger one?', fmtDate(new Date(g.doneAt)));
    else if (p.perDayNeeded) projection = tx(p.perDayNeeded === 1 ? 'Learn about {0} word a day to make it by {1}.' : 'Learn about {0} words a day to make it by {1}.', p.perDayNeeded, byDate);
    else if (p.eta) projection = tx('At your recent pace (~{0} words a day) you’ll get there around {1}.', p.rate.toFixed(1), fmtDate(p.eta));
    else projection = tx('Finish a lesson to start building momentum.');
    const count = h('b', { dir: 'ltr' }, `${Math.min(p.learned, g.words)} / ${g.words}`);
    set(wrap,
      heading(),
      h('p', null, fill(g.by ? tx('{0} words learned · by {1}') : tx('{0} words learned'), count, byDate)),
      meter(Math.min(p.learned, g.words), g.words, g.doneAt ? 'done' : ''),
      h('p', { class: 'hint' }, projection),
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn small', onclick: () => render(true) }, g.doneAt ? tx('Set a new goal') : tx('Edit')),
        h('button', { type: 'button', class: 'btn small ghost', onclick: () => { ctx.game.setPersonalGoal(lang.code, null); render(); } }, tx('Remove'))));
  }
  render();
  return wrap;
}

function dailyGoalCard(ctx) {
  const goal = ctx.settings.dailyGoal;
  const done = ctx.store.dayTotal(ctx.store.getDay(ctx.lang.code));
  const left = goal - done;
  const goalName = welcomeLabels(ctx.lang.from).goalName;
  return h('section', { class: 'card daily-card' },
    h('div', { class: `goal-ring${done >= goal ? ' done' : ''}`, style: { '--pct': Math.min(100, Math.round((done / goal) * 100)) } },
      h('span', null, done >= goal ? icon('check', 22) : h('b', null, String(done)), h('small', null, done >= goal ? tx('goal met') : tx('of {0}', goal)))),
    h('div', { class: 'daily-body' },
      h('h2', { class: 'card-title' }, tx('Today')),
      h('p', { class: 'hint' }, done >= goal ? tx('Daily goal met - every extra exercise is a bonus.')
        : tx(left === 1 ? '{0} more exercise to reach your daily goal.' : '{0} more exercises to reach your daily goal.', left))),
    h('select', {
      class: 'select', 'aria-label': tx('Daily goal'),
      onchange: (e) => { ctx.store.updateSettings({ dailyGoal: Number(e.target.value) }); ctx.rerender(); },
    }, GOALS.map((g) => h('option', { value: String(g.value), selected: g.value === goal }, tx('{0} · {1}/day', goalName(g), g.value)))));
}

/** The badge's details in a sheet: what it is for, and how far along it is. */
function badgeSheet(ctx, a, fresh, from) {
  bottomSheet(ctx, {
    label: tx(a.title),
    opener: from,
    className: 'medal-sheet',
    build: (close) => [
      h('p', { class: 'kicker' }, tx(a.group)),
      h('div', { class: `medal-sheet-icon${a.unlocked ? ' unlocked' : ''}`, 'aria-hidden': 'true' }, a.icon),
      h('h2', null, tx(a.title)),
      h('p', null, tx(a.desc)),
      a.unlocked
        ? h('p', { class: 'hint' }, tx(fresh.has(a.id) ? '✨ New - unlocked {0}.' : 'Unlocked {0}.', fmtDate(new Date(a.at))))
        : [meter(a.value, a.target), h('p', { class: 'hint' }, tx('{0} of {1} - {2} to go.', a.value, a.target, a.target - a.value))],
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn wide sheet-focus', onclick: close }, tx('Close'))),
    ],
  });
}

function achievementGrid(ctx, fresh) {
  const all = ctx.game.achievementProgress();
  const groups = [...new Set(all.map((a) => a.group))];
  const unlocked = all.filter((a) => a.unlocked).length;
  // The three closest to unlocking (with some progress) come first.
  const close = all.filter((a) => !a.unlocked && a.value > 0)
    .sort((x, y) => y.value / y.target - x.value / x.target || x.target - y.target).slice(0, 3);
  const medal = (a) => {
    const pct = a.unlocked ? 100 : Math.round((a.value / a.target) * 100);
    return h('li', null, h('button', {
      type: 'button', class: `medal${a.unlocked ? ' unlocked' : ' locked'}${fresh.has(a.id) ? ' fresh' : ''}`, 'aria-haspopup': 'dialog',
      'aria-label': a.unlocked
        ? tx('{0} - {1}. Unlocked {2}.', tx(a.title), tx(a.desc), fmtDate(new Date(a.at)))
        : tx('Locked: {0} - {1}. {2} of {3}.', tx(a.title), tx(a.desc), a.value, a.target),
      onclick: (e) => badgeSheet(ctx, a, fresh, e.currentTarget),
    },
      h('span', { class: 'medal-ring', style: { '--pct': pct }, 'aria-hidden': 'true' }, h('span', null, a.icon)),
      h('span', { class: 'medal-title', 'aria-hidden': 'true' }, tx(a.title)),
      h('span', { class: 'medal-sub', 'aria-hidden': 'true' }, a.unlocked ? (fresh.has(a.id) ? tx('New!') : fmtDate(new Date(a.at))) : `${a.value}/${a.target}`)));
  };
  return h('section', null,
    h('div', { class: 'title-row' },
      h('h2', { class: 'section-title' }, tx('Badges')),
      h('span', { class: 'muted small' }, tx('{0} of {1} unlocked', unlocked, all.length))),
    close.length
      ? h('section', { class: 'card next-up-card' },
        h('h3', { class: 'card-title' }, tx('Almost there')),
        h('ul', { class: 'next-up' }, close.map((a) => h('li', null,
          h('span', { class: 'nu-icon', 'aria-hidden': 'true' }, a.icon),
          h('span', { class: 'nu-body' }, h('b', null, tx(a.title)), h('small', null, tx(a.desc)), meter(a.value, a.target)),
          h('span', { class: 'nu-count', dir: 'ltr' }, `${a.value}/${a.target}`)))))
      : null,
    groups.map((g) => h('div', { class: 'badge-group' },
      h('h3', { class: 'kicker' }, tx(g)),
      h('ul', { class: 'badge-grid' }, all.filter((a) => a.group === g).map(medal)))),
  );
}

function stats(ctx) {
  const m = ctx.game.metrics();
  const acc = m.answers ? Math.round((m.correct / m.answers) * 100) : 0;
  const row = (label, value) => h('div', { class: 'stat' }, h('b', null, String(value)), h('span', null, label));
  return h('section', null,
    h('h2', { class: 'section-title' }, tx('Lifetime')),
    h('div', { class: 'stat-row' },
      row(tx('best streak'), m.streak), row(tx('best combo'), m.bestCombo), row(tx('accuracy'), percent(acc)),
      row(tx('words learned'), m.words), row(tx('goals met'), m.goalsMet), row(tx('challenges'), m.challenges)));
}

export default function journey(ctx) {
  const on = ctx.settings.gameOn;
  const fresh = new Set(ctx.game.state().unseen);
  ctx.game.markSeen();
  document.querySelector('.trophy .dot')?.setAttribute('hidden', '');

  const daysLeft = 7 - ((new Date().getDay() + 6) % 7);
  const xpBy = ctx.game.xpByLang();

  return h('div', { class: 'view journey' },
    // With game features off this page is only about goals, and says so.
    h('h1', null, on ? tx('Journey') : tx('Goals')),
    repairBanner(ctx),
    on ? levelCard(ctx) : h('div', { class: 'banner' }, tx('Game features (XP, levels, challenges and badges) are turned off.'), ' ',
      h('a', { href: '#/settings/game' }, tx('Turn them on in Settings.'))),
    on && Object.keys(xpBy).length > 1
      ? h('div', { class: 'chip-row' }, Object.entries(xpBy).map(([code, xp]) =>
        h('span', { class: 'chip static', dir: 'ltr' }, meta[code]?.flag, ' ', h('b', null, xp.toLocaleString(dateLocale())), ' XP')))
      : null,
    h('h2', { class: 'section-title' }, tx('Goals')),
    dailyGoalCard(ctx),
    on ? h('section', { class: 'card' },
      h('div', { class: 'title-row' },
        h('h2', { class: 'card-title' }, tx('⚔️ This week’s challenges')),
        h('span', { class: 'muted small' }, tx(daysLeft === 1 ? '{0} day left' : '{0} days left', daysLeft))),
      h('p', { class: 'hint' }, tx('Each one is worth +{0} XP. New challenges every Monday.', ctx.game.XP.challenge)),
      challengeList(ctx)) : null,
    personalGoalCard(ctx),
    on ? achievementGrid(ctx, fresh) : null,
    on ? stats(ctx) : null,
  );
}
