import { escapeHtml, extOf, iconForName } from '../core.js';
import { materialIconClass } from '../../material-icons/icons.js';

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
    dropPath: String,
    dropActive: Boolean,
    dropInvalidPath: String,
    selectedSet: { type: Object, default: () => ({}) },
    activeItem: String,
    pasteTarget: String,
    pasteMarked: Boolean,
    clipboardSet: { type: Object, default: () => ({}) },
    clipboardTarget: String,
    pending: { type: Object, default: () => ({}) },
    dirty: { type: Object, default: () => ({}) }
  },
  emits: ['open', 'toggle', 'menu', 'select', 'move-start'],
  inject: { getMaterialIconsReady: { from: 'materialIconsReady', default: () => () => 0 } },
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
    isDraft() { return !this.isDir && !!(this.node.draft || this.node.virtual); },
    isDropTarget() { return this.isDir && this.dropPath === this.node.path; },
    isDropInvalid() { return this.dropInvalidPath === this.node.path; },
    /* Only rows inside the hovered folder tint — its ancestors never do. */
    isDropInside() {
      if (!this.dropActive || !this.dropPath || !this.node.path || this.isDropTarget) return false;
      return this.node.path.indexOf(this.dropPath + '/') === 0;
    },
    isSelected() { return !!this.selectedSet[this.node.path]; },
    /* Plain string compare: one row, one active item. */
    isFocusedItem() { return this.activeItem === this.node.path; },
    isPasteTarget() { return this.pasteMarked && !!this.pasteTarget && this.pasteTarget === this.node.path; },
    isClipboardItem() { return !!this.clipboardSet[this.node.path]; },
    isClipboardTarget() { return this.pasteMarked && this.isDir && !!this.clipboardTarget && this.clipboardTarget === this.node.path; },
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
    materialClass() {
      return materialIconClass(this.node.name, this.isDir, this.isOpen);
    },
    iconStyle() {
      return this.materialClass && this.isDir && this.isOpen && this.expanded[this.node.path] ? 'background-size: 16px 16px' : '';
    },
    hasMaterialIcon() {
      return !!(this.getMaterialIconsReady() && this.materialClass);
    },
    badge() {
      if (this.isDir) return this.node.children ? String(this.node.children.length) : '';
      const ext = extOf(this.node.name);
      return ext.length > 0 && ext.length <= 5 ? ext : '';
    },
    rowStyle() { return { paddingLeft: (4 + this.depth * 11) + 'px' }; }
  },
  methods: {
    click(event) {
      /* Ctrl/Shift clicks are handled by their dedicated handlers below;
         a plain click always re-selects this single row. */
      if (!event || !(event.ctrlKey || event.metaKey || event.shiftKey)) this.$emit('select', { event, node: this.node });
      if (this.isDir) this.$emit('toggle', this.node.path);
      else this.$emit('open', this.node);
    },
    modifierClick(event, node) {
      this.$emit('select', { event, node });
    }
  },
  template: `
    <div class="tree-node">
      <button class="tree-row" :class="{ 'is-active': isActive && !isFocusedItem, 'is-menu': isMenu, 'is-pending': isDir && pending[node.path], 'is-drop': isDropTarget, 'is-drop-invalid': isDropInvalid, 'is-selected': isSelected, 'is-clipboard-item': isClipboardItem, 'is-active-item': isFocusedItem, 'is-paste-target': isPasteTarget || isClipboardTarget, 'is-drop-scope': isDropInside && !isDropTarget }" :style="rowStyle" type="button" :data-path="node.path"
                @pointerdown.left="$emit('move-start', { event: $event, node })" @click="click" @click.ctrl.prevent.stop="modifierClick($event, node)" @click.meta.prevent.stop="modifierClick($event, node)" @click.shift.prevent.stop="modifierClick($event, node)" @contextmenu.prevent.stop="$emit('menu', { event: $event, node })"
        :title="node.path || node.name" :aria-expanded="isDir ? isOpen : null">
        <span v-if="isDir" class="tree-row__twist" :class="{ 'is-open': isOpen, 'is-loading': pending[node.path] }">
          <span class="material-symbols-outlined">{{ pending[node.path] ? 'progress_activity' : 'chevron_right' }}</span>
        </span>
        <span v-else class="tree-row__spacer"></span>
        <span class="tree-row__icon" :class="hasMaterialIcon ? 'folio-icon ' + materialClass : 'material-symbols-outlined'" :style="iconStyle"><template v-if="!hasMaterialIcon">{{ icon }}</template></span>
        <span class="tree-row__name" v-html="highlightHtml"></span>
        <span v-if="isDraft" class="tree-row__draft">临时</span>
        <span v-if="isDirty" class="tree-row__dirty" title="有未保存的修改"></span>
        <span class="tree-row__badge">{{ badge }}</span>
        <span v-if="isPasteTarget || isClipboardTarget" class="tree-row__paste-dot" title="Ctrl+V 将粘贴到这里"></span>
      </button>
      <div v-if="isDir && isOpen && node.children && node.children.length" class="tree-children">
        <file-node v-for="child in node.children" :key="child.path" :node="child" :depth="depth + 1"
                :active-path="activePath" :expanded="expanded" :query="query" :menu-path="menuPath" :force-open="forceOpen" :drop-path="dropPath" :drop-active="dropActive" :drop-invalid-path="dropInvalidPath" :selected-set="selectedSet" :active-item="activeItem" :paste-target="pasteTarget" :paste-marked="pasteMarked" :clipboard-set="clipboardSet" :clipboard-target="clipboardTarget" :pending="pending" :dirty="dirty"
          @open="$emit('open', $event)" @toggle="$emit('toggle', $event)" @menu="$emit('menu', $event)" @select="$emit('select', $event)" @move-start="$emit('move-start', $event)"></file-node>
      </div>
      <div v-else-if="isDir && isOpen && pending[node.path]" class="tree-loading" aria-hidden="true">
        <span class="tree-loading__bar"></span>
      </div>
    </div>
  `
};
