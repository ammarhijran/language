// The app in the Safari engine of the oldest iPhones it accepts. The iPhone app takes iOS 15.0, and an iPhone 6s, 7 or first SE
// ends at 15.8; no simulator of today is that old. Playwright's releases of 2021 hold the WebKit of that time, but only for the
// systems of that time, so this runs on GitHub in their own images (.github/workflows/browser-checks.yml, "old Safari"):
//
//   node old-safari.cjs <address of a finished www> <folder for pictures> [name]
//
// It opens each page, light and dark, and fails on a script error, on an error screen, and on a mixed colour that is not there:
// what a rule with color-mix() paints has to be painted, by the second rule that the build puts behind it (scripts/plain-colours.js).
// Written for the Node and the Playwright of 2021: nothing newer in here.
const { webkit } = require('playwright');

const [address, out, name = 'old-safari'] = process.argv.slice(2);
const PAGES = ['', 'learn', 'learn/g/grammar', 'learn/g/read', 'topic/essentials', 'word/merhaba', 'learn/numbers', 'review', 'practice', 'practice/meaning/all', 'practice/type/all', 'practice/build/all', 'practice/flashcard/all',
  'phrases', 'phrases/saved', 'speak', 'speak/ear', 'speak/alphabet', 'speak/sounds', 'numbers', 'numbers/100', 'grammar/vowel-harmony', 'read', 'read/meeting-the-neighbour', 'read/meeting-the-neighbour/roleplay/0', 'read/meeting-the-neighbour/gaps',
  'read/tr-tongue-twisters/practice/repeat', 'read/tr-tongue-twisters/practice/shadow', 'me', 'journey', 'progress', 'known', 'mywords', 'search', 'settings/appearance', 'settings/audio', 'language', 'help', 'sync', 'placement'];
const PICTURES = ['', 'learn', 'word/merhaba', 'practice', 'practice/meaning/all', 'read/meeting-the-neighbour', 'journey', 'progress', 'settings/appearance', 'language'];

