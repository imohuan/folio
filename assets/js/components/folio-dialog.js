/* One dialog for confirmations, prompts and the unsaved-changes guard. */
export const FolioDialog = {
  name: 'FolioDialog',
  inject: ['folioApp'],
  computed: {
    app() { return this.folioApp; },
    state() { return this.app.dialog; }
  },
  data() { return { value: '' }; },
  watch: {
    'state.open'(open) {
      if (!open) return;
      this.value = this.state.value || '';
      this.$nextTick(() => {
        const input = this.$refs.input;
        if (input) { input.focus(); input.select(); }
        else if (this.$refs.confirm) this.$refs.confirm.focus();
      });
    }
  },
  methods: {
    confirm() { this.app.resolveDialog({ action: 'confirm', value: this.value }); },
    cancel() { this.app.resolveDialog({ action: 'cancel' }); },
    extra(id) { this.app.resolveDialog({ action: id, value: this.value }); }
  },
  template: `
    <transition name="fade">
      <div v-if="state && state.open" class="dialog-veil" @click.self="cancel">
        <div class="dialog" role="dialog" aria-modal="true" :aria-label="state.title">
          <header class="dialog__head">
            <span class="dialog__icon material-symbols-outlined" :class="{ 'is-danger': state.danger }">{{ state.icon || 'help' }}</span>
            <div class="dialog__copy">
              <h3>{{ state.title }}</h3>
              <p v-if="state.message">{{ state.message }}</p>
            </div>
          </header>
          <div v-if="state.input" class="dialog__field">
            <label>{{ state.inputLabel || '名称' }}</label>
            <input ref="input" v-model="value" type="text" spellcheck="false"
              @keydown.enter.prevent="confirm" @keydown.esc.prevent="cancel">
          </div>
          <footer class="dialog__foot">
            <button v-for="item in (state.extra || [])" :key="item.id" class="btn btn--ghost btn--small" type="button"
              @click="extra(item.id)">{{ item.label }}</button>
            <span class="dialog__spacer"></span>
            <button class="btn btn--ghost btn--small" type="button" @click="cancel">{{ state.cancelText || '取消' }}</button>
            <button ref="confirm" class="btn btn--small" type="button"
              :class="state.danger ? 'btn--danger' : 'btn--ink'" @click="confirm">{{ state.confirmText || '确定' }}</button>
          </footer>
        </div>
      </div>
    </transition>
  `
};
