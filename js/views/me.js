import { dateLocale } from '../moreLabels.js';
// Me: the learner's own corner - a summary of progress, and the way to
// Progress, Journey (or Goals, with game features off), Already learned,
// the language, Sync and Settings.
import { countOf } from '../labels.js';
import { h, icon } from '../ui.js';
import { computeStats } from '../stats.js';
import { levelCard } from './journey.js';
import { languageLabels } from './language.js';
import { shelfLabels } from '../shelfLabels.js';
import { devicePref, setDevicePref } from '../components.js';

/** Days after which a reminder to back up is shown, and how much there must be to lose first. */
export const BACKUP_AFTER_DAYS = 30;
export const BACKUP_MIN_WORDS = 30;
/**
 * Whether to remind the learner to save a copy of their data: only once there
 * is something to lose, and only if nothing has left this device for a while.
 * `snoozed` is when the learner last said “Not now”.
 * Returns null, or { never, days } - `days` since the last backup or sync code.
 */
export function backupNudge(last, learned, now = Date.now(), snoozed = 0) {
  if (learned < BACKUP_MIN_WORDS) return null;
  if (snoozed && now - snoozed < BACKUP_AFTER_DAYS * 86400000) return null; // “Not now”: asked again in a month
  if (last == null) return { never: true, days: null };
  const days = Math.floor((now - last) / 86400000);
  return days >= BACKUP_AFTER_DAYS ? { never: false, days } : null;
}

/** "today", "yesterday", "12 days ago", "3 months ago" - or "never". */
export function agoText(at, now = Date.now(), from = 'en') {
  if (at == null) return shelfLabels(from)('never');
  const days = Math.max(0, Math.floor((now - at) / 86400000));
  if (from !== 'en') {
    const relative = new Intl.RelativeTimeFormat(dateLocale(from) || from, { numeric: 'auto' });
    return days < 60 ? relative.format(-days, 'day') : relative.format(-Math.floor(days / 30), 'month');
  }
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  return `${Math.floor(days / 30)} months ago`;
}

export default function me(ctx) {
  const { lang } = ctx;
  const { from = 'en' } = lang;
  const t = shelfLabels(from);
  const name = languageLabels(from).names[lang.code] || lang.name;
  const s = computeStats(ctx);
  const gameOn = ctx.settings.gameOn;
  const fresh = gameOn ? ctx.game.unseenCount() : 0;
  const goal = ctx.game.personalGoal(lang.code);
  let goalLine = '';
  if (goal.goal && !goal.goal.doneAt) {
    const progress = countOf(Math.min(goal.learned, goal.goal.words), goal.goal.words);
    goalLine = t('Goal: {progress} words', { progress });
    if (goal.goal.by) {
      const date = new Date(`${goal.goal.by}T12:00`).toLocaleDateString(dateLocale(from), { month: 'short', day: 'numeric' });
      goalLine += ' ' + t('by {date}', { date });
    }
  }

  // Everything lives on this device: after a while, a reminder to keep a copy elsewhere.
  const learnedAll = Object.keys(ctx.store.getCards(lang.code)).length;
  const nudge = backupNudge(ctx.store.lastBackup(), learnedAll, Date.now(), Number(devicePref('backupSnooze', 0)) || 0);
  const backupBanner = nudge ? h('div', { class: 'banner backup-nudge', role: 'note' },
    h('b', null, '💾 ' + t('Keep a copy of your progress.') + ' '),
    nudge.never
      ? t('No full backup has been exported on this device.') + ' '
      : t('Your last full backup export was {when}.', { when: agoText(ctx.store.lastBackup(), Date.now(), from) }) + ' ',
    t('Keep a full backup somewhere private outside this device. A sync code leaves out personal texts and settings.'),
    h('div', { class: 'button-row' },
      h('a', { class: 'btn small', href: '#/settings/data' }, t('Export a backup')),
      h('a', { class: 'btn small', href: '#/sync' }, t('Make a sync code')),
      h('button', { type: 'button', class: 'link-btn', onclick: () => { setDevicePref('backupSnooze', Date.now()); backupBanner.remove(); } }, t('Not now')))) : null;

  const row = (href, ic, title, sub, extra = null) => h('li', null, h('a', { class: 'me-row', href },
    h('span', { class: 'me-icon', 'aria-hidden': 'true' }, ic),
    h('span', { class: 'me-text' }, h('b', null, title, extra), h('small', null, sub)),
    icon('arrow', 18)));

  return h('div', { class: 'view me', lang: from, dir: from === 'ar' ? 'rtl' : 'ltr' },
    h('h1', null, t('Me')),
    h('div', { class: 'stat-row' },
      stat(icon('flame'), s.streak, t('day streak')),
      stat(icon('book'), s.learned, t('of {n} learned', { n: s.total })),
      stat(icon('star'), s.counts.mastered, t('mastered')),
      stat(icon('repeat'), s.due, t('due now'))),
    gameOn ? levelCard(ctx, { compact: true }) : null,
    backupBanner,
    h('ul', { class: 'me-list' },
      row('#/progress', icon('chart', 22), t('Progress'), t('Activity, mastery by topic and the full word list')),
      gameOn
        ? row('#/journey', icon('trophy', 22), t('Journey'), goalLine ? goalLine + ' · ' + t('badges') : t('Level, goals and badges'),
          fresh ? h('span', { class: 'badge me-new' }, t('{n} new', { n: fresh })) : null)
        : row('#/journey', icon('target', 22), t('Goals'), goalLine || t('Daily goal, streak and your personal goal')),
      row('#/known', icon('check', 22), t('Already learned'), t('Tick words you already know so lessons skip them')),
      row('#/language', h('span', { class: 'me-flag' }, lang.flag), t('Language'), t('Learning {name} · switch to another', { name })),
      row('#/sync', icon('repeat', 22), t('Sync between devices'), t('Move your progress to another phone or computer')),
      row('#/help', h('span', { class: 'me-flag' }, '💡'), t('Tips'), t('What Verbuzo can do, and where each thing is'))),
  );
}

function stat(ic, value, label) {
  return h('div', { class: 'stat' }, ic, h('b', null, String(value)), h('span', null, label));
}
