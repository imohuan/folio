/* Inherits the prototype from the root app so it can read/write the same settings state. */
export const SettingsPanel = {
  name: 'SettingsPanel',
  inject: ['folioApp'],
  computed: {
    app() { return this.folioApp; },
    sections() { return this.app.settingsSchema; },
    section() { return this.sections.find(s => s.id === this.app.settingsSection) || this.sections[0]; },
    values() { return this.app.settings || {}; }
  },
  methods: {
    valueOf(group, key) { return (this.values[group] || {})[key]; },
    set(group, key, value) { this.app.updateSetting(group, key, value); }
  },
  template: `
    <div class="settings">
      <nav class="settings__nav">
        <button v-for="item in sections" :key="item.id" type="button" class="settings__tab"
          :class="{ 'is-active': item.id === section.id }" @click="app.settingsSection = item.id"
          :aria-pressed="item.id === section.id">
          <span class="material-symbols-outlined">{{ item.icon }}</span>
          <span>{{ item.title }}</span>
        </button>
      </nav>
      <div class="settings__body">
        <div v-for="field in section.fields" :key="field.key" class="settings__row">
          <span class="settings__label">{{ field.label }}</span>
          <div class="settings__control">
            <template v-if="field.type === 'switch'">
              <kit-switch :model-value="!!valueOf(section.defaults, field.key)"
                @update:model-value="set(section.defaults, field.key, $event)"></kit-switch>
            </template>
            <template v-else-if="field.type === 'range'">
              <folio-slider :model-value="Number(valueOf(section.defaults, field.key))"
                :min="field.min" :max="field.max" :step="field.step"
                :precision="field.step < 1 ? 1 : 0" :unit="field.unit || ''"
                :label="field.label"
                @update:model-value="set(section.defaults, field.key, Number($event))"></folio-slider>
            </template>
            <template v-else-if="field.type === 'select'">
              <folio-select :model-value="valueOf(section.defaults, field.key)" :options="field.options"
                :label="field.pickLabel || '选择一个选项'" :icon="field.pickIcon || 'check_box_outline_blank'"
                @update:model-value="set(section.defaults, field.key, $event)"></folio-select>
            </template>
          </div>
        </div>
        <p class="settings__note"><span class="material-symbols-outlined">lock</span>配置只保存在这台设备，不会同步到其他设备。</p>
      </div>
      <footer class="settings__foot">
        <kit-button variant="text" size="sm" @click="app.resetSettings()">恢复默认</kit-button>
        <kit-button variant="filled" size="sm" @click="app.closeSettings()">完成</kit-button>
      </footer>
    </div>
  `
};
