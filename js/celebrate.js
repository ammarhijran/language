import { tx } from './moreLabels.js';
// Shows game rewards: small "+XP" toasts, and celebration overlays for level-ups,
// achievements, challenges and goals. Overlays wait while a session is running, or a
// round like ear training (countedRound() in js/components.js), so they never interrupt
// an exercise; they appear on the summary screen.
import { h, icon, dialogKey, focusAgain } from './ui.js';
import { speakerAttrs, xpGain } from './labels.js';
import { feedbackTap } from './native.js';
import * as game from './game.js';
import { sfx } from './sfx.js';

const BIG = new Set(['level', 'achievement', 'challenge', 'goal', 'repair', 'personal-goal', 'flawless']);

const RANK = { level: 0, 'personal-goal': 1, challenge: 2, achievement: 3, repair: 4, goal: 5, flawless: 6 };
/** The most important reward first; of two levels reached at once, the higher one. */
export const biggestFirst = (a, b) => RANK[a.kind] - RANK[b.kind] || (b.level || 0) - (a.level || 0);

export function initCelebrations(ctx) {
  const queue = [];
  let showing = false;

  game.onReward((r) => {
    const on = ctx.settings.gameOn;
    if (r.kind === 'xp') {
      if (!on) return;
      const chip = document.querySelector('.session-xp');
      if (chip && ctx.inSession) bumpChip(chip, r.amount);
      else if (r.reason === 'speak') ctx.toast(xpGain(r.amount));
      return;
    }
    if (r.kind === 'quest') {
      if (!on) return;
      ctx.toast(tx('Quest done: {0} · +{1} XP', tx(r.quest.text), r.xp));
      if (!ctx.inSession) sfx('quest');
      return;
    }
    if (r.kind === 'chest-ready') {
      if (on) ctx.toast(tx('🎁 All three quests done: your chest is ready on Home'));
      return;
    }
    if (!BIG.has(r.kind)) return;
    // With game features off, still mark the core habit moments with a toast.
    if (!on) {
      if (r.kind === 'goal') ctx.toast(tx('🎉 Daily goal reached - great work!'));
      if (r.kind === 'repair') ctx.toast(tx('🔧 Streak saved - {0} days!', r.streak));
      return;
    }
    queue.push(r);
    schedule();
  });

  // Rewards fire in bursts (an answer can unlock several things at once):
  // wait a moment so they all land on the same card.
  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(flush, 60); };

  // Everything that arrived together is shown on one card: the most important
  // reward on top, the rest listed underneath.
  function flush() {
    if (showing || ctx.inSession || ctx.inRound || !queue.length) return;
    showing = true;
    const batch = queue.splice(0).sort(biggestFirst);
    show(batch, () => { showing = false; flush(); });
  }
  ctx.flushRewards = schedule;
}

function bumpChip(chip, amount) {
  const total = Number(chip.dataset.xp || 0) + amount;
  chip.dataset.xp = total;
  chip.querySelector('b').textContent = `+${total}`;
  chip.classList.remove('pop');
  void chip.offsetWidth; // restart the animation
  chip.classList.add('pop');
}

function content(r) {
  switch (r.kind) {
    case 'level': return { emoji: '⭐', title: tx('Level {0}!', r.level), text: game.newTitleAt(r.level) ? tx('New title unlocked: {0}.', tx(r.title)) : tx('Every answer counts - keep going!') };
    case 'achievement': return { emoji: r.achievement.icon, title: tx(r.achievement.title), text: tx(r.achievement.desc), kicker: tx('Badge earned'), link: true };
    case 'challenge': return { emoji: r.challenge.icon, title: tx('Weekly challenge complete!'), text: tx(r.challenge.title), xp: r.xp };
    case 'goal': return { emoji: '🎯', title: tx('Daily goal reached!'), text: tx('That’s how habits are built - see you tomorrow.'), xp: r.xp };
    case 'repair': return { emoji: '🔧', title: tx('Streak saved!'), text: tx('Your streak is back: {0} days.', r.streak) };
    case 'personal-goal': return { emoji: '🏁', title: tx('Goal achieved!'), text: tx('You learned {0} words - time to set a new goal.', r.words), xp: r.xp, link: true };
    case 'flawless': return { emoji: '✨', title: tx('Flawless!'), text: tx('{0} answers, every one right first time.', r.answered), xp: 25 };
    default: return { emoji: '🎉', title: tx('Nice!'), text: '' };
  }
}

