// The account password and MFA factors are handled only on the issuer's site.
// OAuth bearer tokens and encryption keys never enter device backups or storage.
const MAX_WIRE = 16 * 1024 * 1024;
const utf8 = text => new TextEncoder().encode(text);
const random = length => crypto.getRandomValues(new Uint8Array(length));
const fault = (message, code = 'error') => Object.assign(new Error(message), { code });

function encode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function decode(text) {
  const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  if (encode(bytes) !== text) throw new Error('Invalid encoding');
  return bytes;
}

export function configured(c) {
  try {
    const issuer = new URL(c.issuer);
    const api = new URL(c.api);
    const aud = new URL(c.audience);
    return [issuer, api, aud].every(u => u.protocol === 'https:' && !u.username && !u.password && !u.search && !u.hash)
      && issuer.origin + '/' === c.issuer && api.origin === c.api && issuer.origin !== api.origin
      && issuer.origin !== aud.origin && /^[A-Za-z0-9_-]{12,128}$/.test(c.clientId);
  } catch { return false; }
}

export async function begin(c, signup) {
  if (!configured(c)) throw new Error('Account sync is not configured.');
  const verifier = encode(random(32));
  const state = encode(random(32));
  const challenge = encode(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(verifier))));
  const params = new URLSearchParams({
    client_id: c.clientId, redirect_uri: c.redirectUri, audience: c.audience,
    response_type: 'code', scope: 'openid read:sync write:sync delete:sync',
    prompt: 'login', max_age: '0', state, code_challenge_method: 'S256', code_challenge: challenge,
  });
  if (signup) params.set('screen_hint', 'signup');
  return { state, verifier, url: c.issuer + 'authorize?' + params };
}

export function callback(c, url, state) {
  if (typeof url !== 'string' || url.length > 8192 || !url.startsWith(c.redirectUri + '?') || url.includes('#')) return null;
  const params = new URL(url).searchParams;
  if (!state || params.getAll('state').length !== 1 || params.get('state') !== state) return null;
  if (params.has('error')) throw new Error('Sign-in cancelled or refused. Please try again.');
  const code = params.get('code');
  if (params.getAll('code').length !== 1 || !code || code.length > 2048 ||
      (params.has('iss') && (params.get('iss') !== c.issuer || params.getAll('iss').length !== 1))) {
    throw new Error('Invalid sign-in response. Start again.');
  }
  return code;
}

