import { loadSettings, saveSettings, defaultSettings, applySettings, FONT_CHOICES, SETTINGS_SCHEMA } from '../settings.js';

/* Per-viewer settings panel. Every group maps to one viewer or to the shared reader. */
export const settingsMixin = {
  data() {
    return { settingsOpen: false, fontChoices: FONT_CHOICES, settingsSchema: SETTINGS_SCHEMA, settingsSection: 'editor' };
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
      if (id === 'markdown') return 'reader';
      if (id === 'media') return 'media';
      if (id === 'image' || id === 'svg') return 'image';
      return 'editor';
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
      if (group === 'editor') this.reapplyEditorSettings();
      if (group === 'reader') this.refreshReaderFont();
      if (group === 'image') this.refreshImageOptions();
      if (group === 'media') this.refreshMediaOptions();
    },
    resetSettings() {
      const next = defaultSettings();
      this.settings = next;
      saveSettings(next);
      applySettings(next);
      this.reapplyEditorSettings();
      this.refreshReaderFont();
      this.notify('已恢复默认设置', 'ok');
    },
    /* Monaco applies options on the live editor, so changing values never reloads the file. */
    reapplyEditorSettings() {
      if (typeof this.applyEditorOptions === 'function') this.applyEditorOptions();
    },
    refreshReaderFont() {
      const host = this.$refs.viewerHost;
      if (host) host.style.setProperty('--reader-font-size', this.settings.reader.fontSize + 'px');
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