/** One line of "Also earned". One answer can complete two challenges: each says which one it was. */
export function alsoEarned(r) {
  const { emoji, title, kicker, text } = content(r);
  return { emoji, title, line: kicker || (r.kind === 'challenge' ? text : '') };
}

function show(batch, done) {
  sfx(batch.some((x) => x.kind === 'level' || x.kind === 'achievement' || x.kind === 'challenge') ? 'level' : 'complete');
  const [r, ...more] = batch;
  const c = content(r);
  const extraXp = more.reduce((sum, x) => sum + (content(x).xp || 0), 0);
  const prevFocus = document.activeElement;
  let closed = false;
  const close = (path) => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    overlay.classList.add('leaving');
    // A lower daily goal, chosen in the phone's list in Settings, can be met at once: then it is that list that had the focus.
    setTimeout(() => { overlay.remove(); if (prevFocus?.isConnected) focusAgain(prevFocus); done(); }, 180);
    if (path) location.hash = path;
  };
  // Tab and Shift+Tab cycle through the dialog's buttons (wrapping around).
  const moveFocus = (step) => {
    const buttons = [...overlay.querySelectorAll('button')];
    const at = buttons.indexOf(document.activeElement);
    const next = at < 0 ? (step > 0 ? 0 : buttons.length - 1) : (at + step + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };
  // The dialog is modal: keys never reach the page's shortcuts underneath.
  // Enter or Space on a focused button activates that button as usual; Enter
  // anywhere else means “Continue”.
  const onKey = (e) => {
    if (!dialogKey(e, overlay)) return;
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') { e.preventDefault(); moveFocus(e.shiftKey ? -1 : 1); return; }
    const onButton = document.activeElement?.closest?.('button') && overlay.contains(document.activeElement);
    if (e.key === 'Enter' && !onButton) { e.preventDefault(); close(); }
  };
  const confetti = h('div', { class: 'confetti', 'aria-hidden': 'true' },
    Array.from({ length: 28 }, (_, i) => h('i', { style: { '--x': `${(i * 37) % 100}%`, '--d': `${(i % 7) * 0.08}s`, '--h': `${(i * 47) % 360}` } })));
  const ok = h('button', { type: 'button', class: 'btn primary wide', onclick: () => close() }, tx('Continue'));
  const overlay = h('div', { class: 'celebrate', ...speakerAttrs(), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'celebrate-title' },
    confetti,
    h('div', { class: 'celebrate-card' },
      c.kicker ? h('p', { class: 'kicker' }, c.kicker) : null,
      h('div', { class: 'celebrate-emoji', 'aria-hidden': 'true' }, c.emoji),
      h('h2', { id: 'celebrate-title' }, c.title),
      c.text ? h('p', { class: 'muted' }, c.text) : null,
      c.xp || extraXp ? h('p', { class: 'celebrate-xp' }, icon('flame', 16), xpGain((c.xp || 0) + extraXp)) : null,
      more.length
        ? h('ul', { class: 'celebrate-more', 'aria-label': tx('Also earned') }, more.map((x) => {
          const m = alsoEarned(x);
          return h('li', null, h('span', { 'aria-hidden': 'true' }, m.emoji), h('span', null, h('b', null, m.title), m.line ? h('small', null, m.line) : null));
        }))
        : null,
      h('div', { class: 'actions stack' },
        ok,
        c.link || more.some((x) => content(x).link) ? h('button', { type: 'button', class: 'btn ghost wide', onclick: () => close('#/journey') }, tx('See all badges')) : null)));
  document.body.append(overlay);
  document.addEventListener('keydown', onKey, true);
  feedbackTap(30);
  requestAnimationFrame(() => ok.focus({ preventScroll: true }));
}
