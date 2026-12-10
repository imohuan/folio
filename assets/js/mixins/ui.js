/* Theme, toasts, command palette, keyboard shortcuts, sidebar resizing. */
import { escapeHtml, extOf, iconForName, isEditableNode } from '../core.js';
import { materialIconClass } from '../../material-icons/icons.js';

export const uiMixin = {
  methods: {
    fileIcon(file) { return iconForName(file.name, false); },
    hasMaterialIcon(name, isDir) { return !!(this.materialIconsReady && materialIconClass(name, isDir, false)); },
    materialIconClass(name, isDir, isOpen) { return materialIconClass(name, isDir, isOpen); },
    fileKind(file) { return String(file.kind || ''); },
    formatDate(value) {
      if (!value) return '—';
      const date = new Date(value);
      const sameYear = date.getFullYear() === new Date().getFullYear();
      return new Intl.DateTimeFormat('zh-CN', sameYear ? { month: '2-digit', day: '2-digit' } : { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
    },
    fileRow(file, query) {
      return {
        key: 'file:' + file.path, kind: 'file', icon: iconForName(file.name, false),
        title: file.name, subtitle: file.path, ext: extOf(file.name),
        html: query ? this.highlightName(file.name, query) : escapeHtml(file.name),
        run: () => this.openFile(file)
      };
    },
    highlightName(name, query) {
      const q = String(query || '').trim();
      if (!q) return escapeHtml(name);
      const idx = name.toLowerCase().indexOf(q.toLowerCase());
      if (idx < 0) return escapeHtml(name);
      return escapeHtml(name.slice(0, idx)) + '<mark>' + escapeHtml(name.slice(idx, idx + q.length)) + '</mark>' + escapeHtml(name.slice(idx + q.length));
    },
    /* `replace` removes an earlier toast with that tag so one action shows one message. */
    notify(message, type, options) {
      const opts = options || {};
      if (opts.replace) this.toasts = this.toasts.filter(t => t.tag !== opts.replace);
      const id = ++this.toastSeq;
      const icons = { ok: 'check_circle', success: 'check_circle', error: 'error', warn: 'warning', info: 'info' };
      this.toasts.push({ id, message, type: type || 'info', icon: icons[type] || 'info', tag: opts.tag || '' });
      setTimeout(() => { this.toasts = this.toasts.filter(t => t.id !== id); }, type === 'error' ? 4200 : 2600);
    },
    applyTheme(value) {
      document.documentElement.setAttribute('data-theme', value);
      const light = document.getElementById('hljs-light');
      const dark = document.getElementById('hljs-dark');
      if (light) light.disabled = value === 'dark';
      if (dark) dark.disabled = value !== 'dark';
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', value === 'dark' ? '#141412' : '#f6f4ef');
    },
    toggleTheme() {
      const next = this.theme === 'dark' ? 'light' : 'dark';
      this.theme = next;
      localStorage.setItem('folio.theme', this.theme);
      /* Picking a theme by hand turns the explicit setting into that value. */
      if (this.settings && this.settings.general && this.settings.general.theme !== next) this.updateSetting('general', 'theme', next);
    },
    toggleMenu() { this.menuOpen = !this.menuOpen; this.viewerMenuOpen = false; },
    toggleViewerMenu() { this.viewerMenuOpen = !this.viewerMenuOpen; this.menuOpen = false; },
    closeMenus() { this.menuOpen = false; this.viewerMenuOpen = false; this.recentMenuOpen = false; },
    openPalette() {
      this.menuOpen = false;
      this.paletteOpen = true;
      this.paletteQuery = '';
      this.paletteIndex = 0;
      this.$nextTick(() => { if (this.$refs.paletteInput) this.$refs.paletteInput.focus(); });
    },
    movePalette(delta) {
      if (!this.paletteRows.length) return;
      this.paletteIndex = (this.paletteIndex + delta + this.paletteRows.length) % this.paletteRows.length;
      this.$nextTick(() => {
        const list = document.querySelectorAll('.palette__row');
        if (list[this.paletteIndex]) list[this.paletteIndex].scrollIntoView({ block: 'nearest' });
      });
    },
    runPaletteRow(row) {
      this.paletteOpen = false;
      if (row && typeof row.run === 'function') row.run();
    },
    runPalette() { this.runPaletteRow(this.paletteRows[this.paletteIndex]); },
    openPlugins() {
      this.menuOpen = false;
      this.pluginsOpen = true;
      if (!this.pluginsFetched) this.loadAvailablePlugins();
    },
    openShortcuts() { this.menuOpen = false; this.shortcutsOpen = true; },
    toggleToc() {
      if (!this.outline.length) { this.notify('这个文件没有可用的标题目录', 'info'); return; }
      this.tocOpen = !this.tocOpen;
      this.menuOpen = false;
    },
    toggleHidden() {
      this.showHidden = !this.showHidden;
      localStorage.setItem('folio.showHidden', String(this.showHidden));
      this.menuOpen = false;
      if (this.dirHandle) this.reloadFolder();
    },
    onWindowResize() { if (window.innerWidth > 860) this.sidebarOpen = true; },
    startResize(event) {
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = this.sidebarWidth;
      this.resizing = true;
      /* 300px keeps the brand, the folder picker and the tree readable; it was
         220px, which clipped the folder row. */
      /* 620 is the widest the tree gets before the document column suffers. */
      const move = (ev) => { this.sidebarWidth = Math.max(300, Math.min(620, startWidth + ev.clientX - startX)); };
      const up = () => {
        this.resizing = false;
        localStorage.setItem('folio.sidebarWidth', String(this.sidebarWidth));
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
    },
    resetSidebarWidth() { this.sidebarWidth = 312; localStorage.setItem('folio.sidebarWidth', '312'); },
    /* Every keyboard and clipboard entry point asks the same question:
       "is the user typing right now?" so the tree never steals editor keys. */
    isEditableTarget(event) {
      return isEditableNode(event && event.target);
    },
    onGlobalKeydown(event) {
      const typing = this.isEditableTarget(event);
      const meta = this.isMac ? event.metaKey : event.ctrlKey;
      const key = String(event.key || '').toLowerCase();
      /* Ctrl/⌘+S saves the active editor buffer, wherever focus is. */
      if (meta && key === 's') {
        event.preventDefault();
        if (this.activePath && this.isDirty(this.activePath)) this.saveActive();
        return;
      }
      if (meta && key === 'k') { event.preventDefault(); this.openPalette(); return; }
      if (meta && key === 'b') { event.preventDefault(); this.sidebarOpen = !this.sidebarOpen; return; }
      if (meta && key === 'o') { event.preventDefault(); this.pickFolder(); return; }
      /* An editable editor owns Ctrl+C / X / V / A / I. Without this guard the
         tree steals them: a copy turns into "已复制 N 项" and a paste writes
         files instead of text. */
      if (typing && meta && ['c', 'v', 'x', 'a', 'i'].includes(key)) return;
      if (meta && key === 'c') {
        if (this.selectedPaths.length || this.activeItemPath) {
          event.preventDefault();
          this.copyTreeSelection();
        }
        return;
      }
      if (meta && key === 'v') {
        if (this.treeClipboard) {
          event.preventDefault();
          this.pasteTreeClipboard(this.resolvePasteTarget());
        }
        return;
      }
      if (meta && key === 'x') {
        if (this.selectedPaths.length || this.activeItemPath) {
          event.preventDefault();
          this.copyTreeSelection('cut');
        }
        return;
      }
      if (meta && key === 'a') { event.preventDefault(); this.selectAllInScope(); return; }
      if (meta && key === 'i') { event.preventDefault(); this.invertSelectionInScope(); return; }
      /* Ctrl+I is gone: selection is toggled by clicking rows directly. */
      if (event.key === 'Escape') {
        this.menuOpen = false; this.viewerMenuOpen = false; this.paletteOpen = false;
        this.pluginsOpen = false; this.shortcutsOpen = false; this.dragActive = false;
        this.treeClipboard = null;
        this.tabMenu = null;
        this.nodeMenu = null;
        this.clearSelection();
        return;
      }
      if (meta && (key === 'w' || key === 'W')) {
        if (this.activeFile) { event.preventDefault(); this.closeTab(this.activeFile.path); }
        return;
      }
      /* Plain typing keys never reach the tree shortcuts below. */
      if (typing) return;
      /* Delete removes the current selection (files and/or folders). */
      if (event.key === 'Delete' && this.selectedPaths.length) {
        event.preventDefault();
        this.deleteSelectedItems();
        return;
      }
      if (event.key === '/' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        if (this.sidebarOpen && this.$refs.filterInput) this.$refs.filterInput.focus();
        return;
      }
      if (key === '?') { event.preventDefault(); this.openShortcuts(); return; }
      if (key === 't') { this.toggleToc(); return; }
      if (event.shiftKey && key === 'd') { this.toggleTheme(); return; }
    }
  }
};
