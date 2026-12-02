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
      this.openPath(path);
    },
    closeTab(path) {
      const idx = this.tabs.findIndex(tab => tab.path === path);
      if (idx < 0) return;
      const wasActive = this.activeFile && this.activeFile.path === path;
      const next = this.tabs.slice();
      next.splice(idx, 1);
      this.tabs = next;
      if (!wasActive) return;
      const fallback = next[Math.min(idx, next.length - 1)];
      if (fallback) this.openPath(fallback.path);
      else this.showOverview();
    },
    closeAllTabs() {
      this.tabs = [];
      if (this.activeFile) this.showOverview();
    },
    closeOtherTabs(path) {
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
