import { tx } from './moreLabels.js';
// Runs a queue of exercises with a progress bar, full screen ("focus mode"):
// while it runs, body.in-session hides the app's top bar and tab bar and the
// session head (✕, progress, XP) stays at the top (css/session.css). The bars
// come back on the summary, and whenever the screen goes away (✕, back, a link).
import { countOf, percent } from './labels.js';
import { h, icon, set, motionOff, dialogKey } from './ui.js';
import { sfx } from './sfx.js';
import { EXERCISES } from './exercises.js';
import { AGAIN } from './srs.js';
import { skillOf } from './skills.js';

export const FOCUS_CLASS = 'in-session';

// The running session's answer to the system back button (Android), or null.
let backHandler = null;

/**
 * The system back button was pressed (js/app.js). A running session that
 * would lose answers asks the same "Leave this lesson?" question as its ✕
 * and returns true; `leave()` then runs if the learner leaves. Otherwise
 * (no session, nothing answered yet, a session that saves every answer)
 * it returns false and the back button does what it always does.
 */
export function sessionBack(leave) {
  return backHandler ? backHandler(leave) : false;
}

const bodyClass = (on) => {
  const list = typeof document !== 'undefined' ? document.body?.classList : null;
  if (list) list[on ? 'add' : 'remove'](FOCUS_CLASS);
};

/**
 * @param ctx
 * @param {object} opts
 * @param {Array<{word, type, meta?}>} opts.items
 * @param {(item, result) => object|null} opts.onResult  what an answer means for its word, once for each:
 *   as soon as the verdict is shown and nothing can change it, otherwise on "Continue" or when the round
 *   is left. May return an item to re-queue, or { drop: true } to remove the word's remaining items
 * @param {() => Node} opts.onFinish  rendered when the queue is empty
 * @param {string|((state: {done: number, left: number}) => string|null)} [opts.confirmExit]
 *   only for sessions that would lose answers when left early: the question the ✕
 *   asks once something has been answered and before the end. Without it the ✕
 *   simply leaves (reviews and practice save every answer that was shown).
 */
