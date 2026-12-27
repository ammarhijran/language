import { tx, courseName } from '../moreLabels.js';
// Learn → "Already know some words?" → a quick placement check.
import { h, icon, shuffle } from '../ui.js';
import { runSession } from '../session.js';
import { backLink } from '../components.js';
import { markKnown } from '../srs.js';
import { placementPlan, passedTopics, PER_TOPIC } from '../placement.js';

export default function placement(ctx, started) {
  const { lang, store } = ctx;
  const cards = store.getCards(lang.code);
  const plan = placementPlan(lang, cards, (list, n) => shuffle(list).slice(0, n));

  if (!plan.length) {
    return h('div', { class: 'view' },
      backLink(ctx, '#/learn', tx('Learn')),
      h('div', { class: 'summary' },
        h('h1', null, tx('Nothing left to check')),
        h('p', { class: 'muted' }, tx('You have already started every word topic.')),
        h('a', { class: 'btn primary', href: '#/learn' }, tx('Back to Learn'))));
  }

  if (started !== 'go') {
    return h('div', { class: 'view' },
      backLink(ctx, '#/known', tx('Already learned')),
      h('h1', null, tx('Quick placement check')),
      h('p', { class: 'muted' }, tx('Already know some {0}? Answer {1} quick questions from the first {2} topics.', courseName(lang), plan.length * PER_TOPIC, plan.length)),
      h('section', { class: 'card' },
        h('ul', null,
          h('li', null, tx('{0} words from each topic. Get all {1} right and you can mark that topic as already learned.', PER_TOPIC, PER_TOPIC)),
          h('li', null, tx('Lessons then skip those words; each comes back once, in about a month, for a quick check.')),
          h('li', null, tx('Not sure about a word? Just guess - a wrong answer only means the topic stays in your lessons.')))),
      h('div', { class: 'actions stack' },
        h('a', { class: 'btn primary wide', href: '#/placement/go' }, tx('Start the check'), icon('arrow', 18)),
        h('a', { class: 'btn ghost wide', href: '#/learn' }, tx('No thanks, I’m starting from zero'))));
  }

  // Meaning and production in turn, topic by topic (easier topics first).
  const items = plan.flatMap((p) => p.words.map((word, i) => ({ word, type: i === PER_TOPIC - 1 ? 'produce' : 'meaning' })));
  const right = new Set();
  const wrong = new Set();

  return h('div', { class: 'view' }, runSession(ctx, {
    label: tx('Placement check'),
    exitHref: '#/learn',
    items,
    onResult(item, r) {
      if (r.skipped || !r.correct) wrong.add(item.word.id);
      else if (!wrong.has(item.word.id)) right.add(item.word.id);
      return null; // one try per word
    },
    onFinish() {
      const passed = passedTopics(plan, right);
      const chosen = new Set(passed.map((c) => c.id));
      const count = () => passed.filter((c) => chosen.has(c.id)).reduce((n, c) => n + lang.wordsIn(c.id).filter((w) => !store.getCard(lang.code, w.id)).length, 0);
      const button = h('button', { type: 'button', class: 'btn primary wide', onclick: apply });
      const paint = () => {
        button.disabled = !chosen.size;
        button.textContent = chosen.size ? tx('Mark {0} words as already learned', count()) : tx('Tick at least one topic');
      };
      function apply() {
        let n = 0;
        for (const c of passed) {
          if (!chosen.has(c.id)) continue;
          for (const w of lang.wordsIn(c.id)) if (!store.getCard(lang.code, w.id)) { store.setCard(lang.code, w.id, markKnown()); n++; }
        }
        ctx.toast(tx('Marked {0} words as already learned', n));
        ctx.go('/learn');
      }
      paint();
      return h('div', { class: 'summary' },
        h('div', { class: 'summary-emoji', 'aria-hidden': 'true' }, passed.length ? '🎓' : '🌱'),
        h('h2', null, passed.length ? tx('You know {0} of {1} topics', passed.length, plan.length) : tx('A fresh start')),
        h('p', { class: 'big-number' }, `${right.size}/${items.length}`),
        passed.length
          ? [
            h('p', { class: 'muted' }, tx('You got every sampled word right in these topics. Untick any you would still like to go through:')),
            h('ul', { class: 'known-list placement-topics' }, passed.map((c) => h('li', null, h('label', { class: 'known-row' },
              h('input', { type: 'checkbox', checked: true, onchange: (e) => { if (e.target.checked) chosen.add(c.id); else chosen.delete(c.id); paint(); } }),
              h('span', { class: 'known-text' }, h('b', null, `${c.emoji} ${c.name}`), h('span', { class: 'muted' }, tx('{0} words', lang.wordsIn(c.id).length))))))),
            h('div', { class: 'actions stack' }, button,
              h('a', { class: 'btn ghost wide', href: '#/learn' }, tx('Keep everything in my lessons'))),
          ]
          : [
            h('p', { class: 'muted' }, tx('No topic was all right, so your lessons start from the beginning - which is the best place to start.')),
            h('div', { class: 'actions stack' }, h('a', { class: 'btn primary wide', href: '#/learn' }, tx('Go to Learn'), icon('arrow', 18))),
          ]);
    },
  }));
}
