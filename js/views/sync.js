// Sync between devices: no account, no server. A sync code (or a file holding
// one) is created on one device, carried to the other by the learner, and
// merged there. See js/sync.js for the format and merge rules.
import { h, icon, set } from '../ui.js';
import { encode, decode, canCompress, readSyncFile, isEncrypted, mergeAll, passphraseOk, MIN_PASSPHRASE, SyncError } from '../sync.js';
import { meta } from '../languages/index.js';
import { levelFromXp } from '../game.js';
import { copyText, hasPlugin, nativePlatform, plugin, saveTextFile } from '../native.js';
import { backLink } from '../components.js';

const kb = (s) => `${(s.length / 1024).toFixed(s.length < 10240 ? 1 : 0)} kB`;
const when = (t) => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const fileName = () => `Verbuzo sync ${new Date().toISOString().slice(0, 10)}.txt`;

// Android routes both clipboard text and Intent.EXTRA_TEXT through Binder.
// Reserve headroom for metadata and concurrent transactions. File sharing
// sends only a content URI and preserves the entire code.
export const preferFile = (code, os = nativePlatform()) => os === 'android' && code.length > 128 * 1024;

// The iPhone app names only what an iPhone has (App Review guideline 2.3.10).
export const moveHint = (os = nativePlatform()) => (os === 'ios'
  ? ' - copy & paste, AirDrop, a note or message to yourself, or save the file to iCloud Drive or another folder you use.'
  : ' - copy & paste, AirDrop, Nearby Share, a note or message to yourself, or save the file to your own iCloud Drive / Google Drive.');

const canShare = () => hasPlugin('Share') || typeof navigator.share === 'function';

async function shareText(text) {
  if (hasPlugin('Share')) return plugin('Share').share({ title: 'Verbuzo sync code', text, dialogTitle: 'Send your Verbuzo sync code' });
  return navigator.share({ title: 'Verbuzo sync code', text });
}

const saveFile = (text) => saveTextFile(fileName(), text, { dialogTitle: 'Save your Verbuzo sync file' });

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What merging changes in one language: its words, then its ★ saved entries (only the parts that apply). */
export function langChanges(l) {
  const parts = [];
  const words = l.remoteWords > 0 || l.added || l.updated || l.removed;
  if (words) {
    parts.push(`${plural(l.remoteWords, 'word')} · `, h('b', null, `${l.added} new`), ` · ${l.updated} updated`);
    if (l.removed) parts.push(` · ${l.removed} removed`);
    if (l.skipped) parts.push(` · ${l.skipped} from before your reset left out`);
  }
  if (l.savedAdded || l.savedRemoved) {
    if (parts.length) parts.push(' · ');
    if (l.savedAdded) parts.push(h('b', null, `★ ${l.savedAdded} saved`));
    if (l.savedAdded && l.savedRemoved) parts.push(', ');
    if (l.savedRemoved) parts.push(`${l.savedRemoved} unsaved`);
  }
  if (l.notesChanged) {
    if (parts.length) parts.push(' · ');
    parts.push(`📝 ${plural(l.notesChanged, 'note')}`);
  }
  return parts;
}

/** What a merge does to the learner's own words: "2 new, 1 changed, 1 removed", or '' when nothing. */
export function ownChanges(own) {
  if (!own) return '';
  return [own.added ? `${own.added} new` : '', own.updated ? `${own.updated} changed` : '', own.removed ? `${own.removed} removed` : ''].filter(Boolean).join(', ');
}

/** The sentence after a merge: words first, then saved entries; never "0 new, 0 updated" for a code that only changes ★. */
export function mergedText(rows, own = null) {
  const sum = (k) => rows.reduce((s, l) => s + (l[k] || 0), 0);
  const [added, updated, removed, savedAdded, savedRemoved, notesChanged] = ['added', 'updated', 'removed', 'savedAdded', 'savedRemoved', 'notesChanged'].map(sum);
  const out = [];
  if (added || updated || removed) out.push(`${added} new and ${updated} updated words${removed ? `, ${removed} removed` : ''}`);
  if (savedAdded) out.push(`${plural(savedAdded, 'entry', 'entries')} added to your saved phrases`);
  if (savedRemoved) out.push(`${plural(savedRemoved, 'entry', 'entries')} removed from them`);
  if (notesChanged) out.push(`${plural(notesChanged, 'note')} of yours updated`);
  const mine = ownChanges(own);
  if (mine) out.push(`in My words ${mine}`);
  if (!out.length) return 'Progress combined. ';
  const text = out.length > 1 ? `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}` : out[0];
  return `${text[0].toUpperCase()}${text.slice(1)}. `;
}

