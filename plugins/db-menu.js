/* Shared popover menu for the database viewer (avoids native <select>). */
(function () {
  'use strict';

  const escape = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  let openNode = null;

  function close() {
    if (!openNode) return;
    openNode.remove();
    openNode = null;
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
  }

  function onOutside(event) {
    if (openNode && !openNode.contains(event.target)) close();
  }

  function onKey(event) {
    if (event.key === 'Escape') close();
  }

  function openMenu(rect, options, current, onPick, config) {
    const opts = config || {};
    close();
    const menu = document.createElement('div');
    menu.className = 'db-menu';
    const iconName = opts.icon || 'table_chart';
    menu.innerHTML = '<div class="db-menu__label">' + escape(opts.label || '选择表') + '</div>' + options.map((name) =>
      '<button type="button" class="db-menu__item' + (name === current ? ' is-active' : '') + '" data-value="' + escape(name) + '">' +
      '<span class="material-symbols-outlined">' + iconName + '</span><span class="flex-1">' + escape(name) + '</span>' +
      (name === current ? '<span class="material-symbols-outlined">check</span>' : '') + '</button>').join('');
    document.body.appendChild(menu);

    const width = 220;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const below = rect.bottom + 6;
    const height = menu.offsetHeight;
    menu.style.left = left + 'px';
    menu.style.top = (below + height > window.innerHeight - 8 ? rect.top - height - 6 : below) + 'px';
    menu.style.minWidth = width + 'px';

    menu.querySelectorAll('.db-menu__item').forEach((item) => {
      item.addEventListener('click', () => {
        const value = item.getAttribute('data-value');
        close();
        if (typeof onPick === 'function') onPick(value);
      });
    });
    openNode = menu;
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
  }

  window.FolioDbMenu = { openMenu, close };
})();
