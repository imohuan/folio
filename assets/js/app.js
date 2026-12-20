import {
  viewers, Folio, escapeHtml, formatSize, extOf, iconForName, kindForName,
  normalizePath, compareNodes, KIND_LABELS, collator
} from './core.js';
import { registerBuiltins } from './viewers/index.js';
import { applyEditorOptions } from './viewers/code.js';
import { FileNode } from './components/file-node.js';
import { defineWindowControls } from './components/window-controls.js';
import './fs.js';
import { FolderMenu } from './components/folder-menu.js';
import { SettingsPanel } from './components/settings-panel.js';
import { FolioSelect } from './components/folio-select.js';
import { FolioSlider } from './components/folio-slider.js';
import { FolioDialog } from './components/folio-dialog.js';
import { SpaceMap } from './components/space-map.js';
import { folderMixin } from './mixins/folders.js';
import { previewMixin } from './mixins/preview.js';
import { tabsMixin } from './mixins/tabs.js';
import { editsMixin } from './mixins/edits.js';
import { dialogsMixin } from './mixins/dialogs.js';
import { fileMenuMixin } from './mixins/filemenu.js';
import { transferMixin } from './mixins/transfer.js';
import { pluginsMixin } from './mixins/plugins.js';
import { uiMixin } from './mixins/ui.js';
import { settingsMixin } from './mixins/settings.js';
import { loadSettings, applySettings } from './settings.js';
import * as SettingsModule from './settings.js';
import { registerServiceWorker } from './pwa.js';
import { initMaterialIcons } from '../material-icons/icons.js';

// Exposed before viewers register, so plugins can declare their own settings group.
const FolioSettingsApi = {
  register: SettingsModule.registerSettingsSection,
  sections: SettingsModule.settingsSections,
  section: SettingsModule.settingsSection,
  defaults: SettingsModule.defaultSettings,
  load: SettingsModule.loadSettings,
  viewer: SettingsModule.viewerSettings,
  viewerSettings: SettingsModule.viewerSettings
};
window.FolioSettings = FolioSettingsApi;
registerBuiltins();
/* 软件端（被宿主 iframe 嵌入）顶栏右上角的三个窗口控件：<folio-window-controls> */
defineWindowControls();