/** In the page: how many rules in force mix colours, and what is not painted by them, as "selector: property". */
function unpainted() {
  const bad = [], bare = [];
  let rules = 0;
  const each = (list, look) => {
    for (const rule of Array.from(list)) {
      if (rule.type === CSSRule.MEDIA_RULE && !matchMedia(rule.media.mediaText).matches) continue;
      if (rule.cssRules) { if (rule.type !== CSSRule.KEYFRAMES_RULE) each(rule.cssRules, look); continue; }
      if (rule.selectorText) look(rule);
    }
  };
  const state = /:(hover|active|focus|focus-visible|before|after)\b/;
  const sheets = Array.from(document.styleSheets).filter((s) => s.cssRules && (!s.media.mediaText || matchMedia(s.media.mediaText).matches));
  // Without a background on purpose: the days to come in the calendar, a table that is stacked on a phone.
  for (const s of sheets) each(s.cssRules, ({ selectorText, cssText }) => { if (/background(-image|-color)?:\s*(none|transparent)/.test(cssText) && !state.test(selectorText)) bare.push(selectorText); });
  for (const s of sheets) {
    each(s.cssRules, ({ selectorText, cssText }) => {
      if (!/color-mix\(|var\(--(hero|hero-2|track|chart-1)\)/.test(cssText)) return;
      rules++;
      if (state.test(selectorText)) return;
      const value = (name) => (cssText.match(new RegExp(`[{;]\\s*${name}:([^;]*(?:color-mix\\(|var\\(--(?:hero|track|chart-1))[^;]*)`)) || [])[1];
      const back = value('background(?:-color)?'), line = value('border'), edge = line || value('border-color');
      if (!back && !edge) return;
      for (const el of Array.from(document.querySelectorAll(selectorText))) {
        if (!el.getClientRects().length) continue;
        const is = getComputedStyle(el);
        if (back && is.backgroundColor === 'rgba(0, 0, 0, 0)' && is.backgroundImage === 'none' && !bare.some((b) => el.matches(b))) bad.push(`${selectorText}: background`);
        if (line ? !parseFloat(is.borderTopWidth) : edge && parseFloat(is.borderTopWidth) && is.borderTopColor === is.color && is.borderBottomColor === is.color) bad.push(`${selectorText}: border`);
      }
    });
  }
  return { rules, bad: Array.from(new Set(bad)) };
}

(async () => {
  const browser = await webkit.launch(), problems = [];
  let opened = 0, rules = 0;
  for (const colorScheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, colorScheme });
    // A colour and a background of one's own in the dark: js/themes.js has to give their red, green and blue as well.
    const chosen = colorScheme === 'dark' ? { accent: 'custom', accentHue: 20, background: 'cool' } : {};
    await ctx.addInitScript((own) => {
      if (location.protocol === 'about:' || localStorage.getItem('lisan:v1')) return;
      const now = Date.now(), day = 864e5, cards = {};
      for (const id of ['merhaba', 'selam', 'evet', 'günaydın', 'iyi-akşamlar']) cards[id] = { ease: 2.5, interval: 3, reps: 2, lapses: 0, due: now - 1000, added: now - 9 * day, last: now - 3 * day };
      localStorage.setItem('lisan:v1', JSON.stringify({ settings: Object.assign({ onboarded: true, autoplay: false, lang: 'tr', from: 'en' }, own), progress: { tr: { cards } }, game: {} }));
    }, chosen);
    const page = await ctx.newPage();
    let where = 'start';
    page.on('pageerror', (e) => problems.push(`${colorScheme} #/${where}: ${e.message || e}`));
    await page.goto(address);
    await page.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 30000 }).catch(() => problems.push(`${colorScheme}: the app does not start`));
    console.log(`WebKit ${browser.version()}, ${colorScheme}: ${JSON.stringify(await page.evaluate(() => ({ mixes: CSS.supports('color', 'color-mix(in srgb, red, blue)'), hasOwn: String(Object.hasOwn).includes('native code'), at: String([].at).includes('native code') })))}`);
    if (chosen.accent && !await page.evaluate(() => document.documentElement.style.getPropertyValue('--action-r'))) problems.push(`${colorScheme}: the chosen colour does not reach the mixed ones`);
    for (where of PAGES) {
      // Not before the next page is drawn: on a slow machine the check looked at the one before it.
      await page.evaluate((to) => { window.was = document.querySelector('#view > *'); location.hash = `#/${to}`; }, where);
      if (where) await page.waitForFunction((to) => (/^settings/.test(to) ? document.querySelector('.panel') : document.querySelector('#view > *') !== window.was), where, { timeout: 15000 }).catch(() => problems.push(`${colorScheme} #/${where}: does not open`));
      await page.waitForTimeout(300);
      opened++;
      const said = await page.evaluate(() => (document.querySelector('#view') || document.body).innerText);
      if (/Something went wrong|couldn.t (start|be loaded)/.test(said) || said.trim().length < 20) problems.push(`${colorScheme} #/${where}: ${said.replace(/\s+/g, ' ').slice(0, 120) || 'an empty page'}`);
      const paint = await page.evaluate(unpainted);
      rules = Math.max(rules, paint.rules);
      for (const what of paint.bad) problems.push(`${colorScheme} #/${where}: not painted: ${what}`);
      if (PICTURES.includes(where)) await page.screenshot({ path: `${out}/${name}-${colorScheme}-${where.replace(/\W+/g, '-') || 'home'}.png` });
    }
    await ctx.close();
  }
  await browser.close();
  if (rules < 60) problems.push(`only ${rules} rules that mix colours were found: this check does not see them any more`);
  const all = Array.from(new Set(problems));
  for (const p of all.slice(0, 40)) console.log(p);
  console.log(`${all.length ? 'FAILED' : 'ok    '}  ${name}`, `(${opened} pages, ${rules} rules that mix${all.length ? `, ${all.length} problems` : ''})`);
  process.exit(all.length ? 1 : 0);
})().catch((e) => { console.log(e.stack || String(e)); console.log(`FAILED  ${name}`); process.exit(1); });
