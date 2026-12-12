import { begin, callback } from './client.js';
import { config } from './config.js';
import { mountPanel } from './panel.js';

export function isAccountSyncAvailable() {
  const cap = globalThis.Capacitor;
  return !!(cap?.isNativePlatform?.() && cap.nativePromise && cap.addListener &&
    ['App', 'Browser'].every(name => cap.PluginHeaders?.some(h => h.name === name)));
}

export async function authorize(c, signup, signal) {
  const cap = globalThis.Capacitor;
  const { state, verifier, url } = await begin(c, signup);
  return new Promise((resolve, reject) => {
    let done = false;
    let listener;
    const cancel = () => finish(null, new Error('Sign-in interrupted. Please start again.'));
    const timer = setTimeout(cancel, 5 * 60 * 1000);
    function finish(code, error) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      if (listener) Promise.resolve(listener.remove()).catch(() => {});
      if (cap.getPlatform() === 'ios') cap.nativePromise('Browser', 'close', {}).catch(() => {});
      if (error) reject(error);
      else resolve({ code, verifier });
    }
    const receive = event => {
      try {
        const code = callback(c, event.url, state);
        if (code) finish(code);
      } catch (e) { finish(null, e); }
    };
    if (signal.aborted) return cancel();
    signal.addEventListener('abort', cancel);
    Promise.resolve(cap.addListener('App', 'appUrlOpen', receive)).then(handle => {
      if (done) return handle.remove();
      listener = handle;
      return cap.nativePromise('Browser', 'open', { url });
    }).catch(cancel);
  });
}

export function mountAccountSync(parent, adapter) {
  if (!isAccountSyncAvailable()) return () => {};
  return mountPanel(parent, config, adapter, authorize);
}
