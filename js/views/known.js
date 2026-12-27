import { tx, txn } from '../moreLabels.js';
// "Already learned": tick off words you already know so lessons skip them.
import { h, icon, set } from '../ui.js';
import { playButton, backLink } from '../components.js';
import { markKnown, status, STATUS_LABEL } from '../srs.js';

export default function known(ctx, catId) {
  const { lang, store } = ctx;
  const cat = lang.categories.find((c) => c.id === catId) || lang.categories[0];
  const words = lang.wordsIn(cat.id);
  const list = h('ul', { class: 'known-list' });
  const summary = h('p', { class: 'hint', 'aria-live': 'polite' });
  const saveBtn = h('button', { type: 'button', class: 'btn primary wide', onclick: save });

  // Words being learned through lessons/reviews keep their schedule and can't be ticked here.
  const inProgress = (w) => {
    const st = status(store.getCard(lang.code, w.id));
    return st !== 'new' && st !== 'known';
  };
  const initial = new Set(words.filter((w) => status(store.getCard(lang.code, w.id)) === 'known').map((w) => w.id));
  const selected = new Set(initial);

  function changes() {
    const add = [...selected].filter((id) => !initial.has(id));
    const remove = [...initial].filter((id) => !selected.has(id));
    return { add, remove };
  }

  function refresh() {
    const { add, remove } = changes();
    const n = add.length + remove.length;
    saveBtn.disabled = n === 0;
    set(saveBtn, icon('check', 18), n === 0
      ? tx('No changes')
      : [add.length ? tx('Mark {0} as already learned', add.length) : null, add.length && remove.length ? ' · ' : null, remove.length ? tx('Unmark {0}', remove.length) : null]);
    const free = words.filter((w) => !inProgress(w));
    set(summary, tx('{0} of {1} available words ticked', selected.size, free.length));
  }

  function row(w) {
    const busy = inProgress(w);
    const box = h('input', {
      type: 'checkbox', checked: selected.has(w.id), disabled: busy,
      'aria-label': `${w.tr} - ${w.en}`,
      onchange: (e) => { if (e.target.checked) selected.add(w.id); else selected.delete(w.id); refresh(); },
    });
    return h('li', { class: busy ? 'busy' : '' },
      h('label', { class: 'known-row' },
        box,
        h('span', { class: 'known-text' }, h('b', { lang: lang.code }, w.tr), h('span', { class: 'muted' }, w.en))),
      busy ? h('span', { class: `badge ${status(store.getCard(lang.code, w.id))}` }, tx(STATUS_LABEL[status(store.getCard(lang.code, w.id))])) : null,
      playButton(ctx, w));
  }

  function selectAll(on) {
    for (const w of words) if (!inProgress(w)) { if (on) selected.add(w.id); else selected.delete(w.id); }
    set(list, words.map(row));
    refresh();
  }

  function save() {
    const { add, remove } = changes();
    for (const id of add) store.setCard(lang.code, id, markKnown());
    for (const id of remove) store.deleteCard(lang.code, id);
    ctx.toast(add.length ? txn(add.length, 'Marked {0} word as already learned', 'Marked {0} words as already learned') : tx('Saved ## a short message after saving'));
    // Back to the topic, which shows what changed (back in history when that is where the learner came from).
    const topicPath = `/topic/${encodeURIComponent(cat.id)}`;
    if (ctx.previous?.()?.href === `#${topicPath}`) history.back();
    else ctx.go(topicPath);
  }

  set(list, words.map(row));
  refresh();

  return h('div', { class: 'view' },
    backLink(ctx, `#/topic/${encodeURIComponent(cat.id)}`, cat.name),
    h('h1', null, tx('Already learned')),
    h('a', { class: 'quick-link', href: '#/placement' },
      icon('target', 22),
      h('span', null, h('b', null, tx('Not sure what you know?')), h('small', null, tx('Take a quick placement check instead of ticking words'))),
      icon('arrow', 18)),
    h('p', { class: 'muted' }, tx('Tick the words you already know. Lessons will skip them, and they’ll only come back for a quick check in about a month - if you get one wrong then, it goes back into normal practice.')),
    h('label', { class: 'field' }, h('span', null, tx('Topic')),
      h('select', { class: 'select', onchange: (e) => (ctx.replace ? ctx.replace(`/known/${e.target.value}`) : ctx.go(`/known/${e.target.value}`)) },
        lang.categories.map((c) => h('option', { value: c.id, selected: c.id === cat.id }, `${c.emoji} ${c.name}`)))),
    h('div', { class: 'known-tools' },
      h('button', { type: 'button', class: 'btn small', onclick: () => selectAll(true) }, tx('Tick all')),
      h('button', { type: 'button', class: 'btn small', onclick: () => selectAll(false) }, tx('Clear')),
      summary),
    list,
    h('div', { class: 'actions sticky' }, saveBtn),
  );
}
