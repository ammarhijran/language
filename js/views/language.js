import { tx } from '../moreLabels.js';
// Progress belongs to the language being studied, independently of the help language.
import { h, icon, set, focusAgain } from '../ui.js';
import { defaultLanguage, loadCourse, meta } from '../languages/index.js';
import { LANGUAGE_NAMES } from '../labels.js';
import { askFirst, devicePref, setDevicePref } from '../components.js';

const labels = {
  en: {
    title: 'Languages', from: 'I speak', learn: 'I want to learn', swap: 'Swap languages',
    names: LANGUAGE_NAMES.en,
    words: 'words & phrases', learned: 'Learned', hint: 'Progress is saved for each course.',
    welcome: 'Welcome to Verbuzo', intro: 'Learn everyday phrases with short lessons, reviews and pronunciation practice.',
    next: 'Continue', existing: 'I already use Verbuzo on another device', step: 'Step 1 of 4',
  },
  tr: {
    title: 'Diller', from: 'Konuştuğum dil', learn: 'Öğrenmek istediğim dil', swap: 'Dillerin yerini değiştir',
    names: LANGUAGE_NAMES.tr,
    words: 'kelime ve ifade', learned: 'Öğrenilen', hint: 'İlerlemen her dil için ayrı kaydedilir.',
    welcome: 'Verbuzo’ya hoş geldin', intro: 'Kısa dersler, aralıklı tekrarlar ve telaffuz alıştırmalarıyla günlük ifadeleri öğren.',
    next: 'Devam', existing: 'Verbuzo’yu başka bir cihazda kullanıyorum', step: 'Adım 1 / 4',
  },
  uk: {
    title: 'Мови', from: 'Моя мова', learn: 'Мова для вивчення', swap: 'Поміняти мови місцями',
    names: LANGUAGE_NAMES.uk,
    words: 'слів і фраз', learned: 'Вивчено', hint: 'Прогрес зберігається окремо для кожного курсу.',
    welcome: 'Вітаємо у Verbuzo', intro: 'Вивчай повсякденні фрази на коротких уроках, повторюй їх і тренуй вимову.',
    next: 'Далі', existing: 'Я вже користуюся Verbuzo на іншому пристрої', step: 'Крок 1 з 4',
  },
  ja: {
    title: '言語', from: '普段使う言語', learn: '学びたい言語', swap: '言語を入れ替える',
    names: LANGUAGE_NAMES.ja,
    words: '単語・フレーズ', learned: '学習済み', hint: '学習記録は言語ごとに保存されます。',
    welcome: 'Verbuzoへようこそ', intro: '短いレッスンと定期的な復習、発音練習で、日常のフレーズを身につけましょう。',
    next: '次へ', existing: 'すでに別の端末でVerbuzoを使っています', step: 'ステップ 1/4',
  },
  ar: {
    title: 'اللغات', from: 'أتحدّث', learn: 'أريد أن أتعلّم', swap: 'تبديل اللغتين',
    names: LANGUAGE_NAMES.ar,
    words: 'كلمات وعبارات', learned: 'تعلّمت', hint: 'يُحفظ تقدّمك لكل لغة تتعلّمها على حدة.',
    welcome: 'أهلًا بك في Verbuzo', intro: 'تعلّم عبارات يومية بدروس قصيرة ومراجعات وتمارين على النطق.',
    next: 'تابع', existing: 'أستخدم Verbuzo على جهاز آخر', step: 'الخطوة 1 من 4',
  },
};

export const languageLabels = from => labels[from] || labels.en;

export function currentPair(ctx) {
  const lang = ctx.lang.code;
  const from = ctx.store.getSettings().from;
  return { lang, from: Object.hasOwn(meta, from) && from !== lang ? from : lang === 'en' ? defaultLanguage : 'en' };
}

// Selecting the opposite side exchanges both choices in one save.
export function chooseLanguage(pair, key, code) {
  const other = key === 'from' ? 'lang' : 'from';
  return pair[other] === code ? { lang: pair.from, from: pair.lang } : { ...pair, [key]: code };
}

async function changePack(ctx, key, value, path) {
  try {
    // A missing or outdated offline file must not leave the next launch
    // pointing at a course this device cannot open.
    if (key === 'pair') await loadCourse(value.lang, value.from);
    const saved = ctx.store.setLanguageChoice(key, value);
    if (saved) await saved;
  } catch (err) {
    ctx.toast(err.message || tx('Couldn’t save the language change.'));
    return false;
  }
  if (path) location.hash = '#' + path;
  location.reload();
  return true;
}

export function switchLanguage(ctx, code, path = '/') {
  if (code === ctx.lang.code) { ctx.go(path); return; }
  const pair = currentPair(ctx);
  return switchPair(ctx, chooseLanguage(pair, 'lang', code), path);
}

export function switchPair(ctx, pair, path) {
  return changePack(ctx, 'pair', pair, path);
}

