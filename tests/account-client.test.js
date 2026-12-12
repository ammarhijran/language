import test from 'node:test';
import assert from 'node:assert/strict';
import { begin, callback, configured, seal, unseal } from '../js/account/client.js';
import { authorize, isAccountSyncAvailable } from '../js/account/index.js';
import { config } from '../js/account/config.js';
import { createHash } from 'node:crypto';

const c = { ...config, issuer: 'https://auth.example.org/', api: 'https://sync.example.org',
  clientId: 'SyntheticPublicId', audience: 'https://sync.example.org/service' };

test('account configuration permits only HTTPS services and has no browser sign-in surface', () => {
  assert.equal(isAccountSyncAvailable(), false);
  assert.ok(configured(c));
  for (const option of [{ clientId: '' }, { issuer: 'https://example.org/path/' },
    { issuer: 'https://admin@example.org/' }, { api: 'http://example.org' },
    { api: 'https://example.org/path' }, { audience: 'data:text/plain,test' }]) {
    assert.equal(configured({ ...c, ...option }), false);
  }
});

test('PKCE sign-up binds a fresh challenge to the exact native callback', async () => {
  const a = await begin(c, true);
  const b = await begin(c, false);
  const p = new URL(a.url).searchParams;
  assert.notEqual(a.verifier, b.verifier);
  assert.notEqual(a.state, b.state);
  assert.equal(p.get('redirect_uri'), c.redirectUri);
  assert.equal(p.get('screen_hint'), 'signup');
  assert.equal(new URL(b.url).searchParams.has('screen_hint'), false);
  assert.equal(p.get('code_challenge_method'), 'S256');
  assert.equal(p.get('code_challenge'), createHash('sha256').update(a.verifier).digest('base64url'));
  assert.equal(p.has('client_secret'), false);
  const good = c.redirectUri + '?code=demo&state=' + a.state;
  assert.equal(callback(c, good, a.state), 'demo');
  for (const url of [good + '#x', good + '&state=extra', good.replace('callback', 'different'), good.replace(a.state, b.state)]) {
    assert.equal(callback(c, url, a.state), null);
  }
  for (const extra of ['&error=access_denied', '&code=other', '&iss=other']) {
    assert.throws(() => callback(c, good + extra, a.state));
  }
});

test('native browser events are single use and explicitly cancellable', async t => {
  t.after(() => { delete globalThis.Capacitor; });
  let url, receive, removed = 0;
  globalThis.Capacitor = {
    getPlatform: () => 'ios',
    addListener(_, event, handle) {
      assert.equal(event, 'appUrlOpen');
      receive = handle;
      return { remove() { removed++; } };
    },
    async nativePromise(_, method, data) {
      if (method === 'open') url = new URL(data.url);
    },
  };
  const stop = new AbortController();
  const waiting = authorize(c, false, stop.signal);
  while (!url) await new Promise(r => setTimeout(r, 5));
  receive({ url: c.redirectUri + '?state=invalid&code=other' });
  receive({ url: c.redirectUri + '?state=' + url.searchParams.get('state') + '&code=right' });
  assert.equal((await waiting).code, 'right');
  assert.equal(removed, 1);
  url = null;
  const cancel = authorize(c, true, stop.signal);
  while (!url) await new Promise(r => setTimeout(r, 5));
  stop.abort();
  await assert.rejects(cancel, /interrupted/);
  assert.equal(removed, 2);
});

test('the encrypted copy is bound to one app, account and revision', async () => {
  const meta = { app: config.app, account: 'synthetic', revision: 1 };
  const text = 'Private notes. Українська العربية 日本語';
  const pass = 'synthetic passphrase';
  const a = await seal(text, pass, meta);
  assert.notEqual(a, await seal(text, pass, meta));
  assert.equal(a.includes('Private'), false);
  assert.equal(await unseal(a, pass, meta), text);
  await assert.rejects(seal(text, 'short', meta));
  await assert.rejects(unseal(a, pass + 'x', meta));
  await assert.rejects(unseal(a.slice(0, 43) + (a[43] === 'A' ? 'B' : 'A') + a.slice(44), pass, meta));
  for (const change of [{ app: 'other' }, { account: 'elsewhere' }, { revision: 2 }]) {
    await assert.rejects(unseal(a, pass, { ...meta, ...change }));
  }
});
