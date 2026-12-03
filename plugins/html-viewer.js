/* Folio plugin — HTML page preview.

   The page runs inside a same-origin sandboxed iframe, so its scripts cannot
   touch Folio. Relative paths are resolved against the user's folder (see
   html-assets.js), which makes <img src="cover.png">, <link href="site.css">
   and fetch('data.json') behave like the folder were served by a web server.

   The viewer shows the page only. Its console is a drawer at the bottom: page
   logs, runtime errors and failed resources are mirrored into it, which the
   iframe's own DevTools would otherwise swallow. */
(function () {
  'use strict';

  if (!window.Folio || !window.Folio.viewers) {
    console.warn('[folio] Folio runtime not found');
    return;
  }

  var CHANNEL = 'folio-html-preview';
  var SCRIPT_BASE = (function () {
    var src = document.currentScript && document.currentScript.src;
    return src ? new URL('.', src) : new URL('plugins/', document.baseURI);
  })();
  var loading = { assets: null, console: null, cache: null };

  function ensureScript(name, globalName) {
    if (window[globalName]) return Promise.resolve(window[globalName]);
    if (!loading[name]) {
      loading[name] = Folio.loadScript(new URL(name + '.js', SCRIPT_BASE).href)
        .then(function () {
          if (!window[globalName]) throw new Error(name + '.js 没有注册 ' + globalName);
          return window[globalName];
        })
        .catch(function (err) { loading[name] = null; throw err; });
    }
    return loading[name];
  }

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function iconButton(icon, title, handler) {
    var button = el('button', 'icon-btn');
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.innerHTML = '<span class="material-symbols-outlined">' + icon + '</span>';
    button.addEventListener('click', handler);
    return button;
  }

  var SETTINGS = {
    title: 'HTML 预览',
    icon: 'html',
    order: 62,
    defaults: { allowScripts: true, allowNetwork: true, deviceWidth: 0, scale: 1, consoleOpen: false },
    fields: [
      { key: 'allowScripts', label: '运行页面里的脚本', type: 'switch' },
      { key: 'allowNetwork', label: '允许请求外部网络', type: 'switch' },
      { key: 'deviceWidth', label: '预览宽度', type: 'select', pickLabel: '预览宽度', pickIcon: 'devices',
        options: [
          { label: '跟随面板', value: 0, icon: 'fit_screen' },
          { label: '手机 390px', value: 390, icon: 'smartphone' },
          { label: '平板 820px', value: 820, icon: 'tablet' },
          { label: '桌面 1280px', value: 1280, icon: 'desktop_windows' }
        ] },
      { key: 'consoleOpen', label: '打开时展开控制台', type: 'switch' }
    ]
  };

  Folio.viewers.register({
    id: 'html',
    name: 'HTML 网页',
    icon: 'html',
    description: '在沙箱里运行页面，按文件夹解析相对路径，可查看页面日志',
    extensions: ['html', 'htm', 'xhtml', 'shtml'],
    priority: 86,
    plugin: true,
    fullscreen: true,
    rerenderOnTheme: false,
    settings: SETTINGS,
    async mount(host, ctx) {
      var cfg = (window.FolioSettings && FolioSettings.viewerSettings('html')) || {};
      var source = await ctx.text({ maxBytes: 8 * 1024 * 1024 });
      var assets = await ensureScript('html-assets', 'FolioHtmlAssets');
      var consoleApi = await ensureScript('html-console', 'FolioHtmlConsole');
      var cacheApi = await ensureScript('html-cache', 'FolioHtmlCache');

      var root = el('div', 'html-viewer');
      var stage = el('div', 'html-stage');
      var canvas = el('div', 'html-canvas');
      var frameWrap = el('div', 'html-frame-wrap');
      var frame = document.createElement('iframe');
      frame.className = 'html-frame';
      frame.setAttribute('title', ctx.file.name);
      /* allow-same-origin lets the page read its own blob: assets. The meta CSP
         in the generated document still limits it to local files plus the CDN. */
      frame.setAttribute('sandbox', cfg.allowScripts === false
        ? 'allow-same-origin allow-forms allow-popups allow-modals'
        : 'allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-pointer-lock');
      frame.setAttribute('referrerpolicy', 'no-referrer');
      frameWrap.appendChild(frame);
      /* Drag this bar to change the page width without touching the window. */
      var resizer = el('div', 'html-resizer');
      resizer.setAttribute('title', '拖动调整页面宽度，双击恢复跟随面板');
      frameWrap.appendChild(resizer);
      canvas.appendChild(frameWrap);

      var panel = consoleApi.createConsolePanel({
        autoScroll: true,
        onOpen: function (open) { root.classList.toggle('console-open', open); updateBadge(); }
      });
      stage.append(canvas, panel.root);
      root.appendChild(stage);
      host.appendChild(root);

      var blobUrl = '';
      var buildToken = 0;
      var destroyed = false;
      var badge = null;
      var unread = 0;
      var manifest = null;
      var caching = false;
      var cacheButton = null;

      function updateBadge() {
        if (!badge) return;
        var counts = panel.counts;
        unread = panel.open ? 0 : counts.count;
        badge.textContent = counts.errors ? String(counts.errors) : (unread ? String(unread) : '');
        badge.classList.toggle('is-error', counts.errors > 0);
        badge.classList.toggle('is-hidden', !counts.errors && !unread);
      }

      function reply(id, url) {
        try { frame.contentWindow.postMessage({ channel: CHANNEL, type: 'asset-reply', id: id, url: url }, '*'); }
        catch (err) { /* frame gone */ }
      }

      var onMessage = function (event) {
        if (!frame.contentWindow || event.source !== frame.contentWindow) return;
        var data = event.data;
        if (!data || data.channel !== CHANNEL) return;
        if (data.type === 'asset-request') {
          Promise.resolve()
            .then(function () { return ctx.asset(String(data.path || '')); })
            .then(function (url) { reply(data.id, url || null); })
            .catch(function () { reply(data.id, null); });
          return;
        }
        if (data.type === 'open') {
          var next = ctx.linkPath(String(data.path || ''));
          if (next) ctx.open(next);
          else ctx.notify('文件夹里找不到 ' + data.path, 'info');
          return;
        }
        if (data.type === 'console') {
          panel.add({ level: data.level, message: data.message, detail: data.detail });
          updateBadge();
          /* Never open the console by itself, not even for an error: the badge
             on the toolbar button is enough of a signal, and a drawer that
             appears on its own is disruptive while reading the page. */
        }
      };
      window.addEventListener('message', onMessage);

      /* Two independent controls:
         - width: the page's CSS width. The right-edge handle changes it, which
           is what makes media queries fire when you test responsive layouts.
         - scale: a visual zoom like the browser's. It uses CSS zoom, so the
           page's own layout and media queries stay tied to its CSS width. */
      var MIN_WIDTH = 240;
      var MAX_WIDTH = 3840;
      function storedNumber(key, fallback) {
        try {
          var raw = localStorage.getItem('folio.html.' + key);
          var num = Number(raw);
          return raw !== null && isFinite(num) ? num : fallback;
        } catch (err) { return fallback; }
      }

      var width = storedNumber('deviceWidth', Number(cfg.deviceWidth) || 0);
      var scale = storedNumber('scale', Number(cfg.scale) > 0 ? Number(cfg.scale) : 1);

      var MIN_SCALE = 0.25;
      var MAX_SCALE = 3;

      function available() {
        return Math.max(MIN_WIDTH, canvas.clientWidth - 32);
      }

      function clamp(next) {
        return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, next)));
      }

      function applyWidth(silent) {
        frameWrap.classList.toggle('is-fixed', width > 0);
        if (width > 0) width = clamp(width);
        frameWrap.style.width = width > 0 ? width + 'px' : '';
        if (widthLabel) widthLabel.textContent = width > 0 ? width + 'px' : '自适应';
        /* Never save from here: the settings store remounts the active viewer,
           which would throw away the width the user just set. It is saved when
           the drag ends or a width button is pressed. */
      }

      function applyScale() {
        scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
        frameWrap.style.zoom = scale === 1 ? '' : String(Math.round(scale * 1000) / 1000);
        frameWrap.classList.toggle('is-zoomed', scale !== 1);
        if (scaleLabel) scaleLabel.textContent = Math.round(scale * 100) + '%';
      }

      var saveTimers = {};
      function saveSetting(key, value) {
        /* Written straight to localStorage. Going through ctx.setSetting would
           re-render the active viewer (its settings changed), which resets the
           width the user just chose. */
        try { localStorage.setItem('folio.html.' + key, String(value)); } catch (err) { /* private mode */ }
      }

      /* 20% steps, landing on clean values (100%, 120%, 80%…). */
      function stepScale(direction) {
        var next = Math.round(scale * 100) + direction * 20;
        scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next / 100));
        applyScale();
        saveSetting('scale', scale);
      }

      function resetScale() {
        scale = 1;
        applyScale();
        saveSetting('scale', 1);
      }

      /* Width steps change the CSS width, so media queries fire. */
      function stepWidth(direction) {
        var base = width > 0 ? width : Math.min(available(), 1440);
        if (direction < 0 && width <= 0) width = clamp(base);
        else width = clamp(base * (direction > 0 ? 1.15 : 1 / 1.15));
        applyWidth();
        saveSetting('deviceWidth', width);
      }
      function resetWidth() {
        width = 0;
        applyWidth();
        saveSetting('deviceWidth', 0);
      }

      var dragging = false;
      var dragStartX = 0;
      var dragStartWidth = 0;
      resizer.addEventListener('pointerdown', function (event) {
        event.preventDefault();
        dragging = true;
        dragStartX = event.clientX;
        dragStartWidth = width > 0 ? width : frameWrap.getBoundingClientRect().width / scale;
        resizer.classList.add('is-active');
        root.classList.add('is-resizing');
        if (resizer.setPointerCapture) resizer.setPointerCapture(event.pointerId);
      });
      /* Track on the window. A pointer that leaves the 22px handle (very easy
         when an iframe preview is next to it) must not freeze the drag. */
      function onDragMove(event) {
        if (!dragging) return;
        /* The page is centred, so both edges move: the width changes twice the
           pointer distance, which keeps the handle under the cursor. */
        width = clamp(dragStartWidth + ((event.clientX - dragStartX) * 2) / scale);
        applyWidth(true);
      }
      window.addEventListener('pointermove', onDragMove);
      function endDrag() {
        if (!dragging) return;
        dragging = false;
        resizer.classList.remove('is-active');
        root.classList.remove('is-resizing');
        applyWidth();
        saveSetting('deviceWidth', width);
      }
      /* Listen on the window: a pointer released outside the stage would
         otherwise leave the drag (and the is-resizing state) stuck on. */
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
      resizer.addEventListener('dblclick', resetWidth);
      applyWidth(true);



      async function load() {
        var token = ++buildToken;
        var html;
        try {
          html = await assets.build(source, ctx, {
            allowScripts: cfg.allowScripts !== false,
            allowNetwork: cfg.allowNetwork !== false
          });
        } catch (err) {
          ctx.notify('HTML 解析失败：' + (err.message || err), 'error');
          return;
        }
        if (destroyed || token !== buildToken) return;
        /* A cached copy in _folio_cache/ wins over the network, so the page
           still renders with no connection. */
        if (manifest) {
          try { html = await cacheApi.prepare(html, ctx, manifest); }
          catch (err) { console.warn('[folio] 本地缓存不可用', err); }
        }
        if (buildToken > 1) panel.markStale();
        var nextUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        var previous = blobUrl;
        blobUrl = nextUrl;
        frame.src = nextUrl;
        if (previous) setTimeout(function () { URL.revokeObjectURL(previous); }, 2000);
        if (cfg.allowNetwork !== false) {
          assets.remoteAssets(html, 8).forEach(function (url) {
            fetch(url, { mode: 'cors', cache: 'force-cache' }).catch(function () { /* offline */ });
          });
        }
      }

      async function refreshManifest() {
        var dir = await ctx.directory();
        manifest = dir ? await cacheApi.readManifest(dir) : null;
        if (cacheButton) {
          cacheButton.title = manifest
            ? '已缓存 ' + Object.keys(manifest.files || {}).length + ' 个文件，点击重新下载'
            : '把 CDN 资源缓存到本地 _folio_cache 目录';
          cacheButton.classList.toggle('is-on', !!manifest);
        }
        return manifest;
      }

      /* One button, two jobs: first click downloads into _folio_cache/, later
         clicks re-download and overwrite, so you can refresh a stale copy. */
      async function cacheAssets() {
        if (caching) return;
        var dir = await ctx.directory();
        if (!dir) {
          ctx.notify('这个文件夹是只读的（示例或一次性选择），无法写入缓存', 'error');
          return;
        }
        caching = true;
        if (cacheButton) cacheButton.classList.add('is-busy');
        ctx.notify(manifest ? '正在重新下载 CDN 资源…' : '正在把 CDN 资源缓存到本地…', 'info');
        try {
          var andWrite = await cacheApi.run(source, dir, {
            onProgress: function (event) {
              if (event.step === 'fetch' && cacheButton) cacheButton.title = '正在下载 ' + (event.url || '');
            }
          });
          await refreshManifest();
          /* The tree was read before these files existed, so re-read the page's
             folder and open the cache directory; otherwise the result is invisible. */
          if (typeof ctx.refreshTree === 'function') {
            var parentDir = String(ctx.path || '').split('/').slice(0, -1).join('/');
            var cachePath = parentDir ? parentDir + '/' + cacheApi.CACHE_DIR : cacheApi.CACHE_DIR;
            await ctx.refreshTree(parentDir, parentDir ? [parentDir, cachePath] : [cachePath]);
          }

          var parts = ['已缓存 ' + andWrite.saved + ' 个文件到 ' + cacheApi.CACHE_DIR];
          if (andWrite.failed.length) parts.push(andWrite.failed.length + ' 个失败');
          ctx.notify(parts.join('，'), andWrite.failed.length ? 'warn' : 'ok');
          await load();
        } catch (err) {
          console.warn(err);
          ctx.notify('缓存失败：' + (err.message || err), 'error');
        } finally {
          caching = false;
          if (cacheButton) cacheButton.classList.remove('is-busy');
        }
      }

      var toolbar = el('div', 'viewer-tools html-tools');
      toolbar.setAttribute('data-viewer-tools', 'html');
      var consoleButton = iconButton('terminal', '页面控制台', function () { panel.setOpen(!panel.open); });
      badge = el('span', 'html-tools__badge is-hidden');
      consoleButton.appendChild(badge);
      cacheButton = iconButton('cloud_download', '把 CDN 资源缓存到本地 _folio_cache 目录', function () { cacheAssets(); });
      var scaleLabel = el('span', 'html-tools__width');
      var widthLabel = el('span', 'html-tools__width');
      toolbar.append(
        iconButton('refresh', '重新载入页面', function () { load(); }),
        cacheButton,
        iconButton('zoom_out', '缩小页面（按比例缩放）', function () { stepScale(-1); }),
        scaleLabel,
        iconButton('zoom_in', '放大页面（按比例缩放）', function () { stepScale(1); }),
        iconButton('restart_alt', '恢复 100% 缩放', resetScale),
        iconButton('width_normal', '缩小页面宽度', function () { stepWidth(-1); }),
        widthLabel,
        iconButton('width_wide', '放大页面宽度', function () { stepWidth(1); }),
        iconButton('fit_screen', '恢复跟随面板宽度', resetWidth),
        consoleButton
      );


      root.appendChild(toolbar);
      /* The label lives in the toolbar, so paint its first value now. */
      applyWidth(true);
      applyScale();

      if (cfg.consoleOpen) panel.setOpen(true);
      await refreshManifest();
      await load();

      return function () {
        destroyed = true;
        buildToken++;
        window.removeEventListener('message', onMessage);
        window.removeEventListener('pointerup', endDrag);
        window.removeEventListener('pointercancel', endDrag);
        window.removeEventListener('pointermove', onDragMove);
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        root.remove();
      };
    }
  });
})();
