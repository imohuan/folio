/* Unsaved edits for text files. Kept outside the viewer so switching tabs or
   remounting Monaco (theme/settings) never loses typed content. */
import { isBinaryName } from '../core.js';

export const editsMixin = {
  data() {
    return { edits: {} };
  },
  computed: {
    dirtyMap() {
      const out = {};
      this.dirtyPaths.forEach(path => { out[path] = true; });
      return out;
    },
    dirtyPaths() {
      return Object.keys(this.edits).filter(path => this.edits[path] && this.edits[path].dirty);
    },
    hasDirty() { return this.dirtyPaths.length > 0; }
  },
  methods: {
    /* Every text file can be edited in the buffer. Only saving needs a writable
       handle, so the demo still shows the dirty dot and the guard dialog. */
    isEditable(path) {
      const entry = this.filesMap.get(path) || this.findIndexedFile(path);
      if (!entry) return false;
      return !isBinaryName(entry.name);
    },
    editedValue(path) {
      const hit = this.edits[path];
      return hit && hit.dirty ? hit.value : null;
    },
    isDirty(path) {
      const hit = this.edits[path];
      return !!(hit && hit.dirty);
    },
    /* Called by the editor on every change; `original` is the disk text. */
    markEdited(path, value, original) {
      const previous = this.edits[path];
      const base = previous && previous.original !== undefined ? previous.original : original;
      const draft = !!(previous && previous.draft) || this.isDraftPath(path);
      /* A virtual file stays pending until it is written to disk, even when
         its text happens to match the original clipboard content again. */
      const dirty = draft ? true : value !== base;
      const next = Object.assign({}, this.edits);
      next[path] = {
        value, original: base, dirty,
        draft
      };
      this.edits = next;
      return dirty;
    },
    forgetEdit(path) {
      if (!this.edits[path]) return;
      const next = Object.assign({}, this.edits);
      delete next[path];
      this.edits = next;
    },
    renameEditPath(from, to) {
      if (!this.edits[from]) return;
      const next = Object.assign({}, this.edits);
      next[to] = next[from];
      delete next[from];
      this.edits = next;
      this.tabs = this.tabs.map(tab => tab.path === from ? Object.assign({}, tab, { path: to, name: to.split('/').pop() }) : tab);
      if (this.activePath === from) this.activePath = to;
    },
    async savePath(path) {
      const state = this.edits[path];
      const entry = this.filesMap.get(path) || this.findIndexedFile(path);
      if (!state || !entry) { this.notify('没有可保存的修改', 'info'); return false; }
      if (this.isDraftPath(path)) return this.saveDraft(path);
      if (entry.demo || !entry.handle || typeof entry.handle.createWritable !== 'function') {
        this.notify('这个文件是只读的（示例或一次性选择），无法写回磁盘', 'error');
        return false;
      }
      try {
        const handle = entry.handle;
        let permission = 'granted';
        if (handle.queryPermission) permission = await handle.queryPermission({ mode: 'readwrite' });
        if (permission !== 'granted' && handle.requestPermission) permission = await handle.requestPermission({ mode: 'readwrite' });
        if (permission !== 'granted') { this.notify('浏览器没有写入权限', 'error'); return false; }
        const writable = await handle.createWritable();
        await writable.write(state.value);
        await writable.close();
        const file = new File([state.value], entry.name, { type: entry.type || 'text/plain', lastModified: Date.now() });
        entry.file = file;
        entry.size = file.size;
        entry.lastModified = file.lastModified;
        this.filesMap.set(path, entry);
        /* Keep the saved text as the new baseline, so later edits compare against it. */
        this.edits = Object.assign({}, this.edits, { [path]: { value: state.value, original: state.value, dirty: false } });
        this.notify('已保存 ' + entry.name, 'ok');
        return true;
      } catch (err) {
        console.warn(err);
        this.notify('保存失败：' + (err.message || err), 'error');
        return false;
      }
    },
    async saveActive() {
      if (!this.activePath || !this.isDirty(this.activePath)) return false;
      return this.savePath(this.activePath);
    },
    discardEdit(path) {
      this.discardEditPath(path);
      if (this.activeFile && this.activeFile.path === path) {
        this.destroyViewer();
        this.$nextTick(() => this.mountViewer(this.activeFile));
      }
    },
    /* Returns false when the user cancelled closing. */
    async guardDirty(path) {
      if (!this.isDirty(path)) return true;
      const entry = this.filesMap.get(path) || this.findIndexedFile(path);
      const decision = await this.askUnsaved(entry ? entry.name : path.split('/').pop());
      if (decision === 'cancel') return false;
      if (decision === 'discard') { this.discardEditPath(path); return true; }
      if (decision === 'confirm') return this.savePath(path);
      return false;
    },
    guardUnload(event) {
      if (!this.hasDirty) return;
      event.preventDefault();
      event.returnValue = '有未保存的修改';
      return event.returnValue;
    }
  }
};
