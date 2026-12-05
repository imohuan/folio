import { normalizePath, dirnameOf, escapeHtml } from '../core.js';
import { clampMenuPosition } from './drag-utils.js';

/* Sidebar tree context menu: copy paths, rename, delete, open, download. */
const NODE_MENU_SIZE = { width: 220, height: 520 };
const ROOT_MENU_SIZE = { width: 220, height: 210 };

export const fileMenuMixin = {
  methods: {
    menuPosition(event, size) {
      return clampMenuPosition(
        event.clientX,
        event.clientY,
        size.width,
        size.height,
        window.innerWidth,
        window.innerHeight
      );
    },
    openNodeMenu(event, node) {
      if (!node) return;
      this.menuOpen = false;
      this.viewerMenuOpen = false;
      this.tabMenu = null;
      this.nodeMenu = { ...this.menuPosition(event, NODE_MENU_SIZE), node };
    },
    closeNodeMenu() { this.nodeMenu = null; },
    /* Right-click on the empty part of the tree: only creation at the root. */
    openRootMenu(event) {
      if (!this.root) return;
      if (event.target && event.target.closest && event.target.closest('.tree-row')) return;
      this.menuOpen = false;
      this.viewerMenuOpen = false;
      this.tabMenu = null;
      this.nodeMenu = {
        ...this.menuPosition(event, ROOT_MENU_SIZE),
        root: true,
        node: { kind: 'directory', name: this.root.name, path: '', root: true }
      };
    },
    onDocClickCloseNodeMenu(event) {
      if (!this.nodeMenu) return;
      if (event.target.closest && (event.target.closest('.nodmenu') || event.target.closest('.tree-row'))) return;
      this.nodeMenu = null;
    },
    async nodeMenuAction(action) {
      const menu = this.nodeMenu;
      const node = menu && menu.node;
      this.nodeMenu = null;
      if (!node) return;
      if (menu.root) {
        if (action === 'new-file') return this.createEntry(node, 'file');
        if (action === 'new-folder') return this.createEntry(node, 'directory');
        if (action === 'paste') return this.pasteIntoFolder('');
        return;
      }
      if (action === 'open') { if (node.kind === 'directory') this.toggleFolder(node.path); else this.openFile(node); return; }
      if (action === 'copy-rel') return this.copyTextValue(node.path);
      if (action === 'copy-items') return this.copyTreeSelection();
      if (action === 'cut-items') return this.copyTreeSelection('cut');
      if (action === 'download') return this.downloadPath(node.path);
      if (action === 'rename') return this.renameNode(node);
      if (action === 'delete') return this.selectedPaths.length > 1 ? this.deleteSelectedItems() : this.deleteNode(node);
      if (action === 'new-file') return this.createEntry(node, 'file');
      if (action === 'new-folder') return this.createEntry(node, 'directory');
      if (action === 'paste') return this.pasteIntoFolder(this.createTargetPath(node));
      if (action === 'reveal') return this.revealNode(node);
    },
    /* New items go into the clicked folder, or next to a clicked file. */
    createTargetPath(node) {
      return node.kind === 'directory' ? normalizePath(node.path) : dirnameOf(node.path);
    },
    async createEntry(node, kind) {
      if (!this.dirHandle || typeof this.dirHandle.values !== 'function') {
        this.notify(this.root && this.root.demo ? '示例文件夹是只读的' : '这个文件夹不支持新建（需要重新选择目录）', 'info');
        return;
      }
      const basePath = this.createTargetPath(node);
      const isDir = kind === 'directory';
      const name = await this.promptDialog({
        title: isDir ? '新建文件夹' : '新建文件',
        message: basePath ? '位置：' + basePath : '位置：根目录',
        inputLabel: isDir ? '文件夹名' : '文件名（带后缀，例如 notes.md）',
        value: '',
        icon: isDir ? 'create_new_folder' : 'note_add',
        confirmText: '创建'
      });
      if (!name) return;
      if (/[\\/:*?"<>|]/.test(name)) {
        this.notify('名称里不能包含 \\ / : * ? " < > |', 'error');
        return;
      }
      try {
        const dirHandle = await this.dirHandleForPath(basePath);
        if (!dirHandle) throw new Error('这个文件夹不支持新建（示例或一次性选择）');
        if (await this.entryExists(dirHandle, name)) { this.notify('已经有同名项目：' + name, 'error'); return; }
        if (isDir) {
          await dirHandle.getDirectoryHandle(name, { create: true });
        } else {
          const handle = await dirHandle.getFileHandle(name, { create: true });
          const writable = await handle.createWritable();
          await writable.write('');
          await writable.close();
        }
        const path = basePath ? basePath + '/' + name : name;
        await this.refreshDirNode(basePath);
        if (isDir) this.adjustDirCount(1);
        const createdEntry = this.filesMap.get(path);
        if (createdEntry && this.indexEntries.length) {
          this.indexEntries = this.indexEntries
            .filter(entry => entry.path !== path)
            .concat([{
              kind: 'file', name, path, size: createdEntry.size || 0,
              lastModified: createdEntry.lastModified || Date.now(),
              type: createdEntry.type || '', dirPath: basePath, indexed: true
            }]);
          if (createdEntry.handle) this.handleMap.set(path, createdEntry.handle);
        }
        if (!isDir) {
          const created = this.filesMap.get(path);
          if (created) this.openFile(created);
        }
        this.notify((isDir ? '已新建文件夹 ' : '已新建文件 ') + name, 'ok');
      } catch (err) {
        console.warn(err);
        this.notify('新建失败：' + (err.message || err), 'error');
      }
    },
    /* getFileHandle throws for a directory and getDirectoryHandle throws for a
       file, so either success means something already owns the name. */
    async entryExists(dirHandle, name) {
      const isFile = await dirHandle.getFileHandle(name).then(() => true, () => false);
      if (isFile) return true;
      return dirHandle.getDirectoryHandle(name).then(() => true, () => false);
    },
    /* Resolve a directory path to its handle, checking read-write permission. */
    async dirHandleForPath(dirPath) {
      let handle = this.dirHandle;
      if (!handle || !handle.values) return null;
      if (handle.queryPermission) {
        let permission = await handle.queryPermission({ mode: 'readwrite' });
        if (permission !== 'granted' && handle.requestPermission) permission = await handle.requestPermission({ mode: 'readwrite' });
        if (permission !== 'granted') { this.notify('需要读写权限才能新建文件', 'error'); return null; }
      }
      const clean = normalizePath(dirPath);
      if (!clean) return handle;
      try {
        for (const part of clean.split('/')) handle = await handle.getDirectoryHandle(part);
        return handle;
      } catch (err) {
        return null;
      }
    },
    /* Re-read one folder in place so expanded branches and open tabs stay put. */
    async refreshDirNode(dirPath) {
      const node = this.findTreeNode(dirPath);
      if (!node || node.kind !== 'directory' || !node.handle) { await this.reloadFolder(); return; }
      /* A pasted draft only lives in memory. Re-reading the folder must not
         make it disappear while the user is still editing it. */
      const drafts = (node.children || []).filter(child => child.kind === 'file' && (child.draft || child.virtual));
      const previous = node.children || [];
      const wasLoaded = node.loaded;
      const fresh = await this.readDirectoryShallow(node.handle, node.path, node);
      /* The browser can report a stale FileSystemHandle after an external
         delete/create. Trust the live directory listing for names too. */
      const freshNames = new Set(fresh.map(child => child.name));
      const previousByName = new Map(previous.map(child => [child.name, child]));
      node.children = fresh.map((child) => {
        const old = previousByName.get(child.name);
        if (!old || old.kind !== child.kind) return child;
        /* Keep already expanded subtrees mounted while refreshing the parent. */
        return Object.assign({}, child, {
          loaded: old.loaded,
          children: old.loaded ? old.children : child.children,
          handle: old.handle || child.handle
        });
      });
      node.loaded = true;
      if (!wasLoaded && !fresh.length) node.children = [];
      const liveNames = new Set((node.children || []).map(child => child.name));
      drafts.forEach((child) => { if (!liveNames.has(child.name)) node.children.push(child); });
      this.sortTree(node);
      if (dirPath) this.expanded = Object.assign({}, this.expanded, { [dirPath]: true });
      /* Only this folder changed: sync its direct children in filesMap, leave
         every other branch (including a background-index entry) untouched. */
      const live = new Set((node.children || []).map(child => child.path));
      const prefix = dirPath ? dirPath + '/' : '';
      Array.from(this.filesMap.keys()).forEach((path) => {
        if (path.indexOf(prefix) !== 0) return;
        const rest = path.slice(prefix.length);
        if (rest.includes('/')) return;
        if (!freshNames.has(rest)) this.filesMap.delete(path);
      });
      Array.from(this.filesMap.keys()).forEach((path) => {
        if (path.indexOf(prefix) !== 0) return;
        const rest = path.slice(prefix.length);
        if (rest.includes('/')) return;
        if (!live.has(path)) this.filesMap.delete(path);
      });
      (node.children || []).forEach((child) => {
        if (child.kind === 'file') this.filesMap.set(child.path, child);
      });
      drafts.forEach((child) => { this.filesMap.set(child.path, child); });
    },
    async revealNode(node) {
      if (!node) return;
      if (node.kind === 'file') { this.openFile(node); return; }
      this.expanded = Object.assign({}, this.expanded, { [node.path]: true });
      const found = this.findTreeNode(node.path);
      if (found && !found.loaded) await this.ensureDirLoaded(found);
    },
    /* Drop a deleted path (and everything under it) from the search index,
       so we never have to re-walk the whole folder after one delete. */
    forgetIndexedPath(path) {
      const clean = normalizePath(path);
      const prefix = clean + '/';
      const hit = entry => entry.path === clean || entry.path.indexOf(prefix) === 0;
      this.indexEntries = this.indexEntries.filter(entry => !hit(entry));
      const handles = new Map();
      this.handleMap.forEach((handle, key) => {
        if (key !== clean && key.indexOf(prefix) !== 0) handles.set(key, handle);
      });
      this.handleMap = handles;
      Array.from(this.filesMap.keys()).forEach((key) => {
        if (key === clean || key.indexOf(prefix) === 0) this.filesMap.delete(key);
      });
    },
    /* Overview counters come from the background index; adjust them locally
       instead of walking the whole folder again after one delete. */
    adjustDirCount(delta) {
      if (!this.indexState || !this.indexState.dirs) return;
      this.indexState = Object.assign({}, this.indexState, {
        dirs: Math.max(0, this.indexState.dirs + delta)
      });
    },
    /* How many directories live under this path, counted from the background
       index so the number is right even for folders that were never expanded. */
    countSubDirs(path) {
      const clean = normalizePath(path);
      const prefix = clean + '/';
      const dirs = new Set([clean]);
      const addLineage = (filePath) => {
        let dir = dirnameOf(filePath);
        while (dir && dir.length >= clean.length) {
          dirs.add(dir);
          dir = dirnameOf(dir);
        }
      };
      this.indexEntries.forEach((entry) => {
        if (entry.path.indexOf(prefix) === 0) addLineage(entry.path);
      });
      this.filesMap.forEach((entry, key) => {
        if (key.indexOf(prefix) === 0) addLineage(key);
      });
      return dirs.size;
    },
    /* Rename in the index too: same suffix list, new prefix. */
    renameIndexedPath(from, to) {
      const cleanFrom = normalizePath(from);
      const cleanTo = normalizePath(to);
      const prefix = cleanFrom + '/';
      const remap = path => path.indexOf(prefix) === 0
        ? cleanTo + '/' + path.slice(prefix.length)
        : (path === cleanFrom ? cleanTo : path);
      const handles = new Map();
      this.handleMap.forEach((handle, key) => {
        if (key === cleanFrom) handles.set(cleanTo, handle);
        else if (key.indexOf(prefix) === 0) handles.set(cleanTo + '/' + key.slice(prefix.length), handle);
        else handles.set(key, handle);
      });
      this.handleMap = handles;
      this.indexEntries = this.indexEntries.map((entry) => {
        if (entry.path === cleanFrom) return Object.assign({}, entry, { path: cleanTo, name: cleanTo.split('/').pop() });
        if (entry.path.indexOf(prefix) === 0) {
          const nextPath = cleanTo + '/' + entry.path.slice(prefix.length);
          return Object.assign({}, entry, { path: nextPath, dirPath: nextPath.split('/').slice(0, -1).join('/') });
        }
        return entry;
      });
      /* Open tabs and unsaved buffers under a renamed folder follow it too. */
      if (this.tabs.some(tab => remap(tab.path) !== tab.path)) {
        this.tabs = this.tabs.map((tab) => {
          const nextPath = remap(tab.path);
          if (nextPath === tab.path) return tab;
          return Object.assign({}, tab, { path: nextPath, name: nextPath.split('/').pop() });
        });
      }
      if (Object.keys(this.edits).some(path => remap(path) !== path)) {
        const nextEdits = {};
        Object.keys(this.edits).forEach((path) => { nextEdits[remap(path)] = this.edits[path]; });
        this.edits = nextEdits;
      }
      if (this.activePath) this.activePath = remap(this.activePath);
      if (Object.keys(this.expanded).some(path => remap(path) !== path)) {
        const nextExpanded = {};
        Object.keys(this.expanded).forEach((path) => { nextExpanded[remap(path)] = this.expanded[path]; });
        this.expanded = nextExpanded;
      }
    },
    async renameNode(node) {
      if (!node.handle || !node.handle.move || typeof node.handle.move !== 'function') {
        this.notify(this.root && this.root.demo ? '示例文件夹是只读的' : '这个文件夹不支持重命名（需要重新选择目录）', 'info');
        return;
      }
      const next = await this.promptDialog({
        title: '重命名', message: node.kind === 'directory' ? '目录名' : '文件名',
        inputLabel: '新名称', value: node.name, icon: 'drive_file_rename_outline'
      });
      if (!next || next === node.name) return;
      if (/[\\/:*?"<>|]/.test(next) || next.startsWith('.')) {
        if (!(await this.confirmDialog({ title: '名称不合法', message: '名称里不能包含 \\ / : * ? " < > |，也不能以点开头。', icon: 'error', confirmText: '知道了' }))) return;
        return;
      }
      try {
        const parent = await this.parentHandleOf(node.path);
        if (!parent) throw new Error('找不到上级目录');
        await node.handle.move(parent, next);
        const dir = node.path.includes('/') ? node.path.slice(0, node.path.lastIndexOf('/')) : '';
        const nextPath = dir ? dir + '/' + next : next;
        if (this.isDirty(node.path)) this.renameEditPath(node.path, nextPath);
        this.tabs = this.tabs.map(tab => tab.path === node.path ? Object.assign({}, tab, { path: nextPath, name: next }) : tab);
        this.renameIndexedPath(node.path, nextPath);
        await this.refreshDirNode(dir);
        if (this.filesMap.get(nextPath)) this.openPath(nextPath);
        this.notify('已重命名为 ' + next, 'ok');
      } catch (err) {
        console.warn(err);
        this.notify('重命名失败：' + (err.message || err), 'error');
      }
    },
    async deleteNode(node) {
      if (node && node.draft) {
        const ok = await this.confirmDialog({
          title: '放弃临时文件“' + node.name + '”？',
          message: '它还没有写入磁盘，关闭后内容会丢失。',
          icon: 'delete', danger: true, confirmText: '放弃'
        });
        if (!ok) return;
        this.discardEditPath(node.path);
        this.notify('已放弃临时文件', 'ok');
        return;
      }
      if (!node.handle) { this.notify('这个文件夹不支持删除操作', 'info'); return; }
      const ok = await this.confirmDialog({
        title: '删除“' + node.name + '”？',
        message: node.kind === 'directory' ? '目录及其内容会被删除，无法撤销。' : '文件会被删除到废纸篓或直接移除，无法撤销。',
        icon: 'delete', danger: true, confirmText: '删除'
      });
      if (!ok) return;
      try {
        const parent = await this.parentHandleOf(node.path);
        if (!parent) throw new Error('找不到上级目录');
        const removedDirs = node.kind === 'directory' ? 1 + this.countSubDirs(node) : 0;
        await parent.removeEntry(node.name, { recursive: node.kind === 'directory' });
        const gonePrefix = node.path + '/';
        const isGone = path => path === node.path || path.indexOf(gonePrefix) === 0;
        Object.keys(this.edits).filter(isGone).forEach(path => this.forgetEdit(path));
        this.tabs = this.tabs.filter(tab => !isGone(tab.path));
        if (this.activePath && isGone(this.activePath)) {
          this.destroyViewer();
          this.activeFile = null;
          this.activePath = '';
        }
        this.forgetIndexedPath(node.path);
        await this.refreshDirNode(dirnameOf(node.path));
        if (removedDirs) this.adjustDirCount(-removedDirs);
        this.notify('已删除 ' + node.name, 'ok');
      } catch (err) {
        console.warn(err);
        this.notify('删除失败：' + (err.message || err), 'error');
      }
    },
    /* Delete key: remove every selected row, one confirm dialog for the batch. */
    async deleteSelectedItems() {
      const items = this.selectedPaths
        .map(p => this.filesMap.get(p) || this.findTreeNode(p) || this.findIndexedFile(p))
        .filter(item => item && item.path);
      if (!items.length) return;
      /* Nested picks collapse: deleting a folder covers the files inside it. */
      const kept = [];
      items.slice().sort((a, b) => a.path.localeCompare(b.path)).forEach((item) => {
        if (kept.some(held => item.path === held.path || item.path.indexOf(held.path + '/') === 0)) return;
        kept.push(item);
      });
      const names = kept.map(item => item.name);
      const title = kept.length === 1 ? '删除“' + names[0] + '”？' : '删除选中的 ' + kept.length + ' 项？';
      const message = kept.length === 1
        ? (kept[0].kind === 'directory' ? '目录及其内容会被删除，无法撤销。' : '文件会被删除到废纸篓或直接移除，无法撤销。')
        : '选中的文件和文件夹（含内容）会被一起删除，无法撤销。';
      const ok = await this.confirmDialog({ title, message, icon: 'delete', danger: true, confirmText: '删除' });
      if (!ok) return;
      let removed = 0;
      for (const item of kept) {
        try {
          const parent = await this.parentHandleOf(item.path);
          if (!parent) throw new Error('找不到上级目录');
          const removedDirs = item.kind === 'directory' ? 1 + this.countSubDirs(item) : 0;
          await parent.removeEntry(item.name, { recursive: item.kind === 'directory' });
          const gonePrefix = item.path + '/';
          const isGone = p => p === item.path || p.indexOf(gonePrefix) === 0;
          Object.keys(this.edits).filter(isGone).forEach(p => this.discardEditPath(p));
          this.tabs = this.tabs.filter(tab => !isGone(tab.path));
          if (this.activePath && isGone(this.activePath)) {
            this.destroyViewer();
            this.activeFile = null;
            this.activePath = '';
          }
          this.forgetIndexedPath(item.path);
          await this.refreshDirNode(dirnameOf(item.path));
          if (removedDirs) this.adjustDirCount(-removedDirs);
          removed++;
        } catch (err) {
          console.warn(err);
          this.notify('删除 ' + item.name + ' 失败：' + (err.message || err), 'error');
        }
      }
      this.clearSelection();
      if (removed) this.notify('已删除 ' + removed + ' 项', 'ok');
    },
    /* Walk from the root handle to the folder that contains `path`. */
    async parentHandleOf(path) {
      const parts = normalizePath(path).split('/');
      parts.pop();
      let handle = this.dirHandle;
      if (!handle || !handle.values) return null;
      if (handle.queryPermission) {
        let permission = await handle.queryPermission({ mode: 'readwrite' });
        if (permission !== 'granted' && handle.requestPermission) permission = await handle.requestPermission({ mode: 'readwrite' });
        if (permission !== 'granted') { this.notify('需要读写权限才能修改文件', 'error'); return null; }
      }
      for (const part of parts) {
        handle = await handle.getDirectoryHandle(part);
      }
      return handle;
    },
    nodeMenuHtml(node) {
      return escapeHtml(node.name);
    }
  }
};
