// Two actual same-origin tabs with disposable storage. No server or bridge.
// Use the same Playwright setup and MOBILE_BROWSER values as mobile-parity.cjs.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

async function run() {
  const engine = process.env.MOBILE_BROWSER ?? 'chromium';
  assert.ok(['chromium', 'webkit'].includes(engine));
  const browser = engine === 'webkit'
    ? await webkit.launch({ executablePath: process.env.SMOKE_WEBKIT })
    : await chromium.launch({ executablePath: process.env.SMOKE_CHROMIUM });
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const origin = 'https://verbuzo.invalid';
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<title>Erase check</title>' });
      if (!/^\/js\/[\w/-]+\.js$/.test(url.pathname)) return route.abort();
      return route.fulfill({ path: path.join(__dirname, '..', url.pathname), contentType: 'application/javascript' });
    });
    const eraser = await context.newPage();
    await eraser.goto(origin);
    await eraser.evaluate(async () => {
      const store = await import('/js/store.js');
      store.setFav('tr', 'merhaba', true);
      store.flush();
    });
    const old = await context.newPage();
    await old.goto(origin);
    assert.equal(await old.evaluate(async () => {
      const store = await import('/js/store.js');
      // Force an edit as the old document leaves. A stale pagehide handler
      // must not resurrect the profile the other tab just removed.
      window.addEventListener('pagehide', () => {
        store.updateSettings({ dailyGoal: 30 });
        store.flush();
      });
      return store.isFav('tr', 'merhaba');
    }), true);
    await Promise.all([
      old.waitForEvent('load', { timeout: 10_000 }),
      eraser.evaluate(async () => (await import('/js/store.js')).deleteAllData()),
    ]);
    assert.equal(await old.evaluate(async () => (await import('/js/store.js')).isFav('tr', 'merhaba')), false);
    for (const page of [old, eraser]) {
      assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('lisan:'))), []);
    }
    console.log(engine, 'two-tab erase and pagehide checks passed');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
