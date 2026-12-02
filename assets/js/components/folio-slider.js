/* Slider with an editable number box, styled with Folio tokens.
   The native range input stays internal; the panel only sees this component. */
export const FolioSlider = {
  name: 'FolioSlider',
  props: {
    modelValue: { type: Number, default: 0 },
    min: { type: Number, default: 0 },
    max: { type: Number, default: 100 },
    step: { type: Number, default: 1 },
    unit: { type: String, default: '' },
    precision: { type: [Number, String], default: null },
    disabled: Boolean,
    label: String
  },
  emits: ['update:modelValue', 'change'],
  data() {
    return { draft: null };
  },
  computed: {
    places() {
      if (this.precision !== null && this.precision !== '') return Math.max(0, Number(this.precision));
      return this.step < 1 ? 1 : 0;
    },
    text() {
      const value = Number(this.modelValue);
      if (!Number.isFinite(value)) return '';
      // Whole numbers stay readable; only fractions keep the configured decimals.
      if (Number.isInteger(value)) return String(value);
      return value.toFixed(this.places);
    },
    pct() {
      const span = this.max - this.min;
      if (!(span > 0)) return 0;
      return Math.max(0, Math.min(100, ((this.modelValue - this.min) / span) * 100));
    }
  },
  methods: {
    clamp(value) {
      const number = Number(value);
      if (!Number.isFinite(number)) return this.modelValue;
      const scale = Math.pow(10, this.places);
      const rounded = Math.round(number * scale) / scale;
      return Math.min(this.max, Math.max(this.min, rounded));
    },
    commit(value) {
      const next = this.clamp(value);
      if (next !== this.modelValue) {
        this.$emit('update:modelValue', next);
        this.$emit('change', next);
      }
    },
    onSlide(event) { this.commit(event.target.value); },
    /* Typing stays local until Enter or blur, otherwise every digit is clamped mid-word. */
    onInput(event) { this.draft = event.target.value; },
    onBlur() {
      if (this.draft !== null) this.commit(this.draft);
      this.draft = null;
    }
  },
  template: `
    <div class="folio-slider" :class="{ 'is-disabled': disabled }">
      <div class="folio-slider__track" :style="{ '--folio-pct': pct + '%' }">
        <input class="folio-slider__input" type="range" :min="min" :max="max" :step="step"
          :value="modelValue" :disabled="disabled" :aria-label="label"
          @input="onSlide" @change="onSlide">
      </div>
      <label class="folio-slider__box">
        <input class="folio-slider__number" type="text" inputmode="decimal" autocomplete="off"
          spellcheck="false" :value="draft === null ? text : draft" :disabled="disabled"
          :aria-label="label" @input="onInput" @blur="onBlur"
          @keydown.enter.prevent="$event.target.blur()">
        <span v-if="unit" class="folio-slider__unit">{{ unit }}</span>
      </label>
    </div>
  `
};
