/* Folio plugin — CSV / TSV table viewer. */
(function () {
  'use strict';

  if (!window.Folio || !window.Folio.viewers) {
    console.warn('[folio] Folio runtime not found');
    return;
  }

  function splitRow(line, delimiter) {
    const cells = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') quoted = false;
        else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delimiter) { cells.push(cell); cell = ''; }
      else cell += ch;
    }
    cells.push(cell);
    return cells;
  }

  function parseTable(text, delimiter) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n').filter(line => line.trim() !== '');
    return lines.map(line => splitRow(line, delimiter));
  }

  const CSV_SETTINGS = {
    title: 'CSV 表格',
    icon: 'table_chart',
    order: 60,
    defaults: { stickyHeader: true, zebra: false, numberAlign: true },
    fields: [
      { key: 'stickyHeader', label: '表头固定在顶部', type: 'switch' },
      { key: 'zebra', label: '隔行底色', type: 'switch' },
      { key: 'numberAlign', label: '数字右对齐', type: 'switch' }
    ]
  };

  Folio.viewers.register({
    id: 'csv',
    name: 'CSV 表格',
    icon: 'table_chart',
    description: '表格预览，支持 .csv 与 .tsv',
    extensions: ['csv', 'tsv'],
    priority: 78,
    plugin: true,
    fullscreen: true,
    /* The settings panel reads this; the plugin owns its own options. */
    settings: CSV_SETTINGS,
    async mount(el, ctx) {
      const cfg = (FolioSettings.viewerSettings && FolioSettings.viewerSettings('csv')) || {};
      const text = await ctx.text({ maxBytes: 8 * 1024 * 1024 });
      const delimiter = ctx.path.toLowerCase().endsWith('.tsv') ? '\t' : ',';
      const rows = parseTable(text, delimiter);
      if (!rows.length) throw new Error('这张表是空的');
      const header = rows[0];
      const body = rows.slice(1);

      const wrap = document.createElement('div');
      wrap.className = 'table-viewer';
      const head = document.createElement('div');
      head.className = 'table-head';
      head.innerHTML = '<div><h2>' + Folio.utils.escapeHtml(ctx.file.name) + '</h2>' +
        '<p>' + body.length + ' 行 · ' + header.length + ' 列' + (ctx.truncated ? ' · 已截断' : '') + '</p></div>';
      if (window.FolioInfoChip) {
        head.appendChild(window.FolioInfoChip.createInfoChip([
          { icon: 'table_chart', label: Folio.utils.formatSize(ctx.file.size) },
          { label: body.length + ' 行' },
          { label: header.length + ' 列' }
        ]));
      }
      const count = document.createElement('span');
      count.className = 'mono-dim';
      count.textContent = 'CSV VIEWER';
      head.appendChild(count);

      const scroller = document.createElement('div');
      scroller.className = 'data-table-wrap';
      scroller.classList.toggle('is-sticky-off', cfg.stickyHeader === false);
      const table = document.createElement('table');
      table.className = 'data-table' + (cfg.zebra ? ' is-zebra' : '');
      const thead = document.createElement('thead');
      const headRow = document.createElement('tr');
      header.forEach((cell) => {
        const th = document.createElement('th');
        th.textContent = cell || ' ';
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      const tbody = document.createElement('tbody');
      body.forEach((row) => {
        const tr = document.createElement('tr');
        header.forEach((_, index) => {
          const td = document.createElement('td');
          const value = row[index] == null ? '' : row[index];
          td.textContent = value;
          if (cfg.numberAlign !== false && value !== '' && !isNaN(Number(value))) td.className = 'is-num';
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      table.append(thead, tbody);
      scroller.appendChild(table);
      wrap.append(head, scroller);
      el.appendChild(wrap);

      ctx.action({
        id: 'csv-copy', label: '复制 CSV', icon: 'content_copy',
        run: function () {
          navigator.clipboard.writeText(text).then(function () { ctx.notify('CSV 已复制', 'ok'); })
            .catch(function () { ctx.notify('复制失败', 'error'); });
        }
      });
      return function () { wrap.remove(); };
    }
  });
})();
