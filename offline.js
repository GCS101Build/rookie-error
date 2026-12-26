// Saves the whole game on the device, and says when it is safe to go offline.
const el = document.getElementById('saved'), app = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const say = (t, fade) => { el.textContent = t; el.classList.remove('gone'); if (fade) setTimeout(() => el.classList.add('gone'), 5000); };
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', e => {
    const d = e.data || {}; if (d.saving !== undefined && !done) say(`Saving for offline, ${d.saving}%`); if (d.ready) ready(); if (d.failed) say('Not saved for offline yet. Open it again with signal.');
  });
  let done = false; function ready() { done = true; say('Ready to play offline', app); }
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
    if (r.active && !r.installing) r.active.postMessage('check'); addEventListener('online', () => r.update().catch(() => {}));
  }).catch(() => {});
  navigator.serviceWorker.ready.then(r => r.active.postMessage('check'));
  navigator.storage?.persist?.().catch(() => {});
}
