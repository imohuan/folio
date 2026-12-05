const themePromise = fetch('./assets/material-icons/icons.json')
  .then((response) => response.ok ? response.json() : null)
  .catch(() => null);

let iconCache = null;

const base = './assets/material-icons/svg/';

function normalizedName(name) {
  return String(name || '').split('/').pop().toLowerCase();
}

function lookup(map, key) {
  if (!map || !key) return null;
  return map[key] || null;
}

function buildCache(data) {
  if (!data) return null;
  const files = Object.create(null);
  const folders = Object.create(null);
  const foldersExpanded = Object.create(null);
  const available = new Set(data.available || []);

  for (const [name, icon] of Object.entries(data.files || {})) files[name.toLowerCase()] = icon;
  for (const [name, icon] of Object.entries(data.folders || {})) folders[name.toLowerCase()] = icon;
  for (const [name, icon] of Object.entries(data.foldersExpanded || {})) foldersExpanded[name.toLowerCase()] = icon;
  for (const [name, icon] of Object.entries(data.light && data.light.files || {})) {
    files['light:' + name.toLowerCase()] = icon;
  }
  return { data, files, folders, foldersExpanded, available };
}

function isDark() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr && attr !== 'system') return attr === 'dark';
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function folderKey(name) {
  return normalizedName(name).replace(/^[._-]+|[._-]+$/g, '');
}

function resolveIcon(name, isDir, isOpen) {
  if (isDir) {
    const key = folderKey(name);
    return lookup(iconCache.foldersExpanded, isOpen ? key : null) ||
      lookup(iconCache.folders, key) ||
      (isOpen ? iconCache.data.defaultFolderExpanded : iconCache.data.defaultFolder);
  }

  const file = normalizedName(name);
  const ext = file.split('.').pop();
  if (!isDark()) {
    const light = lookup(iconCache.files, 'light:' + file) || lookup(iconCache.files, 'light:' + ext);
    if (light) return light;
  }
  return lookup(iconCache.files, file) || lookup(iconCache.files, ext) || iconCache.data.defaultFile;
}

function materialIcon(name, isDir, isOpen) {
  if (!iconCache) return null;
  let icon = resolveIcon(name, isDir, isOpen);
  if (icon && iconCache.available.size && !iconCache.available.has(icon)) {
    icon = isDir
      ? (isOpen ? iconCache.data.defaultFolderExpanded : iconCache.data.defaultFolder)
      : iconCache.data.defaultFile;
  }
  return icon ? { icon, url: base + icon } : null;
}

function refreshTheme() {
  if (iconCache) window.dispatchEvent(new CustomEvent('folio-material-icons-changed'));
}

export async function initMaterialIcons() {
  const style = document.createElement('style');
  style.id = 'folio-material-icons';
  document.head.appendChild(style);
  new MutationObserver(refreshTheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme']
  });
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', refreshTheme);
  }

  const data = await themePromise;
  if (!data) return false;
  iconCache = buildCache(data);
  const icons = [...iconCache.available].filter((icon) => icon && !icon.includes('/'));
  style.textContent = icons.map((icon) =>
    `.mi-${icon.replace(/\.svg$/, '')}{background-image:url('${base}${icon}')}`).join('\n') +
    '\n.folio-icon{display:inline-block;flex-shrink:0;background-repeat:no-repeat;' +
    'background-position:center;background-size:contain;width:18px;height:18px}';
  refreshTheme();
  window.dispatchEvent(new CustomEvent('folio-material-icons-ready'));
  return true;
}

export function materialIconUrl(name, isDir, isOpen) {
  const icon = materialIcon(name, isDir, isOpen);
  return icon ? icon.url : null;
}

export function materialIconClass(name, isDir, isOpen) {
  const icon = materialIcon(name, isDir, isOpen);
  return icon ? 'mi-' + icon.icon.replace(/\.svg$/, '') : '';
}
