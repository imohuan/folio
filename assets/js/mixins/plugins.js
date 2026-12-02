import { viewers, Folio } from '../core.js';

/* Viewer catalogue + plugin loading from a manifest URL or a pasted script URL. */
export const pluginsMixin = {
  methods: {
    async loadAvailablePlugins() {
      if (this.pluginsFetched) return;
      this.pluginsFetched = true;
      try {
        const response = await fetch(new URL('plugins/plugins.json', location.href).href, { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (!Array.isArray(data)) return;
        this.availablePlugins = data.map(item => Object.assign({}, item, {
          script: item.script ? new URL(item.script, response.url).href : ''
        }));
      } catch (err) { this.pluginsFetched = false; console.warn('插件清单读取失败', err); }
    },
    async loadPlugin(item, options) {
      const opts = options || {};
      if (!item || item.loading) return;
      // Capture the id before replacing the array: after the map, `item` may be a stale object.
      const pluginId = item.id;
      this.availablePlugins = this.availablePlugins.map(p => Object.assign({}, p, { loading: p.id === pluginId }));
      item = this.availablePlugins.find(p => p.id === pluginId) || item;
      try {
        const base = item.script ? new URL('.', item.script).href : location.href;
        for (const dep of item.before || []) await Folio.loadScript(new URL(dep, base).href);
        await Folio.loadScript(item.script);
        if (!viewers.get(pluginId)) throw new Error('脚本没有注册查看器：' + pluginId);
        if (!opts.quiet) this.notify('已载入查看器：' + item.name, 'ok');
        this.availablePlugins = this.availablePlugins.filter(p => p.id !== pluginId);
        this.viewerRevision++;
      } catch (err) {
        console.error(err);
        this.notify('插件载入失败：' + (err.message || err), 'error');
      } finally {
        this.availablePlugins = this.availablePlugins.map(p => Object.assign({}, p, { loading: false }));
      }
    },
    async loadPluginUrl() {
      const url = this.pluginUrl.trim();
      if (!url || this.pluginLoading) return;
      this.pluginLoading = true;
      try {
        await Folio.loadScript(url);
        this.notify('脚本已载入，新的查看器已注册', 'ok');
        this.pluginUrl = '';
      } catch (err) {
        this.notify(err.message || '脚本载入失败', 'error');
      } finally { this.pluginLoading = false; }
    },
    pluginExample() {
      return [
        '// plugins/my-viewer.js',
        'Folio.viewers.register({',
        "  id: 'plain',",
        "  name: '纯文本',",
        "  icon: 'subject',",
        "  extensions: ['txt', 'log'],",
        '  priority: 70,',
        '  async mount(el, ctx) {',
        '    const text = await ctx.text();',
        '    const pre = document.createElement("pre");',
        '    pre.textContent = text;',
        '    el.appendChild(pre);',
        '    return () => pre.remove();',
        '  }',
        '});'
      ].join('\n');
    },
    copyExample() {
      this.copyTextValue(this.pluginExample()).then(() => this.notify('示例已复制', 'ok'));
    }
  }
};
