import { Folio, viewers, normalizePath, dirnameOf, joinPath, copyText, isBinaryName } from '../core.js';

/* Document opening, viewer mounting, viewer context and preview toolbar actions. */
export const previewMixin = {
  methods: {
    async openPath(path, options) {
      const clean = normalizePath(path);
      const entryOpts = options || {};
      const entry = this.filesMap.get(clean);
      if (entry) { this.openFile(entry, entryOpts); return; }
      const indexed = this.findIndexedFile(clean);
      if (indexed) { this.openFile(indexed, entryOpts); return; }
      const node = this.findTreeNode(clean);
      if (node && node.kind === 'file') { this.openFile(node, entryOpts); return; }
      this.notify('找不到这个文件：' + path, 'error');
    },

    /* Resolve the real handle for an entry that only exists in the search
       index (those entries carry no handle of their own). */
    resolveFileHandle(file) {
      if (!file) return null;
      if (file.handle) return file.handle;
      const fallback = this.filesMap.get(file.path);
      if (fallback && fallback.handle) { file.handle = fallback.handle; return file.handle; }
      const indexedHandle = this.handleMap && this.handleMap.get(file.path);
      if (indexedHandle) { file.handle = indexedHandle; return indexedHandle; }
      const treeNode = this.findTreeNode(file.path);
      if (treeNode && treeNode.handle) { file.handle = treeNode.handle; return file.handle; }
      /* provider 句柄：搜索命中但所属目录还没展开时，直接按路径造一个句柄。 */
      const byPath = Folio.fs.handleAt(this.dirHandle, file.path, file);
      if (byPath) { file.handle = byPath; return byPath; }
      return null;
    },

    async ensureFileBlob(file) {
      if (file.file || file.blob) return true;
      this.resolveFileHandle(file);
      if (!file.handle) {
        this.notify('这个条目只有索引信息，请展开所在目录后再打开', 'info');
        return false;
      }
      try {
        const handle = file.handle;
        let permission = 'granted';
        if (handle.queryPermission) permission = await handle.queryPermission({ mode: 'read' });
        if (permission !== 'granted' && handle.requestPermission) permission = await handle.requestPermission({ mode: 'read' });
        if (permission !== 'granted') return false;
        const loaded = await handle.getFile();
        file.file = loaded;
        file.size = loaded.size;
        file.lastModified = loaded.lastModified;
        file.type = loaded.type;
        return true;
      } catch (err) {
        console.warn(err);
        this.notify('读取文件失败：' + (err.message || err), 'error');
        return false;
      }
    },

    async openFile(file, options) {
      const opts = options || {};
      if (!file || file.kind !== 'file') return;
      let ready = await this.ensureFileBlob(file);
      if (!ready && this.root && !this.filesMap.has(file.path)) {
        /* A search hit may arrive before its folder was ever read. Load the
           parent folder, then try again with the real handle. */
        await this.revealIndexedInTree(file);
        ready = await this.ensureFileBlob(file);
      }
      if (!ready) return;
      if (this.activeFile && this.activeFile.path === file.path && !opts.silentHash) {
        if (window.innerWidth <= 860) this.sidebarOpen = false;
        return;
      }
      this.activeFile = file;
      this.activePath = file.path;
      this.rememberTab(file);
      if (window.innerWidth <= 860) this.sidebarOpen = false;
      this.expandAncestors(file.path);
      /* A search hit is a bare index row. Load its parent folder so the tree
         holds a real entry (with a live handle) before the viewer mounts. */
      if (!this.filesMap.has(file.path) && this.root) await this.revealIndexedInTree(file);
      this.currentViewerId = '';
      this.destroyViewer();
      document.title = file.name + ' · ' + (this.root ? this.root.name : 'Folio');
      if (!opts.silentHash) {
        try { history.replaceState(null, '', '#' + encodeURIComponent(file.path)); } catch (err) { /* ignore */ }
      }
      await this.$nextTick();
      await this.mountViewer(file);
    },

    /* "View code" always means the Monaco viewer, because it can highlight and
       later edit. The plain text reader stays reserved for binary files, whose
       bytes Monaco would only show as garbage. */
    openAsText() {
      if (!this.activeFile) return;
      const codeViewer = viewers.get('code');
      if (codeViewer && !isBinaryName(this.activeFile.name)) { this.forceViewer(codeViewer); return; }
      const textViewer = viewers.get('text');
      if (textViewer) this.forceViewer(textViewer);
    },

    forceViewer(viewer) {
      this.viewerMenuOpen = false;
      if (!viewer) return;
      this.currentViewerId = viewer.id;
      this.destroyViewer();
      this.$nextTick(() => this.mountViewer(this.activeFile));
    },

    remountForTheme() {
      if (!this.activeFile || this.viewerLoading) return;
      const viewer = viewers.get(this.currentViewerId);
      if (!viewer || !viewer.rerenderOnTheme) return;
      this.destroyViewer();
      this.$nextTick(() => this.mountViewer(this.activeFile));
    },

    async mountViewer(file) {
      if (!file) return;
      /* A file that a declared plugin handles should load that plugin first,
         even if a generic viewer (text/fallback) could technically open it. */
      if (!this.currentViewerId) await this.loadPluginForFile(file);
      const token = ++this.mountToken;
      const viewer = this.currentViewerId ? viewers.get(this.currentViewerId) : viewers.pick(file);
      if (!viewer) { this.viewerError = '没有可用的查看器'; return; }
      this.currentViewerId = viewer.id;
      this.currentViewerTheme = this.theme;
      this.viewerLoading = true;
      this.previewFullscreen = !!viewer.fullscreen;
      this.viewerError = '';
      this.outline = [];
      this.viewerActions = [];
      this.readProgress = 0;
      this.activeHeading = '';
      if (this.$refs.previewScroll) this.$refs.previewScroll.scrollTop = 0;
      const host = this.$refs.viewerHost;
      if (!host) { this.viewerLoading = false; return; }
      host.innerHTML = '';
      const ctx = this.createContext(file, token);
      this.currentCtx = ctx;
      try {
        const cleanup = await viewer.mount(host, ctx, { fullscreen: !!viewer.fullscreen });
        if (token !== this.mountToken) {
          if (typeof cleanup === 'function') { try { cleanup(); } catch (err) { /* ignore */ } }
          return;
        }
        this.cleanupFn = typeof cleanup === 'function' ? cleanup : null;
        /* Plugins are already resolved before picking a viewer. */
        // Settings may have font/option changes that the viewer reads on mount.
        this.viewerMountedAt = Date.now();
        this.readProgress = 0;
        this.adoptViewerTools(host);
        this.viewerLoading = false;
      } catch (err) {
        if (token !== this.mountToken) return;
        console.error(err);
        this.viewerLoading = false;
        this.viewerError = err && err.message ? err.message : String(err);
        ctx.dispose();
      }
    },


    /* Load the manifest plugin for this extension (if any), so viewers.pick()
       below can choose it. This only loads; mountViewer does the rendering. */
    async loadPluginForFile(file) {
      if (!file) return;
      if (this.pluginLoadingFor) return;
      if (!this.pluginsFetched) await this.loadAvailablePlugins();
      if (!this.availablePlugins.length) return;
      const ext = String(file.name || '').split('.').pop().toLowerCase();
      const plugin = this.availablePlugins.find(item => (item.extensions || []).map(e => String(e).toLowerCase()).includes(ext));
      if (!plugin || plugin.loading) return;
      /* One "loading" toast here, one "loaded" toast from loadPlugin(). */
      console.info('[folio] loading plugin for .' + ext);
      this.pluginLoadingFor = plugin.id;
      try { await this.loadPlugin(plugin); }
      finally {
        this.pluginLoadingFor = '';
        /* Stale "loading" toast, in case the plugin script registered nothing. */
        if (!viewers.get(plugin.id)) setTimeout(() => { this.toasts = this.toasts.filter(t => t.tag !== 'plugin-loading'); }, 300);
      }
    },

    /* Lift a viewer's own toolbar into the document title row, so the stage keeps its height. */
    adoptViewerTools(host) {
      const slot = this.$refs.viewerTools;
      if (!slot) return;
      const tools = host.querySelector('[data-viewer-tools]');
      slot.innerHTML = '';
      if (tools) {
        slot.appendChild(tools);
        this.viewerToolsCount = 1;
      } else {
        this.viewerToolsCount = 0;
      }
    },

    createContext(file, token) {
      const self = this;
      const dir = dirnameOf(file.path);
      const scope = { disposed: false, urls: [], cleanups: [], actions: [], outline: [], truncated: false, actionSeq: 0 };
      const alive = () => token === self.mountToken && !scope.disposed;
      const revokeAll = () => { scope.urls.forEach(url => URL.revokeObjectURL(url)); scope.urls = []; };
      const getBlob = async () => {
        if (file.file) return file.file;
        if (file.blob) return file.blob;
        if (file.handle) {
          const loaded = await file.handle.getFile();
          file.file = loaded;
          return loaded;
        }
        /* Last chance: the entry may have been replaced by the background
           index or by a re-read of its folder. Follow the path instead of
           failing, so a search hit opens just like a tree row. */
        const live = self.filesMap.get(file.path);
        if (live && live !== file) {
          if (live.file) { file.file = live.file; return live.file; }
          if (live.handle) {
            const loaded = await live.handle.getFile();
            file.file = loaded;
            file.handle = live.handle;
            return loaded;
          }
        }
        const handle = self.resolveFileHandle(file);
        if (handle) {
          const loaded = await handle.getFile();
          file.file = loaded;
          return loaded;
        }
        throw new Error('文件内容不可用');
      };
      const resolvePath = (href) => {
        const clean = String(href || '').split('#')[0].split('?')[0];
        if (!clean || /^(https?:|data:|blob:|mailto:)/i.test(clean)) return null;
        if (clean.startsWith('/')) return normalizePath(clean);
        return joinPath(dir, clean);
      };

      const ctx = {
        file, path: file.path, root: self.root,
        /* Saved edits survive remounts; the editor starts from the buffer. */
        get initialText() { return self.editedValue(file.path); },
        get editable() { return self.isEditable(file.path); },
        onEdit: (value, original) => {
          if (!alive()) return;
          self.markEdited(file.path, value, original);
          if (self.activePath === file.path) self.reapplyEditorSettings();
          window.dispatchEvent(new CustomEvent('folio:edits'));
        },
        isDirty: () => self.isDirty(file.path),
        save: () => { if (alive()) self.savePath(file.path); },
        setSetting: (group, key, value) => { if (alive()) self.updateSetting(group, key, value); },
        get theme() { return document.documentElement.getAttribute('data-theme') || 'light'; },
        get truncated() { return scope.truncated; },
        get signal() { return null; },
        notify: (message, type) => { if (alive()) self.notify(message, type); },
        blob: getBlob,
        async text(options) {
          const maxBytes = Number((options || {}).maxBytes) || 3 * 1024 * 1024;
          const blob = await getBlob();
          let out = await blob.slice(0, maxBytes).text();
          if (blob.size > maxBytes) {
            const lastNl = out.lastIndexOf('\n');
            if (lastNl > maxBytes * 0.6) out = out.slice(0, lastNl);
          }
          if (alive()) scope.truncated = blob.size > maxBytes;
          return out;
        },
        async url() {
          const url = URL.createObjectURL(await getBlob());
          scope.urls.push(url);
          return url;
        },
        async asset(href) {
          const clean = String(href || '').trim();
          if (/^(https?:|data:|blob:)/i.test(clean)) return clean;
          const path = resolvePath(clean);
          /* Files the app created itself (a plugin's sidecar output) are not in
             the tree index yet, so fall back to reading them from disk. */
          if (path && !self.filesMap.has(path) && !self.findIndexedFile(path) && self.dirHandle) {
            try {
              let node = self.dirHandle;
              const parts = path.split('/').filter(Boolean);
              const name = parts.pop();
              for (const part of parts) node = await node.getDirectoryHandle(part);
              const blob = await (await node.getFileHandle(name)).getFile();
              const url = URL.createObjectURL(blob);
              scope.urls.push(url);
              return url;
            } catch (err) { /* fall through to the index lookup */ }
          }
          const entry = path && (self.filesMap.get(path) || self.findIndexedFile(path));
          if (!entry) return null;
          if (!entry.file && entry.handle) entry.file = await entry.handle.getFile();
          const blob = entry.file || entry.blob;
          if (!blob) return null;
          const url = URL.createObjectURL(blob);
          scope.urls.push(url);
          return url;
        },
        linkPath(href) {
          const path = resolvePath(href);
          if (!path) return null;
          return (self.filesMap.has(path) || self.findIndexedFile(path)) ? path : null;
        },
        open: (path) => { if (alive()) self.openPath(path); },
        /* Writable directory that holds this file. Plugins use it to write
           sidecar output (e.g. a cached copy of a page's CDN assets). */
        directory: async () => {
          if (!alive() || !self.dirHandle) return null;
          try {
            let node = self.dirHandle;
            for (const part of dir.split('/').filter(Boolean)) node = await node.getDirectoryHandle(part);
            return node;
          } catch (err) { return null; }
        },
        /* Re-read a folder so files a plugin just wrote appear in the tree. */
        refreshTree: async (dirPath, expandPaths) => {
          if (!alive() || !self.dirHandle) return false;
          try {
            await self.refreshDirNode(String(dirPath || ''));
            if (Array.isArray(expandPaths) && expandPaths.length) {
              const next = Object.assign({}, self.expanded);
              expandPaths.forEach((path) => { next[path] = true; });
              self.expanded = next;
            }
            return true;
          } catch (err) {
            console.warn('[folio] 刷新目录失败', err);
            return false;
          }
        },
        openAsText: () => { if (alive()) self.openAsText(); },
        plugins: () => { if (alive()) self.openPlugins(); },
        download: () => { if (alive()) self.downloadActive(); },
        scrollTo: (id) => { if (alive()) self.scrollToHeading(id); },
        setOutline: (items) => { if (alive()) self.outline = items || []; },
        action: (action) => {
          if (!alive() || !action) return;
          scope.actions.push(Object.assign({ id: 'action-' + (++scope.actionSeq) }, action));
          self.viewerActions = scope.actions.slice();
        },
        clearActions: () => { scope.actions = []; self.viewerActions = []; },
        onCleanup: (fn) => { if (typeof fn === 'function') scope.cleanups.push(fn); },
        source: () => {
          if (!alive() || !self.activeFile) return;
          if (viewers.get('code')) { self.currentViewerId = 'code'; self.destroyViewer(); self.$nextTick(() => self.mountViewer(self.activeFile)); }
        },
        dispose: () => {
          if (scope.disposed) return;
          scope.disposed = true;
          scope.cleanups.forEach(fn => { try { fn(); } catch (err) { /* ignore */ } });
          revokeAll();
        }
      };
      return ctx;
    },

    destroyViewer() {
      this.mountToken++;
      if (this.cleanupFn) { try { this.cleanupFn(); } catch (err) { console.warn(err); } this.cleanupFn = null; }
      if (this.currentCtx) { try { this.currentCtx.dispose(); } catch (err) { /* ignore */ } this.currentCtx = null; }
      this.viewerActions = [];
      this.outline = [];
      this.viewerError = '';
      this.viewerLoading = false;
      this.viewerToolsCount = 0;
      if (this.$refs.viewerTools) this.$refs.viewerTools.innerHTML = '';
      if (this.$refs.viewerHost) this.$refs.viewerHost.innerHTML = '';
    },

    onViewersChanged() {
      if (!this.activeFile || this.activeViewer.id !== 'fallback') return;
      const next = viewers.pick(this.activeFile);
      if (next && next.id !== 'fallback') {
        this.currentViewerId = '';
        this.destroyViewer();
        this.$nextTick(() => this.mountViewer(this.activeFile));
      }
    },

    runViewerAction(action) {
      try {
        const result = action.run && action.run();
        if (result && result.catch) result.catch(err => this.notify(err.message || '操作失败', 'error'));
      } catch (err) { this.notify(err.message || '操作失败', 'error'); }
    },

    async downloadActive() {
      if (!this.activeFile) return;
      await this.downloadPath(this.activeFile.path);
    },

    async downloadPath(path) {
      const entry = this.filesMap.get(path) || this.findIndexedFile(path);
      if (!entry) { this.notify('找不到这个文件', 'error'); return; }
      try {
        if (!(await this.ensureFileBlob(entry))) return;
        const blob = entry.file || entry.blob;
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url; link.download = entry.name;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (err) { this.notify('下载失败：' + err.message, 'error'); }
    },

    async copyPath() {
      if (!this.activeFile) return;
      try { await copyText(this.activeFile.path); this.notify('已复制相对路径', 'ok'); }
      catch (err) { this.notify('复制失败', 'error'); }
    },

    async copyTextValue(value) {
      try { await copyText(String(value)); this.notify('已复制', 'ok'); }
      catch (err) { this.notify('复制失败', 'error'); }
    },

    scrollToHeading(id) {
      const host = this.$refs.viewerHost;
      if (!host) return;
      const target = host.querySelector('[id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },

    onScroll(event) {
      const el = event.target;
      const max = el.scrollHeight - el.clientHeight;
      this.readProgress = max > 0 ? Math.min(100, Math.max(0, el.scrollTop / max * 100)) : 0;
      if (!this.outline.length) return;
      const host = this.$refs.viewerHost;
      if (!host) return;
      let current = '';
      this.outline.forEach((item) => {
        const node = host.querySelector('[id="' + (window.CSS && CSS.escape ? CSS.escape(item.id) : item.id) + '"]');
        if (node && node.getBoundingClientRect().top < 120) current = item.id;
      });
      if (current) this.activeHeading = current;
    },

    showOverview() {
      this.recentMenuOpen = false;
      this.destroyViewer();
      this.activeFile = null;
      this.activePath = '';
      this.outline = [];
      this.currentViewerId = '';
      this.readProgress = 0;
      this.previewFullscreen = false;
      document.title = (this.root ? this.root.name + ' · ' : '') + 'Folio';
      /* Going back to the overview keeps ?folder=, so a refresh stays in the folder. */
      try {
        const url = new URL(location.href);
        url.hash = '';
        history.replaceState(null, '', url.pathname + url.search);
      } catch (err) { /* ignore */ }
    },
    goHome() {
      this.cancelTreeMove();
      this.stopFsWatch();
      this.destroyViewer();
      this.root = null;
      this.dirHandle = null;
      this.activeFile = null;
      this.activePath = '';
      this.selectedPaths = [];
      this.outline = [];
      this.currentViewerId = '';
      this.readProgress = 0;
      this.previewFullscreen = false;
      this.recentMenuOpen = false;
      document.title = 'Folio';
      try {
        const home = new URL(location.href);
        home.search = '';
        home.hash = '';
        history.pushState(null, '', home.pathname);
      }
      catch (err) { location.href = location.pathname; }
    },
    onHistoryPop() {
      const url = new URL(location.href);
      const folder = url.searchParams.get('folder') || '';
      if (!folder) {
        if (this.root) {
          this.cancelTreeMove();
          this.stopFsWatch();
          this.destroyViewer();
          this.root = null;
          this.dirHandle = null;
          this.activeFile = null;
          this.activePath = '';
          this.outline = [];
          this.currentViewerId = '';
          this.selectedPaths = [];
          this.recentMenuOpen = false;
          document.title = 'Folio';
        }
        return;
      }
      if (this.root && this.root.name === folder) {
        if (url.hash) {
          const path = decodeURIComponent(url.hash.slice(1));
          const entry = this.filesMap.get(path) || this.findIndexedFile(path);
          if (entry) this.openFile(entry, { silentHash: true });
        } else {
          this.showOverview();
        }
        return;
      }
      this.loadRecentMeta().then(() => this.resumeFolderFromQuery());
    },
    openFirstMarkdown() { if (this.firstMarkdown) this.openFile(this.firstMarkdown); }
  }
};
