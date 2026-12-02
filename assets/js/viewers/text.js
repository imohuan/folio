import { formatSize, shell, copyText, PLAIN_EXT, SPECIAL_TEXT, isProbablyText, isBinaryName } from '../core.js';

export async function mountText(el, ctx) {
  const source = await ctx.text({ maxBytes: 2 * 1024 * 1024 });
  /* Some binary formats still decode to text; refuse instead of printing noise. */
  if (looksBinary(source)) {
    throw new Error('这个文件看起来是二进制内容，不能用文本预览。');
  }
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

/* Heuristic for "this decoded to text, but isn't text". */
function looksBinary(text) {
  const sample = text.slice(0, 4000);
  if (!sample) return false;
  let control = 0;
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i);
    if (code === 0) return true;
    if (code < 9 || (code > 13 && code < 32)) control++;
  }
  return control / sample.length > 0.05;
}

export function textViewer() {
  return {
    id: 'text', name: '纯文本', icon: 'subject',
    description: '保留原始换行；没有专用查看器的文本文件也走这里',
    /* Second choice for every text file: Monaco (code) wins the default. */
    extensions: PLAIN_EXT, mimes: ['text/plain'], priority: 50,
    /* Unknown extensions fall back to text when the file looks like text.
       Known binaries keep the "unsupported" page. */
    match: (entry) => {
      const name = String(entry.name || '').toLowerCase();
      if (SPECIAL_TEXT.includes(name)) return true;
      if (isBinaryName(name)) return false;
      const mime = String(entry.type || '').toLowerCase();
      if (!mime) return true;
      return isProbablyText(mime);
    },
    mount: mountText
  };
}