/**
 * iOS has a page of its own for Verbuzo's language (Settings > Apps > Verbuzo), because the app declares the five it
 * speaks, and says there that the app will use the chosen one. The app hears of it as another navigator.language at its
 * next start. A learner has chosen a language in Verbuzo as well, so it asks, once for each change. A phone that is
 * set to another language as a whole looks the same from here, on Android too.
 */
export async function askForPhoneLanguage(ctx) {
  const now = ctx.store.deviceLanguage();
  const before = devicePref('phoneLanguage');
  if (!now || now === before) return;
  const { lang, from } = currentPair(ctx);
  const name = LANGUAGE_NAMES[from][now];
  let said = false;
  // The first time there is nothing to compare with, and a learner who reads in another language meant it.
  if (before && ctx.store.getSettings().onboarded && now !== from) {
    if (now === lang) ctx.toast(tx('{0} is the language you are learning, so Verbuzo keeps explaining it in yours.', name));
    else {
      const here = location.hash;
      said = await askFirst(ctx, tx('{0} is now chosen in your phone’s settings. Show Verbuzo in that language too?', name), meta[now].nativeName);
      if (!said && location.hash !== here) return; // a reminder led away from the question: it comes again at the next start
    }
  }
  setDevicePref('phoneLanguage', now);
  if (said) await switchPair(ctx, { lang, from: now });
}

export function switchSpeaker(ctx, value) {
  return changePack(ctx, 'speakAs', value);
}

// Welcome previews the pair. The language and Settings views apply each selection immediately.
export function languageCards(ctx, { path = '/', onDraft } = {}) {
  let pair = currentPair(ctx);
  const panel = path.startsWith('/settings');
  const sourceId = panel ? 'settings-language-from' : 'language-from';
  const titleId = onDraft ? 'welcome-lang' : sourceId + '-target';
  const label = h('label', { for: sourceId });
  const select = h('select', {
    class: 'select', id: sourceId, 'data-language-from': '', onchange: () => choose('from', select.value),
  }, Object.values(meta).map(l => h('option', { lang: l.code, dir: 'auto', value: l.code }, l.nativeName)));
  const title = h('h2', { id: titleId });
  const grid = h('div', { class: 'lang-grid', role: 'group', 'aria-labelledby': titleId });
  const hint = h('p', { class: 'hint' });
  const status = h('span', { class: 'sr-only', role: 'status' });
  const picker = h('fieldset', { class: 'language-picker' }, label, select, title, grid, hint, status);

  async function choose(key, code) {
    if (picker.disabled) return;
    const next = chooseLanguage(pair, key, code);
    if (onDraft) {
      pair = next;
      draw();
      onDraft(pair);
      if (key === 'lang') grid.querySelector('.selected').focus();
      return;
    }
    picker.disabled = true;
    const saved = key === 'lang' ? await switchLanguage(ctx, code, path)
      : await switchPair(ctx, next, panel ? path : '/language');
    if (!saved) {
      picker.disabled = false;
      select.value = pair.from;
      if (key === 'from') focusAgain(select);
    }
  }

  function card(l, t) {
    const current = l.code === pair.lang;
    const swap = l.code === pair.from;
    // Other courses need only their saved counts, never their full word packs.
    const learned = Math.min(l.words, Object.keys(ctx.store.getCards(l.code)).length);
    const amount = l.words.toLocaleString(pair.from);
    const count = learned ? t.learned + ' ' + learned.toLocaleString(pair.from) + '/' + amount : amount + ' ' + t.words;
    return h('button', {
      type: 'button', class: 'lang-card' + (current ? ' selected' : '') + (swap ? ' lang-swap' : ''),
      dataset: { lang: l.code }, 'aria-pressed': String(current), onclick: () => choose('lang', l.code),
    },
      h('span', { class: 'lang-flag', 'aria-hidden': 'true' }, l.flag),
      h('span', { class: 'lang-names' },
        swap ? h('b', { lang: l.code }, l.nativeName) : h('b', null, t.names[l.code] || l.name),
        swap ? null : h('span', { lang: l.code, dir: 'auto' }, l.nativeName)),
      h('small', { class: 'muted' }, swap ? t.swap + ' · ' + t.names[pair.lang] : count),
      swap ? h('span', { class: 'swap-mark', 'aria-hidden': 'true' }, '⇄') : current ? icon('check', 18) : null);
  }

  function draw() {
    const t = languageLabels(pair.from);
    picker.lang = pair.from;
    picker.dir = pair.from === 'ar' ? 'rtl' : 'ltr';
    label.textContent = t.from;
    select.value = pair.from;
    title.textContent = t.learn;
    set(grid, Object.values(meta).filter(l => l.code !== pair.from).map(l => card(l, t)), card(meta[pair.from], t));
    hint.textContent = t.hint;
    status.textContent = t.from + ' ' + t.names[pair.from] + '. ' + t.learn + ' ' + t.names[pair.lang];
  }

  draw();
  return picker;
}

export default function language(ctx) {
  const { from } = currentPair(ctx);
  return h('div', { class: 'view', lang: from, dir: from === 'ar' ? 'rtl' : 'ltr' },
    h('h1', null, languageLabels(from).title), languageCards(ctx));
}
