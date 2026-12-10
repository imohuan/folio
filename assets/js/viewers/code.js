import { extOf, escapeHtml, shell, copyText, LANG_MAP, CODE_EXT, SPECIAL_CODE, PLAIN_EXT, SPECIAL_TEXT, isBinaryName, isProbablyText } from '../core.js';
import { createEditor, loadMonaco } from './monaco.js';
import { viewerSettings, FONT_CHOICES } from '../settings.js';

let liveEditor = null;

/* Read local (non-synced) editor preferences from the settings store. */
function editorOptions() {
  const cfg = viewerSettings('editor');
  return {
    fontFamily: cfg.fontFamily,
    fontSize: cfg.fontSize,
    lineHeight: cfg.lineHeight,
    fontWeight: cfg.fontWeight === 'bold' ? '600' : '400',
    lineNumbers: cfg.lineNumbers === false ? 'off' : 'on',
    minimap: { enabled: cfg.minimap !== false, showSlider: 'mouseover', renderCharacters: false },
    wordWrap: cfg.wordWrap ? 'on' : 'off',
    smoothScrolling: cfg.smoothScrolling !== false,
    fontLigatures: !!cfg.ligatures
  };
}

/* Live option updates so changing settings does not reload the file. */
export function applyEditorOptions() {
  if (!liveEditor) return;
  try { liveEditor.updateOptions(editorOptions()); } catch (err) { /* disposed */ }
}

export async function mountCode(el, ctx, options) {
  const showHeader = !!(options && options.header); // full-bleed stage: header lives in the doc bar
  const source = await ctx.text({ maxBytes: 8 * 1024 * 1024 });
  const ext = extOf(ctx.file.name);
  const language = LANG_MAP[ext] || '';
  const box = shell('code-shell');

  if (showHeader) {
    const head = shell('code-head');
    head.innerHTML = '<div class="code-head__meta"><span class="material-symbols-outlined icon-14" style="color:var(--faint)">code</span>' +
      '<span class="code-head__name">' + escapeHtml(ctx.file.name) + '</span>' +
      '<span class="lang-chip">' + escapeHtml(language || ext || 'text') + '</span>' +
      (ctx.truncated ? '<span class="warn-inline" style="font-size:10px">仅显示前 5 MB</span>' : '') + '</div>';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'text-btn';
    copy.innerHTML = '<span class="material-symbols-outlined">content_copy</span>复制全文';
    copy.addEventListener('click', async () => {
      let full = source;
      try { full = await (await ctx.blob()).text(); } catch (err) { /* keep preview */ }
      copyText(full).then(() => {
        copy.innerHTML = '<span class="material-symbols-outlined">check</span>已复制';
        ctx.notify('已复制到剪贴板', 'ok');
        setTimeout(() => copy.innerHTML = '<span class="material-symbols-outlined">content_copy</span>复制全文', 1600);
      }).catch(() => ctx.notify('复制失败', 'error'));
    });
    head.appendChild(copy);
    box.appendChild(head);
  }

  if (!showHeader) {
    ctx.action({
      id: 'code-copy', label: '复制全文', icon: 'content_copy',
      run: async () => {
        let full = source;
        try { full = await (await ctx.blob()).text(); } catch (err) { /* preview only */ }
        return copyText(full).then(() => ctx.notify('已复制到剪贴板', 'ok')).catch(() => ctx.notify('复制失败', 'error'));
      }
    });
  }

  const panel = shell('code-panel');
  box.appendChild(panel);
  el.appendChild(box);

  try {
    const monaco = await loadMonaco();
    if (/INPUT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName || '')) document.activeElement.blur();
    panel.classList.add('code-panel--monaco');
    const initial = ctx.initialText == null ? source : ctx.initialText;
    const editor = await createEditor(panel, {
      language: monacoLanguage(monaco, language, ext),
      options: Object.assign(editorOptions(), {
        value: initial,
        readOnly: !ctx.editable,
        domReadOnly: !ctx.editable
      })
    });
    liveEditor = editor;
    editor.onDidChangeModelContent(() => { ctx.onEdit(editor.getValue(), source); });
    /* The app bar has a viewer-tools slot; adoptViewerTools() moves this row
       there so the switches never cover the code or the minimap. */
    if (ctx.editable) box.appendChild(editorToolbar(ctx));
    editor.addAction({
      id: 'folio-copy-all',
      label: '复制全文',
      /* No keybinding on purpose. Binding Ctrl/⌘+C here replaced Monaco's own
         "copy the selection" with "copy the whole file", so selecting a line
         and pressing Ctrl+C copied everything. The action stays available in
         the editor's right-click menu and as the toolbar button. */
      run: async () => {
        let full = source;
        try { full = await (await ctx.blob()).text(); } catch (err) { /* loaded source */ }
        await copyText(full);
        ctx.notify('已复制到剪贴板', 'ok');
      }
    });
    if (ctx.editable) editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => { ctx.save(); });
    return () => {
      if (editor.__folioObserver) editor.__folioObserver.disconnect();
      if (liveEditor === editor) liveEditor = null;
      editor.dispose();
      box.remove();
    };
  } catch (err) {
    console.warn('Monaco 不可用，退回高亮文本', err);
    panel.querySelectorAll('.monaco-editor').forEach(node => node.remove());
  }

  panel.innerHTML = '';
  const scroll = shell('code-scroll');
  const gutter = shell('code-gutter');
  gutter.innerHTML = source.split('\n').map((_, i) => '<span>' + (i + 1) + '</span>').join('');
  const pre = document.createElement('pre');
  pre.className = 'code-pre';
  const code = document.createElement('code');
  code.innerHTML = highlightText(source, language);
  pre.appendChild(code);
  scroll.append(gutter, pre);
  panel.appendChild(scroll);
  el.appendChild(box);
  return () => box.remove();
}

