/* Right-hand code pane for the SVG viewer. It owns nothing about the preview:
   it renders the annotated lines and reports clicks/hovers upward. */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

export function createSvgCodePanel(handlers) {
  const on = handlers || {};
  const root = el('aside', 'svg-code');
  root.setAttribute('aria-label', 'SVG 代码');

  const head = el('header', 'svg-code__head');
  const title = el('div', 'svg-code__title');
  title.append(el('span', 'svg-code__name', '代码'));
  const meta = el('span', 'svg-code__meta');
  title.appendChild(meta);

  const restore = el('button', 'svg-code__restore');
  restore.type = 'button';
  restore.innerHTML = '<span class="material-symbols-outlined">undo</span>全部恢复';
  restore.hidden = true;
  restore.addEventListener('click', () => { if (on.restoreAll) on.restoreAll(); });

  head.append(title, restore);

  const body = el('div', 'svg-code__body');
  body.tabIndex = 0;
  root.append(head, body);

  /* One delegated listener for all rows: cheap to rebuild on every toggle. */
  body.addEventListener('click', (event) => {
    const row = event.target.closest && event.target.closest('[data-line-id]');
    if (!row) return;
    const id = Number(row.dataset.lineId);
    if (on.toggle) on.toggle(id, event);
  });
  body.addEventListener('mouseover', (event) => {
    const row = event.target.closest && event.target.closest('[data-line-id]');
    if (on.hover) on.hover(row ? Number(row.dataset.lineId) : 0);
  });
  body.addEventListener('mouseleave', () => { if (on.hover) on.hover(0); });
  body.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const row = document.activeElement;
    if (!row || !row.dataset || !row.dataset.lineId) return;
    event.preventDefault();
    if (on.toggle) on.toggle(Number(row.dataset.lineId), event);
  });

  let lastModel = null;
  let lastHidden = new Set();

  const render = () => {
    const scrollTop = body.scrollTop;
    body.innerHTML = '';
    const frag = document.createDocumentFragment();
    (lastModel ? lastModel.lines : []).forEach((line, index) => {
      const row = el('div', 'svg-code__line');
      if (line.commented) row.classList.add('is-commented');
      const number = el('span', 'svg-code__ln', String(index + 1));
      const code = el('span', 'svg-code__lc');
      code.innerHTML = line.html || '&nbsp;';
      /* Inside a <!-- --> block every row maps back to the hidden element, so a
         click anywhere in it restores the whole block. */
      if (line.id) {
        row.dataset.lineId = String(line.id);
        row.setAttribute('role', 'button');
        row.tabIndex = 0;
        const owner = lastModel.byId.get(line.id);
        row.title = line.commented || lastHidden.has(owner)
          ? '点击恢复 ' + owner.nodeName
          : '点击隐藏 ' + owner.nodeName;
        if (lastHidden.has(owner)) row.classList.add('is-hidden');
      }
      row.append(number, code);
      frag.appendChild(row);
    });
    body.appendChild(frag);
    body.scrollTop = scrollTop;

    const count = lastHidden.size;
    meta.textContent = lastModel
      ? lastModel.lines.length + ' 行 · 已隐藏 ' + count + ' 项'
      : '';
    restore.hidden = count === 0;
  };

  return {
    root,
    setModel(model, hiddenSet) {
      lastModel = model;
      lastHidden = hiddenSet || new Set();
      render();
    },
    setHidden(hiddenSet) {
      lastHidden = hiddenSet || new Set();
      render();
    },
    /* Reveal one line after a toggle, so a click never loses your place. */
    scrollToElement(element) {
      if (!lastModel || !element) return;
      const id = lastModel.ids.get(element);
      const row = id ? body.querySelector('[data-line-id="' + id + '"]') : null;
      if (!row) return;
      row.classList.add('is-flash');
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      setTimeout(() => row.classList.remove('is-flash'), 700);
    },
    destroy() { root.remove(); }
  };
}
