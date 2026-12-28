// Lists the visible texts that are still English for a learner who reads another language.
// Every text the app asks its tables for is replaced by a marker first, so what is left in
// Latin letters is either not wired, or course content, or a name.
//   NODE_PATH=<pw>/node_modules node left-english.cjs <port> <from> <course> <keys.json> <seed storage.json> <route...>
const { chromium } = require('playwright');
const fs = require('node:fs');

const [port, from, course, keysFile, seedFile, ...routes] = process.argv.slice(2);

(async () => {
  const keys = JSON.parse(fs.readFileSync(keysFile, 'utf8'));
  const table = Object.fromEntries(keys.map((k) => [k, `◆${(k.match(/\{\d+\}/g) || []).join(' ')}`]));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route(`**/js/labels/${from}.js`, (route) => route.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(table)};` }));
  const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
  seed.settings = { ...seed.settings, lang: course, from, onboarded: true, autoplay: false };
  await page.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('lisan:v1', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(seed));
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('dialog', (d) => d.dismiss());
  const seen = new Set();
  for (const r of routes) {
    await page.goto(`http://localhost:${port}/#/${r}`);
    await page.waitForTimeout(500);
    const found = await page.evaluate((reads) => {
      const out = [];
      const latin = /[A-Za-z]{3,}/;
      const mine = (el) => (el.closest('[lang]')?.getAttribute('lang') || '') === reads;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent.replace(/\s+/g, ' ').trim();
        const el = n.parentElement;
        if (!latin.test(t) || !el || el.closest('script,style,noscript,[hidden],#boot') || !mine(el)) continue;
        out.push(t.slice(0, 100));
      }
      for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]')) {
        if (el.closest('[hidden]') || !mine(el)) continue;
        for (const a of ['aria-label', 'title', 'placeholder']) {
          const v = el.getAttribute(a);
          if (v && latin.test(v)) out.push(`@${a}: ${v.slice(0, 90)}`);
        }
      }
      return out;
    }, from);
    for (const t of found) if (!seen.has(t)) { seen.add(t); console.log(`${r} | ${t}`); }
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