async function derive(secret, salt) {
  const material = await crypto.subtle.importKey('raw', utf8(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
function cipher(iv, binding) {
  return { name: 'AES-GCM', iv, additionalData: utf8(JSON.stringify(['v1', binding.app, binding.account, binding.revision])) };
}

export async function seal(text, secret, binding) {
  if (typeof text !== 'string' || !text) throw new Error('There is no data to send.');
  if (typeof secret !== 'string' || [...secret.trim()].length < 12 || secret.length > 256) {
    throw new Error('Use a separate sync passphrase of 12 to 256 characters.');
  }
  const bytes = utf8(text);
  if (bytes.length > 12 * 1024 * 1024 - 64) throw new Error('This copy is too large. Use an offline transfer.');
  const salt = random(16);
  const iv = random(12);
  const ciphertext = await crypto.subtle.encrypt(cipher(iv, binding), await derive(secret, salt), bytes);
  return ['v1', encode(salt), encode(iv), encode(new Uint8Array(ciphertext))].join('.');
}

export async function unseal(data, secret, binding) {
  try {
    if (typeof data !== 'string' || data.length > MAX_WIRE || data.length < 66 ||
        !/^v1\.[\w-]{22}\.[\w-]{16}\.[\w-]+$/.test(data)) throw new Error();
    const [, salt, iv, bytes] = data.split('.');
    const key = await derive(secret, decode(salt));
    const plain = await crypto.subtle.decrypt(cipher(decode(iv), binding), key, decode(bytes));
    return new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } catch {
    throw new Error('Unable to unlock this copy. Check the passphrase or try the original device.');
  }
}

// Fetch exposes decoded bytes. Content-Length may be absent or describe compressed bytes.
// Retain at most one bounded buffer even if the service streams tiny chunks.
async function boundedJSON(response, limit) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing response');
  let complete = false;
  try {
    if (Number(response.headers.get('content-length')) > limit) throw new Error('Oversize response');
    let buffer = new Uint8Array(Math.min(limit, 4096));
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > limit - size) throw new Error('Oversize response');
      if (size + value.byteLength > buffer.length) {
        const next = new Uint8Array(Math.min(limit, Math.max(buffer.length * 2, size + value.byteLength)));
        next.set(buffer);
        buffer = next;
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
    complete = true;
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size)));
  } finally {
    if (!complete) reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function request(url, options, signal, limit = 64 * 1024) {
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal.aborted) throw new Error('Cancelled.');
  signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, 45000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal, cache: 'no-store',
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
    const body = await boundedJSON(response, limit);
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    return { status: response.status, body };
  } catch {
    throw new Error('Could not confirm the result. Check your connection and refresh before trying again.');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

// Use the API's verified subject, never an unverified ID token or email address.
export async function connect(c, grant, signal) {
  if (!configured(c)) throw new Error('Account sync is not configured.');
  const { status, body } = await request(c.issuer + 'oauth/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id: c.clientId,
      code: grant.code, code_verifier: grant.verifier, redirect_uri: c.redirectUri }),
  }, signal);
  if (status !== 200 || typeof body.access_token !== 'string' || !/^[A-Za-z0-9._~+\/-]+=*$/.test(body.access_token) ||
      body.token_type?.toLowerCase() !== 'bearer' || !Number.isSafeInteger(body.expires_in) ||
      body.expires_in <= 0 || body.expires_in > 900) throw new Error('Sign-in could not be verified. Start again.');
  const expires = Date.now() + body.expires_in * 1000;
  async function api(path, method = 'GET', data) {
    const expired = () => fault('Sign in again to continue.', 'expired');
    if (Date.now() >= expires) throw expired();
    const options = { method, headers: { Authorization: 'Bearer ' + body.access_token } };
    if (data !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(data);
    }
    const limit = path === 'snapshot' && method === 'GET' ? MAX_WIRE + 2048 : 64 * 1024;
    const r = await request(c.api + '/v1/' + path, options, signal, limit);
    if (r.status === 429) throw fault('Too many requests. Wait before trying again.', 'limited');
    if (r.status === 409) throw fault('Another device changed the copy. Refresh and review the latest version.', 'conflict');
    if (r.status === 503 && r.body.error === 'snapshot_removed_retry_account') {
      throw fault('Cloud data removed. Account deletion is incomplete. Wait a minute, then sign in and retry deletion.', 'expired');
    }
    if (r.status === 401 || r.status === 403) throw expired();
    if (r.status !== 200) throw new Error('The sync service did not confirm this action. Refresh to check your account.');
    return r.body;
  }
  const { account } = await api('me');
  if (typeof account !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(account)) throw new Error('Invalid account response.');
  const bind = revision => ({ app: c.app, account, revision });
  async function read() {
    const r = await api('snapshot');
    if (!Number.isSafeInteger(r.revision) || r.revision < 0 || (r.data !== null &&
      (!r.revision || typeof r.data !== 'string' || r.data.length > MAX_WIRE || !Number.isFinite(Date.parse(r.updatedAt))))) {
      throw new Error('Invalid cloud response. No changes made.');
    }
    return r;
  }
  async function write(current, text, secret) {
    // A device must unlock the existing copy before it can replace it.
    if (current.data !== null) await unseal(current.data, secret, bind(current.revision));
    const revision = current.revision + 1;
    const data = await seal(text, secret, bind(revision));
    const result = await api('snapshot', 'PUT', { revision: current.revision, data });
    if (result.revision !== revision) throw new Error('Refresh to verify the new copy.');
    return { ...result, data };
  }
  async function remove(revision) {
    const result = await api('snapshot', 'DELETE', { revision });
    if (result.revision !== revision + 1) throw new Error('Refresh to verify removal.');
    return { ...result, data: null };
  }
  async function erase() {
    const result = await api('account', 'DELETE');
    if (result.deleted !== true) throw new Error('Account deletion was not confirmed.');
  }
  return { account, expires, read, write, remove, erase, unlock: (r, pass) => unseal(r.data, pass, bind(r.revision)) };
}
