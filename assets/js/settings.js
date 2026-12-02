/* Local-only preferences, grouped per viewer. Never synced; localStorage only. */

export const FONT_CHOICES = [
  { label: 'JetBrains Mono', value: "'JetBrains Mono', Consolas, monospace", icon: 'code' },
  { label: 'Consolas', value: "Consolas, 'Courier New', monospace", icon: 'code' },
  { label: 'Cascadia Code', value: "'Cascadia Code', Consolas, monospace", icon: 'code' },
  { label: 'Fira Code', value: "'Fira Code', Consolas, monospace", icon: 'code' },
  { label: '系统等宽', value: 'ui-monospace, SFMono-Regular, Menlo, monospace', icon: 'code' }
];

export const DEFAULT_SETTINGS = {
  editor: {
    fontFamily: FONT_CHOICES[0].value,
    fontSize: 13,
    lineHeight: 22,
    fontWeight: 'normal',
    minimap: true,
    wordWrap: false,
    lineNumbers: true,
    smoothScrolling: true,
    ligatures: false
  },
  reader: { fontSize: 16.5 },
  image: { checker: true, wheelZoom: true },
  media: { loop: false, autoplay: false, preload: 'metadata' }
};

/* Schema per viewer: drives the settings UI, so each viewer owns its own group. */
export const SETTINGS_SCHEMA = [
  {
    id: 'editor', title: '代码 / 文本（Monaco）', icon: 'code', defaults: 'editor',
    fields: [
      { key: 'fontFamily', label: '字体', type: 'select', pickLabel: '编辑器的等宽字体', pickIcon: 'font_download', options: FONT_CHOICES },
      { key: 'fontSize', label: '字号', type: 'range', min: 9, max: 28, step: 1, unit: 'px' },
      { key: 'lineHeight', label: '行高', type: 'range', min: 14, max: 48, step: 1, unit: 'px' },
      { key: 'fontWeight', label: '加粗', type: 'select', pickLabel: '文字粗细', pickIcon: 'format_bold', options: [{ label: '常规', value: 'normal', icon: 'format_align_left' }, { label: '加粗', value: 'bold', icon: 'format_bold' }] },
      { key: 'lineNumbers', label: '显示行号', type: 'switch' },
      { key: 'minimap', label: '显示缩略图（minimap）', type: 'switch' },
      { key: 'wordWrap', label: '自动换行', type: 'switch' },
      { key: 'smoothScrolling', label: '平滑滚动', type: 'switch' },
      { key: 'ligatures', label: '连字（ligatures）', type: 'switch' }
    ]
  },
  {
    id: 'reader', title: 'Markdown 阅读', icon: 'article', defaults: 'reader',
    fields: [
      { key: 'fontSize', label: '正文字号', type: 'range', min: 12, max: 24, step: 0.5, unit: 'px' }
    ]
  },
  {
    id: 'image', title: '图片 / SVG', icon: 'image', defaults: 'image',
    fields: [
      { key: 'checker', label: '显示透明背景格', type: 'switch' },
      { key: 'wheelZoom', label: '滚轮直接缩放', type: 'switch' }
    ]
  },
  {
    id: 'media', title: '视频 / 音频', icon: 'movie', defaults: 'media',
    fields: [
      { key: 'autoplay', label: '打开后自动播放', type: 'switch' },
      { key: 'loop', label: '循环播放', type: 'switch' },
      { key: 'preload', label: '预加载', type: 'select', pickLabel: '媒体的预加载方式', pickIcon: 'download', options: [{ label: '元数据', value: 'metadata', icon: 'data_usage' }, { label: '自动', value: 'auto', icon: 'bolt' }, { label: '不预加载', value: 'none', icon: 'block' }] }
    ]
  }
];

const KEY = 'folio.settings.v2';

function clamp(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

export function defaultSettings() {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
}

export function loadSettings() {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (err) { stored = {}; }
  const settings = {};
  Object.keys(DEFAULT_SETTINGS).forEach((group) => {
    settings[group] = Object.assign({}, DEFAULT_SETTINGS[group], (stored && stored[group]) || {});
  });
  const editor = settings.editor;
  editor.fontSize = clamp(editor.fontSize, 9, 28, DEFAULT_SETTINGS.editor.fontSize);
  editor.lineHeight = clamp(editor.lineHeight, 14, 48, DEFAULT_SETTINGS.editor.lineHeight);
  if (editor.fontWeight !== 'bold') editor.fontWeight = 'normal';
  settings.reader.fontSize = clamp(settings.reader.fontSize, 12, 24, DEFAULT_SETTINGS.reader.fontSize);
  return settings;
}

export function saveSettings(settings) {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (err) { /* private mode */ }
}

/* Values CSS can consume directly. Viewer-specific behaviour is read by the viewer itself. */
export function applySettings(settings) {
  const root = document.documentElement;
  const editor = (settings && settings.editor) || DEFAULT_SETTINGS.editor;
  const reader = (settings && settings.reader) || DEFAULT_SETTINGS.reader;
  root.style.setProperty('--code-font-family', editor.fontFamily);
  root.style.setProperty('--code-font-size', editor.fontSize + 'px');
  root.style.setProperty('--code-line-height', editor.lineHeight + 'px');
  root.style.setProperty('--code-font-weight', editor.fontWeight === 'bold' ? '600' : '400');
  root.style.setProperty('--reader-font-size', reader.fontSize + 'px');
  root.dataset.imageChecker = settings && settings.image && settings.image.checker === false ? 'off' : 'on';
}
