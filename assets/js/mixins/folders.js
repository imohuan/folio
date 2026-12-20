import {
  Folio, HEAVY_DIRS, compareNodes, normalizePath, dbGet, dbSet
} from '../core.js';

/* Folder sources: lazy directory tree, background search index, recent handle. */
export const folderMixin = {
  methods: {
    /* Collect every directory that is currently reachable in the tree. */
    collectDirPaths() {
      const out = [];
      const walk = (node) => {
        (node.children || []).forEach((child) => {
          if (child.kind !== 'directory') return;
          out.push(child);
          if (child.children) walk(child);
        });
      };
      if (this.root) walk(this.root);
      return out;
    },

    /* Expand-all / collapse-all for the whole tree. Folders that were never
       read are loaded depth by depth, with a cap so a huge folder cannot make
       the browser hang. */
    async toggleExpandAll() {
      if (this.expandBusy) return;
      /* The button owns its state: a partial expansion (capped on huge repos)
         must still collapse on the next click. */
      if (this.expandAllOn) {
        this.expanded = {};
        this.expandAllOn = false;
        return;
      }
      this.expandBusy = true;
      /* A huge repo can hold thousands of folders. Stop at a sane number so
         the page stays responsive, and say so instead of hanging. */
      const limit = 600;
      let truncated = false;
      let visited = 0;
      try {
        let depth = 0;
        while (depth < 10 && !truncated) {
          const pending = this.collectDirPaths().filter(node => !node.loaded && node.handle);
          if (!pending.length) break;
          for (const node of pending) {
            /* Count visited folders instead of re-walking the whole tree for
               every single one: that walk was the slow part. */
            if (visited >= limit) { truncated = true; break; }
            await this.ensureDirLoaded(node);
            visited++;
          }
          depth++;
        }
        const next = {};
        this.collectDirPaths().slice(0, limit).forEach((node) => { next[node.path] = true; });
        this.expanded = next;
        this.expandAllOn = true;
        if (truncated) this.notify('这个文件夹太大，只展开了前 ' + limit + ' 个文件夹', 'info');
      } catch (err) {
        console.warn(err);
        this.notify('展开文件夹失败：' + (err.message || err), 'error');
      } finally {
        this.expandBusy = false;
      }
    },

    /* The folder lives in the query string (?folder=name) so a refresh can
       come back into the same folder. Handles themselves cannot be put in a
       URL, so the name is used to look up the saved handle. */
    setFolderQuery(name) {
      try {
        const url = new URL(location.href);
        if (name) url.searchParams.set('folder', name);
        else url.searchParams.delete('folder');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      } catch (err) { /* ignore */ }
    },

    folderQueryName() {
      try { return new URL(location.href).searchParams.get('folder') || ''; }
      catch (err) { return ''; }
    },

    /* Re-open the folder named in the URL after a refresh. */
    async resumeFolderFromQuery() {
      const name = this.folderQueryName();
      if (!name) return false;
      if (name === 'demo') { await this.loadDemo(); return true; }
      /* 已经是这个文件夹、或正有一次读取在进行（例如 provider 宿主刚发起打开）：不要读两遍。 */
      if (this.root && this.root.name === name) return true;
      if (this.loading) return false;
      const entry = (this.recentFolders || []).find(item => item.name === name);
      if (!entry || !entry.handle) {
        this.notify('这个文件夹需要重新授权，请从历史文件夹里打开“' + name + '”', 'info');
        return false;
      }
      try {
        let permission = 'granted';
        /* Ask for read-write once, so rename/delete/save work without extra prompts. */
        if (entry.handle.queryPermission) permission = await entry.handle.queryPermission({ mode: 'readwrite' });
        if (permission !== 'granted' && entry.handle.requestPermission) {
          permission = await entry.handle.requestPermission({ mode: 'readwrite' });
        }
        if (permission !== 'granted') {
          this.notify('浏览器需要你点一下才能恢复“' + name + '”，请在历史文件夹里选择它', 'info');
          return false;
        }
        /* Restoring from ?folder= must not rewrite the URL or re-enter a loop. */
        await this.loadDirectoryHandle(entry.handle, { quiet: true, fromQuery: true });
        return true;
      } catch (err) {
        console.warn('恢复文件夹失败', err);
        this.notify('恢复文件夹失败，请从历史文件夹重新打开', 'error');
        return false;
      }
    },

    async pickFolder() {
      for (const path of this.dirtyPaths.slice()) {
        if (!(await this.guardDirty(path))) return;
      }
      /* 有 FS provider（外部注册，如桌面软件的后端）时，文件夹来源由 provider 给。 */
      if (Folio.fs.active()) {
        try {
          const handle = await Folio.fs.pick();
          if (!handle) { this.notify('当前文件来源没有可选择的文件夹', 'info'); return; }
          await this.loadDirectoryHandle(handle);
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          console.warn(err);
          this.notify('选择文件夹失败：' + (err.message || err), 'error');
          return;
        }
      }
      if (window.showDirectoryPicker) {
        try {
          /* Read-write keeps rename/delete/save working later without another prompt. */
          const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
          await this.loadDirectoryHandle(handle);
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          console.warn(err);
          this.notify('目录权限被拒绝，试试拖放文件夹', 'error');
          return;
        }
      }
      if (this.$refs.dirInput) this.$refs.dirInput.click();
      else this.notify('当前浏览器不支持读取文件夹，请使用 Chrome 或 Edge', 'error');
    },

    async loadDirectoryHandle(handle, options) {
      const opts = options || {};
      this.stopFsWatch();
      if (this.abortCtrl) this.abortCtrl.abort();
      this.abortCtrl = new AbortController();
      this.dirHandle = handle;
      /* this.dirHandle 读出来是 Vue 的响应式代理（和传进来的原始句柄不 ===）；
         监听 / 异步回调里比较身份一律用原始句柄。 */
      this._fsDirHandle = handle;
      this.pasteTargetPath = '';
      this.loading = true;
      this.loadLabel = '正在读取 ' + handle.name;
      this.loadDone = 0;
      this.loadTotal = 0;
      try {
        const root = { kind: 'directory', name: handle.name, path: '', children: null, loaded: false, handle };
        root.children = await this.readDirectoryShallow(handle, '', root);
        root.loaded = true;
        this.indexEntries = [];
        this.indexCursor = 0;
        this.handleMap = new Map();
        this.commitRoot(root, this.collectEntries(root));
        if (!opts.fromQuery) this.setFolderQuery(handle.name);
        this.saveRecentFolder(handle);
        await this.refreshRecentList().catch(() => {});
        if (!opts.quiet) this.notify('已打开 ' + handle.name + '，展开目录时再读取内容', 'ok');
        /* 索引建完后才开始监听变化（需要 index() 给的游标）。 */
        Promise.resolve(this.buildSearchIndex(handle))
          .then(() => { if (this._fsDirHandle === handle) this.startFsWatch(handle); })
          .catch(() => {});
      } catch (err) {
        if (err && err.name === 'AbortError') this.notify('已取消读取', 'info');
        else {
          console.error(err);
          this.notify('读取文件夹失败：' + (err.message || err), 'error');
        }
      } finally {
        this.loading = false;
      }
    },

    async readDirectoryShallow(dirHandle, dirPath, node) {
      const children = [];
      let skipped = 0;
      for await (const child of dirHandle.values()) {
        if (this.abortCtrl && this.abortCtrl.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        const path = dirPath ? dirPath + '/' + child.name : child.name;
        if (!this.showHidden && child.name.startsWith('.')) continue;
        if (child.kind === 'directory') {
          if (this.skipHeavy && HEAVY_DIRS.includes(child.name)) { skipped++; continue; }
          children.push({ kind: 'directory', name: child.name, path, children: null, loaded: false, handle: child });
        } else {
          /* provider 句柄自带 __meta（目录列表里已经有大小 / 修改时间 / 类型），
             不必再逐个 getFile()；只有原生句柄才读一次 File 拿元数据。 */
          let meta = child.__meta || null;
          if (!meta) {
            let file = null;
            try { file = await child.getFile(); } catch (err) { /* vanished */ }
            meta = { size: file ? file.size : 0, lastModified: file ? file.lastModified : 0, type: file ? file.type : '' };
          }
          children.push({
            kind: 'file', name: child.name, path,
            size: meta.size || 0,
            lastModified: meta.lastModified || 0,
            type: meta.type || '',
            handle: child, dirPath
          });
        }
      }
      children.sort(compareNodes);
      if (skipped) node.skipped = (node.skipped || 0) + skipped;
      return children;
    },

    async ensureDirLoaded(node) {
      if (!node || node.kind !== 'directory' || node.loaded) return;
      if (this.dirLoading[node.path]) return;
      if (!node.handle) {
        if (!node.tree) return;
        node.children = await node.tree();
        node.loaded = true;
        this.collectEntries(this.root).forEach(entry => this.filesMap.set(entry.path, entry));
        return;
      }
      this.dirLoading = Object.assign({}, this.dirLoading, { [node.path]: true });
      try {
        node.children = await this.readDirectoryShallow(node.handle, node.path, node);
        node.loaded = true;
        /* Only this subtree became visible, so index it alone instead of
           walking the whole tree on every folder open. */
        this.collectEntries(node).forEach(entry => this.filesMap.set(entry.path, entry));
      } catch (err) {
        if (!err || err.name !== 'AbortError') this.notify('读取目录失败：' + (err.message || err), 'error');
        node.children = node.children || [];
      } finally {
        const next = Object.assign({}, this.dirLoading);
        delete next[node.path];
        this.dirLoading = next;
      }
    },

    findTreeNode(path) {
      if (!this.root) return null;
      if (!path) return this.root;
      let node = this.root;
      for (const part of normalizePath(path).split('/')) {
        if (!node || !node.children) return null;
        node = node.children.find(child => child.name === part);
      }
      return node || null;
    },

    collectEntries(node) {
      const out = [];
      const walk = (n) => {
        (n.children || []).forEach((child) => {
          if (child.kind === 'file') out.push(child);
          else if (child.children) walk(child);
        });
      };
      walk(node);
      return out;
    },

    async buildSearchIndex(rootHandle) {
      const ctrl = this.abortCtrl;
      const state = { running: true, scanned: 0, dirs: 0, skipped: 0, error: '' };
      this.indexState = state;
      const provider = rootHandle && rootHandle.__fsProvider;
      if (provider && typeof provider.index === 'function') {
        /* provider 自带全量索引：一次调用拿到全部条目 + 变化游标，不再逐目录、逐文件 walk。 */
        try {
          const res = await provider.index(rootHandle.__fsRoot);
          if (ctrl && ctrl.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
          const indexed = [];
          let dirs = 0;
          for (const it of ((res && res.items) || [])) {
            if (!it || !it.path) continue;
            if (it.kind === 'directory') { dirs++; continue; }
            if (!this.showHidden && it.name.startsWith('.')) continue;
            indexed.push({
              kind: 'file', name: it.name, path: normalizePath(it.path), size: it.size || 0,
              lastModified: it.mtime != null ? it.mtime : (it.lastModified || 0), type: it.type || '',
              token: it.token || '',
              dirPath: it.path.includes('/') ? it.path.slice(0, it.path.lastIndexOf('/')) : '', indexed: true
            });
          }
          indexed.sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
          this.indexEntries = indexed;
          this.indexCursor = res && res.cursor != null ? res.cursor : 0;
          this.handleMap = new Map();
          state.scanned = indexed.length;
          state.dirs = dirs;
          if (res && res.skipped) state.skipped = res.skipped;
        } catch (err) {
          if (err && err.name === 'AbortError') state.error = 'cancelled';
          else { console.warn(err); state.error = err.message || String(err); }
          this.indexEntries = [];
        } finally {
          state.running = false;
          this.indexState = Object.assign({}, state);
        }
        return;
      }
      const entries = [];
      const handles = new Map();

      const walk = async (dirHandle, dirPath, depth) => {
        if (!ctrl || ctrl.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        if (depth > 24) return;
        state.dirs++;
        for await (const child of dirHandle.values()) {
          if (ctrl.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
          const path = dirPath ? dirPath + '/' + child.name : child.name;
          if (child.kind === 'directory') {
            if (this.skipHeavy && HEAVY_DIRS.includes(child.name)) { state.skipped++; continue; }
            await walk(child, path, depth + 1);
          } else {
            if (!this.showHidden && child.name.startsWith('.')) continue;
            let file = null;
            try { file = await child.getFile(); } catch (err) { continue; }
            entries.push({ kind: 'file', name: child.name, path, size: file.size, lastModified: file.lastModified, type: file.type, dirPath, indexed: true });
            handles.set(path, child);
            state.scanned = entries.length;
            /* Smaller batches make the overview counters and the space map
               grow steadily instead of jumping in big steps. */
            if (entries.length % 120 === 0) {
              this.indexEntries = entries.slice();
              this.handleMap = new Map(handles);
              await new Promise(resolve => setTimeout(resolve, 0));
            }
          }
        }
      };

      try {
        await walk(rootHandle, '', 0);
        entries.sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
        this.indexEntries = entries;
        this.handleMap = handles;
      } catch (err) {
        if (err && err.name === 'AbortError') state.error = 'cancelled';
        else { console.warn(err); state.error = err.message || String(err); }
        this.indexEntries = entries.slice();
        this.handleMap = new Map(handles);
      } finally {
        state.running = false;
        this.indexState = Object.assign({}, state);
      }
    },

    /* ---- provider 变化监听：展开着的目录只改对应位置；没展开的只更新索引 ---- */
    startFsWatch(handle) {
      this.stopFsWatch();
      const provider = handle && handle.__fsProvider;
      if (!provider || typeof provider.changes !== 'function') return;
      const root = handle.__fsRoot;
      const pollMs = Math.max(400, Number(provider.pollMs) || 1500);
      let cursor = this.indexCursor || 0;
      let busy = false;
      const tick = async () => {
        if (busy || this._fsDirHandle !== handle || !this.root) return;
        busy = true;
        try {
          const res = await provider.changes(root, cursor);
          if (!res || this._fsDirHandle !== handle) return;
          if (res.cursor != null) cursor = res.cursor;
          const changes = Array.isArray(res.changes) ? res.changes : [];
          if (changes.length) this.applyFsChanges(changes);
        } catch (err) { /* 后端暂时不可用：下一轮再试 */ }
        finally { busy = false; }
      };
      const timer = setInterval(tick, pollMs);
      this._fsWatch = { handle, timer };
    },

    stopFsWatch() {
      if (this._fsWatch) { clearInterval(this._fsWatch.timer); this._fsWatch = null; }
    },

    applyFsChanges(changes) {
      if (!this.root || !Array.isArray(changes) || changes.length === 0) return;
      const rootHandle = this._fsDirHandle || this.dirHandle;
      const byPath = new Map(this.indexEntries.map((entry) => [entry.path, entry]));
      let indexDirty = false;
      const touchedDirs = new Set();
      for (const ch of changes) {
        const path = normalizePath(ch && ch.path);
        if (!path) continue;
        const name = ch.name || path.split('/').pop();
        const dirPath = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
        const event = ch.event || 'change';
        if (event === 'remove') {
          if (byPath.delete(path)) indexDirty = true;
        } else if ((ch.kind || 'file') === 'file') {
          byPath.set(path, {
            kind: 'file', name, path, size: ch.size || 0,
            lastModified: ch.mtime != null ? ch.mtime : (ch.lastModified || 0),
            type: ch.type || '', token: ch.token || '', dirPath, indexed: true
          });
          indexDirty = true;
        }
        touchedDirs.add(dirPath);
      }
      if (indexDirty) {
        this.indexEntries = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path, 'zh-CN'));
      }
      for (const dirPath of touchedDirs) {
        const parent = dirPath === '' ? this.root : this.findTreeNode(dirPath);
        /* 没展开 / 没加载过的目录不动树：展开时 readDirectoryShallow 读到的就是最新内容。 */
        if (!parent || parent.kind !== 'directory' || !parent.loaded || !Array.isArray(parent.children)) continue;
        for (const ch of changes) {
          const path = normalizePath(ch && ch.path);
          if (!path) continue;
          const chDir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
          if (chDir !== dirPath) continue;
          const name = ch.name || path.split('/').pop();
          const at = parent.children.findIndex((child) => child.name === name);
          const event = ch.event || 'change';
          if (event === 'remove') {
            if (at >= 0) parent.children.splice(at, 1);
            if (this.filesMap.has(path)) this.filesMap.delete(path);
            if ((ch.kind || '') === 'directory') {
              const prefix = path + '/';
              Array.from(this.filesMap.keys()).forEach((key) => { if (key.indexOf(prefix) === 0) this.filesMap.delete(key); });
            }
            continue;
          }
          if ((ch.kind || 'file') === 'directory') {
            if (at < 0) {
              const node = { kind: 'directory', name, path, children: null, loaded: false, handle: Folio.fs.handleAt(rootHandle, path, null, 'directory') };
              let i = 0;
              while (i < parent.children.length && compareNodes(parent.children[i], node) <= 0) i++;
              parent.children.splice(i, 0, node);
            }
            continue;
          }
          const lastModified = ch.mtime != null ? ch.mtime : (ch.lastModified || 0);
          if (at >= 0) {
            const old = parent.children[at];
            old.size = ch.size || 0;
            old.lastModified = lastModified;
            if (ch.type) old.type = ch.type;
            /* 句柄的 __meta.token 是旧版本号：换成带新 token 的句柄，保存时才不会拿旧校验值去写。 */
            const fresh = Folio.fs.handleAt(rootHandle, path, ch, 'file');
            if (fresh) old.handle = fresh;
            /* 陈旧的 File 缓存丢掉，下次打开重读最新内容。 */
            if (old.file) old.file = null;
            if (old.blob) old.blob = null;
          } else {
            const entry = {
              kind: 'file', name, path, size: ch.size || 0, lastModified, type: ch.type || '',
              handle: Folio.fs.handleAt(rootHandle, path, ch, 'file'), dirPath
            };
            let i = 0;
            while (i < parent.children.length && compareNodes(parent.children[i], entry) <= 0) i++;
            parent.children.splice(i, 0, entry);
            this.filesMap.set(path, parent.children[i]);
          }
        }
      }
    },

    async saveRecentFolder(handle) {
      /* provider 的根就是 provider 自己给的（如桌面软件整理的目录），不存 IndexedDB 句柄。 */
      if (handle && handle.__fsProvider) return;
      try {
        const list = await this.readRecentList();
        const kept = [];
        for (const item of list) {
          if (item.name === handle.name) continue;
          kept.push(item);
        }
        kept.unshift(this.makeRecentEntry(handle));
        await dbSet('recentFolders', kept.slice(0, 8));
        await this.refreshRecentList();
      } catch (err) { console.warn('无法保存最近文件夹', err); }
    },

    async readRecentList() {
      const stored = await dbGet('recentFolders');
      if (Array.isArray(stored)) return stored;
      // Migrate the single-handle format written by earlier versions.
      const legacy = await dbGet('recentFolder');
      if (legacy) {
        const list = [{ handle: legacy, name: legacy.name, at: Date.now() }];
        await dbSet('recentFolders', list);
        return list;
      }
      return [];
    },

    makeRecentEntry(handle) {
      const fitsClone = !!(handle && typeof handle.queryPermission === 'function');
      return { handle: fitsClone ? handle : null, name: handle.name, at: Date.now() };
    },

    async refreshRecentList() {
      const provider = Folio.fs.active();
      if (provider && typeof provider.roots === 'function') {
        /* 历史文件夹列表直接来自 provider 的根（不依赖 IndexedDB 里存的句柄）。 */
        let roots = [];
        try { roots = await provider.roots(); } catch (err) { roots = []; }
        const rows = (roots || []).map((ref) => ({
          name: (ref && ref.name) || provider.name || '文件夹',
          at: Number(ref && ref.at) || 0,
          permission: 'granted',
          handle: Folio.fs.rootHandle(provider, ref),
          provider: provider.id
        }));
        this.recentFolders = rows;
        this.recent = rows[0] || null;
        return;
      }
      const list = await this.readRecentList();
      const rows = [];
      for (const item of list) {
        let permission = 'granted';
        if (item.handle && item.handle.queryPermission) {
          try { permission = await item.handle.queryPermission({ mode: 'read' }); } catch (err) { permission = 'prompt'; }
        } else if (!item.handle) {
          permission = 'missing';
        }
        rows.push({ name: item.name, at: item.at, permission, handle: item.handle || this.handleMap.get(item.name) || null });
      }
      this.recentFolders = rows;
      this.recent = rows[0] || null;
    },


    async openRecent(entry) {
      try {
        const target = entry && entry.handle ? entry : this.recentFolders[0];
        const handle = target && target.handle;
        if (!handle) { this.notify('还没有最近打开的文件夹', 'info'); return; }
        let permission = 'granted';
        if (handle.queryPermission) permission = await handle.queryPermission({ mode: 'readwrite' });
        if (permission !== 'granted' && handle.requestPermission) permission = await handle.requestPermission({ mode: 'readwrite' });
        if (permission !== 'granted') { this.notify('需要重新授权读取这个文件夹', 'info'); return; }
        /* A dirty file must not disappear silently when switching folders. */
        for (const path of this.dirtyPaths.slice()) {
          if (!(await this.guardDirty(path))) return;
        }
        await this.loadDirectoryHandle(handle);
        this.recentMenuOpen = false;
      } catch (err) {
        console.warn(err);
        this.notify('恢复最近文件夹失败：' + (err.message || err), 'error');
      }
    },

    async loadRecentMeta() {
      try {
        await this.refreshRecentList();
      } catch (err) { /* unsupported */ }
    },

    async removeRecent(entry) {
      if (!entry) return;
      if (entry.provider || (entry.handle && entry.handle.__fsProvider)) {
        this.notify('这个文件夹由当前文件来源提供，不能从列表移除', 'info');
        return;
      }
      try {
        const list = await this.readRecentList();
        const next = list.filter(item => item.name !== entry.name);
        await dbSet('recentFolders', next);
        await this.refreshRecentList();
        this.notify('已从历史记录移除 ' + entry.name, 'ok');
      } catch (err) {
        console.warn(err);
        this.notify('移除失败：' + (err.message || err), 'error');
      }
    },

    toggleRecentMenu() {
      this.recentMenuOpen = !this.recentMenuOpen;
      this.menuOpen = false;
      this.viewerMenuOpen = false;
    },

    async reloadFolder() {
      if (this.loading) return;
      if (this.dirHandle) {
        const keepPath = this.activePath;
        await this.loadDirectoryHandle(this.dirHandle, { quiet: true });
        if (keepPath) this.openPath(keepPath);
        this.notify('已重新读取目录', 'ok');
        return;
      }
      /* The bundled demo has no directory handle; reload it from the manifest. */
      if (this.root && this.root.demo) {
        await this.loadDemo();
        return;
      }
      /* Files chosen through <input webkitdirectory> cannot be re-read. */
      this.notify('这个文件夹来自一次性选择，请用「打开文件夹」重新选择', 'info');
    },

    async toggleSkipHeavy() {
      this.skipHeavy = !this.skipHeavy;
      localStorage.setItem('folio.skipHeavy', String(this.skipHeavy));
      this.menuOpen = false;
      if (this.dirHandle) {
        const keepPath = this.activePath;
        await this.loadDirectoryHandle(this.dirHandle, { quiet: true });
        if (keepPath) this.openPath(keepPath);
      }
    },

    onDirInput(event) {
      const files = Array.from(event.target.files || []);
      event.target.value = '';
      if (files.length) this.loadFileList(files);
    },

    loadFileList(files) {
      if (!files.length) return;
      this.loading = true;
      this.loadLabel = '正在整理文件';
      this.loadTotal = files.length;
      const first = files[0].webkitRelativePath || files[0].name;
      const rootName = first.includes('/') ? first.split('/')[0] : '已选择的文件';
      const root = { kind: 'directory', name: rootName, path: '', children: [], loaded: true };
      const entries = [];
      files.forEach((file) => {
        let relative = file.webkitRelativePath || file.name;
        if (relative.includes('/')) relative = relative.split('/').slice(1).join('/');
        if (!relative) return;
        entries.push({ kind: 'file', name: file.name, path: normalizePath(relative), size: file.size, lastModified: file.lastModified, type: file.type, file });
      });
      entries.forEach(entry => this.insertEntry(root, entry));
      const sortTree = (node) => { if (node.children) { node.children.sort(compareNodes); node.children.forEach(sortTree); } };
      sortTree(root);
      this.loadDone = files.length;
      this.commitRoot(root, entries);
      this.setFolderQuery(rootName);
      this.loading = false;
      this.notify('已打开 ' + rootName, 'ok');
    },

    insertEntry(root, entry) {
      const parts = entry.path.split('/');
      let node = root;
      for (let i = 0; i < parts.length - 1; i++) {
        let next = (node.children || []).find(child => child.kind === 'directory' && child.name === parts[i]);
        if (!next) {
          const path = node.path ? node.path + '/' + parts[i] : parts[i];
          next = { kind: 'directory', name: parts[i], path, children: [], loaded: true };
          node.children.push(next);
        }
        node = next;
      }
      node.children.push(Object.assign({}, entry, { name: parts[parts.length - 1] }));
    },

    commitRoot(root, files, options) {
      const opts = options || {};
      this.destroyViewer();
      this.root = root;
      this.activeFile = null;
      this.activePath = '';
      this.filter = '';
      this.expanded = {};
      this.filesMap = new Map();
      this.collectEntries(root).forEach(entry => this.filesMap.set(entry.path, entry));
      if (!this.filesMap.size) files.forEach(file => this.filesMap.set(file.path, file));
      if (!opts.keepExpanded) this.expandAncestors('');
      document.title = root.name + ' · Folio';
      return this.restoreHash();
    },

    restoreHash() {
      const hash = decodeURIComponent(location.hash.replace(/^#/, ''));
      if (!hash) return false;
      const entry = this.filesMap.get(normalizePath(hash)) || this.findIndexedFile(normalizePath(hash));
      if (!entry) return false;
      this.$nextTick(() => this.openFile(entry, { silentHash: true }));
      return true;
    },

    async loadDemo() {
      if (this.loading) return;
      if (location.protocol === 'file:') { this.notify('示例需要通过 http:// 打开。请运行本地静态服务器。', 'error'); return; }
      this.loading = true;
      this.loadLabel = '正在载入示例书架';
      this.loadDone = 0;
      this.loadTotal = 0;
      this.abortCtrl = new AbortController();
      try {
        const base = new URL('demo/', location.href).href;
        const manifestResponse = await fetch(base + 'manifest.json', { cache: 'no-store' });
        if (!manifestResponse.ok) throw new Error('示例清单缺失');
        const manifest = await manifestResponse.json();
        const list = manifest.files || [];
        this.loadTotal = list.length;
      const root = { kind: 'directory', name: manifest.name || 'folio-demo', path: '', children: [], loaded: true, demo: true };
        const files = [];
        for (const item of list) {
          if (this.abortCtrl.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
          const encodedPath = item.path.split('/').map(encodeURIComponent).join('/');
          const response = await fetch(base + encodedPath, { cache: 'no-store' });
          if (!response.ok) throw new Error('无法载入示例文件 ' + item.path);
          const blob = await response.blob();
          const name = item.path.split('/').pop();
          const file = new File([blob], name, { type: blob.type || '' });
          const entry = { kind: 'file', name, path: normalizePath(item.path), size: blob.size, lastModified: item.mtime ? new Date(item.mtime).getTime() : Date.now(), type: blob.type || '', file };
          this.insertEntry(root, entry);
          files.push(entry);
          this.loadDone = files.length;
        }
        const sortTree = (node) => { if (node.children) { node.children.sort(compareNodes); node.children.forEach(sortTree); } };
        sortTree(root);
        this.dirHandle = null;
        const restored = this.commitRoot(root, files);
        this.setFolderQuery('demo');
        this.toastDemoLoaded(restored);
      } catch (err) {
        if (err && err.name === 'AbortError') this.notify('已取消载入', 'info');
        else { console.error(err); this.notify('示例载入失败：' + (err.message || err), 'error'); }
      } finally {
        this.loading = false;
      }
    },

    toastDemoLoaded(restored) {
      this.notify('示例已就绪，试着打开一篇文档', 'ok');
      if (restored) return;
      const readme = this.filesMap.get('README.md') || this.firstMarkdown;
      if (readme) this.$nextTick(() => this.openFile(readme, { silentHash: true }));
    },

    cancelLoad() {
      if (this.abortCtrl) this.abortCtrl.abort();
      this.loading = false;
    },

    onDocDragOver(event) {
      if (!event.dataTransfer) return;
      if (Array.from(event.dataTransfer.types || []).includes('Files')) {
        event.preventDefault();
        /* No global overlay while a folder is open: files are meant for the
           sidebar tree. The welcome page still lights up its dropzone. */
        if (!this.root) this.dragActive = true;
      }
    },
    onDocDragLeave(event) {
      if (event.relatedTarget && document.documentElement.contains(event.relatedTarget)) return;
      this.dragActive = false;
    },
    async onDocDrop(event) {
      this.dragActive = false;
      const dt = event.dataTransfer;
      if (!dt) return;
      event.preventDefault();
      for (const item of Array.from(dt.items || [])) {
        if (item.kind !== 'file') continue;
        if (typeof item.getAsFileSystemHandle === 'function') {
          try {
            const handle = await item.getAsFileSystemHandle();
            if (handle && handle.kind === 'directory') {
              for (const path of this.dirtyPaths.slice()) {
                if (!(await this.guardDirty(path))) return;
              }
              await this.loadDirectoryHandle(handle);
              return;
            }
            if (handle && handle.kind === 'file') {
              const file = await handle.getFile();
              this.loadFileList([new File([file], file.name, { type: file.type, lastModified: file.lastModified })]);
              return;
            }
          } catch (err) { console.warn(err); }
        }
        const entry = item.webkitGetAsEntry && item.webkitGetAsEntry();
        if (entry) { await this.loadWebkitEntry(entry); return; }
      }
      const files = Array.from(dt.files || []);
      if (files.length) this.loadFileList(files);
    },

    async loadWebkitEntry(entry) {
      if (!entry) return;
      this.loading = true;
      this.loadLabel = '正在读取 ' + entry.name;
      try {
        if (entry.isFile) {
          const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
          this.loading = false;
          this.loadFileList([file]);
          return;
        }
        const root = { kind: 'directory', name: entry.name, path: '', children: [], loaded: true };
        const files = [];
        const readDir = (dirEntry, node) => new Promise((resolve, reject) => {
          const reader = dirEntry.createReader();
          const readBatch = () => {
            reader.readEntries(async (batch) => {
              if (!batch.length) { node.children.sort(compareNodes); resolve(); return; }
              for (const child of batch) {
                const path = node.path ? node.path + '/' + child.name : child.name;
                if (child.isDirectory) {
                  if (this.skipHeavy && HEAVY_DIRS.includes(child.name)) continue;
                  const folder = { kind: 'directory', name: child.name, path, children: [], loaded: true };
                  node.children.push(folder);
                  await readDir(child, folder);
                } else {
                  try {
                    const file = await new Promise((res, rej) => child.file(res, rej));
                    const fileEntry = { kind: 'file', name: child.name, path, size: file.size, lastModified: file.lastModified, type: file.type, file };
                    node.children.push(fileEntry);
                    files.push(fileEntry);
                    this.loadDone = files.length;
                  } catch (err) { /* skip */ }
                }
              }
              readBatch();
            }, reject);
          };
          readBatch();
        });
        await readDir(entry, root);
        this.commitRoot(root, files);
        this.notify('已打开 ' + root.name, 'ok');
      } catch (err) {
        console.error(err);
        this.notify('读取拖入的文件夹失败：' + (err.message || err), 'error');
      } finally {
        this.loading = false;
      }
    },

    async toggleFolder(path) {
      /* Any manual fold/unfold means the toolbar button is no longer "all open". */
      this.expandAllOn = false;
      const open = !this.expanded[path];
      this.expanded = Object.assign({}, this.expanded, { [path]: open });
      if (!open) return;
      const node = this.findTreeNode(path);
      if (node && node.kind === 'directory' && !node.loaded) {
        await this.ensureDirLoaded(node);
        this.collectEntries(this.root).forEach(entry => this.filesMap.set(entry.path, entry));
      }
    },

    expandAncestors(path) {
      if (!path) return;
      const parts = path.split('/');
      const next = Object.assign({}, this.expanded);
      for (let i = 1; i < parts.length; i++) next[parts.slice(0, i).join('/')] = true;
      this.expanded = next;
    },

    findIndexedFile(path) {
      const target = normalizePath(path);
      const hit = this.indexEntries.find(entry => entry.path === target);
      if (!hit) return null;
      const handle = (this.handleMap && this.handleMap.get(target)) || Folio.fs.handleAt(this.dirHandle, target, hit);
      return Object.assign({}, hit, { handle: handle || hit.handle, indexed: true });
    },

    async revealIndexedInTree(file) {
      if (!file || !this.root) return;
      const parts = normalizePath(file.path).split('/');
      parts.pop();
      let path = '';
      for (const part of parts) {
        path = path ? path + '/' + part : part;
        const node = this.findTreeNode(path);
        if (node && node.kind === 'directory' && !node.loaded) await this.ensureDirLoaded(node);
        this.expanded = Object.assign({}, this.expanded, { [path]: true });
      }
    },

    revealFolder(path) {
      this.filter = '';
      this.expandAncestors(path + '/x');
    },

    /* Clicking the empty area below the tree clears folder selection, so the
       next paste target is obvious. */
    selectTreeRoot(event) {
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      if (hit && hit.closest && hit.closest('.tree-row')) return;
      this.clearSelection();
    },

    /* Sidebar "locate" button: open every ancestor of the active file, load the
       folders that were never expanded, then scroll its row into view. */
    async revealActiveFile() {
      const path = this.activePath || (this.activeFile && this.activeFile.path) || '';
      if (!path) { this.notify('先打开一个文件再定位', 'info'); return; }
      if (this.filter) this.filter = '';
      if (window.innerWidth <= 860) this.sidebarOpen = true;
      this.expandAncestors(path);
      const parts = normalizePath(path).split('/');
      parts.pop();
      let walk = '';
      for (const part of parts) {
        walk = walk ? walk + '/' + part : part;
        const node = this.findTreeNode(walk);
        if (node && node.kind === 'directory' && !node.loaded) await this.ensureDirLoaded(node);
        this.expanded = Object.assign({}, this.expanded, { [walk]: true });
      }
      await this.$nextTick();
      const scroller = this.$refs.treeScroll;
      const row = scroller && scroller.querySelector('[data-path="' + (window.CSS && CSS.escape ? CSS.escape(normalizePath(path)) : normalizePath(path)) + '"]');
      if (row) row.scrollIntoView({ block: 'center', behavior: this.settings.general.reduceMotion ? 'auto' : 'smooth' });
    }
  }
};
