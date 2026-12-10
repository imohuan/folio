/* Shared constants, helpers, viewer registry and storage. */

export const VIDEO_EXT = ['mp4', 'webm', 'ogv', 'mov', 'm4v', 'mkv', 'avi', 'wmv', 'flv', 'f4v', 'mpeg', 'mpg', 'm2ts', 'mts', '3gp'];
export const AUDIO_EXT = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'flac', 'aac', 'opus', 'wma', 'aiff', 'aif', 'm4b', 'mid', 'midi'];
export const IMAGE_EXT = ['png', 'jpg', 'jpeg', 'jpe', 'jfif', 'gif', 'webp', 'avif', 'bmp', 'dib', 'ico', 'cur', 'tif', 'tiff', 'heic', 'heif', 'jxl', 'jp2', 'apng'];
export const MARKDOWN_EXT = ['md', 'markdown', 'mdown', 'mkd', 'mdx', 'mdc', 'mdoc', 'mdwn', 'mdtext', 'rmd', 'qmd'];
export const CODE_EXT = [
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'vue', 'svelte',
  'html', 'htm', 'css', 'scss', 'sass', 'less', 'styl',
  'json', 'jsonc', 'json5', 'xml', 'svg', 'yaml', 'yml', 'toml', 'ini', 'conf',
  'py', 'rb', 'php', 'go', 'rs', 'java', 'kt', 'kts', 'swift', 'c', 'h', 'cpp', 'hpp', 'cc',
  'cs', 'sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd', 'sql', 'lua', 'r', 'dart', 'ex', 'exs',
  'graphql', 'gql', 'proto', 'makefile', 'dockerfile', 'gitignore', 'gitattributes', 'editorconfig',
  'gradle', 'properties', 'plist', 'lock', 'diff', 'patch', 'tex', 'srt', 'vtt'
];
export const PLAIN_EXT = ['txt', 'log', 'text', 'nfo', 'me', 'readme', 'license', 'env', 'rst', 'adoc', 'asciidoc', 'org'];
export const SPECIAL_CODE = ['makefile', 'dockerfile', 'procfile', 'gemfile', 'rakefile', 'vagrantfile', 'justfile', 'taskfile'];
export const SPECIAL_TEXT = ['readme', 'license', 'licence', 'changelog', 'changes', 'authors', 'contributors', 'contributing', 'notice', 'copying', 'install', 'todo', 'version', 'security'];
export const HEAVY_DIRS = ['node_modules', '.git', '.hg', '.svn', '.venv', 'venv', '__pycache__', '.next', '.nuxt', 'dist', 'build', 'target', 'vendor', '.cache', '.turbo'];

/* Formats that are never text, even when the browser gives no MIME type.
   Everything else gets a text preview by default. */
export const BINARY_EXT = [
  'zip', 'rar', '7z', 'gz', 'tgz', 'bz2', 'xz', 'zst', 'tar', 'iso', 'dmg', 'cab', 'lz', 'lzma',
  'exe', 'dll', 'so', 'dylib', 'bin', 'class', 'jar', 'apk', 'aab', 'msi', 'deb', 'rpm', 'wasm',
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'ico', 'tif', 'tiff', 'psd', 'ai', 'sketch',
  'mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'opus', 'mp4', 'webm', 'mov', 'mkv', 'avi', 'wmv', 'flv',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf',
  'ttf', 'otf', 'woff', 'woff2', 'eot', 'db', 'sqlite', 'sqlite3', 'parquet', 'feather', 'arrow',
  'pyc', 'pyo', 'o', 'obj', 'lib', 'pdb', 'swf', 'crx', 'xpi'
];

export function isBinaryName(name) {
  const clean = String(name || '').toLowerCase();
  const ext = extOf(clean);
  if (BINARY_EXT.includes(ext)) return true;
  return /^~\$/.test(clean);
}

