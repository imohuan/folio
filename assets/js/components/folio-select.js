/* A settings-sized select built on kit-dropdown, using Folio's popover look. */
export const FolioSelect = {
  name: 'FolioSelect',
  props: {
    modelValue: [String, Number],
    options: { type: Array, default: () => [] },
    label: String,
    placeholder: { type: String, default: '请选择' },
    icon: String,
    disabled: Boolean
  },
  emits: ['update:modelValue', 'change'],
  data() {
    return { open: false };
  },
  computed: {
    current() {
      return this.options.find(option => option.value === this.modelValue) || null;
    }
  },
  methods: {
    pick(option) {
      if (!option || option.disabled) return;
      this.open = false;
      this.$emit('update:modelValue', option.value);
      this.$emit('change', option.value);
    }
  },
  template: `
    <kit-dropdown v-model="open" placement="bottom-end" :teleport="true" menu-width="248px">
      <template #trigger>
        <button type="button" class="folio-select__trigger" :class="{ 'is-open': open }"
          :disabled="disabled" :aria-expanded="open">
          <span v-if="icon" class="material-symbols-outlined">{{ icon }}</span>
          <span class="folio-select__value">{{ current ? current.label : placeholder }}</span>
          <span class="material-symbols-outlined folio-select__arrow">expand_more</span>
        </button>
      </template>
      <div class="folio-select__menu">
        <div v-if="label" class="folio-select__label">{{ label }}</div>
        <button v-for="option in options" :key="option.value" type="button"
          class="folio-select__item" :class="{ 'is-active': option.value === modelValue }"
          :disabled="option.disabled" @click="pick(option)">
          <span class="material-symbols-outlined folio-select__icon">{{ option.icon || 'check_box_outline_blank' }}</span>
          <span class="folio-select__text">{{ option.label }}</span>
          <span v-if="option.value === modelValue" class="material-symbols-outlined folio-select__check">check</span>
        </button>
      </div>
    </kit-dropdown>
  `
};
