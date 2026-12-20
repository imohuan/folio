/* Recent-folder dropdown: one row = one hover surface, the × sits inside it. */
export const FolderMenu = {
  name: 'FolderMenu',
  props: {
    entries: { type: Array, default: () => [] },
    current: { type: String, default: '' },
    label: { type: String, default: '最近打开的文件夹' }
  },
  emits: ['pick', 'remove', 'browse'],
  data() {
    return { hovered: '' };
  },
  methods: {
    isCurrent(entry) { return !!this.current && entry.name === this.current; },
    needsAuth(entry) { return entry.permission && entry.permission !== 'granted'; }
  },
  template: `
    <div class="folder-menu">
      <div class="folder-menu__label">{{ label }}</div>
      <div v-for="entry in entries" :key="entry.name" class="folder-menu__row"
        :class="{ 'is-current': isCurrent(entry), 'is-hovered': hovered === entry.name }"
        @mouseenter="hovered = entry.name" @mouseleave="hovered = ''" @click="$emit('pick', entry)">
        <button class="folder-menu__open" type="button" @click.stop="$emit('pick', entry)" :title="entry.name">
          <span class="material-symbols-outlined folder-menu__icon">folder</span>
          <span class="folder-menu__name">{{ entry.name }}</span>
          <span v-if="needsAuth(entry)" class="folder-menu__state">需授权</span>
        </button>
        <button v-if="!entry.provider" class="folder-menu__remove" type="button" @click.stop="$emit('remove', entry)"
          :class="{ 'is-visible': hovered === entry.name }" title="从历史记录移除" aria-label="从历史记录移除">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
      <p v-if="!entries.length" class="folder-menu__empty">还没有历史文件夹</p>
      <div class="folder-menu__sep"></div>
      <button class="folder-menu__browse" type="button" @click="$emit('browse')">
        <span class="material-symbols-outlined folder-menu__icon">folder_open</span>
        <span class="folder-menu__name">打开其他文件夹…</span>
      </button>
    </div>
  `
};
