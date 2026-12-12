// Run with node scripts/account-smoke.cjs (Playwright and Chromium required).
// Two isolated profiles exercise the real views, PKCE client, encryption and
// merge. The Capacitor bridge, identity provider and storage API are stubs.
// All requests are intercepted. No real account, provider or server is used.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const site = 'http://localhost';
const passphrase = 'temporary test phrase';
const token = 'mock-access-token';

function bridge({ platform, signup }) {
  if (location.protocol === 'about:') return;
  localStorage.setItem('lisan:v1', JSON.stringify({
    settings: { onboarded: true, lang: 'tr', gameOn: false, textSize: 'xl', autoplay: false }, progress: {}, game: {},
  }));
  const listeners = new Map();
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => platform,
    PluginHeaders: [{ name: 'App' }, { name: 'Browser' }],
    addListener(plugin, event, fn) {
      listeners.set(event, fn);
      return { remove: () => listeners.delete(event) };
    },
    async nativePromise(plugin, method, opts) {
      if (plugin === 'Browser' && method === 'open') {
        const url = new URL(opts.url);
        const p = url.searchParams;
        if (url.origin !== 'https://identity.invalid' || p.get('code_challenge_method') !== 'S256'
            || signup !== (p.get('screen_hint') === 'signup')) throw new Error('Invalid authorization request');
        window.challenge = p.get('code_challenge');
        const callback = new URL(p.get('redirect_uri'));
        callback.search = new URLSearchParams({ code: 'granted', state: p.get('state') });
        listeners.get('appUrlOpen')({ url: callback.href });
      }
      return {};
    },
  };
}

async function device(browser, platform, cloud, errors) {
  const { config: base } = await import('../js/account/config.js');
  const config = { ...base, issuer: 'https://identity.invalid/', clientId: 'public-test-app-id',
    audience: 'https://api.invalid', api: 'https://api.invalid' };
  const signup = platform === 'android';
  const page = await browser.newPage({ viewport: { width: 320, height: 780 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  page.setDefaultTimeout(15000);
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.addInitScript(bridge, { platform, signup });
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === site) {
      if (url.pathname === '/js/account/config.js') {
        return route.fulfill({ body: 'export const config = ' + JSON.stringify(config), contentType: 'text/javascript' });
      }
      return route.fulfill({ path: path.join(root, url.pathname === '/' ? 'index.html' : url.pathname) });
    }
    const respond = (json) => route.fulfill({ json, headers: {
      'access-control-allow-origin': site, 'access-control-allow-headers': 'Authorization,Content-Type',
      'access-control-allow-methods': 'GET,PUT,POST,OPTIONS',
    } });
    if (req.method() === 'OPTIONS') return respond({});
    assert.ok(!req.postData()?.includes(passphrase));
    if (url.href === config.issuer + 'oauth/token') {
      const params = new URLSearchParams(req.postData());
      assert.equal(params.get('code'), 'granted');
      assert.equal(createHash('sha256').update(params.get('code_verifier')).digest('base64url'), await page.evaluate(() => window.challenge));
      return respond({ access_token: token, token_type: 'Bearer', expires_in: 600 });
    }
    assert.equal(url.origin, config.api);
    assert.equal(req.headers().authorization, 'Bearer ' + token);
    if (url.pathname === '/v1/me') return respond({ account: 'V'.repeat(43) });
    assert.equal(url.pathname, '/v1/snapshot');
    if (req.method() === 'PUT') {
      const body = req.postDataJSON();
      assert.equal(body.revision, cloud.revision);
      assert.match(body.data, /^v1\./);
      assert.ok(!body.data.includes('LISAN1'));
      cloud.data = body.data;
      cloud.revision++;
      cloud.updatedAt = new Date().toISOString();
      return respond({ revision: cloud.revision, updatedAt: cloud.updatedAt });
    }
    assert.equal(req.method(), 'GET');
    return respond(cloud);
  });
  const tap = (name) => page.getByRole('button', { name, exact: true }).click();
  await page.goto(site + '/#/sync');
  await tap(signup ? 'Create account' : 'Sign in');
  await page.getByText('Sign out', { exact: true }).waitFor();
  return { page, tap };
}

async function receive({ page, tap }) {
  await tap('Preview download');
  await page.getByLabel('Sync passphrase', { exact: true }).fill(passphrase);
  await tap('Unlock and preview');
  await tap('Apply download');
  await page.getByText('Download applied on this device.').waitFor();
  const notes = await page.evaluate(async () => {
    const store = await import('/js/store.js');
    return [store.getNote('tr', 'kedi'), store.getNote('tr', 'ev')];
  });
  assert.deepEqual(notes, ['From Android', 'From iPhone']);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  const saved = await page.evaluate(() => JSON.stringify(localStorage));
  assert.ok(!saved.includes(token) && !saved.includes(passphrase));
}

(async () => {
  const browser = await chromium.launch();
  const cloud = { revision: 0, data: null, updatedAt: null };
  const errors = [];
  try {
    const android = await device(browser, 'android', cloud, errors);
    await android.page.evaluate(async () => (await import('/js/store.js')).setNote('tr', 'kedi', 'From Android'));
    await android.tap('Upload a copy');
    await android.page.getByLabel('New sync passphrase', { exact: true }).fill(passphrase);
    await android.page.getByLabel('Confirm passphrase', { exact: true }).fill(passphrase);
    await android.tap('Encrypt and upload');
    await android.page.getByText('Encrypted copy saved.').waitFor();

    const ios = await device(browser, 'ios', cloud, errors);
    await ios.page.evaluate(async () => (await import('/js/store.js')).setNote('tr', 'ev', 'From iPhone'));
    await receive(ios);
    await ios.tap('Replace cloud copy');
    await ios.page.getByLabel('Sync passphrase', { exact: true }).fill(passphrase);
    await ios.tap('Encrypt and replace');
    await ios.page.getByText('Encrypted copy saved.').waitFor();
    await android.tap('Refresh');
    await android.page.getByText('Cloud status updated.').waitFor();
    await receive(android);
    assert.equal(cloud.revision, 2);

    await android.page.evaluate(() => { location.hash = '#/me'; });
    await android.page.waitForSelector('.view.sync', { state: 'detached' });
    await android.page.evaluate(() => { location.hash = '#/sync'; });
    await android.page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('Simulated Android to iOS and back passed. Both notes survived and leaving Sync signed out.');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exitCode = 1; });
