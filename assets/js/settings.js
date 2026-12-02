/* Local-only preferences. Every viewer (built-in or plugin) declares its own group,
   so a plugin can ship its settings in the plugin file instead of editing this one. */

export const FONT_CHOICES = [
  { label: 'JetBrains Mono', value: "'JetBrains Mono', Consolas, monospace", icon: 'code' },
  { label: 'Consolas', value: "Consolas, 'Courier New', monospace", icon: 'code' },
  { label: 'Cascadia Code', value: "'Cascadia Code', Consolas, monospace", icon: 'code' },
  { label: 'Fira Code', value: "'Fira Code', Consolas, monospace", icon: 'code' },
  { label: '系统等宽', value: 'ui-monospace, SFMono-Regular, Menlo, monospace', icon: 'code' }
];

/* Sections are registered by viewers at registration time (see core.js). */
const sections = new Map();

export function registerSettingsSection(section) {
  if (!section || !section.id) throw new Error('settings section id is required');
  const entry = {
    id: String(section.id),
    title: section.title || section.id,
    icon: section.icon || 'tune',
    order: Number.isFinite(section.order) ? section.order : 500,
    fields: Array.isArray(section.fields) ? section.fields.slice() : [],
    defaults: Object.assign({}, section.defaults || {})
  };
  sections.set(entry.id, entry);
  return entry;
}

/* Same function, shorter name for the global bridge used by core.js. */
export const register = registerSettingsSection;

export function settingsSections() {
  return Array.from(sections.values()).sort((a, b) => a.order - b.order);
}

export function settingsSection(id) {
  return sections.get(String(id)) || null;
}

/* Global reader settings that are not tied to one viewer (Markdown uses them). */
registerSettingsSection({
  id: 'markdown',
  title: 'Markdown 阅读',
  icon: 'article',
  order: 20,
  defaults: { fontSize: 16.5, maxWidth: 792 },
  fields: [
    { key: 'fontSize', label: '正文字号', type: 'range', min: 12, max: 24, step: 0.5, unit: 'px' },
    { key: 'maxWidth', label: '正文最大宽度', type: 'range', min: 560, max: 1200, step: 20, unit: 'px' }
  ]
});

/* General settings: theme, tree density and motion. Kept in the same store so
   the settings dialog, keyboard shortcut and menu are always in sync. */
registerSettingsSection({
  id: 'general',
  title: '通用',
  icon: 'tune',
  order: 5,
  defaults: { theme: 'system', treeRow: 27, treeFont: 12, reduceMotion: false },
  fields: [
    {
      key: 'theme', label: '外观主题', type: 'select', pickLabel: '选择界面主题', pickIcon: 'palette',
      options: [
        { label: '跟随系统', value: 'system', icon: 'brightness_auto' },
        { label: '浅色', value: 'light', icon: 'light_mode' },
        { label: '深色', value: 'dark', icon: 'dark_mode' }
      ]
    },
    { key: 'treeRow', label: '文件树行高', type: 'range', min: 24, max: 36, step: 1, unit: 'px' },
    { key: 'treeFont', label: '文件树字号', type: 'range', min: 11, max: 15, step: 0.5, unit: 'px' },
    { key: 'reduceMotion', label: '减少界面动效', type: 'switch' }
  ]
});

export const DEFAULT_SETTINGS = {};

/* Kept for callers that import the old name; it is computed from the registry. */
export function settingsSchema() { return settingsSections(); }

const KEY = 'folio.settings.v3';

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

/* Defaults always come from the sections currently registered, so late-loading
   plugin sections get defaults for free and removed viewers leave no stale groups. */
export function defaultSettings() {
  const out = {};
  settingsSections().forEach((section) => {
    out[section.id] = JSON.parse(JSON.stringify(section.defaults));
  });
  return out;
}

/* Clamp/normalise one group using its field declarations (min/max/step/options). */
function normalizeGroup(section, value) {
  const merged = Object.assign({}, section.defaults, value || {});
  section.fields.forEach((field) => {
    const current = merged[field.key];
    if (field.type === 'range') {
      let min = Number(field.min);
      let max = Number(field.max);
      if (!Number.isFinite(min)) min = 0;
      if (!Number.isFinite(max)) max = 100;
      merged[field.key] = clamp(current, min, max, section.defaults[field.key]);
    } else if (field.type === 'switch') {
      // Only an explicit false turns a switch off; defaults stay authoritative otherwise.
      merged[field.key] = current === undefined ? section.defaults[field.key] !== false : current !== false;
    } else if (field.type === 'select' && Array.isArray(field.options)) {
      const allowed = field.options.map(option => option.value);
      if (!allowed.includes(current)) merged[field.key] = section.defaults[field.key];
    }
  });
  return merged;
}

export function loadSettings() {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (err) { stored = {}; }
  const settings = {};
  settingsSections().forEach((section) => {
    settings[section.id] = normalizeGroup(section, stored[section.id]);
  });
  return settings;
}

/* A viewer reads its own group; missing groups fall back to registered defaults. */
export function viewerSettings(id) {
  const section = settingsSection(id);
  const all = loadSettings();
  if (all[id]) return all[id];
  return section ? normalizeGroup(section, null) : {};
}

export function saveSettings(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (err) { /* private mode */ }
}

/* Values CSS can consume directly. Viewer-specific behaviour is read by the viewer itself. */
export function applySettings(settings) {
  const root = document.documentElement;
  const editor = (settings && settings.editor) || viewerSettings('editor');
  const reader = (settings && settings.reader) || viewerSettings('markdown');
  const general = (settings && settings.general) || viewerSettings('general');
  root.style.setProperty('--code-font-family', editor.fontFamily);
  root.style.setProperty('--code-font-size', editor.fontSize + 'px');
  root.style.setProperty('--code-line-height', editor.lineHeight + 'px');
  root.style.setProperty('--code-font-weight', editor.fontWeight === 'bold' ? '600' : '400');
  root.style.setProperty('--reader-font-size', reader.fontSize + 'px');
  root.style.setProperty('--reader-max', (reader.maxWidth || 792) + 'px');
  root.style.setProperty('--tree-row', (general.treeRow || 27) + 'px');
  root.style.setProperty('--tree-font', (general.treeFont || 12) + 'px');
  root.dataset.reduceMotion = general.reduceMotion ? 'on' : 'off';
  root.dataset.imageChecker = settings && settings.image && settings.image.checker === false ? 'off' : 'on';
}