/* A MIME type means "this can be shown as text" unless it is a known binary family. */
export function isProbablyText(mime) {
  const value = String(mime || '').toLowerCase();
  if (!value) return true;
  if (/^text\//.test(value)) return true;
  if (/(json|xml|javascript|ecmascript|x-sh|yaml|csv|sql|markdown|x-httpd-php|graphql|x-python|x-sql)/.test(value)) return true;
  if (/^application\/(octet-stream)$/.test(value)) return true;
  if (/^image\/svg/.test(value)) return true;
  return !/^(image|audio|video|font)\//.test(value) && !/^application\/(pdf|zip|vnd\.|x-msdownload|x-shockwave)/.test(value);
}

export const LANG_MAP = {
  js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
  ts: 'typescript', tsx: 'typescript', vue: 'html', svelte: 'html',
  html: 'html', htm: 'html', xml: 'xml', svg: 'xml',
  json: 'json', jsonc: 'json', json5: 'json',
  css: 'css', scss: 'scss', sass: 'scss', less: 'less', styl: 'stylus',
  yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini', conf: 'ini', properties: 'ini', env: 'ini',
  py: 'python', rb: 'ruby', php: 'php', go: 'go', rs: 'rust', java: 'java',
  kt: 'kotlin', kts: 'kotlin', swift: 'swift', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', cc: 'cpp', cs: 'csharp',
  sh: 'shell', bash: 'shell', zsh: 'shell', fish: 'shell', ps1: 'powershell', bat: 'bat', cmd: 'bat',
  sql: 'sql', lua: 'lua', r: 'r', dart: 'dart', ex: 'elixir', exs: 'elixir',
  graphql: 'graphql', gql: 'graphql', proto: 'protobuf', makefile: 'makefile', dockerfile: 'dockerfile',
  diff: 'diff', patch: 'diff', tex: 'latex', srt: 'plaintext', vtt: 'plaintext',
  md: 'markdown', markdown: 'markdown', mdown: 'markdown', mdc: 'markdown'
};

export const KIND_LABELS = { markdown: 'Markdown', code: '代码', image: '图片', media: '音视频', pdf: 'PDF', text: '文本', other: '其他' };
export const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return bytes + ' B';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let n = bytes / 1024;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return (n >= 10 ? Math.round(n) : n.toFixed(1).replace(/\.0$/, '')) + ' ' + units[i];
}

export function extOf(name) {
  const clean = String(name || '').toLowerCase();
  if (clean.startsWith('.') && !clean.includes('.', 1)) return clean.slice(1);
  const idx = clean.lastIndexOf('.');
  return idx < 0 ? '' : clean.slice(idx + 1);
}

export function iconForName(name, isDir) {
  if (isDir) return 'folder';
  const base = String(name || '').toLowerCase();
  if (SPECIAL_CODE.includes(base)) return 'code';
  if (SPECIAL_TEXT.includes(base)) return 'subject';
  const ext = extOf(name);
  if (MARKDOWN_EXT.includes(ext)) return 'article';
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (ext === 'svg') return 'draw';
  if (VIDEO_EXT.includes(ext)) return 'movie';
  if (AUDIO_EXT.includes(ext)) return 'graphic_eq';
  if (ext === 'pdf') return 'picture_as_pdf';
  if (['csv', 'tsv', 'xls', 'xlsx'].includes(ext)) return 'table_chart';
  if (['db', 'sqlite', 'sqlite3', 'db3'].includes(ext)) return 'database';
  if (ext === 'mmd' || ext === 'mermaid') return 'account_tree';
  if (['zip', 'rar', '7z', 'gz', 'tar'].includes(ext)) return 'folder_zip';
  if (['woff', 'woff2', 'ttf', 'otf'].includes(ext)) return 'font_download';
  if (CODE_EXT.includes(ext)) return 'code';
  return 'draft';
}

export function kindForName(name) {
  const base = String(name || '').toLowerCase();
  if (SPECIAL_CODE.includes(base)) return 'code';
  if (SPECIAL_TEXT.includes(base)) return 'text';
  const ext = extOf(name);
  if (MARKDOWN_EXT.includes(ext)) return 'markdown';
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (ext === 'svg') return 'image';
  if (VIDEO_EXT.includes(ext) || AUDIO_EXT.includes(ext)) return 'media';
  if (ext === 'pdf') return 'pdf';
  if (PLAIN_EXT.includes(ext) || ['csv', 'tsv'].includes(ext)) return 'text';
  if (CODE_EXT.includes(ext)) return 'code';
  return 'other';
}

export function normalizePath(path) {
  return String(path || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/{2,}/g, '/').replace(/^\/+/, '');
}

export function dirnameOf(path) {
  const clean = normalizePath(path);
  const idx = clean.lastIndexOf('/');
  return idx < 0 ? '' : clean.slice(0, idx);
}

export function joinPath(base, relative) {
  const rel = normalizePath(relative);
  if (!rel) return normalizePath(base);
  if (!base) return rel;
  const out = [];
  (base + '/' + rel).split('/').forEach((part) => {
    if (!part || part === '.') return;
    if (part === '..') out.pop();
    else out.push(part);
  });
  return out.join('/');
}

export function slugify(text, used) {
  const base = String(text || '').trim().toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'section';
  let id = base, i = 2;
  while (used.has(id)) { id = base + '-' + i++; }
  used.add(id);
  return id;
}

export function compareNodes(a, b) {
  if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
  return collator.compare(a.name, b.name);
}

export function shell(className) {
  const node = document.createElement('div');
  node.className = className;
  return node;
}

function matchesEditableNode(node) {
  if (!node || node.nodeType !== 1) return false;
  if (node.isContentEditable) return true;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName || '')) return true;
  return !!(node.closest && node.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], .monaco-editor'));
}

/* True when the element owns text input: a form field, a contenteditable
   region, or the Monaco editor's hidden textarea. Tree shortcuts and the
   global clipboard listeners must leave these alone, otherwise Ctrl+C / X /
   V / A / I inside the editor are stolen by the file tree.
   A clipboard or key event often reports `body` as its target while the real
   focus sits in the editor, so a bare body target falls back to the focused
   element. */
