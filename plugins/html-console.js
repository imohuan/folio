/* Folio plugin helper — the log drawer under an HTML preview.

   The previewed page runs in an iframe, so its console output never reaches
   the app's own DevTools. The bridge inside html-assets.js forwards each entry
   here; this file only renders them and keeps the list small. */
(function () {
  'use strict';

  var MAX_ROWS = 400;
  var LABEL = { log: 'LOG', info: 'INFO', warn: 'WARN', error: 'ERROR', debug: 'DEBUG' };
  var ICON = { log: 'chevron_right', info: 'info', warn: 'warning', error: 'error', debug: 'bug_report' };

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function stamp() {
    var now = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    return pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds());
  }

  function createConsolePanel(options) {
    var opts = options || {};
    var root = el('div', 'html-console');
    var head = el('div', 'html-console__head');
    var title = el('div', 'html-console__title');
    title.innerHTML = '<span class="material-symbols-outlined">terminal</span><span>控制台</span>';
    var summary = el('span', 'html-console__summary');
    title.appendChild(summary);

    var actions = el('div', 'html-console__actions');
    var count = 0;
    var errors = 0;
    var filter = 'all';

    var filterButton = el('button', 'html-console__chip');
    filterButton.type = 'button';
    filterButton.title = '只看错误';
    filterButton.innerHTML = '<span class="material-symbols-outlined">bug_report</span><span>全部</span>';
    var clearButton = el('button', 'html-console__chip');
    clearButton.type = 'button';
    clearButton.title = '清空日志';
    clearButton.innerHTML = '<span class="material-symbols-outlined">delete_sweep</span><span>清空</span>';
    var closeButton = el('button', 'html-console__chip');
    closeButton.type = 'button';
    closeButton.title = '收起控制台';
    closeButton.innerHTML = '<span class="material-symbols-outlined">expand_more</span>';
    actions.append(filterButton, clearButton, closeButton);
    head.append(title, actions);

    var body = el('div', 'html-console__body');
    var empty = el('p', 'html-console__empty');
    empty.textContent = '页面还没有输出。console.log、报错和加载失败的资源都会出现在这里。';
    body.appendChild(empty);

    root.append(head, body);

    function updateSummary() {
      summary.textContent = errors
        ? count + ' 条 · ' + errors + ' 个错误'
        : count ? count + ' 条' : '';
      root.classList.toggle('has-errors', errors > 0);
      if (opts.onCount) opts.onCount({ count: count, errors: errors });
    }

    function add(entry) {
      var item = entry || {};
      var level = LABEL[item.level] ? item.level : 'log';
      var row = el('div', 'html-console__row is-' + level);
      row.dataset.level = level;

      var icon = el('span', 'material-symbols-outlined html-console__icon');
      icon.textContent = ICON[level];
      var time = el('span', 'html-console__time');
      time.textContent = item.time || stamp();
      var tag = el('span', 'html-console__level');
      tag.textContent = LABEL[level];
      var msg = el('span', 'html-console__msg');
      msg.textContent = String(item.message == null ? '' : item.message);
      if (item.detail) {
        var detail = el('span', 'html-console__detail');
        detail.textContent = String(item.detail);
        msg.appendChild(detail);
      }
      row.append(icon, time, tag, msg);
      if (filter === 'errors' && level !== 'error') row.classList.add('is-filtered');

      if (empty.parentNode) empty.remove();
      body.appendChild(row);
      count++;
      if (level === 'error') errors++;
      while (body.children.length > MAX_ROWS) body.removeChild(body.firstChild);
      if (opts.autoScroll !== false) body.scrollTop = body.scrollHeight;
      updateSummary();
      return row;
    }

    function rerender() {
      Array.prototype.forEach.call(body.children, function (row) {
        if (!row.dataset || !row.dataset.level) return;
        row.classList.toggle('is-filtered', filter === 'errors' && row.dataset.level !== 'error');
      });
    }

    clearButton.addEventListener('click', function () {
      body.innerHTML = '';
      body.appendChild(empty);
      count = 0;
      errors = 0;
      updateSummary();
    });

    filterButton.addEventListener('click', function () {
      filter = filter === 'all' ? 'errors' : 'all';
      filterButton.querySelector('span:last-child').textContent = filter === 'all' ? '全部' : '只看错误';
      filterButton.classList.toggle('is-on', filter === 'errors');
      rerender();
    });

    var open = false;
    function setOpen(next) {
      open = !!next;
      root.classList.toggle('is-open', open);
      if (open) body.scrollTop = body.scrollHeight;
      if (opts.onOpen) opts.onOpen(open);
    }
    closeButton.addEventListener('click', function () { setOpen(false); });

    updateSummary();

    return {
      root: root,
      add: add,
      clear: function () { clearButton.click(); },
      setOpen: setOpen,
      get open() { return open; },
      get counts() { return { count: count, errors: errors }; },
      markStale: function () {
        var note = el('div', 'html-console__row is-info');
        note.dataset.level = 'info';
        var icon = el('span', 'material-symbols-outlined html-console__icon');
        icon.textContent = 'refresh';
        var msg = el('span', 'html-console__msg');
        msg.textContent = '页面已重新载入，下面的日志来自新的一次加载。';
        note.append(icon, msg);
        if (empty.parentNode) empty.remove();
        body.appendChild(note);
        body.scrollTop = body.scrollHeight;
      }
    };
  }

  window.FolioHtmlConsole = { createConsolePanel: createConsolePanel };
})();
