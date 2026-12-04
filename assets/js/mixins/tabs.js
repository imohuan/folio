/* Open document tabs: shortcuts above the reader with a right-click menu. */
export const tabsMixin = {
  methods: {
    onTabWheel(event) {
      const bar = event.currentTarget;
      if (!bar || bar.scrollWidth <= bar.clientWidth) return;
      const delta = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (!delta) return;
      event.preventDefault();
      bar.scrollLeft += delta;
    },
    rememberTab(file) {
      if (!file || file.kind !== 'file') return;
      if (this.tabs.some(tab => tab.path === file.path)) return;
      this.tabs = this.tabs.concat([{
        path: file.path, name: file.name, kind: file.kind, size: file.size, type: file.type
      }]).slice(-14);
    },
    activateTab(path) {
      if (this.activeFile && this.activeFile.path === path) return;
      /* Switching tabs never asks: edits are kept per path and restored when
         that tab is opened again. Only closing/discarding prompts. */
      this.openPath(path, { skipGuard: true });
    },
    async closeTab(path) {
      const idx = this.tabs.findIndex(tab => tab.path === path);
      if (idx < 0) return;
      if (!(await this.guardDirty(path))) return;
      const wasActive = this.activeFile && this.activeFile.path === path;
      const next = this.tabs.slice();
      next.splice(idx, 1);
      this.tabs = next;
      if (!wasActive) return;
      const fallback = next[Math.min(idx, next.length - 1)];
      if (fallback) this.openPath(fallback.path);
      else this.showOverview();
    },
    async closeAllTabs() {
      const dirty = this.dirtyPaths.slice();
      if (dirty.length) {
        const ok = await this.confirmDialog({
          title: '关闭全部标签？',
          message: dirty.length + ' 个标签有未保存的修改，关闭后这些改动会丢失。',
          icon: 'warning', danger: true, confirmText: '继续关闭'
        });
        if (!ok) return;
        dirty.forEach(path => this.discardEditPath(path));
      }
      this.tabs = [];
      if (this.activeFile) this.showOverview();
    },
    async closeOtherTabs(path) {
      const dirty = this.dirtyPaths.filter(item => item !== path);
      if (dirty.length) {
        const ok = await this.confirmDialog({
          title: '关闭其他标签？',
          message: dirty.length + ' 个标签有未保存的修改，关闭后这些改动会丢失。',
          icon: 'warning', danger: true, confirmText: '继续关闭'
        });
        if (!ok) return;
        dirty.forEach(item => this.discardEditPath(item));
      }
      this.tabs = this.tabs.filter(tab => tab.path === path);
      if (!this.activeFile || this.activeFile.path !== path) this.openPath(path);
    },
    openTabMenu(event, tab) {
      this.menuOpen = false;
      this.viewerMenuOpen = false;
      this.tabMenu = {
        x: Math.min(event.clientX, window.innerWidth - 200),
        y: Math.min(event.clientY, window.innerHeight - 190),
        tab
      };
    },
    closeTabMenu() { this.tabMenu = null; },
    onDocClickCloseTabMenu(event) {
      if (!this.tabMenu) return;
      if (event.target.closest && event.target.closest('.tabmenu')) return;
      if (event.target.closest && event.target.closest('.tab')) return;
      this.tabMenu = null;
    },
    tabMenuAction(action) {
      const tab = this.tabMenu && this.tabMenu.tab;
      this.tabMenu = null;
      if (!tab) return;
      if (action === 'close') this.closeTab(tab.path);
      else if (action === 'others') this.closeOtherTabs(tab.path);
      else if (action === 'all') this.closeAllTabs();
      else if (action === 'copy') this.copyTextValue(tab.path);
      else if (action === 'download') this.downloadPath(tab.path);
    },
    closeTabAt(path) { this.closeTab(path); },
    openTabInNewWindow(path) {
      const url = new URL(location.href);
      url.hash = encodeURIComponent(path);
      window.open(url.href, '_blank', 'noopener');
    }
  }
};