export function runSession(ctx, { items, onResult, onFinish, exitHref = '#/', label = tx('Session'), confirmExit = null }) {
  const game = ctx.game;
  const gameOn = ctx.settings.gameOn;
  const xpStart = game.totalXp();
  let combo = 0;
  let bestCombo = 0;
  let answered = 0;
  const firstTry = new Map(); // word id → right first time?
  const comboEl = h('span', { class: 'session-combo', hidden: true, 'aria-live': 'polite' });
  // Shown from the first XP earned (css: [data-xp="0"] is hidden); celebrate.js bumps it.
  const xpChip = h('span', { class: 'session-xp', hidden: !gameOn, dataset: { xp: '0' }, dir: 'ltr', title: tx('XP earned this session') }, h('b', null, '+0'), h('span', { class: 'xp-unit' }, ' XP'));
  const fill = h('div', { class: 'meter-fill' });
  const counter = h('span', { class: 'session-count' });
  const stage = h('div', { class: 'stage' });
  let queue = [...items];
  let card = null; // the one on the screen (see next())
  let done = 0;
  let localCleanups = [];
  let running = true;
  let closeConfirm = null;

  const exit = h('a', { href: exitHref, class: 'icon-btn session-exit', 'aria-label': tx('Leave session'), onclick: onExit }, icon('x', 22));
  const root = h('section', { class: 'session', 'aria-label': label },
    h('div', { class: 'session-head' },
      exit,
      h('div', { class: 'meter session-meter' }, fill),
      comboEl,
      xpChip,
      counter),
    stage);

  // Focus mode. Set now (the screen is being built) and once more when it is
  // on, in case the shell reset the body's classes while putting it in.
  bodyClass(true);
  const raf = typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(() => { if (running && root.isConnected) bodyClass(true); })
    : null;
  const endFocus = () => {
    if (backHandler === onBack) backHandler = null;
    running = false;
    if (raf != null) cancelAnimationFrame(raf);
    closeConfirm?.();
    bodyClass(false);
  };

  // Exercise-level cleanups run when moving on, plus when the view unmounts.
  const exCtx = Object.create(ctx, {
    onCleanup: { value: (fn) => localCleanups.push(fn) },
  });
  ctx.inSession = true;
  ctx.onCleanup(() => {
    localCleanups.forEach((f) => f());
    localCleanups = [];
    endFocus();
    ctx.inSession = false;
    // Left with an answer that waited for "Continue": it counts as it was shown. Until 1.1.1 its points
    // were there and its review was not, and the word came again.
    if (card?.waiting) handOn(card, card.waiting, true);
    ctx.flushRewards?.();
  });

  /** The question to ask before leaving, or null when leaving loses nothing. */
  function leaveQuestion() {
    if (!confirmExit || !running || !done) return null;
    // `left` counts the card on screen, which isn't in the queue any more.
    return typeof confirmExit === 'function' ? confirmExit({ done, left: queue.length + 1 }) : confirmExit;
  }

  /** Leaving with the ✕: ask first only if this session would lose answers. */
  function onExit(e) {
    const ask = leaveQuestion();
    if (!ask) return; // the link just leaves
    e.preventDefault();
    askToLeave(ask);
  }

  /** The system back button: the same question as the ✕; "Leave" then goes back (`leave`). */
  function onBack(leave) {
    const ask = leaveQuestion();
    if (!ask) return false;
    askToLeave(ask, leave);
    return true;
  }
  backHandler = onBack;

  function askToLeave(question, leaveBy = null) {
    if (closeConfirm) return;
    const stay = h('button', { type: 'button', class: 'btn wide', onclick: () => close() }, tx('Keep going'));
    const leave = h('a', {
      class: 'btn primary wide', href: exitHref,
      onclick: (e) => {
        close(false);
        if (leaveBy) { e.preventDefault(); leaveBy(); }
      },
    }, tx('Leave'));
    const box = h('div', { class: 'session-confirm', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'session-confirm-q' },
      h('div', { class: 'session-confirm-card' },
        h('p', { id: 'session-confirm-q', class: 'session-confirm-q' }, question),
        h('div', { class: 'actions split' }, stay, leave)));
    // Modal: the exercise's shortcuts (1-4, Enter…) don't reach the card underneath.
    const onKey = (e) => {
      if (!dialogKey(e, box)) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === stay ? leave : stay).focus(); return; }
      e.stopPropagation();
    };
    const prev = document.activeElement;
    function close(refocus = true) {
      if (!closeConfirm) return;
      closeConfirm = null;
      document.removeEventListener('keydown', onKey, true);
      box.remove();
      if (refocus) prev?.focus?.({ preventScroll: true });
    }
    closeConfirm = close;
    root.append(box);
    document.addEventListener('keydown', onKey, true);
    stay.focus({ preventScroll: true });
  }

  /** The points of an answer (XP, the combo, its skill), once. */
  function score(c, result, quiet = false) {
    if (c.scored) return;
    c.scored = true;
    scoreAnswer(c.item, result, quiet);
  }

  /** The points of an answer and what it means for its word (the next date, the day's count), each once. */
  function handOn(c, result, quiet = false) {
    score(c, result, quiet);
    if (!c.handed) {
      c.handed = true;
      c.again = onResult(c.item, result);
    }
    return c.again;
  }

  /** `quiet`: without a sound or a banner, which would belong to a screen that is gone. */
  function scoreAnswer(item, result, quiet) {
    if (result.intro || result.skipped || result.known || result.rating == null) return;
    answered++;
    const right = result.rating !== AGAIN;
    combo = right ? combo + 1 : 0;
    bestCombo = Math.max(bestCombo, combo);
    if (!firstTry.has(item.word.id)) firstTry.set(item.word.id, right);
    comboEl.hidden = !gameOn || combo < 3;
    comboEl.textContent = `🔥 ${combo}`;
    if (combo >= 3) { comboEl.classList.remove('pop'); void comboEl.offsetWidth; comboEl.classList.add('pop'); }
    // The sound of the answer; a combo milestone gets a banner and a run up the scale instead.
    if (!quiet) { if (gameOn && isMilestone(combo)) { comboBurst(stage, combo); sfx('combo', combo); } else sfx(right ? 'right' : 'wrong'); }
    game.answer({ lang: ctx.lang.code, rating: result.rating, combo });
    // Filed under the skill the exercise trains (Progress → Your skills). A wrong tap taken back says nothing.
    const skill = skillOf(item.type, item.meta);
    if (skill && !result.slip) ctx.store?.logSkill?.(ctx.lang.code, skill, right);
    // Counted for achievements: words put back into their sentence, and questions about how words sound.
    if (right && item.type === 'cloze') game.count?.({ lang: ctx.lang.code, key: 'inContext' });
    if (right && ['stress', 'beats', 'letters'].includes(item.type)) game.count?.({ lang: ctx.lang.code, key: 'soundQuiz' });
  }

  function summary() {
    const firstTryCorrect = [...firstTry.values()].filter(Boolean).length;
    const xp = game.totalXp() - xpStart;
    if (!gameOn || !answered) return null;
    return roundResult({ xp, right: firstTryCorrect, total: firstTry.size, bestCombo });
  }

  function next() {
    localCleanups.forEach((f) => f());
    localCleanups = [];
    ctx.speech.cancelSpeech();

    const total = done + queue.length;
    fill.style.width = `${total ? (done / total) * 100 : 100}%`;

    if (!queue.length) {
      counter.textContent = '';
      comboEl.hidden = true;
      ctx.inSession = false;
      // The summary is an ordinary screen again: the app's bars come back.
      endFocus();
      const firstTryCorrect = [...firstTry.values()].filter(Boolean).length;
      game.sessionEnd({ lang: ctx.lang.code, answered: firstTry.size, firstTryCorrect });
      const end = onFinish();
      const rewards = summary();
      if (rewards) end.prepend(rewards);
      if (answered) sfx('complete');
      set(stage, end);
      ctx.flushRewards?.();
      return;
    }
    counter.textContent = countOf(done + 1, total);
    const item = queue.shift();
    // `waiting`: an answer that can still change. `again`: what onResult said about the answer.
    const c = card = { item, waiting: null, scored: false, handed: false, again: null };
    const render = EXERCISES[item.type] || EXERCISES.flashcard;
    const itemCtx = Object.create(exCtx, {
      // An exercise reports its verdict as soon as it is shown: XP and the combo land with the answer
      // sheet, and the answer is saved, whatever happens to the round or the app after it. `open`: the
      // learner can still take it back (a slip), so what it means for the word waits.
      onAnswer: { value: (result, { open = false } = {}) => {
        if (!running || c.scored) return;
        if (open) { c.waiting = result; score(c, result); } else handOn(c, result);
      } },
      // Said well enough, and the learner may say it again: the points wait too.
      onTry: { value: (result) => { if (running) c.waiting = result; } },
    });
    const el = render(itemCtx, item.word, (result) => {
      const again = handOn(c, result);
      if (again?.drop) queue = queue.filter((q) => q.word.id !== item.word.id);
      else if (again) queue.push(again);
      done++;
      next();
    }, item.meta);
    set(stage, el);
    window.scrollTo(0, 0);
  }

  next();
  return root;
}