const app = Vue.createApp({
  components: { FileNode, FolderMenu, SettingsPanel, FolioDialog, SpaceMap },
  mixins: [folderMixin, previewMixin, tabsMixin, editsMixin, dialogsMixin, fileMenuMixin, transferMixin, pluginsMixin, uiMixin, settingsMixin],
  provide() { return { folioApp: this, materialIconsReady: () => this.materialIconsReady }; },
  data() {
    return {
      root: null,
      dirHandle: null,
      filesMap: new Map(),
      expanded: {},
      activeFile: null,
      activePath: '',
      currentViewerId: '',
      viewerLoading: false,
      viewerError: '',
      viewerActions: [],
      outline: [],
      readProgress: 0,
      activeHeading: '',
      currentViewerTheme: '',
      previewFullscreen: false,
      tocOpen: true,
      filter: '',
      showHidden: false,
      skipHeavy: true,
      theme: 'light',
      /* 被宿主 iframe 嵌入 = 软件端界面（无 logo、顶部状态条 + 窗口控件） */
      embedded: document.documentElement.classList.contains('is-embedded'),
    sidebarWidth: 312,
      resizing: false,
      sidebarOpen: true,
      menuOpen: false,
      viewerMenuOpen: false,
      pluginsOpen: false,
      shortcutsOpen: false,
      paletteOpen: false,
      paletteQuery: '',
      paletteIndex: 0,
      pluginUrl: '',
      pluginLoading: false,
      availablePlugins: [],
      pluginsFetched: false,
      toasts: [],
      loading: false,
      loadLabel: '',
      loadDone: 0,
      loadTotal: 0,
      dragActive: false,
      selectedPaths: [],
      lastSelectedPath: '',
      activeItemPath: '',
      hoveredPath: '',
      hoveredFolderPath: '',
      pointerInTree: false,
      ctrlPressed: false,
      mountToken: 0,
      cleanupFn: null,
      currentCtx: null,
      abortCtrl: null,
      toastSeq: 0,
      recent: null,
      recentFolders: [],
      recentMenuOpen: false,
      tabs: [],
      tabMenu: null,
      nodeMenu: null,
      indexEntries: [],
      handleMap: new Map(),
      indexState: { running: false, scanned: 0, dirs: 0, skipped: 0, error: '' },
      dirLoading: {},
      expandBusy: false,
      expandAllOn: false,
      viewerRevision: 0,
      viewerToolsCount: 0,
      materialIconsReady: 0,
      settings: loadSettings(),
      isMac: /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
    };
  },
  computed: {
    selectedSet() {
      const out = {};
      this.selectedPaths.forEach(path => { out[path] = true; });
      return out;
    },
    clipboardSet() {
      const out = {};
      if (!this.treeClipboard) return out;
      this.treeClipboard.items.forEach(item => { out[item.path] = true; });
      return out;
    },
    allFiles() {
      const out = [];
      const walk = (node) => {
        if (!node) return;
        if (node.kind === 'file') { out.push(node); return; }
        (node.children || []).forEach(walk);
      };
      walk(this.root);
      return out;
    },
    searchFiles() { return this.indexEntries.length ? this.indexEntries : this.allFiles; },
    fileCount() { return this.searchFiles.length; },
    folderCount() {
      if (this.indexEntries.length && this.indexState.dirs) return this.indexState.dirs;
      let count = 0;
      const walk = (node) => {
        (node.children || []).forEach((child) => {
          if (child.kind === 'directory') { count++; walk(child); }
        });
      };
      walk(this.root || {});
      return count;
    },
    totalSize() { return this.searchFiles.reduce((sum, f) => sum + (f.size || 0), 0); },
    viewers() { void this.viewerRevision; return viewers.list().filter(v => v.id !== 'fallback'); },
    compatibleViewers() {
      if (!this.activeFile) return [];
      const matches = viewers.candidates(this.activeFile).filter(v => v.id !== 'fallback');
      return matches.length ? matches : viewers.candidates(this.activeFile);
    },
    activeViewer() {
      return viewers.get(this.currentViewerId) || viewers.get('fallback') || { id: '', name: '查看器', icon: 'article' };
    },
    visibleTree() {
      if (!this.root) return [];
      const query = this.filter.trim().toLowerCase();
      if (query) {
        const matches = this.searchFiles.filter(f => f.path.toLowerCase().includes(query));
        if (matches.length) {
          const root = { kind: 'directory', name: this.root.name, path: '', children: [] };
          matches.slice(0, 200).forEach((file) => {
            const entry = Object.assign({}, file, { kind: 'file' });
            this.insertEntry(root, entry);
          });
          return root.children;
        }
      }
      const prune = (node) => {
        if (!this.showHidden && node.name.startsWith('.')) return null;
        if (node.kind === 'file') return node;
        const children = (node.children || []).map(prune).filter(Boolean);
        /* Keep empty folders visible: the 0 badge already tells the user the
           folder holds nothing, and hiding it looked like data loss. */
        return Object.assign({}, node, { children });
      };
      return (this.root.children || []).map(prune).filter(Boolean);
    },
    pathParts() {
      if (!this.activePath) return [];
      const parts = this.activePath.split('/');
      return parts.map((name, i) => ({ name, path: parts.slice(0, i + 1).join('/') }));
    },
    recentFiles() {
      return this.searchFiles
        .filter(f => this.showHidden || !f.name.startsWith('.'))
        .sort((a, b) => (b.lastModified || 0) - (a.lastModified || 0))
        .slice(0, 6);
    },
    firstMarkdown() {
      return this.allFiles.find(f => /\.(md|mdx|mdc|markdown)$/i.test(f.name))
        || this.searchFiles.find(f => /\.(md|mdx|mdc|markdown)$/i.test(f.name)) || null;
    },
    typeStats() {
      const counts = {};
      this.searchFiles.forEach((f) => { const kind = kindForName(f.name); counts[kind] = (counts[kind] || 0) + 1; });
      const total = this.searchFiles.length || 1;
      return Object.keys(KIND_LABELS).filter(k => counts[k]).map(kind => ({
        kind, label: KIND_LABELS[kind], count: counts[kind], percent: Math.max(4, Math.round(counts[kind] / total * 100))
      }));
    },
    pendingPlugins() { void this.viewerRevision; return this.availablePlugins.filter(p => !viewers.get(p.id)); },
    paletteRows() {
      const query = this.paletteQuery.trim().toLowerCase();
      const commands = [
        { key: 'cmd-open', kind: 'command', icon: 'folder_open', title: '打开文件夹', subtitle: '从本地选择一个目录', run: () => this.pickFolder() },
        { key: 'cmd-recent', kind: 'command', icon: 'history', title: '打开最近的文件夹', subtitle: this.recent ? this.recent.name : '尚未记录', run: () => this.openRecent() },
        { key: 'cmd-theme', kind: 'command', icon: this.theme === 'dark' ? 'light_mode' : 'dark_mode', title: this.theme === 'dark' ? '切换到浅色主题' : '切换到深色主题', subtitle: '外观', run: () => this.toggleTheme() },
        ...(this.activeFile ? [
          { key: 'cmd-copy-path', kind: 'command', icon: 'content_copy', title: '复制当前文件路径', subtitle: this.activeFile.path, run: () => this.copyPath() },
          { key: 'cmd-download', kind: 'command', icon: 'download', title: '下载当前文件', subtitle: this.activeFile.name, run: () => this.downloadActive() }
        ] : []),
        { key: 'cmd-plugins', kind: 'command', icon: 'extension', title: '查看器与插件', subtitle: '扩展新的文件类型', run: () => this.openPlugins() },
        { key: 'cmd-shortcuts', kind: 'command', icon: 'keyboard', title: '键盘快捷键', subtitle: '按 ? 随时打开', run: () => this.openShortcuts() },
        { key: 'cmd-overview', kind: 'command', icon: 'dashboard', title: '文件夹概览', subtitle: '回到统计与最近修改', run: () => this.showOverview() }
      ].filter(row => !query || row.title.toLowerCase().includes(query) || row.subtitle.toLowerCase().includes(query));
      if (!query) {
        const rows = commands.slice();
        this.recentFiles.slice(0, 5).forEach(f => rows.push(this.fileRow(f, '')));
        return rows;
      }
      const files = this.searchFiles
        .filter(f => f.path.toLowerCase().includes(query))
        .sort((a, b) => {
          const an = a.name.toLowerCase().indexOf(query);
          const bn = b.name.toLowerCase().indexOf(query);
          return (an < 0 ? 1000 + a.path.length : an) - (bn < 0 ? 1000 + b.path.length : bn);
        })
        .slice(0, 60)
        .map(f => this.fileRow(f, this.paletteQuery.trim()));
      return files.concat(commands);
    }
  },
  watch: {
    paletteRows() { this.paletteIndex = 0; },
    theme(value) { this.applyTheme(value); if (this.activeFile && value !== this.currentViewerTheme) this.remountForTheme(); }
  },
  created() {
    this.theme = localStorage.getItem('folio.theme')
      || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const width = Number(localStorage.getItem('folio.sidebarWidth'));
    if (width >= 300 && width <= 620) this.sidebarWidth = width;
    this.skipHeavy = localStorage.getItem('folio.skipHeavy') !== 'false';
    this.showHidden = localStorage.getItem('folio.showHidden') === 'true';
  },
  mounted() {
    this.applyTheme(this.theme);
    initMaterialIcons().then((ok) => {
      if (ok) this.materialIconsReady = (this.materialIconsReady || 0) + 1;
    });
    window.addEventListener('folio-material-icons-changed', this.onMaterialIconsChanged);
    applySettings(this.settings);
    this.applyThemePreference((this.settings.general || {}).theme || 'system');
    if (window.innerWidth <= 860) this.sidebarOpen = false;
    Folio._notify = (message, type) => this.notify(message, type);
    Folio._open = (path) => this.openPath(path);
    this.viewerUnsubscribe = viewers.onChange(() => {
      this.viewerRevision++;
      this.onViewersChanged();
      this.refreshSettingsSchema();
    });
    this.loadAvailablePlugins();
    this.loadRecentMeta().then(() => this.resumeFolderFromQuery());
    this.$nextTick(() => {
      if (this.$refs.filterInput) this.$refs.filterInput.blur();
    });
    window.addEventListener('keydown', this.onGlobalKeydown);
    window.addEventListener('keydown', this.onCtrlDown);
    window.addEventListener('keyup', this.onCtrlUp);
    document.addEventListener('click', this.closeMenus);
    document.addEventListener('pointerdown', this.onDocClickCloseTabMenu);
    document.addEventListener('pointerdown', this.onDocClickCloseNodeMenu);
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('popstate', this.onHistoryPop);
    window.addEventListener('beforeunload', this.guardUnload);
    document.addEventListener('dragover', this.onDocDragOver);
    document.addEventListener('dragleave', this.onDocDragLeave);
    document.addEventListener('drop', this.onDocDrop);
    document.addEventListener('paste', this.onGlobalPaste);
  },
  beforeUnmount() {
    this.destroyViewer();
    window.removeEventListener('folio-material-icons-changed', this.onMaterialIconsChanged);
    if (this.viewerUnsubscribe) this.viewerUnsubscribe();
    window.removeEventListener('keydown', this.onGlobalKeydown);
    window.removeEventListener('keydown', this.onCtrlDown);
    window.removeEventListener('keyup', this.onCtrlUp);
    document.removeEventListener('click', this.closeMenus);
    document.removeEventListener('pointerdown', this.onDocClickCloseTabMenu);
    document.removeEventListener('pointerdown', this.onDocClickCloseNodeMenu);
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('popstate', this.onHistoryPop);
    window.removeEventListener('beforeunload', this.guardUnload);
    document.removeEventListener('dragover', this.onDocDragOver);
    document.removeEventListener('dragleave', this.onDocDragLeave);
    document.removeEventListener('drop', this.onDocDrop);
    document.removeEventListener('paste', this.onGlobalPaste);
    if (this.abortCtrl) this.abortCtrl.abort();
  },
  methods: {
    escapeHtml, formatSize, extOf,
    applyEditorOptions,
    onBootError(message) { this.notify(message, 'error'); },
    onCtrlDown(event) { this.onCtrlState(event, event.ctrlKey || event.metaKey); },
    onCtrlUp(event) { this.onCtrlState(event, false); },
    fileIconFromName(file) { return iconForName(file.name, false); },
    onMaterialIconsChanged() { this.materialIconsReady = (this.materialIconsReady || 0) + 1; },
    fileKindFromName(file) { return kindForName(file.name); },
    normalize(path) { return normalizePath(path); },
    compareNodes,
    /* 软件端顶栏就是窗口状态栏：空白处按住拖动窗口（FDFrame.startDrag），交互元素除外。 */
    startWindowDrag(event) {
      const F = window.FDFrame;
      if (!F || !F.isFramed || (event.button != null && event.button !== 0)) return;
      const t = event.target;
      if (t && t.closest && t.closest('button, a, input, textarea, select, label, [role="button"], [contenteditable="true"], .menu-anchor, folio-window-controls')) return;
      F.startDrag(event);
    },
    toggleWindowMax(event) {
      const F = window.FDFrame;
      if (!F || !F.isFramed) return;
      const t = event && event.target;
      if (t && t.closest && t.closest('button, a, input, textarea, select, label, [role="button"], .menu-anchor, folio-window-controls')) return;
      F.toggleMax();
    }
  }
});

if (window.UIKit) app.use(window.UIKit);
app.component('FolioSelect', FolioSelect);
app.component('FolioSlider', FolioSlider);

const vm = app.mount('#app');
const fallback = document.getElementById('boot-fallback');
if (fallback) fallback.remove();
Folio._vm = vm;
Folio.app = vm;
registerServiceWorker();
