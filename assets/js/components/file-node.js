import { escapeHtml, extOf, iconForName } from '../core.js';

export const FileNode = {
  name: 'FileNode',
  props: {
    node: { type: Object, required: true },
    depth: { type: Number, default: 0 },
    activePath: String,
    expanded: { type: Object, required: true },
    query: String,
    menuPath: String,
    forceOpen: Boolean,
    pending: { type: Object, default: () => ({}) },
    dirty: { type: Object, default: () => ({}) }
  },
  emits: ['open', 'toggle', 'menu'],
  computed: {
    isDir() { return this.node.kind === 'directory'; },
    /* Only the explicit expand state opens a folder. Deriving it from the
       active file made ancestors impossible to collapse while a child was open. */
    isOpen() { return this.forceOpen || !!this.expanded[this.node.path]; },
    isActive() { return !this.isDir && this.activePath === this.node.path; },
    /* The row whose context menu is open stays highlighted, so it is obvious
       which file the menu belongs to. */
    isMenu() { return !!this.menuPath && this.menuPath === this.node.path; },
    isDirty() { return !this.isDir && !!this.dirty[this.node.path]; },
    highlightHtml() {
      const name = this.node.name;
      const query = (this.query || '').trim();
      if (!query) return escapeHtml(name);
      const idx = name.toLowerCase().indexOf(query.toLowerCase());
      if (idx < 0) return escapeHtml(name);
      return escapeHtml(name.slice(0, idx)) + '<mark>' + escapeHtml(name.slice(idx, idx + query.length)) + '</mark>' + escapeHtml(name.slice(idx + query.length));
    },
    icon() {
      if (this.isDir) return this.isOpen ? 'folder_open' : 'folder';
      return iconForName(this.node.name, false);
    },
    badge() {
      if (this.isDir) return this.node.children ? String(this.node.children.length) : '';
      const ext = extOf(this.node.name);
      return ext.length > 0 && ext.length <= 5 ? ext : '';
    },
    rowStyle() { return { paddingLeft: (4 + this.depth * 11) + 'px' }; }
  },
  methods: {
    click() {
      if (this.isDir) this.$emit('toggle', this.node.path);
      else this.$emit('open', this.node);
    }
  },
  template: `
    <div class="tree-node">
      <button class="tree-row" :class="{ 'is-active': isActive, 'is-menu': isMenu, 'is-pending': isDir && pending[node.path] }" :style="rowStyle" type="button" :data-path="node.path"
        @click="click" @contextmenu.prevent.stop="$emit('menu', { event: $event, node })"
        :title="node.path || node.name" :aria-expanded="isDir ? isOpen : null">
        <span v-if="isDir" class="tree-row__twist" :class="{ 'is-open': isOpen, 'is-loading': pending[node.path] }">
          <span class="material-symbols-outlined">{{ pending[node.path] ? 'progress_activity' : 'chevron_right' }}</span>
        </span>
        <span v-else class="tree-row__spacer"></span>
        <span class="material-symbols-outlined tree-row__icon">{{ icon }}</span>
        <span class="tree-row__name" v-html="highlightHtml"></span>
        <span v-if="isDirty" class="tree-row__dirty" title="有未保存的修改"></span>
        <span class="tree-row__badge">{{ badge }}</span>
      </button>
      <div v-if="isDir && isOpen && node.children && node.children.length" class="tree-children">
        <file-node v-for="child in node.children" :key="child.path" :node="child" :depth="depth + 1"
          :active-path="activePath" :expanded="expanded" :query="query" :menu-path="menuPath" :force-open="forceOpen" :pending="pending" :dirty="dirty"
          @open="$emit('open', $event)" @toggle="$emit('toggle', $event)" @menu="$emit('menu', $event)"></file-node>
      </div>
      <div v-else-if="isDir && isOpen && pending[node.path]" class="tree-loading" aria-hidden="true">
        <span class="tree-loading__bar"></span>
      </div>
    </div>
  `
};
