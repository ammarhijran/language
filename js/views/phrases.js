import { readingLabel as tr } from '../readingLabels.js';
import { languageLabels } from './language.js';
// Phrasebook: every ready-made phrase and everyday expression, by situation,
// with search, ★ saved entries first, the polite ⇄ everyday (Arabic: Standard
// ⇄ Egyptian) form of each, and Show mode (big letters, to show someone).
import { h, icon, set, debounce, searchEvents } from '../ui.js';
import { phraseRow, showMode, devicePref, setDevicePref, pairToggleLabel, glyph } from '../components.js';
import { rankEntries } from './search.js';
import { tripKit } from '../kit.js';
import { OWN_CATEGORY } from '../languages/common.js';
import { listText } from '../wordlist.js';
import { copyText, canShareText, shareText } from '../native.js';

const PHRASE_GROUPS = new Set(['phrases', 'talk']);

export default function phrases(ctx, chipArg, queryArg = '') {
  const { lang, store } = ctx;
  const target = languageLabels(lang.from).names[lang.code] || lang.name;
  const cats = lang.categories.filter((c) => PHRASE_GROUPS.has(c.group));
  const entries = lang.words.filter((w) => cats.some((c) => c.id === w.cat));
  const saved = () => store.getFavs(lang.code).map((id) => lang.byId(id)).filter(Boolean);
  const kit = tripKit(lang);
  // The learner's own words and phrases (My words) have a place here too.
  const mine = () => lang.wordsIn(OWN_CATEGORY.id);
  const valid = (id) => id === 'saved' || id === 'kit' || id === 'mine' || cats.some((c) => c.id === id);
  const remembered = devicePref('phraseChip', null);
  let chip = valid(chipArg) ? chipArg : valid(remembered) ? remembered : saved().length ? 'saved' : kit.length ? 'kit' : cats[0]?.id || 'saved';
  let query = String(queryArg || '');
  const pairsPref = () => devicePref('pairs', null);
  const catOf = (id) => cats.find((c) => c.id === id);
  // Talk like a local is about the two ways of saying things: shown by default there.
  let pairs = pairsPref() == null ? catOf(chip)?.group === 'talk' : !!pairsPref();
  let current = [];

  const list = h('ul', { class: 'phrase-list' });
  const heading = h('h2', { class: 'section-title phrase-heading' });
  const note = h('div', { class: 'phrase-note' });

  const chipButtons = new Map();
  const chipFor = (id, label, extra = {}) => {
    const b = h('button', {
      type: 'button', class: 'pill chip-tab', 'aria-pressed': String(id === chip), ...extra,
      onclick: () => {
        chip = id;
        setDevicePref('phraseChip', id);
        if (pairsPref() == null) { pairs = catOf(id)?.group === 'talk'; paintPairBtn(); }
        if (query) { query = ''; input.value = ''; }
        paint();
      },
    }, label);
    chipButtons.set(id, b);
    return b;
  };
  const savedLabel = () => `★ ${tr('Saved')} (${saved().length})`;
  const chips = h('div', { class: 'chip-scroll', role: 'group', 'aria-label': tr('Situations') },
    chipFor('saved', savedLabel(), { class: 'pill chip-tab saved-chip' }),
    kit.length ? chipFor('kit', `🎒 ${tr('Trip essentials')}`) : null,
    chipFor('mine', `${OWN_CATEGORY.emoji} ${tr('Mine')}`),
    cats.map((c) => chipFor(c.id, `${c.emoji} ${c.name}`)));

  const input = h('input', {
    type: 'search', class: 'search', dir: 'auto', value: query, enterkeyhint: 'search',
    placeholder: tr('Find a phrase in {0} or {1}…', target, lang.sourceName), 'aria-label': tr('Search the phrasebook'),
    autocomplete: 'off', spellcheck: 'false',
    ...searchEvents(
      value => { query = value; later(); },
      () => { later.cancel(); paint(); },
    ),
  });
  const commitPath = ctx.bindSearchPath(() => {
    const q = query.trim();
    return `/phrases/${encodeURIComponent(chip)}${q ? `/${encodeURIComponent(q)}` : ''}`;
  });
  const later = debounce(() => paint(), 160);
  ctx.onCleanup(() => later.cancel());

  const pairBtn = h('button', {
    type: 'button', class: 'pill toggle',
    title: lang.code === 'ar' ? tr('Show the Egyptian / Standard Arabic form of each phrase') : tr('Show the polite / everyday form of each phrase'),
    onclick: () => { pairs = !pairs; setDevicePref('pairs', pairs); paintPairBtn(); paintList(); },
  }, glyph('swap', 16), pairToggleLabel(lang));
  function paintPairBtn() {
    pairBtn.classList.toggle('selected', pairs);
    pairBtn.setAttribute('aria-pressed', String(pairs));
  }
  paintPairBtn();
  const showBtn = h('button', {
    type: 'button', class: 'pill', title: tr('Show these one by one in big letters, to show someone'),
    onclick: () => showMode(ctx, current, 0),
  }, glyph('expand', 16), tr('Show'));

  function paintList() {
    set(list, current.map((w) => phraseRow(ctx, w, { pairs, onShow: (word) => showMode(ctx, current, current.indexOf(word)) })));
  }

  function paint() {
    const q = query.trim();
    chipButtons.forEach((b, id) => b.setAttribute('aria-pressed', String(!q && id === chip)));
    commitPath();
    if (q) {
      const favs = saved().filter((w) => !entries.includes(w) && !w.own);
      current = rankEntries(lang, q, { among: [...entries, ...mine(), ...favs] }).map((r) => r.word);
      set(heading, current.length ? tr('{0} found for “{1}”', current.length, q) : tr('Nothing in the phrasebook for “{0}”', q));
      set(note, h('a', { class: 'small', href: `#/search/${encodeURIComponent(q)}` }, icon('search', 14), ' ', tr('Search all words for “{0}”', q)));
    } else if (chip === 'saved') {
      current = saved();
      set(heading, `★ ${tr('Saved')}`);
      // The list as text: to a notes app, a message to yourself, or paper.
      const asText = () => listText(lang, saved());
      const listLinks = current.length ? [
        h('button', { type: 'button', class: 'link-btn', id: 'saved-copy', onclick: async () => ctx.toast(await copyText(asText()) ? tr('Copied {0} saved', saved().length) : tr('Couldn’t copy the list.')) }, tr('Copy the list')),
        canShareText() ? h('button', {
          type: 'button', class: 'link-btn', id: 'saved-share',
          onclick: async () => { if (await shareText(asText(), { title: tr('{0}: my saved phrases', target), dialogTitle: tr('Share my saved phrases') }) === 'failed') ctx.toast(tr('Couldn’t open the share sheet - use Copy instead.')); },
        }, tr('Share')) : null,
      ] : null;
      set(note, current.length ? h('p', { class: 'hint saved-links' }, current.length >= 4 ? h('a', { href: '#/practice/handsfree/saved' }, tr('Listen to them hands-free')) : null, listLinks) : h('p', { class: 'muted empty-note' }, tr('Nothing saved yet. Tap ☆ next to any phrase (or any word in a topic) to keep it here - handy before a trip.')));
    } else if (chip === 'mine') {
      current = mine();
      set(heading, `${OWN_CATEGORY.emoji} ${tr('My words and phrases')}`);
      set(note, h('p', { class: current.length ? 'hint' : 'muted empty-note' },
        current.length ? null : tr('Nothing of your own yet. A phrase from a friend, a sign, a song?') + ' ',
        h('a', { href: '#/mywords' }, current.length ? tr('Add or change them') : tr('Add it here')),
        current.length >= 4 ? [' · ', h('a', { href: `#/practice/mixed/${OWN_CATEGORY.id}` }, tr('Practise')), ' · ', h('a', { href: `#/practice/handsfree/${OWN_CATEGORY.id}` }, tr('Listen hands-free'))] : null));
    } else if (chip === 'kit') {
      current = kit;
      set(heading, `🎒 ${tr('Trip essentials')}`);
      const learnedKit = kit.filter((w) => store.getCard(lang.code, w.id)).length;
      set(note, h('p', { class: 'hint' }, tr('The {0} things to be able to say first, gathered from all topics ({1} learned).', kit.length, learnedKit), ' ',
        learnedKit < kit.length ? [h('a', { href: '#/learn/kit' }, learnedKit ? tr('Continue learning them') : tr('Learn them step by step')), ' · '] : null,
        h('a', { href: '#/practice/mixed/kit' }, tr('Practise')), ' · ',
        h('a', { href: '#/practice/handsfree/kit' }, tr('Listen hands-free'))));
    } else {
      const cat = catOf(chip);
      current = lang.wordsIn(chip);
      set(heading, `${cat.emoji} ${cat.name}`);
      set(note, h('p', { class: 'hint' }, h('span', { lang: lang.code }, cat.native), ' · ',
        h('a', { href: `#/topic/${encodeURIComponent(cat.id)}` }, tr('Learn these')), ' · ',
        h('a', { href: `#/practice/mixed/${encodeURIComponent(cat.id)}` }, tr('Practise')), ' · ',
        h('a', { href: `#/practice/handsfree/${encodeURIComponent(cat.id)}` }, tr('Listen hands-free'))));
    }
    showBtn.disabled = !current.length;
    paintList();
  }

  // ★ toggled in a row: keep the Saved count current (rows stay until the list is redrawn).
  const onFav = (e) => {
    if (e.detail?.lang !== lang.code) return;
    chipButtons.get('saved').textContent = savedLabel();
  };
  window.addEventListener('lisan:fav', onFav);
  ctx.onCleanup(() => window.removeEventListener('lisan:fav', onFav));

  paint();
  // The chosen situation in view in the scrolling row.
  setTimeout(() => chipButtons.get(chip)?.scrollIntoView?.({ block: 'nearest', inline: 'center' }), 0);

  return h('div', { class: 'view phrasebook', lang: lang.from, dir: lang.from === 'ar' ? 'rtl' : 'ltr' },
    h('div', { class: 'title-row' },
      h('h1', null, tr('Phrasebook')),
      h('a', { class: 'btn small', href: '#/search' }, icon('search', 16), tr('All words'))),
    h('p', { class: 'muted' }, tr('{0} ready-to-use phrases and everyday expressions in {1} situations. Tap one to hear it, ☆ to save it.', entries.length, cats.length)),
    h('div', { class: 'search-bar' }, icon('search'), input),
    chips,
    h('div', { class: 'list-head' }, heading, h('div', { class: 'button-row' }, pairBtn, showBtn)),
    note,
    list,
    h('a', { class: 'quick-link', href: `#/read/${lang.code}-proverbs` },
      h('span', { class: 'sc-emoji', 'aria-hidden': 'true' }, '🪶'),
      h('span', null, h('b', null, tr('Proverbs')), h('small', null, tr('Sayings people really use, with what they mean'))),
      icon('arrow', 18)),
  );
}
