import { configured, connect } from './client.js';

const style = `
:host{display:block;margin:16px 0;color:inherit;font-family:inherit}
*{box-sizing:border-box;min-width:0}
section{border:1px solid #82939570;border-radius:18px;padding:16px;background:var(--surface,transparent);overflow-wrap:anywhere}
h3{margin:0 0 8px;font-size:1.13rem;line-height:1.3}
p,summary,label{font-size:.92rem;line-height:1.48;margin:8px 0}
button,input{width:100%;font:inherit;min-height:46px;border:1px solid #859fa4a0;border-radius:13px;color:inherit;padding:10px 12px;background:transparent;margin:4px 0}
button{cursor:pointer;font-weight:650}
.primary{background:var(--account-accent,#095f55);border-color:transparent;color:white}
.danger{background:#962931;color:white;border-color:transparent}
button:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid #2ca987;outline-offset:2px}
summary{cursor:pointer;font-weight:600}
label{display:block}
[role=status]:not(:empty){border-inline-start:3px solid #479e90;padding-inline-start:10px;margin:10px 0;font-size:.94rem}
@media(prefers-reduced-motion:no-preference){button:active{transform:scale(.99)}}
`;

function node(root, tag, text) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  root.append(el);
  return el;
}

// The session belongs to this panel. Unmounting ends the session and drops any
// decrypted preview. Never persist the account grant or passphrase with app data.
export function mountPanel(parent, config, adapter, authorize, returning = false) {
  const host = node(parent, 'div');
  const shadow = host.attachShadow({ mode: 'open' });
  node(shadow, 'style', style);
  const section = node(shadow, 'section');
  node(section, 'h3', 'Account sync');
  const status = node(section, 'div');
  status.setAttribute('role', 'status');
  const content = node(section, 'div');
  const say = text => node(content, 'p', text);
  const btn = (text, action, kind = '') => {
    const button = node(content, 'button', text);
    button.className = kind;
    button.type = 'button';
    button.onclick = action;
  };
  let session, copy, expires, disposed = false;
  let operation = new AbortController();
  function reset(message) {
    status.textContent = message || '';
    content.replaceChildren();
  }
  function end() {
    clearTimeout(expires);
    operation.abort();
    operation = new AbortController();
    session = copy = null;
    adapter.sessionChanged?.(false);
    reset();
  }
  function signOut(message) {
    end();
    if (disposed) return;
    reset(message);
    if (!configured(config) || !globalThis.crypto?.subtle) {
      say('Account sync is not enabled in this build. Your data stays on this device. You can still export a backup.');
      return;
    }
    say('Optional encrypted transfers between your devices. Nothing uploads automatically.');
    say(config.scopeNote);
    btn('Sign in', () => login(false), 'primary');
    btn('Create account', () => login(true));
    say('Use email and password, Google, Apple or Facebook on the secure sign-in page. Password reset is there too.');
    const help = node(content, 'details');
    node(help, 'summary', 'Two-step verification and privacy');
    node(help, 'p', 'Set up a text message or authenticator code. A verified email may be offered under Try another method after enrollment. Keep your recovery code safe.');
    node(help, 'p', 'Use the same sign-in method on both devices. Different providers can create separate accounts. The login service processes your sign-in and verification details.');
    node(help, 'p', 'Your sync passphrase encrypts your copy before upload. It is separate from the account password. Neither password reset nor support can recover a lost passphrase.');
  }
  function home(message) {
    if (disposed) return;
    if (!session) return signOut(message);
    reset(message);
    say('Account ' + session.account.slice(0, 10) + ' · This session ends when you leave this page.');
    if (copy) {
      say(copy.data === null ? 'No cloud copy yet.' :
        'Cloud copy ' + copy.revision + ' · ' + new Date(copy.updatedAt).toLocaleString());
      if (copy.data !== null) btn('Preview download', () => enter(false), 'primary');
      btn(copy.data === null ? 'Upload a copy' : 'Replace cloud copy', () => enter(true), copy.data === null ? 'primary' : '');
    }
    btn('Refresh', refresh);
    btn('Sign out', () => signOut('Signed out of this app. Browser sessions may remain open.'));
    if (copy?.data != null) btn('Remove cloud copy', () => confirmDelete(false));
    btn('Delete account', () => confirmDelete(true));
  }
  async function run(label, task, cancel = false) {
    const { signal } = operation;
    reset(label);
    if (cancel) btn('Cancel sign-in', () => signOut('Sign-in cancelled.'));
    try {
      await task(signal);
    } catch (e) {
      if (signal.aborted) return;
      const message = e instanceof Error ? e.message : 'Unable to finish. Please try again.';
      if (e?.code === 'expired') signOut(message);
      else {
        if (e?.code === 'conflict') copy = null;
        home(message);
      }
    }
  }
  function login(signup) {
    return run('Finish signing in using your browser.', async signal => {
      const grant = await authorize(config, signup, signal);
      if (signal.aborted) return;
      reset('Checking your account...');
      const next = await connect(config, grant, signal);
      if (signal.aborted) return;
      session = next;
      adapter.sessionChanged?.(true);
      expires = setTimeout(() => signOut('Session ended. Sign in again to continue.'), next.expires - Date.now());
      const snapshot = await next.read();
      if (signal.aborted) return;
      copy = snapshot;
      home();
    }, true);
  }
  function refresh() {
    return run('Checking your cloud copy...', async signal => {
      const snapshot = await session.read();
      if (signal.aborted) return;
      copy = snapshot;
      home('Cloud status updated.');
    });
  }
  function field(label, create) {
    const el = node(node(content, 'label', label), 'input');
    el.type = 'password';
    el.autocomplete = create ? 'new-password' : 'off';
    el.spellcheck = false;
    el.maxLength = 256;
    el.autocapitalize = 'off';
    return el;
  }
  function enter(upload) {
    reset();
    say(config.scopeNote);
    const create = copy.data === null;
    if (upload && !create) say('This replaces the cloud copy. Download any changes from the other device first.');
    say(create ? 'Use a unique sync passphrase of at least 12 characters. Save it securely. You need it on the other device and we cannot recover it.' :
      'Use the sync passphrase set on the device that made this copy.');
    const first = field(create ? 'New sync passphrase' : 'Sync passphrase', create);
    const second = create ? field('Confirm passphrase', true) : null;
    btn(upload ? (create ? 'Encrypt and upload' : 'Encrypt and replace') : 'Unlock and preview', () => {
      const secret = first.value;
      if ([...secret.trim()].length < 12) {
        status.textContent = 'Enter at least 12 characters.';
        return;
      }
      if (second && second.value !== secret) {
        status.textContent = 'The two passphrases do not match.';
        return;
      }
      first.value = '';
      if (second) second.value = '';
      if (upload) {
        run('Encrypting and uploading...', async signal => {
          const text = await adapter.capture();
          if (signal.aborted) return;
          const result = await session.write(copy, text, secret);
          if (signal.aborted) return;
          copy = result;
          home('Encrypted copy saved.');
        });
      } else {
        run('Preparing preview...', async signal => {
          const plain = await session.unlock(copy, secret);
          if (signal.aborted) return;
          const review = await adapter.preview(plain);
          if (signal.aborted) return;
          reset('Review download');
          say(review.summary);
          btn(config.app === 'zill' ? 'Save settings file' : 'Apply download', () => run('Checking the latest version...', async s => {
            const latest = await session.read();
            if (s.aborted) return;
            if (latest.revision !== copy.revision || latest.data !== copy.data) {
              copy = latest;
              return home('Cloud copy changed. Review the new copy before applying.');
            }
            await review.apply();
            if (!s.aborted) home(config.app === 'zill' ? 'Open the saved file in Zill to review your settings.' : 'Download applied on this device.');
          }), 'primary');
          btn('Cancel', () => home('No changes made.'));
        });
      }
    }, 'primary');
    btn('Cancel', () => home());
  }
  function confirmDelete(account) {
    reset();
    say(account ? 'Delete this app account and its cloud copy permanently? Your device data and social provider account will remain. Recent sign-in is required.' :
      'Permanently remove the encrypted cloud copy? This leaves your account and local data in place.');
    const input = node(node(content, 'label', 'Type DELETE to confirm'), 'input');
    input.autocomplete = 'off';
    btn(account ? 'Permanently delete account' : 'Permanently remove copy', () => {
      if (input.value !== 'DELETE') {
        status.textContent = 'Type DELETE exactly to proceed.';
        return;
      }
      run('Removing cloud data...', async signal => {
        if (account) {
          await session.erase();
          if (!signal.aborted) signOut('Account and cloud copy deleted.');
        } else {
          const result = await session.remove(copy.revision);
          if (signal.aborted) return;
          copy = result;
          home('Cloud copy removed.');
        }
      });
    }, 'danger');
    btn('Cancel', () => home());
  }

  if (returning) login(false);
  else signOut();
  return () => {
    disposed = true;
    end();
    host.remove();
  };
}
