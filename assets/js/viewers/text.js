import { formatSize, shell, copyText, PLAIN_EXT, SPECIAL_TEXT } from '../core.js';

export async function mountText(el, ctx) {
  const source = await ctx.text({ maxBytes: 2 * 1024 * 1024 });
  const root = shell('plain-viewer');
  const meta = shell('plain-meta');
  meta.innerHTML = '<span class="material-symbols-outlined icon-13">subject</span><span>' + ctx.file.name + '</span>' +
    '<span class="dot">·</span><span>' + formatSize(ctx.file.size) + '</span>' +
    '<span class="dot">·</span><span>' + source.split('\n').length + ' 行</span>' +
    (ctx.truncated ? '<span class="dot">·</span><span class="warn-inline">仅显示前 2 MB</span>' : '');
  const pre = document.createElement('pre');
  pre.textContent = source;
  root.append(meta, pre);
  el.appendChild(root);
  ctx.action({
    id: 'copy', label: '复制文本', icon: 'content_copy',
    run: async () => {
      let full = source;
      try { full = await (await ctx.blob()).text(); } catch (err) { /* preview only */ }
      return copyText(full).then(() => ctx.notify('已复制', 'ok')).catch(() => ctx.notify('复制失败', 'error'));
    }
  });
  return () => root.remove();
}

export function textViewer() {
  return {
    id: 'text', name: '纯文本', icon: 'subject',
    description: '保留原始换行，适合日志与说明文件',
    extensions: PLAIN_EXT, mimes: ['text/plain'], priority: 50,
    match: entry => SPECIAL_TEXT.includes(String(entry.name || '').toLowerCase()),
    mount: mountText
  };
}
