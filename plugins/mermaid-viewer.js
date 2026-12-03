/* Folio plugin — Mermaid diagrams, loaded on demand. */
(function () {
  'use strict';

  if (!window.Folio || !window.Folio.viewers) {
    console.warn('[folio] Folio runtime not found');
    return;
  }

  const CDN = 'https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js';
  const SCRIPT_BASE = (function () {
    const src = document.currentScript && document.currentScript.src;
    return src ? new URL('.', src) : new URL('plugins/', document.baseURI);
  })();
  let loading = null;
  let sequence = 0;

  function pickMermaid() {
    const lib = window.mermaid;
    if (!lib) return null;
    if (typeof lib.initialize === 'function') return lib;
    if (lib.default && typeof lib.default.initialize === 'function') return lib.default;
    return null;
  }

  function loadUmd(url) {
    const amd = window.define;
    window.define = undefined;
    return Folio.loadScript(url).finally(function () { window.define = amd; });
  }

  function ensureMermaid() {
    const existing = pickMermaid();
    if (existing) return Promise.resolve(existing);
    if (!loading) {
      loading = new Promise(function (resolve, reject) {
        loadUmd(CDN).then(function () {
          const lib = pickMermaid();
          if (lib) resolve(lib);
          else { loading = null; reject(new Error('Mermaid 已载入，但未暴露 initialize()')); }
        }, function (err) { loading = null; reject(err); });
      });
    }
    return loading;
  }

  function ensureStyles() {
    if (document.getElementById('folio-mermaid-css')) return;
    const link = document.createElement('link');
    link.id = 'folio-mermaid-css';
    link.rel = 'stylesheet';
    link.href = new URL('../assets/mermaid.css?v=1.4.0', SCRIPT_BASE).href;
    document.head.appendChild(link);
  }

  Folio.viewers.register({
    id: 'mermaid',
    name: 'Mermaid 流程图',
    icon: 'account_tree',
    description: '按需载入 Mermaid，渲染 .mmd 图表',
    extensions: ['mmd', 'mermaid'],
    priority: 80,
    plugin: true,
    rerenderOnTheme: true,
    fullscreen: true,
    settings: {
      title: 'Mermaid 流程图',
      icon: 'account_tree',
      order: 70,
      defaults: { fitOnOpen: true, themeMode: 'auto', maxScale: 20 },
      fields: [
        { key: 'fitOnOpen', label: '打开时自动适应窗口', type: 'switch' },
        { key: 'themeMode', label: '图表配色', type: 'select', pickLabel: '图表配色', pickIcon: 'palette',
          options: [
            { label: '跟随界面', value: 'auto', icon: 'brightness_auto' },
            { label: '浅色', value: 'light', icon: 'light_mode' },
            { label: '深色', value: 'dark', icon: 'dark_mode' }
          ] },
        { key: 'maxScale', label: '最大放大倍数', type: 'range', min: 4, max: 40, step: 1, unit: 'x' }
      ]
    },
    async mount(el, ctx) {
      const cfg = (window.FolioSettings && FolioSettings.viewerSettings('mermaid')) || {};
      ensureStyles();
      const source = await ctx.text({ maxBytes: 1024 * 1024 });
      const shell = document.createElement('div');
      shell.className = 'mermaid-wrap';
      const zoom = window.FolioZoomStage ? window.FolioZoomStage.createZoomStage({ max: cfg.maxScale || 20 }) : null;
      const stage = zoom ? zoom.stage : document.createElement('div');
      stage.classList.add('mermaid-stage');
      if (zoom) {
        zoom.setContent((function () {
          const loading = document.createElement('div');
          loading.className = 'mermaid-loading';
          loading.innerHTML = '<span class="material-symbols-outlined">account_tree</span><span>正在绘制图表…</span>';
          return loading;
        })());
      } else {
        stage.innerHTML = '<div class="mermaid-loading"><span class="material-symbols-outlined">account_tree</span><span>正在绘制图表…</span></div>';
      }
      shell.appendChild(stage);
      let toolbar = null;
      if (zoom) {
        const sourceBtn = document.createElement('button');
        sourceBtn.type = 'button';
        sourceBtn.className = 'btn btn--ghost btn--tiny';
        sourceBtn.innerHTML = '<span class="material-symbols-outlined icon-13">code</span>源码';
        sourceBtn.addEventListener('click', function () { ctx.openAsText(); });
        toolbar = window.FolioZoomStage.createZoomToolbar(zoom, { id: 'mermaid', extra: [sourceBtn] });
        shell.insertBefore(toolbar, stage);
      }
      el.appendChild(shell);

      try {
        const mermaid = await ensureMermaid();
        const dark = cfg.themeMode === 'dark' || (cfg.themeMode !== 'light' && ctx.theme === 'dark');
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: dark ? 'dark' : 'neutral',
          fontFamily: 'Geist, system-ui, sans-serif'
        });
        const id = 'folio-mermaid-' + (++sequence);
        const result = await mermaid.render(id, source);
        if (ctx.theme !== 'light' && ctx.theme !== 'dark') { /* noop */ }
        const target = zoom ? zoom.content : stage;
        target.innerHTML = result.svg;
        const svg = target.querySelector('svg');
        if (svg) {
          svg.removeAttribute('height');
          svg.style.maxWidth = 'none';
          const viewBox = (svg.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
          if (viewBox.length === 4 && viewBox[2] > 0) {
            svg.setAttribute('width', String(viewBox[2]));
            svg.style.width = viewBox[2] + 'px';
            svg.setAttribute('height', String(viewBox[3]));
            /* Vector zoom: the SVG is redrawn at each size instead of being
               stretched as a bitmap, so labels stay sharp when zoomed in. */
            if (zoom && zoom.setVector) zoom.setVector(svg, { width: viewBox[2], height: viewBox[3] });
          }
        }
        stage.dispatchEvent(new CustomEvent('mermaid-rendered'));
        if (zoom && cfg.fitOnOpen !== false) requestAnimationFrame(zoom.fit);
      if (zoom && window.FolioInfoChip) {
        window.FolioInfoChip.attachInfoChip(zoom.stage, [
          { icon: 'account_tree', label: 'Mermaid · ' + Folio.utils.formatSize(ctx.file.size) },
          { label: '滚轮缩放 · 拖拽平移', mono: false }
        ]);
      }
      } catch (err) {
        const html = '<div class="mermaid-error"><span class="material-symbols-outlined">error</span><strong>图表渲染失败</strong><p>' +
          Folio.utils.escapeHtml(err.message || String(err)) + '</p><pre>' + Folio.utils.escapeHtml(source) + '</pre></div>';
        if (zoom) zoom.content.innerHTML = html; else stage.innerHTML = html;
      }

      ctx.action({
        id: 'mermaid-source', label: '查看源码', icon: 'code',
        run: function () { ctx.openAsText(); }
      });
      return function () { if (zoom) zoom.destroy(); shell.remove(); };
    }
  });
})();
