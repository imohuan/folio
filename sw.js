/* Folio service worker — network first so edits show immediately; cache is offline fallback. */

const VERSION = 'folio-v1.63.1';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/styles.css',
  './assets/space-map.css',
  './assets/viewers.css',
  './assets/pages.css',
  './assets/settings.css',
  './assets/dialog.css',
  './assets/embedded.css',
  './assets/favicon.svg',
  './assets/material-icons/icons.js',
  './assets/material-icons/icons.json',
  './assets/js/app.js',
  './assets/js/core.js',
  './assets/js/fs.js',
  './assets/js/treemap.js',
  './assets/js/components/space-map.js',
  './assets/js/components/file-node.js',
  './assets/js/components/folder-menu.js',
  './assets/js/components/info-chip.js',
  './assets/js/components/window-controls.js',
  './assets/js/mixins/folders.js',
  './assets/js/mixins/preview.js',
  './assets/js/mixins/tabs.js',
  './assets/js/mixins/plugins.js',
  './assets/js/mixins/ui.js',
  './assets/js/mixins/settings.js',
  './assets/js/mixins/edits.js',
  './assets/js/mixins/dialogs.js',
  './assets/js/mixins/filemenu.js',
  './assets/js/mixins/drag-utils.js',
  './assets/js/mixins/transfer.js',
  './assets/js/components/settings-panel.js',
  './assets/js/components/folio-dialog.js',
  './assets/js/components/folio-select.js',
  './assets/js/components/folio-slider.js',
  './assets/js/settings.js',
  './assets/js/viewers/index.js',
  './assets/js/viewers/zoom-stage.js',
  './assets/js/viewers/markdown.js',
  './assets/js/viewers/code.js',
  './assets/js/viewers/monaco.js',
  './assets/js/viewers/image.js',
  './assets/js/viewers/svg.js',
  './assets/js/viewers/svg-source.js',
  './assets/js/viewers/svg-code-panel.js',
  './assets/js/viewers/media.js',
  './assets/js/viewers/pdf.js',
  './assets/js/viewers/text.js',
  './assets/js/viewers/fallback.js',
  './plugins/csv-viewer.js',
  './plugins/mermaid-viewer.js',
  './plugins/db-viewer.js',
  './plugins/db-menu.js',
  './plugins/html-viewer.js',
  './plugins/html-assets.js',
  './plugins/html-console.js',
  './plugins/html-cache.js',
  './plugins/plugins.json'
];

/* Match the viewer: keep icons that a real rule uses, and skip light-only
   folder targets this package does not ship. */
function advertisedIcons(data) {
  const available = new Set(data.available || []);
  const used = new Set([
    ...Object.values(data.files || {}),
    ...Object.values(data.folders || {}),
    ...Object.values(data.foldersExpanded || {}),
    ...Object.values(data.light && data.light.files || {}),
    data.defaultFile,
    data.defaultFolder,
    data.defaultFolderExpanded
  ]);
  const lightFolders = [
    ...Object.values(data.light && data.light.folders || {}),
    ...Object.values(data.light && data.light.foldersExpanded || {})
  ];
  lightFolders.forEach((icon) => {
    if (icon && !used.has(icon)) available.delete(icon);
  });
  return available;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => Promise.allSettled([
        ...SHELL.map((url) => cache.add(url)),
        fetch('./assets/material-icons/icons.json', { cache: 'no-cache' })
          .then((response) => response.ok ? response.json() : null)
          .then((data) => Promise.allSettled((data ? [...advertisedIcons(data)] : []).map((icon) =>
            cache.add('./assets/material-icons/svg/' + icon))))
      ]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) {
    // Libraries come from CDNs: keep a copy so offline reading still works.
    event.respondWith(networkFirst(request));
    return;
  }
  if (url.pathname.endsWith('.svg') && url.pathname.includes('/assets/material-icons/svg/')) {
    event.respondWith(cacheFirst(request));
    return;
  }
  // Same-origin app files must never show a stale build while the server is reachable.
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request, { cache: 'no-cache' });
  if (response && response.ok) cache.put(request, response.clone());
  return response;
}
