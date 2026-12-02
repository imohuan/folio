import { extOf, escapeHtml, iconForName, shell } from '../core.js';

export function mountUnsupported(el, ctx) {
  if (ctx.file && ctx.file.handle) {
    const loading = shell('viewer-loading');
    loading.innerHTML = '<div class="skeleton skeleton--title"></div><div class="skeleton" style="width:90%"></div><div class="skeleton" style="width:70%"></div>';
    el.appendChild(loading);
    return () => loading.remove();
  }
  const root = shell('unsupported');
  root.innerHTML = '<div class="unsupported__icon"><span class="material-symbols-outlined">' + iconForName(ctx.file.name, false) + '</span></div>' +
    '<h2>还没有能打开 ' + escapeHtml(ctx.file.name) + ' 的查看器</h2>' +
    '<p>这是一个 <code>.' + escapeHtml(extOf(ctx.file.name) || 'unknown') + '</code> 文件。可以先用文本方式看看内容，或者安装一个扩展查看器。</p>' +
    '<div class="unsupported__actions">' +
    '<button type="button" class="btn btn--ghost btn--small" data-act="text"><span class="material-symbols-outlined icon-14">subject</span>按文本预览</button>' +
    '<button type="button" class="btn btn--ghost btn--small" data-act="plugins"><span class="material-symbols-outlined icon-14">extension</span>安装查看器</button>' +
    '<button type="button" class="btn btn--ink btn--small" data-act="download"><span class="material-symbols-outlined icon-14">download</span>下载文件</button>' +
    '</div>';
  el.appendChild(root);
  root.querySelector('[data-act="text"]').addEventListener('click', () => ctx.openAsText());
  root.querySelector('[data-act="plugins"]').addEventListener('click', () => ctx.plugins());
  root.querySelector('[data-act="download"]').addEventListener('click', () => ctx.download());
  return () => root.remove();
}

export function fallbackViewer() {
  return { id: 'fallback', name: '未识别格式', icon: 'help', description: '文本预览、下载与插件入口', priority: -999, match: () => true, mount: mountUnsupported };
}