const sumXp = (game) => Object.values(game?.dev || {}).reduce((s, d) => s + (d.xp || 0), 0);
const cancelled = (e) => /cancel|abort/i.test(`${e?.name} ${e?.message}`);

function passField(id, label, placeholder = 'Optional') {
  const input = h('input', { id, type: 'password', class: 'select', autocomplete: 'new-password', placeholder, spellcheck: 'false' });
  const toggle = h('button', {
    type: 'button', class: 'btn small ghost', 'aria-pressed': 'false',
    onclick: () => { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; toggle.textContent = show ? 'Hide' : 'Show'; toggle.setAttribute('aria-pressed', String(show)); },
  }, 'Show');
  return { input, el: h('label', { class: 'field', for: id }, h('span', null, label), h('span', { class: 'pass-row' }, input, toggle)) };
}

export default function sync(ctx) {
  const { store } = ctx;

  // ---------- Send ----------
  const sendPass = passField('send-pass', 'Passphrase', `Optional - at least ${MIN_PASSPHRASE} characters`);
  const passHint = h('p', { class: 'hint', id: 'send-pass-hint', 'aria-live': 'polite' });
  sendPass.input.setAttribute('aria-describedby', 'send-pass-hint');
  const sendOut = h('div', { class: 'sync-out', hidden: true });
  const createBtn = h('button', { type: 'button', class: 'btn primary wide', onclick: create }, icon('repeat', 18), 'Create sync code');

  // A short passphrase is easy to guess offline, so it can't make a code "encrypted".
  const HINT = `A passphrase encrypts the code so a chat app or cloud drive can’t read it. Use at least ${MIN_PASSPHRASE} characters - a few unrelated words work well - and the same one on the other device. A lost passphrase cannot be recovered.`;
  function showPassHint(error = false) {
    const p = sendPass.input.value;
    const left = MIN_PASSPHRASE - [...p.trim()].length;
    passHint.classList.toggle('sync-error', error);
    set(passHint, p && left > 0
      ? `${error ? 'Too short to encrypt with. ' : ''}${left} more character${left === 1 ? '' : 's'} needed for a passphrase (or leave it empty for an unencrypted code).`
      : HINT);
  }
  // An earlier plaintext code must disappear as soon as the passphrase changes.
  function clearOutput() {
    sendOut.hidden = true;
    set(sendOut);
  }
  sendPass.input.addEventListener('input', () => { clearOutput(); showPassHint(); });
  showPassHint();
  // Older iPhone and Android WebViews cannot decode deflate-raw.
  const compact = h('input', { type: 'checkbox', onchange: clearOutput });

  async function create() {
    clearOutput();
    const passphrase = sendPass.input.value;
    const compress = compact.checked;
    const weak = !!passphrase && !passphraseOk(passphrase);
    showPassHint(weak);
    if (weak) {
      sendPass.input.focus();
      return;
    }
    createBtn.disabled = true;
    set(createBtn, 'Packing your progress…');
    try {
      const code = await encode({ device: store.deviceId(), at: Date.now(), ...store.syncData() }, { passphrase, compress });
      if (!sendOut.isConnected || sendPass.input.value !== passphrase || compact.checked !== compress) return;
      const box = h('textarea', { class: 'code-box', readonly: true, rows: 4, 'aria-label': 'Your sync code', onfocus: (e) => e.target.select() }, code);
      const status = h('p', { class: 'hint', 'aria-live': 'polite' },
        `${kb(code)} · `, passphrase ? h('b', null, '🔒 encrypted') : 'not encrypted - anyone who sees it can read your progress, your notes and the words you added');
      const fileOnly = preferFile(code);
      set(sendOut,
        box, status,
        fileOnly ? h('p', { class: 'hint' }, 'This code is too long for Android text sharing. Save it as a file to transfer it in full.') : null,
        h('div', { class: 'button-row' },
          fileOnly ? null : h('button', { type: 'button', class: 'btn primary', onclick: async () => {
            if (await copyText(code)) ctx.toast('Sync code copied');
            else { box.focus(); box.select(); ctx.toast('Select Copy on your device to copy the code.'); }
          } }, 'Copy'),
          !fileOnly && canShare() ? h('button', {
            type: 'button', class: 'btn',
            onclick: () => shareText(code).catch((e) => { if (!cancelled(e)) ctx.toast('Couldn’t open the share sheet - use Copy instead.'); }),
          }, 'Share…') : null,
          h('button', {
            type: 'button', class: fileOnly ? 'btn primary' : 'btn',
            onclick: () => saveFile(code).catch((e) => { if (!cancelled(e)) ctx.toast(fileOnly ? 'Couldn’t save the file. Try again or use compression.' : 'Couldn’t save the file - use Copy instead.'); }),
          }, 'Save as file')),
        h('p', { class: 'hint' }, 'Next: on your other device open ', h('b', null, 'Settings → Sync between devices'), ', paste this code (or open the file) and merge.'));
      sendOut.hidden = false;
      store.syncLog({ kind: 'sent', encrypted: !!passphrase });
      refreshLog();
    } catch (e) {
      ctx.toast(e?.message || 'Couldn’t create a sync code.');
    } finally {
      createBtn.disabled = false;
      set(createBtn, icon('repeat', 18), 'Create a new code');
    }
  }

  // ---------- Receive ----------
  const recvPass = passField('recv-pass', 'Passphrase for this code');
  recvPass.el.hidden = true;
  // A file read or a passphrase check may finish after a different code was selected.
  let generation = 0;
  function discardPreview() {
    generation++;
    set(preview);
  }
  recvPass.input.addEventListener('input', discardPreview);
  const paste = h('textarea', {
    class: 'code-box', rows: 4, placeholder: 'Paste a sync code here (LISAN1.…)', 'aria-label': 'Sync code from your other device', spellcheck: 'false',
    oninput: () => {
      discardPreview();
      recvPass.input.value = '';
      recvPass.el.hidden = !isEncrypted(paste.value);
    },
  });
  const fileInput = h('input', {
    type: 'file', hidden: true,
    onchange: async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      e.target.value = '';
      paste.value = '';
      paste.dispatchEvent(new Event('input'));
      const request = generation;
      try {
        const text = await readSyncFile(f);
        if (request !== generation || !paste.isConnected) return;
        paste.value = text;
        paste.dispatchEvent(new Event('input'));
      } catch (err) {
        if (request !== generation || !paste.isConnected) return;
        set(preview, h('p', { class: 'sync-error' }, err instanceof SyncError ? err.message : 'Couldn’t read the selected file.'));
      }
    },
  });
  const preview = h('div', { class: 'sync-preview', 'aria-live': 'polite' });

  async function check() {
    const request = ++generation;
    set(preview, h('p', { class: 'hint' }, 'Reading the code…'));
    let payload;
    try {
      payload = await decode(paste.value, { passphrase: recvPass.input.value });
    } catch (e) {
      if (request !== generation || !paste.isConnected) return;
      if (e instanceof SyncError && e.code === 'needs-passphrase') { recvPass.el.hidden = false; recvPass.input.focus(); }
      set(preview, h('p', { class: 'sync-error' }, e.message || 'Couldn’t read that code.'));
      return;
    }
    if (request !== generation || !paste.isConnected) return;
    let local;
    let merged;
    try {
      local = store.syncData();
      merged = mergeAll(local, payload, { device: store.deviceId() });
    } catch {
      set(preview, h('p', { class: 'sync-error' }, 'Couldn’t read that code.'));
      return;
    }
    const before = JSON.stringify(local);
    const sameDevice = payload.device === store.deviceId();
    const lvBefore = levelFromXp(sumXp(local.game)).level;
    const lvAfter = levelFromXp(sumXp(merged.game)).level;
    const rows = merged.summary.langs.filter((l) => meta[l.code] && (l.remoteWords > 0 || l.added || l.updated || l.removed || l.savedAdded || l.savedRemoved || l.notesChanged));
    const nothing = !merged.summary.changed;
    // Words from before "Reset progress" on this device are left out on purpose: say so.
    const skipped = rows.some((l) => l.skipped);
    set(preview,
      h('div', { class: 'card sync-summary' },
        h('p', { class: 'kicker' }, sameDevice ? 'Code from this device' : 'Code from another device', payload.at ? ` · created ${when(payload.at)}` : ''),
        rows.length
          ? h('ul', { class: 'sync-langs' }, rows.map((l) => h('li', null,
            h('span', null, meta[l.code].flag, ' ', meta[l.code].name),
            h('span', { class: 'muted small' }, langChanges(l)))))
          : ownChanges(merged.summary.own) ? null : h('p', { class: 'hint' }, 'No words in this code yet.'),
        ownChanges(merged.summary.own) ? h('p', null, '📝 My words: ', ownChanges(merged.summary.own)) : null,
        lvAfter > lvBefore ? h('p', null, `⭐ You’ll go from level ${lvBefore} to level ${lvAfter}.`) : null,
        nothing ? h('p', { class: 'hint' }, skipped
          ? 'Nothing new - the rest of this code is from before you reset progress on this device.'
          : 'Nothing new - this device already has everything in this code.') : null,
        h('div', { class: 'button-row' },
          h('button', {
            type: 'button', class: 'btn primary', disabled: nothing,
            onclick: async () => {
              if (before !== JSON.stringify(store.syncData())) {
                set(preview, h('p', { class: 'sync-error' }, 'Your progress changed. Check the code again before merging.'));
                return;
              }
              try {
                set(preview, h('p', { class: 'hint' }, 'Saving your progress…'));
                await store.applySync(merged, { requireSave: true });
                if (store.erasurePending()) return;
              } catch (error) {
                if (request !== generation || !paste.isConnected) return;
                set(preview, h('p', { class: 'sync-error' }, error.message || 'Couldn’t save this merge.'));
                return;
              }
              ctx.applyDisplaySettings?.();
              ctx.refreshOwnWords?.(); // the words added on the other device
              try {
                ctx.game.refresh(ctx.lang.code); // combined progress may unlock achievements
              } catch (e) {
                console.error(e); // the merge itself is saved; rewards are re-checked on the next answer
              }
              // Other languages' topic counts need their packs: load them and check again.
              ctx.summariseLanguages?.({ fresh: true });
              store.syncLog({ kind: 'merged', from: payload.device });
              if (request !== generation || !paste.isConnected) return;
              paste.value = '';
              set(preview, h('div', { class: 'banner sync-done' },
                h('b', null, '✅ Merged! '), mergedText(rows, merged.summary.own),
                h('p', { class: 'hint' }, 'To finish a two-way sync, send this device’s progress back:'),
                h('button', { type: 'button', class: 'btn small primary', onclick: () => { sendPass.input.value = recvPass.input.value; create(); sendCard.scrollIntoView({ behavior: 'smooth' }); } }, 'Create a code for the other device')));
              refreshLog();
            },
          }, 'Merge into this device'),
          h('button', { type: 'button', class: 'btn ghost', onclick: () => set(preview) }, 'Cancel'))));
  }

  // ---------- Log ----------
  const logEl = h('p', { class: 'hint center' });
  function refreshLog() {
    const last = store.syncLog()[0];
    set(logEl, last ? `Last sync on this device: ${last.kind === 'sent' ? 'code created' : 'merged a code'} · ${when(last.at)}` : 'This device hasn’t synced yet.');
  }
  refreshLog();

  const sendCard = h('section', { class: 'card form' },
    h('h2', { class: 'card-title' }, '⬆️ Send this device’s progress'),
    h('p', { class: 'hint' }, 'Includes your words, notes, saved entries, review schedule, streaks, XP and badges. Export a full backup for settings, personal texts and pronunciation edits.'),
    sendPass.el,
    passHint,
    canCompress() ? h('label', { class: 'field inline' }, compact, h('span', null, 'Compress code for a shorter message. Leave off for older phones.')) : null,
    createBtn,
    sendOut);

  return h('div', { class: 'view sync' },
    backLink(ctx, '#/me', 'Me'),
    h('h1', null, 'Sync between devices'),
    h('section', { class: 'card how' },
      h('ol', { class: 'steps' },
        h('li', null, h('b', null, 'Create a code'), ' on the device with the progress you want to copy.'),
        h('li', null, h('b', null, 'Move it yourself'), moveHint()),
        h('li', null, h('b', null, 'Paste it and merge'), ' on the other device. Progress from both is combined - nothing is overwritten.')),
      h('p', { class: 'privacy-note' }, '🔒 No account and no server: Verbuzo never uploads your progress. The code only exists where you put it.')),
    sendCard,
    h('section', { class: 'card form' },
      h('h2', { class: 'card-title' }, '⬇️ Receive progress from another device'),
      paste,
      h('div', { class: 'button-row' },
        h('button', { type: 'button', class: 'btn', onclick: () => fileInput.click() }, 'Open a sync file'),
        h('button', { type: 'button', class: 'btn primary', onclick: check }, 'Check code')),
      fileInput,
      recvPass.el,
      preview),
    logEl,
  );
}
