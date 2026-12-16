// Recovery must run before the course, menus or watch shortcuts can open.
import { h } from './ui.js';
import { cancelExports } from './native.js';
import { syncReminders } from './reminders.js';

// The same recovery screen handles an interrupted erase at startup. A partial
// wipe must not silently resume lessons with storage writes disabled.
export async function finishErasing(store) {
  // A pending file write can finish while the phone is cancelling reminders.
  cancelExports({ erase: true });
  const reminders = await syncReminders({ settings: { reminder: false } });
  for (;;) {
    try {
      await store.deleteAllData();
      break;
    } catch {
      window.__lisanBooted = true;
      const retry = h('button', { type: 'button', class: 'boot-btn primary' }, 'Retry erasing data');
      const recovery = h('div', { class: 'boot failed', role: 'alertdialog', 'aria-labelledby': 'erase-title' },
        h('b', { id: 'erase-title' }, 'Some data could not be erased'),
        h('p', { class: 'boot-text' }, 'Check storage access and retry. You can also clear Verbuzo’s app or site data in device settings.'),
        retry);
      document.body.replaceChildren(recovery);
      retry.focus();
      await new Promise(resolve => retry.addEventListener('click', resolve, { once: true }));
      retry.disabled = true;
    }
  }
  if (reminders < 0) alert('Couldn’t cancel reminders. Check notifications in phone Settings.');
  // reload() schedules a navigation. Keep the old document out of course
  // loading and rendering, even when the WebView delays or refuses navigation.
  window.__lisanBooted = true;
  const reopen = h('button', { type: 'button', class: 'boot-btn primary' }, 'Reopen Verbuzo');
  document.body.replaceChildren(h('div', { class: 'boot' },
    h('b', { role: 'status' }, 'Data erased. Reopening Verbuzo…'), reopen));
  for (;;) {
    try { history.replaceState(null, '', '#/welcome'); }
    catch {
      try { location.replace('#/welcome'); } catch { /* Still try to reload below. */ }
    }
    try { location.reload(); } catch { /* The button can retry a blocked reload. */ }
    await new Promise(resolve => reopen.addEventListener('click', resolve, { once: true }));
  }
}
