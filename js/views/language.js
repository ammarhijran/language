// Choose which language to learn. Progress is kept separately per language.
import { h, icon } from '../ui.js';
import { meta } from '../languages/index.js';

export async function saveChoice(ctx, key, value) {
  try {
    const saved = ctx.store.setLanguageChoice(key, value);
    if (saved) await saved;
    return true;
  } catch (err) {
    ctx.toast(err.message || 'Couldn’t save the language change.');
    return false;
  }
}

async function changePack(ctx, key, value, path) {
  if (!await saveChoice(ctx, key, value)) return false;
  if (path) location.hash = `#${path}`;
  location.reload();
  return true;
}

export function switchLanguage(ctx, code, path = '/') {
  if (code === ctx.lang.code) { ctx.go(path); return; }
  return changePack(ctx, 'lang', code, path);
}

export function switchSpeaker(ctx, value) {
  return changePack(ctx, 'speakAs', value);
}

export function languageCards(ctx, { path = '/' } = {}) {
  return h('div', { class: 'lang-grid' }, Object.values(meta).map((l) => {
    // Counted from the saved cards: the other languages' packs aren't loaded.
    const learned = Math.min(l.words, Object.keys(ctx.store.getCards(l.code)).length);
    const current = l.code === ctx.lang.code;
    return h('button', {
      type: 'button', class: `lang-card${current ? ' selected' : ''}`, 'aria-pressed': String(current),
      onclick: () => switchLanguage(ctx, l.code, path),
    },
      h('span', { class: 'lang-flag', 'aria-hidden': 'true' }, l.flag),
      h('span', { class: 'lang-names' },
        h('b', null, l.name),
        h('span', { lang: l.code }, l.nativeName)),
      h('small', { class: 'muted' }, learned ? `${learned}/${l.words} learned` : `${l.words} words`),
      current ? icon('check', 18) : null);
  }));
}

export default function language(ctx) {
  return h('div', { class: 'view' },
    h('h1', null, 'Languages'),
    h('p', { class: 'muted' }, 'Pick the language to study. Your progress, streak and daily goal are kept separately for each one.'),
    languageCards(ctx),
  );
}
