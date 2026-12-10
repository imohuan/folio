import { dirnameOf, normalizePath, joinPath, viewers, isEditableNode } from '../core.js';
import { collapseDragSelection, validateMoveTarget, movePreviewOffset, dropParentForRow } from './drag-utils.js';

/* Files dropped from the desktop and clipboard content. Writes always go
   through the directory handle, so the browser never needs a server. */
export const transferMixin = {
  data() {
    return {
      sidebarDropActive: false,
      sidebarDropPath: '',
      pasteTargetPath: '',
      selectedPaths: [],
      lastSelectedPath: '',
      hoveredPath: '',
      hoveredFolderPath: '',
      ctrlPressed: false,
      draftSeq: 0,
      moveDrag: null,
      moveDragTimer: 0,
      moveAutoScrollTimer: 0,
      moveDropPath: '',
      moveDropInvalid: false,
      moveDropReason: '',
      moveClickHandler: null,
      moveClickTimer: 0,
      treeClipboard: null,
      treeClickGuard: null
    };
  },
  computed: {
    dropIsRoot() {
      if (this.moveDrag && this.moveDrag.active) return this.moveDropPath === '' && !this.moveDropInvalid;
      return this.sidebarDropActive && this.sidebarDropPath === '';
    },
    dropIsRootInvalid() {
      return this.moveDrag && this.moveDrag.active && this.moveDropPath === '' && this.moveDropInvalid;
    }
  },
  methods: {
    beginTreeMove(event, node) {
      if (!event || event.button !== 0 || !node || !this.root) return;
      if (event.target && event.target.closest && event.target.closest('.tree-row__twist')) return;
      const selected = this.selectedPaths.includes(node.path) ? this.selectedPaths : [node.path];
      const entries = selected.map(path => {
        const found = this.findTreeNode(path) || this.findIndexedFile(path);
        if (found) return found;
        const indexed = this.indexEntries.find(entry => entry.path === path);
        return indexed ? Object.assign({}, indexed, { kind: 'file', handle: this.handleMap.get(path) }) : null;
      }).filter(Boolean);
      if (!entries.length || entries.some(entry => entry.draft || entry.virtual || !entry.path)) return;
      this.moveDrag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        items: collapseDragSelection(selected, entries),
        selectionPaths: collapseDragSelection(selected, entries).map(item => item.path),
        active: false
      };
      const onMove = moveEvent => this.updateTreeMove(moveEvent);
      const onUp = upEvent => this.finishTreeMove(upEvent);
      const onCancel = () => { this.cancelTreeMove(); this.clearMoveClickSuppression(); };
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onCancel, true);
      this.moveDrag.cleanup = () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onCancel, true);
      };
      this.moveDragTimer = window.setTimeout(() => {
        this.moveDragTimer = 0;
        if (this.moveDrag && !this.moveDrag.active) this.cancelTreeMove();
      }, 10000);
    },

    updateTreeMove(event) {
      const drag = this.moveDrag;
      if (!drag || event.pointerId !== drag.pointerId || !event.buttons) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.active && Math.hypot(dx, dy) < 7) return;
      if (!drag.active) {
        drag.active = true;
        if (this.root.demo || !this.dirHandle) {
          const reason = this.root.demo ? '示例文件夹是只读的，不能移动' : '当前文件夹不支持移动内容';
          this.notify(reason, 'info');
          this.cancelTreeMove();
          this.clearMoveClickSuppression();
          return;
        }
        this.suppressNextMoveClick();
        this.showMovePreview(drag);
      }
      event.preventDefault();
      drag.x = event.clientX;
      drag.y = event.clientY;
      this.updateMoveAutoScroll(event.clientY);
      this.positionMovePreview(drag);
      this.resolveMoveDropTarget(event.clientX, event.clientY);
    },

    updateMoveAutoScroll(pointerY) {
      const scroll = this.$refs.treeScroll;
      if (!scroll || !this.moveDrag || !this.moveDrag.active) return;
      const rect = scroll.getBoundingClientRect();
      const edge = 48;
      let speed = 0;
      if (pointerY < rect.top + edge) speed = -Math.ceil((rect.top + edge - pointerY) / 8);
      else if (pointerY > rect.bottom - edge) speed = Math.ceil((pointerY - (rect.bottom - edge)) / 8);
      if (!speed) {
        if (this.moveAutoScrollTimer) window.clearInterval(this.moveAutoScrollTimer);
        this.moveAutoScrollTimer = 0;
        return;
      }
      if (this.moveAutoScrollTimer) return;
      this.moveAutoScrollTimer = window.setInterval(() => {
        if (!this.moveDrag || !this.moveDrag.active) return this.stopMoveAutoScroll();
        const current = this.$refs.treeScroll;
        if (!current) return this.stopMoveAutoScroll();
        const box = current.getBoundingClientRect();
        const y = this.moveDrag.y;
        const delta = y < box.top + edge
          ? -Math.ceil((box.top + edge - y) / 8)
          : y > box.bottom - edge ? Math.ceil((y - (box.bottom - edge)) / 8) : 0;
        if (!delta) return this.stopMoveAutoScroll();
        const before = current.scrollTop;
        current.scrollTop += delta;
        if (current.scrollTop !== before) this.resolveMoveDropTarget(this.moveDrag.x, this.moveDrag.y);
      }, 16);
    },

    stopMoveAutoScroll() {
      if (this.moveAutoScrollTimer) window.clearInterval(this.moveAutoScrollTimer);
      this.moveAutoScrollTimer = 0;
    },

    showMovePreview(drag) {
      const preview = document.createElement('div');
      preview.className = 'tree-move-preview';
      preview.setAttribute('aria-hidden', 'true');
      const initial = movePreviewOffset(drag.startX, drag.startY, 198, 34);
      Object.assign(preview.style, {
        left: initial.x + 'px',
        top: initial.y + 'px',
        width: '198px',
        height: '34px'
      });
      drag.items.slice(0, 4).forEach((item, index) => {
        const card = document.createElement('span');
        card.className = 'tree-move-preview__row';
        card.style.transform = 'translate(' + (index * 2) + 'px,' + (index * -3) + 'px) rotate(' + (index * -.8) + 'deg)';
        card.style.zIndex = String(10 - index);
        const icon = document.createElement('span');
        icon.className = 'material-symbols-outlined tree-move-preview__icon';
        icon.textContent = item.kind === 'directory' ? 'folder' : 'draft';
        const name = document.createElement('span');
        name.className = 'tree-move-preview__name';
        name.textContent = item.name;
        card.append(icon, name);
        preview.appendChild(card);
      });
      const count = document.createElement('span');
      count.className = 'tree-move-preview__label';
      count.textContent = drag.items.length + ' 项';
      preview.appendChild(count);
      const reason = document.createElement('span');
      reason.className = 'tree-move-preview__reason';
      reason.hidden = true;
      preview.appendChild(reason);
      document.body.appendChild(preview);
      drag.preview = preview;
      drag.previewReason = reason;
    },

    positionMovePreview(drag) {
      if (!drag.preview) return;
      const offset = movePreviewOffset(drag.x, drag.y, 198, 34);
      drag.preview.style.left = offset.x + 'px';
      drag.preview.style.top = offset.y + 'px';
      drag.preview.style.transform = 'translate(0, 0)';
    },

    updateMovePreviewState() {
      const drag = this.moveDrag;
      if (!drag || !drag.preview) return;
      drag.preview.classList.toggle('is-invalid', this.moveDropInvalid);
      drag.previewReason.textContent = this.moveDropReason;
      drag.previewReason.hidden = !this.moveDropInvalid;
    },

    suppressNextMoveClick() {
      this.clearMoveClickSuppression();
      this.moveClickHandler = event => {
        event.preventDefault();
        event.stopPropagation();
        this.clearMoveClickSuppression();
      };
      window.addEventListener('click', this.moveClickHandler, true);
      this.moveClickTimer = window.setTimeout(() => this.clearMoveClickSuppression(), 250);
    },

    clearMoveClickSuppression() {
      if (this.moveClickHandler) window.removeEventListener('click', this.moveClickHandler, true);
      if (this.moveClickTimer) window.clearTimeout(this.moveClickTimer);
      this.moveClickHandler = null;
      this.moveClickTimer = 0;
    },

    resolveMoveDropTarget(x, y) {
      const hit = document.elementFromPoint(x, y);
      const row = hit && hit.closest && hit.closest('.tree-row');
      const scroll = this.$refs.treeScroll;
      const insideTree = !!(scroll && hit && scroll.contains(hit));
      const target = row
        ? dropParentForRow(row.getAttribute('data-path') || '', row.hasAttribute('aria-expanded'))
        : insideTree ? '' : null;
      if (target === null) {
        this.moveDropPath = row ? normalizePath(row.getAttribute('data-path') || '') : null;
        this.moveDropInvalid = false;
        this.moveDropReason = '';
      this.updateMovePreviewState();
      this.updateMovePreviewState();
        return;
      }
      this.moveDropPath = target;
      const check = validateMoveTarget(this.moveDrag.items, target);
      this.moveDropInvalid = !check.ok;
      this.moveDropReason = check.reason || (this.root.demo
        ? '示例文件夹是只读的，不能移动'
        : !this.dirHandle ? '当前文件夹不支持移动' : '');
      if (!check.ok || this.root.demo || !this.dirHandle) {
        this.moveDropInvalid = true;
        this.updateMovePreviewState();
        return;
      }
      this.updateMovePreviewState();
      const folder = target ? this.findTreeNode(target) : null;
      if (folder && !folder.loaded) this.ensureDirLoaded(folder);
      if (target) this.expanded = Object.assign({}, this.expanded, { [target]: true });
    },

    async finishTreeMove(event) {
      const drag = this.moveDrag;
      if (!drag || (drag.pointerId != null && event.pointerId !== drag.pointerId)) return;
      if (drag.active) this.resolveMoveDropTarget(event.clientX, event.clientY);
      const active = drag.active;
      const target = this.moveDropPath;
      const invalid = this.moveDropInvalid;
      const reason = this.moveDropReason;
      this.cancelTreeMove();
      if (!active) return;
      if (target === null) { this.notify('请把项目放到文件夹或根目录区域', 'info'); return; }
      if (invalid) { this.notify(reason, 'info'); return; }
      await this.moveTreeItems(drag.items, target);
    },

    cancelTreeMove() {
      if (this.moveDrag && this.moveDrag.cleanup) this.moveDrag.cleanup();
      if (this.moveDrag && this.moveDrag.preview) this.moveDrag.preview.remove();
      this.stopMoveAutoScroll();
      if (this.moveDragTimer) window.clearTimeout(this.moveDragTimer);
      this.moveDragTimer = 0;
      this.moveDrag = null;
      this.moveDropPath = '';
      this.moveDropInvalid = false;
      this.moveDropReason = '';
    },

    async moveTreeItems(items, targetPath) {
      const target = normalizePath(targetPath);
      const check = validateMoveTarget(items, target);
      if (!check.ok) { this.notify(check.reason, 'info'); return; }
      if (!this.dirHandle || this.root.demo) { this.notify('这个文件夹不支持移动内容', 'info'); return; }
      const targetHandle = await this.dirHandleForPath(target);
      if (!targetHandle) return;
      const expandedBefore = Object.assign({}, this.expanded);
      const moves = [];
      for (const item of items) {
        const parent = await this.parentHandleOf(item.path);
        if (!parent) return;
        let handle = item.handle;
        if (!handle || typeof handle.move !== 'function') {
          try {
            handle = item.kind === 'directory'
              ? await parent.getDirectoryHandle(item.name)
              : await parent.getFileHandle(item.name);
          } catch (err) { handle = null; }
        }
        if (!handle) { this.notify('找不到“' + item.name + '”', 'error'); return; }
        moves.push({ item, sourcePath: item.path, parent, handle });
      }
      const changed = [];
      const failed = [];
      for (const move of moves) {
        try {
          move.name = await this.uniqueNameInDir(target, move.item.name);
          move.nextPath = joinPath(target, move.name);
          if (typeof move.handle.move === 'function') {
            await move.handle.move(targetHandle, move.name);
          } else {
            await this.copyEntryToDirectory(move.handle, targetHandle, move.name);
            await move.parent.removeEntry(move.item.name, { recursive: move.item.kind === 'directory' });
          }
          changed.push(move);
        } catch (err) {
          console.warn(err);
          failed.push(move.item.name + '：' + (err.message || err));
        }
      }
      if (changed.length) await this.refreshTreeAfterMove(changed, expandedBefore);
      this.clearSelection();
      if (changed.length) this.notify('已移动 ' + changed.length + ' 项', 'ok');
      if (failed.length) this.notify('移动失败：' + failed[0], 'error');
    },

    async copyEntryToDirectory(source, target, name) {
      if (source.kind === 'file') {
        const file = await source.getFile();
        const handle = await target.getFileHandle(name, { create: true });
        const writable = await handle.createWritable();
        await writable.write(file);
        await writable.close();
        return;
      }
      const created = !(await this.entryExists(target, name));
      const folder = await target.getDirectoryHandle(name, { create: true });
      try {
        for await (const child of source.values()) {
          await this.copyEntryToDirectory(child, folder, child.name);
        }
      } catch (err) {
        if (created) await target.removeEntry(name, { recursive: true }).catch(() => {});
        throw err;
      }
    },

    async refreshTreeAfterMove(moves, expandedBefore) {
      const parents = new Set();
      const remap = path => {
        const move = moves.find(candidate => path === candidate.sourcePath || path.indexOf(candidate.sourcePath + '/') === 0);
        return move ? move.nextPath + path.slice(move.sourcePath.length) : path;
      };
      moves.forEach(({ sourcePath, nextPath }) => {
        parents.add(dirnameOf(sourcePath));
        parents.add(dirnameOf(nextPath));
        this.renameIndexedPath(sourcePath, nextPath);
      });
      const nextFiles = new Map();
      this.filesMap.forEach((entry, path) => {
        const nextPath = remap(path);
        if (nextPath !== path) {
          entry.path = nextPath;
          entry.name = nextPath.split('/').pop();
          entry.dirPath = dirnameOf(nextPath);
        }
        nextFiles.set(nextPath, entry);
      });
      this.filesMap = nextFiles;
      if (this.activeFile && this.activeFile.path) {
        const activePath = remap(this.activeFile.path);
        if (activePath !== this.activeFile.path) {
          this.activeFile.path = activePath;
          this.activeFile.name = activePath.split('/').pop();
          this.activeFile.dirPath = dirnameOf(activePath);
        }
      }
      if (this.selectedPaths.length) this.selectedPaths = this.selectedPaths.map(remap);
      for (const path of parents) await this.refreshDirNode(path);
      await this.restoreExpandedTree(expandedBefore, remap);
    },

    async restoreExpandedTree(expandedBefore, remap) {
      this.expanded = Object.assign({}, this.expanded, { '': true });
      const paths = Object.keys(expandedBefore || {})
        .filter(path => path && expandedBefore[path])
        .map(path => remap(path))
        .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
      for (const path of paths) {
        const parts = path.split('/');
        let walk = '';
        for (const part of parts.slice(0, -1)) {
          walk = walk ? walk + '/' + part : part;
          const parent = this.findTreeNode(walk);
          if (parent && parent.kind === 'directory' && !parent.loaded) await this.ensureDirLoaded(parent);
        }
        const node = this.findTreeNode(path);
        if (!node || node.kind !== 'directory') continue;
        if (!node.loaded) await this.ensureDirLoaded(node);
        this.expanded = Object.assign({}, this.expanded, { [path]: true });
      }
    },
    hasDraggedFiles(dataTransfer) {
      return !!dataTransfer && Array.from(dataTransfer.types || []).includes('Files');
    },

    dropTargetFromEvent(event) {
      const row = event.target && event.target.closest && event.target.closest('.tree-row');
      if (!row) return '';
      const path = normalizePath(row.getAttribute('data-path') || '');
      /* Aria-expanded is only set on folder rows, so this also works for a
         folder shown by the search filter before it was ever loaded. */
      return dropParentForRow(path, row.hasAttribute('aria-expanded'));
    },

    /* Selection follows the VS Code explorer: plain click clears the
       selection, Ctrl/Cmd+click toggles one row, Shift+click replaces with a
       visible range, Ctrl+A/Ctrl+I act on the scope folder. A selected folder
       implicitly carries every visible row inside it. */
    onTreeNodeSelect(node, event) {
      if (!node) return;
      const now = Date.now();
      if (this.treeClickGuard && this.treeClickGuard.path === node.path && now - this.treeClickGuard.at < 40) return;
      this.treeClickGuard = { path: node.path, at: now };
      const path = normalizePath(node.path);
      const hasCtrl = !!(event && (event.ctrlKey || event.metaKey));
      if (event && event.shiftKey) {
        const anchor = this.lastSelectedPath;
        const order = this.visibleRowPaths();
        const from = order.indexOf(anchor);
        const to = order.indexOf(path);
        if (anchor && from >= 0 && to >= 0) {
          const [start, end] = from < to ? [from, to] : [to, from];
          this.selectedPaths = order.slice(start, end + 1);
        } else {
          this.selectedPaths = [path];
        }
        this.lastSelectedPath = path;
        this.setActiveItem(path);
        return;
      }
      if (hasCtrl) {
        const set = new Set(this.selectedPaths);
        if (set.has(path)) set.delete(path); else set.add(path);
        this.selectedPaths = Array.from(set);
        this.lastSelectedPath = path;
        this.setActiveItem(path);
        return;
      }
      /* Plain left click: a single pick that also anchors the next Shift
         range. The clear happens before opening/toggling, so the click still
         opens the file or folder as usual. */
      this.selectedPaths = [path];
      this.lastSelectedPath = path;
      this.setActiveItem(path);
    },

    /* Ctrl+A / Ctrl+I work on the folder that holds the current selection
       (or the hovered row), over its visible rows only. */
    selectionScopeFolder() {
      const anchor = this.activeItemPath || this.lastSelectedPath || this.hoveredPath;
      if (!anchor) return '';
      const node = this.findTreeNode(anchor);
      if (node && node.kind === 'directory') return dirnameOf(node.path);
      return dirnameOf(anchor);
    },

    scopeRowPaths(dirPath) {
      const clean = normalizePath(dirPath);
      if (!clean) return this.visibleRowPaths();
      return this.visibleRowPaths().filter(path => path === clean || path.indexOf(clean + '/') === 0);
    },

    selectAllInScope() {
      const rows = this.scopeRowPaths(this.selectionScopeFolder());
      const scope = this.selectionScopeFolder();
      this.selectedPaths = rows.filter(row => row !== scope);
    },

    invertSelectionInScope() {
      const rows = this.scopeRowPaths(this.selectionScopeFolder());
      const set = new Set(this.selectedPaths);
      rows.forEach((row) => { if (set.has(row)) set.delete(row); else set.add(row); });
      this.selectedPaths = Array.from(set);
    },

    /* Rows in their visible order, so Shift ranges match what the user sees. */
    visibleRowPaths() {
      const out = [];
      const walk = (nodes) => {
        (nodes || []).forEach((node) => {
          out.push(node.path);
          if (node.kind === 'directory') walk(node.children);
        });
      };
      walk(this.visibleTree);
      return out;
    },

    /* A selected folder visually carries every visible row inside it. */
    filesUnder(path) {
      const node = this.findTreeNode(path);
      const out = [];
      if (!node || node.kind !== 'directory') return out;
      const walk = (children) => {
        (children || []).forEach((child) => {
          if (child.kind === 'file') out.push(child.path);
          else if (child.children) walk(child.children);
        });
      };
      walk(node.children);
      return out;
    },

    folderPathsUnder(path) {
      const node = this.findTreeNode(path);
      const out = [];
      if (!node || node.kind !== 'directory') return out;
      const walk = (children) => {
        (children || []).forEach((child) => {
          if (child.kind === 'directory') { out.push(child.path); walk(child.children); }
        });
      };
      walk(node.children);
      return out;
    },

    onTreeHover(event) {
      const row = event.target && event.target.closest && event.target.closest('.tree-row');
      /* The scroll container extends past the last row, so moving the pointer
         into the blank area below the tree still fires mouseover here — with
         no row under it. That must clear the stale hover, not keep it. */
      if (!row) {
        this.hoveredPath = '';
        this.hoveredFolderPath = '';
        return;
      }
      const path = normalizePath(row.getAttribute('data-path') || '');
      this.hoveredPath = path;
      this.hoveredFolderPath = row.hasAttribute('aria-expanded') ? path : dirnameOf(path);
    },

    onTreeHoverLeave() {
      this.pointerInTree = false;
      this.hoveredPath = '';
      this.hoveredFolderPath = '';
    },

    /* mouseover does not fire when moving from a row into the container's
       empty tail. Pointer coordinates do, so always resolve the row under the
       pointer and clear stale targets immediately. */
    onTreePointerMove(event) {
      const row = event.target && event.target.closest && event.target.closest('.tree-row');
      if (!row) {
        this.hoveredPath = '';
        this.hoveredFolderPath = '';
        return;
      }
      const path = normalizePath(row.getAttribute('data-path') || '');
      this.pointerInTree = true;
      this.hoveredPath = path;
      this.hoveredFolderPath = row.hasAttribute('aria-expanded') ? path : dirnameOf(path);
    },

    onCtrlState(event, pressed) {
      /* Pressing Ctrl inside an editor must not paint the paste dot. Releasing
         it always clears the mark, even when focus already moved into an
         editor, so the dot can never get stuck on a row. */
      if (pressed && this.isEditableTarget(event)) return;
      this.ctrlPressed = pressed;
      /* The dot only makes sense while the pointer sits on a tree row. When
         Ctrl is pressed outside the tree, the stale hover from the last
         mousemove must be dropped so no dot appears on a distant row. */
      if (!this.pointerInTree) this.hoveredPath = '';
    },

    onTreeEnter() {
      this.pointerInTree = true;
    },

    clearSelection() {
      this.selectedPaths = [];
      this.lastSelectedPath = '';
      this.setActiveItem('');
    },

    copyTreeSelection(mode) {
      if (!this.root || !this.dirHandle || this.root.demo) {
        this.notify(this.root && this.root.demo ? '示例文件夹是只读的，不能复制文件' : '这个文件夹不支持复制', 'info');
        return false;
      }
      const selected = this.selectedPaths.length
        ? this.selectedPaths
        : (this.activeItemPath ? [this.activeItemPath] : []);
      const entries = selected.map(path => {
        const found = this.findTreeNode(path) || this.findIndexedFile(path);
        if (found) return found;
        const indexed = this.indexEntries.find(entry => entry.path === path);
        return indexed ? Object.assign({}, indexed, { kind: 'file', handle: this.handleMap.get(path) }) : null;
      }).filter(Boolean);
      if (!entries.length) { this.notify('先选中要复制的文件或文件夹', 'info'); return false; }
      this.treeClipboard = {
        rootName: this.root.name,
        mode: mode === 'cut' ? 'cut' : 'copy',
        items: collapseDragSelection(selected, entries).map(entry => ({ path: entry.path, name: entry.name, kind: entry.kind }))
      };
      this.notify((this.treeClipboard.mode === 'cut' ? '已剪切 ' : '已复制 ') + this.treeClipboard.items.length + ' 项，按 Ctrl+V 粘贴', 'ok');
      return true;
    },

    onTreeCopy(event) {
      if (this.isEditableTarget(event)) return;
      event.preventDefault();
      this.copyTreeSelection('copy');
    },

    onTreeCut(event) {
      if (this.isEditableTarget(event)) return;
      event.preventDefault();
      this.copyTreeSelection('cut');
    },

    onTreePaste(event) {
      if (this.isEditableTarget(event)) return;
      event.preventDefault();
      const target = this.clipboardTargetPath();
      if (this.treeClipboard) this.pasteTreeClipboard(target);
      else this.onGlobalPaste(event);
    },

    isTreeClipboardItem(path) {
      if (!this.treeClipboard) return false;
      const clean = normalizePath(path);
      return this.treeClipboard.items.some(item =>
        clean === item.path || clean.indexOf(item.path + '/') === 0
      );
    },

    clipboardTargetPath() {
      return normalizePath(this.hoveredFolderPath || this.pasteTargetPath);
    },

    async pasteTreeClipboard(targetPath) {
      const clip = this.treeClipboard;
      if (!clip || !clip.items.length) return false;
      if (!this.root || !this.dirHandle || this.root.demo) {
        this.notify(this.root && this.root.demo ? '示例文件夹是只读的，不能粘贴文件' : '这个文件夹不支持粘贴', 'info');
        return false;
      }
      if (clip.rootName !== this.root.name) {
        this.notify('剪贴板来自其他文件夹，请重新复制', 'info');
        this.treeClipboard = null;
        return false;
      }
      const target = normalizePath(targetPath);
      const check = validateMoveTarget(clip.items, target);
      if (!check.ok) { this.notify(check.reason, 'info'); return false; }
      const expandedBefore = Object.assign({}, this.expanded);
      const targetHandle = await this.dirHandleForPath(target);
      if (!targetHandle) return false;
      let copied = 0;
      const failed = [];
      for (const item of clip.items) {
        let createdName = '';
        try {
          const parent = await this.parentHandleOf(item.path);
          if (!parent) throw new Error('找不到原文件');
          let source = item.kind === 'directory'
            ? await parent.getDirectoryHandle(item.name)
            : await parent.getFileHandle(item.name);
          const name = await this.uniqueNameInDir(target, item.name);
          createdName = name;
          await this.copyEntryToDirectory(source, targetHandle, name);
          copied++;
        } catch (err) {
          console.warn(err);
          /* A failed recursive copy can leave a partial target behind. Remove
             it so the next paste does not report a phantom duplicate. */
          if (createdName) await targetHandle.removeEntry(createdName, { recursive: true }).catch(() => {});
          failed.push(item.name + '：' + (err.message || err));
        }
      }
      if (copied && clip.mode === 'cut') {
        this.treeClipboard = null;
        for (const item of clip.items) {
          try {
            const parent = await this.parentHandleOf(item.path);
            if (parent) await parent.removeEntry(item.name, { recursive: item.kind === 'directory' });
            this.forgetIndexedPath(item.path);
          } catch (err) { console.warn(err); }
        }
      }
      if (copied) {
        const parents = new Set([target, ...clip.items.map(item => dirnameOf(item.path))]);
        for (const parent of parents) await this.refreshDirNode(parent);
        await this.restoreExpandedTree(expandedBefore, path => path);
        this.treeClipboard = null;
      }
      if (copied) this.notify((clip.mode === 'cut' ? '已移动 ' : '已粘贴 ') + copied + ' 项到 ' + (target || '根目录'), 'ok');
      if (failed.length) this.notify('粘贴失败：' + failed[0], 'error');
      return copied > 0;
    },

    /* Single writer for the active item, so the marker can never appear on
       two rows at once. */
    setActiveItem(path) {
      this.activeItemPath = normalizePath(path || '');
    },

    /* Paste lands in the folder under the mouse pointer. Holding Ctrl shows
       which folder will receive the content before Ctrl+V is pressed. */
    resolvePasteTarget() {
      return this.clipboardTargetPath();
    },

    dragHasDirectory(dataTransfer) {
      const items = Array.from((dataTransfer && dataTransfer.items) || []);
      for (const item of items) {
        if (item.kind !== 'file') continue;
        const entry = item.webkitGetAsEntry && item.webkitGetAsEntry();
        if (entry && entry.isDirectory) return true;
      }
      return false;
    },

    onSidebarDragOver(event) {
      if (!this.hasDraggedFiles(event.dataTransfer)) return;
      event.preventDefault();
      event.stopPropagation();
      const scroll = this.$refs.treeScroll;
      const target = event.target;
      const row = target && target.closest && target.closest('.tree-row');
      const insideTree = !!(scroll && target && scroll.contains(target));
      const path = row ? this.dropTargetFromEvent(event) : insideTree ? '' : null;
      if (this.dragHasDirectory(event.dataTransfer)) return;
      this.sidebarDropActive = true;
      this.sidebarDropPath = path === null ? null : (path === '' ? '' : path);
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      /* Hovering a folder while dragging expands it, so nested targets are
         reachable without interrupting the drag. Runs on every dragover so
         the guard above never blocks a first hover on a nested folder. */
      if (path) {
        const node = this.findTreeNode(path);
        if (node && node.kind === 'directory') {
          if (!node.loaded) this.ensureDirLoaded(node);
          this.expanded = Object.assign({}, this.expanded, { [path]: true });
        }
      }
    },

    onSidebarDragLeave(event) {
      const zone = event.currentTarget;
      if (event.relatedTarget && zone && zone.contains(event.relatedTarget)) return;
      this.sidebarDropActive = false;
      this.sidebarDropPath = '';
    },

    async onSidebarDrop(event) {
      const path = this.dropTargetFromEvent(event);
      this.sidebarDropActive = false;
      this.sidebarDropPath = '';
      if (!this.hasDraggedFiles(event.dataTransfer)) return;
      event.preventDefault();
      event.stopPropagation();
      this.dragActive = false;
      if (path === null) { this.notify('请把文件放到文件夹或根目录空白处', 'info'); return; }
      const files = Array.from(event.dataTransfer.files || []);
      if (!files.length) {
        this.notify('这里只支持拖入文件，文件夹请拖到欢迎页打开', 'info');
        return;
      }
      await this.saveDroppedFiles(path, files);
    },

    async saveDroppedFiles(dirPath, files) {
      const target = normalizePath(dirPath);
      if (!this.dirHandle) {
        this.notify(this.root && this.root.demo ? '示例文件夹是只读的，不能保存文件' : '这个文件夹不支持写入，请重新选择目录', 'error');
        return;
      }
      if (!(await this.dirHandleForPath(target))) return;
      let saved = 0;
      const failed = [];
      for (const file of files) {
        try {
          const path = await this.writeIncomingFile(target, file);
          if (path) saved++;
        } catch (err) {
          console.warn(err);
          failed.push(file.name + '：' + (err.message || err));
        }
      }
      if (saved) this.notify('已保存 ' + saved + ' 个文件到 ' + (target || '根目录'), 'ok');
      if (failed.length) this.notify(failed[0], 'error');
    },

    async writeIncomingFile(dirPath, file) {
      const dir = await this.dirHandleForPath(dirPath);
      if (!dir) return null;
      const name = await this.uniqueNameInDir(dirPath, file.name || '未命名文件');
      const handle = await dir.getFileHandle(name, { create: true });
      const writable = await handle.createWritable();
      await writable.write(file);
      await writable.close();
      const path = joinPath(dirPath, name);
      await this.refreshDirNode(dirPath);
      const entry = this.filesMap.get(path);
      if (entry) this.addIndexEntry(entry);
      return path;
    },

    async uniqueNameInDir(dirPath, wanted, ignorePath) {
      let name = String(wanted || '未命名文件').replace(/[\\/:*?"<>|]/g, '-').trim() || '未命名文件';
      const dot = name.lastIndexOf('.');
      const base = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : '';
      const dir = await this.dirHandleForPath(dirPath);
      for (let i = 0; i < 500; i++) {
        const candidate = i === 0 ? name : base + ' (' + i + ')' + ext;
        const path = joinPath(dirPath, candidate);
        const live = this.filesMap.get(path);
        const inMemory = path !== ignorePath && !!(live && live.draft);
        const onDisk = dir && await this.entryExists(dir, candidate);
        if (!inMemory && !onDisk) return candidate;
      }
      return base + '-' + Date.now() + ext;
    },

    addIndexEntry(entry) {
      if (!entry || !this.indexEntries.length) return;
      this.indexEntries = this.indexEntries
        .filter(item => item.path !== entry.path)
        .concat([{
          kind: 'file', name: entry.name, path: entry.path,
          size: entry.size || 0, lastModified: entry.lastModified || Date.now(),
          type: entry.type || '', dirPath: dirnameOf(entry.path), indexed: true
        }]);
      if (entry.handle) this.handleMap.set(entry.path, entry.handle);
    },

    /* One shared question for every clipboard path: is the user typing in an
       editor right now? When yes, the tree must not react at all. */
    isEditableTarget(event) {
      return isEditableNode(event && event.target);
    },

    onGlobalPaste(event) {
      if (!this.root || this.isEditableTarget(event) || (this.dialog && this.dialog.open)) return;
      if (event.defaultPrevented) return;
      if (this.treeClipboard) {
        const target = this.resolvePasteTarget();
        event.preventDefault();
        this.pasteTreeClipboard(target);
        return;
      }
      const dt = event.clipboardData;
      if (!dt) return;
      /* Any file kind pastes: images, video, audio, archives, whatever the
         clipboard exposes as a file. */
      const files = Array.from(dt.files || []);
      const text = dt.getData('text/plain');
      if (!files.length && !text) return;
      event.preventDefault();
      const target = this.resolvePasteTarget();
      if (files.length) {
        this.savePastedFiles(target, files).then((ok) => { if (ok) this.pasteTargetPath = ''; });
        return;
      }
      this.createDraftFromText(target, text).then((ok) => { if (ok) this.pasteTargetPath = ''; });
    },

    async savePastedFiles(dirPath, files) {
      const target = normalizePath(dirPath);
      if (!this.dirHandle) {
        this.notify(this.root && this.root.demo ? '示例文件夹是只读的，不能粘贴' : '这个文件夹不支持写入', 'error');
        return false;
      }
      if (!(await this.dirHandleForPath(target))) return false;
      let saved = 0;
      for (const file of files) {
        try {
          await this.writeIncomingFile(target, this.pastedImageFile(file));
          saved++;
        } catch (err) {
          console.warn(err);
          this.notify('粘贴失败：' + (err.message || err), 'error');
        }
      }
      if (saved) this.notify('已粘贴 ' + saved + ' 个文件到 ' + (target || '根目录'), 'ok');
      return saved > 0;
    },

    /* Keep the original file name and extension exactly as the clipboard
       provided it; a timestamp prefix is added only to avoid overwriting an
       existing file with the same name. */
    pastedImageFile(file) {
      const original = String(file.name || '').trim();
      if (original) return file;
      const type = String(file.type || '').toLowerCase();
      const ext = ({
        'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif',
        'image/webp': 'webp', 'image/bmp': 'bmp', 'image/avif': 'avif',
        'image/svg+xml': 'svg', 'image/tiff': 'tiff'
      })[type] || 'png';
      const stamp = new Date();
      const pad = n => String(n).padStart(2, '0');
      const name = 'pasted-image-' + stamp.getFullYear() + pad(stamp.getMonth() + 1) + pad(stamp.getDate()) +
        '-' + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds()) + '.' + ext;
      return new File([file], name, { type: file.type, lastModified: Date.now() });
    },

    async createDraftFromText(dirPath, text) {
      if (!this.root) return;
      if (!this.dirHandle) {
        this.notify(this.root.demo ? '示例文件夹是只读的，不能新建临时文件' : '这个文件夹不支持写入，请重新选择目录', 'error');
        return false;
      }
      const target = normalizePath(dirPath);
      if (!(await this.dirHandleForPath(target))) return false;
      await this.refreshDirNode(target);
      const name = await this.uniqueNameInDir(target, '未命名.md');
      const path = joinPath(target, name);
      const blob = new File([text], name, { type: 'text/markdown', lastModified: Date.now() });
      const entry = {
        kind: 'file', name, path, size: blob.size, lastModified: blob.lastModified,
        type: 'text/markdown', file: blob, dirPath: target,
        draft: true, virtual: true
      };
      this.insertEntry(this.root, entry);
      this.sortTree(this.root);
      this.filesMap.set(path, entry);
      this.edits = Object.assign({}, this.edits, {
        [path]: { value: text, original: text, dirty: true, draft: true }
      });
      this.expandAncestors(path);
      await this.openFile(entry, { silentHash: true });
      const code = viewers.get('code');
      if (code) {
        this.currentViewerId = code.id;
        this.destroyViewer();
        await this.$nextTick();
        await this.mountViewer(entry);
      }
      this.notify('已创建临时文件，保存后才会写入磁盘', 'info');
      return true;
    },

    sortTree(node) {
      if (!node || !node.children) return;
      node.children.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
        return String(a.name).localeCompare(String(b.name), 'zh-CN', { numeric: true, sensitivity: 'base' });
      });
      node.children.forEach(child => this.sortTree(child));
    },

    isDraftPath(path) {
      const hit = this.edits[path];
      const entry = this.filesMap.get(path);
      return !!((hit && hit.draft) || (entry && entry.draft));
    },

    async saveDraft(path) {
      const state = this.edits[path];
      let entry = this.filesMap.get(path);
      if (!state || !entry) return false;
      const dirPath = dirnameOf(path);
      const dir = await this.dirHandleForPath(dirPath);
      if (!dir) {
        this.notify('临时文件需要写入权限才能保存', 'error');
        return false;
      }
      try {
        const nextName = await this.uniqueNameInDir(dirPath, entry.name, path);
        const nextPath = joinPath(dirPath, nextName);
        const handle = await dir.getFileHandle(nextName, { create: true });
        const writable = await handle.createWritable();
        await writable.write(state.value);
        await writable.close();
        if (nextPath !== path) this.renameDraftPath(path, nextPath);
        entry = this.filesMap.get(nextPath) || entry;
        const file = new File([state.value], nextName, { type: 'text/markdown', lastModified: Date.now() });
        entry.name = nextName;
        entry.path = nextPath;
        entry.handle = handle;
        entry.file = file;
        entry.size = file.size;
        entry.lastModified = file.lastModified;
        entry.type = 'text/markdown';
        entry.draft = false;
        entry.virtual = false;
        this.filesMap.set(nextPath, entry);
        this.edits = Object.assign({}, this.edits, {
          [nextPath]: { value: state.value, original: state.value, dirty: false, draft: false }
        });
        this.tabs = this.tabs.map(tab => tab.path === nextPath ? Object.assign({}, tab, { draft: false }) : tab);
        await this.refreshDirNode(dirPath);
        const fresh = this.filesMap.get(nextPath);
        if (fresh) {
          fresh.draft = false;
          fresh.file = file;
          this.addIndexEntry(fresh);
        }
        this.notify('已保存 ' + nextName, 'ok');
        if (nextPath !== path) await this.openPath(nextPath);
        return true;
      } catch (err) {
        console.warn(err);
        this.notify('保存临时文件失败：' + (err.message || err), 'error');
        return false;
      }
    },

    renameDraftPath(from, to) {
      const entry = this.filesMap.get(from);
      this.filesMap.delete(from);
      if (entry) {
        entry.path = to;
        entry.name = to.split('/').pop();
        this.filesMap.set(to, entry);
      }
      const treeNode = this.findTreeNode(from);
      if (treeNode) {
        treeNode.path = to;
        treeNode.name = to.split('/').pop();
      }
      const state = this.edits[from];
      if (state) {
        const next = Object.assign({}, this.edits);
        delete next[from];
        next[to] = state;
        this.edits = next;
      }
      if (this.tabs.some(tab => tab.path === from)) {
        this.tabs = this.tabs.map(tab => tab.path === from
          ? Object.assign({}, tab, { path: to, name: to.split('/').pop() })
          : tab);
      }
      if (this.activePath === from) this.activePath = to;
      if (this.activeFile && this.activeFile.path === from) this.activeFile = entry || this.activeFile;
      if (this.root) this.sortTree(this.root);
    },

    removeDraftPath(path) {
      const entry = this.filesMap.get(path);
      if (!entry || !entry.draft) return;
      this.filesMap.delete(path);
      const parentPath = dirnameOf(path);
      const parent = this.findTreeNode(parentPath);
      if (parent && parent.children) {
        parent.children = parent.children.filter(child => child.path !== path);
      }
      this.tabs = this.tabs.filter(tab => tab.path !== path);
      if (this.activePath === path) {
        this.destroyViewer();
        this.activeFile = null;
        this.activePath = '';
      }
    },

    discardEditPath(path) {
      if (this.isDraftPath(path)) this.removeDraftPath(path);
      this.forgetEdit(path);
    },

    async pasteIntoFolder(dirPath) {
      const target = dirPath ? normalizePath(dirPath) : this.resolvePasteTarget();
      this.pasteTargetPath = target;
      this.nodeMenu = null;
      if (this.treeClipboard) return this.pasteTreeClipboard(target);
      if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            const imageType = (item.types || []).find(type => type.startsWith('image/'));
            if (imageType) {
              const blob = await item.getType(imageType);
              const ok = await this.savePastedFiles(target, [new File([blob], 'pasted-image', { type: imageType })]);
              if (ok) this.pasteTargetPath = '';
              return;
            }
          }
          /* Non-image clipboard files: take the first file type offered. */
          for (const item of items) {
            const fileType = (item.types || []).find(type => type !== 'text/plain' && type !== 'text/html' && !type.startsWith('image/'));
            if (fileType) {
              const blob = await item.getType(fileType);
              const ext = String(fileType.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'bin';
              /* Clipboard blobs carry no name, so a neutral name keeps the
                 MIME-derived extension; files dragged or named keep theirs. */
              const ok = await this.savePastedFiles(target, [new File([blob], 'clipboard-' + ext, { type: fileType })]);
              if (ok) this.pasteTargetPath = '';
              return;
            }
          }
          for (const item of items) {
            if ((item.types || []).includes('text/plain')) {
              const blob = await item.getType('text/plain');
              const ok = await this.createDraftFromText(target, await blob.text());
              if (ok) this.pasteTargetPath = '';
              return;
            }
          }
          this.notify('剪贴板里没有可粘贴的图片或文本', 'info');
          return;
        } catch (err) {
          console.warn(err);
        }
      }
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        try {
          const text = await navigator.clipboard.readText();
          if (text) {
            const ok = await this.createDraftFromText(target, text);
            if (ok) this.pasteTargetPath = '';
            return;
          }
        } catch (err) { console.warn(err); }
      }
      this.notify('浏览器不允许直接读取剪贴板，请点一下页面后按 Ctrl+V', 'info');
    }
  }
};
