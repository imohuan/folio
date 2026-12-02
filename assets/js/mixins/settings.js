import { settingsSections, settingsSection, saveSettings, defaultSettings, applySettings, FONT_CHOICES } from '../settings.js';

/* Per-viewer settings panel. Every group maps to one viewer or to the shared reader. */
export const settingsMixin = {
  data() {
    return { settingsOpen: false, fontChoices: FONT_CHOICES, settingsVersion: 0, settingsSection: 'editor' };
  },
  computed: {
    /* Recomputed when a viewer (or a late-loaded plugin) registers its section. */
    settingsSchema() { void this.settingsVersion; return settingsSections(); }
  },
  methods: {
    openSettings(section) {
      this.menuOpen = false;
      this.recentMenuOpen = false;
      this.pluginsOpen = false;
      this.settingsSection = section || this.guessSettingsSection();
      this.settingsOpen = true;
    },
    guessSettingsSection() {
      const id = this.activeViewer && this.activeViewer.id;
      if (id === 'markdown') return 'markdown';
      if (id === 'media') return 'media';
      if (id === 'image' || id === 'svg') return 'image';
      if (id === 'code' || id === 'text') return 'editor';
      /* Plugins declare a section under their own viewer id. */
      if (id && settingsSection(id)) return id;
      return 'editor';
    },
    /* Called when the viewer registry changes, so plugin sections appear immediately. */
    refreshSettingsSchema() {
      const list = settingsSections();
      if (!list.length) return;
      if (!settingsSection(this.settingsSection)) this.settingsSection = list[0].id;
      this.settingsVersion++;
    },
    closeSettings() { this.settingsOpen = false; },
    settingValue(group, key) {
      const cfg = this.settings[group] || {};
      return cfg[key];
    },
    updateSetting(group, key, value) {
      const next = JSON.parse(JSON.stringify(this.settings));
      if (!next[group]) next[group] = {};
      next[group][key] = value;
      this.settings = next;
      saveSettings(next);
      applySettings(next);
      window.dispatchEvent(new CustomEvent('folio:settings'));
      if (group === 'editor') this.reapplyEditorSettings();
      if (group === 'markdown') this.refreshReaderFont();
      if (group === 'image') this.refreshImageOptions();
      if (group === 'media') this.refreshMediaOptions();
      if (group === 'general' && key === 'theme') this.applyThemePreference(value);
      /* Any other viewer that declares its own section re-renders with the new values. */
      if (this.activeViewer && this.activeViewer.id === group && !['editor', 'markdown', 'image', 'media'].includes(group)) {
        this.refreshActiveViewer();
      }
    },
    resetSettings() {
      const next = defaultSettings();
      this.settings = next;
      saveSettings(next);
      applySettings(next);
      this.reapplyEditorSettings();
      this.refreshReaderFont();
      this.refreshActiveViewer();
      this.notify('已恢复默认设置', 'ok');
      this.applyThemePreference(this.settings.general.theme);
    },
    /* Theme follows the general setting; the toolbar button flips the same value. */
    applyThemePreference(value) {
      const preference = value || 'system';
      const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const resolved = preference === 'system' ? (prefersDark ? 'dark' : 'light') : preference;
      this.theme = resolved;
      localStorage.setItem('folio.theme', resolved);
    },
    /* A viewer that declares settings can rerender itself when its group changes. */
    refreshActiveViewer() {
      if (!this.activeFile) return;
      const viewer = this.activeViewer;
      if (!viewer || viewer.id === 'editor') return;
      this.destroyViewer();
      this.$nextTick(() => this.mountViewer(this.activeFile));
    },
    /* Monaco applies options on the live editor, so changing values never reloads the file. */
    reapplyEditorSettings() {
      if (typeof this.applyEditorOptions === 'function') this.applyEditorOptions();
    },
    refreshReaderFont() {
      const host = this.$refs.viewerHost;
      if (host) host.style.setProperty('--reader-font-size', this.settings.markdown.fontSize + 'px');
    },
    refreshImageOptions() {
      // Image/SVG viewers read the dataset on mount; remount keeps the current file.
      if (this.activeFile && ['image', 'svg'].includes(this.currentViewerId)) {
        this.destroyViewer();
        this.$nextTick(() => this.mountViewer(this.activeFile));
      }
    },
    refreshMediaOptions() {
      if (this.activeFile && this.currentViewerId === 'media') {
        this.destroyViewer();
        this.$nextTick(() => this.mountViewer(this.activeFile));
      }
    }
  }
};