// ---------- Game moments ----------

/** Combos that get a banner: 3, 5, 10, then every 5. */
export const isMilestone = (n) => n === 3 || n === 5 || (n >= 10 && n % 5 === 0);

/** "🔥 5 in a row!" bursting over the exercise for a moment. */
function comboBurst(stage, n) {
  const text = n >= 10 ? tx('🔥 {0} in a row! On fire!', n) : tx('🔥 {0} in a row!', n);
  const el = h('div', { class: 'combo-burst', role: 'status' }, text);
  stage.parentElement?.append(el);
  setTimeout(() => el.remove(), 1400);
}

/** Stars for a round: three from 90 % right first time, two from 70 %, one for finishing. */
export const starsFor = (right, total) => (!total ? 0 : right / total >= 0.9 ? 3 : right / total >= 0.7 ? 2 : 1);

/**
 * The results card on top of a round's summary: stars, a word of praise, and
 * the XP (counting up), how many were right first time and the best combo.
 */
export function roundResult({ xp, right, total, bestCombo }) {
  const stars = starsFor(right, total);
  const perfect = total > 0 && right === total;
  const title = perfect ? tx('Perfect round!') : stars === 3 ? tx('Brilliant!') : stars === 2 ? tx('Great work!') : tx('Round done!');
  const xpNum = h('b', { class: 'count-up', dir: 'ltr' }, '+0');
  const card = h('div', { class: `round-result${perfect ? ' perfect' : ''}`, 'aria-label': tx('{0} {1} of 3 stars', title, stars) },
    h('div', { class: 'round-stars', 'aria-hidden': 'true' },
      [1, 2, 3].map((i) => h('span', { class: `round-star${i <= stars ? ' on' : ''}`, style: { '--i': i } }, '★'))),
    h('p', { class: 'round-title' }, title),
    h('div', { class: 'round-tiles' },
      h('div', { class: 'round-tile xp' }, xpNum, h('span', null, 'XP')),
      h('div', { class: 'round-tile acc' }, h('b', null, percent(total ? Math.round((right / total) * 100) : 0)), h('span', null, tx('{0}/{1} right first time', right, total))),
      bestCombo >= 3 ? h('div', { class: 'round-tile combo' }, h('b', null, `🔥 ${bestCombo}`), h('span', null, tx('best combo'))) : null));
  countUp(xpNum, xp);
  return card;
}

/** Count a number up to `to` over most of a second (straight to it when motion is off). */
function countUp(el, to) {
  if (motionOff() || typeof requestAnimationFrame !== 'function' || to <= 0) { el.textContent = `+${to}`; return; }
  const start = performance.now() + 250;
  const step = (t) => {
    const k = Math.min(1, Math.max(0, (t - start) / 700));
    el.textContent = `+${Math.round(to * (1 - (1 - k) ** 3))}`;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
