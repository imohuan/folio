/* Register the service worker; the UI keeps working if registration fails. */

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  const url = new URL('../../sw.js', import.meta.url).href;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(url, { updateViaCache: 'none' })
      .then((registration) => {
        // Check for a new build on every load; the worker itself is network-first.
        registration.update().catch(() => {});
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (worker) worker.addEventListener('statechange', () => {
            if (worker.state === 'activated' && navigator.serviceWorker.controller) {
              console.info('Folio 已更新到新版本，刷新后生效');
            }
          });
        });
      })
      .catch((err) => console.warn('Service worker 注册失败', err));
  });
}
