import { normalizePath, dirnameOf, escapeHtml } from '../core.js';

/* Sidebar tree context menu: copy paths, rename, delete, open, download. */
export const fileMenuMixin = {
  methods: {
    openNodeMenu(event, node) {
      if (!node) return;
      this.menuOpen = false;
      this.viewerMenuOpen = false;
      this.tabMenu = null;
      this.nodeMenu = { x: Math.min(event.clientX, innerWidth - 220), y: Math.min(event.clientY, innerHeight - 380), node };
    },
    closeNodeMenu() { this.nodeMenu = null; },
    onDocClickCloseNodeMenu(event) {
      if (!this.nodeMenu) return;
      if (event.target.closest && (event.target.closest('.nodmenu') || event.target.closest('.tree-row'))) return;
      this.nodeMenu = null;
    },
    async nodeMenuAction(action) {
      const node = this.nodeMenu && this.nodeMenu.node;
      this.nodeMenu = null;
      if (!node) return;
      if (action === 'open') { if (node.kind === 'directory') this.toggleFolder(node.path); else this.openFile(node); return; }
      if (action === 'copy-rel') return this.copyTextValue(node.path);
      if (action === 'download') return this.downloadPath(node.path);
      if (action === 'rename') return this.renameNode(node);
      if (action === 'delete') return this.deleteNode(node);
      if (action === 'new-file') return this.createEntry(node, 'file');
      if (action === 'new-folder') return this.createEntry(node, 'directory');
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
      node.loaded = false;
      node.children = null;
      await this.ensureDirLoaded(node);
      if (dirPath) this.expanded = Object.assign({}, this.expanded, { [dirPath]: true });
      this.collectEntries(this.root).forEach(entry => this.filesMap.set(entry.path, entry));
    },
    async revealNode(node) {
      if (!node) return;
      if (node.kind === 'file') { this.openFile(node); return; }
      this.expanded = Object.assign({}, this.expanded, { [node.path]: true });
      const found = this.findTreeNode(node.path);
      if (found && !found.loaded) await this.ensureDirLoaded(found);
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
        await this.reloadFolder();
        if (this.filesMap.get(nextPath)) this.openPath(nextPath);
        this.notify('已重命名为 ' + next, 'ok');
      } catch (err) {
        console.warn(err);
        this.notify('重命名失败：' + (err.message || err), 'error');
      }
    },
    async deleteNode(node) {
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
        await parent.removeEntry(node.name, { recursive: node.kind === 'directory' });
        this.forgetEdit(node.path);
        this.tabs = this.tabs.filter(tab => tab.path !== node.path);
        if (this.activePath === node.path) this.showOverview();
        await this.reloadFolder();
        this.notify('已删除 ' + node.name, 'ok');
      } catch (err) {
        console.warn(err);
        this.notify('删除失败：' + (err.message || err), 'error');
      }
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
