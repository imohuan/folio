import { escapeHtml, slugify, shell, copyText } from '../core.js';

export function mountMarkdown(el, ctx) {
  if (!window.marked || !window.DOMPurify) throw new Error('Markdown 渲染库未载入，请检查网络。');
  return ctx.text({ maxBytes: 6 * 1024 * 1024 }).then(async (source) => {
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
    if (frontmatter) source = source.slice(frontmatter[0].length);

    const wrap = shell('markdown-wrap');
    const article = document.createElement('article');
    article.className = 'markdown-body';
    article.innerHTML = window.DOMPurify.sanitize(window.marked.parse(source, { gfm: true, breaks: false }), { ADD_ATTR: ['target', 'rel'] });
    wrap.appendChild(article);
    el.appendChild(wrap);

    if (ctx.truncated) {
      const note = shell('markdown-truncated');
      note.innerHTML = '<span class="material-symbols-outlined">info</span><span>文件较大，仅渲染了开头部分。下载原文件可查看全文。</span>';
      wrap.appendChild(note);
    }

    const used = new Set();
    const outline = [];
    article.querySelectorAll('h1, h2, h3, h4').forEach((heading) => {
      const text = heading.textContent.trim();
      const id = slugify(text, used);
      heading.id = id;
      outline.push({ id, text, level: Number(heading.tagName.slice(1)) });
      const anchor = document.createElement('a');
      anchor.className = 'anchor';
      anchor.href = '#' + id;
      anchor.textContent = '#';
      anchor.addEventListener('click', (event) => { event.preventDefault(); ctx.scrollTo(id); });
      heading.appendChild(anchor);
    });
    ctx.setOutline(outline);

    article.querySelectorAll('pre').forEach((pre) => {
      const codeEl = pre.querySelector('code');
      if (!codeEl) return;
      const langClass = Array.from(codeEl.classList).find(c => c.startsWith('language-'));
      const lang = langClass ? langClass.slice(9) : '';
      if (window.hljs) { try { window.hljs.highlightElement(codeEl); } catch (err) { /* ignore */ } }
      const box = shell('md-code-block');
      const head = shell('md-code-head');
      head.innerHTML = '<span class="md-code-lang">' + escapeHtml(lang || 'text') + '</span>';
      head.appendChild(makeCopyButton(codeEl.textContent, ctx, '复制', 'code'));
      pre.parentNode.insertBefore(box, pre);
      box.append(head, pre);
    });

    article.querySelectorAll('table').forEach((table) => {
      if (table.parentElement && table.parentElement.classList.contains('table-wrap')) return;
      const wrapTable = shell('table-wrap');
      table.parentNode.insertBefore(wrapTable, table);
      wrapTable.appendChild(table);
    });
    article.querySelectorAll('input[type="checkbox"]').forEach(input => { input.disabled = true; });

    for (const img of Array.from(article.querySelectorAll('img'))) {
      const src = img.getAttribute('src') || '';
      const target = ctx.linkPath(src);
      img.removeAttribute('src');
      if (!src) continue;
      img.loading = 'lazy';
      if (target) {
        img.style.cursor = 'zoom-in';
        img.title = '点击打开图片预览';
        img.addEventListener('click', () => ctx.open(target));
      }
      const url = await ctx.asset(src);
      if (url) img.src = url;
      else { img.alt = (img.alt || '') + '（找不到图片）'; img.style.opacity = '.45'; }
    }


    article.querySelectorAll('a').forEach((link) => {
      const href = link.getAttribute('href') || '';
      if (!href) return;
      if (/^(https?:)?\/\//i.test(href) || /^mailto:/i.test(href)) {
        link.target = '_blank'; link.rel = 'noopener noreferrer'; return;
      }
      if (href.startsWith('#')) {
        link.addEventListener('click', (event) => { event.preventDefault(); ctx.scrollTo(href.slice(1)); });
        return;
      }
      const target = ctx.linkPath(href);
      if (target) {
        link.href = '#';
        link.addEventListener('click', (event) => { event.preventDefault(); ctx.open(target); });
      }
    });
    return () => wrap.remove();
  });
}

function makeCopyButton(text, ctx, label, id) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'text-btn';
  button.innerHTML = '<span class="material-symbols-outlined">content_copy</span>' + label;
  button.addEventListener('click', () => {
    copyText(text).then(() => {
      ctx.notify('代码已复制', 'ok');
      button.innerHTML = '<span class="material-symbols-outlined">check</span>已复制';
      setTimeout(() => { button.innerHTML = '<span class="material-symbols-outlined">content_copy</span>' + label; }, 1600);
    }).catch(() => ctx.notify('复制失败', 'error'));
  });
  return button;
}
