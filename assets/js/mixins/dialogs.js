/* Shared dialog state + promise API, so callers can `await` a decision. */
export const dialogsMixin = {
  data() {
    return {
      dialog: { open: false },
      dialogResolve: null
    };
  },
  methods: {
    askDialog(options) {
      const config = Object.assign({ open: true, icon: 'help', confirmText: '确定', cancelText: '取消' }, options || {});
      /* A second dialog request resolves the previous one as cancelled. */
      if (this.dialogResolve) this.resolveDialog({ action: 'cancel' });
      this.dialog = config;
      return new Promise((resolve) => { this.dialogResolve = resolve; });
    },
    resolveDialog(result) {
      const resolve = this.dialogResolve;
      this.dialogResolve = null;
      this.dialog = Object.assign({}, this.dialog, { open: false });
      if (resolve) resolve(result || { action: 'cancel' });
    },
    async confirmDialog(options) {
      const result = await this.askDialog(Object.assign({ extra: [] }, options));
      return result.action === 'confirm';
    },
    async promptDialog(options) {
      const result = await this.askDialog(Object.assign({ input: true }, options));
      if (result.action !== 'confirm') return null;
      return String(result.value || '').trim() || null;
    },
    /* Three-way guard used by tab close and folder switching. */
    async askUnsaved(name) {
      const result = await this.askDialog({
        title: '还有未保存的修改',
        message: '“' + name + '”改动还没有写入磁盘。要先保存吗？',
        icon: 'edit_note',
        confirmText: '保存',
        cancelText: '取消',
        extra: [{ id: 'discard', label: '不保存' }]
      });
      return result.action;
    }
  }
};
