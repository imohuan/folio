/* Folio plugin — SQLite / database browser, loaded only when a database opens. */
(function () {
  'use strict';
  if (!window.Folio || !window.Folio.viewers) return;

  const DB_EXT = ['db', 'sqlite', 'sqlite3', 'db3', 's3db', 'sl3', 'jdbc'];
  const DUCK_EXT = ['duckdb', 'parquet', 'arrow', 'feather'];
  const SQL_JS = 'https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.js';
  const SQL_WASM = 'https://cdn.jsdelivr.net/npm/sql.js@1.10.3/dist/sql-wasm.wasm';
  let sqlPromise = null;

  function loadSqlJs() {
    if (window.initSqlJs) return Promise.resolve(window.initSqlJs);
    if (!sqlPromise) {
      const amd = window.define;
      window.define = undefined;
      sqlPromise = Folio.loadScript(SQL_JS).finally(() => { window.define = amd; }).then(() => {
        if (!window.initSqlJs) throw new Error('sql.js 没有加载成功');
        return window.initSqlJs;
      });
    }
    return sqlPromise;
  }

  function isDatabase(file) {
    const ext = Folio.utils.extOf(file.name);
    return DB_EXT.includes(ext) || (file.type && /sqlite/i.test(file.type));
  }

  function isDuckFile(file) {
    return DUCK_EXT.includes(Folio.utils.extOf(file.name));
  }

  function normalizeRows(rows) {
    return rows.map((row) => {
      const out = {};
      Object.keys(row).forEach((key) => {
        const value = row[key];
        if (value instanceof Uint8Array) out[key] = 'BLOB (' + value.length + ' B)';
        else if (value === null) out[key] = 'NULL';
        else out[key] = String(value);
      });
      return out;
    });
  }

  function tableHtml(name, columns, rows, total) {
    const esc = Folio.utils.escapeHtml;
    const head = columns.map(col => '<th>' + esc(col) + '</th>').join('');
    const body = rows.map((row) => {
      const cells = columns.map((col) => {
        const value = row[col] == null ? '' : row[col];
        const numeric = value !== '' && !isNaN(Number(value)) && value !== 'NULL';
        return '<td class="' + (numeric ? 'is-num' : '') + '">' + esc(value) + '</td>';
      }).join('');
      return '<tr>' + cells + '</tr>';
    }).join('');
    return '<div class="db-table-block"><div class="db-table-block__head"><h3>' + esc(name) + '</h3>' +
      '<span>' + total + ' 行 · ' + columns.length + ' 列</span></div>' +
      '<div class="data-table-wrap"><table class="data-table"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table></div></div>';
  }

  Folio.viewers.register({
    id: 'database',
    name: '数据库（SQLite）',
    icon: 'database',
    description: '点击才加载 sql.js，离线查看表结构与数据',
    extensions: DB_EXT,
    mimes: ['application/vnd.sqlite3', 'application/x-sqlite3'],
    priority: 88,
    plugin: true,
    fullscreen: true,
    match: isDatabase,
    settings: {
      title: '数据库（SQLite）',
      icon: 'database',
      order: 80,
      defaults: { rowLimit: 500, showSchema: true },
      fields: [
        { key: 'rowLimit', label: '每张表最多显示', type: 'range', min: 50, max: 2000, step: 50, unit: '行' },
        { key: 'showSchema', label: '显示建表 SQL', type: 'switch' }
      ]
    },
    async mount(el, ctx) {
      const cfg = (window.FolioSettings && FolioSettings.viewerSettings('database')) || {};
      const rowLimit = Math.max(10, Number(cfg.rowLimit) || 500);
      const root = document.createElement('div');
      root.className = 'db-viewer';
      root.innerHTML = '<div class="db-loading"><span class="material-symbols-outlined">database</span>' +
        '<div><strong>首次打开数据库，正在载入 sql.js…</strong><small>约 1 MB，之后从缓存读取</small></div></div>';
      el.appendChild(root);

      let db = null;
      try {
        const [initializer, blob] = await Promise.all([
          loadSqlJs(),
          (async () => {
            if (ctx.file.file) return ctx.file.file;
            if (ctx.file.handle) return ctx.file.handle.getFile();
            return new Blob([await ctx.blob()]);
          })()
        ]);
        const SQL = await initializer({ locateFile: () => SQL_WASM });
        db = new SQL.Database(new Uint8Array(await blob.arrayBuffer()));
        render();
      } catch (err) {
        root.innerHTML = '<div class="db-error"><span class="material-symbols-outlined">error</span>' +
          '<h3>数据库打不开</h3><p>' + Folio.utils.escapeHtml(err.message || String(err)) + '</p>' +
          '<button class="btn btn--ghost btn--small" data-act="download">下载文件</button></div>';
        const button = root.querySelector('[data-act="download"]');
        if (button) button.addEventListener('click', () => ctx.download());
        return () => root.remove();
      }

      function query(sql) {
        const result = db.exec(sql);
        if (!result.length) return { columns: [], rows: [] };
        const first = result[0];
        return {
          columns: first.columns,
          rows: first.values.map(values => {
            const row = {};
            first.columns.forEach((column, index) => { row[column] = values[index]; });
            return row;
          })
        };
      }

      function render() {
        const tables = query("SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
        const names = tables.rows.map(row => row.name);
        const views = query("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name").rows.map(row => row.name);
        root.innerHTML = '';

        const head = document.createElement('div');
        head.className = 'db-head';
        head.innerHTML = '<div><div class="eyebrow">DATABASE</div><h2>' + Folio.utils.escapeHtml(ctx.file.name) + '</h2>' +
          '<p>' + Folio.utils.formatSize(ctx.file.size) + ' · ' + names.length + ' 张表' + (views.length ? ' · ' + views.length + ' 个视图' : '') + '</p></div>';
        const picker = createPicker(names);
        head.appendChild(picker.node);
        root.appendChild(head);
        if (window.FolioInfoChip) {
          const chip = window.FolioInfoChip.createInfoChip([
            { icon: 'database', label: ctx.file.name },
            { label: Folio.utils.formatSize(ctx.file.size) },
            { icon: 'table_chart', label: names.length + ' 张表' },
            { label: views.length + ' 个视图' }
          ]);
          chip.classList.add('db-info');
          head.appendChild(chip);
        }

        const overview = document.createElement('div');
        overview.className = 'db-overview';
        overview.innerHTML = '<div class="db-overview__stats"><div><span>表</span><strong>' + names.length + '</strong></div>' +
          '<div><span>视图</span><strong>' + views.length + '</strong></div>' +
          '<div><span>大小</span><strong>' + Folio.utils.formatSize(ctx.file.size) + '</strong></div></div>' +
          '<div class="db-table-list">' + (names.length ? names.map(name => {
            const info = query('SELECT COUNT(*) AS count FROM "' + name.replace(/"/g, '""') + '"');
            const count = info.rows.length ? info.rows[0].count : 0;
            const cols = query('PRAGMA table_info("' + name.replace(/"/g, '""') + '")');
            return '<button type="button" class="db-table-card" data-table="' + Folio.utils.escapeHtml(name) + '">' +
              '<span class="material-symbols-outlined">table_chart</span><span class="db-table-card__name">' + Folio.utils.escapeHtml(name) + '</span>' +
              '<span class="db-table-card__meta">' + count + ' 行 · ' + cols.rows.length + ' 列</span></button>';
          }).join('') : '<p class="db-empty">这个数据库里没有用户表。</p>') + '</div></div>';
        root.appendChild(overview);

        const schema = document.createElement('details');
        schema.className = 'db-schema';
        if (cfg.showSchema === false) schema.hidden = true;
        schema.innerHTML = '<summary>查看建表 SQL</summary><pre>' +
          Folio.utils.escapeHtml(tables.rows.map(row => row.sql).filter(Boolean).join('\n\n')) + '</pre>';
        root.appendChild(schema);

        const result = document.createElement('div');
        result.className = 'db-result';
        root.appendChild(result);
        root.appendChild(createSqlRunner());

        const showTable = (name) => {
          if (!name) { result.innerHTML = ''; return; }
          const safe = name.replace(/"/g, '""');
          const data = query('SELECT * FROM "' + safe + '" LIMIT ' + rowLimit);
          const columns = data.columns;
          const rows = normalizeRows(data.rows);
          const count = query('SELECT COUNT(*) AS count FROM "' + safe + '"');
          const total = count.rows.length ? count.rows[0].count : rows.length;
          result.innerHTML = tableHtml(name, columns, rows, total) +
            (total > rowLimit ? '<p class="db-note">仅显示前 ' + rowLimit + ' 行。</p>' : '') +
            '<button type="button" class="btn btn--ghost btn--tiny db-copy" data-table="' + Folio.utils.escapeHtml(name) + '">复制为 CSV</button>';
          picker.setValue(name);
          result.querySelector('.db-copy').addEventListener('click', () => {
            const csv = [columns.join(',')].concat(rows.map(row => columns.map(col => '"' + String(row[col] == null ? '' : row[col]).replace(/"/g, '""') + '"').join(','))).join('\n');
            Folio.utils.copy(csv).then(() => ctx.notify('已复制 ' + name + ' 的 CSV', 'ok'));
          });
        };
        picker.node.addEventListener('folio:pick', (event) => showTable(event.detail.value));
        root.querySelectorAll('.db-table-card').forEach((card) => {
          card.addEventListener('click', () => showTable(card.getAttribute('data-table')));
        });
        if (names.length) showTable(names[0]);

        function createSqlRunner() {
          const wrap = document.createElement('section');
          wrap.className = 'db-sql';
          wrap.innerHTML = '<div class="db-sql__head"><span>执行 SQL</span>' +
            '<span class="db-sql__hint">Ctrl/⌘ + Enter 运行 · 只读演示，修改不会写回原文件</span></div>' +
            '<textarea class="db-sql__input" spellcheck="false" rows="4" placeholder="SELECT * FROM books LIMIT 20;"></textarea>' +
            '<div class="db-sql__actions">' +
            '<button type="button" class="db-sql__example"><span class="material-symbols-outlined icon-13">lightbulb</span>示例查询</button>' +
            '<button type="button" class="btn btn--ink btn--small db-sql__run"><span class="material-symbols-outlined icon-14">play_arrow</span>运行</button>' +
            '<span class="db-sql__status"></span></div>' +
            '<div class="db-sql__out"></div>';
          const input = wrap.querySelector('.db-sql__input');
          const run = wrap.querySelector('.db-sql__run');
          const status = wrap.querySelector('.db-sql__status');
          const out = wrap.querySelector('.db-sql__out');
          const example = wrap.querySelector('.db-sql__example');

          const EXAMPLES = [
            ['全部书籍', "SELECT * FROM books LIMIT 20;"],
            ['按状态统计', "SELECT status, COUNT(*) AS count FROM books GROUP BY status;"],
            ['每本书的笔记数', "SELECT b.title, COUNT(n.id) AS notes FROM books b LEFT JOIN notes n ON n.book_id = b.id GROUP BY b.id;"]
          ];
          example.addEventListener('click', (event) => {
            event.stopPropagation();
            const rect = example.getBoundingClientRect();
            window.FolioDbMenu.openMenu(rect, EXAMPLES.map(item => item[0]), '', (label) => {
              const picked = EXAMPLES.find(item => item[0] === label);
              if (!picked) return;
              input.value = picked[1];
              input.focus();
            }, { label: '示例查询', icon: 'lightbulb' });
          });

          const execute = () => {
            const sql = input.value.trim();
            if (!sql) return;
            status.textContent = '';
            const started = performance.now();
            try {
              const results = db.exec(sql);
              const ms = Math.round(performance.now() - started);
              if (!results.length) {
                status.textContent = '已执行，无返回行';
                out.innerHTML = '';
                return;
              }
              out.innerHTML = results.map((res, index) => {
                const rows = res.values.map((values) => {
                  const row = {};
                  res.columns.forEach((column, i) => { row[column] = values[i]; });
                  return row;
                });
                return tableHtml('结果 ' + (index + 1), res.columns, normalizeRows(rows), rows.length);
              }).join('');
              status.textContent = results.reduce((sum, res) => sum + res.values.length, 0) + ' 行 · ' + ms + ' ms';
            } catch (err) {
              status.textContent = '';
              out.innerHTML = '<div class="db-sql__error"><span class="material-symbols-outlined">error</span>' +
                Folio.utils.escapeHtml(err.message || String(err)) + '</div>';
            }
          };
          run.addEventListener('click', execute);
          input.addEventListener('keydown', (event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') { event.preventDefault(); execute(); }
          });
          return wrap;
        }

        function createPicker(options) {
          const wrap = document.createElement('div');
          wrap.className = 'db-picker';
          const label = document.createElement('button');
          label.type = 'button';
          label.className = 'db-picker__value';
          let current = '';
          const setValue = (value) => {
            current = value || '';
          label.innerHTML = '<span class="material-symbols-outlined icon-13">table_chart</span>' +
              '<span class="db-picker__label">' + Folio.utils.escapeHtml(current || '选择表查看') + '</span>' +
              '<span class="material-symbols-outlined icon-12">expand_more</span>';
          };
          setValue('');
          label.addEventListener('click', (event) => {
            event.stopPropagation();
            const rect = label.getBoundingClientRect();
            window.FolioDbMenu.openMenu(rect, options, current, (value) => {
              setValue(value);
              wrap.dispatchEvent(new CustomEvent('folio:pick', { detail: { value } }));
            });
          });
          wrap.appendChild(label);
          return { node: wrap, setValue };
        }
      }

      /* No download action here: the app bar already has the single download
         button for every file type, so a second one would be a duplicate. */
      return () => { try { if (db) db.close(); } catch (err) { /* ignore */ } root.remove(); };
    }
  });
})();
