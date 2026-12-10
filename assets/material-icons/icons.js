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

/* Upstream themes can list light-only folder icons that this package did not
   ship. Light folder rules are not applied here, so drop those unused targets
   instead of preloading files that return 404. */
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

function buildCache(data) {
  if (!data) return null;
  const files = Object.create(null);
  const folders = Object.create(null);
  const foldersExpanded = Object.create(null);
  const available = advertisedIcons(data);

  for (const [name, icon] of Object.entries(data.files || {})) files[name.toLowerCase()] = icon;
  for (const [name, icon] of Object.entries(data.folders || {})) folders[name.toLowerCase()] = icon;
  for (const [name, icon] of Object.entries(data.foldersExpanded || {})) foldersExpanded[name.toLowerCase()] = icon;
  for (const [name, icon] of Object.entries(data.light && data.light.files || {})) {
    files['light:' + name.toLowerCase()] = icon;
  }
  return { data, files, folders, foldersExpanded, available };
}

function iconRuleNames(data) {
  const values = [
    ...Object.values(data.files || {}),
    ...Object.values(data.folders || {}),
    ...Object.values(data.foldersExpanded || {}),
    ...Object.values(data.light && data.light.files || {}),
    ...Object.values(data.light && data.light.folders || {}),
    ...Object.values(data.light && data.light.foldersExpanded || {}),
    data.defaultFile,
    data.defaultFolder,
    data.defaultFolderExpanded
  ];
  return new Set(values.filter(Boolean));
}

function preloadImage(url) {
  const image = new Image();
  image.src = url;
  return image;
}

function preloadRelatedFolderIcons(icon) {
  if (!icon || !icon.startsWith('folder-')) return;
  const open = icon.endsWith('-open.svg');
  const alternate = open ? icon.slice(0, -'-open.svg'.length) + '.svg' : icon.replace(/\.svg$/, '-open.svg');
  preloadImage(base + alternate);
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
  const ruleNames = iconRuleNames(data);
  const preload = icons.filter((icon) => ruleNames.has(icon));
  const lazy = icons.filter((icon) => !ruleNames.has(icon));
  style.textContent = preload.map((icon) =>
    `.mi-${icon.replace(/\.svg$/, '')}{background-image:url('${base}${icon}')}`).join('\n') +
    '\n.mi-fallback{background-image:none}' +
    lazy.map((icon) =>
      `.mi-${icon.replace(/\.svg$/, '')}{background-image:url('${base}${icon}')}`).join('\n') +
    '\n.folio-icon{display:inline-block;flex-shrink:0;background-repeat:no-repeat;' +
    'background-position:center;background-size:contain;width:18px;height:18px}';
  preload.forEach((icon) => preloadImage(base + icon));
  const host = window.Folio && window.Folio.app;
  if (host && typeof host.$$ === 'function') {
    host.$$('.folio-icon').forEach((element) => {
      element.classList.forEach((className) => {
        if (!className.startsWith('mi-') || className === 'mi-fallback') return;
        const icon = className.slice(3) + '.svg';
        preloadImage(base + icon);
        preloadRelatedFolderIcons(icon);
      });
    });
  }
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