/* Floating switches at the top-right of the editor: wrap, bold, save. */
function editorToolbar(ctx) {
  const bar = shell('editor-tools');
  bar.setAttribute('data-viewer-tools', 'editor');
  const cfg = () => viewerSettings('editor');
  const syncers = [];
  const toggle = (key, icon, label) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'editor-tools__btn';
    button.title = label;
    button.innerHTML = '<span class="material-symbols-outlined">' + icon + '</span>';
    const sync = () => button.classList.toggle('is-on', key === 'fontWeight' ? cfg().fontWeight === 'bold' : !!cfg()[key]);
    button.addEventListener('click', () => {
      const current = key === 'fontWeight' ? cfg().fontWeight === 'bold' : !!cfg()[key];
      ctx.setSetting('editor', key, key === 'fontWeight' ? (current ? 'normal' : 'bold') : !current);
      sync();
    });
    sync();
    syncers.push(sync);
    return button;
  };
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'editor-tools__btn editor-tools__btn--save';
  save.title = '保存（Ctrl/⌘ + S）';
  save.innerHTML = '<span class="material-symbols-outlined">save</span><span class="editor-tools__text">保存</span>';
  save.addEventListener('click', () => ctx.save());
  const syncSave = () => save.classList.toggle('is-dirty', !!ctx.isDirty());
  syncSave();
  bar.append(
    toggle('wordWrap', 'wrap_text', '自动换行'),
    toggle('fontWeight', 'format_bold', '字体加粗'),
    toggle('minimap', 'map', '显示缩略图'),
    toggle('lineNumbers', 'format_list_numbered', '显示行号'),
    save
  );
  /* Settings panel changes and typing both refresh the switches. */
  const refresh = () => { syncers.forEach(fn => fn()); syncSave(); };
  window.addEventListener('folio:settings', refresh);
  window.addEventListener('folio:edits', refresh);
  ctx.onCleanup(() => {
    window.removeEventListener('folio:settings', refresh);
    window.removeEventListener('folio:edits', refresh);
  });
  return bar;
}

function monacoLanguage(monaco, language, ext) {
  if (!language) return 'plaintext';
  const aliases = { shell: 'shell', bat: 'bat', xml: 'html', html: 'html' };
  const id = aliases[language] || language;
  return monaco.languages.getLanguages().some(l => l.id === id) ? id : 'plaintext';
}

export function highlightText(code, language) {
  if (!window.hljs) return escapeHtml(code);
  try { return window.hljs.highlight(code, { language: language || 'plaintext', ignoreIllegals: true }).value; }
  catch (err) { return escapeHtml(code); }
}

export function codeViewer() {
  return {
    id: 'code', name: '代码', icon: 'code',
    description: 'Monaco 编辑器：行号、缩略图、Ctrl/⌘ + 滚轮缩放',
    // Text files can be read here too, so they get a second choice in the viewer switcher.
    /* Every text file opens here by default; the plain viewer is the second choice. */
    extensions: CODE_EXT.concat(PLAIN_EXT), priority: 60,
    match: entry => {
      const name = String(entry.name || '').toLowerCase();
      if (isBinaryName(name)) return false;
      if (SPECIAL_CODE.includes(name) || SPECIAL_TEXT.includes(name) || name === 'makefile' || name === 'dockerfile') return true;
      const ext = extOf(name);
      if (CODE_EXT.includes(ext) || PLAIN_EXT.includes(ext)) return true;
      /* Unknown extension with no type information: still text, so Monaco handles it. */
      return isProbablyText(entry.type);
    },
    fullscreen: true,
    mount: mountCode,
    settings: {
      /* Explicit id: the code viewer's group is shared with text previews and
         is read as "editor" by applySettings / the settings panel. */
      id: 'editor',
      title: '代码 / 文本（Monaco）', icon: 'code', order: 10,
      defaults: {
        fontFamily: FONT_CHOICES[0].value,
        fontSize: 13,
        lineHeight: 22,
        fontWeight: 'normal',
        lineNumbers: true,
        minimap: true,
        wordWrap: false,
        smoothScrolling: true,
        ligatures: false
      },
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
    }
  };
}