export function isEditableNode(target) {
  const node = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
  if (!node) return false;
  if (matchesEditableNode(node)) return true;
  const doc = node.ownerDocument;
  if (!doc) return false;
  if (node !== doc.body && node !== doc.documentElement) return false;
  const active = doc.activeElement;
  return !!active && active !== node && matchesEditableNode(active);
}

export function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy') ? resolve() : reject(new Error('copy failed')); }
    catch (err) { reject(err); }
    finally { area.remove(); }
  });
}

/* ---------------- viewer registry ---------------- */

const registry = new Map();
const listeners = new Set();
let registryVersion = 0;

export const viewers = {
  register(definition) {
    if (!definition || !definition.id) throw new Error('viewer.id is required');
    if (typeof definition.mount !== 'function') throw new Error('viewer.mount(el, ctx) is required');
    if (registry.has(definition.id)) throw new Error('viewer already registered: ' + definition.id);
    const viewer = Object.assign({}, definition, {
      id: String(definition.id),
      name: definition.name || definition.id,
      icon: definition.icon || 'article',
      description: definition.description || '',
      extensions: (definition.extensions || []).map(e => String(e).replace(/^\./, '').toLowerCase()),
      mimes: (definition.mimes || []).map(m => String(m).toLowerCase()),
      priority: Number.isFinite(definition.priority) ? definition.priority : 0,
      plugin: !!definition.plugin
    });
    registry.set(viewer.id, viewer);
    registryVersion++;
    // A viewer owns its settings group: declare `settings` here and the panel picks it up.
    if (viewer.settings) {
      try {
        const api = globalThis.FolioSettings;
        if (!api || !api.register) throw new Error('settings runtime not ready');
        api.register(Object.assign({ id: viewer.id, title: viewer.name, icon: viewer.icon }, viewer.settings));
      } catch (err) { console.warn('settings section failed', err); }
    }
    listeners.forEach(fn => { try { fn(viewers.list()); } catch (err) { console.warn(err); } });
    return viewer;
  },
  unregister(id) {
    const removed = registry.delete(String(id));
    if (removed) {
      registryVersion++;
      listeners.forEach(fn => { try { fn(viewers.list()); } catch (err) { console.warn(err); } });
    }
    return removed;
  },
  get version() { return registryVersion; },
  get(id) { return registry.get(String(id)) || null; },
  list() { return Array.from(registry.values()).sort((a, b) => b.priority - a.priority || collator.compare(a.name, b.name)); },
  matches(viewer, entry) {
    if (!viewer || !entry || entry.kind !== 'file') return false;
    /* A known binary never falls through to text-oriented viewers. */
    if (isBinaryName(entry.name) && ['code', 'text'].includes(viewer.id)) return false;
    if (typeof viewer.match === 'function') {
      try { if (viewer.match(entry)) return true; } catch (err) { /* ignore */ }
    }
    if (viewer.extensions.includes(extOf(entry.name))) return true;
    const mime = String(entry.type || '').toLowerCase();
    return !!mime && viewer.mimes.some(m => mime === m || mime.startsWith(m));
  },
  pick(entry) { return viewers.list().find(v => viewers.matches(v, entry)) || null; },
  candidates(entry) { return viewers.list().filter(v => viewers.matches(v, entry)); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
};

export function loadScript(url) {
  return new Promise((resolve, reject) => {
    if (!url) { reject(new Error('empty script url')); return; }
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.onload = () => resolve(url);
    script.onerror = () => { script.remove(); reject(new Error('无法载入脚本：' + url)); };
    document.head.appendChild(script);
  });
}

/* Third-party UMD bundles (Mermaid, sql.js) break when Monaco's AMD loader is present:
   they call `define()` and never publish their global. Hide `define` while loading. */
export function loadUmdScript(url) {
  const amd = globalThis.define;
  try { globalThis.define = undefined; } catch (err) { /* frozen global */ }
  return loadScript(url).finally(() => {
    if (amd) globalThis.define = amd;
  });
}

export const Folio = globalThis.Folio = {
  version: '1.9.0',
  viewers,
  loadScript,
  loadUmdScript,
  utils: { escapeHtml, formatSize, extOf, joinPath, normalizePath, iconForName, kindForName, copy: copyText },
  notify(message, type) { if (typeof Folio._notify === 'function') Folio._notify(message, type || 'info'); },
  open(path) { if (typeof Folio._open === 'function') Folio._open(normalizePath(path)); },
  registerViewer: (definition) => viewers.register(definition),
  listViewers: () => viewers.list(),
  db: { get: dbGet, set: dbSet }
};
globalThis.registerFolioViewer = viewers.register;

/* ---------------- IndexedDB ---------------- */

const DB_NAME = 'folio';

function openDb() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function dbGet(key) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('kv', 'readonly').objectStore('kv').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export async function dbSet(key, value) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}
