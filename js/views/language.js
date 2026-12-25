// Progress belongs to the language being studied, independently of the help language.
import { h, icon, set } from '../ui.js';
import { defaultLanguage, loadCourse, meta } from '../languages/index.js';

const labels = {
  en: {
    title: 'Languages', from: 'I speak', learn: 'I want to learn', swap: 'Swap languages',
    names: { tr: 'Turkish', uk: 'Ukrainian', ja: 'Japanese', ar: 'Arabic', en: 'English' },
    words: 'words & phrases', learned: 'Learned', hint: 'Progress is saved for each course.',
    welcome: 'Welcome to Verbuzo', intro: 'Learn everyday phrases with short lessons, reviews and pronunciation practice.',
    next: 'Continue', existing: 'I already use Verbuzo on another device', step: 'Step 1 of 4',
  },
  tr: {
    title: 'Diller', from: 'Konuştuğum dil', learn: 'Öğrenmek istediğim dil', swap: 'Dillerin yerini değiştir',
    names: { tr: 'Türkçe', uk: 'Ukraynaca', ja: 'Japonca', ar: 'Arapça', en: 'İngilizce' },
    words: 'kelime ve ifade', learned: 'Öğrenilen', hint: 'İlerlemen her dil için ayrı kaydedilir.',
    welcome: 'Verbuzo’ya hoş geldin', intro: 'Kısa dersler, aralıklı tekrarlar ve telaffuz alıştırmalarıyla günlük ifadeleri öğren.',
    next: 'Devam et', existing: 'Verbuzo’yu başka bir cihazda kullanıyorum', step: 'Adım 1 / 4',
  },
  uk: {
    title: 'Мови', from: 'Моя мова', learn: 'Мова для вивчення', swap: 'Поміняти мови місцями',
    names: { tr: 'Турецька', uk: 'Українська', ja: 'Японська', ar: 'Арабська', en: 'Англійська' },
    words: 'слів і фраз', learned: 'Вивчено', hint: 'Прогрес зберігається для кожної мови.',
    welcome: 'Вітаємо у Verbuzo', intro: 'Вивчайте повсякденні фрази на коротких уроках, повторюйте їх і тренуйте вимову.',
    next: 'Далі', existing: 'Я вже користуюся Verbuzo на іншому пристрої', step: 'Крок 1 з 4',
  },
  ja: {
    title: '言語', from: '説明に使う言語', learn: '学びたい言語', swap: '言語を入れ替える',
    names: { tr: 'トルコ語', uk: 'ウクライナ語', ja: '日本語', ar: 'アラビア語', en: '英語' },
    words: '単語・フレーズ', learned: '学習済み', hint: '学習の進み具合は言語ごとに保存されます。',
    welcome: 'Verbuzo へようこそ', intro: '短いレッスンと定期的な復習、発音練習で、日常のフレーズを身につけましょう。',
    next: '次へ', existing: '別の端末で Verbuzo を使っています', step: '全4ステップの1番目',
  },
  ar: {
    title: 'اللغات', from: 'أتحدث', learn: 'أريد أن أتعلّم', swap: 'تبديل اللغتين',
    names: { tr: 'التركية', uk: 'الأوكرانية', ja: 'اليابانية', ar: 'العربية', en: 'الإنجليزية' },
    words: 'كلمات وعبارات', learned: 'تعلّمت', hint: 'يُحفظ تقدّمك لكل لغة تتعلّمها على حدة.',
    welcome: 'أهلًا بك في Verbuzo', intro: 'تعلّم عبارات يومية بدروس قصيرة ومراجعات متباعدة وتمارين على النطق.',
    next: 'متابعة', existing: 'أستخدم Verbuzo على جهاز آخر', step: 'الخطوة ١ من ٤',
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
    ctx.toast(err.message || 'Couldn’t save the language change.');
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
      if (key === 'from') select.focus();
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
