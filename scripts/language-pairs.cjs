// node scripts/language-pairs.cjs   (or set MOBILE_BROWSER=webkit)
// Use one learner throughout. Check a real meaning independently of the
// translation table, then revisit the learner's cards with another source.
const assert = require('node:assert/strict');
const { BASE, runBrowser, stubs } = require('./smoke.cjs');

const water = { en: 'water', tr: 'su', uk: 'вода', ja: '水', ar: 'ماء' };
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

runBrowser(async browser => {
  const { loadLanguage, meta } = await import('../js/languages/index.js');
  const { label } = await import('../js/labels.js');
  const codes = Object.keys(water);
  assert.deepEqual(Object.keys(meta).sort(), [...codes].sort());
  const ids = {};
  for (const code of codes) {
    const pack = await loadLanguage(code);
    const word = pack.words.find(w => plain(w.tr) === water[code]);
    assert.ok(word, code + ': missing water entry');
    ids[code] = word.id;
  }

  const page = await browser.newPage({ viewport: { width: 320, height: 780 }, serviceWorkers: 'block' });
  page.setDefaultTimeout(8000);
  await page.addInitScript(stubs, ['tr', 'xl']);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.location().url + ' ' + m.text()); });
  // Reloading the same URL in WebKit can unload a language pack while it is
  // importing. A learner who is already on the picker only changes the selection.
  const openPicker = async () => {
    if (page.url() !== BASE + '#/language') await page.goto(BASE + '#/language');
  };
  const source = page.locator('[data-language-from]');
  const known = new Map();
  let checked = 0;
  for (const from of codes) {
    await openPicker();
    if (await source.inputValue() !== from) await source.selectOption(from);
    await page.locator(`.language-picker[lang="${from}"]:enabled`).waitFor();
    assert.equal(await source.inputValue(), from);
    assert.equal(await page.locator('.language-picker').getAttribute('dir'), from === 'ar' ? 'rtl' : 'ltr');
    assert.equal(await page.locator('.lang-card.lang-swap').getAttribute('data-lang'), from);
    assert.equal(await page.locator('.lang-card:not(.lang-swap)').count(), 4);
    for (const lang of codes.filter(code => code !== from)) {
      const pair = from + ' to ' + lang;
      await openPicker();
      await page.locator(`.lang-card[data-lang="${lang}"]`).click();
      await page.waitForURL('**/#/');
      await page.locator(`.lang-pill [lang="${lang}"]`).waitFor({ state: 'attached' });
      await page.goto(BASE + '#/word/' + encodeURIComponent(ids[lang]));
      const detail = page.locator('.word-detail');
      assert.equal(plain(await detail.locator('.hero-tr').innerText()), water[lang], pair + ' target');
      assert.equal(plain(await detail.locator('.hero-en').innerText()), water[from], pair + ' gloss');
      const badge = detail.locator('.detail-meta .badge');
      if (!known.has(lang)) {
        await detail.getByRole('button', { name: label('Already learned', from), exact: true }).click();
        await detail.locator('.badge.known').waitFor();
        await page.reload();
      }
      assert.ok(await badge.evaluate(el => el.classList.contains('known')), pair + ' lost progress');
      const { settings, progress } = await page.evaluate(() => JSON.parse(localStorage.getItem('lisan:v1')));
      assert.equal(settings.from, from, pair + ' saved source');
      assert.equal(settings.lang, lang, pair + ' saved target');
      const card = progress[lang].cards[ids[lang]];
      assert.ok(card.known, pair + ' saved card');
      if (!known.has(lang)) known.set(lang, card);
      for (const [code, saved] of known) {
        assert.deepEqual(progress[code]?.cards[ids[code]], saved, pair + ' changed ' + code + ' progress');
      }
      checked++;
    }
    console.log(from + ': four target courses passed');
  }
  assert.equal(checked, 20);
  assert.deepEqual(errors, []);
  console.log('All 20 directions showed the expected meaning and kept progress per course.');
}).catch(error => { console.error(error); process.exitCode = 1; });
