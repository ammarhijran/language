// Run with Playwright and Chromium. Keep all requests on local source files.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');

async function check(page) {
  const errors = [];
  const site = 'https://verbuzo.invalid';
  page.setDefaultTimeout(12000);
  page.on('pageerror', (err) => errors.push(err.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== site) return route.abort();
    return route.fulfill({ path: path.join(__dirname, '..', url.pathname === '/' ? 'index.html' : url.pathname) });
  });
  await page.addInitScript(() => localStorage.setItem('lisan:v1', JSON.stringify({
    settings: { onboarded: true, autoplay: false, lang: 'tr', gameOn: false }, progress: {}, game: {},
  })));
  await page.goto(site + '/#/sync');
  const box = page.getByLabel('Your sync code');
  const paste = page.getByLabel('Sync code from your other device');
  await page.getByRole('button', { name: 'Create sync code' }).click();
  await box.waitFor();
  const plain = await box.inputValue();
  await page.locator('#send-pass').fill('offline test words');
  assert.equal(await box.count(), 0, 'the previous plaintext code must be gone');
  await page.getByRole('button', { name: 'Create a new code' }).click();
  await box.waitFor();
  const encrypted = await box.inputValue();
  assert.match(encrypted, /^LISAN1\.[a-z]*ek\./);
  await paste.fill(encrypted);
  await page.locator('#recv-pass').fill('offline test words');
  await page.getByRole('button', { name: 'Check code' }).click();
  await page.locator('.sync-preview .sync-summary').waitFor();
  await paste.fill(plain);
  assert.equal(await page.locator('#recv-pass').inputValue(), '');
  assert.equal(await page.locator('.sync-preview').innerText(), '');
  const input = page.locator('.sync input[type="file"]');
  await input.setInputFiles({ name: 'large.txt', mimeType: 'text/plain', buffer: Buffer.alloc(6 * 1024 * 1024) });
  await page.locator('.sync-preview .sync-error').waitFor();
  assert.equal(await paste.inputValue(), '');
  await input.setInputFiles({ name: 'code.txt', mimeType: 'text/plain', buffer: Buffer.from(plain) });
  await page.waitForFunction(() => document.querySelector('.sync textarea:not([readonly])').value.startsWith('LISAN1.'));
  assert.equal(await paste.inputValue(), plain);
  assert.deepEqual(errors, []);
  console.log('Manual export, passphrase changes, stale preview removal and sync file limits passed.');
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(await browser.newPage({ viewport: { width: 430, height: 932 }, serviceWorkers: 'block' }));
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
